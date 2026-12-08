"use client";

import type { RoyaltiesDashboard } from "../../server/royalties-dashboard-core";
import { formatMoney, REPORTING_ROW_CURRENCY } from "./money";

const money = (value: number) => formatMoney(value, REPORTING_ROW_CURRENCY);

function statusTone(status: RoyaltiesDashboard["statementRuns"][number]["status"]): string {
  switch (status) {
    case "paid":
      return "text-emerald-700 dark:text-emerald-400";
    case "ready":
      return "text-emerald-700 dark:text-emerald-400";
    case "blocked":
    default:
      return "text-red-600";
  }
}

function statusLabel(status: RoyaltiesDashboard["statementRuns"][number]["status"]): string {
  switch (status) {
    case "paid":
      return "Paid";
    case "ready":
      return "Ready";
    case "blocked":
    default:
      return "Blocked";
  }
}

export function StatementRunsView({ dashboard }: { dashboard: RoyaltiesDashboard }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Imported statement groups</h2>
        <p className="text-sm text-muted-foreground">
          Statement reporting rows grouped by statement, source, and period, shown in {REPORTING_ROW_CURRENCY}. These are separate from the earnings ledger that payee statements are calculated from.
        </p>
      </div>

      {dashboard.statementRuns.length === 0 ? (
        <p className="text-sm text-muted-foreground">No statement reporting rows have been imported, so there are no groups to show.</p>
      ) : (
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-xs text-[var(--muted-foreground)] font-normal">
              <th className="text-left px-4 py-2.5">Statement</th>
              <th className="text-left px-4 py-2.5">Period range</th>
              <th className="text-right px-4 py-2.5">Rows</th>
              <th className="text-right px-4 py-2.5">Imported</th>
              <th className="text-right px-4 py-2.5">Payable preview</th>
              <th className="text-right px-4 py-2.5">Blocked</th>
              <th className="text-left px-4 py-2.5">Quality</th>
              <th className="text-left px-4 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] [&_tr:nth-child(even)]:bg-[var(--muted)]/20">
            {dashboard.statementRuns.map((run) => (
              <tr key={run.statementId}>
                <td className="px-4 py-3">
                  <div className="font-medium">{run.statementId}</div>
                  <div className="text-xs text-[var(--muted-foreground)]">{run.source}</div>
                </td>
                <td className="px-4 py-3 text-[var(--muted-foreground)]">
                  {run.firstPeriod && run.lastPeriod ? `${run.firstPeriod} → ${run.lastPeriod}` : "—"}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{run.rows}</td>
                <td className="px-4 py-3 text-right tabular-nums">{money(run.net)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{money(run.payablePreviewNet)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{money(run.blockedNet)}</td>
                <td className="px-4 py-3 text-xs text-[var(--muted-foreground)]">
                  <div>Works {run.workMatchedRows}/{run.rows}</div>
                  <div>Tracks {run.trackMatchedRows}/{run.rows}</div>
                  <div>Mechanical {run.mechanicalRows} / {money(run.mechanicalNet)}</div>
                </td>
                <td className={`px-4 py-3 text-sm font-medium ${statusTone(run.status)}`}>
                  {statusLabel(run.status)}
                  {run.splitIssueCount > 0 && (
                    <div className="text-xs text-[var(--muted-foreground)] mt-1">{run.splitIssueCount} split issue{run.splitIssueCount === 1 ? "" : "s"}</div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
