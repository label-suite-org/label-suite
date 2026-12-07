"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { NativeSelect } from "@/components/ui/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

const filterControl = "w-full bg-card [&>select]:min-h-11 sm:[&>select]:min-h-9";
export type DataQualityIssue = {
  id: string;
  connection_id: string | null;
  source: string;
  issue_type: string;
  priority: string;
  status: string;
  label_suite_object_type: string | null;
  label_suite_object_id: string | null;
  external_object_type: string | null;
  external_object_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type DataQualityTargetOptions = Record<"release" | "track" | "work" | "station", Array<{ id: string; label: string }>>;

type Connection = { id: string; provider_key: string; provider_name: string; label: string; status: string };

export default function DataQualityWorkspace({
  initialIssues,
  connections,
  targetOptions,
}: {
  initialIssues: DataQualityIssue[];
  connections: Connection[];
  targetOptions: DataQualityTargetOptions;
}) {
  const [issues, setIssues] = useState(initialIssues);
  const [source, setSource] = useState("");
  const [priority, setPriority] = useState("");
  const [status, setStatus] = useState("open");
  const [filterObjectType, setFilterObjectType] = useState("");
  const [targets, setTargets] = useState<Record<string, { objectType: keyof DataQualityTargetOptions; targetId: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [connectionByIssue, setConnectionByIssue] = useState<Record<string, string>>(() => Object.fromEntries(initialIssues.filter((issue) => issue.connection_id).map((issue) => [issue.id, issue.connection_id as string])));
  const [busyId, setBusyId] = useState<string | null>(null);
  const sourceFilter = useRef<HTMLSelectElement>(null);
  const sources = useMemo(() => [...new Set(issues.map((issue) => issue.source))].sort(), [issues]);
  const filtered = issues.filter((issue) =>
    (!source || issue.source === source) &&
    (!priority || issue.priority === priority) &&
    (!status || issue.status === status) &&
    (!filterObjectType || issue.label_suite_object_type === filterObjectType),
  );

  function clearFilters() {
    setSource("");
    setPriority("");
    setStatus("");
    setFilterObjectType("");
    sourceFilter.current?.focus();
  }

  async function patchIssue(id: string, nextStatus: string) {
    setError(null);
    setBusyId(id);
    try {
      const response = await fetch("/api/integrations/data-quality", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      if (!response.ok) throw new Error("Could not update issue");
      const updated = await response.json() as DataQualityIssue;
      setIssues((current) => current.map((issue) => issue.id === id ? updated : issue));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update issue");
    } finally {
      setBusyId(null);
    }
  }

  async function createTask(issue: DataQualityIssue) {
    setError(null);
    setBusyId(issue.id);
    try {
      const response = await fetch(`/api/integrations/data-quality/${issue.id}/task`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error("Could not create task");
      const result = await response.json() as { issue: DataQualityIssue };
      setIssues((current) => current.map((item) => item.id === issue.id ? result.issue : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create task");
    } finally {
      setBusyId(null);
    }
  }

  async function linkIssue(issue: DataQualityIssue) {
    const { objectType, targetId } = targets[issue.id] ?? { objectType: "release", targetId: "" };
    const connectionId = connectionByIssue[issue.id] ?? issue.connection_id;
    if (!connectionId || !targetId) return;
    setError(null);
    setBusyId(issue.id);
    try {
      const response = await fetch(`/api/integrations/data-quality/${issue.id}/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connection_id: connectionId,
          external_object_type: issue.external_object_type ?? "record",
          external_object_id: issue.external_object_id ?? issue.id,
          label_suite_object_type: objectType,
          label_suite_object_id: targetId,
          match_method: "manual",
        }),
      });
      if (!response.ok) throw new Error("Could not link object");
      const result = await response.json() as { issue: DataQualityIssue };
      setIssues((current) => current.map((item) => item.id === issue.id ? result.issue : item));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not link object");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Data-quality queue</h1>
        <p className="max-w-prose text-sm text-muted-foreground">Review mismatches, link them to workspace records, or assign a follow-up task.</p>
      </header>

      {error && <p role="alert" className="border border-destructive/40 bg-destructive/10 p-3 text-sm">{error}</p>}

      {issues.length > 0 && (
        <div className="space-y-2 border-y border-border py-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <NativeSelect ref={sourceFilter} aria-label="Source" value={source} onChange={(event) => setSource(event.target.value)} className={filterControl}>
              <option value="">All sources</option>{sources.map((item) => <option key={item} value={item}>{item}</option>)}
            </NativeSelect>
            <NativeSelect aria-label="Priority" value={priority} onChange={(event) => setPriority(event.target.value)} className={filterControl}>
              <option value="">All priorities</option><option>P0</option><option>P1</option><option>P2</option><option>P3</option>
            </NativeSelect>
            <NativeSelect aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)} className={filterControl}>
              <option value="">All statuses</option><option value="open">Open</option><option value="triaged">Triaged</option><option value="resolved">Resolved</option><option value="ignored">Ignored</option>
            </NativeSelect>
            <NativeSelect aria-label="Object type" value={filterObjectType} onChange={(event) => setFilterObjectType(event.target.value)} className={filterControl}>
              <option value="">All object types</option><option value="release">Release</option><option value="track">Track</option><option value="work">Work</option><option value="station">Station</option>
            </NativeSelect>
          </div>
          <p role="status" className="text-xs text-muted-foreground">{filtered.length} of {issues.length} issues</p>
        </div>
      )}

      {filtered.length ? (
        <div className="space-y-3">
          {filtered.map((issue) => {
            const busy = busyId !== null;
            const { objectType, targetId } = targets[issue.id] ?? { objectType: "release", targetId: "" };
            return <article key={issue.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><h2 className="font-medium">{issue.issue_type}</h2><span className="rounded bg-muted px-2 py-0.5 text-xs">{issue.priority}</span><span className="rounded bg-muted px-2 py-0.5 text-xs">{issue.status}</span></div>
                  <p className="mt-1 text-sm text-muted-foreground">{issue.source} · {issue.external_object_type ?? "external record"} {issue.external_object_id ?? ""}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {issue.status !== "resolved" && <Button type="button" disabled={busy} onClick={() => patchIssue(issue.id, "resolved")} className="min-h-11 sm:min-h-8">Resolve</Button>}
                  {issue.status !== "ignored" && <Button type="button" variant="outline" disabled={busy} onClick={() => patchIssue(issue.id, "ignored")} className="min-h-11 sm:min-h-8">Ignore</Button>}
                  <Button type="button" variant="outline" disabled={busy} onClick={() => createTask(issue)} className="min-h-11 sm:min-h-8">Create task</Button>
                </div>
              </div>
              {connections.length > 0 && (
                <div className="mt-4 grid items-end gap-2 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
                  <label className="grid gap-1 text-xs text-muted-foreground">Source connection<NativeSelect value={connectionByIssue[issue.id] ?? issue.connection_id ?? ""} onChange={(event) => setConnectionByIssue((current) => ({ ...current, [issue.id]: event.target.value }))} className={filterControl}><option value="">Select source…</option>{connections.map((connection) => <option key={connection.id} value={connection.id}>{connection.provider_name} · {connection.label}</option>)}</NativeSelect></label>
                  <label className="grid gap-1 text-xs text-muted-foreground">Canonical type<NativeSelect value={objectType} onChange={(event) => { setTargets((current) => ({ ...current, [issue.id]: { objectType: event.target.value as keyof DataQualityTargetOptions, targetId: "" } })); }} className={filterControl}><option value="release">Release</option><option value="track">Track</option><option value="work">Work</option><option value="station">Station</option></NativeSelect></label>
                  <label className="grid gap-1 text-xs text-muted-foreground">Canonical target<NativeSelect value={targetId} onChange={(event) => setTargets((current) => ({ ...current, [issue.id]: { objectType, targetId: event.target.value } }))} className={filterControl}><option value="">Select target…</option>{targetOptions[objectType].map((target) => <option key={target.id} value={target.id}>{target.label}</option>)}</NativeSelect></label>
                  <Button type="button" variant="outline" disabled={busy || !(connectionByIssue[issue.id] ?? issue.connection_id) || !targetId} onClick={() => linkIssue(issue)} className="min-h-11 sm:min-h-9">Link external object</Button>
                </div>
              )}
              {issue.details && Object.keys(issue.details).length > 0 && (
                <details className="group mt-3 border-t border-border">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" /> Issue evidence
                  </summary>
                  <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(issue.details, null, 2)}</pre>
                </details>
              )}
            </article>;
          })}
        </div>
      ) : (
        <Empty className="border border-dashed border-border">
          <EmptyHeader>
            <EmptyTitle>{issues.length > 0 ? "No matching issues" : connections.length ? "No recorded issues" : "No integration evidence yet"}</EmptyTitle>
            <EmptyDescription>
              {issues.length > 0
                ? "Clear filters to see all recorded issues."
                : connections.length
                  ? "Nothing has been flagged here. Review integrations for the latest connection and sync status."
                  : "No issues or source connections are recorded. This queue can’t confirm that your data has been checked."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {issues.length > 0
              ? <Button type="button" variant="outline" className="min-h-11" onClick={clearFilters}>Clear filters</Button>
              : <a href="/integrations" className={buttonVariants({ variant: "outline", className: "min-h-11" })}>Review integrations</a>}
          </EmptyContent>
        </Empty>
      )}
      {issues.length > 0 && connections.length === 0 && (
        <p className="text-sm text-muted-foreground">Linking issues requires a source connection. <a href="/integrations" className="text-primary underline underline-offset-4">Review integrations</a>.</p>
      )}
    </section>
  );
}
