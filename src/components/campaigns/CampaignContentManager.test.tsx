/* @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import CampaignContentManager from "./CampaignContentManager";

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

test("shows loading rather than an error before content context is fetched", () => {
  const html = renderToStaticMarkup(<CampaignContentManager campaignId="campaign-1" canMutate={false} />);

  expect(html).toContain("Loading reviewed template context");
  expect(html).not.toContain("Unable to load campaign content context");
});

test("asks before a tab switch discards an unsaved template selection", async () => {
  // Break caught: campaign tabs are full page loads, so a chosen but unsaved
  // template vanished silently when the user opened Overview or Outreach.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    campaign: { id: "campaign-1", campaign_name: "Sprint", linked_release_id: null, linked_artist_id: null },
    templates: [{ id: "t1", name: "Press note", subject: "", body: "", is_default: null, review_status: "reviewed", source_version: 1, current_version: 1 }],
    selection: null,
    source_options: { documents: [], media_assets: [] },
  })));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<CampaignContentManager campaignId="campaign-1" canMutate />));
  const leave = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  expect(leave()).toBe(false);
  const select = container.querySelector<HTMLSelectElement>("#campaign-content-template")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "t1");
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(leave()).toBe(true);

  await act(async () => root.unmount());
  expect(leave()).toBe(false);
});

test("offers to save a template choice only once a template is selected", async () => {
  // Break caught: the save control was enabled with "No template selected",
  // which silently cleared the campaign's content sources; ticking a source
  // then also raised the leave warning for a change that could not be saved.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    campaign: { id: "campaign-1", campaign_name: "Sprint", linked_release_id: null, linked_artist_id: null },
    templates: [{ id: "t1", name: "Press note", subject: "", body: "", is_default: null, review_status: "reviewed", source_version: 1, current_version: 1 }],
    selection: null,
    source_options: { documents: [{ id: "d1", name: "Press kit" }], media_assets: [] },
  })));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<CampaignContentManager campaignId="campaign-1" canMutate />));
  const save = () => [...container.querySelectorAll("button")].find((button) => button.textContent === "Save template choice")!;
  const leave = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  expect(save().disabled).toBe(true);
  expect(container.textContent).toContain("Choose a template to save it for this campaign.");
  await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  expect(leave()).toBe(false);
  const select = container.querySelector<HTMLSelectElement>("#campaign-content-template")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "t1");
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(save().disabled).toBe(false);
  expect(leave()).toBe(true);

  await act(async () => root.unmount());
});
