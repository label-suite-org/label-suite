import { createHash, randomUUID } from "node:crypto";
import { pool } from "../lib/db";
import { jobStore } from "./jobs";
import { normalizeSoundcharts, soundchartsBudgetBlock, soundchartsLimits, soundchartsRequest, soundchartsSettings, soundchartsTargets, soundchartsToken, soundchartsUsage } from "./soundcharts-core";

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function enqueueSoundchartsSyncs(now = new Date()) {
  const orgId = process.env.SOUNDCHARTS_ORG_ID;
  if (!orgId || !process.env.SOUNDCHARTS_CLIENT_ID || !process.env.SOUNDCHARTS_CLIENT_SECRET) return 0;
  const { rows } = await pool.query(`select c.id from label_suite.integration_connections c
    join label_suite.integration_providers p on p.id=c.provider_id and p.org_id=c.org_id
    where c.org_id=$1 and c.org_id=label_suite.current_org_id() and p.key='soundcharts'
    and c.status='connected' and c.settings->>'enabled'='true'`, [orgId]);
  for (const row of rows) await jobStore.enqueue({ orgId, jobType: "soundcharts_sync", trigger: "scheduled", payload: { connectionId: row.id }, idempotencyKey: `${row.id}:${Math.floor(now.getTime() / 3_600_000)}`, maxAttempts: 1 });
  return rows.length;
}

