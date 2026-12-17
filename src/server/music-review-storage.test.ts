import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const R2 = {
  R2_ENDPOINT: "https://account.r2.cloudflarestorage.com", R2_ACCESS_KEY_ID: "r2-key", R2_SECRET_ACCESS_KEY: "r2-secret",
  R2_BUCKET: "public-media", R2_REVIEW_PRIVATE_BUCKET: "r2-review",
};
const SEPARATE = {
  MUSIC_REVIEW_S3_ENDPOINT: "http://review-storage:7070", MUSIC_REVIEW_S3_PUBLIC_ENDPOINT: "https://audio.example.com",
  MUSIC_REVIEW_S3_REGION: "eu-test-1", MUSIC_REVIEW_S3_ACCESS_KEY_ID: "own-key", MUSIC_REVIEW_S3_SECRET_ACCESS_KEY: "own-secret",
  MUSIC_REVIEW_S3_BUCKET: "own-review",
};

async function load(env: Record<string, string>) {
  for (const name of [...Object.keys(R2), ...Object.keys(SEPARATE), "R2_ACCOUNT_ID"]) vi.stubEnv(name, env[name] ?? "");
  return import("./music-review-storage");
}

describe("music review storage configuration", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllEnvs());

  it("uses the private R2 bucket when no separate setting is present", async () => {
    const storage = await load(R2);
    const url = new URL(await storage.signReviewPlayback("a/preview.m4a"));
    expect(url.origin + url.pathname).toBe("https://account.r2.cloudflarestorage.com/r2-review/a/preview.m4a");
    expect(url.searchParams.get("X-Amz-Credential")).toMatch(/^r2-key\/\d+\/auto\//);
  });

  it("signs browser URLs for the public endpoint and sends server calls to the internal one", async () => {
    const storage = await load({ ...R2, ...SEPARATE });
    const part = new URL(await storage.signReviewPart("a/original.wav", "upload", 2, 16));
    const playback = new URL(await storage.signReviewPlayback("a/preview.m4a"));
    expect(part.origin + part.pathname).toBe("https://audio.example.com/own-review/a/original.wav");
    expect(playback.origin + playback.pathname).toBe("https://audio.example.com/own-review/a/preview.m4a");
    expect(part.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;host");
    expect(part.searchParams.get("X-Amz-Credential")).toMatch(/^own-key\/\d+\/eu-test-1\//);

    const { server, bucket } = storage.requireReviewStorage();
    expect(bucket).toBe("own-review");
    expect(await server.config.endpoint?.()).toMatchObject({ protocol: "http:", hostname: "review-storage", port: 7070 });
  });

  it("bounds server requests so a stalled storage cannot hold transactions or the job worker", async () => {
    const storage = await load({ ...R2, ...SEPARATE });
    const { server } = storage.requireReviewStorage();
    const handler = server.config.requestHandler as unknown as { configProvider: Promise<{ connectionTimeout?: number; socketTimeout?: number }> };
    const { connectionTimeout, socketTimeout } = await handler.configProvider;
    expect(connectionTimeout).toBeLessThanOrEqual(5_000);
    expect(socketTimeout).toBeLessThanOrEqual(30_000);
    expect(await server.config.maxAttempts()).toBeLessThanOrEqual(2);
  });

  it.each(Object.keys(SEPARATE))("stays closed without %s, even when R2 is configured", async missing => {
    const storage = await load({ ...R2, ...SEPARATE, [missing]: " " });
    expect(storage.reviewStorageConfigured()).toBe(false);
    expect(() => storage.requireReviewStorage()).toThrowError(expect.objectContaining({ status: 503, code: "review_storage_unavailable" }));
  });

  it.each([
    ["the public media bucket", { MUSIC_REVIEW_S3_BUCKET: R2.R2_BUCKET }],
    ["the public hostname for server calls", { MUSIC_REVIEW_S3_ENDPOINT: SEPARATE.MUSIC_REVIEW_S3_PUBLIC_ENDPOINT }],
    ["swapped endpoints", {
      MUSIC_REVIEW_S3_ENDPOINT: SEPARATE.MUSIC_REVIEW_S3_PUBLIC_ENDPOINT, MUSIC_REVIEW_S3_PUBLIC_ENDPOINT: SEPARATE.MUSIC_REVIEW_S3_ENDPOINT,
    }],
    ["an endpoint with a path", { MUSIC_REVIEW_S3_PUBLIC_ENDPOINT: "https://audio.example.com/storage" }],
    ["an endpoint without a scheme", { MUSIC_REVIEW_S3_ENDPOINT: "review-storage:7070" }],
  ])("stays closed with %s", async (_name, change) => {
    expect((await load({ ...R2, ...SEPARATE, ...change })).reviewStorageConfigured()).toBe(false);
  });

  it.each([
    ["no review bucket", { R2_REVIEW_PRIVATE_BUCKET: "" }],
    ["the public media bucket", { R2_REVIEW_PRIVATE_BUCKET: R2.R2_BUCKET }],
    ["no credentials", { R2_SECRET_ACCESS_KEY: "" }],
  ])("keeps R2 closed with %s", async (_name, change) => {
    expect((await load({ ...R2, ...change })).reviewStorageConfigured()).toBe(false);
  });
});
