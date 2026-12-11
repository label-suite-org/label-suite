"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { TrackForm } from "./TrackForm";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function TrackCreateDialog({ releaseId, works }: {
  releaseId: string;
  works: Array<{ id: string; title: string; isrc: string | null }>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}><Plus aria-hidden="true" />Add track</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>New track</DialogTitle>
          <DialogDescription>Add a track to this release. You can upload audio and finish rights afterwards.</DialogDescription>
        </DialogHeader>
        <TrackForm releaseId={releaseId} works={works} onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