export async function syncSoundcharts(orgId: string, connectionId: string, abort: AbortSignal) {
  if (orgId !== process.env.SOUNDCHARTS_ORG_ID) return { skipped: "not_configured" };
  const client = await pool.connect();
  const signal = AbortSignal.any([abort, AbortSignal.timeout(240_000)]);
  let locked = false, transaction = false, destroyed = false;
  let requested = 0, cached = 0, observations = 0, incomplete = 0;
  try {
    await client.query("select set_config('app.current_org_id',$1,false)", [orgId]);
    // All connections sharing these server credentials use one lock and one request ledger.
    locked = (await client.query("select pg_try_advisory_lock(hashtextextended('soundcharts-account',94)) as acquired")).rows[0].acquired;
    if (!locked) return { skipped: "already_running" };
    const connection = (await client.query(`select c.* from label_suite.integration_connections c
      join label_suite.integration_providers p on p.id=c.provider_id and p.org_id=c.org_id
      where c.org_id=$1 and c.id=$2 and c.status='connected' and p.key='soundcharts'`, [orgId, connectionId])).rows[0];
    if (!connection) return { skipped: "not_connected" };
    const settings = soundchartsSettings.parse(connection.settings);
    if (!settings.enabled) return { skipped: "disabled" };
    const targets = soundchartsTargets(settings);
    // Verify every local identity before spending any requests.
    for (const artist of settings.artists) {
      if (!(await client.query("select id from label_suite.artists where org_id=$1 and id=$2", [orgId, artist.artistId])).rowCount) throw new Error("Soundcharts artist mapping is outside this workspace");
      for (const song of artist.songs) {
        if (!(await client.query(`select t.id from label_suite.tracks t join label_suite.releases r on r.id=t.release_id and r.org_id=t.org_id where t.org_id=$1 and t.id=$2 and r.artist_id=$3`, [orgId, song.trackId, artist.artistId])).rowCount) throw new Error("Soundcharts song mapping is outside this artist's catalogue");
      }
    }
    let token: string | undefined;
    for (const target of targets) {
      signal.throwIfAborted();
      const key = `${target.uuid}:${target.metric}`;
      // Attempts (including uncertain failures) are cached, so restarts never cause a retry storm.
      const recent = await client.query(`select processing_status from label_suite.raw_integration_events where org_id=$1 and provider_key='soundcharts'
        and event_type='request' and payload->>'key'=$2 and received_at>now()-interval '24 hours' order by received_at desc limit 1`, [orgId, key]);
      if (recent.rowCount) { cached++; if (recent.rows[0].processing_status !== 'processed') incomplete++; continue; }
      token ??= await soundchartsToken(signal);
      const usage = soundchartsUsage.parse(await soundchartsRequest("/api/v2/team/usage", token, signal));
      const counts = (await client.query(`select count(*) filter (where received_at>now()-interval '24 hours')::int as day,
        count(*)::int as rolling from label_suite.raw_integration_events where org_id=$1 and provider_key='soundcharts'
        and event_type='request' and received_at>now()-interval '31 days'`, [orgId])).rows[0];
      const blocked = soundchartsBudgetBlock(counts.day, counts.rolling, usage, new Date());
      await client.query(`update label_suite.integration_connections set settings=jsonb_set(settings,'{usage}',$3::jsonb),last_checked_at=now() where org_id=$1 and id=$2`, [orgId, connectionId, JSON.stringify({ ...usage.object, day: counts.day, rolling31Days: counts.rolling, blocked })]);
      if (blocked) return { requested, cached, observations, paused: blocked };
      const eventId = `sc_${randomUUID()}`;
      const evidence = { key, artistId: target.artistId, trackId: target.trackId, metric: target.metric, label: target.label, platform: target.platform };
      // Autocommit BEFORE the network call. Crashes/timeouts spend a reservation permanently.
      await client.query(`insert into label_suite.raw_integration_events
        (id,org_id,connection_id,provider_key,event_type,idempotency_key,payload,payload_hash)
        values ($1,$2,$3,'soundcharts','request',$1,$4::jsonb,$5)`, [eventId, orgId, connectionId, JSON.stringify(evidence), hash(evidence)]);
      requested++;
      try {
        const end = new Date(), start = new Date(end.getTime() - 89 * 86400000);
        const query = new URLSearchParams({ startDate: start.toISOString().slice(0,10), endDate: end.toISOString().slice(0,10), offset: "0", limit: "100", sort: "desc" });
        const body = await soundchartsRequest(`${target.path}?${query}`, token, signal);
        const normalized = normalizeSoundcharts(target, body);
        const runId = `air_${randomUUID()}`;
        await client.query("begin"); transaction = true;
        await client.query(`insert into label_suite.analytics_import_runs (id,org_id,source,artist_id,track_id,mode,status,completed_at,rows_imported,metadata)
          values ($1,$2,'soundcharts',$3,$4,'sync','completed',now(),$5,$6::jsonb)`, [runId,orgId,target.artistId,target.trackId,normalized.rows.length,JSON.stringify({ eventId, metric: target.metric, truncated: normalized.truncated, coverage: "provider_observations_only" })]);
        for (const row of normalized.rows) {
          const dimensions = { date: row.date, platform: target.platform, identifier: row.identifier, label: target.label, semantics: target.trackId ? "cumulative_snapshot" : target.metric === "monthly_listeners" ? "rolling_28_days" : "snapshot" };
          const rowKey = `${target.uuid}:${row.identifier}:${row.date}`;
          await client.query(`insert into label_suite.analytics_metric_rows
            (id,org_id,source,widget_key,artist_id,track_id,row_key,row_hash,requested_date_range,requested_aggregation,dimensions,metrics,raw_row,first_seen_run_id,last_seen_run_id)
            values ($1,$2,'soundcharts',$3,$4,$5,$6,$7,'provider_observations','snapshot',$8::jsonb,$9::jsonb,$10::jsonb,$11,$11)
            on conflict (org_id,source,widget_key,requested_aggregation,requested_date_range,row_key)
            do update set row_hash=excluded.row_hash,dimensions=excluded.dimensions,metrics=excluded.metrics,raw_row=excluded.raw_row,last_seen_run_id=excluded.last_seen_run_id,last_seen_at=now()`,
          [`amr_${randomUUID()}`,orgId,`soundcharts:${target.metric}`,target.artistId,target.trackId,rowKey,hash(row),JSON.stringify(dimensions),JSON.stringify({ [`sc_${target.metric}`]: row.value }),JSON.stringify({ date: row.date, identifier: row.identifier, value: String(row.value) }),runId]);
        }
        await client.query(`update label_suite.raw_integration_events set payload=$3::jsonb,payload_hash=$4,processing_status='processed' where org_id=$1 and id=$2`, [orgId,eventId,JSON.stringify({ ...evidence, body, truncated: normalized.truncated }),hash(body)]);
        await client.query("commit"); transaction = false;
        observations += normalized.rows.length;
      } catch (error) {
        if (transaction) { await client.query("rollback"); transaction = false; }
        // Never store upstream bodies or credentials in error summaries.
        await client.query(`update label_suite.raw_integration_events set processing_status='failed',processing_error='Soundcharts fetch or persistence failed; no automatic retry' where org_id=$1 and id=$2`,[orgId,eventId]);
        throw error;
      }
    }
    if (!incomplete && requested > 0) await client.query(`update label_suite.integration_connections set last_successful_sync_at=now(),last_checked_at=now() where org_id=$1 and id=$2`, [orgId,connectionId]);
    return { requested, cached, observations, incomplete };
  } finally {
    try {
      if (transaction) await client.query("rollback");
      if (locked) await client.query("select pg_advisory_unlock(hashtextextended('soundcharts-account',94))");
      await client.query("reset app.current_org_id");
    } catch { client.release(true); destroyed = true; }
    if (!destroyed) client.release();
  }
}
