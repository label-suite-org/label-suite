"use client";

import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { useWorkspaceTab } from "../../hooks/use-workspace-tab";
import { RoyaltyForm, type RoyaltyRecord } from "./RoyaltyForm";
import { StatementImport } from "./StatementImport";
import { PayoutView } from "./PayoutView";
import { StatementGroupedView } from "./StatementGroupedView";
import { RoyaltiesOverview } from "./RoyaltiesOverview";
import { RoyaltyDataQualityPanel } from "./RoyaltyDataQualityPanel";
import { StatementReview } from "./StatementReview";
import { StatementRunsView } from "./StatementRunsView";
import { countLabel, formatMoney, REPORTING_ROW_CURRENCY } from "./money";
import type { MasterPayoutPreview, RoyaltiesDashboard } from "../../server/royalties-dashboard-core";
import type { getRoyaltyPipelineSummary } from "../../server/royalty-ledger";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useConfirm } from "@/components/ConfirmDialog";

const STATUS_STYLES: Record<string, string> = {
  paid: "text-emerald-700 dark:text-emerald-400",
  pending: "text-amber-700 dark:text-amber-400",
  unpaid: "text-red-600",
};

type ViewMode = "grouped" | "flat";
const tabs = [
  { id: "overview", label: "Overview" },
  { id: "statement-runs", label: "Statement Runs" },
  { id: "track-revenue", label: "Reporting rows" },
  { id: "payouts", label: "Payouts" },
  { id: "data-quality", label: "Data Quality" },
] as const;
type ActiveTab = typeof tabs[number]["id"];

function readRoyaltyTab(params: URLSearchParams): ActiveTab {
  const requested = params.get("tab");
  return tabs.find(tab => tab.id === requested)?.id ?? "overview";
}

