import type { DashboardIndicatorId, DashboardPreferences, DashboardSectionId } from "../lib/dashboard-preferences";
import type { TodayHubCard } from "./analytics";
import { presentCatalogIssue, summarizeReleaseBlockers } from "./dashboard-presentation";

type ReleaseDashboardInput = {
  id: string;
  title: string;
  release_missing: string | null;
  artist_name: string | null;
  release_date: string | null;
  attention_stage: 0 | 1 | 2; // Upcoming, active, historical.
};

type CatalogDashboardInput = {
  id: string;
  title: string;
  description: string | null;
  source_table: string | null;
  priority: string | null;
};

type TaskDashboardInput = {
  id: string;
  task_name: string;
  next_action: string | null;
  release_title: string | null;
  artist_name: string | null;
  due_date: Date | string | null;
  is_overdue: boolean;
  priority: string | null;
};

type RoyaltyDashboardInput = {
  id: string;
  record_name: string;
  source: string | null;
  net_revenue: number | string | null;
  artist_name: string | null;
  release_title: string | null;
};

type FundingDashboardInput = {
  currency: string;
  confirmed: number | string;
  gap: number | string;
  pipelineWeighted: number | string;
  confirmedRecordCount: number;
  projectCount: number;
};

type AnalyticsDashboardInput = Pick<TodayHubCard, "key" | "title" | "detail" | "metric" | "linkUrl">;

export interface DashboardRow {
  id: string;
  title: string;
  detail: string;
  meta?: string;
  href: string;
}

export interface DashboardAttention extends DashboardRow {
  action: string;
  domain: string;
  subject?: string | null;
  urgency: "critical" | "urgent" | "overdue" | "warning" | "normal";
}

export interface DashboardIndicator {
  id: DashboardIndicatorId;
  label: string;
  value: string;
  detail: string;
  href: string;
}

export interface DashboardSection {
  id: DashboardSectionId;
  title: string;
  summary: string;
  href: string;
  rows: DashboardRow[];
}

export interface PersonalDashboardModel {
  setup: { hasArtists: boolean } | null;
  attention: DashboardAttention[];
  indicators: DashboardIndicator[];
  sections: DashboardSection[];
  allIndicators: DashboardIndicator[];
  allSections: DashboardSection[];
}

export interface PersonalDashboardInput {
  artistCount: number;
  analyticsHasData: boolean;
  releaseRows: ReleaseDashboardInput[];
  attentionBugs: CatalogDashboardInput[];
  attentionTasks: TaskDashboardInput[];
  unpaidRows: RoyaltyDashboardInput[];
  fundingRows: FundingDashboardInput[];
  analyticsRows: AnalyticsDashboardInput[];
  readyReleaseCount: number;
  releaseCount: number;
  openBugCount: number;
  totalNetRevenue: number | string;
  unpaidStatements: number;
  openTaskCount: number;
  analyticsHealthy: boolean;
  analyticsLastSeenAt: Date | string | null;
}

export function buildPersonalDashboardModel(
  input: PersonalDashboardInput,
  preferences: DashboardPreferences,
): PersonalDashboardModel {
  const indicators = indicatorRegistry(input);
  const attention = selectAttentionRows(attentionRows(input));
  const sections = sectionRegistry(input, new Set(attention.map(row => row.id)));
  return {
    setup: input.releaseCount === 0 && input.openTaskCount === 0 && input.openBugCount === 0
      && input.unpaidStatements === 0 && Number(input.totalNetRevenue) === 0
      && input.fundingRows.length === 0 && !input.analyticsHasData && input.analyticsRows.length === 0
      ? { hasArtists: input.artistCount > 0 } : null,
    attention,
    indicators: preferences.pinnedIndicatorIds.map((id) => indicators[id]),
    sections: preferences.sectionOrder
      .filter((id) => !preferences.hiddenSectionIds.includes(id))
      .map((id) => sections[id]),
    allIndicators: Object.values(indicators),
    allSections: Object.values(sections),
  };
}

function selectAttentionRows(rows: Array<DashboardAttention & { rank: number }>): DashboardAttention[] {
  return rows.sort((a, b) => a.rank - b.rank)
    .slice(0, 3)
    .map(({ rank: _, ...row }) => row);
}

