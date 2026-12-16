import type { APIRoute } from "astro";
import { json } from "../../../../server/api";
import { hasCapability, requireOrgId } from "../../../../server/tenant";
import { getReviewWorkspace, requireReviewEnabled } from "../../../../server/music-review";
import { handleReviewError } from "../../../../server/music-review-request";

export const prerender = false;

export const GET: APIRoute = async ({ locals, params }) => {
  try {
    const orgId = requireOrgId(locals);
    await requireReviewEnabled(orgId);
    const review = await getReviewWorkspace(orgId, params.id!);
    return json(hasCapability(locals.membershipRole ?? "member", "operations.mutate") ? review : { ...review, linkPath: null });
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
