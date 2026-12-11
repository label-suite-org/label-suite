"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type {
  AnalyticsCommandCenter,
  AnalyticsCommandFilter,
  AnalyticsCommandPeriodSummary,
  AnalyticsInsightCard,
  AnalyticsPlatform,
  AnalyticsSourceMixRow,
  CommandCityRow,
  CommandPlaylistRow,
  CommandShazamRow,
  CommandTrackRow,
  FilterOption,
} from "../../server/analytics-command-center-core";
import { analyticsGrowthClass, formatAnalyticsLongDate, formatAnalyticsPercent } from "./utils";
import { DEFAULT_ORG_TIME_ZONE } from "../../lib/org-date-time";
import { formatUtcDate } from "../../lib/utc-format";
import { Select as AppSelect } from "../ui/select";
import {
  ANALYTICS_IMPORT_STALE_AFTER_HOURS,
  analyticsSectionHref,
  analyticsSyncRunsHref,
  type AnalyticsSection,
} from "../../lib/analytics-workspace";

import ProviderIntegrityNotice from "./ProviderIntegrityNotice";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty as EmptyState, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

type CommandCenterSection = Extract<
  AnalyticsSection,
  "overview" | "trends" | "audience" | "discovery"
>;

interface Props {
  command: AnalyticsCommandCenter;
  section: CommandCenterSection;
  search?: string;
  timeZone?: string;
}

interface ReportingMeta {
  caption: string;
  notes: ReactNode[];
}

const sectionCopy = {
  overview: { title: "Analytics Overview", description: "Key movement and decisions across the selected analytics scope." },
  trends: { title: "Trends", description: "Daily movement and catalogue momentum for the selected period." },
  audience: { title: "Audience", description: "Markets, listener composition, and demand signals." },
  discovery: { title: "Discovery", description: "Streaming sources, playlists, and discovery opportunities." },
} as const;

