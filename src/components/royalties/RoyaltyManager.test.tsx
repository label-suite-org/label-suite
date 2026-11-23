/* @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { MasterPayoutPreview, RoyaltiesDashboard } from "../../server/royalties-dashboard-core";
import type { getRoyaltyPipelineSummary } from "../../server/royalty-ledger";
import { RoyaltyManager } from "./RoyaltyManager";
import { StatementImport } from "./StatementImport";

const dashboard: RoyaltiesDashboard = {
  summary: {
    totalNet: 0,
    unpaidNet: 0,
    payablePreviewNet: 0,
    blockedNet: 0,
    rowCount: 0,
    statementCount: 0,
    workMatchedRows: 0,
    trackMatchedRows: 0,
    mechanicalRows: 0,
    mechanicalNet: 0,
    splitIssueCount: 0,
    readyToPay: false,
  },
  statementRuns: [],
  splitIssues: [],
  topTracks: [],
};

const payoutPreview: MasterPayoutPreview = {
  caveat: "Legacy payout preview",
  readyToPay: false,
  blockedNet: 0,
  mechanicalNet: 0,
  totalOwed: 0,
  contacts: [],
  lines: [],
};

type Pipeline = Awaited<ReturnType<typeof getRoyaltyPipelineSummary>>;

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("RoyaltyManager normalized pipeline display", () => {
  it("renders a high-precision decimal-string aggregate without rounding it through JavaScript number", async () => {
    // Break caught: Number(value) rounds this normalized aggregate before
    // formatting, even though the pipeline is explicitly read-only.
    const pipeline = {
      earnings: { rowCount: 1, matchedCount: 1, unmatchedCount: 0, netAmount: "9007199254740993.12345678" },
      imports: [],
      statements: { count: 0, openCount: 0, closingBalance: "0" },
      payouts: { count: 0, recordedAmount: "0", outstandingAmount: "0" },
      balances: [],
      earningTotals: [{currency:"EUR",amount:"9007199254740993.12345678"},{currency:"USD",amount:"2.00"}],
      postedTotals: [{currency:"EUR",amount:"0.25"}],
    } as unknown as Pipeline;
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    try {
      await act(async () => {
        root.render(
          <RoyaltyManager
            dashboard={dashboard}
            pipeline={pipeline}
            initialRecords={[]}
            payoutPreview={payoutPreview}
            artists={[]}
            releases={[]}
            canMutate={false}
          />,
        );
      });

      expect(container.textContent).toContain("EUR 9,007,199,254,740,993.12345678");
      expect(container.textContent).toContain("USD 2.00");
      expect(container.textContent).toContain("EUR 0.25");
      expect(container.textContent).not.toContain("$9,007,199,254,740,993");
      expect(container.textContent).toContain("No statement reporting rows");
      expect(container.textContent).not.toContain("Ready to prepare payout");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("accepts normalized pipeline money as a decimal string in TypeScript", () => {
    expectTypeOf<Pipeline["earnings"]["netAmount"]>().toEqualTypeOf<string>();
    expectTypeOf<Pipeline["statements"]["closingBalance"]>().toEqualTypeOf<string>();
  });
});

describe("statement import", () => {
  it.each(["export.tsv", "stem-export.csv"])("waits for confirmation before uploading %s", async (name) => {
    const fetchImport = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "Check the statement format." }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ duplicate: true }));
    const onImported = vi.fn();
    vi.stubGlobal("fetch", fetchImport);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const button = (label: string) => Array.from(document.querySelectorAll("button")).find(element => element.textContent?.trim() === label)!;

    try {
      await act(async () => root.render(<StatementImport onImported={onImported} />));
      await act(async () => button("Import Statement").click());
      const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
      const file = new File(["example"], name);
      Object.defineProperty(input, "files", { value: [file] });
      await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));

      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(name);
      expect(fetchImport).not.toHaveBeenCalled();

      await act(async () => button("Import STEM statement").click());
      expect(fetchImport).toHaveBeenCalledExactlyOnceWith("/api/royalties/import-stem", {
        method: "POST",
        body: expect.any(FormData),
      });
      expect(document.querySelector('[role="alert"]')?.textContent).toBe("Check the statement format.");
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain(name);

      await act(async () => button("Import STEM statement").click());
      expect(document.querySelector('[role="status"]')?.textContent).toContain("No new rows were added.");
      expect(onImported).not.toHaveBeenCalled();
      await act(async () => button("Done").click());
      expect(onImported).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });
});
