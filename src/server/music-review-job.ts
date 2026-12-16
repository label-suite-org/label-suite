import { and, eq } from "drizzle-orm";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { music_review_versions as versions } from "../db/schema";
import { runWithDatabaseContext, db } from "../lib/db";
import type { DurableJob } from "./jobs/types";
import { encodeReviewPreview, measureReviewAudio, probeReviewAudio, ReviewAudioError, reviewGain } from "./music-review-audio";
import { deleteReviewObject, downloadReviewObject, uploadReviewPreview } from "./music-review-storage";
import { elapsed, errorClass, logEvent } from "./observability";

const workRoot = () => join(tmpdir(), "label-suite-music-review");

export async function processReviewVersion(
  job: Pick<DurableJob, "orgId" | "attempt" | "maxAttempts">, versionId: string, signal: AbortSignal,
): Promise<Record<string, unknown>> {
  const startedAt = performance.now();
  const context = { userId: "music-review-worker", orgId: job.orgId };
  const processing = and(eq(versions.org_id, job.orgId), eq(versions.id, versionId), eq(versions.status, "processing"));
  const version = await runWithDatabaseContext(context, async () => (await db.select().from(versions).where(processing))[0]);
  // Deleted, or finished by an attempt whose job result was lost.
  if (!version) return { skipped: true };

  const directory = await createWorkDirectory();
  try {
    const source = join(directory, "source"), preview = join(directory, "preview.m4a");
    // Overall limits keep a very slow storage server from holding the one job slot forever.
    const transferSignal = AbortSignal.any([signal, AbortSignal.timeout(15 * 60_000)]);
    await downloadReviewObject(version.storage_key, source, version.size_bytes, transferSignal);
    const probe = await probeReviewAudio(source, signal);
    const measured = await measureReviewAudio(source, signal);
    const gainDb = reviewGain(measured.integratedLufs, measured.truePeakDbtp);
    await encodeReviewPreview(source, preview, gainDb, signal);
    const previewKey = version.storage_key.replace(/[^/]+$/, "preview.m4a");
    await uploadReviewPreview(previewKey, preview, transferSignal);
    const processingMs = Math.round(elapsed(startedAt));
    const saved = await runWithDatabaseContext(context, () => db.update(versions).set({
      status: "ready", preview_key: previewKey, duration_ms: measured.durationMs, peaks: measured.peaks,
      codec: probe.codec, sample_rate: probe.sampleRate, channels: probe.channels,
      integrated_lufs: measured.integratedLufs, true_peak_dbtp: measured.truePeakDbtp, gain_db: gainDb,
      processing_ms: processingMs, error_code: null, ready_at: new Date(),
    }).where(processing).returning({ id: versions.id }));
    if (!saved.length) {
      await deleteReviewObject(previewKey);
      return { skipped: true };
    }
    logEvent({ severity: "info", event: "music_review.processed", orgId: job.orgId, outcome: "succeeded", versionId,
      durationMs: processingMs, audioMs: measured.durationMs, sizeBytes: version.size_bytes });
    return { processingMs };
  } catch (error) {
    const failure = error instanceof ReviewAudioError ? error : new ReviewAudioError("storage_or_worker_error", true);
    const final = !failure.retryable || job.attempt >= job.maxAttempts;
    const processingMs = Math.round(elapsed(startedAt));
    logEvent({ severity: final ? "error" : "warn", event: "music_review.processed", orgId: job.orgId, outcome: final ? "failed" : "retrying",
      versionId, durationMs: processingMs, sizeBytes: version.size_bytes, errorCode: failure.code, errorClass: errorClass(error) });
    if (final) {
      await runWithDatabaseContext(context, () => db.update(versions)
        .set({ status: "failed", error_code: failure.code, processing_ms: processingMs }).where(processing));
    }
    throw failure;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Also removes directories a killed worker left behind; no job can run for three hours. */
async function createWorkDirectory(): Promise<string> {
  const root = workRoot();
  await mkdir(root, { recursive: true, mode: 0o700 });
  for (const name of await readdir(root)) {
    const path = join(root, name);
    const info = await stat(path).catch(() => null);
    if (info && Date.now() - info.mtimeMs > 3 * 60 * 60 * 1000) await rm(path, { recursive: true, force: true });
  }
  return mkdtemp(join(root, "job-"));
}
