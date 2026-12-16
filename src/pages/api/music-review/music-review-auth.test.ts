import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  requireReviewEnabled: vi.fn(), setReviewEnabled: vi.fn(), createReviewUpload: vi.fn(), signReviewParts: vi.fn(), completeReviewUpload: vi.fn(),
  abortReviewVersion: vi.fn(), deleteReviewVersion: vi.fn(), playReviewVersion: vi.fn(), getReviewWorkspace: vi.fn(), deleteReviewComment: vi.fn(),
  createReviewLink: vi.fn(), revokeReviewLink: vi.fn(), addMemberFeedback: vi.fn(), recordMemberPlaybackError: vi.fn(),
}));
vi.mock("../../../server/music-review", () => service);
vi.mock("../../../lib/db", () => ({ db: {}, runWithDatabaseContext: vi.fn() }));
import { NotFoundError } from "../../../server/errors";
import { POST as access } from "./access";
import { DELETE as deleteComment } from "./comments/[id]";
import { POST as links } from "./links";
import { GET as workspace } from "./tracks/[id]";
import { POST as uploads } from "./uploads";
import { DELETE as deleteVersion, GET as play } from "./versions/[id]";

const id = crypto.randomUUID();
const context = (role: string | undefined, body: unknown = {}, params = { id }) => ({
  locals: role ? { orgId: "org", membershipRole: role, user: { id: "user" } } : {}, params,
  request: new Request("https://labels.example/api/music-review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
}) as never;
const upload = { action: "create", input: { trackId: "track", fileName: "mix.wav", sizeBytes: 1000 } };

beforeEach(() => { vi.resetAllMocks(); });

describe("workspace permissions", () => {
  it.each(["member", "fundraiser", undefined])("stops %s from uploading, sharing and deleting", async role => {
    const responses = await Promise.all([
      uploads(context(role, upload)), links(context(role, { trackId: "track", action: "create" })),
      deleteVersion(context(role)), deleteComment(context(role)), access(context(role, { enabled: true })),
    ]);
    for (const response of responses) expect([401, 403]).toContain(response.status);
    for (const name of ["createReviewUpload", "createReviewLink", "deleteReviewVersion", "deleteReviewComment", "setReviewEnabled"] as const) {
      expect(service[name]).not.toHaveBeenCalled();
    }
  });

  it("lets only the owner switch the alpha", async () => {
    expect((await access(context("operator", { enabled: true }))).status).toBe(403);
    expect(service.setReviewEnabled).not.toHaveBeenCalled();
    expect((await access(context("owner", { enabled: true }))).status).toBe(200);
    expect(service.setReviewEnabled).toHaveBeenCalledWith("org", true);
  });

  it("refuses everything while the alpha is off", async () => {
    service.requireReviewEnabled.mockRejectedValue(new NotFoundError("Music review is not available"));
    for (const response of await Promise.all([
      uploads(context("owner", upload)), links(context("owner", { trackId: "track", action: "create" })), play(context("owner")),
      workspace(context("owner")), deleteVersion(context("owner")), deleteComment(context("owner")),
    ])) expect(response.status).toBe(404);
    expect(service.createReviewUpload).not.toHaveBeenCalled();
    expect(service.playReviewVersion).not.toHaveBeenCalled();
  });

  it("uses the signed-in workspace, and hides the share link from read-only members", async () => {
    service.createReviewUpload.mockResolvedValue({ versionId: id });
    expect((await uploads(context("operator", upload))).status).toBe(201);
    expect(service.createReviewUpload).toHaveBeenCalledWith("org", "user", upload.input);
    service.getReviewWorkspace.mockImplementation(async () => ({ title: "Song", linkPath: "/review/org/token" }));
    expect(await (await workspace(context("member"))).json()).toMatchObject({ linkPath: null });
    expect(await (await workspace(context("operator"))).json()).toMatchObject({ linkPath: "/review/org/token" });
  });

  it("reports a rejected upload as an error", async () => {
    service.completeReviewUpload.mockResolvedValue({ rejected: true });
    const response = await uploads(context("owner", { action: "complete", input: { versionId: id, parts: [{ partNumber: 1, etag: '"e"' }] } }));
    expect(response.status).toBe(400);
  });

  it("logs no query parameters when a request fails", async () => {
    const log = [vi.spyOn(console, "error"), vi.spyOn(console, "log"), vi.spyOn(console, "warn")].map(spy => spy.mockImplementation(() => {}));
    service.createReviewLink.mockRejectedValue(new Error("Failed query: insert params: secret-token"));
    const response = await links(context("owner", { trackId: "track", action: "create" }));
    expect(response.status).toBe(500);
    expect(JSON.stringify([await response.json(), log.map(spy => spy.mock.calls)])).not.toContain("secret-token");
    log.forEach(spy => spy.mockRestore());
  });
});
