import { and, asc, count, desc, eq, inArray, isNull, like, lt, max, ne, sql, sum } from "drizzle-orm";
import { createHmac, randomBytes } from "node:crypto";
import type { z } from "zod";
import {
  fan_rate_limits, job_runs, music_review_comments as comments, music_review_feedback as feedback,
  music_review_links as links, music_review_versions as versions, orgs, releases, tracks,
} from "../db/schema";
import { db } from "../lib/db";
import {
  REVIEW_LIMITS, reviewErrorMessage, reviewExtension, reviewPartCount, reviewPartSize,
  type GuestReview, type ReviewComment, type ReviewFeedback, type ReviewVersion, type ReviewWorkspace,
  type reviewAbortSchema, type reviewCommentSchema, type reviewCompleteSchema, type reviewPartsSchema,
  type reviewPlaybackErrorSchema, type reviewUploadSchema,
} from "../lib/music-review";
import { HttpError, NotFoundError } from "./errors";
import {
  abortReviewUpload, deleteReviewObject, finishReviewUpload, requireReviewStorage, signReviewPart, signReviewPlayback, startReviewUpload,
} from "./music-review-storage";
import { errorClass, logEvent } from "./observability";
import { tenantStorageKey } from "./storage";

type VersionRow = typeof versions.$inferSelect;

// ─── Access switch ──────────────────────────────────────

export async function isReviewEnabled(orgId: string): Promise<boolean> {
  const [org] = await db.select({ enabled: orgs.music_review_enabled }).from(orgs).where(eq(orgs.id, orgId));
  return org?.enabled ?? false;
}

export async function requireReviewEnabled(orgId: string): Promise<void> {
  if (!await isReviewEnabled(orgId)) throw new NotFoundError("Music review is not available");
}

export async function setReviewEnabled(orgId: string, enabled: boolean): Promise<void> {
  await db.update(orgs).set({ music_review_enabled: enabled }).where(eq(orgs.id, orgId));
  logEvent({ severity: "info", event: "music_review.access_changed", orgId, outcome: enabled ? "enabled" : "disabled" });
}

// ─── Uploads ────────────────────────────────────────────

