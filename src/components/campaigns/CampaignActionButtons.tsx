"use client";

import { useRef, useState, type RefObject } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { CampaignForm, type Campaign } from "./CampaignForm";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type CampaignFormOptions = {
  releases: Array<{ id: string; title: string }>;
  artists: Array<{ id: string; name: string }>;
};

/** Opens the campaign form; pass `label` to name a specific step such as setting the goal. */
export function CampaignEditButton({
  campaign,
  releases,
  artists,
  label,
}: CampaignFormOptions & { campaign: Campaign; label?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
        aria-label={label ? undefined : `Edit ${campaign.campaign_name}`}
      >
        {label ?? "Edit"}
      </Button>
      {open && (
        <EditDialog campaign={campaign} releases={releases} artists={artists} onClose={() => { setOpen(false); trigger.current?.focus(); }} />
      )}
    </>
  );
}

function EditDialog({
  campaign,
  releases,
  artists,
  onClose,
}: CampaignFormOptions & {
  campaign: Campaign;
  onClose: () => void;
}) {
  const [aiDecisionPending, setAiDecisionPending] = useState(false);
  return (
    <Dialog open onOpenChange={(next) => { if (!next && !aiDecisionPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>Edit Campaign</DialogTitle>
          <DialogDescription>Update the name, status or links for this campaign.</DialogDescription>
        </DialogHeader>
        <CampaignForm initial={campaign} releases={releases} artists={artists} onClose={onClose} onAiDecisionPending={setAiDecisionPending} />
      </DialogContent>
    </Dialog>
  );
}

function CampaignDeleteDialog({
  campaign,
  open,
  onOpenChange,
  finalFocus,
}: {
  campaign: Campaign;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function onDelete() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/campaigns", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: campaign.id }),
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
    <AlertDialog open={open} onOpenChange={(next) => { if (!loading) { setError(""); onOpenChange(next); } }}>
      <AlertDialogContent finalFocus={finalFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">Delete {campaign.campaign_name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes the campaign and its linked station placements. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
          <Button variant="destructive" onClick={onDelete} disabled={loading}>
            {loading ? "Deleting…" : "Delete campaign"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function CampaignDeleteButton({ campaign }: { campaign: Campaign }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Button
        ref={trigger}
        variant="destructive"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
        aria-label={`Delete ${campaign.campaign_name}`}
      >
        Delete
      </Button>
      <CampaignDeleteDialog campaign={campaign} open={open} onOpenChange={setOpen} finalFocus={trigger} />
    </>
  );
}

/** Row menu for a board card: editing and the confirmed delete stay behind one quiet trigger. */
export function CampaignRowMenu({ campaign, releases, artists }: CampaignFormOptions & { campaign: Campaign }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button ref={trigger} variant="ghost" size="icon-sm" aria-label={`Actions for ${campaign.campaign_name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-36">
          <DropdownMenuItem onClick={() => setEditing(true)}><Pencil /> Edit</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}><Trash2 /> Delete…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {editing && (
        <EditDialog campaign={campaign} releases={releases} artists={artists} onClose={() => { setEditing(false); trigger.current?.focus(); }} />
      )}
      <CampaignDeleteDialog campaign={campaign} open={deleting} onOpenChange={setDeleting} finalFocus={trigger} />
    </>
  );
}
