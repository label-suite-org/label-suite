import { describe, expect, it } from "vitest";
import {
  ANALYTICS_SECTIONS,
  analyticsSectionHref,
  analyticsSyncRunsHref,
  parseAnalyticsSection,
  resolveAnalyticsForecastScope,
} from "./analytics-workspace";

describe("analytics workspace section contract", () => {
  it("keeps the six product sections in the approved order", () => {
    expect(ANALYTICS_SECTIONS.map(({ id, label }) => ({ id, label }))).toEqual([
      { id: "overview", label: "Overview" },
      { id: "trends", label: "Trends" },
      { id: "audience", label: "Audience" },
      { id: "discovery", label: "Discovery" },
      { id: "forecast", label: "Forecast" },
      { id: "data-health", label: "Data Health" },
    ]);
  });

  it("defaults unknown or missing values to overview", () => {
    expect(parseAnalyticsSection(null)).toBe("overview");
    expect(parseAnalyticsSection("not-a-section")).toBe("overview");
    expect(parseAnalyticsSection("forecast")).toBe("forecast");
  });

  it("preserves analytics scope while changing only section", () => {
    const current = new URL(
      "https://suite.test/analytics?artist=artist-a&release=release-a&platform=spotify&period=30d#old",
    );
    expect(analyticsSectionHref("audience", current)).toBe(
      "/analytics?artist=artist-a&release=release-a&platform=spotify&period=30d&section=audience",
    );
  });

  it("keeps explicit scope when redirecting the legacy forecast path", () => {
    const current = new URL("https://suite.test/forecast?artist=artist-a&release=release-a&platform=apple&period=30d");
    expect(analyticsSectionHref("forecast", current)).toBe(
      "/analytics?artist=artist-a&release=release-a&platform=apple&period=30d&section=forecast",
    );
  });

  it("targets Data Health sync runs while preserving every analytics filter", () => {
    const current = new URL("https://suite.test/analytics?artist=artist-a&release=release-a&platform=spotify&period=30d");
    expect(analyticsSyncRunsHref(current)).toBe(
      "/analytics?artist=artist-a&release=release-a&platform=spotify&period=30d&section=data-health#analytics-sync-runs",
    );
  });
});

describe("analytics forecast scope", () => {
  const artists = [
    { id: "baseline", name: " True BLUE " },
    { id: "other", name: "True Blue Ensemble" },
  ];
  const forecastUrl = (query = "") => new URL(`https://suite.test/analytics?section=forecast${query}`);

  it.each(["", "&artist=baseline", "&artist=baseline&platform=spotify", "&platform=apple,spotify"])(
    "allows only the artist-wide Spotify baseline (%s)",
    (query) => expect(resolveAnalyticsForecastScope(forecastUrl(query), artists)).toEqual({ status: "available" }),
  );

  it.each([
    "&artist=other",
    "&artist=unknown",
    "&release=fixture-release",
    "&artist=baseline&release=fixture-release",
    "&artist=baseline&platform=apple",
    "&platform=unknown",
  ])("offers an explicit supported scope instead of plotting the selected scope (%s)", (query) => {
    const url = forecastUrl(`${query}&period=30d`);
    const before = url.href;
    const result = resolveAnalyticsForecastScope(url, artists);
    expect(result.status).toBe("unsupported-scope");
    if (result.status !== "unsupported-scope") throw new Error("Expected a supported-scope link");
    const destination = new URL(result.href, url);
    expect(Object.fromEntries(destination.searchParams)).toEqual({
      section: "forecast", artist: "baseline", platform: "spotify", period: "30d",
    });
    expect(resolveAnalyticsForecastScope(destination, artists)).toEqual({ status: "available" });
    expect(url.href).toBe(before);
  });

  it.each([
    ["absent", [artists[1]]],
    ["ambiguous", [...artists, { id: "duplicate", name: "True Blue" }]],
  ] as const)("does not offer a baseline when its workspace artist is %s", (_label, roster) => {
    expect(resolveAnalyticsForecastScope(forecastUrl(), roster)).toEqual({
      status: "missing-baseline", href: "/analytics?section=overview",
    });
    expect(resolveAnalyticsForecastScope(forecastUrl("&artist=baseline&period=30d"), roster)).toEqual({
      status: "missing-baseline", href: "/analytics?section=overview&artist=baseline&period=30d",
    });
  });
});
