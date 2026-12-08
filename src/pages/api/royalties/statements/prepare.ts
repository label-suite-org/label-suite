import type { APIRoute } from "astro";
import { handleApiError, json, parseJson } from "../../../../server/api";
import { countRoyaltyStatementSources, prepareRoyaltyStatements, prepareRoyaltyStatementsSchema } from "../../../../server/royalty-statements";
import { requireCapability } from "../../../../server/tenant";

export const prerender = false;

/** Counts the earning rows a calculation would read, so the confirmation can state them before anything is written. */
export const GET: APIRoute = async ({ url, locals }) => {
  try {
    const orgId = requireCapability(locals, "royalties.mutate");
    const input = prepareRoyaltyStatementsSchema.parse(Object.fromEntries(url.searchParams));
    return json(await countRoyaltyStatementSources(orgId, input));
  } catch (error) {
    return handleApiError(error);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const orgId = requireCapability(locals, "royalties.mutate");
    const input = await parseJson(request, prepareRoyaltyStatementsSchema);
    return json(await prepareRoyaltyStatements(orgId, input), 201);
  } catch (error) {
    return handleApiError(error);
  }
};