export default function AnalyticsCommandCenterView({ command, section, search = "", timeZone = DEFAULT_ORG_TIME_ZONE }: Props) {
  const params = new URLSearchParams(search);
  const currentUrl = new URL(`/analytics?${params}`, "https://analytics.invalid");
  const dataHealthHref = analyticsSectionHref("data-health", currentUrl);
  const syncRunsHref = analyticsSyncRunsHref(currentUrl);
  const requestedPeriod = params.get("period");
  const selectedPeriod = command.periods.find((period) => period.key === requestedPeriod)
    ?? command.periods.find((period) => period.key === command.defaultPeriod)
    ?? command.periods[0];
  // Audience is a catalogue-wide snapshot; every other view follows the selected period and filters.
  const showsScope = section !== "audience";
  const sectionHeading = (
    <div className="space-y-1">
      <h2 id={`analytics-${section}-heading`} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none sm:text-2xl">
        {sectionCopy[section].title}
      </h2>
      <p className="max-w-prose text-sm text-muted-foreground">{sectionCopy[section].description}</p>
    </div>
  );

  if (command.dataHealth.totalRows === 0) {
    const failed = command.dataHealth.latestRunStatus === "failed";
    return (
      <section aria-labelledby={`analytics-${section}-heading`} className="space-y-3">
        {sectionHeading}
        <EmptyState>
          <EmptyHeader>
            <EmptyTitle><h3>{failed ? "Latest import failed" : "No analytics data yet"}</h3></EmptyTitle>
            <EmptyDescription>
              {failed
                ? "No analytics rows are available. Review the latest import before trying again."
                : command.dataHealth.latestRunStatus
                  ? "No analytics rows are available. Review import history or add a supported export."
                  : "Import a Spotify audience CSV or a Sisense track snapshot to see available metrics."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <a href={failed ? syncRunsHref : dataHealthHref} className={buttonVariants()}>
              {failed ? "Review import" : "Import analytics"}
            </a>
            {!command.availableArtists.length && (
              <EmptyDescription>
                You’ll need an artist to link your import. <a href="/artists">Open your artist roster.</a>
              </EmptyDescription>
            )}
          </EmptyContent>
        </EmptyState>
      </section>
    );
  }

  const hasActiveFilters =
    Boolean(command.activeFilters.artistId) ||
    Boolean(command.activeFilters.releaseId) ||
    Boolean(command.activeFilters.platforms?.length);
  const reportingWindow = periodWindow(selectedPeriod);
  const allHistoryReportingLabel = command.dataWindow.from && command.dataWindow.to
    ? `Source coverage from ${command.dataWindow.from} to ${command.dataWindow.to}`
    : "Source dates unavailable";

  const dailySourceMeta = buildReportingMeta({
    command, syncRunsHref, timeZone,
    sourceWidgetKeys: ["csv-daily-source-mix", "spotify-streams-source", "apple-streams-source"],
    sourceLabel: "Sisense daily source mix",
    reportingLabel: reportingWindow,
    scopeLabel: command.providerIntegrity ? `Scope: selected recording ${command.providerIntegrity.track ?? "unknown"}` : "Scope: selected-period trend",
  });
  const trackTotalsMeta = buildReportingMeta({
    command, syncRunsHref, timeZone,
    sourceWidgetKeys: ["csv-track-totals", "tracks-by-growth-rate"],
    sourceLabel: "Sisense track totals",
    reportingLabel: command.providerIntegrity ? `Provider export: ${command.providerIntegrity.dateRange ?? "unknown period"}` : allHistoryReportingLabel,
    scopeLabel: command.activeFilters.artistId || command.activeFilters.releaseId
      ? "Scope: selected artist/release filters"
      : "Scope: catalogue-wide",
  });
  const geoMeta = buildReportingMeta({
    command, syncRunsHref, timeZone,
    sourceWidgetKeys: ["csv-geo-superfans", "spotify-superfans-active-streams-city"],
    sourceLabel: "Sisense geo superfans",
    reportingLabel: command.providerIntegrity ? `Provider export: ${command.providerIntegrity.dateRange ?? "unknown period"}` : allHistoryReportingLabel,
    scopeLabel: "Scope: reported rows only; completeness is unverified",
  });
  const playlistMeta = buildReportingMeta({
    command, syncRunsHref, timeZone,
    sourceWidgetKeys: ["csv-playlists", "spotify-playlist-listings"],
    sourceLabel: "Sisense playlists",
    reportingLabel: command.providerIntegrity ? `Provider export: ${command.providerIntegrity.dateRange ?? "unknown period"}` : allHistoryReportingLabel,
    scopeLabel: "Scope: reported rows only; completeness is unverified",
  });
  const shazamMeta = buildReportingMeta({
    command, syncRunsHref, timeZone,
    sourceWidgetKeys: ["csv-shazams-city", "shazams-city"],
    sourceLabel: "Sisense shazams by city",
    reportingLabel: command.providerIntegrity ? `Provider export: ${command.providerIntegrity.dateRange ?? "unknown period"}` : allHistoryReportingLabel,
    scopeLabel: "Scope: selected recording, reported cities only; not worldwide",
  });
  const requestedPlatformWidgetKeys = command.activeFilters.platforms?.length
    ? command.activeFilters.platforms.map((platform) => platform === "apple" ? "apple-streams-source" : "spotify-streams-source")
    : ["spotify-streams-source", "apple-streams-source"];
  const dailySourceAvailability = ["empty", "invalid"].includes(selectedPeriod.trendState.kind) ? { available: false as const, reason: "No valid daily observations in this period." } : sourceAvailability(command, [["csv-daily-source-mix"], requestedPlatformWidgetKeys]);
  const trackTotalsAvailability = command.providerIntegrity ? { available: false as const, reason: "Artist totals are unverified; inspect reported rows in Data Health." } : sourceAvailability(command, [["csv-track-totals"], ["tracks-by-growth-rate"]]);
  const geoAvailability = sourceAvailability(command, [["csv-geo-superfans"], ["spotify-superfans-active-streams-city"]]);
  const insightAvailability = {
    daily: dailySourceAvailability,
    tracks: trackTotalsAvailability,
    cities: geoAvailability,
    playlists: sourceAvailability(command, [["csv-playlists"], ["spotify-playlist-listings"]]),
  };
  const availableInsights = selectedPeriod.insights.filter((insight) => insightAvailability[insight.source].available);
  const catalogueMetricLabel = command.activeFilters.artistId
    ? "Selected artist combined streams"
    : command.activeFilters.releaseId
      ? "Selected release combined streams"
      : "Catalogue combined streams";
  return (
    <section aria-labelledby={`analytics-${section}-heading`} className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {sectionHeading}
          {section === "audience" ? (
            <span className="text-sm font-medium text-muted-foreground">
              All available audience data
            </span>
          ) : showsScope ? (
            <nav aria-label="Reporting period" className="flex w-fit rounded-lg border border-border bg-background p-1">
              {command.periods.map((period) => {
                const periodParams = new URLSearchParams(params);
                periodParams.set("period", period.key);
                const current = selectedPeriod.key === period.key;
                return (
                  <a key={period.key} href={`/analytics?${periodParams}`}
                    aria-current={current ? "true" : undefined}
                    className={buttonVariants({ variant: current ? "secondary" : "ghost", className: `min-w-11 max-md:min-h-11 ${current ? "text-foreground" : "text-muted-foreground"}` })}>
                    {period.key === "all" ? "All" : period.key.toUpperCase()}
                  </a>
                );
              })}
            </nav>
          ) : null}
        </div>

        {section === "audience" ? (
          <p className="border-l-2 border-[var(--border)] pl-3 text-sm text-[var(--muted-foreground)]">
            Audience is a catalogue-wide snapshot. The imported files have no per-row dates or artist/release links, so period and object filters are unavailable.
          </p>
        ) : (
          <FilterBar
            artists={command.availableArtists}
            releases={command.availableReleases}
            activeFilters={command.activeFilters}
            hasActiveFilters={hasActiveFilters}
          />
        )}
        {section === "overview" && command.providerIntegrity && (
          <ProviderIntegrityNotice
            integrity={command.providerIntegrity}
            dataHealthHref={dataHealthHref}
          />
        )}

        {section === "overview" && (
          <DataFreshnessBanner
            command={command}
            syncRunsHref={syncRunsHref}
            timeZone={timeZone}
            dataHealthHref={command.providerIntegrity ? undefined : dataHealthHref}
          />
        )}

        {section === "overview" && (
          <div className="divide-y divide-border border-y border-border">
            <MetricRow
              label={command.providerIntegrity ? "Selected recording · reported daily streams" : "Selected-period combined streams"}
              value={dailySourceAvailability.available ? formatNumber(selectedPeriod.streamTotal) : "Unavailable"}
              delta={dailySourceAvailability.available ? selectedPeriod.changePct : null}
              note={dailySourceAvailability.reason}
              meta={dailySourceMeta}
            />
            <MetricRow
              label={catalogueMetricLabel}
              value={trackTotalsAvailability.available ? formatNumber(command.catalog.totalStreams) : "Unavailable"}
              note={trackTotalsAvailability.reason}
              meta={trackTotalsMeta}
            />
            <MetricRow
              label="Top mover"
              value={trackTotalsAvailability.available ? command.catalog.topMover?.trackTitle ?? "—" : "Unavailable"}
              delta={trackTotalsAvailability.available ? command.catalog.topMover?.streamsGrowth ?? null : null}
              note={trackTotalsAvailability.reason}
              meta={trackTotalsMeta}
            />
            <MetricRow
              label="Top city"
              value={geoAvailability.available ? command.markets.topCity?.city ?? "—" : "Unavailable"}
              note={!geoAvailability.available ? geoAvailability.reason : command.markets.topCity ? `${formatNumber(command.markets.topCity.streams)} streams` : undefined}
              meta={geoMeta}
            />
            <MetricRow
              label="Top source"
              value={dailySourceAvailability.available
                ? selectedPeriod.topSource ? `${titleCase(selectedPeriod.topSource.platform)} · ${selectedPeriod.topSource.source}` : "—"
                : "Unavailable"}
              note={!dailySourceAvailability.available ? dailySourceAvailability.reason : selectedPeriod.topSource ? `${formatAnalyticsPercent(selectedPeriod.topSource.sharePct)} share` : "No source data"}
              meta={dailySourceMeta}
            />
          </div>
        )}
      </div>

      {section === "overview" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {availableInsights.map((insight) => <InsightCard key={insight.label} insight={insight} />)}
          {availableInsights.length === 0 && <p className="col-span-full text-sm text-muted-foreground">Recommendations require current, reconciled source data and verified recording coverage.</p>}
        </div>
      )}

      {section === "trends" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel
            title="Daily streams trend"
            description="Reported Spotify and Apple daily streams for the exported recording scope. Gaps and differing provider cutoffs can make this sum incomplete."
            metadata={dailySourceMeta}
          >
            <TrendChart period={selectedPeriod} />
          </Panel>
          <Panel
            title="Reported combined catalogue rows (unverified)"
            description="Combined-platform counts and growth within the export window; platform buttons do not change these catalogue values. Recording coverage and provider agreement are unverified."
            metadata={trackTotalsMeta}
          >
            <CatalogueMovers rows={command.catalog.topTracks} />
          </Panel>
        </div>
      )}

      {section === "audience" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel
            title="Reported cities"
            description="Cities with the strongest stream/superfan concentration."
            metadata={geoMeta}
          >
            <MarketList rows={command.markets.topCities.slice(0, 8)} />
          </Panel>
          <Panel
            title="Shazam demand"
            description="Cities where people actively identify tracks."
            metadata={shazamMeta}
          >
            <ShazamList rows={command.markets.shazams} />
          </Panel>
        </div>
      )}

      {section === "discovery" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel
            title="Discovery source mix"
            description="Separates algorithmic/radio lift from collection, playlist, search, and Apple discovery."
            metadata={dailySourceMeta}
          >
            <SourceMix rows={selectedPeriod.topSources} total={selectedPeriod.streamTotal} />
          </Panel>
          <Panel
            title="Playlist opportunities"
            description="Top playlist stream contribution. Position fields show where follow-up may be possible."
            metadata={playlistMeta}
          >
            <PlaylistList rows={command.playlists.rows.slice(0, 8)} />
          </Panel>
        </div>
      )}
    </section>
  );
}

