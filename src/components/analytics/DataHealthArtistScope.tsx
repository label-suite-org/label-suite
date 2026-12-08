import { analyticsSectionHref } from "../../lib/analytics-workspace";
import { FieldLabel } from "../ui/field";
import { Select } from "../ui/select";

/** Artist scope for Data Health: it opens dated snapshot evidence and preselects the native import artist. */
export default function DataHealthArtistScope({ artists, selectedArtistId }: {
  artists: readonly { id: string; name: string }[];
  selectedArtistId?: string;
}) {
  function chooseArtist(artistId: string | null) {
    if ((artistId || undefined) === selectedArtistId) return;
    const url = new URL(window.location.href);
    if (artistId) url.searchParams.set("artist", artistId);
    else url.searchParams.delete("artist");
    // A release belongs to one artist, so changing the artist clears it, as the analytics filters do.
    url.searchParams.delete("release");
    window.location.assign(analyticsSectionHref("data-health", url));
  }

  const options = [{ value: "", label: "All artists" }, ...artists.map((artist) => ({ value: artist.id, label: artist.name }))];
  // Keep a scope from an old link visible even when the artist is not in this workspace's roster.
  if (selectedArtistId && !artists.some((artist) => artist.id === selectedArtistId)) {
    options.push({ value: selectedArtistId, label: "Unknown artist" });
  }

  return (
    <div className="grid gap-1.5 sm:max-w-xs">
      <FieldLabel htmlFor="data-health-artist-scope">Artist scope</FieldLabel>
      <Select
        id="data-health-artist-scope"
        value={selectedArtistId ?? ""}
        onValueChange={chooseArtist}
        options={options}
        placeholder="All artists"
        className="w-full max-md:h-11"
      />
      <p className="text-sm text-muted-foreground">Shows dated track snapshot evidence and preselects the native import artist.</p>
    </div>
  );
}