export async function createReviewUpload(orgId: string, userId: string, input: z.output<typeof reviewUploadSchema>) {
  requireReviewStorage();
  const [track] = await db.select({ id: tracks.id }).from(tracks).where(and(eq(tracks.org_id, orgId), eq(tracks.id, input.trackId)));
  if (!track) throw new NotFoundError("Track not found");
  // Serialize quota checks, so parallel uploads cannot each claim the last of the space.
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`music-review:${orgId}`}, 0))`);
  await removeAbandonedUploads(orgId);
  const [usage] = await db.select({ bytes: sum(versions.size_bytes) }).from(versions).where(eq(versions.org_id, orgId));
  if (Number(usage.bytes ?? 0) + input.sizeBytes > REVIEW_LIMITS.orgBytes) {
    throw new HttpError("Music review storage is full. Delete versions you no longer need.", 409, "review_quota_exceeded");
  }
  // The quota counts bytes only; without a row cap, endless tiny uploads would fill the track.
  const [trackVersions] = await db.select({ total: count() }).from(versions)
    .where(and(eq(versions.org_id, orgId), eq(versions.track_id, track.id)));
  if (trackVersions.total >= REVIEW_LIMITS.versionsPerTrack) {
    throw new HttpError("This track has reached its version limit. Delete versions you no longer need.", 409);
  }
  const id = crypto.randomUUID();
  const key = tenantStorageKey(orgId, `music-review/${id}/original.${reviewExtension(input.fileName)}`);
  const uploadId = await startReviewUpload(key);
  try {
    await db.insert(versions).values({
      id, org_id: orgId, track_id: track.id, file_name: input.fileName, size_bytes: input.sizeBytes,
      storage_key: key, upload_id: uploadId, uploaded_by: userId,
    });
  } catch (error) {
    await abortReviewUpload(key, uploadId).catch(() => {});
    throw error;
  }
  return { versionId: id, partBytes: REVIEW_LIMITS.partBytes, partCount: reviewPartCount(input.sizeBytes) };
}

export async function signReviewParts(orgId: string, input: z.output<typeof reviewPartsSchema>) {
  const version = await findVersion(orgId, input.versionId);
  if (version.status !== "uploading") throw new HttpError("This upload is already finished", 409);
  const partCount = reviewPartCount(version.size_bytes);
  if (input.partNumbers.some(part => part > partCount)) throw new HttpError("Invalid upload part", 400);
  return {
    parts: await Promise.all(input.partNumbers.map(async partNumber => ({
      partNumber,
      url: await signReviewPart(version.storage_key, version.upload_id, partNumber, reviewPartSize(version.size_bytes, partNumber)),
    }))),
  };
}

/**
 * Returns `rejected` instead of throwing when the stored file is wrong, so the
 * caller's transaction still commits the removal. Safe to repeat.
 */
export async function completeReviewUpload(
  orgId: string, input: z.output<typeof reviewCompleteSchema>,
): Promise<{ rejected: true } | { rejected: false; versionId: string; number: number }> {
  const version = await findVersion(orgId, input.versionId, true);
  if (version.version_number !== null) return { rejected: false, versionId: version.id, number: version.version_number };
  const parts = [...input.parts].sort((a, b) => a.partNumber - b.partNumber);
  if (parts.length !== reviewPartCount(version.size_bytes) || parts.some((part, index) => part.partNumber !== index + 1)) {
    throw new HttpError("Some upload parts are missing", 400);
  }
  const storedBytes = await finishReviewUpload(version.storage_key, version.upload_id, parts);
  if (storedBytes !== version.size_bytes) {
    await removeObjects(version);
    await db.delete(versions).where(and(eq(versions.org_id, orgId), eq(versions.id, version.id)));
    logUpload(orgId, version, "rejected");
    return { rejected: true };
  }
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`music-review-track:${version.track_id}`}, 0))`);
  const [latest] = await db.select({ number: max(versions.version_number) }).from(versions)
    .where(and(eq(versions.org_id, orgId), eq(versions.track_id, version.track_id)));
  const number = (latest.number ?? 0) + 1;
  const jobId = `job_${crypto.randomUUID()}`;
  await db.insert(job_runs).values({
    id: jobId, org_id: orgId, job_type: "music_review_process", trigger: "api",
    payload: { versionId: version.id }, idempotency_key: version.id, max_attempts: 3,
  });
  await db.update(versions).set({ status: "processing", version_number: number, job_id: jobId })
    .where(and(eq(versions.org_id, orgId), eq(versions.id, version.id)));
  logUpload(orgId, version, "succeeded");
  return { rejected: false, versionId: version.id, number };
}

export async function abortReviewVersion(orgId: string, input: z.output<typeof reviewAbortSchema>): Promise<void> {
  const version = await findVersion(orgId, input.versionId, true);
  if (version.status !== "uploading") throw new HttpError("This upload is already finished", 409);
  await removeObjects(version);
  await db.delete(versions).where(and(eq(versions.org_id, orgId), eq(versions.id, version.id)));
  logUpload(orgId, version, input.reason === "cancelled" ? "cancelled" : "failed", input.reason);
}

export async function deleteReviewVersion(orgId: string, versionId: string): Promise<void> {
  const version = await findVersion(orgId, versionId, true);
  // Objects first: if storage fails, the row remains and deletion can be repeated.
  await removeObjects(version);
  await db.delete(versions).where(and(eq(versions.org_id, orgId), eq(versions.id, version.id)));
}

async function removeAbandonedUploads(orgId: string): Promise<void> {
  const abandoned = await db.select().from(versions).where(and(
    eq(versions.org_id, orgId), eq(versions.status, "uploading"), lt(versions.created_at, new Date(Date.now() - 24 * 60 * 60 * 1000)),
  )).for("update", { skipLocked: true });
  for (const version of abandoned) {
    try {
      await removeObjects(version);
      await db.delete(versions).where(and(eq(versions.org_id, orgId), eq(versions.id, version.id)));
      logUpload(orgId, version, "failed", "abandoned");
    } catch (error) {
      logEvent({ severity: "warn", event: "music_review.cleanup", orgId, outcome: "failed", versionId: version.id, errorClass: errorClass(error) });
    }
  }
}

async function removeObjects(version: VersionRow): Promise<void> {
  if (version.status === "uploading") await abortReviewUpload(version.storage_key, version.upload_id);
  await deleteReviewObject(version.storage_key);
  if (version.preview_key) await deleteReviewObject(version.preview_key);
}

