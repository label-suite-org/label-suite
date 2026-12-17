import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import type { ReviewVersion } from "../../lib/music-review";
import { GuestReviewPage } from "./GuestReviewPage";
import { MusicReviewHome } from "./MusicReviewHome";
import { TrackReview } from "./TrackReview";

const meta = {
  title: "Music review/Alpha",
  beforeEach: () => {
    const original = window.fetch;
    window.fetch = async () => Response.json({ error: "Preview only. Nothing was saved." }, { status: 503 });
    return () => { window.fetch = original; };
  },
  parameters: { docs: { description: { component: "The workspace and guest views of the Music review alpha. Fictional records; requests fail locally, so playback shows its error state." } } },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const peaks = Array.from({ length: 200 }, (_, index) => Math.round(55 + 45 * Math.sin(index / 9) * Math.cos(index / 31)));
const version: ReviewVersion = {
  id: "story-v2", number: 2, status: "ready", durationMs: 214_000, peaks, createdAt: "2026-12-02T10:00:00.000Z", comments: [],
  fileName: "Low Tide mix 2.wav", sizeBytes: 61_000_000, codec: "pcm_s24le", sampleRate: 48_000, channels: 2,
  integratedLufs: -14.2, truePeakDbtp: -0.8, gainDb: -1.8, error: null,
};
const first: ReviewVersion = {
  ...version, id: "story-v1", number: 1, fileName: "Low Tide mix 1.wav", createdAt: "2026-12-01T10:00:00.000Z",
  comments: [{ id: "story-comment", authorName: "Alex Morgan", body: "The vocal is a little quiet here.", timecodeMs: 73_000, createdAt: "2026-12-01T12:00:00.000Z" }],
};
const failed: ReviewVersion = {
  ...version, id: "story-v3", number: 3, status: "failed", fileName: "notes.wav", durationMs: 0, peaks: [], sampleRate: null,
  integratedLufs: null, truePeakDbtp: null, gainDb: null, error: "This file is not a WAV, AIFF or FLAC recording.",
};

export const Guest: Story = {
  render: () => <div className="mx-auto max-w-3xl p-4"><GuestReviewPage review={{ title: "Low Tide", versions: [version, first] }} apiBase="/story" /></div>,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No comments on this version yet.")).toBeVisible();
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Version" }), "story-v1");
    await expect(canvas.getByText("The vocal is a little quiet here.")).toBeVisible();
  },
};
export const GuestBeforeFirstMix: Story = {
  render: () => <div className="mx-auto max-w-3xl p-4"><GuestReviewPage review={{ title: "Low Tide", versions: [] }} apiBase="/story" /></div>,
};
export const TrackWithFailedVersion: Story = {
  render: () => <TrackReview canMutate origin="https://labels.example" timeZone="Europe/Copenhagen"
    initialReview={{ trackId: "story-track", title: "Low Tide", linkPath: `/review/story/${"a".repeat(64)}`, versions: [failed, version, first] }} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText(failed.error!)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Revoke" }));
    const dialog = within(document.body);
    await expect(await dialog.findByText("Revoke this share link?")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  },
};
export const WorkspaceOff: Story = {
  render: () => <MusicReviewHome initialEnabled={false} isOwner storageReady tracks={[]} feedback={[]} timeZone="Europe/Copenhagen" />,
};
export const WorkspaceOn: Story = {
  render: () => <MusicReviewHome initialEnabled isOwner storageReady timeZone="Europe/Copenhagen"
    tracks={[
      { id: "story-track", title: "Low Tide", version: null, releaseTitle: "Low Tide", versionCount: 2 },
      { id: "story-track-2", title: "Harbour", version: "Instrumental", releaseTitle: null, versionCount: 0 },
    ]}
    feedback={[{ id: "story-feedback", source: "guest", message: "I could not find the older mix.", trackTitle: "Low Tide", createdAt: "2026-12-02T12:00:00.000Z" }]} />,
};
