import { expect, it } from "vitest";
import { formatTimecode, REVIEW_LIMITS, reviewCommentSchema, reviewExtension, reviewPartCount, reviewPartSize, reviewUploadSchema } from "./music-review";

it("accepts only lossless mixes inside the size limit", () => {
  expect(reviewExtension("Final.MIX.WAV")).toBe("wav");
  expect(reviewExtension("mix.mp3")).toBeNull();
  const upload = (fileName: string, sizeBytes: number) => reviewUploadSchema.safeParse({ trackId: "track", fileName, sizeBytes }).success;
  expect(upload("mix.flac", REVIEW_LIMITS.fileBytes)).toBe(true);
  expect(upload("mix.flac", REVIEW_LIMITS.fileBytes + 1)).toBe(false);
  expect(upload("mix.flac", 0)).toBe(false);
  expect(upload("mix.exe", 10)).toBe(false);
});

it("splits a file into parts that add up to its size", () => {
  const size = REVIEW_LIMITS.partBytes * 2 + 5;
  expect(reviewPartCount(size)).toBe(3);
  expect([1, 2, 3].map(part => reviewPartSize(size, part))).toEqual([REVIEW_LIMITS.partBytes, REVIEW_LIMITS.partBytes, 5]);
  expect(reviewPartCount(REVIEW_LIMITS.partBytes)).toBe(1);
});

it("limits guest comments", () => {
  const comment = { versionId: crypto.randomUUID(), name: " Ada ", body: "Louder", timecodeMs: 42_000 };
  expect(reviewCommentSchema.parse(comment).name).toBe("Ada");
  for (const change of [{ name: " " }, { name: "a".repeat(81) }, { body: "" }, { body: "a".repeat(2001) }, { timecodeMs: -1 }]) {
    expect(reviewCommentSchema.safeParse({ ...comment, ...change }).success).toBe(false);
  }
});

it("formats positions", () => {
  expect([0, 42_900, 3_661_000].map(formatTimecode)).toEqual(["0:00", "0:42", "1:01:01"]);
});
