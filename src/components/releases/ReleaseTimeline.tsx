import { ReleaseCalendar } from "./ReleaseCalendar";
import { TaskLabels, emptyPlanningOptions } from "../ops-tasks/TaskPlanningFields";
import { Check, Plus } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { openStatus, type ReleaseTimeline as ReleaseTimelineData, type ReleaseTimelineMilestone, type ReleaseTimelineTask } from "../../server/release-timeline-core";
import { daysBetween, reschedulePreview, workBucket } from "../../server/release-workback-core";
import { ReleaseWorkbackBuilder } from "./ReleaseWorkbackBuilder";
import { ReleaseWorkItemForm } from "./ReleaseWorkItemForm";
import { formatUtcDate } from "../../lib/utc-format";

import { NativeSelect } from "@/components/ui/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { useConfirm } from "@/components/ConfirmDialog";
type Props = { releaseId: string; canManage: boolean; timeline: ReleaseTimelineData | null; initialTaskId?: string | null; returnToToday?: boolean; onDirtyChange?: (dirty: boolean) => void; timeZone?: string };
type WorkItem = (ReleaseTimelineMilestone & { kind: "milestone" }) | (ReleaseTimelineTask & { kind: "task" });
const buckets = ["Overdue", "Next 7 days", "Upcoming", "Unscheduled", "Done"] as const;
const money = (amount: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
const healthLabel = { blocked: "Blocked", attention: "Needs attention", complete: "Complete", on_track: "On track", not_started: "No work planned" };

export function ReleaseTimeline({ releaseId, canManage, timeline: initialTimeline, initialTaskId, returnToToday = false, onDirtyChange, timeZone }: Props) {
  const [timeline, setTimeline] = useState(initialTimeline);
  const [view, setView] = useState("Schedule");
  const fieldId = useId();
  const [label, setLabel] = useState("");
  const [phase, setPhase] = useState("");
  const [owner, setOwner] = useState("");
  const [filter, setFilter] = useState("Open");
  const [editor, setEditor] = useState<{ kind: "task" | "milestone"; item?: WorkItem } | null>(null);
  const [builder, setBuilder] = useState(false);
  const [showReschedule, setShowReschedule] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [taskConflict, setTaskConflict] = useState(false);
  const editorDirty = useRef(false);
  const onEditorDirty = useCallback((dirty: boolean) => { editorDirty.current = dirty; onDirtyChange?.(dirty); }, [onDirtyChange]);
  const [confirm, dialog] = useConfirm();
  const confirmDeparture = () => confirm({ title: "Discard unsaved schedule edits?", confirmLabel: "Discard changes", cancelLabel: "Keep editing", destructive: true });

  const [refreshing, setRefreshing] = useState(true);
  const [refreshError, setRefreshError] = useState("");
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true); setRefreshError("");
    void (async () => {
      try {
        const response = await fetch(`/api/release-milestones?release_id=${encodeURIComponent(releaseId)}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Could not refresh the release schedule. Try again before making changes.");
        const current = await response.json();
        if (!controller.signal.aborted) {
          setTimeline(current);
          if (initialTaskId) {
            const selected = [...current.phases.flatMap((entry: ReleaseTimelineData["phases"][number]) => entry.tasks), ...(current.unphasedTasks ?? [])].find((task: ReleaseTimelineTask) => task.id === initialTaskId);
            if (selected && canManage) setEditor({ kind: "task", item: { ...selected, kind: "task" } });
            else setNotice(selected ? `Selected task: ${selected.title}. You have read-only access.` : "This task is no longer linked to this release. Review the current schedule or return to Today.");
          }
        }
      } catch (cause) {
        if (!controller.signal.aborted) setRefreshError(cause instanceof Error ? cause.message : "Could not refresh the release schedule.");
      } finally {
        if (!controller.signal.aborted) setRefreshing(false);
      }
    })();
    return () => controller.abort();
  }, [releaseId, refreshAttempt, initialTaskId, canManage]);

  if (refreshing || refreshError || !timeline) return <section className="space-y-3" aria-label="Release schedule"><h2 className="text-lg font-semibold tracking-tight">Release schedule</h2><p role={refreshError ? "alert" : "status"} className="text-sm text-muted-foreground">{refreshing ? "Refreshing release schedule…" : refreshError || "Schedule data is unavailable."}</p>{!refreshing && <Button type="button" className="max-md:min-h-11" onClick={() => setRefreshAttempt((attempt) => attempt + 1)}>Retry</Button>}</section>;

  const tasks = [...timeline.phases.flatMap((entry) => entry.tasks), ...(timeline.unphasedTasks ?? [])];
  const milestones = timeline.phases.flatMap((entry) => entry.milestones);
  const items: WorkItem[] = [...tasks.map((item) => ({ ...item, kind: "task" as const })), ...milestones.map((item) => ({ ...item, kind: "milestone" as const }))];
  const options = timeline.planningOptions ?? emptyPlanningOptions;
  const knownTasks = [...options.tasks.filter((task) => !tasks.some((item) => item.id === task.id)), ...tasks.map((task) => ({ id: task.id, title: task.title, status: task.status, dueDate: task.dueDate, dependencyIds: task.dependencyIds ?? [], labels: task.labels ?? [] }))];
  const waiting = (item: WorkItem) => item.kind === "task" ? knownTasks.filter((task) => item.dependencyIds?.includes(task.id) && openStatus(task.status)) : [];
  const boardStatus = (item: WorkItem) => openStatus(item.status) ? waiting(item).length || item.status.toLowerCase() === "blocked" ? "blocked" : item.status.toLowerCase() === "in_progress" ? "in_progress" : "todo" : "done";
  const assigned = (item: WorkItem) => item.kind === "task" && item.assigneeIds?.length ? item.assigneeIds.map((id) => options.members.find((member) => member.id === id)?.name ?? "Former member").join(", ") : item.owner;
  const open = items.filter((item) => item.kind === "task" && openStatus(item.status));
  const pending = reschedulePreview(tasks, timeline.releaseDate);
  const visible = items.filter((item) => (!phase || (phase === "unphased" ? !item.phase : item.phase === phase))
    && (!owner || (owner === "unassigned" ? !assigned(item)?.trim() : item.kind === "task" && item.assigneeIds?.includes(owner) || item.owner === owner))
    && (!label || item.kind === "task" && item.labels?.includes(label))
    && (filter === "All" || (filter === "Open" ? openStatus(item.status) : filter === "Blocked" ? boardStatus(item) === "blocked" : workBucket(item, timeline.today) === filter)))
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.title.localeCompare(b.title));
  const phaseDetail = timeline.phases.find((entry) => entry.key === phase);
  const completedTasks = tasks.filter((task) => !openStatus(task.status)).length;

  const mutate = async (url: string, method: string, payload: unknown) => {
    if (busy || taskConflict) return false;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) {
        if (url === "/api/ops-tasks" && response.status === 409) setTaskConflict(true);
        throw new Error(body.error || "Could not save your change.");
      }
      if (body.timeline) setTimeline(body.timeline);
      else {
        const refresh = await fetch(`/api/release-milestones?release_id=${encodeURIComponent(releaseId)}`);
        if (!refresh.ok) throw new Error("Change saved, but the overview could not refresh. Refresh before making more changes.");
        setTimeline(await refresh.json());
      }
      setNotice(body.created == null ? "Saved" : `${body.created} tasks added · ${body.reused} existing tasks kept${body.rescheduled ? ` · ${body.rescheduled} deadlines moved` : ""}`);
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save your change."); return false; }
    finally { setBusy(false); }
  };
  const edit = async (kind: "task" | "milestone", item?: WorkItem) => { if (editorDirty.current && !(await confirmDeparture())) return; setEditor({ kind, item }); setBuilder(false); setError(""); };
  const closeEditor = async (saved = false) => { if (!saved && editorDirty.current && !(await confirmDeparture())) return; setEditor(null); onEditorDirty(false); };
  const renderItem = (item: WorkItem) => {
          const done = !openStatus(item.status);
          const parent = item.kind === "task" ? milestones.find((entry) => entry.id === item.milestoneId) : null;
          const unfinished = item.kind === "milestone" ? tasks.filter((task) => task.milestoneId === item.id && openStatus(task.status)).length : 0;
          return <li key={`${item.kind}-${item.id}`} id={`task-${item.id}`} className="flex items-start gap-3 px-2 py-3">
            <Button variant="outline" disabled={!canManage || busy || taskConflict} type="button" aria-label={`${done ? "Reopen" : "Complete"} ${item.title}`} title={unfinished ? `${unfinished} linked tasks still open; signing off remains your decision` : undefined} onClick={() => void mutate(item.kind === "task" ? "/api/ops-tasks" : "/api/release-milestones", "PUT", { id: item.id, status: done ? "todo" : "done", ...(item.kind === "task" ? { expected_revision: item.revision } : {}) })} className={`grid size-6 shrink-0 place-items-center p-0 ${done ? "border-success-foreground bg-success-foreground text-background hover:bg-success-foreground/90 hover:text-background" : "border-muted-foreground"}`}>{done && <Check className="size-4" aria-hidden="true" />}</Button>
            <div className={`grid min-w-0 flex-1 gap-2 ${view === "Board" ? "" : "sm:grid-cols-[minmax(0,1fr)_auto]"}`}>
              <div><p className={`break-words text-sm font-medium ${done ? "text-muted-foreground line-through" : ""}`}>{item.title}{item.kind === "milestone" && <span className="ml-2 text-xs text-muted-foreground">Milestone{item.isBlocking ? " · Blocks release" : ""}</span>}</p>
                <p className="mt-1 text-xs text-muted-foreground">{timeline.phases.find((entry) => entry.key === item.phase)?.label ?? "No phase"}{parent ? ` · ${parent.title}` : ""}{unfinished ? ` · ${unfinished} linked tasks still open` : ""}</p>
                <p className="mt-1 text-xs">{assigned(item) || "Unassigned"} · {boardStatus(item).replaceAll("_", " ")}</p>
                {item.kind === "task" && <div className="mt-2 space-y-1"><TaskLabels labels={item.labels ?? []} />
                  {knownTasks.filter((entry) => item.dependencyIds?.includes(entry.id)).map((entry) => <p key={entry.id} className={`text-xs ${openStatus(entry.status) ? "text-warning-foreground" : "text-muted-foreground"}`}>{openStatus(entry.status) ? "Waiting on: " : "Completed prerequisite: "}<a className="underline" href={`/ops-tasks?task=${encodeURIComponent(entry.id)}`}>{entry.title}</a>{entry.dueDate && item.dueDate && entry.dueDate > item.dueDate ? " · Due after this task" : ""}</p>)}
                  {knownTasks.filter((entry) => entry.dependencyIds.includes(item.id)).map((entry) => <p key={entry.id} className="text-xs text-muted-foreground">Blocks: <a className="underline" href={`/ops-tasks?task=${encodeURIComponent(entry.id)}`}>{entry.title}</a></p>)}
                </div>}
              </div>
              <div className="text-xs sm:text-right"><p className={workBucket(item, timeline.today) === "Overdue" ? "font-medium text-destructive" : ""}>{item.dueDate ? formatUtcDate(item.dueDate) ?? item.dueDate : "No deadline"}{item.dueDate && timeline.releaseDate ? ` · ${daysBetween(timeline.releaseDate, item.dueDate) > 0 ? "+" : ""}${daysBetween(timeline.releaseDate, item.dueDate)}d from release` : ""}</p>{item.kind === "task" && item.offsetDays != null && <p className="mt-1 text-muted-foreground">Relative deadline</p>}{canManage && <Button variant="link" disabled={busy || taskConflict} type="button" className="min-h-8 px-0 underline max-md:min-h-11" aria-label={`Edit ${item.title}`} onClick={() => edit(item.kind, item)}>Edit</Button>}</div>
            </div>
          </li>;
  };
  return <section className="space-y-6" aria-label="Release schedule">
    {dialog}
    {returnToToday && <a className="inline-block text-sm underline" href="/today#today-tasks">← Back to Today</a>}
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold tracking-tight">Release schedule</h2><p className="mt-1 text-sm text-muted-foreground">{timeline.releaseDate ? `${formatUtcDate(timeline.releaseDate) ?? timeline.releaseDate} · ${daysBetween(timeline.today, timeline.releaseDate) >= 0 ? `${daysBetween(timeline.today, timeline.releaseDate)} days to release` : `${-daysBetween(timeline.today, timeline.releaseDate)} days since release`}` : "Set a release date to plan backwards."}</p></div>
      <div className="flex flex-wrap gap-2"><a className={buttonVariants({ variant: "ghost", className: "max-md:min-h-11" })} href="/ops-tasks">All tasks</a>{canManage && <Button variant="outline" disabled={busy || taskConflict || !timeline.releaseDate} className="max-md:min-h-11" type="button" onClick={async () => { if (editorDirty.current && !(await confirmDeparture())) return; setBuilder(!builder); setEditor(null); }}>Add suggested tasks</Button>}</div>
    </header>
    <ReleaseCalendar releaseId={releaseId} canManage={canManage} timeZone={timeZone} />
    <section aria-label="Release dates and milestones" className="overflow-x-auto">
      <h3 className="text-base font-semibold">Release dates & milestones</h3>
      <table className="mt-3 w-full text-left text-sm"><thead className="border-b border-border text-xs text-muted-foreground"><tr><th scope="col" className="py-2 pr-3 font-medium">Event</th><th scope="col" className="py-2 pr-3 font-medium">Date</th><th scope="col" className="py-2 font-medium">Tasks complete</th></tr></thead><tbody className="divide-y divide-border border-b border-border">
        {[{ id: "release", title: "Release day", date: timeline.releaseDate, href: null }, ...timeline.phases.flatMap((entry) => entry.childReleases).map((child) => ({ id: child.id, title: child.title, date: child.releaseDate, href: `/releases/${child.id}` })), ...milestones.map((milestone) => ({ id: milestone.id, title: milestone.title, date: milestone.dueDate, href: null }))].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999")).map((event) => {
          const linked = tasks.filter((task) => task.milestoneId === event.id);
          return <tr key={event.id}><td className="py-2 pr-3">{event.href ? <a className="underline" href={event.href}>{event.title}</a> : event.title}</td><td className="whitespace-nowrap py-2 pr-3">{event.date ? formatUtcDate(event.date) ?? event.date : "Not scheduled"}</td><td className="py-2 tabular-nums">{event.id === "release" ? `${completedTasks}/${tasks.length}` : linked.length ? `${linked.filter((task) => !openStatus(task.status)).length}/${linked.length}` : "—"}</td></tr>;
        })}
      </tbody></table>
      {milestones.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Add milestones for deliveries, uploads, videos and announcements, then link their tasks.</p>}
    </section>
    <nav className="flex gap-2" aria-label="Schedule views">{["Schedule", "Board"].map((name) => <Button key={name} variant={view === name ? "secondary" : "ghost"} type="button" aria-pressed={view === name} className="max-md:min-h-11" onClick={() => { setView(name); setFilter(name === "Board" ? "All" : "Open"); }}>{name}</Button>)}</nav>
    <div className="flex flex-wrap gap-2 text-sm">
      {[{ label: "Overdue", count: open.filter((item) => workBucket(item, timeline.today) === "Overdue").length }, { label: "Next 7 days", count: open.filter((item) => workBucket(item, timeline.today) === "Next 7 days").length }, { label: "Blocked", count: open.filter((item) => boardStatus(item) === "blocked").length }].map((entry) => <Button key={entry.label} variant="outline" type="button" aria-pressed={filter === entry.label} onClick={() => { setFilter(entry.label); setPhase(""); setOwner(""); }} className={`aria-pressed:bg-muted max-md:min-h-11 ${entry.label === "Overdue" && entry.count ? "text-destructive" : ""}`}><strong className="tabular-nums">{entry.count}</strong> {entry.label}</Button>)}
      <Button variant="outline" type="button" className="max-md:min-h-11" onClick={() => { setOwner("unassigned"); setFilter("Open"); setPhase(""); }}><strong className="tabular-nums">{open.filter((item) => !assigned(item)?.trim()).length}</strong> Unassigned</Button>
      <span className="self-center text-xs text-muted-foreground">Tasks complete: {completedTasks}/{tasks.length} · Separate from release readiness</span>
    </div>
    <Field className="sm:hidden"><FieldLabel htmlFor={`${fieldId}-phase`}>Phase</FieldLabel><NativeSelect id={`${fieldId}-phase`} className="w-full" value={phase} onChange={(event) => setPhase(event.target.value)}><option value="">All phases</option>{timeline.phases.map((entry) => <option key={entry.key} value={entry.key}>{entry.label}</option>)}<option value="unphased">No phase</option></NativeSelect></Field>
    <nav aria-label="Filter by phase" className="hidden flex-wrap gap-2 sm:flex">
      <Button variant="outline" type="button" aria-pressed={!phase} onClick={() => setPhase("")} className="aria-pressed:border-foreground aria-pressed:bg-muted">All phases</Button>
      {timeline.phases.map((entry) => <Button key={entry.key} variant="outline" type="button" aria-pressed={phase === entry.key} onClick={() => setPhase(entry.key)} className="h-auto flex-col items-start gap-0.5 py-1.5 text-left aria-pressed:border-foreground aria-pressed:bg-muted"><span className="font-medium">{entry.label}</span><span className={`text-xs ${entry.health === "blocked" ? "text-destructive" : entry.health === "attention" ? "text-warning-foreground" : "text-muted-foreground"}`}>{healthLabel[entry.health]} · {entry.completeCount}/{entry.totalCount}</span></Button>)}
      {(timeline.unphasedTasks?.length ?? 0) > 0 && <Button variant="outline" type="button" aria-pressed={phase === "unphased"} onClick={() => setPhase("unphased")} className="aria-pressed:border-foreground aria-pressed:bg-muted">No phase ({timeline.unphasedTasks!.length})</Button>}
    </nav>
    {pending.length > 0 && <div className="space-y-2 rounded-lg bg-muted/60 p-3 text-sm"><p>{pending.length} relative deadlines differ from the current release date.</p><Button variant="link" className="h-auto px-0 underline max-md:min-h-11" type="button" onClick={() => setShowReschedule(!showReschedule)}>Review deadline changes</Button>
      {showReschedule && <div className="space-y-2"><ul>{pending.map((item) => <li key={item.id}>{item.title}: {item.dueDate ? formatUtcDate(item.dueDate) ?? item.dueDate : "No date"} → {formatUtcDate(item.newDate) ?? item.newDate}{item.newDate < timeline.today ? " · Already past" : ""}</li>)}</ul><p className="text-xs text-muted-foreground">Fixed deadlines and completed tasks keep their dates.</p>{canManage && <Button disabled={busy || taskConflict} type="button" className="max-md:min-h-11" onClick={async () => { if (await mutate("/api/release-workback", "POST", { action: "reschedule", releaseId, releaseDate: timeline.releaseDate, preview: pending })) setShowReschedule(false); }}>Apply deadline changes</Button>}</div>}
    </div>}
    {taskConflict && <div role="alert" className="space-y-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"><p>This task changed elsewhere. Your edits are still here and have not been saved. Reload the latest schedule to review it before editing again.</p><Button type="button" variant="outline" className="max-md:min-h-11" onClick={async () => { if (await confirm({ title: "Reload the latest schedule?", description: "Your unsaved edits will be discarded.", confirmLabel: "Reload schedule", cancelLabel: "Keep editing", destructive: true })) window.location.reload(); }}>Reload latest schedule</Button></div>}
    {error && !taskConflict && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {builder && timeline.releaseDate && <ReleaseWorkbackBuilder releaseDate={timeline.releaseDate} today={timeline.today} tasks={tasks} planningOptions={options} busy={busy || taskConflict} onClose={() => setBuilder(false)} onApply={(entries) => mutate("/api/release-workback", "POST", { action: "apply", releaseId, releaseDate: timeline.releaseDate, items: entries })} />}
    <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
      <div className="flex flex-wrap gap-3"><Field className="w-36"><FieldLabel htmlFor={`${fieldId}-show`}>Show</FieldLabel><NativeSelect id={`${fieldId}-show`} className="w-full" value={filter} onChange={(event) => setFilter(event.target.value)}>{["Open", "All", ...buckets, "Blocked"].map((value) => <option key={value}>{value}</option>)}</NativeSelect></Field>
      <Field className="w-48"><FieldLabel htmlFor={`${fieldId}-assignee`}>Assignee</FieldLabel><NativeSelect id={`${fieldId}-assignee`} className="w-full" value={owner} onChange={(event) => setOwner(event.target.value)}><option value="">Everyone</option><option value="unassigned">Unassigned</option>{options.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}{Array.from(new Set(items.map((item) => item.owner).filter((value): value is string => !!value?.trim()))).sort().map((value) => <option key={value}>{value}</option>)}</NativeSelect></Field><Field className="w-40"><FieldLabel htmlFor={`${fieldId}-label`}>Label</FieldLabel><NativeSelect id={`${fieldId}-label`} className="w-full" value={label} onChange={(event) => setLabel(event.target.value)}><option value="">All labels</option>{Array.from(new Set(tasks.flatMap((task) => task.labels ?? []))).sort().map((value) => <option key={value}>{value}</option>)}</NativeSelect></Field></div>
      {canManage && <div className="flex gap-2"><Button variant="outline" disabled={busy || taskConflict} type="button" onClick={() => edit("milestone")} className="min-h-8 px-2 max-md:min-h-11"><Plus aria-hidden="true" />Milestone</Button><Button disabled={busy || taskConflict} type="button" onClick={() => edit("task")} className="min-h-8 px-2 max-md:min-h-11"><Plus aria-hidden="true" />Task</Button></div>}
    </div>
    {editor && <ReleaseWorkItemForm key={`${editor.kind}-${editor.item?.id ?? "new"}`} kind={editor.kind} item={editor.item} phase={phaseDetail?.key ?? ""} releaseDate={timeline.releaseDate} milestones={milestones} planningOptions={{ ...options, tasks: knownTasks }} busy={busy || taskConflict} onDirtyChange={onEditorDirty} onClose={closeEditor} onSave={(payload) => mutate(editor.kind === "task" ? "/api/ops-tasks" : "/api/release-milestones", editor.item ? "PUT" : "POST", { ...payload, ...(editor.item ? { id: editor.item.id, ...(editor.item.kind === "task" ? { expected_revision: editor.item.revision } : {}) } : editor.kind === "task" ? { linked_release_id: releaseId } : { release_id: releaseId }) })} />}
    {!visible.length && <p className="py-5 text-sm text-muted-foreground">{items.length ? "No work matches these filters." : "No work planned yet. Add a task or add suggested tasks to get started."}</p>}
    {view === "Board" ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">{[{ key: "todo", title: "To do" }, { key: "in_progress", title: "In progress" }, { key: "blocked", title: "Blocked" }, { key: "done", title: "Done" }].map((column) => {
      const rows = visible.filter((item) => item.kind === "task" && boardStatus(item) === column.key);
      return <section key={column.key} aria-label={column.title} className="min-w-0 border border-border bg-muted/20 p-2"><h3 className="p-2 text-sm font-semibold">{column.title} · {rows.length}</h3><ul className="space-y-2 bg-background">{rows.map(renderItem)}</ul>{!rows.length && <p className="p-2 text-xs text-muted-foreground">No tasks</p>}</section>;
    })}</div> : <div className="space-y-4">
      {visible.filter((item) => item.kind === "milestone").map((milestone) => <section key={milestone.id} aria-label={milestone.title} className="border-l-2 border-foreground"><ul className="divide-y divide-border">{renderItem(milestone)}{visible.filter((item) => item.kind === "task" && item.milestoneId === milestone.id).map(renderItem)}</ul></section>)}
      {buckets.map((bucket) => {
        const rows = visible.filter((item) => item.kind === "task" && workBucket(item, timeline.today) === bucket && !visible.some((parent) => parent.kind === "milestone" && parent.id === item.milestoneId));
        return rows.length ? <section key={bucket} aria-label={bucket}><h3 className="mb-2 text-base font-semibold">{bucket} · <span className="tabular-nums">{rows.length}</span></h3><ul className="divide-y divide-border border-y border-border">{rows.map(renderItem)}</ul></section> : null;
      })}
    </div>}
    {phaseDetail && <details className="border-t border-border pt-3 text-sm"><summary className="cursor-pointer">{phaseDetail.label} · Phase dates and budget</summary><p className="mt-2 text-xs text-muted-foreground">{formatUtcDate(phaseDetail.startDate) ?? phaseDetail.startDate} → {formatUtcDate(phaseDetail.endDate) ?? phaseDetail.endDate}</p><p className="mt-2">Planned {money(phaseDetail.budget.planned)} · Committed {money(phaseDetail.budget.committed)} · Paid {money(phaseDetail.budget.paid)}</p></details>}
    {timeline.phases.some((entry) => entry.childReleases.length > 0) && <details className="border-t border-border pt-3 text-sm"><summary className="cursor-pointer">Connected release dates</summary>{timeline.phases.flatMap((entry) => entry.childReleases).map((child) => <a key={child.id} className="mt-2 block underline" href={`/releases/${child.id}`}>{child.title} · {child.releaseDate ? formatUtcDate(child.releaseDate) ?? child.releaseDate : "No release date"} · {child.ready ? "Delivery ready" : "Needs finishing"}</a>)}</details>}
  </section>;
}
