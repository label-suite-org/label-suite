# UI continuity rollout

## Goal

Every signed-in route follows [DESIGN.md](../DESIGN.md), including its deeper tabs
and editing states. This is a workflow migration, not a replacement stylesheet.

## Why the current suite feels mixed

The global stylesheet forced every rounded component square, while Campaigns
had its own font and color theme. Several navigation/list controls also inherited
the filled, fixed-height action Button variant. Deeper pages combine large
summaries, metric cards and nested panels even when their landing page is calm.
Removing the style conflicts is the foundation; each workflow still needs a
layout pass and visual acceptance.

## Sequence and status

### 1. Shared foundation — implementation started

- [x] Consolidate Campaign styling into shared tokens; retain the shared Geist font.
- [x] Remove forced square overrides and use the existing component radius scale.
- [x] Use shared selection tokens in Catalog and line-tab controls.
- [x] Fix action-button styling used as Artist/Grants navigation and rights fix rows.
- [x] Remove the repeated visible Analytics workspace title.
- [x] Make light the initial presentation while preserving explicit light/dark/system choice.
- [ ] Audit all remaining hardcoded palettes, radii and action variants.
- [ ] Visually accept the shared foundation across populated and empty workflows.

### 2. Catalog and recording workflow — implementation started

Routes: `/catalog`, `/releases`, `/releases/:id`, `/releases/:id/tracks`,
`/artists`, `/artists/:id`, `/works`, `/works/:id`.

- [x] Carry forward the simplified release overview and functional section navigation.
- [x] Replace overlapping track buttons with readable, selectable rows.
- [x] Keep immediate track readiness visible; move full checks into accordions.
- [x] Use one unboxed selected-track editor instead of competing dashboard panels.
- [ ] Apply the same rhythm to every release section: tracks/rights, timeline,
  campaigns, files, metadata and any section exposed by More.
- [x] Simplify artist identity and release rows; disclose biography and profile
  evidence and show distributor analytics only in the Analytics tab.
- [x] Separate work publishing, master, credits, recordings and activity with
  installed tabs; keep role drafts in parent state and preserve split tools.
- [x] Use installed dialogs for artist/work/release/track editing and confirmation,
  and DSP pitching; retain existing submission and authorization behavior.
- [x] Add a Catalog phone drawer with focus return and 300ms desktop collapse.
- [x] Disclose Samply setup and record authority evidence in release sections.
- [ ] Finish artist/release/work index layouts and the remaining nested forms.
- [ ] Finish collapse/restore and mobile contextual drawers throughout the flow.
- [ ] Verify audio, versions, upload, linking, splits, forms and deep links unchanged.

### 3. Campaign workflow — planned

Routes: `/campaigns`, `/campaigns/:id`, `/radio-plugging`,
`/radio-plugging/:campaignId`, `/radio-stations`.

- [ ] Bring campaign index and radio work into the same navigation/row language.
- [x] Keep campaign identity exclusively in the context column and tabs high.
- [x] Review Overview, Outreach, Content and every More destination, including
  drafting, review, contact selection, attachments and dialogs.
- [ ] Complete column Focus/Restore and mobile drawers without losing selection.

### 4. Analytics, royalties and tasks — planned

Routes: `/dashboard`, `/today`, `/analytics` (all section query values),
`/forecast`, `/royalties`, `/ops-tasks`, `/data-quality`, `/integrations`.

- [x] Analytics first glance: selected scope, period, trustworthy result and
  source freshness. Put imports, diagnostics and provenance in Data Health.
- [x] Royalties first glance: period, reconciliation state and next action.
  Statements, allocations, payees and transaction evidence remain accessible.
- [ ] Tasks first glance: actionable work and relevant blockers. Keep board/list
  options and editing available without showing every workflow simultaneously.
- [ ] Check empty, stale, failed import and permission states as real screens.

### 5. Remaining administration and artist-facing work — planned

Routes: `/grants`, `/budget`, `/contacts`, `/events`, `/events/:id`, `/projects`,
`/projects/:id`, `/documents`, `/media-assets`, `/settings`, `/help`,
`/artists/:id/portal`, `/artist-portal`, `/payee`.

- [ ] Reuse selected-object lists and inspectors for directories and assets.
- [ ] Move secondary grant/budget setup forms behind deliberate actions.
- [ ] Review every Settings tab and form with the same components and spacing.
- [ ] Give artist/payee portals a focused task flow while preserving rights,
  agreements, personal details and financial verification requirements.
