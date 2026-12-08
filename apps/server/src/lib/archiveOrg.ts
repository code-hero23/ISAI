import type { AudioSourceType } from "@beatsync/shared";

const ARCHIVE_METADATA_BASE = "https://archive.org/metadata";
const ARCHIVE_DOWNLOAD_BASE = "https://archive.org/download";
const AUDIO_EXTENSION_RE = /\.(mp3|m4a|ogg|aac|wav|webm)$/i;
const DEFAULT_MAX_TRACKS = 200;

interface ArchiveMetadataFile {
  name?: string;
  format?: string;
}

interface ArchiveMetadataResponse {
  files?: ArchiveMetadataFile[];
}

/**
 * Parses comma- or whitespace-separated Internet Archive identifiers or details URLs.
 */
export function parseArchiveItemIds(raw: string | undefined): string[] {
  if (!raw) return [];

  const seen = new Set<string>();
  const ids: string[] = [];

  for (const token of raw.split(/[\s,]+/)) {
    const trimmed = token.trim();
    if (!trimmed) continue;

    let itemId = trimmed;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      try {
        const parsed = new URL(trimmed);
        const segments = parsed.pathname.split("/").filter(Boolean);
        // Handle https://archive.org/details/<id> or https://archive.org/metadata/<id>
        if (segments.length >= 2 && (segments[0] === "details" || segments[0] === "metadata")) {
          itemId = decodeURIComponent(segments[1]);
        } else if (segments.length >= 1) {
          itemId = decodeURIComponent(segments[segments.length - 1]);
        }
      } catch {
        continue;
      }
    }

    if (itemId && !seen.has(itemId)) {
      seen.add(itemId);
      ids.push(itemId);
    }
  }

  return ids;
}

function encodePathSegments(path: string): string {
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

/**
 * Fetches direct audio URLs from an Internet Archive item's metadata manifest.
 * Prefers MP3/VBR MP3 files when present so mobile devices decode fast.
 */
export async function fetchArchiveItemAudioTracks(itemId: string): Promise<AudioSourceType[]> {
  const response = await fetch(`${ARCHIVE_METADATA_BASE}/${encodeURIComponent(itemId)}`);
  if (!response.ok) {
    throw new Error(`Archive.org metadata error for ${itemId}: HTTP ${response.status}`);
  }

  const data = (await response.json()) as ArchiveMetadataResponse;
  const files = Array.isArray(data.files) ? data.files : [];

  const audioFiles = files.filter((f): f is ArchiveMetadataFile & { name: string } => {
    if (!f.name || f.name.endsWith("/")) return false;
    return f.format === "VBR MP3" || AUDIO_EXTENSION_RE.test(f.name);
  });

  // Prefer MP3s first so mobile decodes cleanly even when source FLACs also exist
  const mp3Files = audioFiles.filter((f) => f.format === "VBR MP3" || /\.mp3$/i.test(f.name));
  const selected = mp3Files.length > 0 ? mp3Files : audioFiles;

  return selected.map((f) => ({
    url: `${ARCHIVE_DOWNLOAD_BASE}/${encodeURIComponent(itemId)}/${encodePathSegments(f.name)}`,
  }));
}

/**
 * Returns default audio tracks from configured ARCHIVE_ORG_ITEMS (up to 200 tracks).
 */
export async function getArchiveDefaultAudioSources(maxTracks = DEFAULT_MAX_TRACKS): Promise<AudioSourceType[]> {
  const itemIds = parseArchiveItemIds(process.env.ARCHIVE_ORG_ITEMS);
  if (itemIds.length === 0) return [];

  const results = await Promise.allSettled(itemIds.map((id) => fetchArchiveItemAudioTracks(id)));
  const seenUrls = new Set<string>();
  const combined: AudioSourceType[] = [];

  for (const result of results) {
    if (result.status !== "fulfilled") {
      console.warn("Failed to fetch Archive.org item tracks:", result.reason);
      continue;
    }

    for (const track of result.value) {
      if (!seenUrls.has(track.url)) {
        seenUrls.add(track.url);
        combined.push(track);
        if (combined.length >= maxTracks) {
          return combined;
        }
      }
    }
  }

  return combined;
}
