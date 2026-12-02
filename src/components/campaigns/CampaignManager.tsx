"use client";

import { CampaignEditButton, CampaignDeleteButton } from "./CampaignActionButtons";
import { CampaignCreateDialog } from "./CampaignCreateDialog";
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

const STATUS_ORDER = ["planning", "active", "completed"];
const STATUS_LABELS: Record<string, string> = {
  planning: "Planning",
  active: "Active",
  completed: "Completed",
};

const STATUS_COLORS: Record<string, string> = {
  planning: "bg-blue-100 text-blue-700 border-blue-200",
  active: "bg-green-100 text-green-700 border-green-200",
  completed: "bg-muted text-muted-foreground border-border",
};

function KpiBadge({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-muted/60">
      <span className="text-muted-foreground">{label}:</span>
      <span>{value}</span>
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

export function CampaignManager({
  campaigns,
  releases,
  artists,
  canMutate = true,
}: {
  campaigns: CampaignRow[];
  releases: Array<{ id: string; title: string }>;
  artists: Array<{ id: string; name: string }>;
  canMutate?: boolean;
}) {
  const statusKey = (status: string | null) => status?.trim().toLowerCase() || "planning";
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
                    <a
                      key={c.id}
                      href={`/campaigns/${c.id}`}
                      className="block p-3 border border-border bg-card hover:bg-accent transition-colors space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="min-w-0 break-words text-sm font-medium leading-snug">{c.campaign_name}</p>
                        <span className={`shrink-0 text-[10px] px-1.5 py-0.5 font-medium border ${STATUS_COLORS[statusKey(c.status)]}`}>
                          {STATUS_LABELS[statusKey(c.status)] || c.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <KpiBadge label="Type" value={c.campaign_type} />
                        <PlatformBadge platform={c.main_platform} />
                        <BudgetBadge value={c.budget_planned} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 break-words text-[11px] text-muted-foreground">
                        {c.artist_name && <span>{c.artist_name}</span>}
                        {c.release_title && <span>· {c.release_title}</span>}
                        {c.owner && <span>· {c.owner}</span>}
                      </div>
                      {canMutate && <div className="flex gap-1.5 pt-1">
                        <CampaignEditButton campaign={c} releases={releases} artists={artists} />
                        <CampaignDeleteButton campaign={c} />
                      </div>}
                    </a>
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
              <a
                key={c.id}
                href={`/campaigns/${c.id}`}
                className="block p-3 border border-border bg-card hover:bg-accent transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-sm leading-snug">{c.campaign_name}</p>
                  <span className="shrink-0 text-[10px] px-1.5 py-0.5 font-medium bg-muted text-muted-foreground">
                    {c.status}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  <KpiBadge label="Type" value={c.campaign_type} />
                  <PlatformBadge platform={c.main_platform} />
                  <BudgetBadge value={c.budget_planned} />
                </div>
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  {c.artist_name && <span>{c.artist_name}</span>}
                  {c.release_title && <span>· {c.release_title}</span>}
                  {c.owner && <span>· {c.owner}</span>}
                </div>
                {canMutate && <div className="flex gap-1.5 pt-1">
                  <CampaignEditButton campaign={c} releases={releases} artists={artists} />
                  <CampaignDeleteButton campaign={c} />
                </div>}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
