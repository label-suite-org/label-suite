"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
export interface Track {
  id: string;
  title: string;
  release_id: string | null;
  work_id?: string | null;
  position?: number | null;
  version?: string | null;
  isrc?: string | null;
  audio_url?: string | null;
  duration?: number | null;
}

export function TrackDeleteButton({ track }: { track: Track }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);

  async function onDelete() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/tracks", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: track.id }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Delete failed");
      }
      window.location.reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Delete failed");
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="destructive"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
        aria-label={`Delete ${track.title}`}
      >
        Delete
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => { if (!loading) { setError(""); setOpen(next); } }}>
        <AlertDialogContent finalFocus={trigger}>
          <AlertDialogHeader>
            <AlertDialogTitle className="break-words">Delete {track.title}?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently remove the track. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={onDelete} disabled={loading}>
              {loading ? "Deleting…" : "Delete"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
