# Soundcharts observations and request budget

The existing durable worker imports explicitly mapped Soundcharts artists and
recordings. Analytics Overview, Audience, Discovery and Data Health read saved
PostgreSQL observations. Page loads never call Soundcharts. No new service,
dependency, migration, catalogue crawl or premium endpoint is involved.

## Configure

Use a dedicated API client, not an interactive MCP credential. Put
`SOUNDCHARTS_CLIENT_ID`, `SOUNDCHARTS_CLIENT_SECRET`, `SOUNDCHARTS_TEAM_ID` and
`SOUNDCHARTS_ORG_ID` in the existing private Dokploy runtime environment.
Never put values in Git, public CI, URLs or logs. Preserve a private configuration
backup before activation and keep credentials out of connection settings.

Register a tenant-owned `integration_providers` entry with key `soundcharts`,
category `analytics`, auth type `api_key`, and a connected
`integration_connections` entry. Its non-secret settings are:

```json
{
  "enabled": true,
  "artists": [{
    "artistId": "local-artist-id",
    "soundchartsId": "00000000-0000-4000-8000-000000000001",
    "songs": [{
      "trackId": "local-track-id",
      "soundchartsId": "00000000-0000-4000-8000-000000000002"
    }]
  }]
}
```

Match provider recordings using verified Spotify IDs or ISRCs, never title
alone. Collapse duplicate local release appearances to one recording mapping.
Preserve conflicting matches for review rather than guessing. All local artist
and recording ownership is checked before a provider request. Only the assigned
server workspace can use these credentials.

Each artist costs three data calls per refresh: Spotify rolling monthly
listeners, Spotify followers, Instagram followers. Each mapped song costs five:
Spotify cumulative streams, YouTube views, TikTok video uses, Instagram reel
uses, and Shazams. Three calls plus five per song means 88 data calls for one
artist with 17 songs (at most 2,728 per 31 daily refreshes). The roster validator
rejects configurations exceeding 96 endpoints; the daily and rolling limits
remain enforced independently. Add artists only within this allocation.

## Cost controls

- Every attempted data call reserves a durable ledger entry **before** fetching.
  Failed calls, timeouts and uncertain crashes count. No refunds or implicit
  retry; durable jobs have one attempt.
- One PostgreSQL session advisory lock serializes all connections using the
  configured account. Counts span all its connections in the assigned workspace.
- Hard limits: **100 attempts per rolling 24 hours**, **3,000 per rolling 31
  days**. Rolling accounting is deliberately independent of billing dates.
- Before every paid call, query the provider's free `/api/v2/team/usage`
  endpoint. Stop at **1,000 remaining shared requests**, no minute capacity,
  malformed quota, expired non-null renewal date, unavailable auth or quota.
  The live API can return a null renewal date; fresh remaining quota plus the
  independent rolling cap still apply.
- Cache every endpoint attempt for 24 hours, including failures, across worker
  restarts. Hourly scheduling checks the cache; no pagination, search or retries.
- Manual MCP/other tools share the vendor allowance. They are **not governed by
  Label Suite's ledger**. The reserve protects this sync's contribution, but
  cannot prevent independent clients consuming their own requests. The quota
  check is a fresh observation, not an atomic account-wide reservation.
- No plan changes, automatic upgrades or paid audience-report unlocks.

## Data and evidence

Raw responses are retained in tenant-scoped `raw_integration_events`, normalized
observations in `analytics_metric_rows`, and each successful endpoint import in
`analytics_import_runs`. They use source `soundcharts`, separate widget keys and
`sc_` metric names, so they do not enter native stream totals or Sisense metric
projections. Re-fetches update observation membership without summing snapshots.
Dates and platform recording IDs are retained independently. Zero is zero;
missing data is unknown. Multiple platform IDs are never summed automatically.

Each call requests at most 100 observations across 90 days. Truncation is
recorded; no all-history or all-time completeness is inferred. Provider
cumulative snapshots are not daily event streams. Spotify monthly listeners
are rolling 28-day audience, not calendar-month streams. Apple native captures
continue to supply Apple plays; this connector does not fabricate Apple data.

Verify worker `soundcharts_sync` outcomes, saved raw/normalized row counts,
signed-in Analytics rendering, then repeat a sync within 24 hours: it must
report zero paid requests. Failed/pending requests must remain in budget counts
and must not advance the last complete sync timestamp. Tests use disposable
fixtures only, never production credentials.

## Pause and recover

Set connection settings `enabled` to false or status to `paused`; cached data
remains available. To restore prior credentials/configuration, use the private
pre-activation Dokploy environment backup through the existing serialized
deployment path. Never delete request ledger rows to reset the budget, replace
the database, or discard prior observations. A code rollback may safely leave
these additive source rows in the existing tables.

Provider references:
[authorization](https://developers.soundcharts.com/api/authorization),
[free usage check](https://developers.soundcharts.com/api/reference/usage-quotas/monitor-api-quota-and-rate-limits),
[song audience semantics](https://developers.soundcharts.com/api/reference/song/get-audience).
