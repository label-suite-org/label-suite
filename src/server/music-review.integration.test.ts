import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { REVIEW_LIMITS } from "../lib/music-review";

// Storage is a directory here; the S3 calls are exercised separately against an S3-compatible server.
const storage = vi.hoisted(() => ({ files: new Map<string, string>(), reportedBytes: new Map<string, number>(), failDownloads: false }));
vi.mock("./music-review-storage", async () => ({
  requireReviewStorage: () => ({ bucket: "review-fixture" }),
  reviewStorageConfigured: () => true,
  startReviewUpload: async (key: string) => `upload:${key}`,
  signReviewPart: async (key: string, _upload: string, part: number, size: number) => `https://storage.example/${key}?part=${part}&size=${size}`,
  finishReviewUpload: async (key: string) => storage.reportedBytes.get(key) ?? null,
  abortReviewUpload: async () => {},
  deleteReviewObject: async (key: string) => { storage.files.delete(key); },
  signReviewPlayback: async (key: string) => `https://storage.example/${key}?signed`,
  downloadReviewObject: async (key: string, path: string) => {
    if (storage.failDownloads) throw new Error("fixture storage outage");
    await copyFile(storage.files.get(key)!, path);
  },
  uploadReviewPreview: async (key: string, path: string) => {
    const kept = `${storage.files.get(key.replace("preview.m4a", "original.wav"))}.m4a`;
    await copyFile(path, kept);
    storage.files.set(key, kept);
  },
}));

