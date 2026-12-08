import { existsSync } from "fs";
import { mkdir, readdir, rm, unlink } from "fs/promises";
import { basename, resolve, sep } from "path";
import { corsHeaders, errorResponse } from "@/utils/responses";

const UPLOADS_DIR = resolve("uploads");
const ROOM_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

/**
 * Returns true when all required S3/R2 environment variables are configured.
 */
export function isR2Configured(): boolean {
  return Boolean(
    process.env.S3_BUCKET_NAME &&
    process.env.S3_PUBLIC_URL &&
    process.env.S3_ENDPOINT &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY
  );
}

/**
 * Resolves the public origin for a request, honoring reverse-proxy headers (e.g., Render).
 */
export function getPublicServerOrigin(req: Request): string {
  const configured = process.env.PUBLIC_SERVER_URL?.replace(/\/+$/, "");
  if (configured) return configured;

  const url = new URL(req.url);
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost ?? req.headers.get("host") ?? url.host;
  const proto = forwardedProto ?? url.protocol.replace(":", "");

  return `${proto}://${host}`;
}

function resolveSafeRoomFilePath(roomId: string, fileName: string): string | null {
  if (!ROOM_ID_PATTERN.test(roomId)) return null;

  const safeName = basename(fileName);
  if (!safeName || safeName === "." || safeName === "..") return null;

  const roomDir = resolve(UPLOADS_DIR, `room-${roomId}`);
  if (!roomDir.startsWith(UPLOADS_DIR + sep)) return null;

  const filePath = resolve(roomDir, safeName);
  if (!filePath.startsWith(roomDir + sep)) return null;

  return filePath;
}

/**
 * Builds the local upload PUT URL and public GET URL for a room audio file.
 */
export function getLocalUploadUrls(req: Request, roomId: string, fileName: string) {
  const origin = getPublicServerOrigin(req);
  const encodedFileName = encodeURIComponent(fileName);
  const uploadUrl = `${origin}/upload/local?roomId=${encodeURIComponent(roomId)}&fileName=${encodedFileName}`;
  const publicUrl = `${origin}/uploads/room-${encodeURIComponent(roomId)}/${encodedFileName}`;
  return { uploadUrl, publicUrl };
}

function parseLocalUploadPathname(pathname: string): { roomId: string; fileName: string } | null {
  if (!pathname.startsWith("/uploads/")) return null;

  const remainder = pathname.slice("/uploads/".length);
  const slashIndex = remainder.indexOf("/");
  if (slashIndex === -1) return null;

  try {
    const roomSegment = decodeURIComponent(remainder.slice(0, slashIndex));
    const fileName = decodeURIComponent(remainder.slice(slashIndex + 1));
    if (!roomSegment.startsWith("room-")) return null;

    return {
      roomId: roomSegment.slice("room-".length),
      fileName,
    };
  } catch {
    return null;
  }
}

/**
 * Persists an uploaded audio file into the local uploads directory for a room.
 */
export async function saveLocalUpload(
  roomId: string,
  fileName: string,
  body: ArrayBuffer | Uint8Array
): Promise<string> {
  const filePath = resolveSafeRoomFilePath(roomId, fileName);
  if (!filePath) {
    throw new Error("Invalid roomId or fileName");
  }

  const roomDir = resolve(UPLOADS_DIR, `room-${roomId}`);
  await mkdir(roomDir, { recursive: true });
  await Bun.write(filePath, body);
  return filePath;
}

/**
 * Serves a locally stored room audio file over HTTP with CORS headers.
 */
export async function serveLocalAudio(pathname: string, method: string): Promise<Response> {
  if (method !== "GET" && method !== "HEAD") {
    return errorResponse("Method not allowed", 405);
  }

  const parsed = parseLocalUploadPathname(pathname);
  if (!parsed) {
    return errorResponse("File not found", 404);
  }

  const filePath = resolveSafeRoomFilePath(parsed.roomId, parsed.fileName);
  if (!filePath) {
    return errorResponse("Invalid file path", 400);
  }

  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    return errorResponse("File not found", 404);
  }

  const headers = {
    ...corsHeaders,
    "Content-Type": file.type || "audio/mpeg",
    "Content-Length": file.size.toString(),
    "Cache-Control": "public, max-age=3600",
  };

  if (method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }

  return new Response(file, { status: 200, headers });
}

/**
 * Deletes a single locally stored audio file from its public URL or relative path.
 */
export async function deleteLocalAudioByUrl(url: string): Promise<void> {
  const pathname = url.startsWith("/") ? url : new URL(url).pathname;
  const parsed = parseLocalUploadPathname(pathname);
  if (!parsed) {
    throw new Error(`Not a local upload URL: ${url}`);
  }

  const filePath = resolveSafeRoomFilePath(parsed.roomId, parsed.fileName);
  if (!filePath) return;

  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

/**
 * Deletes all locally stored audio files for a room during cleanup.
 */
export async function deleteLocalRoomFiles(roomId: string): Promise<{ deletedCount: number }> {
  if (!ROOM_ID_PATTERN.test(roomId)) {
    return { deletedCount: 0 };
  }

  const roomDir = resolve(UPLOADS_DIR, `room-${roomId}`);
  if (!roomDir.startsWith(UPLOADS_DIR + sep) || !existsSync(roomDir)) {
    return { deletedCount: 0 };
  }

  try {
    const entries = await readdir(roomDir);
    await rm(roomDir, { recursive: true, force: true });
    return { deletedCount: entries.length };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { deletedCount: 0 };
    }
    throw error;
  }
}