- [ ] Align login/signup/reset/invitation/native-handoff presentation. Public press
  pages may retain artist editorial branding; shared controls stay accessible.

## Per-workflow acceptance gate

Complete a workflow only when all of these hold:

1. Its first glance follows the agreed hierarchy; no repeated section title or
   unrequested hero, no competing palette/font, no decorative KPI/card stacks.
2. Every tab and More item renders useful content; nested forms, sheets, dialogs,
   history and bulk work follow the same design language.
3. Columns restore selection, keyboard focus and scroll context; mobile has no
   clipped actions or page-wide overflow. Review at 1440, 1024, 390 and 320 pixels.
4. Populated, empty, loading, error and read-only/permission states are checked.
5. Deep links, filters, uploads, rights data and mutations retain their behavior.
6. Capture actual before/after screens, run focused behavior checks and the
   repository CI gate, then obtain visual acceptance before calling it finished.

Use one reviewable workflow per delivery rather than adding a new page-specific
theme. Keep unfinished items open. The public repository currently has Issues
disabled; this checklist and the implementation PR carry rollout status.

## Catalog continuation — 30 September 2026

The artist and work detail layouts now follow the shared first-glance hierarchy.
Artist navigation uses installed tabs; the work editor shows one rights scope at
once. Existing row edits survive scope changes. Release evidence and Samply
setup remain available through disclosures; editing and confirmation use the
installed Dialog. Catalog browsing becomes a Sheet on phones.

Browser review covers all seven artist tabs, all five work tabs, all eight release
sections, Catalog collapse/restore, phone drawer focus return, edit-dialog Escape
and the master-rights deep link. Artist and work detail fit at 320, 390, 1024 and
1440 pixels; release sections were checked at 390 pixels. Disposable fixture
screens include absent analytics and missing metadata; component regression
checks include read-only rights navigation and draft preservation.

Provider uploads, live audio/version playback, every permission/error variant,
index layouts and full-flow column restoration still need verification. Final
focused UI checks pass (34 tests), and schema/type/build checks pass. Full CI is
blocked by 12 timeouts in the unchanged Sisense browser-contract suite; one also
reproduced separately. Do not merge until the required checks are green. This is
a local review and draft delivery, not visual acceptance or production deployment.

## Artist correction and component workshop — 30 September 2026

The primary sidebar is now 200px wide, with secondary destinations in
collapsible groups and child destinations shown for the active parent. Artist
Overview shows four recent/upcoming releases with access to the entire catalog.
Images is the last tab; its upload form uses shared inputs, buttons and Select.
Team explains the primary contact and collaborators derived from credits.
Artist rights are grouped by work in disclosures that retain shares, clearance
and links to the work editor, rather than showing the full ledger at once.
Spotify follower/popularity values remain read-only observations and no longer
appear as editable fields or profile readiness requirements. Manual web/native
mutation schemas reject supplied metrics; stored values and import paths remain.

Storybook now previews the actual sidebar, artist workspace and Select with
fictional records. Official MCP documentation, preview and test tools were
verified locally. App and Storybook tooling have separate type-check scopes;
see `docs/storybook.md` for commands. Ten story checks, 72 focused checks,
Storybook build and its TypeScript check pass. A subsequent complete local CI
run passed 3,535 tests plus all 36 Sisense contract checks, schema/type/build
stages; 215 tests were skipped. This supersedes the earlier local CI blocker
above for that run, without claiming a fix to intermittent Sisense behavior.
Final presentation changes were checked through the focused/story/build checks.

A private catalog snapshot was verified in the integrated preview, including
artist-to-release navigation from both tabs, actual linked rights/credits and
provider observations. Snapshot exports, assets and screenshots stay outside
Git. Desktop and 390px phone review cover Overview, image layout and accessible
tab/dropdown navigation. Missing private artwork connections, provider sync,
remaining routes and complete error/permission variants still need review.
Owner acceptance, remote CI, merge and deployment remain separate gates.

## First delivery boundary

The component workshop now includes a reviewable shared baseline in
`docs/component-library.md`: foundations, actions, fields, record lists,
tabs/disclosures, feedback and layers. Twenty-four fictional stories exercise
the installed components and actual artist/navigation consumers. Artist release,
asset and readiness states use the shared Badge variants; local action-button
styling is removed. Select now matches Input height, radius and focus treatment.
Context Sheet motion and loading indicators respect reduced motion. Baseline
visual acceptance and remaining route migrations are still pending.

