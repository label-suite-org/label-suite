"use client";

import { ArrowLeft, Copy, ExternalLink, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useConfirm } from "@/components/ConfirmDialog";
import { formatTimecode, REVIEW_EXTENSIONS, REVIEW_LIMITS, REVIEW_TARGET_LUFS, reviewExtension, type ReviewVersion, type ReviewWorkspace } from "../../lib/music-review";
import { reviewRequest, uploadReviewMix } from "../../lib/music-review-client";
import { ReviewPlayer } from "./ReviewPlayer";

const message = (error: unknown) => error instanceof Error ? error.message : "Something went wrong. Try again.";

export function TrackReview({ initialReview, origin, canMutate, timeZone }: {
  initialReview: ReviewWorkspace; origin: string; canMutate: boolean; timeZone: string;
}) {
  const [review, setReview] = useState(initialReview);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const [confirm, dialog] = useConfirm();
  const { trackId, versions } = review;
  const ready = versions.filter(version => version.status === "ready");
  const processing = versions.some(version => version.status === "processing");
  const uploading = progress !== null;

  const refresh = useCallback(async () => {
    setReview(await reviewRequest<ReviewWorkspace>(`/api/music-review/tracks/${encodeURIComponent(trackId)}`));
  }, [trackId]);

  useEffect(() => {
    if (!processing) return;
    const timer = setInterval(() => { void refresh().catch(() => {}); }, 4000);
    return () => clearInterval(timer);
  }, [processing, refresh]);

  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);

  async function sendFile(file: File) {
    setError(null); setNotice("");
    if (!reviewExtension(file.name)) { setError("Choose a WAV, AIFF or FLAC file."); return; }
    if (file.size === 0) { setError("This file is empty."); return; }
    if (file.size > REVIEW_LIMITS.fileBytes) { setError("Mixes can be up to 1 GB."); return; }
    upload.current = new AbortController();
    setProgress(0);
    try {
      const { number } = await uploadReviewMix({ file, trackId, signal: upload.current.signal, onProgress: setProgress });
      setNotice(`v${number} uploaded.`);
    } catch (failure) {
      if (upload.current.signal.aborted) setNotice("Upload cancelled.");
      else setError(message(failure));
    } finally {
      setProgress(null);
      await refresh().catch(() => {});
    }
  }

  async function act(work: () => Promise<unknown>, done: string) {
    setBusy(true); setError(null); setNotice("");
    try { await work(); await refresh(); setNotice(done); }
    catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }

  const changeLink = (action: "create" | "revoke") => reviewRequest("/api/music-review/links", { method: "POST", body: { trackId, action } });
  const linkUrl = review.linkPath && origin + review.linkPath;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {dialog}
      <header className="space-y-3">
        <a href="/music-review" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground max-md:min-h-11"><ArrowLeft className="size-4" /> Music review</a>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{review.title}</h1>
          <Badge variant="outline">Alpha</Badge>
          {canMutate && (
            <div className="ml-auto max-sm:ml-0 max-sm:w-full">
              <input ref={fileInput} type="file" hidden aria-label="Mix file" accept={REVIEW_EXTENSIONS.map(extension => `.${extension}`).join(",")} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void sendFile(file);
              }} />
              <Button type="button" className="max-md:h-11 max-sm:w-full" disabled={uploading} onClick={() => fileInput.current?.click()}><Upload className="size-4" /> Upload new version</Button>
            </div>
          )}
        </div>
        {uploading && (
          <div className="flex items-center gap-3">
            <Progress value={Math.round(progress * 100)} aria-label="Upload progress" className="flex-1" />
            <span className="text-sm tabular-nums text-muted-foreground">{Math.round(progress * 100)}%</span>
            <Button type="button" variant="outline" className="max-md:h-11" onClick={() => upload.current?.abort()}>Cancel</Button>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
      </header>

      {ready.length > 0 && (
        <ReviewPlayer
          versions={ready}
          timeZone={timeZone}
          getPlaybackUrl={async id => (await reviewRequest<{ url: string }>(`/api/music-review/versions/${id}`)).url}
          onPlaybackError={(versionId, code) => { void reviewRequest("/api/music-review/events", { method: "POST", body: { versionId, code } }).catch(() => {}); }}
          onDeleteComment={canMutate ? async comment => {
            if (await confirm({ title: `Delete the comment by ${comment.authorName}?`, description: "This cannot be undone.", confirmLabel: "Delete comment", destructive: true })) {
              await act(() => reviewRequest(`/api/music-review/comments/${comment.id}`, { method: "DELETE" }), "Comment deleted.");
            }
          } : undefined}
        />
      )}

      {canMutate && (
        <section className="space-y-3 border-t border-border pt-6">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Share link</h2>
            <p className="mt-1 text-sm text-muted-foreground">Anyone with the link can play every finished version and comment, without an account. It always opens the newest one.</p>
          </div>
          {linkUrl ? (
            <div className="flex flex-wrap gap-2">
              <Input readOnly aria-label="Share link" value={linkUrl} className="min-w-0 flex-1 basis-64 max-md:h-11" onFocus={event => event.target.select()} />
              <Button type="button" variant="outline" className="max-md:h-11" onClick={async () => {
                setError(null);
                try { await navigator.clipboard.writeText(linkUrl); setNotice("Link copied."); }
                catch { setError("The link could not be copied. Select it and copy it by hand."); }
              }}><Copy className="size-4" /> Copy</Button>
              <a href={linkUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", className: "max-md:h-11" })}><ExternalLink className="size-4" /> Open</a>
              <Button type="button" variant="destructive" className="max-md:h-11" disabled={busy} onClick={async () => {
                if (await confirm({ title: "Revoke this share link?", description: "It stops working at once. A new link will have a different address. Comments are kept.", confirmLabel: "Revoke link", destructive: true })) {
                  await act(() => changeLink("revoke"), "Link revoked.");
                }
              }}>Revoke</Button>
            </div>
          ) : <Button type="button" variant="outline" className="max-md:h-11" disabled={busy} onClick={() => void act(() => changeLink("create"), "Share link created.")}>Create share link</Button>}
        </section>
      )}

      <section className="border-t border-border pt-6">
        <h2 className="text-lg font-semibold tracking-tight">Versions</h2>
        {versions.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No mixes yet.{canMutate ? " Upload a WAV, AIFF or FLAC file of up to 1 GB." : ""}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {versions.map(version => (
              <li key={version.id} className="flex items-start gap-3 py-3">
                <span className="w-8 shrink-0 text-sm font-medium tabular-nums">v{version.number}</span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm [overflow-wrap:anywhere]">{version.fileName}</p>
                  <p className="text-xs text-muted-foreground">{versionDetails(version)}</p>
                  {version.error && <p className="text-sm text-destructive">{version.error}</p>}
                </div>
                {version.status === "processing" && <Badge variant="secondary">Processing</Badge>}
                {version.status === "failed" && <Badge variant="destructive">Failed</Badge>}
                {canMutate && (
                  <Button type="button" variant="ghost" size="icon" className="max-md:size-11" aria-label={`Delete v${version.number}`} disabled={busy} onClick={async () => {
                    if (await confirm({ title: `Delete v${version.number}?`, description: "The uploaded file and the comments on this version are deleted. This cannot be undone.", confirmLabel: "Delete version", destructive: true })) {
                      await act(() => reviewRequest(`/api/music-review/versions/${version.id}`, { method: "DELETE" }), `v${version.number} deleted.`);
                    }
                  }}><Trash2 className="size-4" /></Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {ready.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Previews are level-matched to {REVIEW_TARGET_LUFS} LUFS. Quiet mixes with high peaks stay below that, so nothing is limited. The uploaded file is not changed.</p>}
      </section>
    </div>
  );
}

function versionDetails(version: ReviewVersion): string {
  const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
  return [
    `${(version.sizeBytes / 1024 ** 2).toFixed(1)} MB`,
    version.status === "ready" && formatTimecode(version.durationMs),
    version.sampleRate && `${version.sampleRate / 1000} kHz`,
    version.status === "ready" && (version.integratedLufs === null ? "Loudness not measurable" : `${version.integratedLufs.toFixed(1)} LUFS`),
    version.truePeakDbtp !== null && `${version.truePeakDbtp.toFixed(1)} dBTP`,
    version.gainDb !== null && `preview ${signed(version.gainDb)} dB`,
  ].filter(Boolean).join(" · ");
}
