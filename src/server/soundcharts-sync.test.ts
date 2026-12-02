import { beforeEach, afterEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ query: vi.fn(), release:vi.fn(), enqueue:vi.fn(), request:vi.fn(), token:vi.fn() }));
vi.mock("../lib/db",()=>({pool:{connect:async()=>({query:state.query,release:state.release}),query:state.query}}));
vi.mock("./jobs",()=>({jobStore:{enqueue:state.enqueue}}));
vi.mock("./soundcharts-core",async(importOriginal)=>({...await importOriginal<typeof import("./soundcharts-core")>(),soundchartsRequest:state.request,soundchartsToken:state.token}));
import { enqueueSoundchartsSyncs, syncSoundcharts } from "./soundcharts-sync";
const connection={settings:{enabled:true,artists:[{artistId:"artist",soundchartsId:"00000000-0000-4000-8000-000000000001",songs:[]}]}};
beforeEach(()=>{
  vi.clearAllMocks(); vi.stubEnv("SOUNDCHARTS_ORG_ID","org"); vi.stubEnv("SOUNDCHARTS_CLIENT_ID","fixture"); vi.stubEnv("SOUNDCHARTS_CLIENT_SECRET","fixture");
  state.token.mockResolvedValue("fixture");
  state.query.mockImplementation(async(q:string)=>{
    if(q.includes("pg_try_advisory_lock")) return {rows:[{acquired:true}]};
    if(q.includes("select c.*")) return {rows:[connection]};
    if(q.includes("select id from label_suite.artists")) return {rows:[{id:"artist"}],rowCount:1};
    if(q.includes("as rolling")) return {rows:[{day:0,rolling:0}]};
    return {rows:[],rowCount:0};
  });
  state.request.mockImplementation(async(path:string)=>path.includes("/usage") ? {object:{quota:{limit:10000,used:0,remaining:10000,endPeriodDate:"2099-12-05T00:00:00Z"},rateLimit:{remaining:100}}} : {items:[{date:"2026-11-05Z",value:10,followerCount:20}]});
});
afterEach(()=>vi.unstubAllEnvs());
it("uses hourly idempotent jobs with one attempt",async()=>{
  state.query.mockResolvedValue({rows:[{id:"connection"}]});
  await enqueueSoundchartsSyncs(new Date("2026-11-05T12:01Z"));await enqueueSoundchartsSyncs(new Date("2026-11-05T12:59Z"));
  expect(state.enqueue.mock.calls[0][0]).toMatchObject({maxAttempts:1,idempotencyKey:state.enqueue.mock.calls[1][0].idempotencyKey});
});
it("makes no provider calls for a different tenant or concurrent worker",async()=>{
  expect(await syncSoundcharts("other","connection",new AbortController().signal)).toMatchObject({skipped:"not_configured"});
  state.query.mockImplementation(async(q:string)=>({rows:q.includes("pg_try_advisory_lock")?[{acquired:false}]:[]}));
  expect(await syncSoundcharts("org","connection",new AbortController().signal)).toMatchObject({skipped:"already_running"});
  expect(state.token).not.toHaveBeenCalled();expect(state.request).not.toHaveBeenCalled();
});
it("serves the 24-hour cache without token, quota or data requests",async()=>{
  const base=state.query.getMockImplementation()!;
  state.query.mockImplementation(async(q:string,...args:unknown[])=>q.includes("select processing_status")?{rows:[{processing_status:"processed"}],rowCount:1}:base(q,...args));
  expect(await syncSoundcharts("org","connection",new AbortController().signal)).toMatchObject({requested:0,cached:3});
  expect(state.request).not.toHaveBeenCalled();expect(state.token).not.toHaveBeenCalled();
});
it("commits a reservation before every paid request and preserves it after provider failure",async()=>{
  state.request.mockImplementation(async(path:string)=>{
    if(path.includes("/usage")) return {object:{quota:{limit:10000,used:0,remaining:10000,endPeriodDate:"2099-12-05T00:00:00Z"},rateLimit:{remaining:100}}};
    expect(state.query.mock.calls.some(c=>c[0].includes("insert into label_suite.raw_integration_events"))).toBe(true);
    expect(state.query.mock.calls.some(c=>c[0]==="begin")).toBe(false);
    throw new Error("Soundcharts HTTP 429; no automatic retry");
  });
  await expect(syncSoundcharts("org","connection",new AbortController().signal)).rejects.toThrow("HTTP 429");
  expect(state.request).toHaveBeenCalledTimes(2);
  expect(state.query.mock.calls.some(c=>c[0].includes("processing_status='failed'"))).toBe(true);
  expect(state.query.mock.calls.some(c=>c[0].includes("last_successful_sync_at=now()"))).toBe(false);
  expect(state.query.mock.calls.some(c=>c[0]==="reset app.current_org_id")).toBe(true);
});
it("stops before any paid request at the local budget",async()=>{
  const base=state.query.getMockImplementation()!;
  state.query.mockImplementation(async(q:string,...args:unknown[])=>q.includes("as rolling")?{rows:[{day:100,rolling:500}]}:base(q,...args));
  expect(await syncSoundcharts("org","connection",new AbortController().signal)).toMatchObject({requested:0,paused:"Daily request limit reached"});
  expect(state.query.mock.calls.some(c=>c[0].includes("insert into label_suite.raw_integration_events"))).toBe(false);
  expect(state.request).toHaveBeenCalledTimes(1);
});
it("persists normalized observations and raw provenance before marking a full sync successful",async()=>{
  expect(await syncSoundcharts("org","connection",new AbortController().signal)).toMatchObject({requested:3,observations:3,incomplete:0});
  const queries=state.query.mock.calls.map(c=>c[0] as string);
  expect(queries.filter(q=>q.includes("insert into label_suite.analytics_metric_rows"))).toHaveLength(3);
  expect(queries.lastIndexOf("commit")).toBeLessThan(queries.findIndex(q=>q.includes("last_successful_sync_at=now()")));
});
