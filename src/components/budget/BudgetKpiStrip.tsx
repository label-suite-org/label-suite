"use client";
import { formatCoverageMoney } from "../funding/money";
import type { ProjectFundingCoverage } from "../../server/funding-coverage-core";

export interface BudgetIncomeSource {
  type: string; status: string; amount_planned: number | null; amount_confirmed: number | null;
}
export function expectedProjectIncome(sources: BudgetIncomeSource[]) {
  return sources.filter(source => source.type !== "grant" && !["rejected", "cancelled"].includes(source.status))
    .reduce((total, source) => total + (["confirmed", "granted"].includes(source.status) ? source.amount_confirmed ?? source.amount_planned ?? 0 : source.amount_planned ?? 0), 0);
}

export default function BudgetKpiStrip({ kpi, coverage, sources = [], currency = "DKK" }: {
  kpi: { total_planned: number; confirmed_funding: number; paid_total: number };
  coverage?: ProjectFundingCoverage | null;
  sources?: BudgetIncomeSource[];
  currency?: string;
}) {
  const money = (n: number) => formatCoverageMoney(n, currency);
  return <section aria-label="Project money overview" className="@container space-y-2">
    <dl className="divide-y divide-border @2xl:grid @2xl:grid-cols-3 @2xl:gap-6 @2xl:divide-y-0">
      {[
        { label: "Planned spending", value: money(coverage?.budgetTotal ?? kpi.total_planned), note: "Includes purchases; grant eligibility is separate" },
        { label: "Expected income", value: money(expectedProjectIncome(sources)), note: "Income forecast, excluding grants; receipt not verified" },
        { label: "Recorded payments", value: money(kpi.paid_total), note: kpi.paid_total === 0 ? "No payments linked here yet" : "Payments recorded against project expenses" },
      ].map(metric => <div key={metric.label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-baseline gap-x-3 py-2 @2xl:block">
        <dt className="text-sm text-muted-foreground">{metric.label}</dt>
        <dd className="wrap-anywhere text-right text-sm font-semibold tabular-nums @2xl:text-left @2xl:text-lg">{metric.value}</dd>
        <dd className="col-span-2 text-xs text-muted-foreground @2xl:mt-1">{metric.note}</dd>
      </div>)}
    </dl>
    <p className="text-sm text-muted-foreground"><strong>Cash received and available: not reconciled.</strong> This is a project plan, not your bank balance. Match bank receipts, payments and grant restrictions before using a cash balance.</p>
    {(coverage?.excludedCurrencyCount ?? 0) > 0 && <p className="text-xs text-muted-foreground">{coverage!.excludedCurrencyCount} grant amount(s) in another currency are kept separate; no conversion has been assumed.</p>}
  </section>;
}