This delivery establishes common tokens and repairs the track editor. It does
not claim that all routes, column controls, forms or portals have been migrated.
The remaining workflow passes above are required for full-suite acceptance.

## Catalog adoption — 30 September 2026

After owner acceptance of the baseline as a starting point, the artist, release
and work indices adopt shared Item rows, Badge states, Select filters,
Accordion evidence and an actual Table for artist comparison. Duplicate desktop
section headings and KPI/card stacks are removed. Mobile retains a visible
section heading when the primary sidebar is hidden. Identity and the next
useful action remain visible; provenance, provider observations and clearance
evidence remain reachable through disclosures. Search/filter/sort behavior and
readiness links are retained.

Artist, release and work forms use shared FieldLabel/FieldError and default
Input/Button styling, with stacked fields on phones. Release creation now uses
the installed Dialog, and release editing reuses ReleaseForm instead of a
second copy. Roster projection includes the existing parent release ID so
editing retains rollout membership; legacy format/status values remain visible.
Select menus are bounded by available viewport height.

Catalog stories use fictional records and check filtering, comparison, evidence,
rights navigation, EP parent selection and Dialog Escape/focus return. Integrated
review uses the private True Nature preview; data and screenshots remain outside
Git. This pass covers the indices and their forms. Remaining nested controls,
provider uploads, live audio/version playback and full workflow persistence
remain separate verification work. The UI pull request remains a draft; no
merge or production deployment is claimed.

Verification for this Catalog pass: 31 Chromium Storybook checks, Storybook
TypeScript/static build, and complete local `npm run ci` pass (3,537 passed,
215 skipped; separate Sisense stage 36 passed; schema check, Astro check with
0 errors/0 warnings and app build pass). The CI fixture database is separate
from the private preview. The previous remote failure was an obsolete
pre-hydration heading assertion; it now verifies record identity and release
section navigation. Those surfaces were observed with JavaScript disabled at
1440/390/320px, without horizontal overflow. Updated remote release-gate results
remain pending.

## Today, Analytics, Royalties and Budget continuity

- Today leads with tasks and blocked releases. Blocked releases open the required
  release checks directly and keep the return link to Today. Analytics and planning
  stay below the work queue.
- Analytics uses the shared empty state. Start an import in Data Health or review
  the failed run from that state.
- Royalties shows the reporting preview state before the raw earnings ledger.
  Selecting a statement opens a review step; only the import action writes records.
  Reporting CSVs preview rows. STEM exports show the selected file and import scope.
- Budget status filters show selection and remain readable in light mode. Project
  money uses compact rows on phones without losing the cash reconciliation caveat.

## Signed-in UI review rollout

Use Release Overview for record identity and next-action hierarchy, Artists
Browse and Compare for distinct browsing and comparison jobs, and Catalog's
drawer for focus return. Keep the shared shell and tokens; change one workflow
at a time.

1. **Controls and creation.** New Campaign sits above the board; a new workspace
   sees one empty state instead of three empty lanes. New Campaign and New
   Contact use the shared Dialog. Royalties Grouped and Flat use the same
   selected control treatment as Budget. Accept when keyboard entry, Escape and
   focus return work, both revenue states are readable and announced, and
   campaign creation stays in view at desktop and phone sizes.
2. **Forecast.** Keep the existing True Blue scenario only when its artist and
   historical baseline are explicit. A different artist or release scope must
   not silently reuse those numbers. Separate imported data from projections and
   browser-local edits. Accept when the chart reflows at 390px and 320px, the
   Tour scenario is keyboard-operable, and scoped and no-data cases are honest.
3. **Section navigation and work queues.** Make Artist, Work, and Royalties
   section URLs restore on reload and Back. Use real links for route changes and
   shared tabs for inline views. Test Projects sections by keyboard. Put upcoming
   release blockers and their reasons ahead of old cleanup on Today; keep its
   release-check return path. Put the Grants worklist and Project views ahead
   of setup tools without removing those tools.
4. **Empty states and touch.** Bring Contacts and Data Quality in line with
   Analytics: distinguish no records, no matches, and missing evidence. Keep
   unknown funding distinct from covered funding in Projects. Bring primary
   actions and section controls to 44px on phones without changing desktop
   density. Verify populated, filtered, empty, read-only, and recoverable error
   states in the integrated routes before marking them complete.

