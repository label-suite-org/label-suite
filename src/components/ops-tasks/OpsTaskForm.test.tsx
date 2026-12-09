// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OpsTaskForm } from "./OpsTaskForm";
import { OpsTaskManager } from "./OpsTaskManager";

let root: Root;
let container: HTMLDivElement;
const options = { artists: [], releases: [], campaigns: [], contacts: [], projects: [], events: [] };
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const button = (text: string) => Array.from(container.querySelectorAll("button")).find((item) => item.textContent === text)!;
const statusControl = () => container.querySelector<HTMLElement>('[aria-label="Status for Arrange rehearsal"]')!;
async function chooseStatus(label: string) {
  await act(async () => statusControl().dispatchEvent(new MouseEvent("click", { bubbles: true })));
  const option = Array.from(document.body.querySelectorAll('[role="option"]')).find((item) => item.textContent === label)!;
  await act(async () => {
    option.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    option.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
}
const alertDialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]');
async function answer(name: string) {
  await act(async () => Array.from(alertDialog()!.querySelectorAll("button")).find((item) => item.textContent === name)!.click());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
}

it("keeps the submitted draft and original revision on conflict until the user chooses to reload", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ error: "Task changed before this action could be saved" }, { status: 409 }));
  vi.stubGlobal("fetch", fetch);
  const initial = { id: "task", revision: 4, task_name: "Arrange rehearsal", notes: "Saved note", status: "todo" };
  await act(async () => root.render(<OpsTaskForm {...options} initial={initial} onClose={() => undefined} />));
  const notes = container.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(notes, "My unsaved draft");
    notes.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // A parent refresh must not associate the old draft with a newer revision.
  await act(async () => root.render(<OpsTaskForm {...options} initial={{ ...initial, revision: 5 }} onClose={() => undefined} />));
  await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ id: "task", expected_revision: 4, notes: "My unsaved draft" });
  expect(notes.value).toBe("My unsaved draft");
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("have not been saved");
  expect(button("Save Changes").disabled).toBe(true);
  await act(async () => { button("Reload latest task").focus(); button("Reload latest task").click(); });
  expect(alertDialog()?.textContent).toContain("Reload the latest task?");
  expect(alertDialog()?.textContent).toContain("unsaved edits will be discarded");
  await answer("Keep editing");
  expect(alertDialog()).toBeNull();
  expect(document.activeElement).toBe(button("Reload latest task"));
  expect(notes.value).toBe("My unsaved draft");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("uses the acknowledged revision for each successive quick status change", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ok: true, revision: 5 })).mockResolvedValueOnce(Response.json({ ok: true, revision: 6 }));
  vi.stubGlobal("fetch", fetch);
  await act(async () => root.render(<OpsTaskManager {...options} initialTasks={[{ id: "task", revision: 4, task_name: "Arrange rehearsal", status: "todo" }]} />));
  await chooseStatus("Done");
  await chooseStatus("In Progress");
  expect(fetch.mock.calls.map((call) => JSON.parse(call[1].body))).toEqual([
    { id: "task", status: "done", expected_revision: 4 },
    { id: "task", status: "in_progress", expected_revision: 5 },
  ]);
});

it("does not show a quick status change as saved when the task has changed elsewhere", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "Task changed" }, { status: 409 })));
  await act(async () => root.render(<OpsTaskManager {...options} initialTasks={[{ id: "task", revision: 4, task_name: "Arrange rehearsal", status: "todo" }]} />));
  await chooseStatus("Done");
  expect(statusControl().hasAttribute("disabled") || statusControl().getAttribute("aria-disabled") === "true").toBe(true);
  await act(async () => button("Reload latest tasks").click());
  expect(alertDialog()?.textContent).toContain("Reload the latest tasks?");
  await answer("Keep editing");
  expect(alertDialog()).toBeNull();
  expect(button("Reload latest tasks")).toBeTruthy();
});

it("deletes a task only after confirming in a dialog that names it", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetch);
  await act(async () => root.render(<OpsTaskManager {...options} initialTasks={[{ id: "task", revision: 4, task_name: "Arrange rehearsal", status: "todo" }]} />));
  const openDelete = async () => {
    await act(async () => container.querySelector<HTMLElement>('[aria-label="Actions for Arrange rehearsal"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const item = Array.from(document.body.querySelectorAll('[role="menuitem"]')).find((entry) => entry.textContent === "Delete")!;
    await act(async () => item.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })));
  };
  const dialogButton = (text: string) => Array.from(document.body.querySelectorAll('[role="alertdialog"] button')).find((entry) => entry.textContent === text) as HTMLButtonElement;
  await openDelete();
  expect(document.body.querySelector('[role="alertdialog"]')?.textContent).toContain("Delete “Arrange rehearsal”?");
  await act(async () => dialogButton("Keep task").click());
  expect(fetch).not.toHaveBeenCalled();
  await openDelete();
  await act(async () => dialogButton("Delete task").click());
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ id: "task" });
  expect(fetch.mock.calls[0][1].method).toBe("DELETE");
  expect(container.textContent).not.toContain("Arrange rehearsal");
});

it("shows event dates in the event options as short dates, not ISO strings", async () => {
  await act(async () => root.render(
    <OpsTaskForm
      {...options}
      events={[{ id: "event-1", title: "Fountain premiere", start_date: "2026-05-01" }, { id: "event-2", title: "No date yet", start_date: null }]}
      onClose={() => undefined}
    />,
  ));
  const eventLabel = Array.from(container.querySelectorAll("label")).find((label) => label.textContent === "Event")!;
  const select = document.getElementById(eventLabel.htmlFor) as HTMLSelectElement;
  const labels = Array.from(select.options).map((option) => option.textContent);
  expect(labels).toContain("Fountain premiere (May 1, 2026)");
  expect(labels).toContain("No date yet");
  expect(labels.join(" ")).not.toMatch(/2026-05-01/);
});
