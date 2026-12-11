"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { getNativeRoyaltyStatement } from "../../server/native-royalties";
import type { PreparedRoyaltyStatements } from "../../server/royalty-statements";
import { countLabel, formatExactMoney, formatMoney } from "./money";
import { formatUtcDate } from "../../lib/utc-format";

import type { getPayoutBatch } from "../../server/royalty-payout-recording";

type Statement = { id: string; contact_name: string | null; period_start: string; period_end: string; currency: string; closing_balance: string; posted_balance: string; status: string; updated_at: string | null };
type Detail = Omit<Awaited<ReturnType<typeof getNativeRoyaltyStatement>>, "statement"> & { statement: Statement };
type Page = { rows: Statement[]; next_offset: number | null };
type CalculationRange = { period_start: string; period_end: string; currency: string };
type SourceCount = { rowCount: number; workMatchedCount: number };
const BLOCKER_PREVIEW_LIMIT = 50;

async function request<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? undefined : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed. Refresh and try again.");
  return result;
}

/**
 * Distinct source rows behind the calculation blockers. An earning already stated to several payees
 * yields one blocker per payee, so rows are counted once, and already-stated rows apart from rows
 * that could not be allocated at all.
 */
export function summarizeBlockers(blockers: PreparedRoyaltyStatements["blockers"]) {
  const attention = new Set<string>();
  const alreadyStated = new Set<string>();
  for (const blocker of blockers) (blocker.reason === "already_stated" ? alreadyStated : attention).add(blocker.earningId);
  return {
    attentionRows: attention.size,
    alreadyStatedRows: alreadyStated.size,
    unmatchedRecordings: blockers.some(blocker => blocker.reason === "missing_work"),
  };
}

/** Why Calculate is unavailable, or null when the range can be calculated. */
export function calculationBlocker(range: CalculationRange): string | null {
  if (!range.period_start || !range.period_end) return "Choose From and Through dates to calculate statements.";
  if (range.period_start > range.period_end) return "Through must be on or after From.";
  if (!/^[A-Za-z]{3}$/.test(range.currency.trim())) return "Enter a three-letter currency code, such as USD.";
  return null;
}

