import { TaskPlanningFields, cleanLabels, emptyPlanningOptions, type TaskPlanningOptions } from "../ops-tasks/TaskPlanningFields";
import { useEffect, useId, useState } from "react";
import { RELEASE_TIMELINE_PHASES, type ReleaseTimelineMilestone, type ReleaseTimelineTask } from "../../server/release-timeline-core";
import { dateAtOffset } from "../../server/release-workback-core";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
export function ReleaseWorkItemForm({ kind, item, phase, releaseDate, milestones, planningOptions = emptyPlanningOptions, busy, onSave, onClose, onDirtyChange }: {
  planningOptions?: TaskPlanningOptions;
  kind: "task" | "milestone"; item?: ReleaseTimelineTask | ReleaseTimelineMilestone; phase: string;
  releaseDate: string | null; milestones: ReleaseTimelineMilestone[]; busy: boolean;
  onSave: (payload: Record<string, unknown>) => Promise<boolean>; onClose: (saved?: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const id = useId();
  const task = item && "milestoneId" in item ? item : null;
  const [planning, setPlanning] = useState({ assignee_ids: task?.assigneeIds ?? [], labels: task?.labels ?? [], dependency_ids: task?.dependencyIds ?? [] });
  const [title, setTitle] = useState(item?.title ?? "");
  const [owner, setOwner] = useState(item?.owner ?? "");
  const [status, setStatus] = useState(item?.status ?? "todo");
  const [due, setDue] = useState(item?.dueDate ?? "");
  const [relative, setRelative] = useState(task?.offsetDays != null);
  const [offset, setOffset] = useState(task?.offsetDays ?? -28);
  const [selectedPhase, setPhase] = useState(item?.phase ?? phase);
  const [milestoneId, setMilestoneId] = useState(task?.milestoneId ?? "");
  const [blocking, setBlocking] = useState(item && "isBlocking" in item ? item.isBlocking : false);
  const draft = JSON.stringify({ planning, title, owner, status, due, relative, offset, selectedPhase, milestoneId, blocking });
  const [initialDraft] = useState(draft);
  const dirty = draft !== initialDraft;
  useEffect(() => {
    onDirtyChange?.(dirty || busy);
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    if (dirty || busy) window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); onDirtyChange?.(false); };
  }, [dirty, busy, onDirtyChange]);
  const statuses = kind === "task" ? ["todo", "in_progress", "blocked", "done"] : ["todo", "in_progress", "done"];
  return <form className="border-t border-border pt-6" onSubmit={async (event) => {
    event.preventDefault();
    const timingChanged = !task || relative !== (task.offsetDays != null) || (relative ? offset !== task.offsetDays : due !== (task.dueDate ?? ""));
    const common = { owner: owner.trim() || null, status, due_date: relative && releaseDate ? (timingChanged ? dateAtOffset(releaseDate, offset) : item?.dueDate ?? null) : due || null };
    const payload = kind === "task"
      ? { ...common, ...planning, labels: cleanLabels(planning.labels), task_name: title, timeline_phase: selectedPhase || null, release_milestone_id: milestoneId || null, ...(timingChanged ? { release_offset_days: relative ? offset : null } : {}), ...(owner === (item?.owner ?? "") ? {} : { owner_contact_id: null }) }
      : { ...common, title, phase: selectedPhase, is_blocking: blocking };
    if (await onSave(payload)) onClose(true);
  }}>
    <h3 className="text-base font-semibold">{item ? "Edit" : "Add"} {kind}</h3>
    <fieldset disabled={busy} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field className="sm:col-span-2 lg:col-span-3">
        <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
        <Input id={`${id}-title`} autoFocus required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      {kind === "milestone" ? <Field>
        <FieldLabel htmlFor={`${id}-owner`}>Owner</FieldLabel>
        <Input id={`${id}-owner`} value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="Assign later" />
      </Field> : <div className="sm:col-span-2 lg:col-span-3">{owner && <p className="mb-2 text-xs text-muted-foreground">Previous owner: {owner}</p>}<TaskPlanningFields value={planning} onChange={setPlanning} options={planningOptions} taskId={task?.id} /></div>}
      <Field>
        <FieldLabel htmlFor={`${id}-status`}>Status</FieldLabel>
        <NativeSelect id={`${id}-status`} className="w-full" value={status} onChange={(event) => setStatus(event.target.value)}>{!statuses.includes(status) && <option value={status}>{status}</option>}{statuses.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-phase`}>Phase</FieldLabel>
        <NativeSelect id={`${id}-phase`} required={kind === "milestone"} disabled={!!milestoneId} className="w-full" value={selectedPhase} onChange={(event) => setPhase(event.target.value)}><option value="">No phase</option>{RELEASE_TIMELINE_PHASES.map((entry) => <option key={entry.key} value={entry.key}>{entry.label}</option>)}</NativeSelect>
      </Field>
      {kind === "task" && <Field>
        <FieldLabel htmlFor={`${id}-milestone`}>Milestone</FieldLabel>
        <NativeSelect id={`${id}-milestone`} className="w-full" value={milestoneId} onChange={(event) => { setMilestoneId(event.target.value); const parent = milestones.find((entry) => entry.id === event.target.value); if (parent) setPhase(parent.phase); }}><option value="">No milestone</option>{milestones.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</NativeSelect>
      </Field>}
      <div className="flex flex-col gap-2">
        {kind === "task" && <Field orientation="horizontal">
          <Checkbox id={`${id}-relative`} disabled={busy || (!releaseDate && !relative)} checked={relative} onCheckedChange={(checked) => setRelative(checked)} />
          <FieldLabel htmlFor={`${id}-relative`} className="font-normal">Relative to release</FieldLabel>
        </Field>}
        {relative ? <Field>
          <FieldLabel htmlFor={`${id}-offset`}>Days from release (negative = before)</FieldLabel>
          <Input id={`${id}-offset`} required type="number" min={-3650} max={3650} value={offset} onChange={(event) => setOffset(Number(event.target.value))} />
          <FieldDescription className="text-xs">{releaseDate ? dateAtOffset(releaseDate, offset) : "Set a release date or use a fixed deadline"}</FieldDescription>
        </Field> : <Field>
          <FieldLabel htmlFor={`${id}-deadline`}>Deadline</FieldLabel>
          <Input id={`${id}-deadline`} type="date" value={due} onChange={(event) => setDue(event.target.value)} />
        </Field>}
      </div>
      {kind === "milestone" && <Field orientation="horizontal" className="self-end">
        <Checkbox id={`${id}-blocking`} disabled={busy} checked={blocking} onCheckedChange={(checked) => setBlocking(checked)} />
        <FieldLabel htmlFor={`${id}-blocking`} className="font-normal">Blocks the release</FieldLabel>
      </Field>}
      <div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-3"><Button type="submit" disabled={relative && !releaseDate} className="max-md:min-h-11">{busy ? "Saving…" : "Save"}</Button><Button variant="ghost" className="max-md:min-h-11" type="button" onClick={() => onClose()}>Cancel</Button></div>
    </fieldset>
  </form>;
}