function DataFreshnessBanner({ command, syncRunsHref, timeZone, dataHealthHref }: {
  command: AnalyticsCommandCenter;
  syncRunsHref: string;
  timeZone: string;
  /** Omitted when another overview notice already links to Data Health. */
  dataHealthHref?: string;
}) {
  const sourceRows = command.dataHealth.widgetRows
    .map((widget) => ({
      ...widget,
      label: widgetKeyToLabel(widget.widgetKey),
      stale: isStale(widget.lastSeenAt),
    }))
    .filter((row) => row.rowCount > 0);

  const lastSeenAt = command.dataHealth.lastSeenAt;
  const latestRun = command.dataHealth.latestRunStatus;
  const stale = isStale(lastSeenAt);
  const label = lastSeenAt ? formatAnalyticsLongDate(lastSeenAt, timeZone) : "No imported rows yet";
  const staleRows = sourceRows.filter((row) => row.stale);
  const staleSource = staleRows[0]?.label ?? "source rows";
  const status = !lastSeenAt ? "No import timestamp" : stale ? "Stale import" : "Current import";

  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4">
      <details className="min-w-0 text-sm">
        <summary className="w-fit cursor-pointer rounded-md py-2 font-medium focus-visible:outline-2 focus-visible:outline-ring max-md:min-h-11">
          Sisense import <span className="ml-2 font-normal text-muted-foreground">{status}{lastSeenAt && ` · ${label}`}</span>
        </summary>
        <div className="max-w-prose space-y-1 pb-3 text-sm text-muted-foreground">
          <p>Source window: {command.dataWindow.from && command.dataWindow.to ? `${command.dataWindow.from} – ${command.dataWindow.to}` : "no dated rows"}. Stale after {ANALYTICS_IMPORT_STALE_AFTER_HOURS} hours.</p>
          <p>Latest run: {latestRun ?? "unknown"}</p>
          {stale && <>
            <p>These exports use different recording and artist scopes. Review the source scope and reporting dates before comparing figures.</p>
            <p className="break-words">Affected source: <strong>{staleSource}</strong>. Open <a href={syncRunsHref} className="underline underline-offset-2">sync runs</a> for remediation details.</p>
          </>}
        </div>
      </details>
      {dataHealthHref && (
        <a href={dataHealthHref} className={buttonVariants({ variant: "link", className: "px-0 max-md:min-h-11" })}>
          Open Data Health
        </a>
      )}
    </div>
  );
}

