import { IS_DEMO_MODE } from "@/demo";
import { getArchiveDefaultAudioSources } from "@/lib/archiveOrg";
import { isR2Configured } from "@/lib/localStorage";
import { listObjectsWithPrefix } from "@/lib/r2";
import { errorResponse, jsonResponse } from "@/utils/responses";
import type { AudioSourceType, GetDefaultAudioType } from "@beatsync/shared";

/**
 * Collects default tracks from R2/Supabase ("default/") and/or ARCHIVE_ORG_ITEMS.
 */
export async function collectDefaultAudioSources(): Promise<AudioSourceType[]> {
  const combined: AudioSourceType[] = [];
  const seenUrls = new Set<string>();

  if (isR2Configured()) {
    const objects = await listObjectsWithPrefix("default/");
    const publicBase = (process.env.S3_PUBLIC_URL ?? "").replace(/\/+$/, "");
    for (const obj of objects ?? []) {
      if (!obj.Key) continue;
      const encodedKey = obj.Key.split("/").map(encodeURIComponent).join("/");
      const url = `${publicBase}/${encodedKey}`;
      if (!seenUrls.has(url)) {
        seenUrls.add(url);
        combined.push({ url });
      }
    }
  }

  const archiveSources = await getArchiveDefaultAudioSources();
  for (const src of archiveSources) {
    if (!seenUrls.has(src.url)) {
      seenUrls.add(src.url);
      combined.push(src);
    }
  }

  return combined;
}

export async function handleGetDefaultAudio(_req: Request) {
  if (IS_DEMO_MODE) return jsonResponse([]);

  try {
    const response: GetDefaultAudioType = await collectDefaultAudioSources();
    return jsonResponse(response);
  } catch (error) {
    console.error("Failed to list default audio files:", error);
    return errorResponse("Failed to list default audio files", 500);
  }
}
