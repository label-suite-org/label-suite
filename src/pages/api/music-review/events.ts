import type { APIRoute } from "astro";
import { reviewPlaybackErrorSchema } from "../../../lib/music-review";
import { json, parseJson } from "../../../server/api";
import { recordMemberPlaybackError, requireReviewEnabled } from "../../../server/music-review";
import { handleReviewError } from "../../../server/music-review-request";
import { requireOrgId } from "../../../server/tenant";

export const prerender = false;

export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const orgId = requireOrgId(locals);
    await requireReviewEnabled(orgId);
    await recordMemberPlaybackError(orgId, await parseJson(request, reviewPlaybackErrorSchema));
    return json({ ok: true });
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