## Dashboard triage

- Needs attention shows at most three items. Explicit blockers and upcoming
  release checks come first. Routine overdue tasks are labeled Overdue, not
  Blocker; historical release checks remain available in Releases.
- Release checks open the record's readiness section. Catalog issues open the
  issue list on Today. Lower Dashboard sections skip records already in the
  attention list, and omit summaries already covered by a pinned indicator.
- Customize sits beside the page title. Reset to defaults changes the draft
  only; Save dashboard applies it, and Cancel or Escape discards it. Reorder
  buttons have 44px targets on phones.

## Cross-page preview review

The local web pass opened all 53 Astro page routes or route patterns on
desktop and phone, plus six view variants (118 captures). This was a page-level
pass, not acceptance of every record, role, provider, or write operation.
Private captures and fixture identifiers stay outside source control.

| Area | Observed pages and states | Review finding |
| --- | --- | --- |
| Daily work | Dashboard, Today, Tasks, Events and Projects indices and records | Dashboard's short priority list is a good baseline. The phone Event agenda now starts with dates and events; the Filters disclosure preserves values and shows how many are active. |
| Catalog and outreach | Artists, artist record and archive manager; Releases, readiness and Track Manager; Catalog, Works, Campaigns, Radio Plugging, Radio Stations, Sync and scoped Pitches | Preserve the artwork-led artist/release grids and the record-level context. Stale pitch links now show a recovery path and retain the correct HTTP status. Local storage signing was unavailable for some managed artwork; blank artwork is not a verified catalog-record omission. |
| Directory and files | Contacts, Documents, Media Assets | Contacts no longer overflows or opens an unrelated record beside an empty People list. On phones the directory and selected record are separate views; Back restores row focus and filters. Documents and Media Assets now identify the page above their tools. |
| Reporting and operations | Analytics Overview, Forecast, Data Health, Budget, Grants, Royalties, Integrations, Data Quality | Analytics Overview now keeps the warning and Data Health link visible and discloses the detailed provenance on demand. Verified observations, projections, and unresolved reconciliation stay distinct. |
| Workspace and public entry | Settings, Help, home redirect, sign-in, sign-up, reset, invite, native handoff/sign-in, artist archive, fan privacy/confirm/unsubscribe, drop, press, listening and payee routes | Browser tabs now identify the workspace page or record rather than repeating the app name. A non-payee gets an explicit access-denied view; no balances are shown. Only invalid or unbound link states were reviewed for routes without a valid private token or published public fixture. |

On phones a primary destination or one of its records highlights its own tab,
not More. More remains active for destinations reachable only through that
menu. The existing menu and primary destinations are unchanged.
Compact phone headings also identify Tasks, Royalties and both Radio indices;
desktop keeps accessible headings without duplicating visible navigation.

Integrated verification covered Contacts at 320, 390 and 1440px; Events at 390
and 1440px; phone navigation on index and detail routes; page titles across
navigation, refresh and Back; and correct 400/403/404 recovery alongside the
valid campaign-to-new-pitch journey. A populated payee portal, valid external
links and physical-device behavior were not verified in this preview.

### Continuity fixes after the cross-page review

- Today and Dashboard use the same workspace-date order for blocked releases:
  upcoming first, then active work, then historical checks. Today shows the
  blocker reason, offers a phone jump link, and keeps the return from release
  readiness. Historical checks remain available in a disclosure.
- Data Quality distinguishes an unconfigured evidence source, no recorded
  issues, and filtered-out issues. The last state offers Clear filters; an
  empty queue does not imply that the data has been checked.
- Analytics keeps the provider warning and Data Health action visible while
  leaving full evidence and conflicts in an expandable section. Forecast names
  its fixed artist, source, date range, and local edits; other artists, release
  scopes, and Apple-only views do not silently reuse that forecast.
  Overview lists each metric with its value or withholding reason; expand its
  row for source, scope, dates and sync history. Trends, Audience and Discovery
  show the reporting window and import freshness beside their results. Changing
  period carries through section links, and clearing filters preserves the
  current view and period. Royalties, campaigns and tasks are workspace-wide.
  Overview, Trends, Audience, Discovery, Forecast and Data Health are separate
  views selected by `?section=`; older `#section` links open the owning view.
- Project view links come before supporting reference details. Project Money
  and the portfolio distinguish missing amounts from a recorded zero. The
  Grants link opens a project-filtered worklist; fundraising setup is available
  on demand without clearing the forms when collapsed.
