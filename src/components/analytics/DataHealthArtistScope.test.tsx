/* @vitest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import DataHealthArtistScope from "./DataHealthArtistScope";

const artists = [{ id: "artist-a", name: "True Blue" }, { id: "artist-b", name: "Fountain" }];

function stubLocation(search: string) {
  const location = {
    href: `http://localhost/analytics${search}`,
    assign: (url: string) => { location.href = url; },
  } as unknown as Location;
  vi.stubGlobal("location", location);
  return location;
}

async function choose(search: string, selectedArtistId: string | undefined, optionText: string) {
  const location = stubLocation(search);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<DataHealthArtistScope artists={artists} selectedArtistId={selectedArtistId} />));
  await act(async () => container.querySelector("#data-health-artist-scope")?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const option = [...document.body.querySelectorAll('[role="option"]')].find((item) => item.textContent?.trim() === optionText);
  if (!option) throw new Error(`Missing option: ${optionText}`);
  await act(async () => {
    option.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    option.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  await act(async () => root.unmount());
  return location.href;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

it("opens Data Health for the chosen artist, keeping scope and clearing the release", async () => {
  expect(await choose("?section=data-health&period=30d&release=release-a&platform=spotify", undefined, "Fountain"))
    .toBe("/analytics?section=data-health&period=30d&platform=spotify&artist=artist-b");
});

it("clears the artist scope from Data Health", async () => {
  expect(await choose("?artist=artist-a&section=data-health", "artist-a", "All artists"))
    .toBe("/analytics?section=data-health");
});
