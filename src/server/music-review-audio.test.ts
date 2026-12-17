import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeReviewPreview, measureReviewAudio, parseLoudness, probeReviewAudio, reviewGain, runMediaTool, WaveformPeaks } from "./music-review-audio";

it("matches loudness to the target without passing the true-peak ceiling", () => {
  expect(reviewGain(-9, -0.3)).toBe(-7);
  expect(reviewGain(-20, -10)).toBe(4);
  expect(reviewGain(-20, -2)).toBe(1);
  expect(reviewGain(null, null)).toBe(0);
});

it("reads the loudness summary and treats silence as unmeasurable", () => {
  const summary = (lufs: string, peak: string) => `x\n  Integrated loudness:\n    I:         ${lufs} LUFS\n  True peak:\n    Peak:       ${peak} dBFS\n`;
  expect(parseLoudness(summary("-14.2", "-0.8"))).toEqual({ integratedLufs: -14.2, truePeakDbtp: -0.8 });
  expect(parseLoudness(summary("-70.0", "-inf"))).toEqual({ integratedLufs: null, truePeakDbtp: null });
  expect(() => parseLoudness("nothing")).toThrow("invalid_audio");
});

it("builds the same waveform however the samples are split", () => {
  const pcm = Buffer.alloc(1600);
  for (let index = 400; index < 800; index++) pcm.writeInt16LE(-1000, index * 2);
  const whole = new WaveformPeaks(), split = new WaveformPeaks();
  whole.push(pcm);
  for (const byte of pcm) split.push(Buffer.from([byte]));
  expect(whole.result()).toEqual([0, 100]);
  expect(split.result()).toEqual(whole.result());
});

const hasTools = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
// CI installs ffmpeg, so a missing tool must fail there instead of skipping.
describe.skipIf(!hasTools && !process.env.CI)("with real ffmpeg", () => {
  let directory: string;
  const signal = new AbortController().signal;
  const generate = (name: string, ...args: string[]) => {
    const path = join(directory, name);
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", ...args, "-y", path]);
    return path;
  };
  beforeAll(async () => { directory = await mkdtemp(join(tmpdir(), "music-review-test-")); });
  afterAll(() => rm(directory, { recursive: true, force: true }));

  it.each([["wav", "pcm_s24le"], ["aiff", "pcm_s16be"], ["flac", "flac"]])("processes %s into a level-matched AAC preview", async (extension, codec) => {
    const source = generate(`tone.${extension}`, "sine=frequency=997:duration=6:sample_rate=44100", "-ac", "2", "-c:a", codec);
    expect(await probeReviewAudio(source, signal)).toEqual({ codec, sampleRate: 44100, channels: 2 });
    const measured = await measureReviewAudio(source, signal);
    expect(measured.durationMs).toBe(6000);
    expect(measured.peaks).toHaveLength(120);
    const gain = reviewGain(measured.integratedLufs, measured.truePeakDbtp);
    const preview = join(directory, `${extension}.m4a`);
    await encodeReviewPreview(source, preview, gain, signal);
    const check = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", preview, "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr.toString();
    expect(check).toContain("Audio: aac");
    expect(parseLoudness(check).integratedLufs).toBeCloseTo(-16, 0);
  });

  it("rejects files that are not lossless audio, whatever they are called", async () => {
    const renamed = join(directory, "page.wav");
    await writeFile(renamed, "<html>not audio</html>");
    await expect(probeReviewAudio(renamed, signal)).rejects.toMatchObject({ code: "unsupported_format", retryable: false });
    const playlist = join(directory, "playlist.wav");
    await writeFile(playlist, "#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1/secret.wav\n");
    await expect(probeReviewAudio(playlist, signal)).rejects.toMatchObject({ code: "unsupported_format" });
    const surround = generate("surround.wav", "anullsrc=channel_layout=5.1:sample_rate=48000", "-t", "1");
    await expect(probeReviewAudio(surround, signal)).rejects.toMatchObject({ code: "unsupported_channels" });
  });

  it("stops a tool that runs too long or is interrupted", async () => {
    await expect(runMediaTool("sleep", ["5"], { signal, timeoutMs: 50 })).rejects.toMatchObject({ code: "processing_limit" });
    await expect(runMediaTool("sleep", ["5"], { signal: AbortSignal.timeout(50), timeoutMs: 5000 })).rejects.toMatchObject({ code: "interrupted", retryable: true });
    await expect(runMediaTool("no-such-media-tool", [], { signal, timeoutMs: 5000 })).rejects.toMatchObject({ code: "media_tools_missing" });
  });
});
