"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import type { SubmitEvent } from "react";
import type { CatalogEntryRow } from "../../server/catalog";
import { formatUtcDate } from "../../lib/utc-format";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ConfirmDialog";
type CatalogEntryKind = "release" | "cd" | "lp" | "video";
type CatalogStatus = "planned" | "scheduled" | "published" | "archived";
type ReleaseOption = { id: string; title: string };

type FormState = {
  entry_type: CatalogEntryKind;
  title: string;
  release_id: string;
  release_date: string;
  status: CatalogStatus;
  sort_position: string;
  notes: string;
};

const EMPTY_FORM: FormState = {
  entry_type: "release",
  title: "",
  release_id: "",
  release_date: "",
  status: "planned",
  sort_position: "0",
  notes: "",
};

const KIND_LABELS: Record<CatalogEntryKind, string> = {
  release: "Release",
  cd: "CD",
  lp: "LP",
  video: "Video",
};

export function CatalogWorkspace({
  initialEntries,
  releaseOptions,
  canMutate,
}: {
  initialEntries: CatalogEntryRow[];
  releaseOptions: ReleaseOption[];
  canMutate: boolean;
}) {
  const [entries, setEntries] = useState(initialEntries);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirm, dialog] = useConfirm();

  const visibleEntries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return entries;
    return entries.filter((entry) => [
      entry.catalog_number,
      entry.title,
      entry.entry_type,
      entry.release_title,
      entry.status,
    ].some((value) => value?.toLowerCase().includes(needle)));
  }, [entries, query]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError("");
    setShowForm(true);
  }

  function openEdit(entry: CatalogEntryRow) {
    setEditingId(entry.id);
    setForm({
      entry_type: entry.entry_type as CatalogEntryKind,
      title: entry.title,
      release_id: entry.release_id ?? "",
      release_date: entry.release_date ?? "",
      status: entry.status as CatalogStatus,
      sort_position: String(entry.sort_position ?? 0),
      notes: entry.notes ?? "",
    });
    setError("");
    setShowForm(true);
  }

  async function refresh() {
    const response = await fetch("/api/catalog");
    if (!response.ok) throw new Error("Could not refresh the catalog");
    const payload = await response.json() as { entries: CatalogEntryRow[] };
    setEntries(payload.entries);
  }

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const body = {
        ...(editingId ? { id: editingId } : {}),
        entry_type: form.entry_type,
        title: form.title,
        release_id: form.release_id || null,
        release_date: form.release_date || null,
        status: form.status,
        sort_position: Number(form.sort_position || 0),
        notes: form.notes || null,
      };
      const response = await fetch("/api/catalog", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not save catalog entry");
      await refresh();
      setShowForm(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save catalog entry");
    } finally {
      setLoading(false);
    }
  }

  async function archive(entry: CatalogEntryRow) {
    if (!(await confirm({ title: `Archive ${entry.catalog_number ?? entry.title}?`, confirmLabel: "Archive entry" }))) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/catalog", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not archive catalog entry");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not archive catalog entry");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {dialog}
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Catalog</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">One chronological sequence for releases, CDs, LPs, videos, and future editions. Unpublished entries can move; published numbers stay fixed.</p>
        </div>
        {canMutate && <Button type="button" onClick={openCreate} className="max-md:h-11"><Plus aria-hidden="true" />Add catalog entry</Button>}
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search catalog" aria-label="Search catalog" className="w-full max-w-sm max-md:h-11" />
        <p className="text-xs text-muted-foreground">{visibleEntries.length} {visibleEntries.length === 1 ? "entry" : "entries"}</p>
      </div>

      {error && !showForm && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div>
        <div className="hidden grid-cols-[110px_minmax(0,1.8fr)_110px_150px_120px_minmax(0,1fr)] gap-3 px-2 pb-2 text-xs font-medium text-muted-foreground md:grid">
          <span>Number</span><span>Entry</span><span>Type</span><span>Release date</span><span>Status</span><span className="text-right">State</span>
        </div>
        {visibleEntries.length ? <ul className="divide-y divide-border border-y border-border">
          {visibleEntries.map((entry) => (
            <li key={entry.id} className="grid gap-3 px-2 py-4 md:grid-cols-[110px_minmax(0,1.8fr)_110px_150px_120px_minmax(0,1fr)] md:items-center">
              <div className="font-mono text-sm font-semibold text-foreground">{entry.catalog_number ?? "—"}</div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{entry.title}</p>
                <p className="truncate text-xs text-muted-foreground">{entry.release_title ? `Linked release: ${entry.release_title}` : entry.notes || "Standalone catalog item"}</p>
              </div>
              <div><Badge variant="outline">{KIND_LABELS[entry.entry_type as CatalogEntryKind] ?? entry.entry_type}</Badge></div>
              <div className="text-sm text-muted-foreground">{formatUtcDate(entry.release_date) ?? "No date"}</div>
              <div className="text-sm capitalize text-muted-foreground">{entry.status}</div>
              <div className="flex flex-wrap items-center justify-between gap-2 md:justify-end">
                <Badge variant={entry.catalog_number_locked ? "success" : "warning"}>{entry.catalog_number_locked ? "Locked" : "Moves"}</Badge>
                {canMutate && <div className="flex gap-1">
                  <Button type="button" variant="ghost" disabled={loading} onClick={() => openEdit(entry)} aria-label={`Edit ${entry.title}`} className="max-md:h-11">Edit</Button>
                  <Button type="button" variant="ghost" disabled={loading} onClick={() => void archive(entry)} aria-label={`Archive ${entry.title}`} className="max-md:h-11">Archive</Button>
                </div>}
              </div>
            </li>
          ))}
        </ul> : (
          <p className="border-y border-border py-12 text-center text-sm text-muted-foreground">No catalog entries yet.</p>
        )}
      </div>

      <Dialog open={showForm && canMutate} onOpenChange={open => { if (!open) { setShowForm(false); setError(""); } }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit catalog entry" : "New catalog entry"}</DialogTitle>
          </DialogHeader>
          <form id="catalog-entry-form" onSubmit={onSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">Type<NativeSelect value={form.entry_type} onChange={(event) => setForm({ ...form, entry_type: event.target.value as CatalogEntryKind })} className="mt-1 w-full font-normal"><option value="release">Release</option><option value="cd">CD</option><option value="lp">LP</option><option value="video">Video</option></NativeSelect></label>
              <label className="block text-sm font-medium">Status<NativeSelect value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as CatalogStatus })} className="mt-1 w-full font-normal"><option value="planned">Planned</option><option value="scheduled">Scheduled</option><option value="published">Published</option><option value="archived">Archived</option></NativeSelect></label>
            </div>
            <label className="block text-sm font-medium">Title<Input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="mt-1 font-normal" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium">Release date<Input type="date" value={form.release_date} onChange={(event) => setForm({ ...form, release_date: event.target.value })} className="mt-1 font-normal" /></label>
              <label className="block text-sm font-medium">Tie-break position<Input type="number" min="0" value={form.sort_position} onChange={(event) => setForm({ ...form, sort_position: event.target.value })} className="mt-1 font-normal" /></label>
            </div>
            <label className="block text-sm font-medium">Linked release<NativeSelect value={form.release_id} onChange={(event) => setForm({ ...form, release_id: event.target.value })} className="mt-1 w-full font-normal"><option value="">— None —</option>{releaseOptions.map((release) => <option key={release.id} value={release.id}>{release.title}</option>)}</NativeSelect></label>
            <label className="block text-sm font-medium">Notes<Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={3} className="mt-1 font-normal" /></label>
            {editingId && entries.find((entry) => entry.id === editingId)?.catalog_number_locked && <p className="rounded-md bg-success px-3 py-2 text-xs text-success-foreground">This number is locked because the entry has been published. Editing the date will not renumber it.</p>}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </form>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" form="catalog-entry-form" disabled={loading}>{loading ? "Saving…" : editingId ? "Save changes" : "Add entry"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
