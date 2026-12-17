import type { APIRoute } from "astro";
import { reviewFeedbackSchema } from "../../../lib/music-review";
import { json, parseJson } from "../../../server/api";
import { addMemberFeedback, requireReviewEnabled } from "../../../server/music-review";
import { handleReviewError } from "../../../server/music-review-request";
import { requireOrgId } from "../../../server/tenant";

export const prerender = false;

export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const orgId = requireOrgId(locals);
    await requireReviewEnabled(orgId);
    await addMemberFeedback(orgId, locals.user!.id, (await parseJson(request, reviewFeedbackSchema)).message);
    return json({ ok: true }, 201);
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
