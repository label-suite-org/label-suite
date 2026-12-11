"use client";

import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import type { ReleaseBriefActionKey, ReleaseBriefItem, ReleaseOperationsBrief as ReleaseOperationsBriefData } from "../../server/release-operations-brief-core";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
export function ReleaseOperationsBrief({
  brief,
  onAction,
}: {
  brief: ReleaseOperationsBriefData;
  onAction: (action: ReleaseBriefActionKey, evidenceHref: string) => void;
}) {
  const visibleItems = brief.items.slice(0, 6);
  const remaining = brief.items.length - visibleItems.length;

  return (
    <section className="space-y-4" aria-labelledby="release-operations-brief-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 id="release-operations-brief-heading" className="text-lg font-semibold tracking-tight">Operations brief</h2>
          <p className="text-sm font-medium text-foreground">{brief.headline}</p>
          <p className="max-w-3xl text-sm text-muted-foreground">{brief.summary}</p>
        </div>
        <p className="text-xs text-muted-foreground">
          Derived from live workspace records · {brief.sourcesChecked.length} source{brief.sourcesChecked.length === 1 ? "" : "s"} checked
        </p>
      </div>

      {brief.status === "clear" ? (
        <div className="flex items-start gap-3 border-y border-border px-2 py-4">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-foreground" />
          <div>
            <p className="text-sm font-medium text-foreground">Nothing needs intervention from the records checked.</p>
            <p className="mt-1 text-sm text-muted-foreground">Creative review and monitoring can continue without the brief inventing additional work.</p>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-border border-y border-border">
          {visibleItems.map((entry) => (
            <BriefRow key={entry.id} item={entry} onAction={onAction} />
          ))}
          {remaining > 0 && <p className="px-2 py-3 text-xs text-muted-foreground">{remaining} lower-priority item{remaining === 1 ? "" : "s"} remain in the linked records.</p>}
        </div>
      )}

      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>Checked: {brief.sourcesChecked.join(" · ")}</span>
        <span className="sm:ml-auto">Proposal only · no automatic changes</span>
      </p>
    </section>
  );
}

const SEVERITY: Record<ReleaseBriefItem["severity"], { label: string; variant: "destructive" | "warning" | "secondary" }> = {
  blocker: { label: "Blocker", variant: "destructive" },
  attention: { label: "Attention", variant: "warning" },
  watch: { label: "Watch", variant: "secondary" },
};

function BriefRow({ item, onAction }: { item: ReleaseBriefItem; onAction: (action: ReleaseBriefActionKey, evidenceHref: string) => void }) {
  const severity = SEVERITY[item.severity];
  return (
    <article className="grid gap-3 px-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
          <Badge variant={severity.variant}>{severity.label}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p>
        <a
          href={item.evidence.href}
          className="mt-2 inline-flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground underline decoration-border underline-offset-4 transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Evidence: {item.evidence.label} <ArrowUpRight className="size-3" />
        </a>
      </div>
      <Button
        variant="outline"
        type="button"
        onClick={() => onAction(item.actionKey, item.evidence.href)}
        className="sm:justify-self-end"
      >
        {item.actionLabel}
      </Button>
    </article>
  );
}
