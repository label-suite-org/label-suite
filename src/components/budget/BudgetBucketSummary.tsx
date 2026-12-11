"use client";

import { useMemo } from "react";
import { formatNumber } from "../../lib/numbers";
import { Badge } from "../ui/badge";

export interface BudgetItemWithCategory {
  id: string;
  name: string;
  amount: number;
  status: string | null;
  category_name: string | null;
  category_type: string | null;
}

interface Props {
  items: BudgetItemWithCategory[];
}

const STATUS_VARIANTS: Record<string, "warning" | "secondary" | "success"> = {
  pending: "warning",
  approved: "secondary",
  paid: "success",
};

export function BudgetBucketSummary({ items }: Props) {
  const { buckets, grandTotal } = useMemo(() => {
    const map = new Map<string, { label: string; items: BudgetItemWithCategory[]; total: number }>();

    for (const item of items) {
      const key = item.category_type || "uncategorized";
      if (!map.has(key)) {
        map.set(key, {
          label: item.category_name || key,
          items: [],
          total: 0,
        });
      }
      const bucket = map.get(key)!;
      bucket.items.push(item);
      bucket.total += item.amount ?? 0;
    }

    const buckets = Array.from(map.entries())
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) => b.total - a.total);

    const grandTotal = buckets.reduce((s, b) => s + b.total, 0);

    return { buckets, grandTotal };
  }, [items]);

  if (items.length === 0) {
    return <p className="border-y border-border py-8 text-sm text-muted-foreground">No budget items yet.</p>;
  }

  return (
    <div className="space-y-6">
      {buckets.map((bucket) => {
        const pct = grandTotal > 0 ? ((bucket.total / grandTotal) * 100).toFixed(1) : "0.0";
        return (
          <section key={bucket.key} className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold">
                {bucket.label} <span className="font-normal text-muted-foreground">{bucket.items.length} item{bucket.items.length === 1 ? "" : "s"}</span>
              </h3>
              <p className="text-sm">
                <span className="font-medium tabular-nums">{formatNumber(Number(bucket.total))} DKK</span>
                <span className="ml-2 text-xs text-muted-foreground">{pct}% of total</span>
              </p>
            </div>
            <ul className="divide-y divide-border border-y border-border">
              {bucket.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-2 py-2 text-sm">
                  <span className="min-w-0 break-words text-muted-foreground">{item.name}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-medium tabular-nums">{formatNumber(Number(item.amount))} DKK</span>
                    <Badge variant={STATUS_VARIANTS[item.status ?? "pending"] ?? "outline"}>{item.status ?? "pending"}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
        <span className="text-sm font-semibold">Total budget</span>
        <span className="text-lg font-semibold tabular-nums">{formatNumber(Number(grandTotal))} DKK</span>
      </div>
    </div>
  );
}
