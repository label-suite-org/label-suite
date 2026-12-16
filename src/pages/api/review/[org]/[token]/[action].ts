import type { APIRoute } from "astro";
import { z } from "zod";
import { runWithDatabaseContext } from "../../../../../lib/db";
import { reviewCommentSchema, reviewFeedbackSchema, reviewPlaybackErrorSchema } from "../../../../../lib/music-review";
import { json } from "../../../../../server/api";
import { NotFoundError } from "../../../../../server/errors";
import { readFanJson } from "../../../../../server/fan-request";
import { addGuestComment, addGuestFeedback, playGuestVersion, recordGuestPlaybackError } from "../../../../../server/music-review";
import { handleReviewError } from "../../../../../server/music-review-request";
import { requireSameOrigin } from "../../../../../server/request-security";

export const prerender = false;

const linkSchema = z.object({ org: z.string().regex(/^[A-Za-z0-9_-]+$/), token: z.string().regex(/^[a-f0-9]{64}$/) });

function guest<T>(params: Record<string, string | undefined>, work: (org: string, token: string) => Promise<T>): Promise<T> {
  const link = linkSchema.safeParse(params);
  if (!link.success) throw new NotFoundError("This review link is unavailable");
  return runWithDatabaseContext({ userId: "review-guest", orgId: link.data.org }, () => work(link.data.org, link.data.token));
}

/** The link is the only credential; every call checks it again, so revoking takes effect at once. */
export const GET: APIRoute = async ({ params, url, clientAddress }) => {
  try {
    if (params.action !== "play") throw new NotFoundError();
    const versionId = z.uuid().parse(url.searchParams.get("version"));
    return json(await guest(params, (org, token) => playGuestVersion(org, token, versionId, clientAddress)));
  } catch (error) { return handleReviewError(error); }
};

export const POST: APIRoute = async ({ params, request, clientAddress }) => {
  try {
    requireSameOrigin(request);
    if (params.action === "comments") {
      const input = reviewCommentSchema.parse(await readFanJson(request));
      return json(await guest(params, (org, token) => addGuestComment(org, token, input, clientAddress)), 201);
    }
    if (params.action === "feedback") {
      const { message } = reviewFeedbackSchema.parse(await readFanJson(request));
      await guest(params, (org, token) => addGuestFeedback(org, token, message, clientAddress));
      return json({ ok: true }, 201);
    }
    if (params.action === "events") {
      const input = reviewPlaybackErrorSchema.parse(await readFanJson(request));
      await guest(params, (org, token) => recordGuestPlaybackError(org, token, input, clientAddress));
      return json({ ok: true });
    }
    throw new NotFoundError();
  } catch (error) { return handleReviewError(error); }
};
