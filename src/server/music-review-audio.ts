import { spawn } from "node:child_process";
import { REVIEW_LIMITS, REVIEW_PEAK_CEILING_DBTP, REVIEW_TARGET_LUFS } from "../lib/music-review";

/** An expected processing failure. The message is the code, so job logs never carry ffmpeg output. */
export class ReviewAudioError extends Error {
  constructor(public readonly code: string, public readonly retryable = false) {
    super(code);
    this.name = "ReviewAudioError";
  }
}

export interface ReviewMeasurement {
  durationMs: number;
  integratedLufs: number | null;
  truePeakDbtp: number | null;
  peaks: number[];
}
export interface ReviewProbe { codec: string; sampleRate: number; channels: number }

const INPUT = ["-protocol_whitelist", "file,pipe", "-format_whitelist", "wav,w64,aiff,flac"];
const PCM_RATE = 8000;
const PEAK_COUNT = 1000;
const CPU_SECONDS = 900;
const MEMORY_KIB = 2 * 1024 * 1024;

interface RunOptions { signal: AbortSignal; timeoutMs: number; onStdout?: (chunk: Buffer) => void }

/**
 * Runs one media tool with low priority and CPU, memory and wall-clock limits.
 * It gets no application environment, and its output is bounded.
 */
export async function runMediaTool(tool: string, args: string[], options: RunOptions): Promise<{ stdout: string; stderr: string }> {
  // macOS has no address-space limit; production and CI run Linux.
  const memory = process.platform === "linux" ? `ulimit -v ${MEMORY_KIB} && ` : "";
  const child = spawn("/bin/sh", ["-c", `ulimit -t ${CPU_SECONDS} && ${memory}exec nice -n 19 "$@"`, "sh", tool, ...args], {
    env: { PATH: process.env.PATH, LC_ALL: "C" }, stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "", stderr = "", timedOut = false;
  child.stdout.on("data", (chunk: Buffer) => {
    if (options.onStdout) options.onStdout(chunk);
    else if (stdout.length < 64 * 1024) stdout += chunk;
  });
  child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk).slice(-16 * 1024); });
  const kill = () => child.kill("SIGKILL");
  const timer = setTimeout(() => { timedOut = true; kill(); }, options.timeoutMs);
  options.signal.addEventListener("abort", kill, { once: true });
  if (options.signal.aborted) kill();
  try {
    const { code, signal } = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code, signal) => resolve({ code, signal }));
    });
    if (options.signal.aborted) throw new ReviewAudioError("interrupted", true);
    if (timedOut || signal === "SIGXCPU" || signal === "SIGKILL") throw new ReviewAudioError("processing_limit");
    if (code === 126 || code === 127) throw new ReviewAudioError("media_tools_missing");
    if (code !== 0) throw new ReviewAudioError("invalid_audio");
    return { stdout, stderr };
  } finally {
    clearTimeout(timer);
    options.signal.removeEventListener("abort", kill);
  }
}

/** Checks content, not the file name. */
export async function probeReviewAudio(path: string, signal: AbortSignal): Promise<ReviewProbe> {
  let output: string;
  try {
    ({ stdout: output } = await runMediaTool("ffprobe", [
      "-v", "error", ...INPUT, "-select_streams", "a:0",
      "-show_entries", "format=duration:stream=codec_name,sample_rate,channels", "-of", "json", path,
    ], { signal, timeoutMs: 60_000 }));
  } catch (error) {
    if (error instanceof ReviewAudioError && error.code === "invalid_audio") throw new ReviewAudioError("unsupported_format");
    throw error;
  }
  const { streams, format } = JSON.parse(output) as {
    streams?: { codec_name?: string; sample_rate?: string; channels?: number }[]; format?: { duration?: string };
  };
  const stream = streams?.[0];
  if (!stream?.codec_name || !/^(pcm_[a-z0-9]+|flac)$/.test(stream.codec_name)) throw new ReviewAudioError("unsupported_format");
  if (stream.channels !== 1 && stream.channels !== 2) throw new ReviewAudioError("unsupported_channels");
  if (Number(format?.duration) > REVIEW_LIMITS.durationSeconds) throw new ReviewAudioError("too_long");
  return { codec: stream.codec_name, sampleRate: Number(stream.sample_rate), channels: stream.channels };
}

