import { afterEach, describe, expect, it, mock } from "bun:test";
import { MusicProviderManager } from "@/managers/MusicProviderManager";

describe("MusicProviderManager (Audius fallback)", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.PROVIDER_URL;
  });

  it("maps Audius search results when PROVIDER_URL is not set", async () => {
    delete process.env.PROVIDER_URL;
    globalThis.fetch = mock((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : input.toString();
      expect(url).toContain("https://api.audius.co/v1/tracks/search");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              {
                track_id: 101,
                title: "Tamil Beat",
                duration: 185,
                genre: "Electronic",
                release_date: "2024-05-01T00:00:00Z",
                is_streamable: true,
                is_stream_gated: false,
                artwork: {
                  "150x150": "https://example.com/150.jpg",
                  "480x480": "https://example.com/480.jpg",
                  "1000x1000": "https://example.com/1000.jpg",
                },
                stream: { url: "https://node.example/stream/101" },
                user: { name: "DJ Tamil", user_id: 77 },
              },
              {
                track_id: 102,
                title: "Gated Track",
                is_stream_gated: true,
                stream: { url: "https://node.example/stream/102" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }) as unknown as typeof fetch;

    const manager = new MusicProviderManager();
    const res = await manager.search("tamil", 0);

    expect(res.data.tracks.items).toHaveLength(1);
    expect(res.data.tracks.items[0]).toMatchObject({
      id: 101,
      title: "Tamil Beat",
      duration: 185,
      performer: { name: "DJ Tamil", id: 77 },
      album: {
        title: "Electronic",
        image: {
          small: "https://example.com/150.jpg",
          thumbnail: "https://example.com/480.jpg",
          large: "https://example.com/1000.jpg",
        },
      },
    });
  });

  it("resolves Audius stream URL by numeric trackId", async () => {
    delete process.env.PROVIDER_URL;
    globalThis.fetch = mock((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : input.toString();
      expect(url).toBe("https://api.audius.co/v1/tracks/101");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              track_id: 101,
              stream: { url: "https://node.example/cidstream/abc" },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }) as unknown as typeof fetch;

    const manager = new MusicProviderManager();
    const res = await manager.stream(101);
    expect(res.success).toBe(true);
    expect(res.data.url).toBe("https://node.example/cidstream/abc");
  });
});
