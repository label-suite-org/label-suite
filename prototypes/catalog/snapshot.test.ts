import { expect, it } from "vitest";
import { browserProps, initialTracks, readiness } from "./fixtures";
import { displayDate, fromSnapshot } from "./snapshot";

it("preserves recorded readiness and missing values without inventing dates, durations or reviews", () => {
  const fixture = browserProps(initialTracks);
  const catalog = fromSnapshot({
    workspace: "Test workspace", capturedAt: "2026-11-09T12:00:00Z",
    artists: fixture.artists,
    releases: fixture.releases.map(release => ({ ...release, release_date: null })),
    tracks: [{ ...fixture.tracks[0], duration: null, position: null, track_ready: false, track_missing: "Rights", has_audio: true }],
  });
  const track = catalog.tracks[0];
  expect(track.artist).toBe("June Vale");
  expect(displayDate(track.date)).toBe("Date not entered");
  expect(track.duration).toBe("Duration not entered");
  expect(readiness(track)).toBe("Needs attention");
  expect(track.sourceMissing).toBe("Rights");
  expect(track.reviewed).toBe(false);
  expect(track.notes).toBe("");
  expect(catalog.reference.canMutate).toBe(false);
  expect(catalog.reference.tracks[0].position).toBeNull();
});
