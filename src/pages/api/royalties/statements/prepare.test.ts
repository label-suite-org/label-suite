import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as RoyaltyStatements from "../../../../server/royalty-statements";
import { HttpError } from "../../../../server/errors";

const service = vi.hoisted(() => ({
  prepareRoyaltyStatements: vi.fn(),
  countRoyaltyStatementSources: vi.fn(),
}));
const tenant = vi.hoisted(() => ({
  requireCapability: vi.fn(),
}));

// The real request schema, so date and currency validation are exercised;
// the database module is stubbed because only the service calls touch it.
vi.mock("../../../../lib/db", () => ({ db: {} }));
vi.mock("../../../../server/royalty-statements", async (importActual) => ({
  ...(await importActual<typeof RoyaltyStatements>()),
  prepareRoyaltyStatements: service.prepareRoyaltyStatements,
  countRoyaltyStatementSources: service.countRoyaltyStatementSources,
}));
vi.mock("../../../../server/tenant", () => tenant);

import { GET, POST } from "./prepare";

describe("royalty statement preparation route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tenant.requireCapability.mockReturnValue("org-a");
    service.prepareRoyaltyStatements.mockResolvedValue({
      calculationRunId: "run-1",
      plans: [],
      blockers: [],
      protectedStatements: [],
      reconciliations: [],
      sourceTotal: "0.00000000",
      allocatedTotal: "0.00000000",
    });
  });

  it("uses the authenticated tenant and normalizes the currency before preparing statements", async () => {
    const response = await POST({
      locals: { orgId: "caller-supplied-org" },
      request: new Request("https://suite.test/api/royalties/statements/prepare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ period_start: "2026-01-01", period_end: "2026-01-31", currency: "eur" }),
      }),
    } as never);

    expect(response.status).toBe(201);
    expect(tenant.requireCapability).toHaveBeenCalledWith(expect.anything(), "royalties.mutate");
    expect(service.prepareRoyaltyStatements).toHaveBeenCalledWith("org-a", {
      period_start: "2026-01-01",
      period_end: "2026-01-31",
      currency: "EUR",
    });
  });

  it("does not call the statement service when capability enforcement fails", async () => {
    tenant.requireCapability.mockImplementation(() => {
      throw new HttpError("Insufficient permissions", 403);
    });

    const response = await POST({
      locals: { orgId: "org-a" },
      request: new Request("https://suite.test/api/royalties/statements/prepare", { method: "POST" }),
    } as never);

    expect(response.status).toBe(403);
    expect(service.prepareRoyaltyStatements).not.toHaveBeenCalled();
  });

  it("counts the source rows for the authenticated tenant without preparing statements", async () => {
    service.countRoyaltyStatementSources.mockResolvedValue({ rowCount: 12, workMatchedCount: 9 });
    const response = await GET({
      locals: { orgId: "caller-supplied-org" },
      url: new URL("https://suite.test/api/royalties/statements/prepare?period_start=2026-01-01&period_end=2026-03-31&currency=usd"),
    } as never);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ rowCount: 12, workMatchedCount: 9 });
    expect(tenant.requireCapability).toHaveBeenCalledWith(expect.anything(), "royalties.mutate");
    expect(service.countRoyaltyStatementSources).toHaveBeenCalledWith("org-a", {
      period_start: "2026-01-01",
      period_end: "2026-03-31",
      currency: "USD",
    });
    expect(service.prepareRoyaltyStatements).not.toHaveBeenCalled();
  });

  it.each([
    ["missing dates", "currency=USD"],
    ["a reversed period", "period_start=2026-03-01&period_end=2026-01-31&currency=USD"],
  ])("rejects %s with 400 before counting", async (_case, query) => {
    const response = await GET({
      locals: { orgId: "org-a" },
      url: new URL(`https://suite.test/api/royalties/statements/prepare?${query}`),
    } as never);

    expect(response.status).toBe(400);
    expect(service.countRoyaltyStatementSources).not.toHaveBeenCalled();
  });
});
