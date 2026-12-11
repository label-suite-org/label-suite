/* @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ReleaseSisensePanel from "../analytics/ReleaseSisensePanel";
import { ReleaseDataPanel, ReleaseWorkspace } from "./ReleaseWorkspace";
import { buildReleaseCockpit } from "../../server/analytics-command-center-core";
import { TrackEditorWorkspace } from "../tracks/TrackEditorWorkspace";

describe("ReleaseWorkspace", () => {
  it("keeps the Today return path through release track links and the track editor", () => {
    const props = {
      release: { id: "release-1", title: "Fixture" },
      tracks: [{ id: "track-1", release_id: "release-1", title: "Fixture track", position: 1, track_ready: false, track_missing: "Audio file" }],
      budgetItems: [], pitches: [], works: [], artists: [], cockpit: null,
      samplyReview: null, canManage: true, timeline: null, parentReleases: [],
      campaigns: [], documents: [], mediaAssets: [],
    };
    const renderRelease = (search: string) => {
      const host = document.createElement("div");
      host.innerHTML = renderToStaticMarkup(<ReleaseWorkspace {...props} initialSearch={search} />);
      return host;
    };
    for (const section of ["overview", "details", "tracks"]) {
      const host = renderRelease(`?section=${section}&returnTo=today`);
      const manage = [...host.querySelectorAll("a")].find(link => link.textContent === "Manage tracks")!;
      expect(manage.getAttribute("href")).toBe("/releases/release-1/tracks?returnTo=today");
    }
    const overview = renderRelease("?returnTo=today");
    const details = renderRelease("?section=details&returnTo=today");
    const evidence = [...details.querySelectorAll("a")].find(link => link.textContent?.includes("Evidence: Fixture track"))!;
    const evidenceUrl = new URL(evidence.href);
    expect(evidenceUrl.searchParams.get("returnTo")).toBe("today");
    expect(evidenceUrl.searchParams.get("track")).toBe("track-1");
    expect(evidenceUrl.searchParams.get("focus")).toBe("audio");
    const trackLink = [...overview.querySelectorAll("a")].find(link => link.textContent?.includes("Fixture track"))!;
    const editorUrl = new URL(trackLink.href);
    expect(editorUrl.searchParams.get("track")).toBe("track-1");
    expect(editorUrl.searchParams.get("returnTo")).toBe("today");
    const editor = document.createElement("div");
    editor.innerHTML = renderToStaticMarkup(<TrackEditorWorkspace release={props.release} tracks={props.tracks} works={[]} initialSearch={editorUrl.search} />);
    const back = [...editor.querySelectorAll("a")].find(link => link.textContent?.includes("Back to release"))!;
    const returned = renderRelease(new URL(back.href).search);
    expect(returned.querySelector('a[href="/today"]')?.textContent).toBe("Back to Today");
    expect(returned.querySelector("#release-readiness")).not.toBeNull();
  });
  it("renders section deep links before hydration", () => {
    const html = renderToStaticMarkup(<ReleaseWorkspace
      initialSearch="?section=timeline&returnTo=today&focus=upc"
      release={{ id: "release-1", title: "Fixture" }}
      tracks={[]} budgetItems={[]} pitches={[]} works={[]} artists={[]} cockpit={null} samplyReview={null} canManage={true} timeline={null} parentReleases={[]} campaigns={[]} documents={[]} mediaAssets={[]}
    />);
    expect(html).toMatch(/<a[^>]*href="[^"]*section=timeline[^"]*"[^>]*aria-current="page"/);
    expect(html).toContain("section=tracks&amp;returnTo=today#release-tracks");
    expect(html).not.toMatch(/href="[^"]*focus=upc/);
    expect(html).not.toContain("Review checks");
  });
  it("names the actual imported period and withholds stale release totals", () => {
    const cockpit = buildReleaseCockpit({ releaseId: "fixture", releaseTitle: "Fixture", artistName: null, format: null, releaseDate: null, trackCount: 0,
      dailySources: [{ date: "2026-09-05", platform: "spotify", source: "fixture", streams: 12 }], tracks: [], cities: [], playlists: [], shazams: [] });
    expect(cockpit.periods.find(period => period.key === "7d")?.label).toBe("7 days ending 2026-09-05");
    const html = renderToStaticMarkup(<ReleaseDataPanel cockpit={{ ...cockpit, dataQuality: "stale" }} hasScopedAnalytics={true} />);
    expect(html).toContain("Source data is stale");
    expect(html).toContain("2026-09-05");
    expect(html).not.toContain("Period streams");
  });
  it("keeps imported release history visible without presenting it as current totals", () => {
    const html = renderToStaticMarkup(<ReleaseWorkspace
      initialSearch="?section=analytics"
      release={{ id: "release-1", title: "Fixture" }}
      tracks={[]} budgetItems={[]} pitches={[]} works={[]} artists={[]} cockpit={null} samplyReview={null} canManage={false} timeline={null} parentReleases={[]} campaigns={[]} documents={[]} mediaAssets={[]}
      sisense={{ weeklyStreams: { points: [{ weekStart: "2026-09-01", spotifyStreams: 12, appleStreams: null }], window: { from: "2026-09-01", to: "2026-09-07" } }, topCountries: { rows: [{ country: "Denmark", streams: 12, sharePct: 100 }], totalStreams: 12, asOf: "2026-09-07" }, sourceMix: { spotify: [], apple: [], spotifyWindow: { from: "2026-09-01", to: "2026-09-07" }, appleWindow: { from: "2026-09-01", to: "2026-09-07" } }, superfanReach: { superfans: 3, cityCount: 1, asOf: "2026-09-07" } }}
    />);
    expect(html).toContain("historical figures do not establish current release totals");
    for (const title of ["Streams per week", "Top 5 countries", "Source mix", "Superfan reach"]) expect(html).toContain(title);
    expect(html).toContain("Spotify and Apple plotted separately, never summed");
    expect(html).toContain("No trustworthy release-level stream data yet");
    expect(html).not.toContain("Period streams");
    expect(html).toContain("<table");
    expect(html).toContain("Unavailable</td>");
    expect(html).toContain("Denmark</th><td>12</td><td>100.0%");
    expect(html).toContain("import freshness unavailable");
  });
  it("explains absent reporting history and missing source platforms", () => {
    const empty = renderToStaticMarkup(<ReleaseSisensePanel section={null} />);
    for (const message of ["Weekly streams history is unavailable", "Country history is unavailable", "Superfan history is unavailable", "Spotify and Apple source history is unavailable"]) expect(empty).toContain(message);
    const partial = renderToStaticMarkup(<ReleaseSisensePanel section={{ weeklyStreams: null, topCountries: null, superfanReach: null, sourceMix: { spotify: [{ source: "playlist", streams: 12, sharePct: 100 }], apple: [], spotifyWindow: { from: "2026-09-01", to: "2026-09-07" }, appleWindow: { from: null, to: null } } }} />);
    expect(partial).toContain("Apple · no dated rows · no imported source rows");
    expect(partial).toContain("100.0%");
    expect(partial).toContain("playlist");
  });
  it("focuses a correction, preserves it when departure is cancelled, and restores its trigger on close", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
    const scroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
    HTMLElement.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/releases/release-1?section=overview&returnTo=today");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const alertDialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]');
    const answer = async (name: string) => {
      await act(async () => [...alertDialog()!.querySelectorAll("button")].find(button => button.textContent === name)!.click());
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    };
    const type = (field: HTMLInputElement, value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const navigate = (url: string) => act(async () => {
      window.history.replaceState(null, "", url);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    try {
      await act(async () => root.render(<ReleaseWorkspace
        release={{ id: "release-1", title: "Fixture", upc_ean: "123" }}
        readiness={{ release: { id: "release-1", title: "Fixture", updated_at: "2026-09-27T10:00:00Z", upc_ean: "123", cover_art_url: null, release_date: null, format: null }, readiness: { isReady: false, missing: ["Cover art"] }, observed_at: "2026-09-27T10:00:00Z" }}
        tracks={[]} budgetItems={[]} pitches={[]} works={[]} artists={[]} cockpit={null} samplyReview={null} canManage={true} timeline={null} parentReleases={[]} campaigns={[]} documents={[]} mediaAssets={[]}
      />));
      await act(async () => {
        [...host.querySelectorAll("button")].find(button => button.textContent === "Review checks")!.click();
      });
      const trigger = host.querySelector<HTMLButtonElement>("#release-correct-upc")!;
      await act(async () => { trigger.focus(); trigger.click(); });
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      const input = host.querySelector<HTMLInputElement>("#release-upc-ean")!;
      expect(document.activeElement).toBe(input);
      await type(input, "789");
      const close = [...host.querySelectorAll("button")].find(button => button.textContent === "Close correction")!;
      await act(async () => close.click());
      expect(alertDialog()?.textContent).toContain("Leave this correction?");
      await answer("Keep editing");
      expect(alertDialog()).toBeNull();
      expect(input.value).toBe("789");
      expect(host.contains(input)).toBe(true);
      await act(async () => close.click());
      await answer("Discard changes");
      expect(host.contains(input)).toBe(false);
      expect(document.activeElement).toBe(host.querySelector("#release-correct-upc"));
      expect(window.location.search).toContain("returnTo=today");
      await navigate("/releases/release-1?section=details&focus=date&returnTo=today");
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      const date = host.querySelector<HTMLInputElement>("#release-date")!;
      expect(document.activeElement).toBe(date);
      await type(date, "2026-11-01");
      const draftUrl = window.location.href;
      await navigate("/releases/release-1?section=overview&returnTo=today");
      expect(window.location.href).toBe(draftUrl);
      expect(alertDialog()?.textContent).toContain("Leave this correction?");
      await answer("Keep editing");
      expect(window.location.href).toBe(draftUrl);
      expect(host.contains(date)).toBe(true);
      expect(date.value).toBe("2026-11-01");
      await act(async () => {
        [...host.querySelectorAll("button")].find(button => button.textContent === "Close correction")!.click();
      });
      await answer("Discard changes");
      expect(document.activeElement).toBe(host.querySelector("#release-correct-date"));
      await act(async () => { host.querySelector<HTMLButtonElement>("#release-correct-date")!.click(); });
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      await type(host.querySelector<HTMLInputElement>("#release-date")!, "2026-11-02");
      await navigate("/releases/release-1?section=overview&returnTo=today");
      await answer("Discard changes");
      expect(window.location.search).toBe("?section=overview&returnTo=today");
      expect(host.querySelector("#release-date")).toBeNull();
      expect(host.querySelector("#release-overview")).not.toBeNull();
    } finally {
      act(() => root.unmount()); host.remove(); vi.unstubAllGlobals();
      if (scroll) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", scroll);
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });
  it("shows release identity and the tracklist before detailed operations", () => {
    const html = renderToStaticMarkup(
      <ReleaseWorkspace
        release={{
          id: "release-1",
          title: "Issue 51 release",
          artist_name: "Demo Artist",
          release_ready: false,
          release_date: "2026-08-01",
          format: "single",
          status: "draft",
        }}
        tracks={[{ id: "track-1", release_id: "release-1", title: "First track", position: 1, track_ready: false }]}
        budgetItems={[]}
        pitches={[]}
        works={[]}
        artists={[]}
        cockpit={null}
        samplyReview={null}
        canManage={true}
        timeline={null}
        parentReleases={[]}
        campaigns={[]}
        documents={[]}
        mediaAssets={[]}
      />,
    );

    expect(html).toContain("Issue 51 release");
    expect(html).toContain("First track");
    expect(html).toContain("/releases/release-1/tracks?track=track-1");
    expect(html).not.toContain("Setup checklist");
    expect(html).not.toContain("Release workspace map");
    expect(html).not.toContain("Record authority &amp; sign-off evidence");
    expect(html).not.toContain("bg-[linear-gradient(180deg,#fff,#fafafa)]");
    expect(html).toContain("border");
    expect(html).not.toContain("bg-white");
    expect(html).toContain("focus-visible:ring-ring");
    expect(html).toContain("focus-visible:ring-offset-background");
    expect(html).toContain("group-focus-visible:opacity-100");
  });

  it("keeps release action controls off fixed dark/light-only shades", () => {
    const html = renderToStaticMarkup(
      <ReleaseWorkspace
        release={{
          id: "release-2",
          title: "Samply linked",
          artist_name: "Sample Artist",
          release_ready: true,
          release_date: "2026-07-01",
          format: "EP",
          status: "scheduled",
        }}
        tracks={[]}
        budgetItems={[]}
        pitches={[]}
        works={[]}
        artists={[]}
        cockpit={null}
        samplyReview={null}
        canManage={true}
        timeline={null}
        parentReleases={[]}
        campaigns={[]}
        documents={[]}
        mediaAssets={[]}
      />,
    );

    expect(html).toContain("Ready");
    expect(html).toContain("text-muted-foreground");
    expect(html).not.toContain("bg-neutral-900");
    expect(html).not.toContain("text-white");
  });

  it("keeps canonical authority evidence available in Details", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    window.history.replaceState(null, "", "/releases/release-3");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<ReleaseWorkspace
        release={{
          id: "release-3",
          title: "Evidence release",
          artist_name: "Evidence Artist",
          catalog_number: "TN-003",
          release_ready: false,
          release_date: "2026-08-01",
          format: "single",
          status: "draft",
        }}
        tracks={[{
          id: "track-1",
          title: "Linked track",
          release_id: "release-3",
          work_id: "work-1",
          clearance_pub: 1,
          clearance_master: 0,
        }]}
        budgetItems={[]}
        pitches={[]}
        works={[{ id: "work-1", title: "Linked work", isrc: null }]}
        artists={[]}
        cockpit={null}
        samplyReview={null}
        canManage={true}
        timeline={null}
        parentReleases={[]}
        campaigns={[]}
        documents={[]}
        mediaAssets={[]}
      />));
      expect(host.textContent).not.toContain("Record authority & sign-off evidence");
      await act(async () => { [...host.querySelectorAll("button")].find(button => button.textContent === "View details")!.click(); });
      expect(host.textContent).not.toContain("Record authority & sign-off evidence");
      await act(async () => { [...host.querySelectorAll("button")].find(button => button.textContent === "Record evidence")!.click(); });
      expect(host.textContent).toContain("Record authority & sign-off evidence");
      expect(host.textContent).toContain("Release → catalog entry");
      expect(host.textContent).toContain("Label Suite release, catalog, track, work, and rights fields are canonical");
      expect(host.textContent).toContain("Airtable may be consulted as read-only reference evidence");
    } finally {
      act(() => root.unmount()); host.remove(); vi.unstubAllGlobals();
    }
  });

  it("opens deep-linked sections at their content and offers a path from empty data", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    window.history.replaceState(null, "", "/releases/release-4?section=budget#release-budget");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    try {
      await act(async () => root.render(<ReleaseWorkspace
        release={{ id: "release-4", title: "Fixture" }}
        tracks={[]} budgetItems={[]} pitches={[]} works={[]} artists={[]} cockpit={null} samplyReview={null} canManage={true} timeline={null} parentReleases={[]} campaigns={[]} documents={[]} mediaAssets={[]}
      />));
      expect(host.querySelector("#release-budget")?.textContent).toContain("No budget items yet");
      expect(host.querySelector('a[href="/budget"]')?.textContent).toBe("Open budgets");

      await act(async () => {
        window.history.replaceState(null, "", "/releases/release-4?section=analytics#performance-data");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(host.querySelector("#performance-data")?.textContent).toContain("No trustworthy release-level stream data yet");
      expect(host.querySelector('a[href="/analytics?section=data-health"]')?.textContent).toBe("Open Data Health");
    } finally {
      act(() => root.unmount()); host.remove(); vi.unstubAllGlobals();
    }
  });
});


describe("Samply streaming", () => {
  it("plays the selected catalogue recording, switches versions, and auditions unmapped recordings without fetching a full waveform", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const fetchMock = vi.fn(async (_url: RequestInfo | URL) => Response.json({ comments: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const previousUrl = window.location.href;
    window.history.replaceState(null, "", "/releases/release-1?section=tracks");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const inventory = ["first", "second", "demo"].map((id, index) => ({
      id, trackId: null, trackTitle: null, position: null, version: `v${index + 1}`,
      remoteBoxId: id, remoteStackId: index < 2 ? "stack" : null,
      fileName: `${id}.wav`, duration: null, audioUrl: `/api/releases/release-1/samply/files/${id}/download`,
      syncStatus: "unmatched", lastSyncedAt: null,
    }));
    try {
      await act(async () => root.render(<ReleaseWorkspace
        release={{ id: "release-1", title: "Fixture" }}
        tracks={[{ id: "track", title: "Chosen recording", release_id: "release-1", work_id: "work", audio_url: inventory[0].audioUrl }]}
        budgetItems={[]} pitches={[]} works={[]} artists={[]} cockpit={null} canManage={false} timeline={null} parentReleases={[]} campaigns={[]} documents={[]} mediaAssets={[]}
        samplyReview={{ project: { id: "project", remoteProjectId: "remote", remoteProjectName: "Demos", uploadEnabled: false, primaryPlayerId: null }, player: null, fileCount: 3, lastSyncedAt: null, artworkUrl: null, inventory }}
      />));
      await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Review Chosen recording"]')!.click());
      expect(host.querySelector("audio")?.getAttribute("src")).toBe(inventory[0].audioUrl);
      await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "v2")!.click());
      expect(host.querySelector("audio")?.getAttribute("src")).toBe(inventory[1].audioUrl);
      await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent?.includes("Samply recordings (3)"))!.click());
      await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Play demo.wav"]')!.click());
      expect(host.querySelector("audio")?.getAttribute("src")).toBe(inventory[2].audioUrl);
      expect(host.querySelector("[data-review-dock]")?.textContent).toContain("demo.wav");
      expect(play).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls.every(([url]) => String(url).endsWith("/comments"))).toBe(true);
      await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Close reviewer"]')!.click());
      expect(pause).toHaveBeenCalledOnce();
      expect(host.querySelector("audio")).toBeNull();
    } finally {
      await act(async () => root.unmount()); host.remove();
      window.history.replaceState(null, "", previousUrl);
      vi.restoreAllMocks(); vi.unstubAllGlobals();
    }
  });

  it("returns focus to the control that opened the reviewer when it closes", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(0), 0));
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ comments: [] })));
    const previousUrl = window.location.href;
    window.history.replaceState(null, "", "/releases/release-1?section=tracks");
    const host = document.createElement("div"); document.body.append(host);
    const root = createRoot(host);
    const inventory = ["first", "second"].map((id, index) => ({
      id, trackId: null, trackTitle: null, position: null, version: `v${index + 1}`,
      remoteBoxId: id, remoteStackId: "stack",
      fileName: `${id}.wav`, duration: null, audioUrl: `/api/releases/release-1/samply/files/${id}/download`,
      syncStatus: "unmatched", lastSyncedAt: null,
    }));
    try {
      await act(async () => root.render(<ReleaseWorkspace
        release={{ id: "release-1", title: "Fixture" }}
        tracks={[{ id: "track", title: "Chosen recording", release_id: "release-1", work_id: "work", audio_url: inventory[0].audioUrl }]}
        budgetItems={[]} pitches={[]} works={[]} artists={[]} cockpit={null} canManage={false} timeline={null} parentReleases={[]} campaigns={[]} documents={[]} mediaAssets={[]}
        samplyReview={{ project: { id: "project", remoteProjectId: "remote", remoteProjectName: "Demos", uploadEnabled: false, primaryPlayerId: null }, player: null, fileCount: 2, lastSyncedAt: null, artworkUrl: null, inventory }}
      />));
      const review = host.querySelector<HTMLButtonElement>('[aria-label="Review Chosen recording"]')!;
      await act(async () => review.click());
      // Switching versions inside the open dock keeps the original opener as the return target.
      await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "v2")!.click());
      await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Close reviewer"]')!.click());
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      expect(host.querySelector("[data-review-dock]")).toBeNull();
      expect(document.activeElement).toBe(review);

      await act(async () => review.click());
      host.querySelector<HTMLButtonElement>('[aria-label="Pause audio"], [aria-label="Play audio"]')!.focus();
      await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
      expect(host.querySelector("[data-review-dock]")).toBeNull();
      expect(document.activeElement).toBe(review);
    } finally {
      await act(async () => root.unmount()); host.remove();
      window.history.replaceState(null, "", previousUrl);
      vi.restoreAllMocks(); vi.unstubAllGlobals();
    }
  });
});
