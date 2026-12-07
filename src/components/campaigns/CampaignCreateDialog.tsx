"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { CampaignForm } from "./CampaignForm";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
export function CampaignCreateDialog({
  releases,
  artists,
}: {
  releases: Array<{ id: string; title: string }>;
  artists: Array<{ id: string; name: string }>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="max-md:min-h-11" />}>
        <Plus aria-hidden="true" />
        New Campaign
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>New Campaign</DialogTitle>
          <DialogDescription>Give the campaign a name and link an artist or release if relevant.</DialogDescription>
        </DialogHeader>
        <CampaignForm releases={releases} artists={artists} onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
