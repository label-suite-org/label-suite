"use client";

import { useId, useState, type SubmitEvent } from "react";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type WorkMode = "auto" | "existing" | "new";

export function TrackForm({ releaseId, works, onClose }: {
  releaseId: string;
  works: Array<{ id: string; title: string; isrc: string | null }>;
  onClose: () => void;
}) {
  const formId = useId();
  const [title, setTitle] = useState("");
  const [position, setPosition] = useState("");
  const [version, setVersion] = useState("Main");
  const [audioUrl, setAudioUrl] = useState("");
  const [mode, setMode] = useState<WorkMode>("auto");
  const [workId, setWorkId] = useState("");
  const [newWorkTitle, setNewWorkTitle] = useState("");
  const [autoIsrc, setAutoIsrc] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const payload: Record<string, unknown> = {
        title,
        release_id: releaseId,
        position: position ? Number(position) : null,
        version,
        audio_url: audioUrl || null,
        auto_isrc: autoIsrc,
      };
      // "auto" mode (default): send neither work_id nor new_work_title.
      // The server will create a work from the track title automatically.
      if (mode === "existing" && workId) {
        payload.work_id = workId;
      } else if (mode === "new" && newWorkTitle) {
        payload.new_work_title = newWorkTitle;
      }

      const res = await fetch("/api/tracks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create track");
      }
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create track");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor={`${formId}-title`}>Track title *</FieldLabel>
          <Input id={`${formId}-title`} value={title} onChange={(e) => setTitle(e.target.value)} required />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${formId}-position`}>Position</FieldLabel>
            <Input id={`${formId}-position`} type="number" value={position} onChange={(e) => setPosition(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${formId}-version`}>Version</FieldLabel>
            <Input id={`${formId}-version`} value={version} onChange={(e) => setVersion(e.target.value)} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${formId}-audio`}>Audio URL</FieldLabel>
          <Input id={`${formId}-audio`} value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} placeholder="https://..." />
        </Field>

        <FieldSet className="gap-3 border-t border-border pt-4">
          <FieldLegend variant="label">Work</FieldLegend>
          <FieldDescription>Leave on Auto to create a work from the track title.</FieldDescription>
          <ToggleGroup aria-label="Work" value={[mode]} onValueChange={(values) => { if (values[0]) setMode(values[0] as WorkMode); }} size="sm" className="max-w-full flex-wrap">
            <ToggleGroupItem value="auto">Auto (use title)</ToggleGroupItem>
            <ToggleGroupItem value="existing">Link to existing</ToggleGroupItem>
            <ToggleGroupItem value="new">Create new work</ToggleGroupItem>
          </ToggleGroup>
          {mode === "existing" && (
            <Field>
              <FieldLabel htmlFor={`${formId}-work`} className="sr-only">Existing work</FieldLabel>
              <NativeSelect id={`${formId}-work`} value={workId} onChange={(e) => setWorkId(e.target.value)} className="w-full">
                <option value="">Select work</option>
                {works.map((w) => <option key={w.id} value={w.id}>{w.title} {w.isrc ? `(${w.isrc})` : ""}</option>)}
              </NativeSelect>
            </Field>
          )}
          {mode === "new" && (
            <Field>
              <FieldLabel htmlFor={`${formId}-new-work`} className="sr-only">New work title</FieldLabel>
              <Input id={`${formId}-new-work`} value={newWorkTitle} onChange={(e) => setNewWorkTitle(e.target.value)} placeholder="New work title" />
            </Field>
          )}
          {mode === "auto" && (
            <p className="text-sm text-muted-foreground">
              Work will be created as <span className="font-medium text-foreground">"{title || "(track title)"}"</span> when you save.
            </p>
          )}
        </FieldSet>

        <Field orientation="horizontal">
          <Checkbox id={`${formId}-auto-isrc`} checked={autoIsrc} onCheckedChange={(checked) => setAutoIsrc(checked)} />
          <FieldLabel htmlFor={`${formId}-auto-isrc`} className="font-normal">Auto-generate ISRC (applied to work, track inherits it)</FieldLabel>
        </Field>

        {error && <FieldError>{error}</FieldError>}
        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
          <Button variant="ghost" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={loading}>
            {loading ? "Creating..." : "Create track"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
