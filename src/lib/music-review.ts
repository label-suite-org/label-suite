import { z } from "zod";

/** Limits and types shared by the Music review API, worker and browser code. */
export const REVIEW_LIMITS = Object.freeze({
  fileBytes: 1024 ** 3,
  orgBytes: 20 * 1024 ** 3,
  durationSeconds: 2 * 60 * 60,
  partBytes: 16 * 1024 ** 2,
  partsPerRequest: 20,
  commentsPerVersion: 500,
  versionsPerTrack: 25,
  name: 80,
  text: 2000,
});
export const REVIEW_TARGET_LUFS = -16;
export const REVIEW_PEAK_CEILING_DBTP = -1;
export const REVIEW_EXTENSIONS = ["wav", "aif", "aiff", "flac"] as const;

export type ReviewStatus = "uploading" | "processing" | "ready" | "failed";

export interface ReviewComment {
  id: string;
  authorName: string;
  body: string;
  timecodeMs: number;
  createdAt: string;
}

/** What a share link reveals about one version. Measurements and file names stay inside the workspace. */
export interface ReviewPlayableVersion {
  id: string;
  number: number;
  durationMs: number;
  peaks: number[];
  createdAt: string;
  comments: ReviewComment[];
}

export interface GuestReview {
  title: string;
  versions: ReviewPlayableVersion[];
}

export interface ReviewVersion extends ReviewPlayableVersion {
  status: ReviewStatus;
  fileName: string;
  sizeBytes: number;
  codec: string | null;
  sampleRate: number | null;
  channels: number | null;
  integratedLufs: number | null;
  truePeakDbtp: number | null;
  gainDb: number | null;
  error: string | null;
}

export interface ReviewWorkspace {
  trackId: string;
  title: string;
  versions: ReviewVersion[];
  linkPath: string | null;
}

export interface ReviewFeedback {
  id: string;
  source: "guest" | "member";
  message: string;
  trackTitle: string | null;
  createdAt: string;
}

const ERROR_MESSAGES: Record<string, string> = {
  unsupported_format: "This file is not a WAV, AIFF or FLAC recording.",
  unsupported_channels: "Only mono and stereo mixes are supported.",
  too_long: "This mix is longer than two hours.",
  invalid_audio: "The audio could not be read. The file may be damaged.",
  processing_limit: "This mix took too long to process.",
};
export function reviewErrorMessage(code: string | null): string {
  return (code && ERROR_MESSAGES[code]) || "Processing failed. Upload the mix again.";
}

export function reviewExtension(fileName: string): string | null {
  const extension = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return extension && (REVIEW_EXTENSIONS as readonly string[]).includes(extension) ? extension : null;
}

export function reviewPartCount(sizeBytes: number): number {
  return Math.ceil(sizeBytes / REVIEW_LIMITS.partBytes);
}

export function reviewPartSize(sizeBytes: number, partNumber: number): number {
  return Math.min(REVIEW_LIMITS.partBytes, sizeBytes - (partNumber - 1) * REVIEW_LIMITS.partBytes);
}

export function formatTimecode(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

// Text is stored as typed and always rendered as text. Control characters and
// bidirectional overrides are removed so a comment cannot disguise its content.
const plainText = (max: number, pattern: RegExp) => z.string()
  .transform(value => value.replace(/\r\n?/g, "\n").replace(pattern, "").trim())
  .pipe(z.string().min(1).max(max));
const multiline = plainText(REVIEW_LIMITS.text, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g);
const singleLine = plainText(REVIEW_LIMITS.name, /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g);
const id = z.uuid();

export const reviewUploadSchema = z.object({
  trackId: z.string().min(1).max(200),
  fileName: z.string().trim().min(1).max(255).refine(value => reviewExtension(value) !== null, "Choose a WAV, AIFF or FLAC file"),
  sizeBytes: z.number().int().positive().max(REVIEW_LIMITS.fileBytes, "Mixes can be up to 1 GB"),
}).strict();
export const reviewPartsSchema = z.object({
  versionId: id,
  partNumbers: z.array(z.number().int().positive()).min(1).max(REVIEW_LIMITS.partsPerRequest),
}).strict();
export const reviewCompleteSchema = z.object({
  versionId: id,
  parts: z.array(z.object({ partNumber: z.number().int().positive(), etag: z.string().min(1).max(200) }).strict())
    .min(1).max(reviewPartCount(REVIEW_LIMITS.fileBytes)),
}).strict();
export const reviewAbortSchema = z.object({
  versionId: id,
  reason: z.enum(["cancelled", "network", "storage", "server"]),
}).strict();
export const reviewCommentSchema = z.object({
  versionId: id,
  name: singleLine,
  body: multiline,
  timecodeMs: z.number().int().min(0).max(REVIEW_LIMITS.durationSeconds * 1000),
}).strict();
export const reviewFeedbackSchema = z.object({ message: multiline }).strict();
/** `code` is MediaError.code (1-4), or 0 when playback was refused without one. */
export const reviewPlaybackErrorSchema = z.object({ versionId: id, code: z.number().int().min(0).max(4) }).strict();
