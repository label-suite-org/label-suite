ALTER TABLE label_suite.orgs ADD COLUMN music_review_enabled boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE label_suite.music_review_versions (
 id text PRIMARY KEY, org_id text NOT NULL REFERENCES label_suite.orgs(id),
 track_id text NOT NULL REFERENCES label_suite.tracks(id) ON DELETE CASCADE,
 version_number integer, status text NOT NULL DEFAULT 'uploading',
 file_name text NOT NULL, size_bytes bigint NOT NULL, storage_key text NOT NULL, upload_id text NOT NULL,
 preview_key text, duration_ms integer, codec text, sample_rate integer, channels integer,
 integrated_lufs double precision, true_peak_dbtp double precision, gain_db double precision,
 peaks jsonb, error_code text, processing_ms integer, job_id text,
 uploaded_by text NOT NULL REFERENCES label_suite."user"(id),
 created_at timestamp NOT NULL DEFAULT now(), ready_at timestamp,
 CONSTRAINT music_review_versions_status CHECK(status in ('uploading','processing','ready','failed')),
 CONSTRAINT music_review_versions_number CHECK((status = 'uploading') = (version_number IS NULL)),
 CONSTRAINT music_review_versions_size CHECK(size_bytes > 0)
);
CREATE UNIQUE INDEX music_review_versions_track_number_unique ON label_suite.music_review_versions(track_id,version_number);
CREATE INDEX music_review_versions_org_track_idx ON label_suite.music_review_versions(org_id,track_id);
--> statement-breakpoint
CREATE TABLE label_suite.music_review_links (
 id text PRIMARY KEY, org_id text NOT NULL REFERENCES label_suite.orgs(id),
 track_id text NOT NULL REFERENCES label_suite.tracks(id) ON DELETE CASCADE,
 token text NOT NULL, created_by text NOT NULL REFERENCES label_suite."user"(id),
 created_at timestamp NOT NULL DEFAULT now(), revoked_at timestamp
);
CREATE UNIQUE INDEX music_review_links_token_unique ON label_suite.music_review_links(token);
CREATE UNIQUE INDEX music_review_links_active_track_unique ON label_suite.music_review_links(track_id) WHERE revoked_at IS NULL;
CREATE INDEX music_review_links_org_track_idx ON label_suite.music_review_links(org_id,track_id);
--> statement-breakpoint
CREATE TABLE label_suite.music_review_comments (
 id text PRIMARY KEY, org_id text NOT NULL REFERENCES label_suite.orgs(id),
 version_id text NOT NULL REFERENCES label_suite.music_review_versions(id) ON DELETE CASCADE,
 author_name text NOT NULL, body text NOT NULL, timecode_ms integer NOT NULL,
 created_at timestamp NOT NULL DEFAULT now(),
 CONSTRAINT music_review_comments_lengths CHECK(char_length(author_name) between 1 and 80 AND char_length(body) between 1 and 2000),
 CONSTRAINT music_review_comments_timecode CHECK(timecode_ms >= 0)
);
CREATE INDEX music_review_comments_version_idx ON label_suite.music_review_comments(org_id,version_id,timecode_ms);
--> statement-breakpoint
CREATE TABLE label_suite.music_review_feedback (
 id text PRIMARY KEY, org_id text NOT NULL REFERENCES label_suite.orgs(id),
 track_id text REFERENCES label_suite.tracks(id) ON DELETE SET NULL,
 source text NOT NULL, message text NOT NULL, created_at timestamp NOT NULL DEFAULT now(),
 CONSTRAINT music_review_feedback_source CHECK(source in ('guest','member')),
 CONSTRAINT music_review_feedback_length CHECK(char_length(message) between 1 and 2000)
);
CREATE INDEX music_review_feedback_org_created_idx ON label_suite.music_review_feedback(org_id,created_at);
--> statement-breakpoint
ALTER TABLE label_suite.music_review_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE label_suite.music_review_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON label_suite.music_review_versions USING(org_id = label_suite.current_org_id()) WITH CHECK(org_id = label_suite.current_org_id());
CREATE TRIGGER same_org_references BEFORE INSERT OR UPDATE ON label_suite.music_review_versions FOR EACH ROW EXECUTE FUNCTION label_suite.enforce_same_org_references('track_id','tracks');
ALTER TABLE label_suite.music_review_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE label_suite.music_review_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON label_suite.music_review_links USING(org_id = label_suite.current_org_id()) WITH CHECK(org_id = label_suite.current_org_id());
CREATE TRIGGER same_org_references BEFORE INSERT OR UPDATE ON label_suite.music_review_links FOR EACH ROW EXECUTE FUNCTION label_suite.enforce_same_org_references('track_id','tracks');
-- Comments, feedback and links get no audit trigger: write_audit_log() copies whole rows,
-- which would keep guest names, comment text and share tokens after they are deleted.
ALTER TABLE label_suite.music_review_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE label_suite.music_review_comments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON label_suite.music_review_comments USING(org_id = label_suite.current_org_id()) WITH CHECK(org_id = label_suite.current_org_id());
CREATE TRIGGER same_org_references BEFORE INSERT OR UPDATE ON label_suite.music_review_comments FOR EACH ROW EXECUTE FUNCTION label_suite.enforce_same_org_references('version_id','music_review_versions');
ALTER TABLE label_suite.music_review_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE label_suite.music_review_feedback FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON label_suite.music_review_feedback USING(org_id = label_suite.current_org_id()) WITH CHECK(org_id = label_suite.current_org_id());
CREATE TRIGGER same_org_references BEFORE INSERT OR UPDATE ON label_suite.music_review_feedback FOR EACH ROW EXECUTE FUNCTION label_suite.enforce_same_org_references('track_id','tracks');
