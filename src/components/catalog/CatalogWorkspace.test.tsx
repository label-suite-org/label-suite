/* @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { CatalogWorkspace } from "./CatalogWorkspace";

it("opens the numbering form as a named dialog that closes on Escape and returns focus", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<CatalogWorkspace initialEntries={[]} releaseOptions={[]} canMutate />));
    const add = [...host.querySelectorAll("button")].find(item => item.textContent?.includes("Add catalog entry"))!;
    add.focus();
    await act(async () => add.click());
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    const titleId = dialog.getAttribute("aria-labelledby");
    expect(titleId && document.getElementById(titleId)?.textContent).toBe("New catalog entry");
    await act(async () => {
      dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 50));
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(add);
  } finally { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); }
});
