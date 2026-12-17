import { PutBucketCorsCommand, S3Client } from "@aws-sdk/client-s3";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { REVIEW_LIMITS, reviewPartCount, reviewPartSize } from "../lib/music-review";
import * as storage from "./music-review-storage";

// Runs against the storage in MUSIC_REVIEW_S3_*. It creates and deletes its own objects,
// and replaces the bucket's CORS rule, so use a disposable bucket.
const SITE = "https://labels.example";

describe.skipIf(process.env.MUSIC_REVIEW_STORAGE_TEST !== "1")("music review on S3-compatible storage", () => {
  const prefix = `music-review-test/${crypto.randomUUID()}`;
  const key = `${prefix}/original.wav`;
  const previewKey = `${prefix}/preview.m4a`;
  const file = randomBytes(101 * 1024 * 1024 + 7);
  const partCount = reviewPartCount(file.length);
  const signal = new AbortController().signal;
  let directory: string;

  const part = (number: number) => file.subarray((number - 1) * REVIEW_LIMITS.partBytes, number * REVIEW_LIMITS.partBytes);
  const put = (url: string, body: Uint8Array) => fetch(url, { method: "PUT", body: new Uint8Array(body), headers: { Origin: SITE } });

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "review-storage-"));
    const { server, bucket } = storage.requireReviewStorage();
    await (server as S3Client).send(new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: { CORSRules: [{
        AllowedOrigins: [SITE], AllowedMethods: ["PUT"], AllowedHeaders: ["*"], ExposeHeaders: ["ETag"], MaxAgeSeconds: 3600,
      }] },
    }));
  });

  afterAll(async () => {
    await storage.deleteReviewObject(key);
    await storage.deleteReviewObject(previewKey);
    await rm(directory, { recursive: true, force: true });
  });

  it("uploads more than 100 MB in parts a browser can send", async () => {
    const uploadId = await storage.startReviewUpload(key);
    const url = await storage.signReviewPart(key, uploadId, 1, part(1).length);
    const preflight = await fetch(url, { method: "OPTIONS", headers: { Origin: SITE, "Access-Control-Request-Method": "PUT" } });
    expect(preflight.ok).toBe(true);
    expect(preflight.headers.get("access-control-allow-origin")).toBe(SITE);

    const parts = await Promise.all(Array.from({ length: partCount }, async (_, index) => {
      const body = part(index + 1);
      expect(body.length).toBe(reviewPartSize(file.length, index + 1));
      const response = await put(await storage.signReviewPart(key, uploadId, index + 1, body.length), body);
      expect(response.status).toBe(200);
      expect(response.headers.get("access-control-allow-origin")).toBe(SITE);
      expect(response.headers.get("access-control-expose-headers")?.toLowerCase()).toContain("etag");
      return { partNumber: index + 1, etag: response.headers.get("etag")! };
    }));
    expect(await storage.finishReviewUpload(key, uploadId, parts)).toBe(file.length);
    // A retry after a lost response finds the finished object.
    expect(await storage.finishReviewUpload(key, uploadId, parts)).toBe(file.length);

    const path = join(directory, "original.wav");
    await storage.downloadReviewObject(key, path, file.length, signal);
    expect((await readFile(path)).equals(file)).toBe(true);
    await expect(storage.downloadReviewObject(key, path, 1024, signal)).rejects.toThrow("larger than declared");
  }, 120_000);

  it("refuses a part of another size, a wrong ETag and anything after an abort", async () => {
    const aborted = `${prefix}/aborted.wav`;
    const uploadId = await storage.startReviewUpload(aborted);
    const url = await storage.signReviewPart(aborted, uploadId, 1, 1024);
    expect((await put(url, part(1).subarray(0, 2048))).status).toBe(403);
    expect((await put(url, part(1).subarray(0, 1024))).status).toBe(200);
    expect(await storage.finishReviewUpload(aborted, uploadId, [{ partNumber: 1, etag: `"${"0".repeat(32)}"` }])).toBeNull();
    await storage.abortReviewUpload(aborted, uploadId);
    await storage.abortReviewUpload(aborted, uploadId);
    expect((await put(url, part(1).subarray(0, 1024))).status).toBe(404);
    expect(await storage.finishReviewUpload(aborted, uploadId, [{ partNumber: 1, etag: `"${"0".repeat(32)}"` }])).toBeNull();
  }, 60_000);

  it("plays ranges from a signed URL only, until it expires or the object is deleted", async () => {
    const path = join(directory, "preview.m4a");
    const preview = file.subarray(0, 3 * 1024 * 1024);
    await writeFile(path, preview);
    await storage.uploadReviewPreview(previewKey, path, signal);
    const url = await storage.signReviewPlayback(previewKey);

    const probe = await fetch(url, { headers: { Range: "bytes=0-1" } });
    expect(probe.status).toBe(206);
    expect(probe.headers.get("content-range")).toBe(`bytes 0-1/${preview.length}`);
    expect(probe.headers.get("content-type")).toBe("audio/mp4");
    expect(probe.headers.get("content-disposition")).toBe("inline");
    expect(probe.headers.get("cache-control")).toBe("private, max-age=3600");
    const middle = await fetch(url, { headers: { Range: "bytes=1000000-1999999" } });
    expect(middle.status).toBe(206);
    expect(Buffer.from(await middle.arrayBuffer()).equals(preview.subarray(1_000_000, 2_000_000))).toBe(true);
    const tail = await fetch(url, { headers: { Range: "bytes=3000000-" } });
    expect(tail.headers.get("content-range")).toBe(`bytes 3000000-${preview.length - 1}/${preview.length}`);

    const refused = async (address: string | URL) => expect((await fetch(address)).status).toBe(403);
    const unsigned = new URL(url);
    unsigned.search = "";
    await refused(unsigned);
    const otherKey = new URL(url);
    otherKey.pathname = otherKey.pathname.replace("preview.m4a", "original.wav");
    await refused(otherKey);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 61 * 60 * 1000 });
    const expired = await storage.signReviewPlayback(previewKey).finally(() => vi.useRealTimers());
    await refused(expired);

    await storage.deleteReviewObject(previewKey);
    await storage.deleteReviewObject(previewKey);
    expect((await fetch(url)).status).toBe(404);
  }, 60_000);
});
