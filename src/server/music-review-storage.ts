import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, DeleteObjectCommand,
  GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { Readable } from "node:stream";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { HttpError } from "./errors";

const URL_TTL_SECONDS = 60 * 60;

type ReviewStorageConfig = {
  endpoint: string;
  /** Where browsers reach the same storage. Only signed URLs may use it. */
  publicEndpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

/**
 * Music review can use its own S3-compatible storage (`MUSIC_REVIEW_S3_*`) or a private R2 bucket.
 * Unreleased music must never land in the public media bucket or in storage nobody chose,
 * so an incomplete configuration is null and never falls back.
 */
function readConfig(): ReviewStorageConfig | null {
  const env = (name: string) => process.env[name]?.trim() ?? "";
  const separate: ReviewStorageConfig = {
    endpoint: env("MUSIC_REVIEW_S3_ENDPOINT"),
    publicEndpoint: env("MUSIC_REVIEW_S3_PUBLIC_ENDPOINT"),
    region: env("MUSIC_REVIEW_S3_REGION"),
    accessKeyId: env("MUSIC_REVIEW_S3_ACCESS_KEY_ID"),
    secretAccessKey: env("MUSIC_REVIEW_S3_SECRET_ACCESS_KEY"),
    bucket: env("MUSIC_REVIEW_S3_BUCKET"),
  };
  const isSeparate = Object.values(separate).some(Boolean);
  const r2Endpoint = env("R2_ENDPOINT") || (env("R2_ACCOUNT_ID") && `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`);
  const config = isSeparate ? separate : {
    endpoint: r2Endpoint, publicEndpoint: r2Endpoint, region: "auto",
    accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY"), bucket: env("R2_REVIEW_PRIVATE_BUCKET"),
  };
  if (!Object.values(config).every(Boolean) || config.bucket === env("R2_BUCKET")) return null;
  if (isSeparate && !endpointsAreSafe(config)) return null;
  return config;
}

/** Catches swapped or equal endpoints, which would send audio through the public hostname. */
function endpointsAreSafe({ endpoint, publicEndpoint }: ReviewStorageConfig): boolean {
  if (!URL.canParse(endpoint) || !URL.canParse(publicEndpoint)) return false;
  const [internal, external] = [new URL(endpoint), new URL(publicEndpoint)];
  // A path would be part of the signature, and a proxy that removes it would break every URL.
  if ([internal, external].some(url => !/^https?:$/.test(url.protocol) || url.pathname !== "/" || url.search || url.username)) return false;
  return internal.hostname !== external.hostname
    && (external.protocol === "https:" || ["localhost", "127.0.0.1"].includes(external.hostname));
}

export function reviewStorageConfigured(): boolean {
  return readConfig() !== null;
}

let cached: { bucket: string; server: S3Client; browser: S3Client } | null = null;

/** `server` moves audio; `browser` only signs URLs, because a signature is tied to its hostname. */
export function requireReviewStorage() {
  if (cached) return cached;
  const config = readConfig();
  if (!config) throw new HttpError("Music review storage is not configured", 503, "review_storage_unavailable");
  const client = (endpoint: string) => new S3Client({
    region: config.region,
    endpoint,
    forcePathStyle: true,
    // The SDK's default checksums would be signed into browser URLs, where nothing can supply them.
    requestChecksumCalculation: "WHEN_REQUIRED",
    // Storage calls run inside database transactions and the single-slot job worker, so a
    // stalled server must fail instead of holding them. `socketTimeout` ends both a silent
    // server and a transfer that stalls halfway; the two limits leave room for a 1 GiB mix.
    requestHandler: { connectionTimeout: 5_000, socketTimeout: 30_000 },
    maxAttempts: 2,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
  cached = { bucket: config.bucket, server: client(config.endpoint), browser: client(config.publicEndpoint) };
  return cached;
}

export async function startReviewUpload(key: string): Promise<string> {
  const { bucket, server } = requireReviewStorage();
  const result = await server.send(new CreateMultipartUploadCommand({
    Bucket: bucket, Key: key, ContentType: "application/octet-stream",
  }));
  if (!result.UploadId) throw new Error("Storage returned no upload id");
  return result.UploadId;
}

/** The signature covers Content-Length, so a part cannot be larger than declared. */
export function signReviewPart(key: string, uploadId: string, partNumber: number, sizeBytes: number): Promise<string> {
  const { bucket, browser } = requireReviewStorage();
  return getSignedUrl(browser, new UploadPartCommand({
    Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber, ContentLength: sizeBytes,
  }), { expiresIn: URL_TTL_SECONDS });
}

/** Returns the stored size. A repeated call after a lost response finds the finished object. */
export async function finishReviewUpload(
  key: string, uploadId: string, parts: { partNumber: number; etag: string }[],
): Promise<number | null> {
  const { bucket, server } = requireReviewStorage();
  try {
    await server.send(new CompleteMultipartUploadCommand({
      Bucket: bucket, Key: key, UploadId: uploadId,
      MultipartUpload: { Parts: parts.map(part => ({ PartNumber: part.partNumber, ETag: part.etag })) },
    }));
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (["InvalidPart", "InvalidPartOrder", "EntityTooSmall"].includes(name)) return null;
    if (name !== "NoSuchUpload") throw error;
  }
  try {
    const head = await server.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return head.ContentLength ?? null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function abortReviewUpload(key: string, uploadId: string): Promise<void> {
  const { bucket, server } = requireReviewStorage();
  try {
    await server.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }));
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

export async function deleteReviewObject(key: string): Promise<void> {
  const { bucket, server } = requireReviewStorage();
  await server.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

export function signReviewPlayback(key: string): Promise<string> {
  const { bucket, browser } = requireReviewStorage();
  return getSignedUrl(browser, new GetObjectCommand({
    Bucket: bucket, Key: key, ResponseContentType: "audio/mp4", ResponseContentDisposition: "inline",
    // A shared cache in front of the storage would keep serving the mix after the URL expired.
    ResponseCacheControl: "private, max-age=3600",
  }), { expiresIn: URL_TTL_SECONDS });
}

export async function downloadReviewObject(key: string, path: string, maxBytes: number, signal: AbortSignal): Promise<void> {
  const { bucket, server } = requireReviewStorage();
  const object = await server.send(new GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: signal });
  let received = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      done(received > maxBytes ? new Error("Stored object is larger than declared") : null, chunk);
    },
  });
  await pipeline(object.Body as Readable, limit, createWriteStream(path), { signal });
}

export async function uploadReviewPreview(key: string, path: string, signal: AbortSignal): Promise<void> {
  const { bucket, server } = requireReviewStorage();
  await server.send(new PutObjectCommand({
    Bucket: bucket, Key: key, Body: createReadStream(path), ContentLength: (await stat(path)).size, ContentType: "audio/mp4",
  }), { abortSignal: signal });
}

function isMissing(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, $metadata } = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return name === "NotFound" || name === "NoSuchKey" || name === "NoSuchUpload" || $metadata?.httpStatusCode === 404;
}
