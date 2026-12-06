"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RoyaltiesDashboard } from "../../server/royalties-dashboard-core";

function formatMoney(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function matchLabel(matched: number, total: number): string {
  return `${matched}/${total}`;
}

export function RoyaltiesOverview({
  dashboard,
  hasPayoutPreview,
  canImport,
  ledgerRows = 0,
  unmatchedRows = 0,
  onOpenTab,
}: {
  dashboard: RoyaltiesDashboard;
  hasPayoutPreview: boolean;
  canImport: boolean;
  ledgerRows?: number;
  unmatchedRows?: number;
  onOpenTab?: (tab: "statement-runs" | "data-quality") => void;
}) {
  const { summary, topTracks } = dashboard;
  if (!summary.rowCount) {
    if (ledgerRows > 0) {
      return (
        <section aria-labelledby="royalty-payout-status" className="space-y-3">
          <div className="space-y-1">
            <h2 id="royalty-payout-status" className="text-lg font-semibold">Earnings imported · statements not calculated</h2>
            <p className="max-w-prose text-sm text-muted-foreground">
              {ledgerRows.toLocaleString()} ledger rows are ready to calculate into payee statements.
              {unmatchedRows > 0 && ` ${unmatchedRows.toLocaleString()} unmatched rows stay out of statements until attributed.`}
            </p>
          </div>
          {onOpenTab && (
            <div className="flex flex-wrap gap-2">
              {canImport && <Button className="max-md:min-h-11" onClick={() => onOpenTab("statement-runs")}>Calculate statements</Button>}
              {unmatchedRows > 0 && (
                <Button variant="outline" className="max-md:min-h-11" onClick={() => onOpenTab("data-quality")}>
                  Review {unmatchedRows.toLocaleString()} unmatched
                </Button>
              )}
            </div>
          )}
        </section>
      );
    }
    return (
      <section aria-labelledby="royalty-payout-status" className="space-y-1">
        <h2 id="royalty-payout-status" className="text-lg font-semibold">No statement reporting rows</h2>
        <p className="text-sm text-muted-foreground">
          Raw earnings in the ledger are separate from this payout preview.
          {canImport ? " Import a statement to start reporting." : " The preview needs statement reporting rows."}
        </p>
      </section>
    );
  }

  const blocked = summary.splitIssueCount > 0;
  const maxTrackNet = Math.max(...topTracks.map((track) => track.net), 0.01);

  return (
    <div className="space-y-8">
      <section aria-labelledby="royalty-payout-status" className="space-y-1">
        <h2 id="royalty-payout-status" className="flex items-center gap-2 text-lg font-semibold">
          {blocked && <CircleAlert className="size-4 text-destructive" aria-hidden="true" />}
          {blocked ? "Split issues block payout preparation" : hasPayoutPreview ? "Master payout preview available" : "No payable Master rows"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {blocked
            ? `Review ${summary.splitIssueCount} split ${summary.splitIssueCount === 1 ? "issue" : "issues"} in Data Quality. Blocked net: ${formatMoney(summary.blockedNet)}.`
            : hasPayoutPreview
              ? "Review the calculated amounts in Payouts. This preview does not issue or record payments."
              : "There are no unpaid, eligible Master amounts to preview. Review statement runs for the imported rows."}
        </p>
      </section>

      <div className="grid gap-6 md:grid-cols-5">
        <div>
          <div className="text-xs text-[var(--muted-foreground)]">Imported revenue</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{formatMoney(summary.totalNet)}</div>
        </div>
        <div>
          <div className="text-xs text-[var(--muted-foreground)]">Payable preview</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{formatMoney(summary.payablePreviewNet)}</div>
        </div>
        <div>
          <div className="text-xs text-[var(--muted-foreground)]">Blocked by split issues</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{formatMoney(summary.blockedNet)}</div>
        </div>
        <div>
          <div className="text-xs text-[var(--muted-foreground)]">Statement runs</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{summary.statementCount}</div>
        </div>
        <div>
          <div className="text-xs text-[var(--muted-foreground)]">Matched works</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{matchLabel(summary.workMatchedRows, summary.rowCount)}</div>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="text-lg font-semibold">Top Tracks</h3>
          <p className="text-sm text-[var(--muted-foreground)]">Which tracks drive the current statement mix.</p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-xs text-[var(--muted-foreground)] font-normal">
                <th className="text-left px-4 py-2.5">Track</th>
                <th className="text-right px-4 py-2.5">Rows</th>
                <th className="text-right px-4 py-2.5">Net</th>
                <th className="text-right px-4 py-2.5">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] [&_tr:nth-child(even)]:bg-[var(--muted)]/20">
              {topTracks.slice(0, 10).map((track) => (
                <tr key={`${track.workId ?? track.title}:${track.title}`}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{track.title}</div>
                    <div className="mt-1 h-1 bg-[var(--muted)] rounded-full overflow-hidden max-w-md">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${(track.net / maxTrackNet) * 100}%`, backgroundColor: "var(--chart-3)" }}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{track.rows}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatMoney(track.net)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{track.percentOfTotal.toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
