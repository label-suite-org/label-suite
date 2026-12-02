import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../lib/db";
import { analytics_metric_rows as metrics, artists, tracks, integration_connections as connections, integration_providers as providers, raw_integration_events as events } from "../db/schema";
import { soundchartsLimits } from "./soundcharts-core";

/** Database only: rendering a page never calls the provider. */
export async function soundchartsStatus(orgId: string, artistId?: string) {
  const connected = await db.select({ id: connections.id, status: connections.status, settings: connections.settings, lastSyncedAt: connections.last_successful_sync_at }).from(connections)
    .innerJoin(providers,and(eq(providers.id,connections.provider_id),eq(providers.org_id,orgId)))
    .where(and(eq(connections.org_id,orgId),eq(providers.key,"soundcharts")));
  if (!connected.length) return null;
  const rows = await db.select({ artist: artists.name, song: tracks.title, date: sql<string>`${metrics.dimensions}->>'date'`, platform: sql<string>`${metrics.dimensions}->>'platform'`,
    label: sql<string>`${metrics.dimensions}->>'label'`, identifier: sql<string>`${metrics.dimensions}->>'identifier'`, value: metrics.metrics, fetchedAt: metrics.last_seen_at,
    identity: sql<string>`${metrics.artist_id} || ':' || coalesce(${metrics.track_id},'') || ':' || ${metrics.widget_key} || ':' || (${metrics.dimensions}->>'identifier')`,
  }).from(metrics).innerJoin(artists,and(eq(artists.org_id,orgId),eq(artists.id,metrics.artist_id)))
    .leftJoin(tracks,and(eq(tracks.org_id,orgId),eq(tracks.id,metrics.track_id)))
    .where(and(eq(metrics.org_id,orgId),eq(metrics.source,"soundcharts"),artistId ? eq(metrics.artist_id,artistId) : undefined))
    .orderBy(desc(sql`${metrics.dimensions}->>'date'`));
  const latest = new Map<string, typeof rows[number]>();
  for (const row of rows) if (!latest.has(row.identity)) latest.set(row.identity,row);
  const [counts] = await db.select({ day: sql<number>`count(*) filter (where ${events.received_at}>now()-interval '24 hours')::int`, rolling: sql<number>`count(*)::int`,
    failures: sql<number>`count(*) filter (where ${events.processing_status}<>'processed' and ${events.received_at}>now()-interval '24 hours')::int` })
    .from(events).where(and(eq(events.org_id,orgId),eq(events.provider_key,"soundcharts"),eq(events.event_type,"request"),sql`${events.received_at}>now()-interval '31 days'`));
  return { connections: connected, counts, limits: soundchartsLimits, rows: [...latest.values()].map(row => ({ ...row, count: Object.values(row.value)[0] ?? null })) };
}
