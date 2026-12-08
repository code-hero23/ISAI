import type { UploadCompleteResponseType, UploadUrlResponseType } from "@beatsync/shared";
import { GetUploadUrlSchema, UploadCompleteSchema } from "@beatsync/shared";
import type { BunServer } from "@/utils/websocket";
import { getLocalUploadUrls, getPublicServerOrigin, isR2Configured, saveLocalUpload } from "@/lib/localStorage";
import {
  createKey,
  generateAudioFileName,
  generatePresignedUploadUrl,
  getPublicAudioUrl,
  uploadBytes,
  validateR2Config,
} from "@/lib/r2";
import { globalManager } from "@/managers";
import { errorResponse, jsonResponse, sendBroadcast } from "@/utils/responses";

// New endpoint to get presigned upload URL (or local upload URL when R2 is not configured)
export const handleGetPresignedURL = async (req: Request) => {
  try {
    if (req.method !== "POST") {
      return errorResponse("Method not allowed", 405);
    }

    const useR2 = isR2Configured();
    if (useR2) {
      const r2Validation = validateR2Config();
      if (!r2Validation.isValid) {
        console.error("R2 configuration errors:", r2Validation.errors);
        return errorResponse("R2 configuration not complete", 500);
      }
    }

    const body: unknown = await req.json();
    const parseResult = GetUploadUrlSchema.safeParse(body);

    if (!parseResult.success) {
      return errorResponse(`Invalid request data: ${parseResult.error.message}`, 400);
    }

    const { roomId, fileName, contentType } = parseResult.data;

    // Check if room exists
    const room = globalManager.getRoom(roomId);
    if (!room) {
      return errorResponse("Room not found. Please join the room before uploading files.", 404);
    }

    // Generate unique filename
    const uniqueFileName = generateAudioFileName(fileName);

    if (!useR2) {
      const response: UploadUrlResponseType = getLocalUploadUrls(req, roomId, uniqueFileName);
      console.log(`Generated local upload URL for room-${roomId}/${uniqueFileName}`);
      return jsonResponse(response);
    }

    const r2Key = createKey(roomId, uniqueFileName);
    const publicUrl = getPublicAudioUrl(roomId, uniqueFileName);

    // Supabase S3 gateway restricts direct browser PUT CORS preflights, so relay via server
    const shouldRelayViaServer = Boolean(process.env.S3_ENDPOINT?.includes("supabase.co"));
    const uploadUrl = shouldRelayViaServer
      ? `${getPublicServerOrigin(req)}/upload/local?roomId=${encodeURIComponent(roomId)}&fileName=${encodeURIComponent(uniqueFileName)}`
      : await generatePresignedUploadUrl(roomId, uniqueFileName, contentType);

    console.log(`Generated ${shouldRelayViaServer ? "relayed" : "presigned"} URL for upload - R2 key: (${r2Key})`);

    const response: UploadUrlResponseType = {
      uploadUrl,
      publicUrl,
    };

    return jsonResponse(response);
  } catch (error) {
    console.error("Error generating upload URL:", error);
    return errorResponse("Failed to generate upload URL", 500);
  }
};

// Direct PUT upload endpoint when R2 is not configured
export const handleLocalUpload = async (req: Request) => {
  try {
    if (req.method !== "PUT") {
      return errorResponse("Method not allowed", 405);
    }

    const url = new URL(req.url);
    const roomId = url.searchParams.get("roomId");
    const fileName = url.searchParams.get("fileName");

    if (!roomId || !fileName) {
      return errorResponse("roomId and fileName query parameters are required", 400);
    }

    const room = globalManager.getRoom(roomId);
    if (!room) {
      return errorResponse("Room not found. Please join the room before uploading files.", 404);
    }

    const body = await req.arrayBuffer();
    if (body.byteLength === 0) {
      return errorResponse("Empty upload body", 400);
    }

    const contentType = req.headers.get("content-type") ?? "audio/mpeg";
    if (isR2Configured()) {
      await uploadBytes(body, roomId, fileName, contentType);
      console.log(`☁️ Relayed upload to object storage: room-${roomId}/${fileName} (${body.byteLength} bytes)`);
    } else {
      await saveLocalUpload(roomId, fileName, body);
      console.log(`💾 Saved local upload: room-${roomId}/${fileName} (${body.byteLength} bytes)`);
    }

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("Error saving local upload:", error);
    return errorResponse("Failed to save local upload", 500);
  }
};

// Endpoint to confirm successful upload and broadcast to room
export const handleUploadComplete = async (req: Request, server: BunServer) => {
  try {
    if (req.method !== "POST") {
      return errorResponse("Method not allowed", 405);
    }

    const body: unknown = await req.json();
    const parseResult = UploadCompleteSchema.safeParse(body);

    if (!parseResult.success) {
      return errorResponse(`Invalid request data: ${parseResult.error.message}`, 400);
    }

    const { roomId, publicUrl } = parseResult.data;

    // Check if room exists
    const room = globalManager.getRoom(roomId);
    if (!room) {
      return errorResponse("Room not found. The room may have been closed during upload.", 404);
    }

    const sources = room.addAudioSource({ url: publicUrl });

    console.log(`✅ Audio upload completed - broadcasting to room ${roomId} new sources: ${JSON.stringify(sources)}`);

    // Broadcast to room that new audio is available
    sendBroadcast({
      server,
      roomId,
      message: {
        type: "ROOM_EVENT",
        event: {
          type: "SET_AUDIO_SOURCES",
          sources,
        },
      },
    });

    const response: UploadCompleteResponseType = { success: true };
    return jsonResponse(response);
  } catch (error) {
    console.error("Error confirming upload:", error);
    return errorResponse("Failed to confirm upload", 500);
  }
};
