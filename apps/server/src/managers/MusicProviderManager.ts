import {
  RawSearchResponseSchema,
  SearchParamsSchema,
  StreamResponseSchema,
  TrackParamsSchema,
} from "@beatsync/shared/";
import type { z } from "zod";

const AUDIUS_API_BASE = "https://api.audius.co";
const DEFAULT_LIMIT = 20;
const FALLBACK_ARTWORK =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='150' height='150' viewBox='0 0 150 150'%3E%3Crect width='150' height='150' fill='%23ffedd5'/%3E%3Ctext x='75' y='82' text-anchor='middle' fill='%23f97316' font-size='44'%3E%E2%99%AA%3C/text%3E%3C/svg%3E";

interface AudiusTrack {
  track_id?: number;
  title?: string;
  duration?: number;
  isrc?: string | null;
  genre?: string | null;
  release_date?: string | null;
  created_at?: string | null;
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  artwork?: {
    "150x150"?: string;
    "480x480"?: string;
    "1000x1000"?: string;
  } | null;
  stream?: {
    url?: string;
  } | null;
  user?: {
    name?: string;
    handle?: string;
    user_id?: number;
    profile_picture?: {
      "150x150"?: string;
      "480x480"?: string;
      "1000x1000"?: string;
    } | null;
  } | null;
}

function nonEmpty(value: string | null | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : fallback;
}

export class MusicProviderManager {
  private providerUrl: string | undefined;

  constructor() {
    // Lazy initialization - don't throw in constructor for test compatibility
    this.providerUrl = process.env.PROVIDER_URL;
  }

  private async searchAudius(query: string, offset: number): Promise<z.infer<typeof RawSearchResponseSchema>> {
    const searchUrl = new URL("/v1/tracks/search", AUDIUS_API_BASE);
    searchUrl.searchParams.set("query", query);
    searchUrl.searchParams.set("limit", DEFAULT_LIMIT.toString());
    searchUrl.searchParams.set("offset", offset.toString());

    const response = await fetch(searchUrl.toString());
    if (!response.ok) {
      throw new Error(`Audius search HTTP error! status: ${response.status}`);
    }

    const payload = (await response.json()) as { data?: AudiusTrack[] };
    const rawTracks = Array.isArray(payload.data) ? payload.data : [];

    const items = rawTracks
      .filter((t): t is AudiusTrack & { track_id: number } => {
        return typeof t.track_id === "number" && t.is_streamable !== false && !t.is_stream_gated && Boolean(t.stream?.url);
      })
      .map((t) => {
        const smallArt = nonEmpty(t.artwork?.["150x150"] ?? t.user?.profile_picture?.["150x150"], FALLBACK_ARTWORK);
        const thumbArt = nonEmpty(t.artwork?.["480x480"], smallArt);
        const largeArt = nonEmpty(t.artwork?.["1000x1000"], thumbArt);
        const durationSec = Math.max(0, Math.round(t.duration ?? 0));
        const releaseDate = nonEmpty(t.release_date ?? t.created_at, "2024-01-01").slice(0, 10);

        return {
          id: t.track_id,
          title: nonEmpty(t.title, "Untitled"),
          version: null,
          duration: durationSec,
          track_number: 1,
          parental_warning: false,
          isrc: t.isrc ?? null,
          performer: {
            name: nonEmpty(t.user?.name ?? t.user?.handle, "Unknown Artist"),
            id: typeof t.user?.user_id === "number" ? t.user.user_id : 0,
          },
          album: {
            id: String(t.track_id),
            title: nonEmpty(t.genre, "Audius"),
            duration: durationSec,
            parental_warning: false,
            release_date_original: releaseDate,
            image: {
              small: smallArt,
              thumbnail: thumbArt,
              large: largeArt,
            },
          },
        };
      });

    // Expose total >= offset + items.length when a full page comes back so pagination works
    const total = rawTracks.length === DEFAULT_LIMIT ? offset + DEFAULT_LIMIT + 1 : offset + items.length;

    return RawSearchResponseSchema.parse({
      data: {
        tracks: {
          limit: DEFAULT_LIMIT,
          offset,
          total,
          items,
        },
      },
    });
  }

  private async streamAudius(trackId: number): Promise<z.infer<typeof StreamResponseSchema>> {
    const trackUrl = new URL(`/v1/tracks/${trackId}`, AUDIUS_API_BASE);
    const response = await fetch(trackUrl.toString());
    if (!response.ok) {
      throw new Error(`Audius track lookup HTTP error! status: ${response.status}`);
    }

    const payload = (await response.json()) as { data?: AudiusTrack };
    const streamUrl = nonEmpty(payload.data?.stream?.url, `${AUDIUS_API_BASE}/v1/tracks/${trackId}/stream`);

    return StreamResponseSchema.parse({
      success: true,
      data: {
        url: streamUrl,
      },
    });
  }

  async search(query: string, offset = 0): Promise<z.infer<typeof RawSearchResponseSchema>> {
    try {
      const { q, offset: validOffset } = SearchParamsSchema.parse({
        q: query,
        offset,
      });

      if (!this.providerUrl) {
        return await this.searchAudius(q, validOffset);
      }

      const searchUrl = new URL("/api/search", this.providerUrl);
      searchUrl.searchParams.set("q", q);
      searchUrl.searchParams.set("offset", validOffset.toString());

      const response = await fetch(searchUrl.toString());

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: unknown = await response.json();

      return RawSearchResponseSchema.parse(data);
    } catch (error) {
      throw new Error(`Search failed: ${error instanceof Error ? error.message : "Unknown error"}`, { cause: error });
    }
  }

  async stream(trackId: number) {
    try {
      const { id } = TrackParamsSchema.parse({ id: trackId });

      if (!this.providerUrl) {
        return await this.streamAudius(id);
      }

      const streamUrl = new URL("/api/track", this.providerUrl);
      streamUrl.searchParams.set("id", id.toString());

      const response = await fetch(streamUrl.toString());

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: unknown = await response.json();

      return StreamResponseSchema.parse(data);
    } catch (error) {
      throw new Error(`Download failed: ${error instanceof Error ? error.message : "Unknown error"}`, { cause: error });
    }
  }
}

// Export singleton instance
export const MUSIC_PROVIDER_MANAGER = new MusicProviderManager();
