/* @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { useConfirm } from "./ConfirmDialog";

let host: HTMLDivElement;
let root: Root;
let answers: boolean[];

function Harness() {
  const [confirm, dialog] = useConfirm();
  return <>
    <button type="button" onClick={async () => { answers.push(await confirm({ title: "Delete this document?", description: "It is removed for everyone.", confirmLabel: "Delete document", destructive: true })); }}>Ask</button>
    {dialog}
  </>;
}

const alertDialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]');
const button = (scope: ParentNode, name: string) => [...scope.querySelectorAll("button")].find((item) => item.textContent === name)!;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function ask() {
  const trigger = button(host, "Ask");
  await act(async () => { trigger.focus(); trigger.click(); });
  await settle();
  return trigger;
}

beforeEach(async () => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  answers = [];
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<Harness />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("names the action, marks it destructive and resolves true when it is chosen", async () => {
  const trigger = await ask();
  const dialog = alertDialog()!;
  expect(dialog.textContent).toContain("Delete this document?");
  expect(dialog.textContent).toContain("It is removed for everyone.");
  const action = button(dialog, "Delete document");
  expect(action.className).toContain("text-destructive");
  await act(async () => action.click());
  await settle();
  expect(answers).toEqual([true]);
  expect(alertDialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("resolves false on Cancel and returns focus to the trigger", async () => {
  const trigger = await ask();
  await act(async () => button(alertDialog()!, "Cancel").click());
  await settle();
  expect(answers).toEqual([false]);
  expect(alertDialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("resolves false on Escape and returns focus to the trigger", async () => {
  const trigger = await ask();
  await act(async () => { (document.activeElement ?? alertDialog()!).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  await settle();
  expect(answers).toEqual([false]);
  expect(alertDialog()).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("resolves an earlier question false when a newer one replaces it, and a pending one false on unmount", async () => {
  await ask();
  await act(async () => button(host, "Ask").click());
  await settle();
  expect(answers).toEqual([false]);
  expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
  await act(async () => root.unmount());
  expect(answers).toEqual([false, false]);
  root = createRoot(host);
});
