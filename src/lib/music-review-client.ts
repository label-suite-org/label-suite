import { REVIEW_LIMITS } from "./music-review";

type AbortReason = "cancelled" | "network" | "storage" | "server";

/** An error whose message can be shown to the person using the page. */
export class ReviewRequestError extends Error {
  constructor(message: string, public readonly reason: AbortReason, public readonly retryable = false) {
    super(message);
    this.name = "ReviewRequestError";
  }
}

export async function reviewRequest<T>(url: string, init?: { method: string; body?: unknown; keepalive?: boolean }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init && {
      method: init.method, keepalive: init.keepalive,
      ...(init.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) }),
    });
  } catch {
    throw new ReviewRequestError("Could not reach Label Suite. Check your connection and try again.", "network", true);
  }
  const payload = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !payload) {
    throw new ReviewRequestError(payload?.error ?? "Something went wrong. Try again.", "server", response.status >= 500);
  }
  return payload;
}

const uploads = <T>(action: string, input: unknown, keepalive = false) =>
  reviewRequest<T>("/api/music-review/uploads", { method: "POST", body: { action, input }, keepalive });

const PARALLEL_PARTS = 3;
const ATTEMPTS = 3;

/** Sends a mix straight to storage in signed parts. Rejects with ReviewRequestError. */
export async function uploadReviewMix({ file, trackId, signal, onProgress }: {
  file: File; trackId: string; signal: AbortSignal; onProgress: (fraction: number) => void;
}): Promise<{ versionId: string; number: number }> {
  const { versionId, partBytes, partCount } = await uploads<{ versionId: string; partBytes: number; partCount: number }>(
    "create", { trackId, fileName: file.name, sizeBytes: file.size });
  const failure = new AbortController();
  const stop = () => failure.abort();
  signal.addEventListener("abort", stop, { once: true });
  if (signal.aborted) stop();

  const sent = new Array<number>(partCount).fill(0);
  const etags = new Array<string>(partCount);
  const batches: Promise<Map<number, string>>[] = [];
  const sign = async (partNumbers: number[]) => {
    const { parts } = await uploads<{ parts: { partNumber: number; url: string }[] }>("parts", { versionId, partNumbers });
    return new Map(parts.map(part => [part.partNumber, part.url]));
  };
  let next = 1;
  const sendParts = async () => {
    while (next <= partCount) {
      const partNumber = next++;
      const body = file.slice((partNumber - 1) * partBytes, partNumber * partBytes);
      etags[partNumber - 1] = await retry(async attempt => {
        const batch = Math.floor((partNumber - 1) / REVIEW_LIMITS.partsPerRequest);
        const first = batch * REVIEW_LIMITS.partsPerRequest + 1;
        // A retry signs its own URL: the batch may have expired.
        const urls = await (attempt ? sign([partNumber]) : batches[batch] ??= sign(
          Array.from({ length: Math.min(REVIEW_LIMITS.partsPerRequest, partCount - first + 1) }, (_, index) => first + index)));
        return putPart(urls.get(partNumber)!, body, failure.signal, loaded => {
          sent[partNumber - 1] = loaded;
          onProgress(sent.reduce((sum, value) => sum + value, 0) / file.size);
        });
      }, failure.signal);
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, partCount) }, sendParts));
    return await retry(() => uploads<{ versionId: string; number: number }>("complete", {
      versionId, parts: etags.map((etag, index) => ({ partNumber: index + 1, etag })),
    }), failure.signal);
  } catch (error) {
    stop();
    const reason = signal.aborted ? "cancelled" : error instanceof ReviewRequestError ? error.reason : "server";
    // Frees the space now; the server also clears uploads abandoned for a day.
    await uploads("abort", { versionId, reason }, true).catch(() => {});
    throw signal.aborted ? new ReviewRequestError("Upload cancelled.", "cancelled") : error;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

async function retry<T>(work: (attempt: number) => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await work(attempt);
    } catch (error) {
      if (signal.aborted || attempt + 1 >= ATTEMPTS || !(error instanceof ReviewRequestError && error.retryable)) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}

// XMLHttpRequest, because fetch cannot report upload progress.
function putPart(url: string, body: Blob, signal: AbortSignal, onProgress: (loaded: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    const finish = (settle: () => void) => { signal.removeEventListener("abort", abort); settle(); };
    request.open("PUT", url);
    request.upload.onprogress = event => onProgress(event.loaded);
    request.onload = () => finish(() => {
      const etag = request.getResponseHeader("ETag");
      if (request.status !== 200) reject(new ReviewRequestError("Storage refused part of the file. Try the upload again.", "storage", true));
      else if (!etag) reject(new ReviewRequestError("Storage is not set up for browser uploads. Ask the workspace owner to check its CORS rule.", "storage"));
      else { onProgress(body.size); resolve(etag); }
    });
    request.onerror = () => finish(() => reject(new ReviewRequestError("The connection to storage was lost. Try the upload again.", "network", true)));
    request.onabort = () => finish(() => reject(new ReviewRequestError("Upload cancelled.", "cancelled")));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) { finish(() => reject(new ReviewRequestError("Upload cancelled.", "cancelled"))); return; }
    request.send(body);
  });
}