function reportMonth(date: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date.slice(0, 7)}-01T00:00:00Z`));
}

export function StatementReview({ canMutate, onChanged, currencies = [] }: { canMutate: boolean; onChanged?: () => Promise<void>; currencies?: string[] }) {
  const [page, setPage] = useState<Page>({ rows: [], next_offset: null });
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<Record<string, { statement: Statement; amount: string }>>({});
  const [batch, setBatch] = useState<Awaited<ReturnType<typeof getPayoutBatch>> | null>(null);
  const payoutAttempt = useRef<{payload: string; key: string} | null>(null);
  const [offset, setOffset] = useState(0);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [lineOffset, setLineOffset] = useState(0);
  const [prepared, setPrepared] = useState<PreparedRoyaltyStatements | null>(null);
  const [range, setRange] = useState<CalculationRange>({ period_start: "", period_end: "", currency: currencies.length === 1 ? currencies[0]! : "" });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sourceCount, setSourceCount] = useState<SourceCount | null>(null);
  const [countError, setCountError] = useState("");
  const countRequest = useRef(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const reasonId = useId();
  const blocker = calculationBlocker(range);
  const calculation = { ...range, currency: range.currency.trim().toUpperCase() };
  useEffect(() => {
    let active = true;
    request<Page>("/api/royalties/statements").then(result => { if (active) setPage(result); })
      .catch(error => { if (active) setError(error.message); }).finally(() => { if (active) { setBusy(false); setLoaded(true); } });
    return () => { active = false; };
  }, []);
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (error) { setError(error instanceof Error ? error.message : "Request failed"); }
    finally { setBusy(false); }
  }
  async function loadPage(next: number) {
    setPage(await request<Page>(`/api/royalties/statements?offset=${next}`)); setOffset(next);
  }
  async function open(id: string, next = 0) {
    setDetail(await request<Detail>(`/api/royalties/statements/${encodeURIComponent(id)}?offset=${next}`)); setLineOffset(next);
  }
  async function transition(action: "review" | "issue", evidence?: string) {
    if (!detail) return;
    const id = detail.statement.id;
    await request(`/api/royalties/statements/${encodeURIComponent(id)}/${action}`, {
      expected_updated_at: detail.statement.updated_at, ...(action === "issue" ? { evidence_reference: evidence } : {}),
    });
    setMessage(action === "issue" ? "Statement issued and allocation recorded. No payment sent." : "Statement reviewed.");
    await open(id); await loadPage(offset); await onChanged?.();
  }
  function openConfirmation(next: boolean) {
    if (busy) return;
    setConfirmOpen(next);
    if (!next) return;
    const requestId = ++countRequest.current;
    setSourceCount(null); setCountError("");
    request<SourceCount>(`/api/royalties/statements/prepare?${new URLSearchParams(calculation)}`)
      .then(result => { if (countRequest.current === requestId) setSourceCount(result); })
      .catch(error => { if (countRequest.current === requestId) setCountError(error instanceof Error ? error.message : "Could not count earning rows."); });
  }
  async function calculate() {
    await perform(async () => {
      const result = await request<PreparedRoyaltyStatements>("/api/royalties/statements/prepare", calculation);
      setPrepared(result); setDetail(null); setSelected({}); await loadPage(0); await onChanged?.();
    });
    setConfirmOpen(false);
  }
  const calculatedCount = prepared?.plans.filter(plan => plan.status === "calculated").length ?? 0;
  const blockerSummary = prepared ? summarizeBlockers(prepared.blockers) : null;
  const months = blocker ? "" : [...new Set([reportMonth(range.period_start), reportMonth(range.period_end)])].join(" – ");
  return <section className="space-y-4" aria-label="Payee statements" aria-busy={busy}>
    <div><h2 className="text-lg font-semibold">Payee statements</h2><p className="text-sm text-muted-foreground">Calculated from the earnings ledger. Calculate a period, inspect source lines, then review and issue each statement.</p></div>
    {canMutate && <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1.5 text-sm">From<Input name="period_start" type="date" value={range.period_start} onChange={event => setRange(current => ({ ...current, period_start: event.target.value }))} disabled={busy} /></label>
        <label className="grid gap-1.5 text-sm">Through<Input name="period_end" type="date" value={range.period_end} min={range.period_start || undefined} onChange={event => setRange(current => ({ ...current, period_end: event.target.value }))} disabled={busy} /></label>
        <label className="grid gap-1.5 text-sm">Currency<Input name="currency" value={range.currency} placeholder="USD" maxLength={3} autoCapitalize="characters" onChange={event => setRange(current => ({ ...current, currency: event.target.value }))} disabled={busy} className="w-24" /></label>
        <AlertDialog open={confirmOpen} onOpenChange={openConfirmation}>
          <AlertDialogTrigger render={<Button type="button" className="max-md:min-h-11" disabled={busy || blocker !== null} aria-describedby={blocker ? reasonId : undefined} />}>Calculate statements</AlertDialogTrigger>
          <AlertDialogContent className="sm:max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle>Calculate {calculation.currency} statements for {range.period_start} – {range.period_end}?</AlertDialogTitle>
              <AlertDialogDescription render={<div className="space-y-2 text-left" />}>
                {countError ? <p role="alert" className="text-destructive">{countError}</p>
                  : !sourceCount ? <p role="status">Counting earning rows…</p>
                  : sourceCount.rowCount === 0 ? <p>No {calculation.currency} earning rows were reported in {months}. Nothing would be calculated.</p>
                  : <>
                    <p>{countLabel(sourceCount.rowCount, "earning row")} in {calculation.currency} were reported in {months}; {sourceCount.workMatchedCount.toLocaleString("en-US")} of them are matched to works.</p>
                    <p>This creates a calculated statement for each payee with Master splits on those works. Rows that cannot be allocated (no work match, missing or unbalanced Master splits, a split with no payee contact, or mechanical income) are listed as needing attention. Statements already calculated, reviewed or issued for the same payee and dates are kept unchanged.</p>
                    <p>Nothing is posted to payee balances and nothing is sent to payees. You review and issue each statement afterwards.</p>
                  </>}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
              <AlertDialogAction disabled={busy || !sourceCount || sourceCount.rowCount === 0} onClick={() => void calculate()}>{busy ? "Calculating…" : "Calculate statements"}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {blocker && <p id={reasonId} className="text-sm text-muted-foreground">{blocker}</p>}
    </div>}
    {prepared && blockerSummary && <div role="status" className="text-sm space-y-1">
      <p>{countLabel(calculatedCount, "statement")} calculated · {countLabel(prepared.protectedStatements.length, "existing statement")} kept unchanged · Source rows needing attention: {blockerSummary.attentionRows.toLocaleString("en-US")}. Nothing was sent to payees.</p>
      {blockerSummary.alreadyStatedRows > 0 && <p>Source rows already stated to a payee in an issued or closed statement: {blockerSummary.alreadyStatedRows.toLocaleString("en-US")}. Those payees' shares are left out of these totals.</p>}
      {prepared.blockers.length > 0 && <ul>{prepared.blockers.slice(0, BLOCKER_PREVIEW_LIMIT).map((item,index) => <li key={`${item.earningId}-${index}`}>{item.detail} ({item.earningId})</li>)}</ul>}
      {(prepared.blockers.length > BLOCKER_PREVIEW_LIMIT || blockerSummary.unmatchedRecordings) && <p className="text-muted-foreground">
        {prepared.blockers.length > BLOCKER_PREVIEW_LIMIT && `Showing the first ${BLOCKER_PREVIEW_LIMIT} of ${prepared.blockers.length.toLocaleString("en-US")}. `}
        {blockerSummary.unmatchedRecordings && "Data Quality lists the unmatched recordings."}
      </p>}
    </div>}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {message && <p role="status">{message}</p>}
    <Button variant="outline" disabled={busy} onClick={() => void perform(async () => { setSelected({}); await loadPage(offset); await onChanged?.(); if (detail) await open(detail.statement.id,lineOffset); })}>Refresh</Button>
    {!loaded && <p className="text-sm text-muted-foreground">Loading statements…</p>}
    {loaded && !error && page.rows.length === 0 && <p className="text-sm text-muted-foreground">No payee statements yet.{canMutate ? " Choose a period and calculate to create them." : ""}</p>}
    <ul className="divide-y divide-border">
      {page.rows.map(statement => <li key={statement.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
        <div><strong>{statement.contact_name || "Unnamed payee"}</strong><p className="text-sm">{statement.period_start} – {statement.period_end} · <span className="tabular-nums">{formatMoney(statement.closing_balance, statement.currency)}</span> · {statement.status}</p></div>
        <div className="flex flex-wrap items-center gap-3">
          {canMutate && ["issued","closed"].includes(statement.status) && <label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={!!selected[statement.id]} onChange={event => {
            const checked=event.target.checked;
            setSelected(current => { const next={...current}; if (checked) next[statement.id]={statement,amount:""}; else delete next[statement.id]; return next; });
          }} />Include in payout batch</label>}
          <Button variant="ghost" disabled={busy} onClick={() => void perform(() => open(statement.id))}>Inspect statement</Button>
        </div>
      </li>)}
    </ul>
    {(offset > 0 || page.next_offset !== null) && <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || offset === 0} onClick={() => void perform(() => loadPage(Math.max(0,offset-50)))}>Previous statements</Button><Button variant="outline" disabled={busy || page.next_offset === null} onClick={() => void perform(() => loadPage(page.next_offset!))}>Next statements</Button></div>}
    {canMutate && Object.keys(selected).length > 0 && <form className="min-w-0 break-words border border-border rounded-lg p-4 space-y-3" onSubmit={event => {
      event.preventDefault(); const data=new FormData(event.currentTarget);
      const payload={reference:String(data.get("reference")),effective_date:String(data.get("effective_date")),lines:Object.values(selected).map(item=>({statement_id:item.statement.id,amount:item.amount}))};
      const signature=JSON.stringify(payload);
      if (payoutAttempt.current?.payload!==signature) payoutAttempt.current={payload:signature,key:crypto.randomUUID()};
      const key=payoutAttempt.current.key;
      void perform(async()=>{
        const result=await request<{batch_id:string}>("/api/royalties/payouts",{...payload,idempotency_key:key});
        setSelected({}); payoutAttempt.current=null; setMessage("Payout batch recorded. No money was sent.");
        setBatch(await request(`/api/royalties/payouts/${encodeURIComponent(result.batch_id)}`));
        await loadPage(offset); if (detail) await open(detail.statement.id); await onChanged?.();
      });
    }}>
      <h3 className="font-semibold">Record completed payments</h3>
      <p className="text-sm">Enter payments already made outside Label Suite. This updates the ledger and does not transfer money.</p>
      {Object.values(selected).map(({statement,amount})=>{
        // The server compares payouts with the exact eight-decimal posted balance.
        const fullBalance=statement.posted_balance.replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
        const fieldId=`payout-amount-${statement.id}`;
        return <div key={statement.id} className="space-y-1.5">
          <label htmlFor={fieldId} className="block">{statement.contact_name || "Unnamed payee"} · Posted balance <span className="tabular-nums">{formatExactMoney(statement.posted_balance, statement.currency)}</span></label>
          <div className="flex flex-wrap gap-2">
            <Input id={fieldId} className="max-w-56" aria-label={`Payment amount in ${statement.currency} for ${statement.contact_name || statement.id}`} inputMode="decimal" pattern="(0|[1-9][0-9]{0,11})([.][0-9]{1,8})?" required disabled={busy} value={amount} onChange={event=>setSelected(current=>({...current,[statement.id]:{statement,amount:event.target.value}}))} />
            {Number(fullBalance) > 0 && <Button type="button" variant="outline" disabled={busy} onClick={()=>setSelected(current=>({...current,[statement.id]:{statement,amount:fullBalance}}))}>Use full balance</Button>}
          </div>
        </div>;
      })}
      <label className="block">Payment reference<Input name="reference" required maxLength={500} disabled={busy} /></label>
      <label className="block">Payment date<Input name="effective_date" type="date" required disabled={busy} /></label>
      <label className="flex gap-2"><input type="checkbox" required disabled={busy} />These payments have already been made.</label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" disabled={busy}>Record payout batch</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={()=>setSelected({})}>Clear selection</Button>
      </div>
    </form>}
    {canMutate && batch && <div className="min-w-0 break-words border border-border rounded-lg p-4 space-y-3">
      <h3 className="font-semibold">Recorded batch · {batch.batch.status}</h3>
      <p>{batch.batch.reference} · {formatUtcDate(batch.batch.effective_date) ?? batch.batch.effective_date}</p>
      <ul>{batch.lines.map(line=><li key={line.id}>{line.contact_name || "Unnamed payee"} · <span className="tabular-nums">{formatExactMoney(line.amount, line.currency)}</span> · Statement {line.statement_id}</li>)}</ul>
      {batch.batch.status==="posted" && <form className="space-y-3" onSubmit={event=>{
        event.preventDefault(); const data=new FormData(event.currentTarget); const id=batch.batch.id;
        void perform(async()=>{
          await request(`/api/royalties/payouts/${encodeURIComponent(id)}/reverse`,Object.fromEntries(data));
          setSelected({}); setMessage("Batch recording reversed. No money was moved.");
          setBatch(await request(`/api/royalties/payouts/${encodeURIComponent(id)}`));
          await loadPage(offset); if (detail) await open(detail.statement.id); await onChanged?.();
        });
      }}>
        <p className="text-sm">Reversal restores the balances for every payment listed above. Original entries remain in the audit history.</p>
        <label className="block">Reversal reason or reference<Input name="reference" required maxLength={500} disabled={busy} /></label>
        <label className="block">Reversal date<Input name="effective_date" type="date" min={batch.batch.effective_date} required disabled={busy} /></label>
        <label className="flex gap-2"><input type="checkbox" required disabled={busy} />Reverse the entire batch shown above.</label>
        <Button type="submit" variant="destructive" disabled={busy}>Reverse batch recording</Button>
      </form>}
    </div>}
    {detail && <div className="min-w-0 break-words border border-border rounded-lg p-4 space-y-3" key={detail.statement.id + detail.statement.updated_at}>
      <h3 className="font-semibold">{detail.statement.contact_name || "Unnamed payee"} · {detail.statement.status}</h3>
      <p className="text-sm">{detail.statement.period_start} – {detail.statement.period_end} · <span className="tabular-nums">{formatMoney(detail.statement.closing_balance, detail.statement.currency)}</span></p>
      <p>Posted balance: <span className="tabular-nums">{formatExactMoney(detail.statement.posted_balance, detail.statement.currency)}</span></p>
      {detail.payouts?.length > 0 && <ul>{detail.payouts.map(payout=><li key={payout.id} className="flex flex-wrap items-center gap-2">
        <span><span className="tabular-nums">{formatExactMoney(payout.amount, payout.currency)}</span> · {payout.status}</span>
        {canMutate && payout.recording_batch_id && <Button variant="ghost" disabled={busy} onClick={()=>void perform(async()=>setBatch(await request(`/api/royalties/payouts/${encodeURIComponent(payout.recording_batch_id!)}`)))}>Inspect payout batch</Button>}
      </li>)}</ul>}
      {detail.payouts_truncated && <p>Showing the latest 50 payouts for this statement.</p>}
      <p className="text-sm">Source reconciliation: {detail.reconciliation.earnings_match && detail.reconciliation.balance_match ? "Totals match" : "Needs attention"}. {detail.reconciliation.missing_sources} missing sources · {detail.reconciliation.changed_sources} changed sources · {detail.reconciliation.unresolved_payees} unresolved payees.</p>
      <ul className="divide-y divide-border">{detail.lines.map(line => <li key={line.id} className="py-2 text-sm break-words">
        <p>{line.description || line.track_title || "Earning"} · <span className="tabular-nums">{formatMoney(line.amount, detail.statement.currency)}</span> · {line.share_percent}%</p>
        <p className="text-muted-foreground">{line.source} · {line.report_period} · Source row {line.source_row_id || "missing"}{line.source_changed ? " · Changed since calculation" : ""}</p>
      </li>)}</ul>
      {(lineOffset > 0 || detail.next_offset !== null) && <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || lineOffset === 0} onClick={() => void perform(() => open(detail.statement.id, Math.max(0,lineOffset-50)))}>Previous lines</Button><Button variant="outline" disabled={busy || detail.next_offset === null} onClick={() => void perform(() => open(detail.statement.id,detail.next_offset!))}>Next lines</Button></div>}
      {canMutate && detail.statement.status === "calculated" && <Button variant="secondary" disabled={busy} onClick={() => void perform(() => transition("review"))}>Mark reviewed</Button>}
      {canMutate && detail.statement.status === "reviewed" && <form className="space-y-3" onSubmit={event => {
        event.preventDefault(); const data = new FormData(event.currentTarget);
        void perform(() => transition("issue",String(data.get("evidence_reference"))));
      }}>
        <label className="block">Review reference<Input name="evidence_reference" required maxLength={500} disabled={busy} /></label>
        <label className="flex items-start gap-2"><input type="checkbox" required disabled={busy} />I have checked the sources and payee shares. Issuing records the allocation in the ledger.</label>
        <Button type="submit" variant="secondary" disabled={busy}>Issue statement</Button>
      </form>}
    </div>}
  </section>;
}