async function findVersion(orgId: string, versionId: string, lock = false): Promise<VersionRow> {
  const query = db.select().from(versions).where(and(eq(versions.org_id, orgId), eq(versions.id, versionId)));
  const [version] = lock ? await query.for("update") : await query;
  if (!version) throw new NotFoundError("Version not found");
  return version;
}

function logUpload(orgId: string, version: VersionRow, outcome: string, reason?: string): void {
  const problem = outcome === "failed" || outcome === "rejected";
  logEvent({
    severity: problem ? "warn" : "info", event: "music_review.upload", orgId, outcome, versionId: version.id,
    sizeBytes: version.size_bytes, durationMs: Date.now() - version.created_at.getTime(), ...(reason ? { reason } : {}),
  });
}

// ─── Workspace views ────────────────────────────────────

export async function getReviewWorkspace(orgId: string, trackId: string): Promise<ReviewWorkspace> {
  const [track] = await db.select({ id: tracks.id, title: tracks.title }).from(tracks)
    .where(and(eq(tracks.org_id, orgId), eq(tracks.id, trackId)));
  if (!track) throw new NotFoundError("Track not found");
  const rows = await db.select({ version: versions, jobStatus: job_runs.status }).from(versions)
    .leftJoin(job_runs, and(eq(job_runs.org_id, versions.org_id), eq(job_runs.id, versions.job_id)))
    .where(and(eq(versions.org_id, orgId), eq(versions.track_id, trackId), ne(versions.status, "uploading")))
    .orderBy(desc(versions.version_number));
  const byVersion = await commentsByVersion(orgId, rows.map(row => row.version.id));
  const [link] = await db.select({ token: links.token }).from(links)
    .where(and(eq(links.org_id, orgId), eq(links.track_id, trackId), isNull(links.revoked_at)));
  return {
    trackId: track.id,
    title: track.title,
    linkPath: link ? reviewPath(orgId, link.token) : null,
    versions: rows.map(({ version, jobStatus }): ReviewVersion => {
      // A worker killed on its last attempt fails the job without reaching the version.
      const status = version.status === "processing" && (jobStatus === "failed" || jobStatus === "cancelled") ? "failed" : version.status;
      return {
        ...playable(version, byVersion), status, fileName: version.file_name, sizeBytes: version.size_bytes, codec: version.codec,
        sampleRate: version.sample_rate, channels: version.channels, integratedLufs: version.integrated_lufs,
        truePeakDbtp: version.true_peak_dbtp, gainDb: version.gain_db,
        error: status === "failed" ? reviewErrorMessage(version.error_code) : null,
      };
    }),
  };
}

export async function listReviewTracks(orgId: string) {
  return db.select({
    id: tracks.id, title: tracks.title, version: tracks.version, releaseTitle: releases.title,
    versionCount: sql<number>`(select count(*)::int from ${versions} where ${versions.org_id} = ${orgId} and ${versions.track_id} = ${tracks.id} and ${versions.version_number} is not null)`,
  }).from(tracks).leftJoin(releases, and(eq(releases.org_id, tracks.org_id), eq(releases.id, tracks.release_id)))
    .where(eq(tracks.org_id, orgId)).orderBy(asc(tracks.title), asc(tracks.id));
}

export async function playReviewVersion(orgId: string, versionId: string): Promise<{ url: string }> {
  const version = await findVersion(orgId, versionId);
  if (version.status !== "ready" || !version.preview_key) throw new NotFoundError("Version not found");
  return { url: await signReviewPlayback(version.preview_key) };
}

export async function deleteReviewComment(orgId: string, commentId: string): Promise<void> {
  const removed = await db.delete(comments).where(and(eq(comments.org_id, orgId), eq(comments.id, commentId))).returning({ id: comments.id });
  if (!removed.length) throw new NotFoundError("Comment not found");
}

// ─── Share links ────────────────────────────────────────

const reviewPath = (orgId: string, token: string) => `/review/${orgId}/${token}`;

export async function createReviewLink(orgId: string, userId: string, trackId: string): Promise<{ linkPath: string }> {
  const [track] = await db.select({ id: tracks.id }).from(tracks).where(and(eq(tracks.org_id, orgId), eq(tracks.id, trackId)));
  if (!track) throw new NotFoundError("Track not found");
  await db.insert(links).values({ id: crypto.randomUUID(), org_id: orgId, track_id: trackId, token: randomBytes(32).toString("hex"), created_by: userId })
    .onConflictDoNothing();
  const [link] = await db.select({ token: links.token }).from(links)
    .where(and(eq(links.org_id, orgId), eq(links.track_id, trackId), isNull(links.revoked_at)));
  return { linkPath: reviewPath(orgId, link.token) };
}

