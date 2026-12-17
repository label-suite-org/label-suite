import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { REVIEW_LIMITS } from "./music-review";
import { uploadReviewMix } from "./music-review-client";

const versionId = "57255996-c4ea-4c5e-b292-c86c09f93eba";
let actions: { action: string; input: Record<string, unknown> }[];
let puts: { url: string; size: number }[];
let storage: (url: string, attempt: number) => { status: number; etag: string | null } | "hang";

class FakeRequest {
  upload: { onprogress?: (event: { loaded: number }) => void } = {};
  onload?: () => void; onerror?: () => void; onabort?: () => void;
  status = 0;
  private url = ""; private etag: string | null = null;
  open(_method: string, url: string) { this.url = url; }
  getResponseHeader() { return this.etag; }
  abort() { this.onabort?.(); }
  send(body: Blob) {
    puts.push({ url: this.url, size: body.size });
    const answer = storage(this.url, puts.filter(put => put.url === this.url).length);
    if (answer === "hang") return;
    this.status = answer.status; this.etag = answer.etag;
    queueMicrotask(() => this.onload?.());
  }
}

const size = REVIEW_LIMITS.partBytes * 2 + 5;
const start = (signal = new AbortController().signal, onProgress = vi.fn()) =>
  uploadReviewMix({ file: new File([new Uint8Array(size)], "mix.wav"), trackId: "track", signal, onProgress });

beforeEach(() => {
  vi.useFakeTimers();
  actions = []; puts = [];
  storage = url => ({ status: 200, etag: `"etag-${url.at(-1)}"` });
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body)) as { action: string; input: { partNumbers: number[] } };
    actions.push(request as never);
    if (request.action === "create") return Response.json({ versionId, partBytes: REVIEW_LIMITS.partBytes, partCount: 3 });
    if (request.action === "parts") return Response.json({ parts: request.input.partNumbers.map(partNumber => ({ partNumber, url: `https://storage.example/part-${partNumber}` })) });
    return Response.json({ versionId, number: 2 });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("sends every part straight to storage and completes with its ETags in order", async () => {
  const onProgress = vi.fn();
  await expect(start(undefined, onProgress)).resolves.toEqual({ versionId, number: 2 });
  expect(puts.map(put => put.size).sort((a, b) => a - b)).toEqual([5, REVIEW_LIMITS.partBytes, REVIEW_LIMITS.partBytes]);
  expect(actions.map(item => item.action)).toEqual(["create", "parts", "complete"]);
  expect(actions.at(-1)!.input.parts).toEqual([1, 2, 3].map(partNumber => ({ partNumber, etag: `"etag-${partNumber}"` })));
  expect(onProgress).toHaveBeenLastCalledWith(1);
});

it("retries a refused part with a fresh URL", async () => {
  storage = (url, attempt) => url.endsWith("2") && attempt === 1 ? { status: 403, etag: null } : { status: 200, etag: "e" };
  const result = start();
  await vi.runAllTimersAsync();
  await expect(result).resolves.toMatchObject({ number: 2 });
  expect(actions.filter(item => item.action === "parts").map(item => item.input.partNumbers)).toEqual([[1, 2, 3], [2]]);
});

it("explains a missing CORS rule and frees the upload", async () => {
  storage = () => ({ status: 200, etag: null });
  await expect(start()).rejects.toThrow(/CORS/);
  expect(actions.at(-1)).toEqual({ action: "abort", input: { versionId, reason: "storage" } });
});

it("stops and frees the upload when it is cancelled", async () => {
  storage = () => "hang";
  const cancel = new AbortController();
  const result = start(cancel.signal);
  const rejected = expect(result).rejects.toThrow("Upload cancelled.");
  await vi.waitFor(() => expect(puts).toHaveLength(3));
  cancel.abort();
  await rejected;
  expect(actions.at(-1)).toEqual({ action: "abort", input: { versionId, reason: "cancelled" } });
});