const adminUrl = process.env.MUSIC_REVIEW_TEST_DATABASE_URL;
// Explicit opt-in: never run database fixtures against the application's configured DB.
const suite = adminUrl ? describe : describe.skip;
suite("music review against disposable PostgreSQL", () => {
  let admin: Pool;
  let database: typeof import("../lib/db");
  let service: typeof import("./music-review");
  let worker: typeof import("./music-review-job");
  let guestRoute: typeof import("../pages/api/review/[org]/[token]/[action]");
  let directory: string;
  const suffix = crypto.randomUUID().slice(0, 8);
  const org = `review-${suffix}`, otherOrg = `review-other-${suffix}`, user = `review-user-${suffix}`;
  const context = <T>(operation: () => Promise<T>, orgId = org) => database.runWithDatabaseContext({ userId: user, orgId }, operation);

  async function addTrack(name: string, orgId = org): Promise<string> {
    const id = `${name}-${suffix}`;
    await admin.query("insert into label_suite.tracks(id,org_id,title) values($1,$2,$3)", [id, orgId, name]);
    return id;
  }
  async function upload(trackId: string, source: string, orgId = org) {
    const sizeBytes = (await stat(source)).size;
    const { versionId } = await context(() => service.createReviewUpload(orgId, user, { trackId, fileName: "mix.wav", sizeBytes }), orgId);
    const key = `${orgId}/music-review/${versionId}/original.wav`;
    storage.files.set(key, source);
    storage.reportedBytes.set(key, sizeBytes);
    const done = await context(() => service.completeReviewUpload(orgId, { versionId, parts: [{ partNumber: 1, etag: "etag" }] }), orgId);
    if (done.rejected) throw new Error("Fixture upload was rejected");
    return done;
  }
  const runJob = (versionId: string, attempt = 1) =>
    worker.processReviewVersion({ orgId: org, attempt, maxAttempts: 3 }, versionId, new AbortController().signal);
  async function readyTrack(name: string) {
    const trackId = await addTrack(name);
    const version = await upload(trackId, join(directory, "v1.wav"));
    await runJob(version.versionId);
    const { linkPath } = await context(() => service.createReviewLink(org, user, trackId));
    return { trackId, versionId: version.versionId, token: linkPath.split("/")[3] };
  }
  const guest = <T>(operation: () => Promise<T>) => database.runWithDatabaseContext({ userId: "review-guest", orgId: org }, operation);
  const post = (action: string, token: string, body: unknown, origin = "https://labels.example") => guestRoute.POST({
    params: { org, token, action }, clientAddress: "203.0.113.9",
    request: new Request(`https://labels.example/api/review/${org}/${token}/${action}`, {
      method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body),
    }),
  } as never);

  beforeAll(async () => {
    const parsed = new URL(adminUrl!);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/music_review_test") throw new Error("MUSIC_REVIEW_TEST_DATABASE_URL must be the loopback music_review_test fixture DB");
    admin = new Pool({ connectionString: adminUrl });
    await admin.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='music_review_test') THEN CREATE ROLE music_review_test LOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$;
      GRANT USAGE ON SCHEMA label_suite,public TO music_review_test; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA label_suite,public TO music_review_test; GRANT USAGE ON ALL SEQUENCES IN SCHEMA label_suite,public TO music_review_test;`);
    const password = crypto.randomUUID();
    await admin.query(`ALTER ROLE music_review_test PASSWORD '${password}'`);
    parsed.username = "music_review_test"; parsed.password = password;
    vi.stubEnv("DATABASE_URL", parsed.toString());
    vi.stubEnv("BETTER_AUTH_SECRET", "fixture-only-key-not-used-in-production-1234");
    vi.stubEnv("PUBLIC_SITE_URL", "https://labels.example");
    database = await import("../lib/db"); service = await import("./music-review"); worker = await import("./music-review-job");
    guestRoute = await import("../pages/api/review/[org]/[token]/[action]");
    await admin.query(`insert into label_suite.orgs(id,name,slug) values ($1,'Review fixture',$1),($2,'Other fixture',$2)`, [org, otherOrg]);
    await admin.query(`insert into label_suite."user"(id,name,email) values ($1,'Fixture',$2)`, [user, `${user}@example.test`]);
    directory = await mkdtemp(join(tmpdir(), "music-review-integration-"));
    for (const [name, frequency] of [["v1", 440], ["v2", 880]]) {
      execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=5:sample_rate=44100`, "-ac", "2", join(directory, `${name}.wav`)]);
    }
  });
  afterAll(async () => {
    await database?.pool.end(); await admin?.end(); vi.unstubAllEnvs();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it("is off by default and closes share links when switched off", async () => {
    expect(await context(() => service.isReviewEnabled(org))).toBe(false);
    await context(() => service.setReviewEnabled(org, true));
    const { token, versionId } = await readyTrack("switch");
    expect(await guest(() => service.getGuestReview(org, token))).not.toBeNull();
    await context(() => service.setReviewEnabled(org, false));
    expect(await guest(() => service.getGuestReview(org, token))).toBeNull();
    await expect(guest(() => service.playGuestVersion(org, token, versionId, "203.0.113.9"))).rejects.toMatchObject({ status: 404 });
    await context(() => service.setReviewEnabled(org, true));
    expect(await context(() => service.isReviewEnabled(otherOrg), otherOrg)).toBe(false);
  });

  it("keeps one link on the newest version and every comment on its own version", async () => {
    const { trackId, versionId: v1, token } = await readyTrack("journey");
    const response = await post("comments", token, { versionId: v1, name: "Ada", body: "<img src=x onerror=alert(1)>", timecodeMs: 2500 });
    expect(response.status).toBe(201);

    const second = await upload(trackId, join(directory, "v2.wav"));
    expect(second.number).toBe(2);
    expect((await guest(() => service.getGuestReview(org, token)))!.versions.map(version => version.number)).toEqual([1]);
    await runJob(second.versionId);
    const review = (await guest(() => service.getGuestReview(org, token)))!;
    expect(review.versions.map(version => [version.number, version.comments.length])).toEqual([[2, 0], [1, 1]]);
    expect(review.versions[1].comments[0]).toMatchObject({ authorName: "Ada", body: "<img src=x onerror=alert(1)>", timecodeMs: 2500 });
    expect((await guest(() => service.playGuestVersion(org, token, second.versionId, "203.0.113.9"))).url).toContain(second.versionId);
    expect((await context(() => service.createReviewLink(org, user, trackId))).linkPath).toContain(token);
    expect(JSON.stringify(review)).not.toMatch(/storage_key|original\.wav|uploaded_by|mix\.wav/);

    await context(() => service.deleteReviewVersion(org, v1));
    expect((await guest(() => service.getGuestReview(org, token)))!.versions).toHaveLength(1);
    expect([...storage.files.keys()].some(key => key.includes(v1))).toBe(false);
  });

  it("makes revoked links useless at once and gives a new address", async () => {
    const { trackId, versionId, token } = await readyTrack("revoke");
    await context(() => service.revokeReviewLink(org, trackId));
    expect(await guest(() => service.getGuestReview(org, token))).toBeNull();
    expect((await post("comments", token, { versionId, name: "Ada", body: "Late", timecodeMs: 0 })).status).toBe(404);
    const { linkPath } = await context(() => service.createReviewLink(org, user, trackId));
    expect(linkPath).toMatch(/^\/review\/[^/]+\/[a-f0-9]{64}$/);
    expect(linkPath).not.toContain(token);
  });

  it("limits a link to its own track and workspace", async () => {
    const one = await readyTrack("scope-one"), two = await readyTrack("scope-two");
    await expect(guest(() => service.playGuestVersion(org, one.token, two.versionId, "203.0.113.9"))).rejects.toMatchObject({ status: 404 });
    expect((await post("comments", one.token, { versionId: two.versionId, name: "Ada", body: "Wrong", timecodeMs: 0 })).status).toBe(404);
    expect(await context(() => service.getGuestReview(otherOrg, one.token), otherOrg)).toBeNull();
    await expect(context(() => service.playReviewVersion(otherOrg, one.versionId), otherOrg)).rejects.toMatchObject({ status: 404 });
    await expect(context(() => service.deleteReviewVersion(otherOrg, one.versionId), otherOrg)).rejects.toMatchObject({ status: 404 });
    const foreign = await addTrack("foreign", otherOrg);
    await expect(context(() => service.createReviewLink(org, user, foreign))).rejects.toMatchObject({ status: 404 });
    // Row-level security holds without application filters.
    const schema = await import("../db/schema");
    for (const table of [schema.music_review_versions, schema.music_review_links, schema.music_review_comments, schema.music_review_feedback]) {
      expect(await context(() => database.db.select().from(table), otherOrg)).toEqual([]);
    }
  });

  it("limits guest requests and stores no address", async () => {
    const { versionId, token } = await readyTrack("limits");
    const comment = { versionId, name: "Ada", body: "Again", timecodeMs: 999_999 };
    expect((await post("comments", token, comment, "https://attacker.example")).status).toBe(403);
    const statuses: number[] = [];
    for (let index = 0; index < 31; index++) statuses.push((await post("comments", token, comment)).status);
    expect(statuses.slice(0, 30).every(status => status === 201)).toBe(true);
    expect(statuses[30]).toBe(429);
    const review = (await guest(() => service.getGuestReview(org, token)))!;
    expect(review.versions[0].comments).toHaveLength(30);
    expect(review.versions[0].comments[0].timecodeMs).toBe(review.versions[0].durationMs);
    const keys = await admin.query("select key from label_suite.fan_rate_limits where org_id=$1", [org]);
    expect(JSON.stringify(keys.rows)).not.toContain("203.0.113.9");
  });

  it("collects feedback for the owner and keeps guest text out of logs", async () => {
    const { versionId, token } = await readyTrack("feedback");
    const output: unknown[] = [];
    const spies = (["log", "info", "warn", "error"] as const).map(level => vi.spyOn(console, level).mockImplementation((...args) => { output.push(args); }));
    expect((await post("feedback", token, { message: "Seeking is hard on my phone" })).status).toBe(201);
    expect((await post("events", token, { versionId, code: 4 })).status).toBe(200);
    expect((await post("comments", token, { versionId, name: "Secret Name", body: "Secret comment", timecodeMs: 1 })).status).toBe(201);
    spies.forEach(spy => spy.mockRestore());
    const logged = JSON.stringify(output);
    expect(logged).toContain("music_review.playback_error");
    expect(logged).not.toMatch(/Secret|Seeking|203\.0\.113\.9/);
    expect(logged).not.toContain(token);
    await context(() => service.addMemberFeedback(org, user, "From inside"));
    expect((await context(() => service.listReviewFeedback(org))).map(item => [item.source, item.message, item.trackTitle]))
      .toEqual([["member", "From inside", null], ["guest", "Seeking is hard on my phone", "feedback"]]);
  });

  it("checks the quota before signing and rejects a file of the wrong size", async () => {
    const trackId = await addTrack("quota");
    const create = (sizeBytes: number) => context(() => service.createReviewUpload(org, user, { trackId, fileName: "mix.wav", sizeBytes }));
    const { versionId } = await create(1000);
    const signed = await context(() => service.signReviewParts(org, { versionId, partNumbers: [1] }));
    expect(signed.parts[0].url).toContain("size=1000");
    await expect(context(() => service.signReviewParts(org, { versionId, partNumbers: [2] }))).rejects.toMatchObject({ status: 400 });
    storage.reportedBytes.set(`${org}/music-review/${versionId}/original.wav`, 5000);
    expect(await context(() => service.completeReviewUpload(org, { versionId, parts: [{ partNumber: 1, etag: "e" }] }))).toEqual({ rejected: true });
    expect((await context(() => service.getReviewWorkspace(org, trackId))).versions).toEqual([]);

    const filler = await create(1000);
    await admin.query("update label_suite.music_review_versions set size_bytes=$2 where id=$1", [filler.versionId, REVIEW_LIMITS.orgBytes - 100_000_000]);
    await expect(create(REVIEW_LIMITS.fileBytes)).rejects.toMatchObject({ status: 409 });
    // An upload abandoned for a day gives its space back.
    await admin.query("update label_suite.music_review_versions set created_at=now()-interval '2 days' where id=$1", [filler.versionId]);
    await expect(create(REVIEW_LIMITS.fileBytes)).resolves.toMatchObject({ partCount: 64 });
  });

  it("queues one processing job, stores measurements and keeps the original", async () => {
    const trackId = await addTrack("job");
    const source = join(directory, "v1.wav");
    const { versionId } = await upload(trackId, source);
    const repeated = await context(() => service.completeReviewUpload(org, { versionId, parts: [{ partNumber: 1, etag: "e" }] }));
    expect(repeated).toMatchObject({ number: 1 });
    const jobs = await admin.query("select job_type, status, max_attempts from label_suite.job_runs where payload->>'versionId'=$1", [versionId]);
    expect(jobs.rows).toEqual([{ job_type: "music_review_process", status: "queued", max_attempts: 3 }]);

    const before = await readFile(source);
    await runJob(versionId);
    const [version] = (await context(() => service.getReviewWorkspace(org, trackId))).versions;
    expect(version).toMatchObject({ status: "ready", durationMs: 5000, sampleRate: 44100, channels: 2, codec: "pcm_s16le", error: null });
    expect(version.integratedLufs! + version.gainDb!).toBeCloseTo(-16, 0);
    expect(version.peaks.length).toBeGreaterThan(50);
    expect(before.equals(await readFile(source))).toBe(true);
    expect(await runJob(versionId)).toEqual({ skipped: true });
  });

  it("fails unreadable files for good, and retries storage faults until the last attempt", async () => {
    const trackId = await addTrack("failures");
    const broken = await upload(trackId, new URL(import.meta.url).pathname.replace(/%20/g, " "));
    await expect(runJob(broken.versionId)).rejects.toMatchObject({ code: "unsupported_format", retryable: false });
    const flaky = await upload(trackId, join(directory, "v1.wav"));
    storage.failDownloads = true;
    const status = async () => (await context(() => service.getReviewWorkspace(org, trackId))).versions.map(version => version.status);
    await expect(runJob(flaky.versionId, 1)).rejects.toMatchObject({ retryable: true });
    expect(await status()).toEqual(["processing", "failed"]);
    await expect(runJob(flaky.versionId, 3)).rejects.toMatchObject({ retryable: true });
    storage.failDownloads = false;
    expect(await status()).toEqual(["failed", "failed"]);
    expect((await context(() => service.getReviewWorkspace(org, trackId))).versions[1].error).toBeTruthy();
  });
});