export async function revokeReviewLink(orgId: string, trackId: string): Promise<void> {
  await db.update(links).set({ revoked_at: new Date() })
    .where(and(eq(links.org_id, orgId), eq(links.track_id, trackId), isNull(links.revoked_at)));
}

/** Resolves a share link to its track, or null when it is unknown, revoked or switched off. */
async function openLink(orgId: string, token: string) {
  const [row] = await db.select({ linkId: links.id, trackId: tracks.id, title: tracks.title }).from(links)
    .innerJoin(orgs, eq(orgs.id, links.org_id))
    .innerJoin(tracks, and(eq(tracks.org_id, links.org_id), eq(tracks.id, links.track_id)))
    .where(and(eq(links.org_id, orgId), eq(links.token, token), isNull(links.revoked_at), eq(orgs.music_review_enabled, true)));
  return row ?? null;
}

async function requireLink(orgId: string, token: string) {
  const link = await openLink(orgId, token);
  if (!link) throw new NotFoundError("This review link is unavailable");
  return link;
}

async function requireLinkedVersion(orgId: string, trackId: string, versionId: string): Promise<VersionRow> {
  const version = await findVersion(orgId, versionId);
  if (version.track_id !== trackId || version.status !== "ready") throw new NotFoundError("Version not found");
  return version;
}

// ─── Guests ─────────────────────────────────────────────

/** Only finished versions, newest first. */
export async function getGuestReview(orgId: string, token: string): Promise<GuestReview | null> {
  const link = await openLink(orgId, token);
  if (!link) return null;
  const rows = await db.select().from(versions)
    .where(and(eq(versions.org_id, orgId), eq(versions.track_id, link.trackId), eq(versions.status, "ready")))
    .orderBy(desc(versions.version_number));
  const byVersion = await commentsByVersion(orgId, rows.map(row => row.id));
  return { title: link.title, versions: rows.map(row => playable(row, byVersion)) };
}

export async function playGuestVersion(
  orgId: string, token: string, versionId: string, clientAddress: string,
): Promise<{ url: string }> {
  const link = await requireLink(orgId, token);
  const version = await requireLinkedVersion(orgId, link.trackId, versionId);
  await takeLimit(orgId, `play:${link.linkId}:${clientAddress}`, 60, 10);
  return { url: await signReviewPlayback(version.preview_key!) };
}

export async function addGuestComment(
  orgId: string, token: string, input: z.output<typeof reviewCommentSchema>, clientAddress: string,
): Promise<ReviewComment> {
  const link = await requireLink(orgId, token);
  const version = await requireLinkedVersion(orgId, link.trackId, input.versionId);
  await takeLimit(orgId, `comment:${link.linkId}:${clientAddress}`, 30, 10);
  await takeLimit(orgId, `comment:${link.linkId}`, 200, 60);
  const [existing] = await db.select({ total: count() }).from(comments)
    .where(and(eq(comments.org_id, orgId), eq(comments.version_id, version.id)));
  if (existing.total >= REVIEW_LIMITS.commentsPerVersion) throw new HttpError("This version has reached its comment limit", 409);
  const [row] = await db.insert(comments).values({
    id: crypto.randomUUID(), org_id: orgId, version_id: version.id, author_name: input.name, body: input.body,
    timecode_ms: Math.min(input.timecodeMs, version.duration_ms ?? 0),
  }).returning();
  return toComment(row);
}

export async function addGuestFeedback(orgId: string, token: string, message: string, clientAddress: string): Promise<void> {
  const link = await requireLink(orgId, token);
  await takeLimit(orgId, `feedback:${link.linkId}:${clientAddress}`, 5, 10);
  await takeLimit(orgId, `feedback:${link.linkId}`, 30, 60);
  await insertFeedback(orgId, "guest", message, link.trackId);
}

export async function recordGuestPlaybackError(
  orgId: string, token: string, input: z.output<typeof reviewPlaybackErrorSchema>, clientAddress: string,
): Promise<void> {
  const link = await requireLink(orgId, token);
  await requireLinkedVersion(orgId, link.trackId, input.versionId);
  await takeLimit(orgId, `playback:${link.linkId}:${clientAddress}`, 30, 10);
  logPlaybackError(orgId, "guest", input);
}

