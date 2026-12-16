"use client";

import { useId, useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { REVIEW_LIMITS } from "../../lib/music-review";
import { reviewRequest } from "../../lib/music-review-client";

/** Lets any tester tell the workspace owner what went wrong. */
export function AlphaFeedbackForm({ endpoint }: { endpoint: string }) {
  const id = useId();
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (state === "sending") return;
    if (!message.trim()) { setError("Write a message first."); return; }
    setState("sending"); setError(null);
    try {
      await reviewRequest(endpoint, { method: "POST", body: { message } });
      setMessage(""); setState("sent");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The feedback was not sent. Try again."); setState("idle");
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Alpha feedback</h2>
        <p className="mt-1 text-sm text-muted-foreground">Music review is being tested. Say what was confusing or broken. The workspace owner reads it.</p>
      </div>
      <label htmlFor={id} className="sr-only">Feedback about Music review</label>
      <Textarea id={id} rows={2} value={message} maxLength={REVIEW_LIMITS.text} onChange={event => { setMessage(event.target.value); if (state === "sent") setState("idle"); }} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" className="max-md:h-11" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send feedback"}</Button>
        <p role="status" className="text-sm text-muted-foreground">{state === "sent" ? "Thanks, your feedback was sent." : ""}</p>
      </div>
    </form>
  );
}
