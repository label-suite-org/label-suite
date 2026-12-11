/* @vitest-environment jsdom */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CampaignManager } from "./CampaignManager";

describe("campaign board legacy statuses", () => {
  it("groups title-case completed campaigns with canonical completed campaigns", () => {
    const base = { revision: 1, campaign_type: null, start_date: null, end_date: null, owner: null, budget_planned: null, performance_rating: null, main_platform: null, release_title: null, artist_name: null };
    const html = renderToStaticMarkup(<CampaignManager releases={[]} artists={[]} canMutate={false} nextSteps={{}} campaigns={[
      { ...base, id: "one", campaign_name: "Legacy completed", status: " Completed " },
      { ...base, id: "two", campaign_name: "Canonical completed", status: "completed" },
    ]} />);
    expect(html).not.toContain("Other");
    expect(html).not.toContain("No completed campaigns");
    expect(html).toContain("Legacy completed");
    expect(html).toContain("Canonical completed");
  });

  it("keeps card actions outside the campaign link and labels legacy types", () => {
    // Break caught: Edit/Delete dialogs rendered inside the card link, so
    // clicking a form field navigated away and discarded the edit.
    const base = { revision: 1, start_date: null, end_date: null, owner: null, budget_planned: null, performance_rating: null, main_platform: null, release_title: null, artist_name: null };
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(<CampaignManager releases={[]} artists={[]} canMutate nextSteps={{}} campaigns={[
      { ...base, id: "one", campaign_name: "Sprint", status: "planning", campaign_type: "earned_media" },
      { ...base, id: "two", campaign_name: "Paused push", status: "paused", campaign_type: "PR" },
    ]} />);
    expect(container.querySelectorAll("a button, a input, a form")).toHaveLength(0);
    expect(container.querySelector('a[href="/campaigns/one"]')?.textContent).toBe("Sprint");
    expect(container.textContent).toContain("Earned media");
    expect(container.textContent).toContain("PR");
    expect(container.textContent).toContain("Paused");
  });

  it("shows each card's status, key date and next step, with delete only behind the row menu", () => {
    const base = { revision: 1, campaign_type: null, owner: null, budget_planned: null, performance_rating: null, main_platform: null, release_title: null, artist_name: null };
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(<CampaignManager releases={[]} artists={[]} canMutate
      nextSteps={{
        new: { kind: "goal" },
        late: { kind: "task", task: { id: "task-1", title: "Send radio follow-up", nextAction: null, dueDate: "2026-11-30", overdue: true } },
      }}
      campaigns={[
        { ...base, id: "new", campaign_name: "Spring single", status: "planning", start_date: "2027-03-01", end_date: null },
        { ...base, id: "late", campaign_name: "Radio push", status: "active", start_date: "2026-10-01", end_date: "2027-01-15" },
      ]} />);
    const card = (name: string) => container.querySelector(`a[href="/campaigns/${name}"]`)!.closest("article")!;

    expect(card("new").textContent).toContain("Planning");
    expect(card("new").textContent).toContain("Start Mar 1, 2027");
    expect(card("new").textContent).toContain("Next: Set a campaign goal");
    // An open task outranks the missing goal, and an overdue one reads as a blocker.
    expect(card("late").textContent).toContain("End Jan 15, 2027");
    expect(card("late").textContent).toContain("Overdue: Send radio follow-up · due Nov 30, 2026");
    expect(card("late").textContent).not.toContain("Set a campaign goal");
    expect(card("late").querySelector('button[aria-label="Actions for Radio push"]')).not.toBeNull();
    expect([...card("late").querySelectorAll("button")].map((button) => button.textContent)).not.toContain("Delete");
  });

  it("does not prompt read-only members to set a goal they cannot edit", () => {
    const base = { revision: 1, campaign_type: null, start_date: null, end_date: null, owner: null, budget_planned: null, performance_rating: null, main_platform: null, release_title: null, artist_name: null };
    const html = renderToStaticMarkup(<CampaignManager releases={[]} artists={[]} canMutate={false} nextSteps={{ new: { kind: "goal" } }} campaigns={[
      { ...base, id: "new", campaign_name: "Spring single", status: "planning" },
    ]} />);
    expect(html).toContain("No goal yet");
    expect(html).not.toContain("Set a campaign goal");
  });
});
