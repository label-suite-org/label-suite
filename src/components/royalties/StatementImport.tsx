"use client";

import { useState, type DragEvent } from "react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatMoney, REPORTING_ROW_CURRENCY } from "./money";
import { formatNumber } from "../../lib/numbers";

interface ParsedRow {
  record_name: string;
  statement_period: string | null;
  source: string | null;
  gross_revenue: number | null;
  costs: number | null;
  net_revenue: number | null;
  paid_out: string | null;
  payment_date: string | null;
  notes: string | null;
  revenue_type: string | null;
}

type SelectedStatement = { kind: "stem"; file: File } | { kind: "csv"; file: File; rows: ParsedRow[] };
type ImportStatus = "idle" | "importing" | "imported";
type ImportResult =
  | { duplicate: true }
  | { duplicate?: false; rows_parsed: number; rows_imported: number; isrcs_matched: number; isrcs_total: number; total_net: number };

export function StatementImport({ onImported }: { onImported: () => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ImportStatus>("idle");

  return (
    <Dialog open={open} onOpenChange={nextOpen => {
      if (status === "importing") return;
      setOpen(nextOpen);
      if (!nextOpen && status === "imported") {
        setStatus("idle");
        onImported();
      }
    }}>
      <DialogTrigger render={<Button variant="outline" className="max-md:min-h-11" />}>Import Statement</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" showCloseButton={status !== "importing"}>
        <DialogHeader className="pr-8">
          <DialogTitle>Import statement</DialogTitle>
          <DialogDescription>Choose a CSV or STEM export and review it before adding royalty records.</DialogDescription>
        </DialogHeader>
        <StatementImportForm status={status} setStatus={setStatus} />
      </DialogContent>
    </Dialog>
  );
}

function StatementImportForm({ status, setStatus }: { status: ImportStatus; setStatus: (status: ImportStatus) => void }) {
  const [dragOver, setDragOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [statement, setStatement] = useState<SelectedStatement | null>(null);
  const [error, setError] = useState("");
  const [stemResult, setStemResult] = useState<ImportResult | null>(null);
  const importing = status === "importing";

  async function selectFile(file: File) {
    if (reading) return;
    setError("");
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".csv") && !lowerName.endsWith(".tsv") && !lowerName.endsWith(".txt")) {
      setError("Choose a CSV or TSV export. Excel files need to be exported first.");
      return;
    }
    if (lowerName.endsWith(".tsv") || lowerName.includes("stem")) {
      setStatement({ kind: "stem", file });
      return;
    }

    setReading(true);
    try {
      parseCSV(file, await file.text());
    } catch {
      setError("Could not read the file. Choose it again or export a new copy.");
    } finally {
      setReading(false);
    }
  }

  function parseNumber(val: string): number | null {
    const cleaned = val.replace(/[$€£,\s]/g, "").trim();
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isNaN(n) ? null : n;
  }

  function parseCSV(file: File, text: string) {
    const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length < 2) {
      setError("CSV must have a header row and at least one data row.");
      return;
    }

    const delimiter = lines[0].includes("\t") ? "\t" : ",";
    const headers = lines[0].split(delimiter).map(header => header.trim().replace(/^["']|["']$/g, ""));
    let trackIdx = -1,
      isrcIdx = -1,
      streamsIdx = -1,
      revenueIdx = -1;

    for (let i = 0; i < headers.length; i++) {
      const header = headers[i];
      if (trackIdx === -1 && /track|song|title|record_name|record name/i.test(header)) trackIdx = i;
      if (isrcIdx === -1 && /(^isrc$|^isrc\b)/i.test(header)) isrcIdx = i;
      if (streamsIdx === -1 && /streams|plays|count|listens/i.test(header)) streamsIdx = i;
      if (revenueIdx === -1 && /revenue|income|earnings|amount|net|gross|royalty/i.test(header)) revenueIdx = i;
    }
    if (trackIdx === -1) {
      setError("Could not find a Track or Record Name column. Check your CSV headers.");
      return;
    }

    const rows: ParsedRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(delimiter).map(col => col.trim().replace(/^["']|["']$/g, ""));
      if (cols.length <= trackIdx) continue;

      const trackName = cols[trackIdx] || `Row ${i}`;
      const streams = streamsIdx >= 0 ? parseNumber(cols[streamsIdx]) : null;
      const revenue = revenueIdx >= 0 ? parseNumber(cols[revenueIdx]) : null;
      rows.push({
        record_name: trackName,
        statement_period: null,
        source: null,
        gross_revenue: revenue,
        costs: null,
        net_revenue: revenue,
        paid_out: "unpaid",
        payment_date: null,
        notes: isrcIdx >= 0 && cols[isrcIdx] ? `ISRC: ${cols[isrcIdx]}` + (streams === null ? "" : ` | Streams: ${streams}`) : streams === null ? null : `Streams: ${streams}`,
        revenue_type: "streaming",
      });
    }
    if (!rows.length) {
      setError("No rows could be parsed. Check your CSV format.");
      return;
    }
    setStatement({ kind: "csv", file, rows });
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files[0];
    if (file) void selectFile(file);
  }

  async function importStatement() {
    if (!statement || importing) return;
    setStatus("importing");
    setError("");
    try {
      let response: Response;
      if (statement.kind === "stem") {
        const body = new FormData();
        body.append("file", statement.file);
        response = await fetch("/api/royalties/import-stem", { method: "POST", body });
      } else {
        response = await fetch("/api/royalties/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: statement.rows }),
        });
      }
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "Import failed. Try again.");
      }
      if (statement.kind === "stem") setStemResult(await response.json());
      setStatus("imported");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed. Try again.");
      setStatus("idle");
    }
  }

  return (
    <div className="min-w-0 space-y-4" aria-busy={importing || reading}>
      {status === "imported" ? (
        <>
          <div className="space-y-1" role="status">
            <h3 tabIndex={-1} ref={focusElement} className="font-semibold">
              {stemResult?.duplicate ? "Statement already imported" : "Statement imported"}
            </h3>
            {stemResult ? (
              <p className="text-muted-foreground">{stemResult.duplicate
                ? "No new rows were added."
                : `${formatNumber(stemResult.rows_imported)} aggregated rows from ${formatNumber(stemResult.rows_parsed)} STEM rows. ${stemResult.isrcs_matched} of ${stemResult.isrcs_total} ISRCs matched to works. Net total: ${formatMoney(stemResult.total_net, "USD")}.`}</p>
            ) : statement?.kind === "csv" && (
              <p className="text-muted-foreground">Royalty rows imported: {formatNumber(statement.rows.length)}</p>
            )}
          </div>
          <DialogFooter><DialogClose render={<Button />}>Done</DialogClose></DialogFooter>
        </>
      ) : !statement ? (
        <>
          <div
            onDrop={onDrop}
            onDragOver={event => { event.preventDefault(); if (!reading) setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            className={`space-y-2 rounded-lg border border-dashed p-4 ${dragOver ? "border-primary bg-muted" : "border-border"}`}
          >
            <label htmlFor="royalty-statement-file" className="font-medium">Statement file</label>
            <Input
              ref={focusElement}
              id="royalty-statement-file"
              type="file"
              accept=".csv,.tsv,.txt"
              aria-describedby="royalty-statement-help"
              disabled={reading}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void selectFile(file);
              }}
            />
            <p id="royalty-statement-help" className="text-xs text-muted-foreground">
              You can also drop a file here. Reporting CSV: include Track or Record Name. STEM: use TSV or a CSV with “STEM” in its filename.
            </p>
          </div>
          {reading && <p role="status">Reading statement…</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </>
      ) : (
        <>
          <div className="min-w-0 space-y-1">
            <h3 tabIndex={-1} ref={focusElement} className="font-semibold">Review statement</h3>
            <p className="break-all">{statement.file.name}</p>
            <p className="text-muted-foreground">{statement.kind === "stem"
              ? "STEM export. Importing adds earnings to Royalties and matches them by ISRC where possible. It won’t issue any payouts."
              : `Reporting CSV · Rows to import: ${formatNumber(statement.rows.length)}`}</p>
          </div>
          {statement.kind === "csv" && (
            <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {statement.rows.slice(0, 50).map((row, i) => (
                <li key={i} className="flex justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 break-words">{row.record_name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {row.net_revenue == null ? "Not recorded" : formatMoney(row.net_revenue, REPORTING_ROW_CURRENCY)}
                  </span>
                </li>
              ))}
              {statement.rows.length > 50 && <li className="px-3 py-2 text-muted-foreground">… and {statement.rows.length - 50} more rows</li>}
            </ul>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={importing} onClick={() => { setStatement(null); setError(""); }}>Choose another file</Button>
            <Button disabled={importing} onClick={importStatement}>
              {importing ? "Importing…" : statement.kind === "stem" ? "Import STEM statement" : "Import reporting rows"}
            </Button>
          </DialogFooter>
        </>
      )}
    </div>
  );
}

function focusElement(element: HTMLElement | null) {
  element?.focus();
}
