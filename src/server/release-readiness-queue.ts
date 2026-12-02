import { and, asc, eq, sql } from "drizzle-orm";
import { artists, releases } from "../db/schema";
import { db } from "../lib/db";
import { workspaceToday } from "./task-deadlines";

/** Upcoming (including today), active, then released or archived cleanup. */
export function listBlockedReleases(orgId: string, limit?: number) {
  // The imported field is text. Validate it without casting, then compare ISO calendar days.
  const stage = sql<0 | 1 | 2>`case
    when lower(trim(coalesce(${releases.status}, ''))) in ('released', 'archived') then 2
    when ${releases.release_date} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and pg_input_is_valid(${releases.release_date}, 'date')
      and ${releases.release_date} >= to_char(${workspaceToday(orgId)}, 'YYYY-MM-DD') then 0
    else 1
  end`;

  const query = db
    .select({
      id: releases.id,
      title: releases.title,
      release_date: releases.release_date,
      status: releases.status,
      release_missing: releases.release_missing,
      attention_stage: stage,
      artist_name: artists.name,
    })
    .from(releases)
    .leftJoin(artists, and(eq(releases.artist_id, artists.id), eq(artists.org_id, orgId)))
    .where(and(eq(releases.org_id, orgId), eq(releases.release_ready, false)))
    .orderBy(
      asc(stage),
      asc(sql`case when ${stage} = 0 then ${releases.release_date} end`),
      sql`case when ${stage} <> 0 then ${releases.release_date} end desc nulls last`,
      asc(releases.title),
      asc(releases.id),
    );

  return limit === undefined ? query : query.limit(limit);
}
