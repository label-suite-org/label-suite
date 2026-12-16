import type { APIRoute } from "astro";
import { z } from "zod";
import { reviewAbortSchema, reviewCompleteSchema, reviewPartsSchema, reviewUploadSchema } from "../../../lib/music-review";
import { json, parseJson } from "../../../server/api";
import { HttpError } from "../../../server/errors";
import { abortReviewVersion, completeReviewUpload, createReviewUpload, requireReviewEnabled, signReviewParts } from "../../../server/music-review";
import { handleReviewError } from "../../../server/music-review-request";
import { requireCapability } from "../../../server/tenant";

export const prerender = false;

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), input: reviewUploadSchema }),
  z.object({ action: z.literal("parts"), input: reviewPartsSchema }),
  z.object({ action: z.literal("complete"), input: reviewCompleteSchema }),
  z.object({ action: z.literal("abort"), input: reviewAbortSchema }),
]);

export const POST: APIRoute = async ({ locals, request }) => {
  try {
    const orgId = requireCapability(locals, "operations.mutate");
    await requireReviewEnabled(orgId);
    const body = await parseJson(request, command);
    switch (body.action) {
      case "create": return json(await createReviewUpload(orgId, locals.user!.id, body.input), 201);
      case "parts": return json(await signReviewParts(orgId, body.input));
      case "abort": await abortReviewVersion(orgId, body.input); return json({ ok: true });
      case "complete": {
        const result = await completeReviewUpload(orgId, body.input);
        if (result.rejected) throw new HttpError("The uploaded file does not match the file you chose. Upload it again.", 400, "review_upload_rejected");
        return json({ versionId: result.versionId, number: result.number });
      }
    }
  } catch (error) { return handleReviewError(error, locals.orgId); }
};
