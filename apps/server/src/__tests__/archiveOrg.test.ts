import { afterEach, describe, expect, it, mock } from "bun:test";
import { fetchArchiveItemAudioTracks, getArchiveDefaultAudioSources, parseArchiveItemIds } from "@/lib/archiveOrg";

describe("Archive.org Default Audio Loader", () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = process.env.ARCHIVE_ORG_ITEMS;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalEnv === undefined) {
      delete process.env.ARCHIVE_ORG_ITEMS;
    } else {
      process.env.ARCHIVE_ORG_ITEMS = originalEnv;
    }
  });

  it("parses item IDs and archive.org details URLs without duplicates", () => {
    const ids = parseArchiveItemIds(
      "tamil-mix-01, https://archive.org/details/classic-album , tamil-mix-01\nhttps://archive.org/metadata/item-three"
    );
    expect(ids).toEqual(["tamil-mix-01", "classic-album", "item-three"]);
  });

  it("extracts direct MP3 download URLs from item metadata", async () => {
    globalThis.fetch = mock((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : input.toString();
      expect(url).toBe("https://archive.org/metadata/my-mix");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            files: [
              { name: "cover.jpg", format: "JPEG" },
              { name: "01. Kalyana Virundhu.flac", format: "Flac" },
              { name: "01. Kalyana Virundhu.mp3", format: "VBR MP3" },
              { name: "02 Track #2.mp3", format: "VBR MP3" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }) as unknown as typeof fetch;

    const tracks = await fetchArchiveItemAudioTracks("my-mix");
    expect(tracks).toEqual([
      { url: "https://archive.org/download/my-mix/01.%20Kalyana%20Virundhu.mp3" },
      { url: "https://archive.org/download/my-mix/02%20Track%20%232.mp3" },
    ]);
  });

  it("collects tracks across configured ARCHIVE_ORG_ITEMS env var", async () => {
    process.env.ARCHIVE_ORG_ITEMS = "album-one,album-two";
    globalThis.fetch = mock((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.endsWith("/album-one")) {
        return Promise.resolve(
          new Response(JSON.stringify({ files: [{ name: "a.mp3", format: "VBR MP3" }] }), { status: 200 })
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ files: [{ name: "b.mp3", format: "VBR MP3" }] }), { status: 200 })
      );
    }) as unknown as typeof fetch;

    const sources = await getArchiveDefaultAudioSources();
    expect(sources).toEqual([
      { url: "https://archive.org/download/album-one/a.mp3" },
      { url: "https://archive.org/download/album-two/b.mp3" },
    ]);
  });
});