function attentionRows(input: PersonalDashboardInput): Array<DashboardAttention & { rank: number }> {
  const tasks = input.attentionTasks.map((task) => {
    const priority = task.priority?.trim().toUpperCase();
    const critical = priority === "P0";
    const high = priority === "P1" || priority === "HIGH";
    const detail = task.release_title ?? task.artist_name ?? "";
    return {
      ...presentTaskRow(task),
      id: `task:${task.id}`,
      action: task.next_action?.trim() || "",
      detail,
      meta: task.due_date
        ? `${task.is_overdue && (critical || high) ? "Overdue since" : "Due"} ${formatDate(task.due_date)}`
        : undefined,
      domain: "Task",
      urgency: critical ? "critical" as const : high ? "urgent" as const : task.is_overdue ? "overdue" as const : "normal" as const,
      rank: critical ? 0 : high ? 2 : task.is_overdue ? 4 : 6,
    };
  });
  const releases = input.releaseRows.map((release) => {
    const { row, context } = presentReleaseRow(release);
    return {
      ...row,
      id: `release:${row.id}`,
      action: "Review checks",
      detail: [row.detail, context].filter(Boolean).join(" · "),
      meta: release.attention_stage === 0 && release.release_date
        ? `Upcoming · ${formatDate(release.release_date)}` : row.meta,
      domain: "Release",
      urgency: "warning" as const,
      rank: release.attention_stage === 0 ? 1 : release.attention_stage === 1 ? 3 : 7,
    };
  });
  const catalog = input.attentionBugs.map((bug) => {
    const { row, subject } = presentCatalogRow(bug);
    return {
      ...row,
      id: `catalog:${row.id}`,
      action: "Review issue",
      subject,
      meta: undefined,
      domain: "Catalog",
      urgency: bug.priority === "P0" ? "critical" as const : "warning" as const,
      rank: bug.priority === "P0" ? 0 : bug.priority === "P1" ? 2 : 5,
    };
  });
  const royalties = input.unpaidRows.map((royalty) => {
    const row = presentRoyaltyRow(royalty);
    return {
      ...row,
      id: `royalty:${row.id}`,
      action: "Confirm payment status",
      meta: `${formatMoney(royalty.net_revenue)} unpaid`,
      domain: "Royalty",
      urgency: "warning" as const,
      rank: 6,
    };
  });
  const analyticsHealth = input.analyticsRows.find((row) => row.key === "analytics-data-health");
  const analytics = !input.analyticsHealthy ? [{
    id: "analytics:analytics-data-health",
    title: analyticsHealth?.title ?? "Analytics data needs attention",
    detail: analyticsHealth?.detail ?? "Analytics evidence is missing or incomplete.",
    action: "Review analytics data health",
    meta: formatDataAge(input.analyticsLastSeenAt),
    href: "/analytics?section=data-health#analytics-data-health",
    domain: "Analytics",
    urgency: "warning" as const,
    rank: 5,
  }] : [];
  return [...tasks, ...releases, ...catalog, ...royalties, ...analytics];
}

function indicatorRegistry(input: PersonalDashboardInput): Record<DashboardIndicatorId, DashboardIndicator> {
  const readiness = input.releaseCount ? Math.round((input.readyReleaseCount / input.releaseCount) * 100) : 0;
  return {
    release_readiness: { id: "release_readiness", label: "Release readiness", value: input.releaseCount ? `${readiness}%` : "—", detail: input.releaseCount ? `${input.readyReleaseCount}/${input.releaseCount} ready` : "No releases yet", href: "/releases" },
    catalog_issues: { id: "catalog_issues", label: "Catalog issues", value: String(input.openBugCount), detail: "need attention", href: "/today#catalog-issues" },
    net_revenue: { id: "net_revenue", label: "Net revenue", value: formatMoney(input.totalNetRevenue), detail: "imported royalty rows", href: "/royalties" },
    unpaid_statements: { id: "unpaid_statements", label: "Unpaid statements", value: String(input.unpaidStatements), detail: "awaiting review", href: "/royalties" },
    due_tasks: { id: "due_tasks", label: "Open tasks", value: String(input.openTaskCount), detail: "sorted by urgency", href: "/ops-tasks" },
    analytics_health: { id: "analytics_health", label: "Analytics", value: !input.analyticsHasData && !input.analyticsRows.length ? "Not set up" : input.analyticsHealthy ? "Current" : "Check data", detail: !input.analyticsHasData ? "No imported data" : formatDataAge(input.analyticsLastSeenAt), href: "/analytics?section=data-health" },
  };
}

