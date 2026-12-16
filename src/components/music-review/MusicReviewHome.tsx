"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { ReviewFeedback } from "../../lib/music-review";
import { reviewRequest } from "../../lib/music-review-client";
import { formatOrgDateTime } from "../../lib/org-date-time";
import { AlphaFeedbackForm } from "./AlphaFeedbackForm";

export interface ReviewTrackOption { id: string; title: string; version: string | null; releaseTitle: string | null; versionCount: number }

export function MusicReviewHome({ initialEnabled, isOwner, storageReady, tracks, feedback, timeZone }: {
  initialEnabled: boolean; isOwner: boolean; storageReady: boolean;
  tracks: ReviewTrackOption[]; feedback: ReviewFeedback[]; timeZone: string;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  // Tracks that already have mixes come first.
  const matches = tracks
    .filter(track => `${track.title} ${track.version ?? ""} ${track.releaseTitle ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.versionCount > 0) - Number(a.versionCount > 0));
  const shown = matches.slice(0, 50);

  async function changeAccess(next: boolean) {
    setSaving(true); setError(null);
    try {
      await reviewRequest("/api/music-review/access", { method: "POST", body: { enabled: next } });
      setEnabled(next);
      // The track list is only loaded while the module is on.
      window.location.reload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The change was not saved. Try again.");
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Music review</h1>
          <Badge variant="outline">Alpha</Badge>
        </div>
        <p className="text-sm text-muted-foreground">Upload mixes, share one link per track and collect comments at the exact moment they are about.</p>
      </header>

      {isOwner && (
        <div className="flex items-start justify-between gap-4 border-y border-border py-4">
          <div>
            <p id="music-review-access" className="text-sm font-medium">Music review for this workspace</p>
            <p className="mt-1 text-sm text-muted-foreground">Turning it off also closes every share link. Mixes and comments are kept.</p>
          </div>
          <Switch checked={enabled} disabled={saving} onCheckedChange={next => void changeAccess(next)} aria-labelledby="music-review-access" />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!enabled && !isOwner && <p className="text-sm text-muted-foreground">Music review is off for this workspace. The workspace owner can turn it on here.</p>}

      {enabled && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">Tracks</h2>
          {!storageReady && <p role="alert" className="text-sm text-destructive">Uploads and playback are unavailable because private review storage is not configured on the server.</p>}
          <Input type="search" aria-label="Find a track" placeholder="Find a track" value={query} className="max-md:h-11" onChange={event => setQuery(event.target.value)} />
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {needle ? "No tracks match." : "This workspace has no tracks yet. Add one in the Track Manager of a release."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map(track => (
                <li key={track.id}>
                  <a href={`/music-review/${encodeURIComponent(track.id)}`} className="flex min-h-11 items-center gap-3 py-2 hover:bg-muted/50">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium [overflow-wrap:anywhere]">{track.title}{track.version ? ` (${track.version})` : ""}</span>
                      <span className="block text-xs text-muted-foreground">{track.releaseTitle ?? "No release"}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{track.versionCount === 0 ? "No mixes" : track.versionCount === 1 ? "1 version" : `${track.versionCount} versions`}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {matches.length > shown.length && <p className="text-xs text-muted-foreground">Showing 50 of {matches.length}. Type more to narrow the list.</p>}
        </section>
      )}

      {enabled && <div className="border-t border-border pt-6"><AlphaFeedbackForm endpoint="/api/music-review/feedback" /></div>}

      {isOwner && (enabled || feedback.length > 0) && (
        <section className="border-t border-border pt-6">
          <h2 className="text-lg font-semibold tracking-tight">Feedback from testers</h2>
          {feedback.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No feedback yet.</p> : (
            <ul className="mt-2 divide-y divide-border">
              {feedback.map(item => (
                <li key={item.id} className="space-y-1 py-3">
                  <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{item.message}</p>
                  <p className="text-xs text-muted-foreground">
                    {[item.source === "guest" ? "Guest" : "Workspace member", item.trackTitle, formatOrgDateTime(item.createdAt, timeZone, { withYear: true })].filter(Boolean).join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
