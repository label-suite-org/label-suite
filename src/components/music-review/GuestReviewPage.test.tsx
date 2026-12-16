/* @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GuestReview, ReviewComment } from "../../lib/music-review";
import { GuestReviewPage } from "./GuestReviewPage";

const comment = (id: string, body: string, timecodeMs = 61_000): ReviewComment => ({ id, body, timecodeMs, authorName: "Alex", createdAt: "2026-12-01T10:00:00.000Z" });
const version = (number: number, comments: ReviewComment[]) => ({ id: `version-${number}`, number, durationMs: 200_000, peaks: [10, 100, 40], createdAt: "2026-12-01T10:00:00.000Z", comments });
const review: GuestReview = { title: "Low Tide", versions: [version(2, []), version(1, [comment("old", "<b>Too loud</b>")])] };

let host: HTMLElement, root: Root;
const fetchMock = vi.fn();
const audio = () => host.querySelector("audio")!;
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function moveTo(seconds: number) {
  await act(async () => { audio().currentTime = seconds; audio().dispatchEvent(new Event("timeupdate")); });
}
async function pickVersion(id: string) {
  const select = host.querySelector("select")!;
  await act(async () => { select.value = id; select.dispatchEvent(new Event("change", { bubbles: true })); });
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  localStorage.clear();
  fetchMock.mockReset().mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.includes("/play?version=")) return Response.json({ url: `https://storage.example/${url.split("=")[1]}` });
    const input = JSON.parse(String(init!.body));
    return Response.json({ ...comment("new", input.body, input.timecodeMs), authorName: input.name }, { status: 201 });
  });
  vi.stubGlobal("fetch", fetchMock);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<GuestReviewPage review={review} apiBase="/api/review/org/token" />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("opens the newest version and shows older comments, as plain text, only under their own version", async () => {
  expect(audio().src).toBe("https://storage.example/version-2");
  expect(host.textContent).toContain("No comments on this version yet.");
  await pickVersion("version-1");
  expect(audio().src).toBe("https://storage.example/version-1");
  expect(host.querySelector("ol")!.textContent).toContain("<b>Too loud</b>");
  expect(host.querySelector("ol b")).toBeNull();
});

it("keeps the moment where typing started, while playback continues", async () => {
  await moveTo(42);
  const [name] = host.querySelectorAll<HTMLInputElement>('input[autocomplete="name"]');
  await type(name, "Robin");
  await type(host.querySelector("form textarea")!, "Bass drops out");
  await moveTo(55);
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/comments"))!;
  expect(JSON.parse(call[1].body)).toEqual({ versionId: "version-2", name: "Robin", body: "Bass drops out", timecodeMs: 42_000 });
  expect(host.querySelector("ol")!.textContent).toContain("Bass drops out");
  expect(host.querySelector("ol")!.textContent).toContain("0:42");
});

it("keeps the draft when saving fails", async () => {
  fetchMock.mockImplementation(async () => Response.json({ error: "Too many requests." }, { status: 429 }));
  await type(host.querySelector('input[autocomplete="name"]')!, "Robin");
  await type(host.querySelector("form textarea")!, "Keep me");
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(host.querySelector('[role="alert"]')!.textContent).toBe("Too many requests.");
  expect(host.querySelector<HTMLTextAreaElement>("form textarea")!.value).toBe("Keep me");
});

it("refreshes an expired playback URL once, then reports the fault", async () => {
  const fail = () => act(async () => { audio().dispatchEvent(new Event("error")); });
  await fail();
  expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("/play"))).toHaveLength(2);
  await fail();
  expect(fetchMock.mock.calls.at(-1)![0]).toBe("/api/review/org/token/events");
  expect(host.querySelector('[role="alert"]')!.textContent).toContain("Playback stopped");
});
