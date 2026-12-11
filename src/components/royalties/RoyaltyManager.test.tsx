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
            workspaceCurrency="DKK"
          />,
        );
      });

      expect(container.textContent).toContain("EUR\u00a09,007,199,254,740,993.12");
      expect(container.textContent).toContain("USD\u00a02.00");
      expect(container.textContent).toContain("EUR\u00a00.25");
      expect(container.textContent).not.toContain("$9,007,199,254,740,993");
      expect(container.textContent).toContain("not converted to the workspace currency (DKK)");
      expect(container.textContent).toContain("Earnings imported · statements not calculated");
      expect(container.textContent).not.toContain("Ready to prepare payout");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("leads from unmatched ledger earnings to the recordings that need attribution", async () => {
    // Break caught: Data Quality reported every check OK while ledger rows
    // were unmatched, leaving no path from the Overview count to the cause.
    const pipeline = {
      earnings: { rowCount: 10, matchedCount: 7, unmatchedCount: 3, netAmount: "5" },
      imports: [],
      statements: { count: 0, openCount: 0, closingBalance: "0" },
      payouts: { count: 0, recordedAmount: "0", outstandingAmount: "0" },
      balances: [],
      earningTotals: [],
      postedTotals: [],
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
            unmatchedEarnings={[{ isrc: "FR59R2456850", trackTitle: "Truest Of Blues", artistName: "True Blue", currency: "USD", rowCount: 3, firstPeriod: "2025-09", lastPeriod: "2026-02", netAmount: "1194.39443880" }]}
            artists={[]}
            releases={[]}
            canMutate={false}
          />,
        );
      });

      const review = [...container.querySelectorAll("button")].find((button) => button.textContent === "Review 3 unmatched")!;
      await act(async () => review.click());

      expect(container.textContent).toContain("3 of 10 ledger rows unmatched");
      const table = container.querySelector('[aria-label="Unmatched recordings"]')!;
      expect(table.textContent).toContain("FR59R2456850");
      expect(table.textContent).toContain("2025-09 – 2026-02");
      expect(table.textContent).toContain("USD\u00a01,194.39");
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  });

  it("shows Reporting rows as unavailable, not zero, when only the earnings ledger has rows", async () => {
    // Break caught: Reporting rows rendered $0.00 totals beside a ledger
    // holding thousands of rows, implying the label earned nothing.
    const pipeline = {
      earnings: { rowCount: 28096, matchedCount: 26263, unmatchedCount: 1833, netAmount: "5627.67" },
      imports: [{ id: "import-1" }],
      statements: { count: 0, openCount: 0, closingBalance: "0" },
      payouts: { count: 0, recordedAmount: "0", outstandingAmount: "0" },
      balances: [],
      earningTotals: [{ currency: "USD", amount: "5627.67" }],
      postedTotals: [],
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
            initialSearch="?tab=track-revenue"
          />,
        );
      });

      const panel = container.querySelector('[role="tabpanel"]')!;
      expect(panel.textContent).toContain("No statement reporting rows");
      expect(panel.textContent).toContain("The earnings ledger holds 28,096 rows");
      expect(panel.textContent).not.toMatch(/0\.00/);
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
