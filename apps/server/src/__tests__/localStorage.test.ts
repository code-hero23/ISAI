import { afterEach, describe, expect, it } from "bun:test";
import {
  deleteLocalAudioByUrl,
  deleteLocalRoomFiles,
  getLocalUploadUrls,
  getPublicServerOrigin,
  isR2Configured,
  saveLocalUpload,
  serveLocalAudio,
} from "@/lib/localStorage";

describe("Local Storage Fallback", () => {
  const testRoomId = "localtest99";

  afterEach(async () => {
    await deleteLocalRoomFiles(testRoomId);
  });

  it("reports R2 unconfigured when S3 env vars are absent", () => {
    const prevBucket = process.env.S3_BUCKET_NAME;
    delete process.env.S3_BUCKET_NAME;
    try {
      expect(isR2Configured()).toBe(false);
    } finally {
      if (prevBucket !== undefined) process.env.S3_BUCKET_NAME = prevBucket;
    }
  });

  it("honors x-forwarded-proto and x-forwarded-host for public origin", () => {
    const req = new Request("http://internal:8080/upload/get-presigned-url", {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "beatsync.onrender.com",
      },
    });
    expect(getPublicServerOrigin(req)).toBe("https://beatsync.onrender.com");
  });

  it("saves, serves, deletes individual files, and cleans up room directory", async () => {
    const req = new Request("http://localhost:8080/upload/get-presigned-url");
    const fileName = "my song___123.mp3";
    const { uploadUrl, publicUrl } = getLocalUploadUrls(req, testRoomId, fileName);

    expect(uploadUrl).toBe(
      `http://localhost:8080/upload/local?roomId=${testRoomId}&fileName=${encodeURIComponent(fileName)}`
    );
    expect(publicUrl).toBe(
      `http://localhost:8080/uploads/room-${testRoomId}/${encodeURIComponent(fileName)}`
    );

    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    await saveLocalUpload(testRoomId, fileName, payload);

    const pathname = new URL(publicUrl).pathname;
    const headRes = await serveLocalAudio(pathname, "HEAD");
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("Content-Length")).toBe("5");

    const getRes = await serveLocalAudio(pathname, "GET");
    expect(getRes.status).toBe(200);
    expect(new Uint8Array(await getRes.arrayBuffer())).toEqual(payload);

    await deleteLocalAudioByUrl(publicUrl);
    const missingRes = await serveLocalAudio(pathname, "GET");
    expect(missingRes.status).toBe(404);

    // Save another file, delete via relative /uploads/... path, and verify cleanup
    await saveLocalUpload(testRoomId, "second___456.mp3", payload);
    await deleteLocalAudioByUrl(`/uploads/room-${testRoomId}/second___456.mp3`);
    const missingRelativeRes = await serveLocalAudio(`/uploads/room-${testRoomId}/second___456.mp3`, "GET");
    expect(missingRelativeRes.status).toBe(404);

    await saveLocalUpload(testRoomId, "third___789.mp3", payload);
    const cleanupResult = await deleteLocalRoomFiles(testRoomId);
    expect(cleanupResult.deletedCount).toBe(1);
  });

  it("rejects path traversal attempts", async () => {
    const res = await serveLocalAudio("/uploads/room-localtest99/..%2F..%2Fpackage.json", "GET");
    // basename("../../package.json") -> "package.json" inside room dir, which does not exist -> 404
    expect(res.status).toBe(404);
  });
});
