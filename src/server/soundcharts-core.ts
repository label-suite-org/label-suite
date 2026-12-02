import { z } from "zod";

export const soundchartsLimits = { day: 100, rolling31Days: 3000, reserve: 1000, cacheHours: 24 } as const;
export const soundchartsSettings = z.object({
  enabled: z.boolean().default(false),
  artists: z.array(z.object({
    artistId: z.string().min(1), soundchartsId: z.uuid(),
    songs: z.array(z.object({ trackId: z.string().min(1), soundchartsId: z.uuid() })).max(100).default([]),
  })).max(20),
});
export type SoundchartsSettings = z.infer<typeof soundchartsSettings>;
export type SoundchartsTarget = { artistId: string; trackId: string | null; uuid: string; platform: string; metric: string; label: string; path: string };
export function soundchartsTargets(settings: SoundchartsSettings): SoundchartsTarget[] {
  const targets: SoundchartsTarget[] = [];
  const unique = new Set<string>();
  const localTracks = new Set<string>();
  for (const artist of settings.artists) {
    const add = (uuid: string, trackId: string | null, platform: string, metric: string, label: string, path: string) => {
      // One explicit local mapping per remote recording; never double-count release aliases.
      const key = `${uuid}:${metric}`;
      if (unique.has(key)) throw new Error("Duplicate Soundcharts identity mapping");
      unique.add(key);
      targets.push({ artistId: artist.artistId, trackId, uuid, platform, metric, label, path });
    };
    add(artist.soundchartsId, null, "spotify", "monthly_listeners", "Spotify monthly listeners (rolling 28 days)", `/api/v2/artist/${artist.soundchartsId}/streaming/spotify/listening`);
    for (const platform of ["spotify", "instagram"]) add(artist.soundchartsId, null, platform, `${platform}_followers`, `${platform === "spotify" ? "Spotify" : "Instagram"} followers`, `/api/v2/artist/${artist.soundchartsId}/audience/${platform}`);
    for (const song of artist.songs) {
      if (localTracks.has(song.trackId)) throw new Error("Duplicate local Soundcharts recording mapping");
      localTracks.add(song.trackId);
      for (const [platform, metric, label] of [
        ["spotify", "spotify_streams_total", "Spotify cumulative streams"],
        ["youtube", "youtube_views_total", "YouTube cumulative views"],
        ["tiktok", "tiktok_videos_total", "TikTok videos using this song"],
        ["instagram", "instagram_reels_total", "Instagram reels using this song"],
        ["shazam", "shazam_total", "Shazam cumulative count"],
      ]) add(song.soundchartsId, song.trackId, platform, metric, label, `/api/v2/song/${song.soundchartsId}/audience/${platform}`);
    }
  }
  // Fail before making any request rather than starving later artists every day.
  if (targets.length > Math.floor(soundchartsLimits.rolling31Days / 31)) throw new Error("Soundcharts roster exceeds the daily request allocation; reduce mapped songs or artists");
  return targets;
}

export const soundchartsUsage = z.object({ object: z.object({
  quota: z.object({ limit: z.number().int().nonnegative(), used: z.number().int().nonnegative(), remaining: z.number().int().nonnegative(), endPeriodDate: z.iso.datetime({ offset: true }).nullable() }),
  rateLimit: z.object({ remaining: z.number().int().nonnegative() }),
}) });
export function soundchartsBudgetBlock(day: number, rolling: number, usage: z.infer<typeof soundchartsUsage>, now: Date): string | null {
  if (day >= soundchartsLimits.day) return "Daily request limit reached";
  if (rolling >= soundchartsLimits.rolling31Days) return "Rolling 31-day request limit reached";
  if (usage.object.quota.endPeriodDate && Date.parse(usage.object.quota.endPeriodDate) <= now.getTime()) return "Provider quota period needs refreshing";
  if (usage.object.quota.remaining <= soundchartsLimits.reserve) return "Shared Soundcharts allowance reserved; sync paused";
  if (usage.object.rateLimit.remaining < 1) return "Soundcharts minute limit reached; sync paused";
  return null;
}

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const date = z.string().refine(value => Number.isFinite(Date.parse(value)), "Invalid observation date");
const plots = z.object({ identifier: z.string().min(1), value: count.nullable() });
const envelope = z.object({
  items: z.array(z.object({ date, value: count.nullish(), followerCount: count.nullish(), plots: z.array(plots).optional() })).max(100),
  errors: z.array(z.unknown()).optional(),
  page: z.object({ total: z.number().nonnegative().optional(), next: z.string().nullable().optional() }).optional(),
});
export function normalizeSoundcharts(target: SoundchartsTarget, body: unknown) {
  const parsed = envelope.parse(body);
  if (parsed.errors?.length) throw new Error("Soundcharts returned provider errors");
  const rows = parsed.items.flatMap(item => {
    const values = target.trackId ? item.plots : [{ identifier: target.uuid, value: target.metric === "monthly_listeners" ? item.value : item.followerCount }];
    if (!values) throw new Error("Soundcharts metric shape is unsupported");
    return values.filter(plot => plot.value !== null).map(plot => ({
      date: new Date(item.date).toISOString(), identifier: plot.identifier,
      value: count.parse(plot.value),
    }));
  });
  return { rows, truncated: Boolean(parsed.page?.next) || (parsed.page?.total ?? parsed.items.length) > parsed.items.length };
}

/** Fixed destinations, bounded responses, no implicit retries or redirects. */
export async function soundchartsRequest(path: string, token: string, signal: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(`https://customer.api.soundcharts.com${path}`, { redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]), headers: { Authorization: `Bearer ${token}` } });
  } catch { throw new Error("Soundcharts request failed or timed out; no automatic retry"); }
  if (!response.ok) throw new Error(`Soundcharts HTTP ${response.status}; no automatic retry`);
  const text = await response.text();
  if (text.length > 2_000_000) throw new Error("Soundcharts response exceeds the import limit");
  return JSON.parse(text) as unknown;
}
export async function soundchartsToken(signal: AbortSignal) {
  const id = process.env.SOUNDCHARTS_CLIENT_ID, secret = process.env.SOUNDCHARTS_CLIENT_SECRET;
  if (!id || !secret) throw new Error("Soundcharts API credentials are not configured");
  const body = new URLSearchParams({ grant_type: "client_credentials", ...(process.env.SOUNDCHARTS_TEAM_ID ? { team_id: process.env.SOUNDCHARTS_TEAM_ID } : {}) });
  const response = await fetch("https://account.soundcharts.com/oauth/token", { method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!response.ok) throw new Error(`Soundcharts authentication failed (HTTP ${response.status})`);
  return z.object({ access_token: z.string().min(1) }).parse(await response.json()).access_token;
}
