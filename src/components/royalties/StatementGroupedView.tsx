"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatMoney, REPORTING_ROW_CURRENCY } from "./money";

const money = (value: number) => formatMoney(value, REPORTING_ROW_CURRENCY);
const toggleItemClass = "max-md:min-h-11";

interface RecordRow {
  id: string;
  record_name: string;
  statement_period: string | null;
  source: string | null;
  gross_revenue: number | null;
  net_revenue: number | null;
  revenue_type: string | null;
  notes: string | null;
  work_title: string | null;
  artist_name: string | null;
  release_title: string | null;
}

type GroupBy = "track" | "period" | "platform";
type PeriodGranularity = "month" | "quarter" | "year";
type SortBy = "revenue" | "name";

interface GroupedRow {
  key: string;
  label: string;
  total: number;
  count: number;
  children: { period: string; total: number; label: string; pctOfMax: number }[];
}

function formatPeriod(period: string, granularity: PeriodGranularity): string {
  if (!period || period.length < 7) return period || "—";
  const [y, m] = period.split("-").map(Number);
  if (granularity === "year") return String(y);
  if (granularity === "quarter") return `${y}-Q${Math.ceil(m / 3)}`;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[m - 1]} ${y}`;
}

function extractPlatforms(notes: string | null): string[] {
  if (!notes) return [];
  const match = notes.match(/Platforms:\s*(.+?)(?:\s*\|.*)?$/);
  if (!match) return [];
  return match[1].split(",").map(s => s.trim()).filter(Boolean);
}

export function StatementGroupedView({ records }: { records: RecordRow[] }) {
  const [groupBy, setGroupBy] = useState<GroupBy>("track");
  const [granularity, setGranularity] = useState<PeriodGranularity>("month");
  const [sortBy, setSortBy] = useState<SortBy>("revenue");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  const totalNet = useMemo(() => records.reduce((s, r) => s + (r.net_revenue || 0), 0), [records]);

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; total: number; children: Map<string, number> }>();

    for (const r of records) {
      const period = formatPeriod(r.statement_period || "", granularity);

      let keys: string[];
      let labels: string[];

      if (groupBy === "track") {
        const name = r.work_title || r.record_name;
        keys = [name]; 
        labels = [name];
      } else if (groupBy === "period") {
        keys = [period];
        labels = [period];
      } else {
        // platform
        const platforms = extractPlatforms(r.notes);
        if (platforms.length) {
          keys = platforms;
          labels = platforms;
          // Split revenue equally across platforms
          const revenue = (r.net_revenue || 0) / platforms.length;
          for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (!map.has(k)) map.set(k, { label: labels[i], total: 0, children: new Map() });
            const g = map.get(k)!;
            g.total += revenue;
            const childPeriod = formatPeriod(r.statement_period || "", "month");
            g.children.set(childPeriod, (g.children.get(childPeriod) || 0) + revenue);
          }
          continue;
        } else {
          keys = ["Unknown"];
          labels = ["Unknown"];
        }
      }

      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (!map.has(k)) map.set(k, { label: labels[i], total: 0, children: new Map() });
        const g = map.get(k)!;
        const revenue = (r.net_revenue || 0) / keys.length;
        g.total += revenue;
        g.children.set(period, (g.children.get(period) || 0) + revenue);
      }
    }

    // Convert to sorted array
    const result: GroupedRow[] = [];
    for (const [key, g] of map) {
      const children = Array.from(g.children.entries())
        .map(([period, total]) => ({ period, total, label: period, pctOfMax: 0 }))
        .sort((a, b) => b.period.localeCompare(a.period));

      // Compute pctOfMax for bars
      const maxChild = Math.max(...children.map(c => c.total), 0.01);
      for (const c of children) c.pctOfMax = (c.total / maxChild) * 100;

      result.push({
        key: key + "",
        label: g.label,
        total: g.total,
        count: g.children.size,
        children,
      });
    }

    if (sortBy === "revenue") {
      result.sort((a, b) => b.total - a.total);
    } else {
      result.sort((a, b) => a.label.localeCompare(b.label));
    }
    return result;
  }, [records, groupBy, granularity, sortBy]);

  const filtered = useMemo(() => {
    if (!search.trim()) return grouped;
    const q = search.toLowerCase();
    return grouped.filter(g => g.label.toLowerCase().includes(q));
  }, [grouped, search]);

  const maxTotal = Math.max(...filtered.map(g => g.total), 0.01);
  const filteredTotal = filtered.reduce((sum, group) => sum + group.total, 0);
  const share = (value: number) => totalNet === 0 ? "—" : `${((value / totalNet) * 100).toFixed(1)}%`;
  const groupLabel = groupBy === "track" ? "Track" : groupBy === "period" ? "Period" : "Platform";
  const ids = useId();

  function toggle(key: string) {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key); else next.add(key);
    setExpanded(next);
  }

  return (
    <div>
      {/* Controls */}
      <div className="flex items-center gap-x-4 gap-y-3 mb-6 flex-wrap">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span id={`${ids}-group`}>Group by</span>
          <ToggleGroup aria-labelledby={`${ids}-group`} variant="outline" size="sm" value={[groupBy]} onValueChange={(values) => {
            if (!values[0]) return;
            setGroupBy(values[0] as GroupBy); setExpanded(new Set());
          }}>
            <ToggleGroupItem value="track" className={toggleItemClass}>Track</ToggleGroupItem>
            <ToggleGroupItem value="period" className={toggleItemClass}>Period</ToggleGroupItem>
            <ToggleGroupItem value="platform" className={toggleItemClass}>Platform</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span id={`${ids}-period`}>Period</span>
          <ToggleGroup aria-labelledby={`${ids}-period`} variant="outline" size="sm" value={[granularity]} onValueChange={(values) => {
            if (values[0]) setGranularity(values[0] as PeriodGranularity);
          }}>
            <ToggleGroupItem value="month" className={toggleItemClass}>Month</ToggleGroupItem>
            <ToggleGroupItem value="quarter" className={toggleItemClass}>Quarter</ToggleGroupItem>
            <ToggleGroupItem value="year" className={toggleItemClass}>Year</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span id={`${ids}-sort`}>Sort</span>
          <ToggleGroup aria-labelledby={`${ids}-sort`} variant="outline" size="sm" value={[sortBy]} onValueChange={(values) => {
            if (values[0]) setSortBy(values[0] as SortBy);
          }}>
            <ToggleGroupItem value="revenue" className={toggleItemClass}>Revenue</ToggleGroupItem>
            <ToggleGroupItem value="name" className={toggleItemClass}>{groupBy === "period" ? "Date" : "Name"}</ToggleGroupItem>
          </ToggleGroup>
        </div>

        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={`Filter ${groupLabel.toLowerCase()} groups`}
          placeholder={`Filter ${groupLabel.toLowerCase()}s…`}
          className="w-full sm:ml-auto sm:w-48"
        />
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-6 mb-6 sm:flex sm:gap-8">
        <div>
          <div className="text-xs text-muted-foreground">Total revenue</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{money(totalNet)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Groups</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{search.trim() ? `${filtered.length} of ${grouped.length}` : filtered.length}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Records</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{records.length.toLocaleString("en-US")}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Avg per group</div>
          <div className="text-2xl font-semibold tabular-nums mt-1">{filtered.length ? money(filteredTotal / filtered.length) : "No groups"}</div>
        </div>
      </div>

      {filtered.length ? (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground font-normal">
                <th className="text-left px-4 py-2.5">{groupLabel}</th>
                <th className="text-right px-4 py-2.5">Revenue</th>
                <th className="text-right px-4 py-2.5 w-16">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map(g => {
                const isOpen = expanded.has(g.key);
                const expandable = g.children.length > 1;
                const barPct = (g.total / maxTotal) * 100;
                return (
                  <Fragment key={g.key}>
                    <tr>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {expandable ? (
                            <Button variant="ghost" size="sm" className="-ml-2 h-auto min-h-7 max-w-full whitespace-normal text-left max-md:min-h-11" aria-expanded={isOpen} onClick={() => toggle(g.key)}>
                              <ChevronRight className={`transition-transform motion-reduce:transition-none ${isOpen ? "rotate-90" : ""}`} aria-hidden="true" />
                              <span className="font-medium">{g.label}</span>
                            </Button>
                          ) : <span className="font-medium">{g.label}</span>}
                          {g.count > 1 && (
                            <span className="text-xs text-muted-foreground">{g.count} periods</span>
                          )}
                        </div>
                        {/* Revenue bar */}
                        <div className="mt-1 h-1 bg-muted rounded-full overflow-hidden w-full max-w-md" aria-hidden="true">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${barPct}%`, backgroundColor: "var(--chart-3)" }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-medium whitespace-nowrap">{money(g.total)}</td>
                      <td className="px-4 py-2.5 text-right text-xs text-muted-foreground">{share(g.total)}</td>
                    </tr>
                    {/* Expanded children */}
                    {isOpen && g.children.map(child => (
                      <tr key={child.period} className="bg-muted/10">
                        <td className="px-4 py-1.5 pl-10">
                          <span className="text-xs text-muted-foreground">{child.label}</span>
                          <div className="mt-0.5 h-0.5 bg-muted rounded-full overflow-hidden w-full max-w-md" aria-hidden="true">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${child.pctOfMax}%`, backgroundColor: "var(--chart-4)" }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-1.5 text-right tabular-nums text-xs whitespace-nowrap">{money(child.total)}</td>
                        <td className="px-4 py-1.5 text-right text-xs text-muted-foreground">{share(child.total)}</td>
                      </tr>
                    ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div role="status" className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-8 text-center text-sm">
          <p className="text-muted-foreground">No {groupLabel.toLowerCase()} groups match “{search.trim()}”.</p>
          <Button variant="outline" onClick={() => setSearch("")}>Clear filter</Button>
        </div>
      )}
    </div>
  );
}