export function RoyaltyManager({
  dashboard,
  pipeline: initialPipeline,
  initialRecords,
  payoutPreview,
  unmatchedEarnings = [],
  artists,
  releases,
  canMutate = true,
  initialSearch = "",
  workspaceCurrency,
}: {
  dashboard: RoyaltiesDashboard;
  pipeline: Awaited<ReturnType<typeof getRoyaltyPipelineSummary>>;
  initialRecords: Array<RoyaltyRecord & { artist_name?: string | null; release_title?: string | null; work_title?: string | null }>;
  payoutPreview: MasterPayoutPreview;
  unmatchedEarnings?: ComponentProps<typeof RoyaltyDataQualityPanel>["unmatchedEarnings"];
  artists: Array<{ id: string; name: string }>;
  releases: Array<{ id: string; title: string }>;
  canMutate?: boolean;
  initialSearch?: string;
  /** The workspace's own currency; royalty figures are never converted to it. */
  workspaceCurrency?: string;
}) {
  const [pipeline, setPipeline] = useState(initialPipeline);
  async function refreshPipeline() {
    const response = await fetch("/api/royalties/pipeline");
    if (!response.ok) throw new Error("The action succeeded, but summary refresh failed. Reload to see current balances.");
    setPipeline(await response.json());
  }
  const [records, setRecords] = useState(initialRecords);
  const [creating, setCreating] = useState(false);
  const [confirm, dialog] = useConfirm();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterSource, setFilterSource] = useState<string>("all");
  const [activeTab, setActiveTab] = useWorkspaceTab(() => readRoyaltyTab(new URLSearchParams(initialSearch)), readRoyaltyTab);
  const [viewMode, setViewMode] = useState<ViewMode>("grouped");

  const sources = useMemo(() => {
    const set = new Set<string>();
    for (const record of records) {
      if (record.source) set.add(record.source);
    }
    return ["all", ...Array.from(set).sort()];
  }, [records]);

  const filtersActive = search.trim() !== "" || filterStatus !== "all" || filterSource !== "all";
  const filtered = useMemo(() => {
    let result = records;
    if (search.trim()) {
      const query = search.toLowerCase();
      result = result.filter(
        (record) =>
          record.record_name.toLowerCase().includes(query) ||
          (record.artist_name || "").toLowerCase().includes(query) ||
          (record.release_title || "").toLowerCase().includes(query) ||
          (record.statement_period || "").toLowerCase().includes(query),
      );
    }
    if (filterStatus !== "all") {
      result = result.filter((record) => (record.paid_out || "unpaid") === filterStatus);
    }
    if (filterSource !== "all") {
      result = result.filter((record) => record.source === filterSource);
    }
    return result;
  }, [records, search, filterStatus, filterSource]);

  async function deleteRecord(id: string) {
    if (!(await confirm({ title: "Delete this royalty record?", confirmLabel: "Delete record", destructive: true }))) return;
    try {
      const res = await fetch("/api/royalties", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete");
      }
      setRecords((prev) => prev.filter((record) => record.id !== id));
    } catch (err: any) {
      alert(err.message);
    }
  }

  function clearFilters() {
    setSearch("");
    setFilterStatus("all");
    setFilterSource("all");
  }

  const editing = records.find((record) => record.id === editingId);
  const ledgerCurrencies = pipeline.earningTotals.map(total => total.currency);
  const unconverted = workspaceCurrency && ledgerCurrencies.some(currency => currency !== workspaceCurrency.toUpperCase())
    ? ` They are not converted to the workspace currency (${workspaceCurrency.toUpperCase()}).`
    : "";
  const reportingMoney = (value: number | null | undefined) => value == null
    ? <span className="text-muted-foreground">Not recorded</span>
    : formatMoney(value, REPORTING_ROW_CURRENCY);

  return (
    <div className="space-y-6">
      {dialog}
      {canMutate ? (
        <div className="flex flex-wrap gap-2">
          <StatementImport onImported={() => window.location.reload()} />
          <Button variant="outline" className="max-md:min-h-11" onClick={() => setCreating(true)}>Add record</Button>
        </div>
      ) : <p className="text-sm text-muted-foreground">Read-only for fundraiser</p>}

      <Tabs value={activeTab} onValueChange={value => setActiveTab(value as ActiveTab)} className="min-w-0 gap-6">
        <div className="overflow-x-auto">
          <TabsList variant="line" aria-label="Royalties sections" className="min-w-full justify-start border-b px-1 py-0 group-data-horizontal/tabs:h-11 md:group-data-horizontal/tabs:h-10">
            {tabs.map(tab => <TabsTrigger key={tab.id} value={tab.id} className="h-11 flex-none px-2.5 md:h-8">{tab.label}</TabsTrigger>)}
          </TabsList>
        </div>

        <TabsContent value="overview" className="space-y-6">
          <RoyaltiesOverview
            dashboard={dashboard}
            hasPayoutPreview={payoutPreview.contacts.length > 0}
            canImport={canMutate}
            ledgerRows={pipeline.earnings.rowCount}
            unmatchedRows={pipeline.earnings.unmatchedCount}
            statementCount={pipeline.statements.count}
            onOpenTab={setActiveTab}
          />
          <section aria-labelledby="royalty-ledger-summary" className="space-y-3">
            <div className="space-y-1">
              <h2 id="royalty-ledger-summary" className="text-lg font-semibold">Earnings ledger</h2>
              <p className="max-w-prose text-sm text-muted-foreground">
                Earning rows from royalty imports. Payee statements are calculated from these rows. Amounts are shown in each import’s currency.{unconverted}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <PipelineStat label="Raw earnings" value={pipeline.earnings.rowCount.toLocaleString("en-US")} detail={`${pipeline.earnings.matchedCount.toLocaleString("en-US")} matched`} />
              <PipelineStat label="Unmatched" value={pipeline.earnings.unmatchedCount.toLocaleString("en-US")} detail="Needs attribution" />
              <PipelineStat label="Imported net" value={pipeline.earningTotals.length ? pipeline.earningTotals.map(total => <span className="block break-all" key={total.currency}>{formatMoney(total.amount, total.currency)}</span>) : "No earnings yet"} detail={pipeline.imports.length ? countLabel(pipeline.imports.length, "recent import") : "Import a statement to add earnings"} />
              <PipelineStat
                label="Payee balances"
                value={pipeline.postedTotals.length ? pipeline.postedTotals.map(total => <span className="block break-all" key={total.currency}>{formatMoney(total.amount, total.currency)}</span>) : "None posted yet"}
                detail={pipeline.postedTotals.length ? "Issued allocations less recorded payouts" : "Balances appear once a payee statement is issued"}
              />
            </div>
          </section>
        </TabsContent>

        <TabsContent value="statement-runs" className="space-y-8">
          <StatementReview canMutate={canMutate} onChanged={refreshPipeline} currencies={ledgerCurrencies} />
          <StatementRunsView dashboard={dashboard} />
        </TabsContent>

        <TabsContent value="track-revenue" className="min-w-0 space-y-6">
          <p className="max-w-prose text-sm text-muted-foreground">
            Statement reporting rows: the per-record rows that STEM statement imports and records added here produce. They are separate from the earnings ledger on Overview. Amounts are shown in {REPORTING_ROW_CURRENCY}: reporting rows store no currency, and STEM imports record {REPORTING_ROW_CURRENCY}.
          </p>
          {records.length === 0 ? (
            <Empty className="border border-border">
              <EmptyHeader>
                <EmptyTitle className="text-base">No statement reporting rows</EmptyTitle>
                <EmptyDescription>
                  {pipeline.earnings.rowCount > 0
                    ? `Track revenue needs statement reporting rows. The earnings ledger holds ${countLabel(pipeline.earnings.rowCount, "row")}, and its totals are on Overview.`
                    : "Track revenue is not available because nothing has been imported yet."}
                  {canMutate ? " Reporting rows are added when you import a statement or add a record." : ""}
                </EmptyDescription>
              </EmptyHeader>
              {pipeline.earnings.rowCount > 0 && (
                <EmptyContent>
                  <Button variant="outline" className="max-md:min-h-11" onClick={() => setActiveTab("overview")}>View earnings ledger</Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-muted-foreground">{countLabel(records.length, "reporting row")}</p>
                <ToggleGroup aria-label="Track revenue view" variant="outline" value={[viewMode]} onValueChange={(values) => {
                  if (values[0]) setViewMode(values[0] as ViewMode);
                }}>
                  <ToggleGroupItem value="grouped" className="max-md:min-h-11">Grouped</ToggleGroupItem>
                  <ToggleGroupItem value="flat" className="max-md:min-h-11">Flat</ToggleGroupItem>
                </ToggleGroup>
              </div>

              {viewMode === "grouped" ? (
                <StatementGroupedView records={records as any} />
              ) : (
                <>
                  <div className="flex items-center gap-3 flex-wrap">
                    <Input
                      type="search"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      aria-label="Search reporting rows"
                      placeholder="Search records, artists, releases…"
                      className="min-w-[200px] flex-1"
                    />
                    <NativeSelect aria-label="Payment status" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
                      <option value="all">All statuses</option>
                      <option value="unpaid">Unpaid</option>
                      <option value="pending">Pending</option>
                      <option value="paid">Paid</option>
                    </NativeSelect>
                    <NativeSelect aria-label="Source" value={filterSource} onChange={(event) => setFilterSource(event.target.value)}>
                      {sources.map((source) => (
                        <option key={source} value={source}>
                          {source === "all" ? "All sources" : source}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>

                  <p className="text-sm text-muted-foreground">
                    {filtersActive ? `${filtered.length.toLocaleString("en-US")} of ${countLabel(records.length, "record")} match your filters` : countLabel(records.length, "record")}
                  </p>

                  {filtered.length ? (
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-sm">
                        <thead>
                          <tr className="text-xs text-muted-foreground font-normal">
                            <th className="text-left px-4 py-2.5">Record</th>
                            <th className="text-left px-4 py-2.5">Artist</th>
                            <th className="text-left px-4 py-2.5">Period</th>
                            <th className="text-left px-4 py-2.5">Source</th>
                            <th className="text-right px-4 py-2.5">Gross</th>
                            <th className="text-right px-4 py-2.5">Net</th>
                            <th className="text-left px-4 py-2.5">Status</th>
                            {canMutate && <th className="text-right px-4 py-2.5">Actions</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border [&_tr:nth-child(even)]:bg-muted/20">
                          {filtered.map((record) => (
                            <tr key={record.id}>
                              <td className="px-4 py-3">
                                <div className="font-medium">{record.record_name}</div>
                                {record.release_title && <div className="text-xs text-muted-foreground">{record.release_title}</div>}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">{record.artist_name || "—"}</td>
                              <td className="px-4 py-3 text-muted-foreground">{record.statement_period || "—"}</td>
                              <td className="px-4 py-3 text-muted-foreground">{record.source || "—"}</td>
                              <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{reportingMoney(record.gross_revenue)}</td>
                              <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap font-medium">{reportingMoney(record.net_revenue)}</td>
                              <td className={`px-4 py-3 ${STATUS_STYLES[record.paid_out || "unpaid"]}`}>
                                {record.paid_out || "unpaid"}
                              </td>
                              {canMutate && (
                                <td className="px-4 py-3 text-right">
                                  <div className="flex gap-1 justify-end">
                                    <Button variant="ghost" size="sm" onClick={() => setEditingId(record.id!)}>Edit</Button>
                                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => deleteRecord(record.id!)}>Delete</Button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div role="status" className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-8 text-center text-sm">
                      <p className="text-muted-foreground">No records match your filters.</p>
                      <Button variant="outline" onClick={clearFilters}>Clear filters</Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </TabsContent>
        <TabsContent value="payouts"><PayoutView preview={payoutPreview} /></TabsContent>
        <TabsContent value="data-quality"><RoyaltyDataQualityPanel dashboard={dashboard} ledger={pipeline.earnings} unmatchedEarnings={unmatchedEarnings} /></TabsContent>
      </Tabs>

      {canMutate && creating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setCreating(false)}>
          <div className="bg-card rounded-2xl shadow-xl p-6 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto" onClick={(event) => event.stopPropagation()}>
            <h2 className="text-xl font-bold mb-4">Add Royalty Record</h2>
            <RoyaltyForm artists={artists} releases={releases} onClose={() => setCreating(false)} />
          </div>
        </div>
      )}

      {canMutate && editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setEditingId(null)}>
          <div className="bg-card rounded-2xl shadow-xl p-6 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto" onClick={(event) => event.stopPropagation()}>
            <h2 className="text-xl font-bold mb-4">Edit Royalty Record</h2>
            <RoyaltyForm initial={editing} artists={artists} releases={releases} onClose={() => setEditingId(null)} />
          </div>
        </div>
      )}

    </div>
  );
}

function PipelineStat({ label, value, detail }: { label: string; value: ReactNode; detail: string }) {
  return (
    <div className="bg-muted/20 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}
