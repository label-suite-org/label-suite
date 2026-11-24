"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ContactForm } from "./ContactForm";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
export function ContactCreateDialog() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="max-md:min-h-11" />}>
        <Plus aria-hidden="true" />
        New Contact
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle>New Contact</DialogTitle>
          <DialogDescription>Start with a name. Add contact details when you have them.</DialogDescription>
        </DialogHeader>
        <ContactForm onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
