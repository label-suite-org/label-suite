/* @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { StatementReview, summarizeBlockers } from "./StatementReview";

const statement = { id:"statement-a",contact_name:"Test payee",period_start:"2026-08-01",period_end:"2026-08-31",currency:"EUR",closing_balance:"1.00000000",status:"calculated",updated_at:"2026-09-28T00:00:00.000Z" };
const detail = { statement,lines:[],next_offset:null,reconciliation:{earnings_match:true,balance_match:true,missing_sources:0,changed_sources:0,unresolved_payees:0} };
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML=""; });
it("keeps a stale review visible, refreshes its version, and exposes no mutations to read-only users", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const fetch = vi.fn(async (_url: string, options?: RequestInit) => options?.method === "POST"
    ? new Response(JSON.stringify({error:"Statement changed. Refresh first."}),{status:409})
    : new Response(JSON.stringify(_url.includes("statement-a") ? detail : {rows:[statement],next_offset:null})));
  vi.stubGlobal("fetch",fetch);
  const element=document.createElement("div"); document.body.append(element); const root=createRoot(element);
  const button=(text:string) => [...element.querySelectorAll("button")].find(item=>item.textContent===text)!;
  try {
    await act(async()=>root.render(<StatementReview canMutate />));
    await act(async()=>button("Inspect statement").click());
    await act(async()=>button("Mark reviewed").click());
    expect(element.querySelector('[role="alert"]')?.textContent).toContain("Refresh first");
    const call=fetch.mock.calls.find(([,options])=>options?.method==="POST")!;
    expect(JSON.parse(String(call[1]?.body))).toEqual({expected_updated_at:statement.updated_at});
    expect(button("Mark reviewed")).toBeTruthy();
    await act(async()=>button("Refresh").click());
    expect(element.querySelector('[role="alert"]')).toBeNull();
    await act(async()=>root.render(<StatementReview canMutate={false} />));
    expect(button("Mark reviewed")).toBeUndefined();
    expect(button("Calculate statements")).toBeUndefined();
    expect(element.textContent).toContain("Test payee");
  } finally { await act(async()=>root.unmount()); }
});

it("records multiple selected statements with one stable key when a response is lost",async()=>{
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const rows=[{...statement,status:"issued",posted_balance:"1.00000000"},{...statement,id:"statement-b",contact_name:"Second payee",status:"issued",posted_balance:"1.00000000"}];
  let attempts=0;
  const changed=vi.fn().mockResolvedValue(undefined);
  const fetch=vi.fn(async(url:string,options?:RequestInit)=>{
    if(options?.method==="POST") {
      if(++attempts===1) throw new TypeError("Network response lost");
      return new Response(JSON.stringify({batch_id:"payout-batch:test"}));
    }
    return new Response(JSON.stringify(url.includes("/payouts/") ? {batch:{id:"payout-batch:test",status:"posted",reference:"Test receipt",effective_date:"2026-09-28"},lines:[]} : {rows,next_offset:null}));
  });
  vi.stubGlobal("fetch",fetch);
  const element=document.createElement("div");document.body.append(element);const root=createRoot(element);
  const input=(field:HTMLInputElement,value:string)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,value);field.dispatchEvent(new Event("input",{bubbles:true}));};
  try {
    await act(async()=>root.render(<StatementReview canMutate onChanged={changed} />));
    await act(async()=>{element.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(field=>field.click());});
    await act(async()=>[...element.querySelectorAll("button")].find(button=>button.textContent==="Refresh")!.click());
    expect(element.textContent).not.toContain("Record completed payments");
    await act(async()=>{element.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(field=>field.click());});
    const form=[...element.querySelectorAll("form")].find(item=>item.textContent?.includes("Record completed payments"))!;
    await act(async()=>{
      form.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]').forEach(field=>input(field,"0.25"));
      input(form.querySelector('[name="reference"]')!,"Test receipt");input(form.querySelector('[name="effective_date"]')!,"2026-09-28");
      form.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    });
    expect(form.checkValidity()).toBe(true);
    await act(async()=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
    expect(element.querySelector('[role="alert"]')?.textContent).toContain("Network response lost");
    await act(async()=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true})));
    const requests=fetch.mock.calls.filter(([,options])=>options?.method==="POST").map(([,options])=>JSON.parse(String(options?.body)));
    expect(changed).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(2);expect(requests[0]).toEqual(requests[1]);
    expect(requests[0].lines).toEqual([{statement_id:"statement-a",amount:"0.25"},{statement_id:"statement-b",amount:"0.25"}]);
    expect(element.textContent).toContain("Payout batch recorded. No money was sent.");
  } finally { await act(async()=>root.unmount()); }
});

it("keeps Calculate disabled until the period and currency are valid, then confirms the matched rows before preparing", async () => {
  // Break caught: Calculate ran immediately on click with an empty or
  // reversed period, creating statements without saying what it would do.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const fetch=vi.fn(async(url:string,_options?:RequestInit)=>new Response(JSON.stringify(
    url.startsWith("/api/royalties/statements/prepare?") ? {rowCount:12,workMatchedCount:10} : {rows:[],next_offset:null},
  )));
  vi.stubGlobal("fetch",fetch);
  const element=document.createElement("div");document.body.append(element);const root=createRoot(element);
  const input=(name:string,value:string)=>{const field=element.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,value);field.dispatchEvent(new Event("input",{bubbles:true}));};
  const calculate=()=>[...element.querySelectorAll("button")].find(button=>button.textContent==="Calculate statements")!;
  try {
    await act(async()=>root.render(<StatementReview canMutate />));
    expect(calculate().disabled).toBe(true);
    expect(element.textContent).toContain("Choose From and Through dates to calculate statements.");
    await act(async()=>{input("period_start","2026-03-01");input("period_end","2026-01-31");input("currency","usd");});
    expect(calculate().disabled).toBe(true);
    expect(element.textContent).toContain("Through must be on or after From.");
    await act(async()=>input("period_end","2026-03-31"));
    expect(calculate().disabled).toBe(false);
    await act(async()=>calculate().click());
    expect(document.body.textContent).toContain("12 earning rows in USD were reported in Mar 2026; 10 of them are matched to works.");
    expect(document.body.textContent).toContain("nothing is sent to payees");
    expect(fetch.mock.calls.some(([url])=>url==="/api/royalties/statements/prepare?period_start=2026-03-01&period_end=2026-03-31&currency=USD")).toBe(true);
    expect(fetch.mock.calls.some(([,options])=>options?.method==="POST")).toBe(false);
  } finally { await act(async()=>root.unmount()); }
});

it("shows the exact posted balance and fills the full payable amount the server checks", async () => {
  // Break caught: a 1.00500000 balance showed as 1.01, and entering the shown
  // amount was rejected because the server compares the exact balance.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const row={...statement,status:"issued",posted_balance:"1.00500000"};
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify({rows:[row],next_offset:null}))));
  const element=document.createElement("div");document.body.append(element);const root=createRoot(element);
  try {
    await act(async()=>root.render(<StatementReview canMutate />));
    await act(async()=>element.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(element.textContent).toContain("Posted balance EUR\u00a01.005");
    expect(element.textContent).not.toContain("EUR\u00a01.01");
    await act(async()=>[...element.querySelectorAll("button")].find(button=>button.textContent==="Use full balance")!.click());
    const amount=element.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!.value;
    expect(amount).toBe("1.005");
    expect(amount.padEnd(row.posted_balance.length,"0")).toBe(row.posted_balance);
  } finally { await act(async()=>root.unmount()); }
});

it("counts each source row once and reports already-stated rows apart from rows needing attention", async () => {
  // Break caught: one earning already stated to two payees counted as two
  // "rows needing attention", and the note sent users to Data Quality for
  // unmatched recordings when none were unmatched.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const blockers=[
    {earningId:"earning-1",reason:"already_stated",detail:"Already stated to Payee A in 2026-01-01–2026-01-31 (issued)"},
    {earningId:"earning-1",reason:"already_stated",detail:"Already stated to Payee B in 2026-01-01–2026-01-31 (issued)"},
    {earningId:"earning-2",reason:"already_stated",detail:"Already stated to Payee A in 2026-01-01–2026-01-31 (closed)"},
    {earningId:"earning-3",reason:"mechanical_income",detail:"Mechanical income (1.00000000 USD) is excluded from Master statements"},
  ];
  const fetch=vi.fn(async(url:string,options?:RequestInit)=>new Response(JSON.stringify(
    options?.method==="POST" ? {calculationRunId:"run-1",plans:[],protectedStatements:[],blockers}
      : url.startsWith("/api/royalties/statements/prepare?") ? {rowCount:3,workMatchedCount:3} : {rows:[],next_offset:null},
  )));
  vi.stubGlobal("fetch",fetch);
  const element=document.createElement("div");document.body.append(element);const root=createRoot(element);
  const input=(name:string,value:string)=>{const field=element.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(field,value);field.dispatchEvent(new Event("input",{bubbles:true}));};
  const calculateButtons=()=>[...document.body.querySelectorAll("button")].filter(button=>button.textContent==="Calculate statements");
  try {
    await act(async()=>root.render(<StatementReview canMutate />));
    await act(async()=>{input("period_start","2026-03-01");input("period_end","2026-03-31");input("currency","USD");});
    await act(async()=>calculateButtons()[0]!.click());
    await act(async()=>calculateButtons().at(-1)!.click());
    expect(element.textContent).toContain("Source rows needing attention: 1.");
    expect(element.textContent).toContain("Source rows already stated to a payee in an issued or closed statement: 2.");
    expect(element.textContent).not.toContain("Data Quality");
  } finally { await act(async()=>root.unmount()); }
});

it("points to Data Quality only when a source row has no work match", () => {
  expect(summarizeBlockers([{earningId:"earning-1",reason:"missing_work",detail:"Earning has no canonical work match"}])).toEqual({attentionRows:1,alreadyStatedRows:0,unmatchedRecordings:true});
  expect(summarizeBlockers([{earningId:"earning-1",reason:"missing_master_splits",detail:"No Master rights split lines are available"}]).unmatchedRecordings).toBe(false);
});
