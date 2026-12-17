import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The Samply HTTP layer is stubbed; everything else runs against the disposable fixture database.
const remote = vi.hoisted(() => ({ project: {}, boxes: [] as unknown[] }));
vi.mock("./samply", () => ({
  getSamplyProject: vi.fn(async () => remote.project),
  listSamplyProjectFiles: vi.fn(async () => remote.boxes),
}));

const adminUrl = process.env.MUSIC_REVIEW_TEST_DATABASE_URL;
// Explicit opt-in: never run database fixtures against the application's configured DB.
const suite = adminUrl ? describe : describe.skip;
// Suites sharing the fixture database must not share one role, or a parallel ALTER ROLE
// password invalidates the other suite's pool credentials.
const fixtureRole = "samply_sync_test";
suite("samply sync against disposable PostgreSQL", () => {
  let admin: Pool;
  let database: typeof import("../lib/db");
  let samplyRelease: typeof import("./samply-release");
  const suffix = crypto.randomUUID().slice(0, 8);
  const org = `samply-sync-${suffix}`, user = `samply-sync-user-${suffix}`;
  const releaseId = `samply-release-${suffix}`;
  const context = <T>(operation: () => Promise<T>) => database.runWithDatabaseContext({ userId: user, orgId: org }, operation);

  async function deleteFixture(): Promise<void> {
    // A previous failed run may have left its rows behind.
    await admin.query(`delete from label_suite.samply_connections where org_id = $1`, [org]);
    await admin.query(`delete from label_suite.samply_files where org_id = $1`, [org]);
    await admin.query(`delete from label_suite.samply_players where org_id = $1`, [org]);
    await admin.query(`delete from label_suite.samply_projects where org_id = $1`, [org]);
    await admin.query(`delete from label_suite.music_review_versions where org_id = $1`, [org]);
    await admin.query(`delete from label_suite.tracks where org_id = $1`, [org]);
    await admin.query(`delete from label_suite.releases where org_id = $1`, [org]);
    await admin.query(`delete from label_suite."user" where id = $1`, [user]);
    // Deleting rows above writes audit logs through database triggers.
    await admin.query(`delete from label_suite.audit_logs where org_id = $1`, [org]);
    await admin.query(`delete from label_suite.orgs where id = $1`, [org]);
  }
  async function trackRows(): Promise<Array<{ id: string; title: string }>> {
    const rows = await admin.query(`select id, title from label_suite.tracks where org_id = $1 order by title`, [org]);
    return rows.rows;
  }

  beforeAll(async () => {
    const parsed = new URL(adminUrl!);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/music_review_test") throw new Error("MUSIC_REVIEW_TEST_DATABASE_URL must be the loopback music_review_test fixture DB");
    admin = new Pool({ connectionString: adminUrl });
    await admin.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${fixtureRole}') THEN CREATE ROLE ${fixtureRole} LOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$;
      GRANT USAGE ON SCHEMA label_suite,public TO ${fixtureRole}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA label_suite,public TO ${fixtureRole}; GRANT USAGE ON ALL SEQUENCES IN SCHEMA label_suite,public TO ${fixtureRole};`);
    const password = crypto.randomUUID();
    await admin.query(`ALTER ROLE ${fixtureRole} PASSWORD '${password}'`);
    parsed.username = fixtureRole; parsed.password = password;
    vi.stubEnv("DATABASE_URL", parsed.toString());
    database = await import("../lib/db");
    samplyRelease = await import("./samply-release");

    await deleteFixture();
    await admin.query(`insert into label_suite.orgs(id,name,slug) values ($1,'Samply sync fixture',$1)`, [org]);
    await admin.query(`insert into label_suite."user"(id,name,email) values ($1,'Fixture',$2)`, [user, `${user}@example.test`]);
    await admin.query(`insert into label_suite.releases(id,org_id,title) values ($1,$2,'Sync fixture')`, [releaseId, org]);
    await admin.query(`insert into label_suite.samply_projects(id,org_id,release_id,remote_project_id) values ($1,$2,$3,'remote-1')`,
      [`project-1-${suffix}`, org, releaseId]);
    for (const [trackId, title] of [[`track-reviewed-${suffix}`, "Reviewed [main]"], [`track-plain-${suffix}`, "Plain [main]"]] as const) {
      await admin.query(`insert into label_suite.tracks(id,org_id,title,release_id,audio_url) values ($1,$2,$3,$4,$5)`,
        [trackId, org, title, releaseId, `/api/releases/${releaseId}/samply/files/gone/download`]);
    }
    await admin.query(`insert into label_suite.music_review_versions
      (id,org_id,track_id,file_name,size_bytes,storage_key,upload_id,uploaded_by)
      values ($1,$2,$3,'mix.wav',1000,$4,'upload-1',$5)`,
      [`version-1-${suffix}`, org, `track-reviewed-${suffix}`, `${org}/music-review/v/original.wav`, user]);
    remote.project = { id: "remote-1", name: "Remote project", upload: { enabled: false }, artwork: null, color: null, creator: null, timeCreated: null, timeModified: null };
    // The remote project now holds one file that matches neither local track.
    remote.boxes = [{ id: "box-1", object: "file", name: "kept mix.wav", duration: 100 }];
  });

  afterAll(async () => {
    await database?.pool.end();
    await deleteFixture();
    await admin?.end();
    vi.unstubAllEnvs();
  });

  it("deletes an abandoned track but keeps one that has review versions", async () => {
    await context(() => samplyRelease.syncReleaseFromSamplyProject(org, releaseId));
    expect((await trackRows()).map(row => row.id)).toEqual([`track-reviewed-${suffix}`]);
    const versions = await admin.query(`select count(*)::int as total from label_suite.music_review_versions where org_id = $1`, [org]);
    expect(versions.rows[0].total).toBe(1);
  });
});
