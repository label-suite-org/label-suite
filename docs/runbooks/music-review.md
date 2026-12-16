# Music review (alpha)

## What it does

A workspace owner or operator uploads a WAV, AIFF or FLAC mix as a numbered
version of a track. One share link per track always opens the newest finished
version. Guests need no account: they play, pick an older version, and leave
comments at a timecode with just a name. A comment stays with the version it was
made on.

## Turn it on or off for one organisation

1. Sign in as the workspace **owner** and select the workspace.
2. Open **Settings → Workspace → Music review**, then use the switch.

It is off by default. Turning it off closes every share link and API route of
that workspace at once; mixes, links and comments are kept and return when it is
turned on again. The switch is `orgs.music_review_enabled`. An operator with
database access can run the same change for an organisation ID:

```sql
update label_suite.orgs set music_review_enabled = false where id = 'ORGANISATION_ID';
```

Tester feedback, from members and guests, is listed for the owner at the bottom
of `/music-review`.

## Before the first upload

Each of these needs the owner's approval. None is part of deploying the code.

1. Create a dedicated **private** R2 bucket and set `R2_REVIEW_PRIVATE_BUCKET`
   for the web and worker services. It must differ from `R2_BUCKET`; missing or
   equal configuration keeps uploads and playback closed. Verify that the public
   development URL is disabled and there is no custom domain, as described in
   [the deployment runbook](label-suite-deploy.md).
2. Give the existing R2 token **Object Read & Write** on that bucket too.
3. Add this CORS policy to the bucket, with the real site origin. Without
   `ExposeHeaders`, the browser cannot finish an upload.

   ```json
   [{
     "AllowedOrigins": ["https://labels.example"],
     "AllowedMethods": ["PUT"],
     "AllowedHeaders": ["*"],
     "ExposeHeaders": ["ETag"],
     "MaxAgeSeconds": 3600
   }]
   ```

4. Add a lifecycle rule that aborts incomplete multipart uploads after one day.
   Do not add a rule that expires objects.
5. Migration `0109_music_review.sql` runs in the normal migration step. It only
   adds tables and one column.
6. The worker image contains `ffmpeg` and `ffprobe`. No other package is needed.

A worker serves one workspace (see [background jobs](background-jobs.md)). In a
workspace without its own worker, uploads stay on **Processing**.

## Limits

| Limit | Value |
|---|---|
| File | 1 GiB, two hours, mono or stereo |
| Stored originals per workspace | 20 GiB, checked before upload URLs are signed |
| Upload and playback URLs | 1 hour |
| Comments | 500 per version; 30 per 10 minutes per address; 200 per hour per link |
| Name / comment and feedback | 80 / 2,000 characters |
| Guest feedback | 5 per 10 minutes per address; 30 per hour per link |
| ffmpeg and ffprobe | 15 CPU minutes, 2 GiB address space, lowest priority, local files only |

Addresses are stored only as keyed hashes for rate limits. If the proxy does not
pass on the visitor's address, all visitors share the per-address limit.

The worker needs temporary disk space for one original and its preview, so about
1.3 GiB for the largest mix. It runs one job at a time: a long mix delays other
background jobs of the workspace.

## Processing

`music_review_process` checks the content with ffprobe, measures integrated
loudness (LUFS) and true peak, and computes the waveform. It writes one 256 kbit/s AAC
preview aimed at −16 LUFS. Gain stops at −1 dBTP, so a quiet mix with high peaks
stays below the target instead of being limited. The original is not changed.

A damaged or unsupported file fails at once; storage and worker faults retry
twice. After a final failure, delete the version and upload it again.

## Follow the alpha

Structured logs carry no names, comment text, feedback text or addresses:

- `music_review.upload`: outcome (`succeeded`, `cancelled`, `failed`, `rejected`), reason, size, duration
- `music_review.processed`: outcome, error code, processing time, audio length
- `music_review.playback_error`: guest or member, version, media error code
- `music_review.feedback`, `music_review.access_changed`, `music_review.cleanup`, `music_review.request_failed`

A browser that closes during an upload cannot report it. That upload is logged as
`abandoned` when the next upload starts more than a day later.

## Known limits of the alpha

- Revoking a link stops new playback URLs at once. A URL that was already issued
  works until it expires, at most one hour.
- Deleting a version deletes its files. Deleting the **track or organisation**
  removes the rows but leaves its files in the bucket; delete the versions first.
- An upload does not continue after the page is reloaded.
- Deleting the newest version frees its number for the next upload.
- Workspace members read and delete comments in Label Suite; they comment on the
  share page.

## Rollback

Turn the switch off first. The previous application version ignores the new
tables and column, so keep them and the bucket contents.

## Focused checks

```sh
npm exec vitest run src/lib/music-review src/server/music-review-audio.test.ts src/pages/api/music-review src/components/music-review -- --maxWorkers=1
# On a migrated, disposable local database named music_review_test, as its owner role:
MUSIC_REVIEW_TEST_DATABASE_URL=postgresql://USER@127.0.0.1:5432/music_review_test \
  npm exec vitest run src/server/music-review.integration.test.ts -- --maxWorkers=1
```

Storage is stubbed in these tests. Before testers are invited, upload one file
larger than 100 MB to the real bucket, and play and comment through the link on a
real iPhone in Safari.