- Artist, Work, and Royalties keep the selected section in the URL and restore
  it on reload, Back, and Forward. Work's existing correction links still
  focus the required split and preserve the return to the track.
- Royalties Overview distinguishes imported earnings from calculated
  statements. When statements are missing, it offers Calculate statements
  (to operators) and links unmatched earnings to Data Quality. Data Quality
  warns about unmatched ledger rows and groups them by source recording,
  with ISRC, periods, row count and the exact ledger amount.
- Campaign cards keep Edit and Delete outside the card link, so working in
  their dialogs never opens the campaign. Campaign types display as words.
  Campaign tabs are separate page loads; unsaved Outreach prompt or draft
  edits and an unsaved Content selection ask before the tab switch.

Verified on the existing local dev server in one Orca tab, including 390px
views and keyboard navigation. The Today release ordering regression also ran
on an isolated, migrated PostgreSQL fixture. No provider or production
configuration was changed.

## Critique fixes — 8 December 2026

A design critique of the signed-in suite scored 23/40. Five fixes shipped as
separate pull requests and are deployed. They advance the open items in steps
1, 3 and 4 above; those items stay open until visual acceptance (gate step 6).

- **Accent (#136).** The primary accent is the DESIGN.md blue in light and dark;
  neutrals are cool. Hard-coded violet is gone from source. The destructive
  token passes 4.5:1 for text on the page, on cards, and on its own tint.
- **Tasks (#137).** Status is a select, row actions sit in a menu, and Delete
  asks for confirmation. Empty and Done columns collapse; phones get a status
  switcher. Dates read as short dates with an Overdue badge. `/tasks` redirects
  to `/ops-tasks`.
- **Royalties (#138).** Amounts use one currency formatter; payout and posted
  balances show the exact amount the server checks. Calculate stays disabled
  until the period and currency are valid, then confirms the earnings rows in
  scope. Empty and unavailable states say which is which. Track Revenue is
  labelled as legacy reporting rows.
- **Analytics (#139).** One section at a time; links keep period and scope
  filters. Data Health holds imports, diagnostics and an artist scope picker.
  Each section has its own page title. Every section shows the import empty
  state when there is no data. Timestamps render the same on server and client.
- **Campaigns (#140).** Board cards show status, a key date and the next step:
  the earliest open task, else "Set a campaign goal". Completed and archived
  campaigns never ask for a goal; read-only members see "No goal yet". Edit and
  Delete sit in a card menu with a confirmation dialog. Tabs are links and stay
  on one scrolling row on phones; More groups destinations.

Each PR passed GitHub Verify and an independent code review where one ran, and
deployed with health and a signed-in member check on production pages.

Still open from the critique: nothing tracked by the design rules — the
baseline is empty. Uppercase eyebrows and labels in Settings,
ReleaseCockpit, ArtistSisensePanel, AnalyticsPanel and Campaign Activity are
resolved: every label reads sentence case from the type scale, and arbitrary
text sizes are mapped to `text-xs`/`text-sm`.
Card wrappers on More destinations are resolved: Budget, Creators, Posts, Cost,
Report, Audience and Channels render as plain sections with headings and quiet
dividers, and the Channels targeting/delivery band keeps divided panes without
inner card shells. The embedded radio cockpit's station search can still
overflow the viewport at desktop widths with long station text; that is
pre-existing cockpit work, tracked with the Cockpit pass. The campaign edit
overlay now uses the shared Dialog (Escape and backdrop dismissal, focus
return, labelled title) instead of a hand-rolled fixed overlay. Overlapping
statement periods no longer restate earnings a payee
already holds in an issued or closed statement: prepare reports those rows as
`already_stated` blockers and the dialog lists them; issuance still refuses
overlaps for statements drafted before this guard.
Track Revenue is now called Reporting rows: the tab names its source (STEM
statement imports and records added here) instead of implying track-level data.
The browser confirm on royalty record delete and the task form's ISO event
dates are resolved too: deletes use the shared confirmation dialog, and the
task form's event options read short UTC dates.

Owner acceptance, 10 December 2026, from production captures (desktop 1440 and
phone 390, light and dark): Campaigns with detail and More destinations,
Analytics, Royalties and Budget are accepted as shipped. Today and Tasks are
accepted once their remaining date formats are unified. The accent colour and
the corner scale are approved as shipped.
