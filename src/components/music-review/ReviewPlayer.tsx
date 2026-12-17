"use client";

import { Pause, Play, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { formatTimecode, REVIEW_LIMITS, type ReviewComment, type ReviewPlayableVersion } from "../../lib/music-review";
import { formatOrgDate } from "../../lib/org-date-time";

export interface ReviewPlayerProps {
  /** Finished versions, newest first. */
  versions: ReviewPlayableVersion[];
  timeZone: string;
  getPlaybackUrl: (versionId: string) => Promise<string>;
  onPlaybackError: (versionId: string, code: number) => void;
  onComment?: (input: { versionId: string; name: string; body: string; timecodeMs: number }) => Promise<void>;
  onDeleteComment?: (comment: ReviewComment) => void;
}

const NAME_KEY = "label-suite-review-name";

export function ReviewPlayer({ versions, timeZone, getPlaybackUrl, onPlaybackError, onComment, onDeleteComment }: ReviewPlayerProps) {
  // Null follows the newest version until someone picks one.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const version = versions.find(item => item.id === pickedId) ?? versions[0];
  const pickerId = useId();
  const player = useReviewAudio(version, getPlaybackUrl, onPlaybackError);
  const { currentMs, playing, problem } = player;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" className="size-11 rounded-full" aria-label={playing ? "Pause" : "Play"} onClick={player.toggle}>
            {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
          </Button>
          <p className="text-sm tabular-nums text-muted-foreground">
            <span className="text-foreground">{formatTimecode(currentMs)}</span> / {formatTimecode(version.durationMs)}
          </p>
          <div className="ml-auto flex min-w-0 items-center gap-2 max-sm:ml-0">
            <label htmlFor={pickerId} className="text-sm font-medium">Version</label>
            <NativeSelect id={pickerId} className="max-md:h-11" value={version.id} onChange={event => setPickedId(event.target.value)}>
              {versions.map((item, index) => (
                <option key={item.id} value={item.id}>v{item.number}{index === 0 ? " (newest)" : ""} · {formatOrgDate(item.createdAt, timeZone)}</option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <Waveform version={version} currentMs={currentMs} onSeek={player.seek} />
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <audio ref={player.ref} preload="metadata" {...player.events} />
      </div>

      {onComment && <CommentForm version={version} currentMs={currentMs} onComment={onComment} />}

      <section aria-labelledby={`${pickerId}-comments`}>
        <h2 id={`${pickerId}-comments`} className="text-lg font-semibold tracking-tight">Comments on v{version.number}</h2>
        {version.comments.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No comments on this version yet.</p> : (
          <ol className="mt-2 divide-y divide-border">
            {version.comments.map(comment => (
              <li key={comment.id} className="flex items-start gap-3 py-3">
                <Button type="button" variant="outline" className="tabular-nums max-md:h-11" aria-label={`Go to ${formatTimecode(comment.timecodeMs)}`} onClick={() => player.seek(comment.timecodeMs)}>
                  {formatTimecode(comment.timecodeMs)}
                </Button>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">{comment.authorName}</p>
                  <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{comment.body}</p>
                </div>
                {onDeleteComment && (
                  <Button type="button" variant="ghost" size="icon" className="max-md:size-11" aria-label={`Delete comment by ${comment.authorName}`} onClick={() => onDeleteComment(comment)}>
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/**
 * The signed URL is fetched when a version is chosen, so pressing Play starts
 * inside the tap; iOS refuses playback that waits for a request first.
 */
function useReviewAudio(version: ReviewPlayableVersion, getPlaybackUrl: ReviewPlayerProps["getPlaybackUrl"], onPlaybackError: ReviewPlayerProps["onPlaybackError"]) {
  const ref = useRef<HTMLAudioElement>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const callbacks = useRef({ getPlaybackUrl, onPlaybackError });
  callbacks.current = { getPlaybackUrl, onPlaybackError };
  const versionId = version.id;
  const load = useRef(0);
  const refreshedAt = useRef(0);
  const restore = useRef<{ ms: number; play: boolean } | null>(null);

  const open = async () => {
    const current = ++load.current;
    setProblem(null);
    try {
      const url = await callbacks.current.getPlaybackUrl(versionId);
      const audio = ref.current;
      if (current !== load.current || !audio) return;
      audio.src = url;
      if (restore.current?.play) void audio.play().catch(() => setPlaying(false));
    } catch {
      if (current !== load.current) return;
      setPlaying(false);
      setProblem("This version could not be loaded. Press Play to try again.");
    }
  };

  useEffect(() => {
    const audio = ref.current;
    restore.current = null;
    refreshedAt.current = 0;
    setCurrentMs(0);
    setPlaying(false);
    audio?.pause();
    audio?.removeAttribute("src");
    void open();
    return () => { load.current++; };
  }, [versionId]);

  const seek = (ms: number) => {
    setCurrentMs(ms);
    const audio = ref.current;
    // Before the metadata arrives there is nothing to seek in, so keep the position for later.
    if (audio && audio.readyState >= HTMLMediaElement.HAVE_METADATA) audio.currentTime = ms / 1000;
    else restore.current = { ms, play: restore.current?.play ?? false };
  };

  return {
    ref, currentMs, playing, problem, seek,
    toggle: () => {
      const audio = ref.current;
      if (!audio) return;
      if (!audio.paused) { audio.pause(); return; }
      if (problem || !audio.hasAttribute("src")) {
        restore.current = { ms: currentMs, play: true };
        if (problem) void open();
        return;
      }
      void audio.play().catch(() => setPlaying(false));
    },
    events: {
      onPlay: () => setPlaying(true),
      onPause: () => setPlaying(false),
      onEnded: () => setPlaying(false),
      onTimeUpdate: () => { if (ref.current && !restore.current) setCurrentMs(ref.current.currentTime * 1000); },
      onLoadedMetadata: () => {
        if (restore.current && ref.current) ref.current.currentTime = restore.current.ms / 1000;
        restore.current = null;
      },
      onError: () => {
        const audio = ref.current;
        if (!audio?.hasAttribute("src")) return;
        // Signed URLs expire after an hour. Refresh once, then treat a quick repeat as a real fault.
        if (Date.now() - refreshedAt.current > 60_000) {
          refreshedAt.current = Date.now();
          restore.current = { ms: currentMs, play: playing };
          void open();
          return;
        }
        callbacks.current.onPlaybackError(versionId, audio.error?.code ?? 0);
        setPlaying(false);
        setProblem("Playback stopped. Press Play to try again.");
      },
    },
  };
}

function Waveform({ version, currentMs, onSeek }: { version: ReviewPlayableVersion; currentMs: number; onSeek: (ms: number) => void }) {
  const { peaks, durationMs, comments } = version;
  const path = useMemo(() => {
    const top = peaks.map((peak, index) => `${index} ${50 - Math.max(1, peak / 2)}`);
    const bottom = peaks.map((peak, index) => `${index} ${50 + Math.max(1, peak / 2)}`).reverse();
    return `M${[...top, ...bottom].join("L")}Z`;
  }, [peaks]);
  const percent = (ms: number) => durationMs ? Math.min(100, ms / durationMs * 100) : 0;
  const shape = (className: string) => (
    <svg aria-hidden="true" viewBox={`0 0 ${Math.max(1, peaks.length - 1)} 100`} preserveAspectRatio="none" className={`absolute inset-0 size-full ${className}`}><path d={path} fill="currentColor" /></svg>
  );
  return (
    <div className="relative h-24 rounded-lg focus-within:ring-2 focus-within:ring-ring">
      {shape("text-muted-foreground/40")}
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - percent(currentMs)}% 0 0)` }}>{shape("text-primary")}</div>
      {comments.map(comment => <span key={comment.id} aria-hidden="true" className="absolute bottom-0 h-3 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${percent(comment.timecodeMs)}%` }} />)}
      <input
        type="range" min={0} max={durationMs} step={1000} value={Math.min(currentMs, durationMs)} aria-label="Playback position"
        aria-valuetext={`${formatTimecode(currentMs)} of ${formatTimecode(durationMs)}`}
        onChange={event => onSeek(Number(event.target.value))}
        className="absolute inset-0 size-full cursor-pointer appearance-none bg-transparent opacity-0 [&::-moz-range-thumb]:w-px [&::-webkit-slider-thumb]:w-px [&::-webkit-slider-thumb]:appearance-none"
      />
    </div>
  );
}

function CommentForm({ version, currentMs, onComment }: {
  version: ReviewPlayableVersion; currentMs: number; onComment: NonNullable<ReviewPlayerProps["onComment"]>;
}) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  // Typing holds the moment being described while the music plays on.
  const [heldMs, setHeldMs] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const id = useId();
  const timecodeMs = Math.min(version.durationMs, Math.round(heldMs ?? currentMs));

  useEffect(() => { try { setName(localStorage.getItem(NAME_KEY) ?? ""); } catch { /* storage is blocked */ } }, []);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (sending) return;
    if (!name.trim() || !body.trim()) { setError("Add your name and a comment."); return; }
    setSending(true); setError(null); setSent(false);
    try {
      await onComment({ versionId: version.id, name, body, timecodeMs });
      try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* storage is blocked */ }
      setBody(""); setHeldMs(null); setSent(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The comment was not saved. Try again.");
    } finally { setSending(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold tracking-tight">Comment on v{version.number} at <span className="tabular-nums">{formatTimecode(timecodeMs)}</span></h2>
        {heldMs !== null && <Button type="button" variant="link" className="max-md:h-11" onClick={() => setHeldMs(currentMs)}>Use current time</Button>}
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-name`} className="text-sm font-medium">Your name</label>
        <Input id={`${id}-name`} value={name} maxLength={REVIEW_LIMITS.name} autoComplete="name" className="max-md:h-11" onChange={event => setName(event.target.value)} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-body`} className="text-sm font-medium">Comment</label>
        <Textarea id={`${id}-body`} value={body} maxLength={REVIEW_LIMITS.text} rows={3} onChange={event => {
          setBody(event.target.value);
          setSent(false);
          setHeldMs(event.target.value ? heldMs ?? currentMs : null);
        }} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={sending} className="max-md:h-11">{sending ? "Saving…" : "Add comment"}</Button>
        <p role="status" className="text-sm text-muted-foreground">{sent ? "Comment added." : ""}</p>
      </div>
    </form>
  );
}
