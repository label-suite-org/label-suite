import { useState } from "react";
import { z } from "zod";
import { Button } from "../ui/button";
import { FieldLabel } from "../ui/field";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import { DEFAULT_ORG_TIME_ZONE, formatOrgDateTime } from "../../lib/org-date-time";

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();
const previewSchema = z.object({
  kind: z.literal("preview"), sha256: z.string().regex(/^[a-f0-9]{64}$/),
  provider: z.enum(["spotify_for_artists", "apple_music_for_artists"]), artistName: z.string().min(1),
  dateFrom: z.iso.date().nullable(), dateThrough: z.iso.date().nullable(), capturedAt: z.iso.datetime(),
  periodKind: z.enum(["all_time", "daily"]).optional(),
  metric: z.enum(["audio_streams", "plays"]), artistTotal: count,
  rowCount: z.number().int().positive(), total: count,
});
type Preview = z.infer<typeof previewSchema>;

export default function NativeMusicImport({ artists, selectedArtistId, timeZone = DEFAULT_ORG_TIME_ZONE }: { artists: { id: string; name: string }[]; selectedArtistId?: string; timeZone?: string }) {
  const [artistId, setArtistId] = useState(artists.some((artist) => artist.id === selectedArtistId) ? selectedArtistId! : "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const overviewHref = `/analytics?section=overview${artistId ? `&artist=${encodeURIComponent(artistId)}` : ""}`;

  async function submit(action: "preview" | "apply") {
    if (!file || !artistId || (action === "apply" && !preview)) return;
    setBusy(true); setMessage(""); setError("");
    if (action === "preview") setPreview(null);
    try {
      const form = new FormData();
      form.set("file", file); form.set("artist_id", artistId); form.set("action", action);
      if (preview) form.set("expected_sha256", preview.sha256);
      const response = await fetch("/api/analytics/native-music-import", { method: "POST", body: form });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof result?.error === "string" ? result.error : "The server could not complete the request.");
      if (action === "preview") {
        const parsed = previewSchema.safeParse(result);
        if (!parsed.success) throw new Error("The server did not return a valid snapshot preview.");
        setPreview(parsed.data);
      } else {
        if ((result?.kind !== "imported" && result?.kind !== "duplicate") || typeof result?.runId !== "string" || !result.runId) {
          throw new Error("The server did not confirm the import result.");
        }
        setMessage(result.kind === "duplicate"
          ? "This exact file was already imported. No new capture was saved."
          : "Snapshot saved. Overview shows the newest capture for this artist and provider; importing an older capture does not replace it.");
        setPreview(null);
      }
    } catch (error) {
      setPreview(null);
      setError(`${action === "apply" ? "Import could not be confirmed. Review saved captures before trying again. " : ""}${error instanceof Error ? error.message : "Native music import failed."}`);
    }
    finally { setBusy(false); }
  }

  return <section className="space-y-4 border-t border-border pt-6" aria-labelledby="native-music-import-heading" aria-busy={busy}>
    <div className="space-y-2">
      <h3 id="native-music-import-heading" className="text-lg font-semibold tracking-tight">Native music snapshot import</h3>
      <p className="max-w-prose text-sm text-muted-foreground">These song totals refresh only when you import a new capture. Reloading Analytics reads saved data; it does not fetch new numbers from Spotify for Artists or Apple Music for Artists.</p>
      <p className="max-w-prose text-sm text-muted-foreground">Use a prepared snapshot JSON from a signed-in artist dashboard, with exact reporting dates, capture time, worldwide scope and provider song IDs. Provider CSV files are not supported here. Review the artist, dates and song sum before saving in the current workspace.</p>
    </div>
    <div className="grid max-w-xl gap-4 sm:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <FieldLabel htmlFor="native-music-artist">Label Suite artist</FieldLabel>
        <Select
          id="native-music-artist"
          aria-label="Label Suite artist"
          placeholder="Choose artist"
          value={artistId}
          disabled={busy}
          className="w-full max-md:h-11"
          options={[{ value: "", label: "Choose artist" }, ...artists.map((artist) => ({ value: artist.id, label: artist.name }))]}
          onValueChange={(value) => { setArtistId(value ?? ""); setPreview(null); setMessage(""); setError(""); }}
        />
      </div>
      <div className="min-w-0 space-y-2">
        <FieldLabel htmlFor="native-music-file">Native snapshot file</FieldLabel>
        <Input
          id="native-music-file"
          type="file"
          accept=".json,application/json"
          disabled={busy}
          className="max-md:h-11"
          onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); setMessage(""); setError(""); }}
        />
      </div>
    </div>
    <Button type="button" variant="outline" className="max-md:min-h-11" disabled={busy || !file || !artistId} onClick={() => void submit("preview")}>Preview native snapshot</Button>
    {preview && <div className="max-w-prose space-y-2 rounded-lg border border-border p-4 text-sm">
      <p className="font-medium">{preview.artistName} · {preview.provider.replaceAll("_", " ")}</p>
      {preview.periodKind === "all_time" && <p>All-time totals reported by the provider{preview.dateThrough ? `, through ${preview.dateThrough}.` : ". Reporting cutoff not stated by the provider."}</p>}
      {preview.periodKind === "daily" && <p>Daily song observations. Missing dates remain unknown in day, week and month views.</p>}
      {preview.dateFrom && preview.dateThrough && <p>Reporting window: {preview.dateFrom}–{preview.dateThrough} · Worldwide</p>}
      <p>Captured: {formatOrgDateTime(preview.capturedAt, timeZone) ?? "—"} · {preview.rowCount} song entries</p>
      <p>Song sum: {preview.total === null ? "Unknown" : preview.total.toLocaleString("en-US")} {preview.metric === "audio_streams" ? "audio streams" : "plays"}</p>
      {preview.artistTotal !== null && <p>Separate artist rollup: {preview.artistTotal.toLocaleString("en-US")} plays. It may differ from the song sum; neither figure is adjusted.</p>}
      <p>Import into {artists.find((artist) => artist.id === artistId)?.name}.</p>
      <Button type="button" className="max-md:min-h-11" disabled={busy} onClick={() => void submit("apply")}>Import this native snapshot</Button>
    </div>}
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    <p role="status" className="text-sm">{message}</p>
    <a href={overviewHref} className="inline-flex min-h-8 items-center text-sm underline underline-offset-2 max-md:min-h-11">Review saved captures in Overview</a>
  </section>;
}