function widgetKeyToLabel(widgetKey: string): string {
  const sourceLabels: Record<string, string> = {
    "csv-daily-source-mix": "Sisense daily source mix",
    "csv-track-totals": "Sisense track totals",
    "csv-geo-superfans": "Sisense geo superfans",
    "csv-demographics": "Sisense demographics",
    "csv-playlists": "Sisense playlists",
    "csv-shazams-city": "Sisense shazams by city",
  };

  return sourceLabels[widgetKey] ?? widgetKey;
}

function isStale(lastSeenAt: string | Date | null): boolean {
  if (!lastSeenAt) return true;
  return Date.now() - new Date(lastSeenAt).getTime() > ANALYTICS_IMPORT_STALE_AFTER_HOURS * 60 * 60 * 1000;
}

function buildReportingMeta({
  command,
  syncRunsHref,
  timeZone,
  sourceWidgetKeys,
  sourceLabel,
  reportingLabel,
  scopeLabel,
}: {
  command: AnalyticsCommandCenter;
  syncRunsHref: string;
  timeZone: string;
  sourceWidgetKeys: string[];
  sourceLabel: string;
  reportingLabel: string;
  scopeLabel: string;
}): ReportingMeta {
  const sourceLastSeenAt = sourceWidgetKeys.length
    ? maxLastSeenAt(command.dataHealth.widgetRows
      .filter((widget) => sourceWidgetKeys.includes(widget.widgetKey))
      .map((widget) => widget.lastSeenAt))
    : command.dataHealth.lastSeenAt;
  const affectedSourceRows = command.dataHealth.widgetRows
    .filter((widget) => sourceWidgetKeys.includes(widget.widgetKey) && widget.rowCount > 0)
    .filter((widget) => isStale(widget.lastSeenAt));
  const isSourceStale = affectedSourceRows.length > 0 || isStale(sourceLastSeenAt);
  const staleSourceLabels = affectedSourceRows.map((widget) => widgetKeyToLabel(widget.widgetKey));
  const staleSourceLabelText = staleSourceLabels.join(", ");

  const freshness = !sourceLastSeenAt ? "unknown" : isSourceStale ? "stale" : "current";
  const notes: ReactNode[] = [
    `Source: ${sourceLabel}`,
    `Reporting: ${reportingLabel}`,
    scopeLabel,
    <span key={`freshness-${sourceLabel}`}>
      Import freshness: <strong>{freshness}</strong>.
      {isSourceStale && staleSourceLabels.length
        ? (
          <span>
            {" "}
            Affected source{staleSourceLabels.length > 1 ? "s" : ""}:{" "}
            <strong>{staleSourceLabelText}</strong>. Open{" "}
            <a href={syncRunsHref} className="underline underline-offset-2">sync runs</a> for remediation details.
          </span>
        )
        : null}
    </span>,
    `Last seen: ${formatAnalyticsLongDate(sourceLastSeenAt, timeZone)}`,
    `Stale threshold: ${ANALYTICS_IMPORT_STALE_AFTER_HOURS} hours`,
  ];
  return { caption: `${reportingLabel} · Import ${freshness === "unknown" ? "freshness unknown" : freshness}`, notes };
}

