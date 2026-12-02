import { afterEach, expect, it, vi } from "vitest";
import { normalizeSoundcharts, soundchartsBudgetBlock, soundchartsRequest, soundchartsSettings, soundchartsTargets, soundchartsToken, soundchartsUsage } from "./soundcharts-core";
const settings = soundchartsSettings.parse({ enabled: true, artists: [{ artistId: "artist-fixture", soundchartsId: "00000000-0000-4000-8000-000000000001", songs: [{ trackId: "track-fixture", soundchartsId: "00000000-0000-4000-8000-000000000002" }] }] });
const targets = soundchartsTargets(settings);
const usage = () => soundchartsUsage.parse({ object: { quota: { limit: 10000, used: 1, remaining: 9999, endPeriodDate: "2026-12-05T00:00:00Z" }, rateLimit: { remaining: 100 } } });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("budgets the exact mapped roster and refuses configurations that cannot refresh within the allocation", () => {
  expect(targets).toHaveLength(8);
  expect(targets.every(target => !target.path.includes("search") && !target.path.includes("current-stats"))).toBe(true);
  expect(() => soundchartsTargets({ enabled: true, artists: [settings.artists[0], settings.artists[0]] })).toThrow("Duplicate");
  const many = Array.from({ length: 20 }, (_, i) => ({ trackId: `track-${i}`, soundchartsId: `00000000-0000-4000-8000-${String(i+10).padStart(12,"0")}` }));
  expect(() => soundchartsTargets({ enabled: true, artists: [{ ...settings.artists[0], songs: many }] })).toThrow("allocation");
});
it("stops at local caps, shared reserve, expired periods and minute exhaustion", () => {
  const now = new Date("2026-11-05Z");
  expect(soundchartsBudgetBlock(99,2999,usage(),now)).toBeNull();
  expect(soundchartsBudgetBlock(100,100,usage(),now)).toMatch(/Daily/);
  expect(soundchartsBudgetBlock(1,3000,usage(),now)).toMatch(/31-day/);
  const shared = usage(); shared.object.quota.remaining=1000;
  expect(soundchartsBudgetBlock(0,0,shared,now)).toMatch(/reserved/);
  expect(soundchartsBudgetBlock(0,0,usage(),new Date("2026-12-05Z"))).toMatch(/refreshing/);
  const minute=usage(); minute.object.rateLimit.remaining=0;
  expect(soundchartsBudgetBlock(0,0,minute,now)).toMatch(/minute/);
});
it("keeps rolling listeners, followers and cumulative song variants separate, preserving zero", () => {
  expect(normalizeSoundcharts(targets[0], { items: [{ date:"2026-11-05Z",value:237000 }] }).rows[0].value).toBe(237000);
  expect(normalizeSoundcharts(targets[1], { items: [{ date:"2026-11-05Z",followerCount:12 }] }).rows[0].value).toBe(12);
  const song=targets.find(target=>target.metric==="spotify_streams_total")!;
  const result=normalizeSoundcharts(song,{ items:[{date:"2026-11-05Z",plots:[{identifier:"recording-a",value:0},{identifier:"recording-b",value:42}]}],page:{total:150,next:"/next"} });
  expect(result.rows.map(row=>[row.identifier,row.value])).toEqual([["recording-a",0],["recording-b",42]]);
  expect(result.truncated).toBe(true);
  expect(() => normalizeSoundcharts(song,{items:[{date:"2026-11-05Z",value:100}]})).toThrow(/shape/);
  expect(() => normalizeSoundcharts(targets[0],{items:[{date:"2026-11-05Z"}]})).toThrow();
  expect(() => normalizeSoundcharts(targets[0],{items:[],errors:[{message:"failure"}]})).toThrow(/provider errors/);
});
it("does not retry a denied or rate-limited call, follow redirects or expose provider bodies", async () => {
  const fetch=vi.fn().mockResolvedValue(new Response("private upstream response",{status:429})); vi.stubGlobal("fetch",fetch);
  await expect(soundchartsRequest("/api/v2/team/usage","fixture-token",new AbortController().signal)).rejects.toThrow("HTTP 429");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][1].redirect).toBe("error");
});
it("uses server credentials against the documented token endpoint", async () => {
  vi.stubEnv("SOUNDCHARTS_CLIENT_ID","fixture-client"); vi.stubEnv("SOUNDCHARTS_CLIENT_SECRET","fixture-secret");
  const fetch=vi.fn().mockResolvedValue(Response.json({access_token:"fixture-token"})); vi.stubGlobal("fetch",fetch);
  expect(await soundchartsToken(new AbortController().signal)).toBe("fixture-token");
  expect(fetch.mock.calls[0][0]).toBe("https://account.soundcharts.com/oauth/token");
  expect(fetch.mock.calls[0][1].body.get("grant_type")).toBe("client_credentials");
});
