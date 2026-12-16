import { sql } from "drizzle-orm";
import { bigint, check, doublePrecision, index, integer, jsonb, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { labelSuiteSchema as schema } from "./_shared";
import { users } from "../auth-schema";
import { orgs } from "./foundation";
import { tracks } from "./catalog";

/** One uploaded mix. `version_number` is assigned when the upload completes, so abandoned uploads leave no gaps. */
export const music_review_versions = schema.table("music_review_versions", {
  id: text("id").primaryKey(),
  org_id: text("org_id").notNull().references(() => orgs.id),
  track_id: text("track_id").notNull().references(() => tracks.id, { onDelete: "cascade" }),
  version_number: integer("version_number"),
  status: text("status").$type<"uploading" | "processing" | "ready" | "failed">().notNull().default("uploading"),
  file_name: text("file_name").notNull(),
  size_bytes: bigint("size_bytes", { mode: "number" }).notNull(),
  storage_key: text("storage_key").notNull(),
  upload_id: text("upload_id").notNull(),
  preview_key: text("preview_key"),
  duration_ms: integer("duration_ms"),
  codec: text("codec"),
  sample_rate: integer("sample_rate"),
  channels: integer("channels"),
  integrated_lufs: doublePrecision("integrated_lufs"),
  true_peak_dbtp: doublePrecision("true_peak_dbtp"),
  gain_db: doublePrecision("gain_db"),
  peaks: jsonb("peaks").$type<number[]>(),
  error_code: text("error_code"),
  processing_ms: integer("processing_ms"),
  job_id: text("job_id"),
  uploaded_by: text("uploaded_by").notNull().references(() => users.id),
  created_at: timestamp("created_at").notNull().defaultNow(),
  ready_at: timestamp("ready_at"),
}, table => [
  uniqueIndex("music_review_versions_track_number_unique").on(table.track_id, table.version_number),
  index("music_review_versions_org_track_idx").on(table.org_id, table.track_id),
  check("music_review_versions_status", sql`${table.status} in ('uploading','processing','ready','failed')`),
  check("music_review_versions_number", sql`(${table.status} = 'uploading') = (${table.version_number} is null)`),
  check("music_review_versions_size", sql`${table.size_bytes} > 0`),
]);

export const music_review_links = schema.table("music_review_links", {
  id: text("id").primaryKey(),
  org_id: text("org_id").notNull().references(() => orgs.id),
  track_id: text("track_id").notNull().references(() => tracks.id, { onDelete: "cascade" }),
  token: text("token").notNull(),
  created_by: text("created_by").notNull().references(() => users.id),
  created_at: timestamp("created_at").notNull().defaultNow(),
  revoked_at: timestamp("revoked_at"),
}, table => [
  uniqueIndex("music_review_links_token_unique").on(table.token),
  uniqueIndex("music_review_links_active_track_unique").on(table.track_id).where(sql`${table.revoked_at} is null`),
  index("music_review_links_org_track_idx").on(table.org_id, table.track_id),
]);

export const music_review_comments = schema.table("music_review_comments", {
  id: text("id").primaryKey(),
  org_id: text("org_id").notNull().references(() => orgs.id),
  version_id: text("version_id").notNull().references(() => music_review_versions.id, { onDelete: "cascade" }),
  author_name: text("author_name").notNull(),
  body: text("body").notNull(),
  timecode_ms: integer("timecode_ms").notNull(),
  created_at: timestamp("created_at").notNull().defaultNow(),
}, table => [
  index("music_review_comments_version_idx").on(table.org_id, table.version_id, table.timecode_ms),
  check("music_review_comments_lengths", sql`char_length(${table.author_name}) between 1 and 80 and char_length(${table.body}) between 1 and 2000`),
  check("music_review_comments_timecode", sql`${table.timecode_ms} >= 0`),
]);

export const music_review_feedback = schema.table("music_review_feedback", {
  id: text("id").primaryKey(),
  org_id: text("org_id").notNull().references(() => orgs.id),
  track_id: text("track_id").references(() => tracks.id, { onDelete: "set null" }),
  source: text("source").$type<"guest" | "member">().notNull(),
  message: text("message").notNull(),
  created_at: timestamp("created_at").notNull().defaultNow(),
}, table => [
  index("music_review_feedback_org_created_idx").on(table.org_id, table.created_at),
  check("music_review_feedback_source", sql`${table.source} in ('guest','member')`),
  check("music_review_feedback_length", sql`char_length(${table.message}) between 1 and 2000`),
]);
