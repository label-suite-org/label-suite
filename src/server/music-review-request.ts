import { ZodError } from "zod";
import { handleApiError, json } from "./api";
import { HttpError } from "./errors";
import { errorClass, logEvent } from "./observability";
import { getOrCreateRequestId } from "./request-context";

/**
 * Like handleApiError, but logs only the error class: failed queries carry
 * their parameters, which here include guest names, comments and share tokens.
 */
export function handleReviewError(error: unknown, orgId?: string): Response {
  if (error instanceof HttpError || error instanceof ZodError) return handleApiError(error);
  const requestId = getOrCreateRequestId();
  logEvent({ severity: "error", event: "music_review.request_failed", requestId, orgId, outcome: "failed", errorClass: errorClass(error) });
  return json({ error: "Unable to complete the request", request_id: requestId }, 500, requestId);
}