export async function recordMemberPlaybackError(orgId: string, input: z.output<typeof reviewPlaybackErrorSchema>): Promise<void> {
  await findVersion(orgId, input.versionId);
  logPlaybackError(orgId, "member", input);
}

function logPlaybackError(orgId: string, source: string, input: z.output<typeof reviewPlaybackErrorSchema>): void {
  logEvent({ severity: "warn", event: "music_review.playback_error", orgId, outcome: "failed", source, versionId: input.versionId, mediaErrorCode: input.code });
}

// ─── Alpha feedback ─────────────────────────────────────

export async function addMemberFeedback(orgId: string, userId: string, message: string): Promise<void> {
  await takeLimit(orgId, `feedback:member:${userId}`, 20, 60);
  await insertFeedback(orgId, "member", message, null);
}

async function insertFeedback(orgId: string, source: "guest" | "member", message: string, trackId: string | null): Promise<void> {
  await db.insert(feedback).values({ id: crypto.randomUUID(), org_id: orgId, source, message, track_id: trackId });
  logEvent({ severity: "info", event: "music_review.feedback", orgId, outcome: "received", source });
}

export async function listReviewFeedback(orgId: string): Promise<ReviewFeedback[]> {
  const rows = await db.select({ row: feedback, trackTitle: tracks.title }).from(feedback)
    .leftJoin(tracks, and(eq(tracks.org_id, feedback.org_id), eq(tracks.id, feedback.track_id)))
    .where(eq(feedback.org_id, orgId)).orderBy(desc(feedback.created_at)).limit(200);
  return rows.map(({ row, trackTitle }) => ({
    id: row.id, source: row.source, message: row.message, trackTitle, createdAt: row.created_at.toISOString(),
  }));
}

// ─── Helpers ────────────────────────────────────────────

async function commentsByVersion(orgId: string, versionIds: string[]): Promise<Map<string, ReviewComment[]>> {
  const grouped = new Map<string, ReviewComment[]>();
  if (!versionIds.length) return grouped;
  const rows = await db.select().from(comments).where(and(eq(comments.org_id, orgId), inArray(comments.version_id, versionIds)))
    .orderBy(asc(comments.timecode_ms), asc(comments.created_at), asc(comments.id));
  for (const row of rows) grouped.set(row.version_id, [...(grouped.get(row.version_id) ?? []), toComment(row)]);
  return grouped;
}

function toComment(row: typeof comments.$inferSelect): ReviewComment {
  return { id: row.id, authorName: row.author_name, body: row.body, timecodeMs: row.timecode_ms, createdAt: row.created_at.toISOString() };
}

function playable(version: VersionRow, byVersion: Map<string, ReviewComment[]>) {
  return {
    id: version.id, number: version.version_number!, durationMs: version.duration_ms ?? 0, peaks: version.peaks ?? [],
    createdAt: version.created_at.toISOString(), comments: byVersion.get(version.id) ?? [],
  };
}

/** Counts in the shared rate table. Addresses are stored only as keyed hashes, and day-old rows are removed on the next call. */
async function takeLimit(orgId: string, key: string, limit: number, windowMinutes: number): Promise<void> {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is required for review limits");
  const windowMs = windowMinutes * 60_000;
  const start = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  await db.delete(fan_rate_limits).where(and(
    eq(fan_rate_limits.org_id, orgId), like(fan_rate_limits.key, "review:%"),
    lt(fan_rate_limits.window_start, new Date(Date.now() - 24 * 60 * 60 * 1000)),
  ));
  const [row] = await db.insert(fan_rate_limits).values({
    org_id: orgId, key: `review:${createHmac("sha256", secret).update(key).digest("hex")}`, window_start: start, count: 1,
  }).onConflictDoUpdate({
    target: [fan_rate_limits.org_id, fan_rate_limits.key],
    set: { window_start: start, count: sql`case when ${fan_rate_limits.window_start} = ${start} then ${fan_rate_limits.count} + 1 else 1 end` },
  }).returning({ count: fan_rate_limits.count });
  if (row.count > limit) throw new HttpError("Too many requests. Please try again in a few minutes.", 429);
}
