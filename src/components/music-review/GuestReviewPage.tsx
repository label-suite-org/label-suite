"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import type { GuestReview, ReviewComment } from "../../lib/music-review";
import { reviewRequest } from "../../lib/music-review-client";
import { DEFAULT_ORG_TIME_ZONE } from "../../lib/org-date-time";
import { AlphaFeedbackForm } from "./AlphaFeedbackForm";
import { ReviewPlayer } from "./ReviewPlayer";

export function GuestReviewPage({ review, apiBase }: { review: GuestReview; apiBase: string }) {
  const [versions, setVersions] = useState(review.versions);
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <Badge variant="outline">Alpha</Badge>
        <h1 className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{review.title}</h1>
        {versions.length > 0 && <p className="text-sm text-muted-foreground">Play the mix and leave comments. Everyone with this link can read them.</p>}
      </header>
      {versions.length === 0 ? <p className="text-sm text-muted-foreground">No mix is ready yet. Come back to this link in a few minutes.</p> : (
        <ReviewPlayer
          versions={versions}
          timeZone={DEFAULT_ORG_TIME_ZONE}
          getPlaybackUrl={async versionId => (await reviewRequest<{ url: string }>(`${apiBase}/play?version=${versionId}`)).url}
          onPlaybackError={(versionId, code) => { void reviewRequest(`${apiBase}/events`, { method: "POST", body: { versionId, code } }).catch(() => {}); }}
          onComment={async input => {
            const comment = await reviewRequest<ReviewComment>(`${apiBase}/comments`, { method: "POST", body: input });
            setVersions(current => current.map(version => version.id === input.versionId
              ? { ...version, comments: [...version.comments, comment].sort((a, b) => a.timecodeMs - b.timecodeMs) } : version));
          }}
        />
      )}
      <div className="border-t border-border pt-6"><AlphaFeedbackForm endpoint={`${apiBase}/feedback`} /></div>
    </div>
  );
}
