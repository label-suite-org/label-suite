export const ANALYTICS_SECTIONS = [
  { id: "overview", label: "Overview", description: "Key movement and decisions" },
  { id: "trends", label: "Trends", description: "Daily movement and catalogue momentum" },
  { id: "audience", label: "Audience", description: "Markets and listener composition" },
  { id: "discovery", label: "Discovery", description: "Sources, playlists, and demand signals" },
  { id: "forecast", label: "Forecast", description: "Scenario planning and projections" },
  { id: "data-health", label: "Data Health", description: "Coverage, freshness, and duplicate review" },
] as const;

export type AnalyticsSection = (typeof ANALYTICS_SECTIONS)[number]["id"];

/** A Sisense import is current for the same 48-hour window used by Data Health. */
export const ANALYTICS_IMPORT_STALE_AFTER_HOURS = 48;

/**
 * Reporting dates lag the import: Sisense's daily sync on day D returns rows
 * through D−2 00:00, already about 51 hours old. Allow that lag, one day until
 * the next 03:00 sync, its run time and margin, so a current feed stays fresh and
 * a missed sync is flagged a few hours after it should have run.
 */
export const ANALYTICS_REPORTING_STALE_AFTER_HOURS = 78;

const SECTION_IDS = new Set<string>(ANALYTICS_SECTIONS.map((section) => section.id));

export function parseAnalyticsSection(value: string | null | undefined): AnalyticsSection {
  return value && SECTION_IDS.has(value) ? value as AnalyticsSection : "overview";
}

export function analyticsSectionHref(section: AnalyticsSection, currentUrl: URL): string {
  const params = new URLSearchParams(currentUrl.search);
  params.set("section", section);
  return `/analytics?${params.toString()}`;
}

/** Canonical remediation target for freshness warnings, retaining the active scope. */
export function analyticsSyncRunsHref(currentUrl: URL): string {
  return `${analyticsSectionHref("data-health", currentUrl)}#analytics-sync-runs`;
}

/** Section-level and in-section anchors kept from the single-page report. */
const ANALYTICS_ANCHOR_SECTIONS = new Map<string, AnalyticsSection>([
  ...ANALYTICS_SECTIONS.map(({ id }) => [id, id] as const),
  ["native-music-heading", "overview"],
  ["native-music-import", "data-health"],
  ["analytics-data-health", "data-health"],
  ["analytics-sync-runs", "data-health"],
]);

/**
 * Older links address a section by `#hash`. Resolve one that belongs to another
 * section to that section's URL, keeping scope and any in-section anchor.
 */
export function analyticsHashHref(currentUrl: URL, activeSection: AnalyticsSection): string | null {
  let anchor: string;
  try {
    anchor = decodeURIComponent(currentUrl.hash.slice(1));
  } catch {
    return null;
  }
  const section = ANALYTICS_ANCHOR_SECTIONS.get(anchor);
  if (!section || section === activeSection) return null;
  const href = analyticsSectionHref(section, currentUrl);
  return section === anchor ? href : `${href}#${anchor}`;
}

export const ANALYTICS_FORECAST_BASELINE = {
  artist: "True Blue",
  source: "Spotify for Artists",
  period: "Jan 2024 – Jun 2026",
} as const;

type AnalyticsForecastScope =
  | { status: "available" }
  | { status: "missing-baseline" | "unsupported-scope"; href: string };

/** Resolve the fixed, artist-wide baseline using only the current workspace's roster. */
export function resolveAnalyticsForecastScope(
  url: URL,
  artists: readonly { id: string; name: string }[],
): AnalyticsForecastScope {
  const baselineName = ANALYTICS_FORECAST_BASELINE.artist.toLowerCase();
  const matchingArtists = artists.filter(
    ({ name }) => name.trim().toLowerCase() === baselineName,
  );
  if (matchingArtists.length !== 1) {
    return { status: "missing-baseline", href: analyticsSectionHref("overview", url) };
  }

  const [baselineArtist] = matchingArtists;
  const artist = url.searchParams.get("artist");
  const release = url.searchParams.get("release");
  const platform = url.searchParams.get("platform");
  if ((!artist || artist === baselineArtist.id) && !release && (!platform || platform.split(",").includes("spotify"))) {
    return { status: "available" };
  }

  const supportedUrl = new URL(url);
  supportedUrl.searchParams.set("artist", baselineArtist.id);
  supportedUrl.searchParams.delete("release");
  supportedUrl.searchParams.set("platform", "spotify");
  return { status: "unsupported-scope", href: analyticsSectionHref("forecast", supportedUrl) };
}
