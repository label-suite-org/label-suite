import { buttonVariants } from "@/components/ui/button";
import type { AnalyticsProviderIntegrity } from "../../server/analytics-data-quality";
import { formatNumber } from "../../lib/numbers";

export default function ProviderIntegrityNotice({
  integrity,
  dataHealthHref,
}: {
  integrity: AnalyticsProviderIntegrity;
  dataHealthHref?: string;
}) {
  return <aside className="min-w-0 rounded-lg border border-warning-foreground/20 bg-warning p-3 text-sm text-warning-foreground sm:p-4" aria-label="Provider scope and reconciliation">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="font-semibold">{integrity.status === "conflicting" ? "Provider totals conflict" : "Provider recording coverage is unverified"}</p>
        <p className="max-w-prose">Shared distributor exports may miss recordings or credits. Artist totals and recommendations are withheld until reconciled.</p>
      </div>
      {dataHealthHref && (
        <a href={dataHealthHref} className={buttonVariants({ variant: "outline", className: "text-foreground max-md:min-h-11" })}>
          Open Data Health
        </a>
      )}
    </div>
    <details className="sm:mt-2">
      <summary className="w-fit cursor-pointer rounded-md py-3 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:py-1">
        Source and reconciliation details
      </summary>
      <div className="mt-2 max-w-prose space-y-2 break-words">
        <p>These are shared distributor exports. Missing songs, versions and collaborator credits can make artist totals incomplete. Complete export acquisition does not verify complete artist coverage. Artist totals and recommendations are withheld until reconciled with the native providers.</p>
        <p>Catalogue rows: provider-selected reporting period {integrity.dateRange ?? "unknown"}, {integrity.aggregation ?? "unknown aggregation"}. These are not lifetime counts. The page’s trend buttons do not change this export window. Catalogue rows retain combined-platform counts when a platform is selected. Retained catalogue and audience rows may include earlier imports; relative range labels do not prove a common date window.</p>
        <p>Daily streams, playlists and Shazams: {integrity.track ?? "unknown recording"} · {integrity.artist ?? "unknown artist"}. Audience: provider-selected artist. City and playlist exports cover reported rows only; their sums are not worldwide totals. Source categories, playlist counts, audience ratios and genre benchmarks have not been independently reconciled. Listener counts are not stream counts. Import timestamps do not establish provider freshness; use the provider coverage dates below.</p>
        <p>{formatNumber(integrity.unmatchedCatalogueRows)} catalogue rows lack a local recording link. Display titles are not proof of recording identity.</p>
        {integrity.reporting.map(row => <p key={row.widgetKey}>{row.widgetKey.startsWith("apple") ? "Apple" : "Spotify"} daily coverage: {row.from ?? "unknown"} through {row.through ?? "unknown"}.</p>)}
        {integrity.conflicts.map(conflict => <p key={conflict.platform}>{conflict.platform === "apple" ? "Apple" : "Spotify"}: reported catalogue sum {formatNumber(conflict.reportedCatalogueSum)}, selected-track daily sum {formatNumber(conflict.dailyTrackSum)} (daily exceeds catalogue by {formatNumber(conflict.difference)}). The exports do not reconcile. Neither value has been substituted for the other.</p>)}
        <p>Shared dashboard access does not expose the query or recording IDs needed to repair upstream counts. Blank metrics remain unknown (—); provider-reported zeroes are not proof that a missing recording had no plays.</p>
      </div>
    </details>
  </aside>;
}
