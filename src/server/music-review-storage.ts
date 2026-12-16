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

/** Unreleased music must never land in the public media bucket, so there is no fallback. */
export function reviewBucket(): string {
  const bucket = process.env.R2_REVIEW_PRIVATE_BUCKET?.trim();
  if (!bucket || bucket === process.env.R2_BUCKET?.trim()) {
    throw new HttpError("Music review storage is not configured", 503, "review_storage_unavailable");
  }
  return bucket;
}

export function reviewStorageConfigured(): boolean {
  try { reviewBucket(); return true; } catch { return false; }
}

let client: S3Client | null = null;
function storage(): S3Client {
  if (client) return client;
  const { R2_ENDPOINT, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if ((!R2_ENDPOINT && !R2_ACCOUNT_ID) || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new HttpError("Music review storage is not configured", 503, "review_storage_unavailable");
  }
  client = new S3Client({
    region: "auto",
    endpoint: R2_ENDPOINT || `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    // The SDK's default checksums would be signed into browser URLs, where nothing can supply them.
    requestChecksumCalculation: "WHEN_REQUIRED",
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });
  return client;
}

export async function startReviewUpload(key: string): Promise<string> {
  const result = await storage().send(new CreateMultipartUploadCommand({
    Bucket: reviewBucket(), Key: key, ContentType: "application/octet-stream",
  }));
  if (!result.UploadId) throw new Error("Storage returned no upload id");
  return result.UploadId;
}

/** The signature covers Content-Length, so a part cannot be larger than declared. */
export function signReviewPart(key: string, uploadId: string, partNumber: number, sizeBytes: number): Promise<string> {
  return getSignedUrl(storage(), new UploadPartCommand({
    Bucket: reviewBucket(), Key: key, UploadId: uploadId, PartNumber: partNumber, ContentLength: sizeBytes,
  }), { expiresIn: URL_TTL_SECONDS });
}

/** Returns the stored size. A repeated call after a lost response finds the finished object. */
export async function finishReviewUpload(
  key: string, uploadId: string, parts: { partNumber: number; etag: string }[],
): Promise<number | null> {
  try {
    await storage().send(new CompleteMultipartUploadCommand({
      Bucket: reviewBucket(), Key: key, UploadId: uploadId,
      MultipartUpload: { Parts: parts.map(part => ({ PartNumber: part.partNumber, ETag: part.etag })) },
    }));
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (["InvalidPart", "InvalidPartOrder", "EntityTooSmall"].includes(name)) return null;
    if (name !== "NoSuchUpload") throw error;
  }
  try {
    const head = await storage().send(new HeadObjectCommand({ Bucket: reviewBucket(), Key: key }));
    return head.ContentLength ?? null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function abortReviewUpload(key: string, uploadId: string): Promise<void> {
  try {
    await storage().send(new AbortMultipartUploadCommand({ Bucket: reviewBucket(), Key: key, UploadId: uploadId }));
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

export async function deleteReviewObject(key: string): Promise<void> {
  await storage().send(new DeleteObjectCommand({ Bucket: reviewBucket(), Key: key }));
}

export function signReviewPlayback(key: string): Promise<string> {
  return getSignedUrl(storage(), new GetObjectCommand({
    Bucket: reviewBucket(), Key: key, ResponseContentType: "audio/mp4", ResponseContentDisposition: "inline",
  }), { expiresIn: URL_TTL_SECONDS });
}

export async function downloadReviewObject(key: string, path: string, maxBytes: number, signal: AbortSignal): Promise<void> {
  const object = await storage().send(new GetObjectCommand({ Bucket: reviewBucket(), Key: key }), { abortSignal: signal });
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
  await storage().send(new PutObjectCommand({
    Bucket: reviewBucket(), Key: key, Body: createReadStream(path), ContentLength: (await stat(path)).size, ContentType: "audio/mp4",
  }), { abortSignal: signal });
}

function isMissing(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, $metadata } = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return name === "NotFound" || name === "NoSuchKey" || name === "NoSuchUpload" || $metadata?.httpStatusCode === 404;
}
