import { CheckList, emptyPlanningOptions, type TaskPlanningOptions } from "../ops-tasks/TaskPlanningFields";
import { useId, useState } from "react";
import { dateAtOffset, normalizedTitle, WORKBACK_CHECKLIST } from "../../server/release-workback-core";
import type { ReleaseTimelineTask } from "../../server/release-timeline-core";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
export function ReleaseWorkbackBuilder({ releaseDate, today, tasks, planningOptions = emptyPlanningOptions, busy, onApply, onClose }: {
  planningOptions?: TaskPlanningOptions;
  releaseDate: string; today: string; tasks: ReleaseTimelineTask[]; busy: boolean;
  onApply: (items: { key: string; title: string; phase: string; owner: string | null; assigneeIds: string[]; dueDate: string; offsetDays: number | null }[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const id = useId();
  const [items, setItems] = useState(() => WORKBACK_CHECKLIST.map((item) => ({ ...item, selected: true, owner: "", assigneeIds: [] as string[], relative: true, dueDate: dateAtOffset(releaseDate, item.offsetDays) })));
  const existing = (item: typeof items[number]) => tasks.some((task) => task.workbackKey === item.key || normalizedTitle(task.title) === normalizedTitle(item.title) || normalizedTitle(task.title) === normalizedTitle(WORKBACK_CHECKLIST.find((entry) => entry.key === item.key)!.title));
  const selected = items.filter((item) => item.selected && !existing(item));
  return <form className="space-y-4 border-t border-border pt-6" onSubmit={async (event) => {
    event.preventDefault();
    if (await onApply(selected.map((item) => ({ key: item.key, title: item.title, phase: item.phase, owner: item.owner || null, assigneeIds: item.assigneeIds, dueDate: item.relative ? dateAtOffset(releaseDate, item.offsetDays) : item.dueDate, offsetDays: item.relative ? item.offsetDays : null })))) onClose();
  }}>
    <div>
      <h3 className="text-base font-semibold">Add suggested tasks</h3>
      <p className="mt-1 text-sm text-muted-foreground">Suggested starting points. Adjust these to your release and distributor requirements. Existing matching tasks will be kept.</p>
    </div>
    <fieldset disabled={busy}>
      <ul className="divide-y divide-border border-y border-border">
        {items.map((item, index) => {
          const reuse = existing(item);
          const due = item.relative ? dateAtOffset(releaseDate, item.offsetDays) : item.dueDate;
          const change = (patch: Partial<typeof item>) => setItems((rows) => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
          const rowId = `${id}-${item.key}`;
          return <li key={item.key} className="grid gap-3 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-2">
              <Field orientation="horizontal">
                <Checkbox id={`${rowId}-selected`} checked={item.selected && !reuse} disabled={busy || reuse} onCheckedChange={(checked) => change({ selected: checked })} />
                <FieldLabel htmlFor={`${rowId}-selected`}>{WORKBACK_CHECKLIST[index].title}{reuse && <span className="font-normal text-muted-foreground"> · Already planned</span>}</FieldLabel>
              </Field>
              {!reuse && <Input aria-label={`Task title: ${WORKBACK_CHECKLIST[index].title}`} required={item.selected} value={item.title} onChange={(event) => change({ title: event.target.value })} />}
            </div>
            {!reuse && <><CheckList title="Assignees" choices={planningOptions.members} selected={item.assigneeIds} onChange={(ids) => change({ assigneeIds: ids })} />
            <div className="space-y-2">
              <Field orientation="horizontal">
                <Checkbox id={`${rowId}-relative`} disabled={busy} checked={item.relative} onCheckedChange={(checked) => change({ relative: checked, dueDate: due })} />
                <FieldLabel htmlFor={`${rowId}-relative`} className="font-normal">Relative to release</FieldLabel>
              </Field>
              {item.relative ? <Field>
                <FieldLabel htmlFor={`${rowId}-offset`}>Days from release (negative = before)</FieldLabel>
                <Input id={`${rowId}-offset`} type="number" min={-3650} max={3650} required value={item.offsetDays} onChange={(event) => change({ offsetDays: Number(event.target.value) })} />
              </Field> : <Field>
                <FieldLabel htmlFor={`${rowId}-deadline`}>Fixed deadline</FieldLabel>
                <Input id={`${rowId}-deadline`} type="date" required={item.selected} value={item.dueDate} onChange={(event) => change({ dueDate: event.target.value })} />
              </Field>}
              <FieldDescription className={`text-xs ${due < today ? "text-destructive" : ""}`}>{due}{due < today ? " · Already past — review deadline" : ""}</FieldDescription>
            </div></>}
          </li>;
        })}
      </ul>
      <div className="mt-4 flex flex-wrap gap-3"><Button type="submit" className="max-md:min-h-11" disabled={!selected.length}>Add {selected.length} tasks</Button><Button variant="ghost" type="button" className="max-md:min-h-11" onClick={onClose}>Cancel</Button></div>
    </fieldset>
  </form>;
}