/** One decode yields loudness, true peak, real duration and the waveform. */
export async function measureReviewAudio(path: string, signal: AbortSignal): Promise<ReviewMeasurement> {
  const waveform = new WaveformPeaks();
  const { stderr } = await runMediaTool("ffmpeg", [
    "-hide_banner", "-nostdin", "-nostats", "-threads", "2", ...INPUT, "-t", String(REVIEW_LIMITS.durationSeconds + 1), "-i", path,
    "-filter_complex",
    `[0:a:0]aformat=channel_layouts=stereo,asplit=2[m][p];[m]ebur128=peak=true:framelog=quiet[l];[p]aresample=${PCM_RATE},pan=mono|c0=0.5*c0+0.5*c1[w]`,
    "-map", "[l]", "-f", "null", "-", "-map", "[w]", "-f", "s16le", "pipe:1",
  ], { signal, timeoutMs: CPU_SECONDS * 1000, onStdout: chunk => waveform.push(chunk) });
  const durationMs = Math.round(waveform.samples / PCM_RATE * 1000);
  if (!durationMs) throw new ReviewAudioError("invalid_audio");
  if (durationMs > REVIEW_LIMITS.durationSeconds * 1000) throw new ReviewAudioError("too_long");
  return { durationMs, peaks: waveform.result(), ...parseLoudness(stderr) };
}

export function parseLoudness(output: string): Pick<ReviewMeasurement, "integratedLufs" | "truePeakDbtp"> {
  const summary = output.slice(output.lastIndexOf("Integrated loudness:"));
  const lufs = summary.match(/\bI:\s+(-?[\d.]+) LUFS/);
  const peak = summary.match(/\bPeak:\s+(-?(?:[\d.]+|inf)) dBFS/);
  if (!lufs || !peak) throw new ReviewAudioError("invalid_audio");
  // ebur128 reports its -70 LUFS gate when nothing was loud enough to measure.
  return {
    integratedLufs: Number(lufs[1]) <= -70 ? null : Number(lufs[1]),
    truePeakDbtp: peak[1] === "-inf" ? null : Number(peak[1]),
  };
}

/** Gain to the shared target. Quiet mixes stop at the true-peak ceiling instead of being limited. */
export function reviewGain(integratedLufs: number | null, truePeakDbtp: number | null): number {
  if (integratedLufs === null || truePeakDbtp === null) return 0;
  return Math.round(Math.min(REVIEW_TARGET_LUFS - integratedLufs, REVIEW_PEAK_CEILING_DBTP - truePeakDbtp) * 10) / 10;
}

export async function encodeReviewPreview(path: string, output: string, gainDb: number, signal: AbortSignal): Promise<void> {
  await runMediaTool("ffmpeg", [
    "-hide_banner", "-nostdin", "-nostats", "-v", "error", "-threads", "2", ...INPUT, "-t", String(REVIEW_LIMITS.durationSeconds), "-i", path,
    "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1", "-af", `aformat=channel_layouts=stereo,volume=${gainDb}dB`,
    "-ar", "48000", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", "-f", "mp4", "-y", output,
  ], { signal, timeoutMs: CPU_SECONDS * 1000 });
}

/** Keeps 50 ms maxima while streaming, then reduces them, so memory stays small for long files. */
export class WaveformPeaks {
  samples = 0;
  private readonly blocks: number[] = [];
  private carry: number | null = null;

  push(chunk: Buffer): void {
    let offset = 0;
    if (this.carry !== null && chunk.length) {
      this.add(Buffer.from([this.carry, chunk[0]]).readInt16LE(0));
      this.carry = null;
      offset = 1;
    }
    for (; offset + 1 < chunk.length; offset += 2) this.add(chunk.readInt16LE(offset));
    if (offset < chunk.length) this.carry = chunk[offset];
  }

  /** Integers from 0 to 100, relative to the loudest point. */
  result(): number[] {
    const count = Math.min(PEAK_COUNT, this.blocks.length);
    const peaks = Array.from({ length: count }, (_, index) => {
      const start = Math.floor(index * this.blocks.length / count);
      const end = Math.max(start + 1, Math.floor((index + 1) * this.blocks.length / count));
      return Math.max(...this.blocks.slice(start, end));
    });
    const loudest = Math.max(1, ...peaks);
    return peaks.map(peak => Math.round(peak / loudest * 100));
  }

  private add(sample: number): void {
    const block = Math.floor(this.samples++ / (PCM_RATE / 20));
    this.blocks[block] = Math.max(this.blocks[block] ?? 0, Math.abs(sample));
  }
}
