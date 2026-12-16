import type { APIRoute } from "astro";
import { z } from "zod";
import { json, parseJson } from "../../../server/api";
import { createReviewLink, requireReviewEnabled, revokeReviewLink } from "../../../server/music-review";
import { handleReviewError } from "../../../server/music-review-request";
import { requireCapability } from "../../../server/tenant";

export const prerender = false;

const command = z.object({ trackId: z.string().min(1).max(200), action: z.enum(["create", "revoke"]) }).strict();

export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const orgId = requireCapability(locals, "operations.mutate");
    await requireReviewEnabled(orgId);
    const input = await parseJson(request, command);
    if (input.action === "create") return json(await createReviewLink(orgId, locals.user!.id, input.trackId));
    await revokeReviewLink(orgId, input.trackId);
    return json({ linkPath: null });
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
