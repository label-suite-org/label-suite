import type { APIRoute } from "astro";
import { z } from "zod";
import { json, parseJson } from "../../../server/api";
import { setReviewEnabled } from "../../../server/music-review";
import { handleReviewError } from "../../../server/music-review-request";
import { requireCapability, requireOwnerRole } from "../../../server/tenant";

export const prerender = false;

export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const orgId = requireCapability(locals, "workspace.manage_settings");
    requireOwnerRole(locals);
    const { enabled } = await parseJson(request, z.object({ enabled: z.boolean() }).strict());
    await setReviewEnabled(orgId, enabled);
    return json({ enabled });
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
