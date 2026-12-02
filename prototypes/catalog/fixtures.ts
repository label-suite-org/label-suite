import type { ComponentProps } from "react";
import type { CatalogBrowser } from "../../src/components/catalog/CatalogBrowser";

export type Track = {
  id: string;
  title: string;
  artist: string;
  artistId: string;
  release: string;
  releaseId: string;
  position: number;
  duration: string;
  date: string;
  isrc: string;
  audio: boolean;
  reviewed: boolean;
  notes: string;
  cover?: string | null;
  sourceReady?: boolean | null;
  sourceMissing?: string | null;
};

export const artists = [
  { id: "june", name: "June Vale", image_url: null },
  { id: "eli", name: "Eli Moss", image_url: null },
  { id: "mara", name: "Mara North", image_url: null },
];
export const releases = [
  {
    id: "low-tide",
    title: "Low Tide",
    artist_id: "june",
    artist_name: "June Vale",
    release_date: "2027-03-12",
  },
  {
    id: "soft-signal",
    title: "Soft Signal",
    artist_id: "eli",
    artist_name: "Eli Moss",
    release_date: "2027-04-09",
  },
  {
    id: "pale-hours",
    title: "Pale Hours",
    artist_id: "mara",
    artist_name: "Mara North",
    release_date: "2027-05-21",
  },
];
const titles = [
  ["Low Tide", "Glass House", "After the Rain", "Open Water"],
  ["Soft Signal", "Passing Through", "Still Here", "The Space Between Us"],
  [
    "Pale Hours",
    "Northbound",
    "A Place to Return to When the City Falls Asleep",
    "Morning Again",
  ],
];
export const initialTracks: Track[] = releases.flatMap((release, r) =>
  titles[r].map((title, t) => ({
    id: `${release.id}-${t + 1}`,
    title,
    artist: release.artist_name,
    artistId: release.artist_id,
    release: release.title,
    releaseId: release.id,
    position: t + 1,
    duration: ["3:42", "4:08", "3:16", "5:01"][t],
    date: release.release_date,
    isrc: t === 1 ? "" : `DEMO-${r + 1}-${t + 1}`,
    audio: t !== 2,
    reviewed: t === 3,
    notes: t === 1 ? "Awaiting the final identifier from distribution." : "",
  })),
);
export function readiness(track: Track) {
  if (track.sourceReady !== undefined)
    return track.sourceReady === null
      ? "Not assessed"
      : track.sourceReady
        ? "Ready"
        : "Needs attention";
  return !track.audio
    ? "Missing audio"
    : !track.isrc
      ? "Missing ISRC"
      : "Metadata complete";
}
// Adapt only fictional fixture data; the reference imports the production component unchanged.
export function browserProps(
  tracks: Track[],
): ComponentProps<typeof CatalogBrowser> {
  return {
    artists,
    canMutate: false,
    releases: releases.map((release) => ({
      ...release,
      format: "EP",
      status: "draft",
      upc_ean: null,
      cover_art_url: null,
      release_ready: false,
      parent_release_id: null,
    })),
    tracks: tracks.map((track) => ({
      id: track.id,
      title: track.title,
      release_id: track.releaseId,
      position: track.position,
      version: null,
      isrc: track.isrc || null,
      audio_url: null,
      duration:
        Number(track.duration.split(":")[0]) * 60 +
        Number(track.duration.split(":")[1]),
      track_ready: false,
      track_missing: "Audio",
      work_id: null,
      work_title: null,
    })),
  };
}
