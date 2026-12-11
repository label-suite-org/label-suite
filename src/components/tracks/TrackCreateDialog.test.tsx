/* @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { TrackCreateDialog } from "./TrackCreateDialog";

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });

it("opens a titled track dialog and returns focus to Add track after Cancel or Escape", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<TrackCreateDialog releaseId="release-1" works={[]} />));
    const trigger = host.querySelector("button")!;
    expect(trigger.textContent).toBe("Add track");
    for (const dismiss of ["Cancel", "Escape"] as const) {
      await act(async () => { trigger.focus(); trigger.click(); });
      await settle();
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("New track");
      expect(dialog.contains(document.activeElement)).toBe(true);
      if (dismiss === "Cancel") await act(async () => [...dialog.querySelectorAll("button")].find(button => button.textContent === "Cancel")!.click());
      else await act(async () => (document.activeElement ?? dialog).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      await settle();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    }
  } finally {
    await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals();
  }
});

it("keeps the draft and reports a failed create without closing", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "Track title already used" }) });
  vi.stubGlobal("fetch", fetch);
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<TrackCreateDialog releaseId="release-1" works={[]} />));
    await act(async () => host.querySelector("button")!.click());
    await settle();
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const title = dialog.querySelector<HTMLInputElement>("input[required]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, "New song");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => dialog.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ title: "New song", release_id: "release-1", position: null, version: "Main", audio_url: null, auto_isrc: true });
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe("Track title already used");
    expect(title.value).toBe("New song");
    expect(document.querySelector('[role="dialog"]')).toBe(dialog);
  } finally {
    await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals();
  }
});