function sourceAvailability(
  command: AnalyticsCommandCenter,
  alternativeSourceGroups: string[][],
): { available: true; reason: "" } | { available: false; reason: string } {
  const sourceRows = command.dataHealth.widgetRows.filter((widget) => widget.rowCount > 0);
  const sourceRowByKey = new Map(sourceRows.map((widget) => [widget.widgetKey, widget]));
  let hasCompleteStaleGroup = false;

  for (const sourceGroup of alternativeSourceGroups) {
    const groupRows = sourceGroup.map((key) => sourceRowByKey.get(key));
    if (groupRows.some((row) => !row)) continue;
    if (groupRows.every((row) => row && !isStale(row.lastSeenAt))) return { available: true, reason: "" };
    hasCompleteStaleGroup = true;
  }

  if (hasCompleteStaleGroup) return { available: false, reason: "Source data is stale." };
  const expectedKeys = new Set(alternativeSourceGroups.flat());
  if (sourceRows.some((row) => expectedKeys.has(row.widgetKey))) {
    return { available: false, reason: "Source data is incomplete." };
  }
  return { available: false, reason: "Source data is unavailable." };
}

function FilterBar({
  artists,
  releases,
  activeFilters,
  hasActiveFilters,
}: {
  artists: FilterOption[];
  releases: FilterOption[];
  activeFilters: AnalyticsCommandFilter;
  hasActiveFilters: boolean;
}) {
  const selectedPlatforms = activeFilters.platforms ?? [];

  function applyFilter(updates: Partial<AnalyticsCommandFilter>) {
    const params = new URLSearchParams(window.location.search);
    const merged: AnalyticsCommandFilter = {
      ...activeFilters,
      ...updates,
    };

    if (merged.artistId) params.set("artist", merged.artistId);
    else params.delete("artist");

    if (merged.releaseId) params.set("release", merged.releaseId);
    else params.delete("release");

    if (merged.platforms?.length) params.set("platform", merged.platforms.join(","));
    else params.delete("platform");

    const query = params.toString();
    window.location.assign(`${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  }

  function togglePlatform(platform: AnalyticsPlatform) {
    const next = selectedPlatforms.includes(platform)
      ? selectedPlatforms.filter((p) => p !== platform)
      : [...selectedPlatforms, platform];
    applyFilter({ platforms: next.length ? next : undefined });
  }

  return (
    <details className="min-w-0 border-y border-border">
      <summary className="cursor-pointer rounded-md py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
        Filters <span className="ml-2 break-words font-normal text-muted-foreground">{[
          activeFilters.artistId ? artists.find(a => a.id === activeFilters.artistId)?.label ?? "Selected artist" : "All artists",
          activeFilters.releaseId ? releases.find(r => r.id === activeFilters.releaseId)?.label ?? "Selected release" : "All releases",
          selectedPlatforms.length ? selectedPlatforms.map(titleCase).join(" + ") : "All platforms",
        ].join(" · ")}</span>
      </summary>
      <div className="flex flex-wrap items-end gap-3 pb-4">
      <label className="grid min-w-0 gap-1 text-sm max-sm:w-full">
        <span className="text-[var(--muted-foreground)]">Artist</span>
        <AppSelect
          value={activeFilters.artistId ?? ""}
          onValueChange={(value) => applyFilter({ artistId: value || undefined, releaseId: undefined })}
          options={[{ value: "", label: "All artists" }, ...artists.map((artist) => ({ value: artist.id, label: artist.label }))]}
          aria-label="Filter analytics by artist"
          placeholder="All artists"
          className="h-9 max-w-full min-w-0 max-md:h-11 sm:w-48 [&>span:first-child]:truncate"
        />
      </label>

      <label className="grid min-w-0 gap-1 text-sm max-sm:w-full">
        <span className="text-[var(--muted-foreground)]">Release</span>
        <AppSelect
          value={activeFilters.releaseId ?? ""}
          onValueChange={(value) => applyFilter({ releaseId: value || undefined })}
          options={[{ value: "", label: activeFilters.artistId ? "All artist releases" : "All releases" }, ...releases.map((release) => ({ value: release.id, label: release.label }))]}
          aria-label="Filter analytics by release"
          placeholder={activeFilters.artistId ? "All artist releases" : "All releases"}
          className="h-9 max-w-full min-w-0 max-md:h-11 sm:w-60 [&>span:first-child]:truncate"
        />
      </label>

      <div className="flex items-center gap-1.5 text-sm">
        <span className="text-[var(--muted-foreground)]">Platform</span>
        {(["spotify", "apple"] as AnalyticsPlatform[]).map((platform) => (
          <Button
            key={platform}
            type="button"
            onClick={() => togglePlatform(platform)}
            aria-pressed={selectedPlatforms.includes(platform)}
            variant={selectedPlatforms.includes(platform) ? "default" : "outline"}
            className="h-9 max-md:h-11"
          >
            {titleCase(platform)}
          </Button>
        ))}
      </div>

      {hasActiveFilters && (
        <Button variant="ghost"
          type="button"
          onClick={() => applyFilter({ artistId: undefined, releaseId: undefined, platforms: undefined })}
          className="max-md:h-11"
        >
          Clear all filters
        </Button>
      )}
      </div>
    </details>
  );
}

function MetricRow({ label, value, delta, note, meta }: {
  label: string;
  value: string;
  delta?: number | null;
  note?: string;
  meta: ReportingMeta;
}) {
  return (
    <details className="group/metric">
      <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 rounded-md px-2 py-3 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] [&::-webkit-details-marker]:hidden">
        <span className="break-words text-sm font-medium">{label}</span>
        <span className="col-start-1 min-w-0 sm:col-start-2 sm:row-start-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className={value === "Unavailable" ? "text-sm text-muted-foreground" : "break-words text-lg font-semibold tabular-nums"}>{value}</span>
            {delta != null && <span className={`text-xs font-semibold ${analyticsGrowthClass(delta)}`}>{delta > 0 ? "↑" : delta < 0 ? "↓" : "·"} {formatAnalyticsPercent(Math.abs(delta))}</span>}
          </span>
          {note && <span className="mt-0.5 block text-sm text-muted-foreground">{note}</span>}
        </span>
        <span className="col-start-2 row-start-1 flex items-center gap-1 text-xs text-muted-foreground sm:col-start-3">
          Source notes <ChevronDown aria-hidden="true" className="size-4 group-open/metric:rotate-180" />
        </span>
      </summary>
      <ReportingNotes notes={meta.notes} />
    </details>
  );
}

function ReportingNotes({ notes }: { notes: ReactNode[] }) {
  return (
    <div className="mb-3 ml-2 space-y-1 border-l border-border pl-3 text-sm text-muted-foreground">
      {notes.map((item, index) => <p className="break-words" key={index}>{item}</p>)}
    </div>
  );
}

function InsightCard({ insight }: { insight: AnalyticsInsightCard }) {
  const toneClass = insight.tone === "good"
    ? "bg-emerald-50/55 text-emerald-950 dark:bg-emerald-950/18 dark:text-emerald-100"
    : insight.tone === "watch"
      ? "bg-amber-50/55 text-amber-950 dark:bg-amber-950/18 dark:text-amber-100"
      : "bg-muted/18 text-[var(--foreground)]";
  return (
    <article className={`p-4 ${toneClass}`}>
      <p className="text-xs font-medium opacity-80">{insight.label}</p>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h3 className="font-semibold leading-tight">{insight.title}</h3>
        <span className="shrink-0 bg-white/60 px-2 py-1 text-sm font-semibold tabular-nums dark:bg-black/20">{insight.metric}</span>
      </div>
      <p className="mt-3 text-sm opacity-80">{insight.detail}</p>
      <p className="mt-4 text-sm font-medium">→ {insight.action}</p>
    </article>
  );
}

function Panel({
  title,
  description,
  metadata,
  children,
}: {
  title: string;
  description: string;
  metadata: ReportingMeta;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 border-t border-border pt-4">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>
      <p className="mt-2 text-sm font-medium">{metadata.caption}</p>
      <div className="my-4">{children}</div>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer rounded-md py-2 text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring max-md:min-h-11">Source notes<span className="sr-only"> for {title}</span></summary>
        <ReportingNotes notes={metadata.notes} />
      </details>
    </section>
  );
}

function TrendChart({ period }: { period: AnalyticsCommandPeriodSummary }) {
  const max = Math.max(...period.dailyTrend.map((point) => point.total), 1);
  const sampled = period.dailyTrend.length > 70 ? period.dailyTrend.filter((_, i) => i % Math.ceil(period.dailyTrend.length / 70) === 0) : period.dailyTrend;
  if (period.trendState.kind === "empty") {
    return <Empty>No trend rows for this period.</Empty>;
  }

  if (period.trendState.kind === "invalid") {
    return <Empty>Trend data for this period is invalid. Check source dates and numeric stream values.</Empty>;
  }

  if (!sampled.length) return <Empty>No trend rows for this period.</Empty>;

  const trendNotice = period.trendState.kind === "insufficient"
    ? <p className="text-xs text-amber-700 dark:text-amber-200">Insufficient trend points for a reliable shape, but visible data is shown.</p>
    : null;

  return (
    <div className="space-y-4">
      {trendNotice}
      <div className="flex h-64 items-end gap-1 border-b border-l border-[var(--border)] px-2 pt-6">
        {sampled.map((point) => (
          <div
            key={point.date}
            role="img"
            aria-label={`${formatUtcDate(point.date) ?? point.date}: ${formatNumber(point.total)} streams`}
            className="group relative flex h-full min-w-0 flex-1 items-end justify-center"
          >
            <div
              className="w-full rounded-t bg-[var(--foreground)]/75 transition group-hover:bg-[var(--foreground)]"
              style={{ height: `${Math.max((point.total / max) * 100, 2)}%` }}
              title={`${formatUtcDate(point.date) ?? point.date}: ${formatNumber(point.total)} streams`}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 hidden -translate-x-1/2 rounded-lg border border-[var(--border)] bg-[var(--popover,var(--card))] px-2 py-1 text-xs shadow group-hover:block whitespace-nowrap">
              {formatUtcDate(point.date) ?? point.date}: {formatNumber(point.total)} streams
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3 text-sm">
        <MiniStat label="Avg/day" value={formatNumber(Math.round(period.streamTotal / Math.max(period.dailyTrend.length, 1)))} />
        <MiniStat label="Best day" value={formatNumber(Math.max(...period.dailyTrend.map((point) => point.total), 0))} />
        <MiniStat label="Days" value={formatNumber(period.dailyTrend.length)} />
      </div>
    </div>
  );
}

function SourceMix({ rows, total }: { rows: AnalyticsSourceMixRow[]; total: number }) {
  if (!rows.length) return <Empty>No source rows for this period.</Empty>;
  return (
    <div className="space-y-3">
      {rows.slice(0, 8).map((row) => (
        <div key={`${row.platform}-${row.source}`}>
          <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
            <span className="min-w-0 break-words" title={row.source}>
              <span className="text-[var(--muted-foreground)]">{titleCase(row.platform)}</span> · {row.source}
            </span>
            <span className="shrink-0 text-right font-semibold tabular-nums">{formatNumber(row.streams)}</span>
          </div>
          <div className="h-2 rounded-full bg-[var(--muted)]">
            <div className="h-2 rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.max(total ? (row.streams / total) * 100 : 0, 2)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function CatalogueMovers({ rows }: { rows: CommandTrackRow[] }) {
  if (!rows.length) return <Empty>No catalogue rows.</Empty>;
  return (
    <div className="space-y-3">
      {rows.slice(0, 8).map((row) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-[var(--border)] pb-3 last:border-0 last:pb-0">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium" title={row.trackTitle}>{row.trackTitle}</p>
            <p className="text-xs text-[var(--muted-foreground)]">{row.primaryArtist ?? "—"}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{formatNumber(row.combinedStreams)}</p>
            <p className={`text-xs font-medium ${analyticsGrowthClass(row.streamsGrowth)}`}>{row.streamsGrowth === null ? "—" : `${row.streamsGrowth >= 0 ? "+" : ""}${formatAnalyticsPercent(row.streamsGrowth)}`}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function MarketList({ rows }: { rows: CommandCityRow[] }) {
  if (!rows.length) return <Empty>No market rows.</Empty>;
  const max = Math.max(...rows.map((row) => row.streams), 1);
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.city}>
          <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
            <span className="min-w-0 break-words" title={row.city}>{row.city}</span>
            <span className="shrink-0 text-right font-semibold tabular-nums">{formatNumber(row.streams)}</span>
          </div>
          <div className="h-2 rounded-full bg-[var(--muted)]">
            <div className="h-2 rounded-full bg-[var(--chart-2)]" style={{ width: `${Math.max((row.streams / max) * 100, 2)}%` }} />
          </div>
          {row.listeners !== null && <p className="mt-1 text-xs text-[var(--muted-foreground)]">{formatNumber(row.listeners)} superfans</p>}
        </div>
      ))}
    </div>
  );
}

function PlaylistList({ rows }: { rows: CommandPlaylistRow[] }) {
  if (!rows.length) return <Empty>No playlist rows.</Empty>;
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-[var(--border)] pb-3 last:border-0 last:pb-0">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium" title={row.label}>{row.label}</p>
            <p className="text-xs text-[var(--muted-foreground)]">{row.dimensions.playlist__owner_id ?? row.dimensions.playlist_owner_id ?? "unknown owner"}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{formatNumber(row.metrics.streams == null ? null : Number(row.metrics.streams))}</p>
            <p className="text-xs text-[var(--muted-foreground)]">pos {row.metrics.latest_position ?? "—"}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function ShazamList({ rows }: { rows: CommandShazamRow[] }) {
  if (!rows.length) return <Empty>No Shazam rows.</Empty>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.id} className="rounded-2xl border border-[var(--border)] p-3">
          <p className="break-words text-sm font-medium" title={row.label}>{row.label}</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{formatNumber(row.metrics.shazams == null ? null : Number(row.metrics.shazams))}</p>
          <p className="text-xs text-[var(--muted-foreground)]">Shazams</p>
        </div>
      ))}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)]/60 p-3">
      <p className="text-xs text-[var(--muted-foreground)]">{label}</p>
      <p className="mt-1 font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted-foreground)]">{children}</p>;
}

function periodWindow(period: AnalyticsCommandPeriodSummary): string {
  if (!period.from || !period.to) return period.label;
  return `${period.label} · ${shortDate(period.from)}–${shortDate(period.to)}`;
}

function shortDate(value: string): string {
  const date = parseIsoDate(value);
  if (!date) return value.slice(0, 10);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

function maxLastSeenAt(values: Array<string | Date | null>): string | null {
  const timestamps = values
    .map((value) => parseIsoDate(typeof value === "string" ? value : value?.toISOString() ?? null))
    .filter((value): value is Date => Boolean(value))
    .map((value) => value.getTime());

  if (!timestamps.length) return null;
  return new Date(Math.max(...timestamps)).toISOString();
}

function formatNumber(value: number | null): string {
  if (value === null) return "—";
  return NUMBER_FORMAT.format(value);
}

function parseIsoDate(value: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value.length <= 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function titleCase(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NUMBER_FORMAT = new Intl.NumberFormat("en-US");
