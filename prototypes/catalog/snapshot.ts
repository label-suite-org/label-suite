import type { ComponentProps } from "react";
import type { CatalogBrowser } from "../../src/components/catalog/CatalogBrowser";
import { browserProps, initialTracks, type Track } from "./fixtures";

type BrowserProps = ComponentProps<typeof CatalogBrowser>;
export type Snapshot = Pick<BrowserProps, "artists" | "releases"> & {
  capturedAt: string;
  workspace: string;
  tracks: (BrowserProps["tracks"][number] & { has_audio: boolean })[];
};
export type CatalogData = {
  artists: BrowserProps["artists"];
  releases: BrowserProps["releases"];
  tracks: Track[];
  reference: BrowserProps;
  capturedAt?: string;
  workspace?: string;
};
export const demoData: CatalogData = {
  ...browserProps(initialTracks),
  tracks: initialTracks,
  reference: browserProps(initialTracks),
};

export function fromSnapshot(snapshot: Snapshot): CatalogData {
  const releaseById = new Map(snapshot.releases.map((item) => [item.id, item]));
  const artistById = new Map(snapshot.artists.map((item) => [item.id, item]));
  return {
    artists: snapshot.artists,
    releases: snapshot.releases,
    workspace: snapshot.workspace,
    capturedAt: snapshot.capturedAt,
    reference: {
      artists: snapshot.artists,
      releases: snapshot.releases,
      tracks: snapshot.tracks,
      canMutate: false,
    },
    tracks: snapshot.tracks.map((track) => {
      const release = releaseById.get(track.release_id ?? "");
      const artist = artistById.get(release?.artist_id ?? "");
      return {
        id: track.id,
        title: track.title,
        artist: artist?.name ?? "Artist not linked",
        artistId: artist?.id ?? "",
        release: release?.title ?? "Release not linked",
        releaseId: release?.id ?? "",
        position: track.position ?? 0,
        duration:
          track.duration == null
            ? "Duration not entered"
            : `${Math.floor(track.duration / 60)}:${String(track.duration % 60).padStart(2, "0")}`,
        date: release?.release_date ?? "",
        isrc: track.isrc ?? "",
        audio: track.has_audio,
        reviewed: false,
        notes: "",
        cover: release?.cover_art_url ?? artist?.image_url,
        sourceReady: track.track_ready,
        sourceMissing: track.track_missing,
      };
    }),
  };
}

export function displayDate(value: string, long = false) {
  if (!value) return "Date not entered";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: long ? "long" : "short",
        year: "numeric",
      });
}
