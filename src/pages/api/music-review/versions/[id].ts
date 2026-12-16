import type { APIRoute } from "astro";
import { z } from "zod";
import { json } from "../../../../server/api";
import { deleteReviewVersion, playReviewVersion, requireReviewEnabled } from "../../../../server/music-review";
import { handleReviewError } from "../../../../server/music-review-request";
import { requireCapability, requireOrgId } from "../../../../server/tenant";

export const prerender = false;

/** A short-lived playback URL for any workspace member. */
export const GET: APIRoute = async ({ locals, params }) => {
  try {
    const orgId = requireOrgId(locals);
    await requireReviewEnabled(orgId);
    return json(await playReviewVersion(orgId, z.uuid().parse(params.id)));
  } catch (error) { return handleReviewError(error, locals.orgId); }
};

export const DELETE: APIRoute = async ({ locals, params }) => {
  try {
    const orgId = requireCapability(locals, "operations.mutate");
    await requireReviewEnabled(orgId);
    await deleteReviewVersion(orgId, z.uuid().parse(params.id));
    return json({ ok: true });
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
