import type { APIRoute } from "astro";
import { z } from "zod";
import { json } from "../../../../server/api";
import { deleteReviewComment, requireReviewEnabled } from "../../../../server/music-review";
import { handleReviewError } from "../../../../server/music-review-request";
import { requireCapability } from "../../../../server/tenant";

export const prerender = false;

export const DELETE: APIRoute = async ({ locals, params }) => {
  try {
    const orgId = requireCapability(locals, "operations.mutate");
    await requireReviewEnabled(orgId);
    await deleteReviewComment(orgId, z.uuid().parse(params.id));
    return json({ ok: true });
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
