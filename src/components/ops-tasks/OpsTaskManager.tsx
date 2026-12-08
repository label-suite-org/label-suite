"use client";

import { TaskLabels, emptyPlanningOptions, type TaskPlanningOptions } from "./TaskPlanningFields";
import { openStatus } from "../../server/release-timeline-core";
import { useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, MoreHorizontal, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { workBucket } from "../../server/release-workback-core";
import { formatShortDate } from "../../lib/dates";
import { OpsTaskForm, type OpsTask } from "./OpsTaskForm";
import { useConfirm } from "@/components/ConfirmDialog";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const STATUS_COLUMNS = [
  { key: "todo", label: "To Do" },
  { key: "in_progress", label: "In Progress" },
  { key: "blocked", label: "Blocked" },
  { key: "done", label: "Done" },
] as const;
const STATUS_OPTIONS = STATUS_COLUMNS.map(({ key, label }) => ({ value: key, label }));

const PRIORITIES: Record<string, { label: string; variant: "destructive" | "warning" | "secondary" | "outline" }> = {
  P0: { label: "Critical", variant: "destructive" },
  P1: { label: "High", variant: "warning" },
  P2: { label: "Normal", variant: "secondary" },
  P3: { label: "Low", variant: "outline" },
};

export function OpsTaskManager({
  initialTasks,
  artists,
  releases,
  campaigns,
  contacts,
  projects,
  events,
  canMutate = true,
  planningOptions = emptyPlanningOptions,
  initialTaskId = null,
}: {
  initialTasks: Array<OpsTask & {
    id: string;
    artist_name?: string | null;
    release_title?: string | null;
    campaign_name?: string | null;
    contact_name?: string | null;
    owner_contact_name?: string | null;
    project_name?: string | null;
    event_title?: string | null;
    event_start_date?: string | null;
  }>;
  artists: Array<{ id: string; name: string }>;
  releases: Array<{ id: string; title: string }>;
  campaigns: Array<{ id: string; name: string }>;
  contacts: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; name: string }>;
  events: Array<{ id: string; title: string; start_date?: string | null }>;
  canMutate?: boolean;
  planningOptions?: TaskPlanningOptions;
  initialTaskId?: string | null;
}) {
  const [confirm, dialog] = useConfirm();
  const boardId = useId();
  const summaryRef = useRef<HTMLParagraphElement>(null);
  // The actions button of the task being deleted; focus returns there on cancel, or to the task count once it is gone.
  const deleteReturnId = useRef("");
  const [tasks, setTasks] = useState(initialTasks);
  const [labelFilter, setLabelFilter] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const assignees = (task: OpsTask & { owner_contact_name?: string | null }) => task.assignee_ids?.length ? task.assignee_ids.map((id) => planningOptions.members.find((member) => member.id === id)?.name ?? "Former member").join(", ") : task.owner_contact_name || task.owner;
  const waiting = (task: OpsTask) => tasks.filter((entry) => task.dependency_ids?.includes(entry.id) && openStatus(entry.status));
  const boardStatus = (task: OpsTask) => openStatus(task.status) ? waiting(task).length || task.status === "blocked" ? "blocked" : task.status === "in_progress" ? "in_progress" : "todo" : "done";
  const [releaseFilter, setReleaseFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [deadlineFilter, setDeadlineFilter] = useState("");
  const today = tasks[0]?.today ?? new Date().toISOString().slice(0, 10);
  const deadline = (task: OpsTask) => workBucket({ status: task.status ?? "todo", dueDate: task.due_date ?? null }, today);
  const filteredTasks = tasks.filter((task) => (!releaseFilter || task.linked_release_id === releaseFilter)
    && (!ownerFilter || (ownerFilter === "unassigned" ? !assignees(task)?.trim() : task.assignee_ids?.includes(ownerFilter) || (task.owner_contact_name || task.owner) === ownerFilter))
    && (!labelFilter || task.labels?.includes(labelFilter))
    && (!deadlineFilter || deadline(task) === deadlineFilter));
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(initialTaskId);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // Done is history: keep it folded until someone asks for it.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ done: true });
  const [phoneStatus, setPhoneStatus] = useState<string>("todo");

  async function mutateTask(taskId: string, method: "PUT" | "DELETE", status?: string) {
    if (busy || conflict) return false;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ops-tasks", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: taskId, ...(status ? { status, expected_revision: tasks.find((task) => task.id === taskId)?.revision } : {}) }) });
      const body = await response.json();
      if (!response.ok) { if (response.status === 409) setConflict(true); throw new Error(body.error || "Could not save task"); }
      setTasks((previous) => method === "DELETE" ? previous.filter((task) => task.id !== taskId) : previous.map((task) => task.id === taskId ? { ...task, status, revision: body.revision } : task));
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save task"); return false; }
    finally { setBusy(false); }
  }
  async function quickStatus(taskId: string, status: string) {
    if (!await mutateTask(taskId, "PUT", status)) return;
    // The card re-renders in its new column, so keep keyboard focus with it, or with whatever reveals that column when it is folded or off screen.
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const control = document.getElementById(`${boardId}-status-${taskId}`);
      const column = control?.closest("section");
      [control, column?.querySelector<HTMLElement>("h2 button"), column && document.querySelector<HTMLElement>(`[aria-controls="${column.id}"]`)]
        .find((element) => element?.offsetParent)?.focus();
    });
  }
  async function confirmDelete() {
    if (deletingId && await mutateTask(deletingId, "DELETE")) setDeletingId(null);
  }

  const editing = tasks.find((t) => t.id === editingId);
  const deleting = tasks.find((t) => t.id === deletingId);
  const formPlanningOptions = { ...planningOptions, tasks: tasks.map((task) => ({ id: task.id, title: task.task_name ?? "Task", status: task.status ?? "todo", dueDate: task.due_date ?? null, dependencyIds: task.dependency_ids ?? [], labels: task.labels ?? [] })) };
  const columns = STATUS_COLUMNS.map((col) => ({
    ...col,
    items: filteredTasks.filter((t) => boardStatus(t) === col.key).sort((a, b) => {
      const pa = a.priority || "P2";
      const pb = b.priority || "P2";
      if (pa !== pb) return pa.localeCompare(pb);
      if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date);
      return 0;
    }),
  }));
  const ownerOptions = Array.from(new Set(tasks.map((task) => task.owner_contact_name || task.owner).filter((owner): owner is string => !!owner?.trim()))).sort();
  const filterClass = "w-full min-w-0 max-md:h-11 md:w-48 [&>span:first-child]:truncate";

  function isOpen(col: (typeof columns)[number]) {
    return col.items.length > 0 && !collapsed[col.key];
  }

  function renderColumn(col: (typeof columns)[number], open: boolean) {
    const contentId = `${boardId}-${col.key}-tasks`;
    return (
      <section key={col.key} id={`${boardId}-${col.key}`} aria-labelledby={`${boardId}-${col.key}-heading`}
        className={cn("bg-muted/18 p-3", phoneStatus !== col.key && "max-md:hidden", open ? "md:min-w-0 md:flex-1" : "md:w-44")}>
        <h2 id={`${boardId}-${col.key}-heading`} className="text-sm font-medium max-md:hidden">
          {col.items.length ? (
            <Button type="button" variant="ghost" aria-expanded={open} aria-controls={contentId}
              onClick={() => setCollapsed((previous) => ({ ...previous, [col.key]: open }))}
              className="w-full justify-between px-2">
              <span className="flex min-w-0 items-center gap-1.5">
                {open ? <ChevronDown className="text-muted-foreground" /> : <ChevronRight className="text-muted-foreground" />}
                {col.label}
              </span>
              <Badge variant="secondary" className="tabular-nums">{col.items.length}</Badge>
            </Button>
          ) : (
            <span className="flex h-8 items-center justify-between px-2 text-muted-foreground">
              {col.label}
              <span className="tabular-nums">0</span>
            </span>
          )}
        </h2>
        <div id={contentId} className={cn("grid gap-2 md:mt-2 md:[grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))]", !open && "md:hidden")}>
          {!col.items.length && <p className="text-sm text-muted-foreground">No {col.label.toLowerCase()} tasks{filteredTasks.length !== tasks.length ? " match these filters" : ""}.</p>}
          {col.items.map((t) => {
            const priority = t.priority || "P2";
            return (
              <article key={t.id} aria-labelledby={`${boardId}-task-${t.id}`} className="min-w-0 space-y-2 bg-background/85 p-3">
                <div className="flex items-start gap-2">
                  <h3 id={`${boardId}-task-${t.id}`} className="min-w-0 flex-1 text-sm font-medium">{t.task_name}</h3>
                  {canMutate && (
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button id={`${boardId}-actions-${t.id}`} type="button" variant="ghost" size="icon" className="-mt-1 -mr-1 max-md:size-11" aria-label={`Actions for ${t.task_name || "task"}`} />}>
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem className="max-md:min-h-11" onClick={() => setEditingId(t.id)}><Pencil />Edit</DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" disabled={busy || conflict} className="max-md:min-h-11" onClick={() => { setError(""); deleteReturnId.current = `${boardId}-actions-${t.id}`; setDeletingId(t.id); }}><Trash2 />Delete</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
                <TaskLabels labels={t.labels ?? []} />
                {tasks.filter((entry) => t.dependency_ids?.includes(entry.id)).map((entry) => <p key={entry.id} className="text-xs">{openStatus(entry.status) ? "Waiting on: " : "Completed prerequisite: "}<Button variant="link" className="h-auto px-0 text-xs underline max-md:min-h-11" onClick={() => setEditingId(entry.id)}>{entry.task_name}</Button>{entry.due_date && t.due_date && entry.due_date > t.due_date ? " · Due after this task" : ""}</p>)}
                {tasks.filter((entry) => entry.dependency_ids?.includes(t.id)).map((entry) => <p key={entry.id} className="text-xs">Blocks: <Button variant="link" className="h-auto px-0 text-xs underline max-md:min-h-11" onClick={() => setEditingId(entry.id)}>{entry.task_name}</Button></p>)}
                {t.next_action && <p className="text-xs text-foreground italic">→ {t.next_action}</p>}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <Badge variant={PRIORITIES[priority]?.variant ?? "outline"}>
                    <span className="sr-only">Priority </span>{PRIORITIES[priority] ? `${priority} ${PRIORITIES[priority].label}` : priority}
                  </Badge>
                  {t.due_date && <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" /><time dateTime={t.due_date}>{formatShortDate(t.due_date)}</time></span>}
                  {deadline(t) === "Overdue" && <Badge variant="destructive">Overdue</Badge>}
                  {assignees(t) && <span className="inline-flex items-center gap-1"><UserRound className="size-3.5" />{assignees(t)}</span>}
                </div>
                {(t.artist_name || t.release_title || t.campaign_name || t.contact_name || t.project_name || t.event_title) && (
                  <div className="flex flex-wrap items-center gap-1 text-xs">
                    {t.artist_name && <RecordLink href={t.linked_artist_id ? `/artists/${t.linked_artist_id}` : "/artists"}>{t.artist_name}</RecordLink>}
                    {t.release_title && <RecordLink href={t.linked_release_id ? `/releases/${t.linked_release_id}` : "/releases"}>{t.release_title}</RecordLink>}
                    {t.campaign_name && <RecordLink href={t.linked_campaign_id ? `/campaigns/${t.linked_campaign_id}` : "/campaigns"}>{t.campaign_name}</RecordLink>}
                    {t.contact_name && <RecordLink href={t.linked_contact_id ? `/contacts?contact=${t.linked_contact_id}` : "/contacts"}>{t.contact_name}</RecordLink>}
                    {t.project_name && <RecordLink href={t.project_id ? `/projects/${t.project_id}` : "/projects"}>{t.project_name}</RecordLink>}
                    {t.event_title && <RecordLink href={t.event_id ? `/events/${t.event_id}` : "/events"}>{t.event_title}</RecordLink>}
                  </div>
                )}
                {canMutate && (
                  <Select id={`${boardId}-status-${t.id}`} aria-label={`Status for ${t.task_name || "task"}`} value={t.status ?? "todo"} placeholder="Status" options={STATUS_OPTIONS} disabled={busy || conflict}
                    onValueChange={(value) => { if (value && value !== (t.status ?? "todo")) void quickStatus(t.id, value); }}
                    className="max-md:h-11 max-md:w-full" />
                )}
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {dialog}
      {conflict && <div role="alert" className="space-y-2 text-sm"><p>This task changed elsewhere. Reload the latest tasks before making more changes.</p><Button type="button" variant="outline" className="max-md:min-h-11" onClick={async () => { if (await confirm({ title: "Reload the latest tasks?", description: "Any unsaved edits will be discarded.", confirmLabel: "Reload tasks", cancelLabel: "Keep editing", destructive: true })) window.location.reload(); }}>Reload latest tasks</Button></div>}
      {error && !conflict && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!canMutate && <p className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">Read-only access</p>}
      <div className="flex items-center justify-between gap-3">
        <p ref={summaryRef} tabIndex={-1} className="text-sm text-muted-foreground outline-none">{filteredTasks.length} tasks</p>
        {canMutate && (
          <Dialog open={creating} onOpenChange={setCreating}>
            <DialogTrigger render={<Button className="max-md:min-h-11" />}>
              <Plus data-icon="inline-start" />New Task
            </DialogTrigger>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
              <DialogHeader><DialogTitle>New task</DialogTitle></DialogHeader>
              <OpsTaskForm artists={artists} releases={releases} campaigns={campaigns} contacts={contacts} projects={projects} events={events} planningOptions={formPlanningOptions} onClose={() => setCreating(false)} />
            </DialogContent>
          </Dialog>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:flex md:flex-wrap">
        <label className="grid min-w-0 gap-1 text-sm">
          <span className="text-muted-foreground">Release</span>
          <Select aria-label="Filter tasks by release" value={releaseFilter} onValueChange={(value) => setReleaseFilter(value ?? "")} placeholder="All releases" className={filterClass}
            options={[{ value: "", label: "All releases" }, ...releases.map((release) => ({ value: release.id, label: release.title }))]} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          <span className="text-muted-foreground">Assignee</span>
          <Select aria-label="Filter tasks by assignee" value={ownerFilter} onValueChange={(value) => setOwnerFilter(value ?? "")} placeholder="Everyone" className={filterClass}
            options={[{ value: "", label: "Everyone" }, { value: "unassigned", label: "Unassigned" }, ...planningOptions.members.map((member) => ({ value: member.id, label: member.name })), ...ownerOptions.map((owner) => ({ value: owner, label: owner }))]} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          <span className="text-muted-foreground">Label</span>
          <Select aria-label="Filter tasks by label" value={labelFilter} onValueChange={(value) => setLabelFilter(value ?? "")} placeholder="All labels" className={filterClass}
            options={[{ value: "", label: "All labels" }, ...[...new Set(tasks.flatMap((task) => task.labels ?? []))].sort().map((label) => ({ value: label, label }))]} />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          <span className="text-muted-foreground">Deadline</span>
          <Select aria-label="Filter tasks by deadline" value={deadlineFilter} onValueChange={(value) => setDeadlineFilter(value ?? "")} placeholder="Any deadline" className={filterClass}
            options={[{ value: "", label: "Any deadline" }, ...["Overdue", "Next 7 days", "Upcoming", "Unscheduled", "Done"].map((bucket) => ({ value: bucket, label: bucket }))]} />
        </label>
      </div>

      {canMutate && (
        <Dialog open={!!editing} onOpenChange={(open) => { if (!open) setEditingId(null); }}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader><DialogTitle>Edit task</DialogTitle></DialogHeader>
            {editing && <OpsTaskForm key={editing.id} initial={editing} artists={artists} releases={releases} campaigns={campaigns} contacts={contacts} projects={projects} events={events} planningOptions={formPlanningOptions} onClose={() => setEditingId(null)} />}
          </DialogContent>
        </Dialog>
      )}

      {canMutate && (
        <AlertDialog open={!!deleting} onOpenChange={(open) => { if (!open && !busy) setDeletingId(null); }}>
          <AlertDialogContent finalFocus={() => document.getElementById(deleteReturnId.current) ?? summaryRef.current}>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{deleting?.task_name || "Untitled task"}”?</AlertDialogTitle>
              <AlertDialogDescription>The task is removed from the board for everyone in this workspace. This can’t be undone.</AlertDialogDescription>
            </AlertDialogHeader>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy} className="max-md:min-h-11">Keep task</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={busy || conflict} className="max-md:min-h-11" onClick={() => void confirmDelete()}>
                {busy ? "Deleting…" : "Delete task"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      <div role="group" aria-label="Show tasks by status" className="grid grid-cols-4 gap-1 rounded-lg border border-border bg-background p-1 md:hidden">
        {columns.map((col) => (
          <Button key={col.key} type="button" variant={phoneStatus === col.key ? "secondary" : "ghost"} aria-pressed={phoneStatus === col.key} aria-controls={`${boardId}-${col.key}`}
            onClick={() => setPhoneStatus(col.key)}
            className={cn("h-auto min-h-11 min-w-0 flex-col gap-0 px-1 py-1 leading-tight whitespace-normal", phoneStatus === col.key ? "text-foreground" : "text-muted-foreground")}>
            <span className="text-xs font-medium">{col.label}</span>
            <span className="text-xs tabular-nums">{col.items.length}</span>
          </Button>
        ))}
      </div>

      {/* Desktop keeps open columns side by side and parks empty or folded columns as slim headers in a rail. */}
      <div className="md:flex md:items-start md:gap-3">
        {columns.filter(isOpen).map((col) => renderColumn(col, true))}
        {columns.some((col) => !isOpen(col)) && (
          <div className={cn("md:flex md:gap-3", columns.some(isOpen) ? "md:w-44 md:flex-none md:flex-col" : "md:flex-wrap")}>
            {columns.filter((col) => !isOpen(col)).map((col) => renderColumn(col, false))}
          </div>
        )}
      </div>
      {!filteredTasks.length && <p className="text-sm text-muted-foreground max-md:hidden">{tasks.length ? "No tasks match these filters." : "No tasks yet."}</p>}
    </div>
  );
}

function RecordLink({ href, children }: { href: string; children: string }) {
  return <a href={href} className="inline-flex items-center rounded bg-neutral-100 px-1.5 py-0.5 text-neutral-700 underline decoration-transparent underline-offset-2 transition hover:bg-neutral-200 hover:decoration-current max-md:min-h-11 max-md:px-2.5 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700">{children}</a>;
}
