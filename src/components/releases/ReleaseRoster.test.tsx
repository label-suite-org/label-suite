// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ReleaseRosterRow } from "../../server/releases";
import { ReleaseRoster } from "./ReleaseRoster";

it("restores release search from the URL and records changes for browser Back", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.history.replaceState(null, "", "/releases?q=Saved%20search&filter=attention&sort=title");
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ReleaseRoster releases={[]} artists={[]} canMutate={false} />));
    const search = host.querySelector<HTMLInputElement>("input")!;
    expect(search.value).toBe("Saved search");
    expect(window.location.search).toContain("filter=attention");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "Second search");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(new URLSearchParams(window.location.search).get("q")).toBe("Second search");
    await act(async () => { window.history.replaceState(null, "", "/releases?q=Restored"); window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(search.value).toBe("Restored");
    expect(window.location.search).toBe("?q=Restored");
  } finally { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); }
});

it("restores a later gallery page and searches across the complete release catalog", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const previousUrl = window.location.href;
  window.history.replaceState(null, "", "/releases?sort=title&page=2");
  const releases: ReleaseRosterRow[] = Array.from({ length: 26 }, (_, index) => ({
    id: `release-${index + 1}`,
    title: `Release ${String(index + 1).padStart(2, "0")}`,
    artist_id: null, artist_name: null, parent_release_id: null,
    format: "EP", status: "draft", delivery_status: null, release_date: null,
    upc_ean: null, cover_art_url: null, catalog_number: null, catalog_number_locked: false,
    release_ready: false, release_missing: null,
    track_count: 0, ready_track_count: 0, audio_ready_count: 0, isrc_ready_count: 0, avg_clearance: 0,
    pitch_count: 0, sent_pitch_count: 0, approved_pitch_count: 0,
    budget_item_count: 0, budget_planned: 0, budget_committed: 0, budget_paid: 0,
    missing_release_fields: [],
  }));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const displayedLinks = () => [...host.querySelectorAll('ul[aria-label="Release artwork"] a')].map(link => link.getAttribute("href"));
  try {
    await act(async () => root.render(<ReleaseRoster releases={releases} artists={[]} canMutate={false} />));
    expect(displayedLinks()).toEqual(["/releases/release-25", "/releases/release-26"]);
    const input = host.querySelector("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Release 03");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(displayedLinks()).toEqual(["/releases/release-3"]);
    expect(window.location.search).toBe("?sort=title&q=Release+03");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    window.history.replaceState(null, "", previousUrl);
    vi.unstubAllGlobals();
  }
});