function sectionRegistry(input: PersonalDashboardInput, attentionIds: ReadonlySet<string>): Record<DashboardSectionId, DashboardSection> {
  return {
    releases: {
      id: "releases", title: "Releases", summary: input.releaseCount ? `${input.readyReleaseCount}/${input.releaseCount} ready` : "No releases yet", href: "/releases",
      rows: input.releaseRows.filter(row => !attentionIds.has(`release:${row.id}`)).slice(0, 3).map((release) => presentReleaseRow(release).row),
    },
    tasks: {
      id: "tasks", title: "Tasks", summary: `${input.openTaskCount} open`, href: "/ops-tasks",
      rows: input.attentionTasks.filter(row => !attentionIds.has(`task:${row.id}`)).slice(0, 3).map(presentTaskRow),
    },
    catalog: {
      id: "catalog", title: "Catalog issues", summary: input.openBugCount ? `${input.openBugCount} open` : "No open issues", href: "/today#catalog-issues",
      rows: input.attentionBugs.filter(row => !attentionIds.has(`catalog:${row.id}`)).slice(0, 3).map((bug) => presentCatalogRow(bug).row),
    },
    analytics: {
      id: "analytics", title: "Analytics", summary: input.analyticsHealthy ? "Sources current" : "Data needs attention", href: "/analytics",
      rows: input.analyticsRows.filter(row => !attentionIds.has(`analytics:${row.key}`)).slice(0, 3).map(row => ({ id: row.key, title: row.title, detail: row.detail, meta: row.metric ?? undefined, href: row.linkUrl ?? "/analytics" })),
    },
    royalties: {
      id: "royalties", title: "Royalties", summary: `${input.unpaidStatements} unpaid`, href: "/royalties",
      rows: input.unpaidRows.filter(row => !attentionIds.has(`royalty:${row.id}`)).slice(0, 3).map(presentRoyaltyRow),
    },
    funding: {
      id: "funding", title: "Funding", summary: input.fundingRows.length ? `${input.fundingRows.length} currencies` : "No coverage yet", href: "/budget",
      rows: input.fundingRows.slice(0, 3).map((row) => ({ id: row.currency, title: row.currency, detail: `${formatMoney(row.confirmed, row.currency)} confirmed`, meta: `${formatMoney(row.gap, row.currency)} gap`, href: "/budget" })),
    },
  };
}

function presentReleaseRow(release: ReleaseDashboardInput): { row: DashboardRow; context: string | null } {
  const blocker = summarizeReleaseBlockers(release.release_missing);
  return {
    row: {
      id: release.id,
      title: release.title,
      detail: blocker.label,
      meta: release.artist_name ?? undefined,
      href: `/releases/${encodeURIComponent(release.id)}?section=details#release-readiness`,
    },
    context: blocker.detail,
  };
}

function presentTaskRow(task: TaskDashboardInput): DashboardRow {
  return {
    id: task.id,
    title: task.task_name,
    detail: task.next_action || task.release_title || task.artist_name || "",
    meta: task.due_date ? `${task.is_overdue ? "Overdue since" : "Due"} ${formatDate(task.due_date)}` : undefined,
    href: `/ops-tasks?task=${encodeURIComponent(task.id)}`,
  };
}

function presentCatalogRow(bug: CatalogDashboardInput): { row: DashboardRow; subject: string | null } {
  const issue = presentCatalogIssue({ title: bug.title, description: bug.description, sourceTable: bug.source_table });
  return {
    row: {
      id: bug.id,
      title: issue.label,
      detail: issue.subject ? `${issue.kind}: ${issue.subject}` : issue.kind,
      meta: bug.priority ?? undefined,
      href: "/today#catalog-issues",
    },
    subject: issue.subject,
  };
}

function presentRoyaltyRow(royalty: RoyaltyDashboardInput): DashboardRow {
  return {
    id: royalty.id,
    title: royalty.record_name,
    detail: [royalty.artist_name, royalty.release_title, royalty.source].filter(Boolean).join(" · ") || "Unlinked statement",
    meta: formatMoney(royalty.net_revenue),
    href: "/royalties",
  };
}

function formatMoney(value: number | string | null, currency = "USD"): string {
  const amount = Number(value ?? 0);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  try {
    return safeAmount.toLocaleString("en-US", { style: "currency", currency, maximumFractionDigits: 2 });
  } catch {
    return `${safeAmount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`;
  }
}

function formatDate(value: Date | string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function formatDataAge(value: Date | string | null): string {
  if (!value) return "No analytics data received";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Analytics date unavailable";
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86_400_000));
  if (days === 0) return "Analytics updated today";
  return `Analytics updated ${days} day${days === 1 ? "" : "s"} ago`;
}
