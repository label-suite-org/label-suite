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

1. Set up **one** private storage, as described in the next two sections.
   Missing, partial or unsafe settings keep uploads and playback closed. Nothing
   falls back to the public media bucket.
2. Add this CORS policy to the bucket, with the real site origin. Without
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

   Playback uses a plain audio element and needs no CORS rule.
3. Migration `0109_music_review.sql` runs in the normal migration step. It only
   adds tables and one column.
4. The worker image contains `ffmpeg` and `ffprobe`. No other package is needed.

A worker serves one workspace (see [background jobs](background-jobs.md)). In a
workspace without its own worker, uploads stay on **Processing**.

### Storage on R2

Used when no `MUSIC_REVIEW_S3_*` setting is present.

1. Create a dedicated private bucket and set `R2_REVIEW_PRIVATE_BUCKET`. It must
   differ from `R2_BUCKET`. Verify that the public development URL is disabled
   and there is no custom domain, as described in
   [the deployment runbook](label-suite-deploy.md).
2. Give the existing R2 token **Object Read & Write** on that bucket too.
3. Add a lifecycle rule that aborts incomplete multipart uploads after one day.
   Do not add a rule that expires objects.

### Storage on its own S3-compatible server

Set all six. The main R2 settings are not used for review audio and do not change.

| Setting | Value |
|---|---|
| `MUSIC_REVIEW_S3_ENDPOINT` | Internal origin for server calls, such as `http://review-storage:7070` |
| `MUSIC_REVIEW_S3_PUBLIC_ENDPOINT` | HTTPS origin that browsers use |
| `MUSIC_REVIEW_S3_REGION` | The region the server is configured with; another value fails every signature |
| `MUSIC_REVIEW_S3_ACCESS_KEY_ID`, `MUSIC_REVIEW_S3_SECRET_ACCESS_KEY` | A key for this bucket only |
| `MUSIC_REVIEW_S3_BUCKET` | Private bucket; its name must differ from `R2_BUCKET` |

Endpoints have no path. They must have different hostnames, and the public one
must use HTTPS, so equal or swapped values close the feature instead of sending
audio out through the public hostname.

- **Network:** the web service `label-suite` and the worker `label-suite-worker`
  call the internal endpoint. Both join `dokploy-network`; the storage must join
  it too, under a name that is unique there. Do not publish its port.
- **What the browser needs:** `GET`, `HEAD`, `PUT` and `OPTIONS` on signed URLs. Creating,
  completing and aborting uploads, checking and deleting all use the internal
  endpoint, so a public proxy can refuse other methods and unsigned requests.
- **Public proxy:** pass the path, query, `Host` and `Range` unchanged; the
  hostname is part of the signature. Browser requests are at most 16 MiB, so a
  body limit of 32 MB is enough and Cloudflare's 100 MB limit is not reached.
- **Caching:** do not cache this hostname. Playback URLs also ask for
  `Cache-Control: private`, because a shared cache could serve a mix after its
  URL expired.
- **Logs:** a signed URL works for an hour. Keep query strings out of the proxy's
  and the storage server's request logs (`VGW_QUIET=true` for versitygw).
- **Content security policy:** Label Suite sends none. If a proxy adds one, it must
  allow the public endpoint in `connect-src` (uploads) and `media-src` (playback).

Tested with versitygw v1.10.0 and its POSIX backend. It differs from R2:

- Lifecycle rules answer `NotImplemented`. Label Suite aborts uploads older than
  a day when the workspace starts its next one; run a separate job that removes
  older unfinished uploads. An upload that such a job removed is handled.
- The region is `us-east-1` unless `VGW_REGION` is set; R2 uses `auto`.
- Completing a finished upload again succeeds; R2 reports `NoSuchUpload`. Both work.
- The files are on the server's own disk. Plan space and backups for them.

### Move to R2 later

1. Turn the feature off for the workspace and wait for running jobs to finish.
   Unfinished uploads are lost.
2. Set up the R2 bucket as above. Copy every object with the same key, and compare
   the number of objects and their sizes.
3. Remove all six `MUSIC_REVIEW_S3_*` settings, set `R2_REVIEW_PRIVATE_BUCKET`,
   redeploy, and turn the feature on. The database holds only object keys.
4. Play an older version before deleting the old copy.

## Limits

| Limit | Value |
|---|---|
| File | 1 GiB, two hours, mono or stereo |
| Stored originals per workspace | 20 GiB, checked before upload URLs are signed |
| Upload and playback URLs | 1 hour |
| Uploads per track | 25, counting unfinished ones |
| Comments | 500 per version; 30 per 10 minutes per address; 200 per hour per link |
| Name / comment and feedback | 80 / 2,000 characters |
| Guest feedback | 5 per 10 minutes per address; 30 per hour per link |
| Guest playback URLs | 60 per 10 minutes per address |
| ffmpeg and ffprobe | 15 CPU minutes, 2 GiB address space, lowest priority, local files only |

Addresses are stored only as keyed hashes for rate limits. Behind the reverse
proxy Astro does not trust `X-Forwarded-For`, so the address it sees is the
proxy's: all visitors of a link currently share the per-address limits, and a
busy listener can use them up for the others. Wider use needs the address from
a header the proxy is known to overwrite.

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
  npm exec vitest run src/server/music-review.integration.test.ts src/server/samply-release-sync.integration.test.ts -- --maxWorkers=1
```

Storage is stubbed in these tests. The next one uses a real server. It replaces the
bucket's CORS rule, so set `MUSIC_REVIEW_S3_*` to a disposable bucket first; its
public endpoint may be plain HTTP on `localhost`, with `127.0.0.1` as the internal one.

```sh
MUSIC_REVIEW_STORAGE_TEST=1 npm exec vitest run src/server/music-review-storage.integration.test.ts -- --maxWorkers=1
```

Before testers are invited, upload one file larger than 100 MB to the real
bucket, and play and comment through the link on a real iPhone in Safari.
