# Desktop catalog comparison

Local prototype based on public `main` at `353f62a487fd250429db74997de692ebb3038df2`.
No production routes, backend handlers, credentials, or records are changed.

## Run

From the repository root:

```sh
npm run deps:ci
npm run prototype:catalog
```

Development preview: http://127.0.0.1:4319.

For a stable preview without the development websocket:

```sh
npm run prototype:catalog:build
npm exec vite preview -- --config prototypes/catalog/vite.config.ts --host 127.0.0.1 --port 4320 --strictPort
```

## Compare

- **Astryx:** genuine Astryx 0.7.11 Table, selection plugin and toolbar,
  TextInput, Selector, Badge, Button, TextArea, and ResizeHandle/useResizable.
  Uses its bundled Neutral theme. No StyleX compiler or generated agent files.
- **Existing components:** the same proposed layout, records and application
  state, using the repository's existing shadcn/Base UI components. This is a
  component comparison, not a claim that the proposed layout already ships.
- **Current catalog:** imports the actual `CatalogBrowser` unchanged. Its
  artist/release/track navigation is intercepted locally for the loaded data.
  Links to record editors show a notice. Audio playback is omitted.

Try searching `Glass`, selecting two tracks and marking them reviewed, filtering
by artist or attention, sorting, and opening the long track title. Write an
unsaved note, switch between Astryx and Existing components, then save it. Drafts
remain attached to their track when another track is opened. Resize the inspector
by dragging its separator or using Left/Right; Escape in the inspector closes it
and returns focus. On narrow screens the table scrolls locally and the inspector
stacks below it.

Filter changes clear bulk selection. Changing the component mode preserves it.
Review flags do not change metadata completeness. Sample file statuses and
identifiers do not establish rights clearance or delivery readiness. Everything
is held in memory; reload or Reset preview discards edits.

## Private catalog snapshot

The local server optionally reads `.data/astryx/catalog-snapshot.json`, an ignored
private file, through the fixed `/catalog-snapshot.json` runtime endpoint. Keep
the server bound to `127.0.0.1` and the file permissions at `0600`. The snapshot
is not imported into the JavaScript bundle or copied into the static build.
Do not commit snapshots, screenshots with private data, or database credentials.

`snapshot.ts` defines the input shape: capture timestamp, workspace name,
artists, releases, and tracks with an audio-presence flag. The same snapshot is
used in all three comparison views. Missing dates and durations remain missing;
readiness reflects the saved application status, not a new validation. The
snapshot is read-only and does not refresh automatically. Notes and review flags
are separate, in-memory preview state. No audio URLs are needed.

Without a snapshot, the preview explicitly shows fictional demo data. Other
loading failures display an error instead of silently substituting sample data.

## Scope and verification

Astryx packages and their StyleX peer are development dependencies only. All
prototype imports and CSS are confined to this separate Vite entry. The existing
application's components and global stylesheet remain unchanged. The prototype
explicitly orders CSS layers and discovers the existing component utility classes.

Mac-local verification on 9 November 2026:

- `npm run prototype:catalog:build` passes. The combined comparison bundle emits
  a size warning; it includes both libraries and is not a production-size benchmark.
- `npm run check`: 0 errors, 0 warnings, 110 existing informational hints.
- `npm exec vitest run src/components/catalog/CatalogBrowser.test.tsx`: 4 tests pass.
- `npm exec vitest run prototypes/catalog/snapshot.test.ts`: 1 test passes,
  covering source readiness, missing metadata, and read-only preview state.
- Browser checks cover search and empty results, artist filtering, row selection,
  bulk review, notes and draft continuity across modes, keyboard resizing, and
  navigation in the current-component reference.

This is a local design experiment, not a merged or deployed product change.
Production migration, permissions, persistence, real files, and provider behavior
are outside this prototype.
