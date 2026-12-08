"use client";

import { CampaignRowMenu } from "./CampaignActionButtons";
import { campaignTypeLabel } from "../../lib/campaign-labels";
import { CampaignCreateDialog } from "./CampaignCreateDialog";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

interface CampaignRow {
  id: string;
  campaign_name: string;
  campaign_type: string | null;
  revision: number;
  status: string | null;
  start_date: string | null;
  end_date: string | null;
  owner: string | null;
  budget_planned: number | null;
  performance_rating: number | null;
  main_platform: string | null;
  release_title: string | null;
  artist_name: string | null;
}

/** The earliest open task linked to a campaign, as shown on its board card. */
export type CampaignNextTask = { title: string; dueDate: string | null; overdue: boolean };

type BoardContext = {
  releases: Array<{ id: string; title: string }>;
  artists: Array<{ id: string; name: string }>;
  canMutate: boolean;
  nextTasks: Record<string, CampaignNextTask>;
  campaignsWithoutGoal: ReadonlySet<string>;
};

const STATUS_ORDER = ["planning", "active", "completed"];
const STATUS_LABELS: Record<string, string> = {
  planning: "Planning",
  active: "Active",
  completed: "Completed",
};

const statusKey = (status: string | null) => status?.trim().toLowerCase() || "planning";

/** Stored campaign dates are ISO days; anything else is shown as entered. */
function formatCampaignDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function campaignKeyDate(status: string, start: string | null, end: string | null): string {
  if (status === "completed") {
    if (end) return `Ended ${formatCampaignDate(end)}`;
    return start ? `Started ${formatCampaignDate(start)}` : "No dates set";
  }
  if (status === "active") {
    if (end) return `End ${formatCampaignDate(end)}`;
    return start ? `Started ${formatCampaignDate(start)}` : "No dates set";
  }
  // Planned dates may already have passed, so they are labelled without a tense.
  if (start) return `Start ${formatCampaignDate(start)}`;
  return end ? `End ${formatCampaignDate(end)}` : "No start date";
}

function CampaignNextStep({ campaign, status, board }: { campaign: CampaignRow; status: string; board: BoardContext }) {
  const task = board.nextTasks[campaign.id];
  if (task) {
    const due = task.dueDate ? ` · due ${formatCampaignDate(task.dueDate)}` : "";
    return task.overdue
      ? <p className="break-words text-xs text-destructive"><span className="font-medium">Overdue:</span> {task.title}{due}</p>
      : <p className="break-words text-xs text-foreground"><span className="font-medium">Next:</span> {task.title}{due}</p>;
  }
  if (status !== "completed" && board.campaignsWithoutGoal.has(campaign.id)) {
    return <p className="text-xs text-foreground"><span className="font-medium">Next:</span> Set a campaign goal</p>;
  }
  return <p className="text-xs text-muted-foreground">No open tasks</p>;
}

function KpiBadge({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-muted/60">
      <span className="text-muted-foreground">{label}:</span>
      <span>{campaignTypeLabel(value)}</span>
    </span>
  );
}

function BudgetBadge({ value }: { value: number | null }) {
  if (value == null) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-muted/60">
      <span className="text-muted-foreground">Budget:</span>
      <span>{value.toLocaleString()} DKK</span>
    </span>
  );
}

function PlatformBadge({ platform }: { platform: string | null }) {
  if (!platform) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-muted/60">
      {platform}
    </span>
  );
}

function CampaignCard({ campaign: c, board }: { campaign: CampaignRow; board: BoardContext }) {
  const status = statusKey(c.status);
  // The row menu and its dialogs stay outside the link, so clicks in them never navigate.
  return (
    <article className="relative flex flex-col gap-2 border border-border bg-card p-3 transition-colors hover:bg-accent">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-medium leading-snug">
          <a href={`/campaigns/${c.id}`} className="after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-ring">{c.campaign_name}</a>
        </h3>
        {board.canMutate && (
          <div className="relative z-10 -mt-1 -mr-1 shrink-0">
            <CampaignRowMenu campaign={c} releases={board.releases} artists={board.artists} />
          </div>
        )}
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <Badge variant={status === "active" ? "success" : "secondary"}>{STATUS_LABELS[status] ?? campaignTypeLabel(status)}</Badge>
        <span>{campaignKeyDate(status, c.start_date, c.end_date)}</span>
      </p>
      <div className="flex flex-wrap gap-1">
        <KpiBadge label="Type" value={c.campaign_type} />
        <PlatformBadge platform={c.main_platform} />
        <BudgetBadge value={c.budget_planned} />
      </div>
      <p className="flex flex-wrap items-center gap-x-2 break-words text-[11px] text-muted-foreground">
        {[c.artist_name, c.release_title, c.owner].filter(Boolean).join(" · ")}
      </p>
      <CampaignNextStep campaign={c} status={status} board={board} />
    </article>
  );
}

export function CampaignManager({
  campaigns,
  releases,
  artists,
  canMutate = true,
  nextTasks,
  campaignsWithoutGoal,
}: {
  campaigns: CampaignRow[];
  releases: Array<{ id: string; title: string }>;
  artists: Array<{ id: string; name: string }>;
  canMutate?: boolean;
  nextTasks: Record<string, CampaignNextTask>;
  campaignsWithoutGoal: string[];
}) {
  const board: BoardContext = { releases, artists, canMutate, nextTasks, campaignsWithoutGoal: new Set(campaignsWithoutGoal) };
  const grouped = STATUS_ORDER.map((status) => ({
    status,
    label: STATUS_LABELS[status] || status,
    items: campaigns.filter((c) => statusKey(c.status) === status),
  }));

  const otherStatuses = campaigns.filter(
    (c) => !STATUS_ORDER.includes(statusKey(c.status))
  );
  const otherLabel = otherStatuses.length > 0 ? "Other" : null;

  return (
    <div className="@container space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <h1 className="text-lg font-semibold tracking-tight text-foreground">Campaign board</h1>
        {canMutate && <CampaignCreateDialog releases={releases} artists={artists} />}
      </header>

      {!canMutate && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">Read-only for fundraiser</p>}
      {campaigns.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle><h2>No campaigns yet</h2></EmptyTitle>
            <EmptyDescription>{canMutate ? "Create a campaign to track the work around an artist or release." : "Campaigns will appear here when someone adds them to this workspace."}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 @min-[42rem]:grid-cols-3">
          {grouped.map((col) => (
            <div key={col.status} className="min-w-0 space-y-3">
              <div className="flex min-h-9 items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">{col.label}</h2>
                <span className="bg-muted px-2 py-0.5 text-xs text-muted-foreground">{col.items.length}</span>
              </div>
              <div className="space-y-2">
                {col.items.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground border-2 border-dashed border-border">
                    No {col.label.toLowerCase()} campaigns
                  </div>
                ) : (
                  col.items.map((c) => (
                    <CampaignCard key={c.id} campaign={c} board={board} />
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {otherLabel && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">{otherLabel}</h2>
          <div className="space-y-2">
            {otherStatuses.map((c) => (
              <CampaignCard key={c.id} campaign={c} board={board} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
