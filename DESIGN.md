---
version: alpha
name: Label Suite
description: Calm, light workspace for music catalog, rights and campaign administration.
# `colors` and `rounded` are generated from src/styles/global.css by
# `npm run design:tokens -- --write`; do not edit them here. `dark` holds the
# .dark theme. Everything else is hand-written from the existing classes.
colors:
  background: oklch(0.978 0.003 250)
  foreground: oklch(0.266 0.012 255)
  card: oklch(1 0 0)
  card-foreground: oklch(0.266 0.012 255)
  popover: oklch(1 0 0)
  popover-foreground: oklch(0.266 0.012 255)
  primary: oklch(0.5 0.16 258)
  primary-foreground: oklch(1 0 0)
  secondary: oklch(0.955 0.006 250)
  secondary-foreground: oklch(0.205 0 0)
  muted: oklch(0.96 0.004 250)
  muted-foreground: oklch(0.52 0.016 255)
  accent: oklch(0.945 0.025 255)
  accent-foreground: oklch(0.44 0.15 258)
  destructive: oklch(0.49 0.19 27.325)
  success: oklch(0.979 0.021 166.113)
  success-foreground: oklch(0.508 0.118 165.612)
  warning: oklch(0.987 0.022 95.277)
  warning-foreground: oklch(0.473 0.137 46.201)
  border: oklch(0.924 0.006 255)
  input: oklch(0.66 0.009 255)
  ring: oklch(0.5 0.16 258)
  chart-1: oklch(0.65 0.13 255)
  chart-2: oklch(0.57 0 0)
  chart-3: oklch(0.48 0 0)
  chart-4: oklch(0.395 0 0)
  chart-5: oklch(0.31 0 0)
  sidebar: "#ffffff"
  sidebar-foreground: oklch(0.393 0.016 255)
  dark:
    background: oklch(0.145 0 0)
    foreground: oklch(0.985 0 0)
    card: oklch(0.205 0 0)
    card-foreground: oklch(0.985 0 0)
    popover: oklch(0.205 0 0)
    popover-foreground: oklch(0.985 0 0)
    primary: oklch(0.76 0.11 255)
    primary-foreground: oklch(0.205 0 0)
    secondary: oklch(0.269 0 0)
    secondary-foreground: oklch(0.985 0 0)
    muted: oklch(0.269 0 0)
    muted-foreground: oklch(0.708 0 0)
    accent: oklch(0.27 0.045 255)
    accent-foreground: oklch(0.92 0.02 255)
    destructive: oklch(0.73 0.15 22.216)
    success: oklch(0.262 0.051 172.552)
    success-foreground: oklch(0.845 0.143 164.978)
    warning: oklch(0.279 0.077 45.635)
    warning-foreground: oklch(0.879 0.169 91.605)
    border: oklch(1 0 0 / 18%)
    input: oklch(1 0 0 / 34%)
    ring: oklch(0.76 0.11 255)
    chart-1: oklch(0.62 0.12 255)
    chart-2: oklch(0.7 0 0)
    chart-3: oklch(0.775 0 0)
    chart-4: oklch(0.85 0 0)
    chart-5: oklch(0.925 0 0)
    sidebar: oklch(0.205 0 0)
    sidebar-foreground: oklch(0.985 0 0)
    sidebar-border: oklch(1 0 0 / 20%)
rounded:
  sm: 0.3rem
  md: 0.4rem
  lg: 0.5rem
  xl: 0.7rem
  2xl: 0.9rem
  3xl: 1.1rem
  4xl: 1.3rem
typography:
  record-title:
    fontFamily: Geist Variable
    fontSize: 1.5rem
    fontWeight: 600
    lineHeight: 2rem
    letterSpacing: -0.025em
  record-title-desktop:
    fontFamily: Geist Variable
    fontSize: 1.875rem
    fontWeight: 600
    lineHeight: 2.25rem
    letterSpacing: -0.025em
  compact-title:
    fontFamily: Geist Variable
    fontSize: 1.25rem
    fontWeight: 600
    lineHeight: 1.75rem
  section-heading:
    fontFamily: Geist Variable
    fontSize: 1.125rem
    fontWeight: 600
    lineHeight: 1.75rem
    letterSpacing: -0.025em
  supporting-heading:
    fontFamily: Geist Variable
    fontSize: 1rem
    fontWeight: 600
    lineHeight: 1.5rem
  body:
    fontFamily: Geist Variable
    fontSize: 0.875rem
    fontWeight: 400
    lineHeight: 1.25rem
  label:
    fontFamily: Geist Variable
    fontSize: 0.875rem
    fontWeight: 500
    lineHeight: 1.25rem
  metadata:
    fontFamily: Geist Variable
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1rem
spacing:
  gap-1: 4px
  gap-2: 8px
  gap-3: 12px
  gap-4: 16px
  gap-6: 24px
  gap-8: 32px
  shell-padding: 24px
  sidebar-width: 200px
  phone-touch-target: 44px
components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
  page-metadata:
    backgroundColor: "{colors.background}"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.metadata}"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.card-foreground}"
    rounded: "{rounded.xl}"
  card-metadata:
    backgroundColor: "{colors.card}"
    textColor: "{colors.muted-foreground}"
  popover:
    backgroundColor: "{colors.popover}"
    textColor: "{colors.popover-foreground}"
  muted-surface:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.muted-foreground}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: 32px
    padding: 0 10px
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.secondary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    height: 32px
    padding: 0 10px
  link:
    backgroundColor: "{colors.background}"
    textColor: "{colors.primary}"
  focus-ring:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ring}"
  nav-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-foreground}"
  sidebar:
    backgroundColor: "{colors.sidebar}"
    textColor: "{colors.sidebar-foreground}"
    width: 200px
  destructive-text:
    backgroundColor: "{colors.background}"
    textColor: "{colors.destructive}"
  destructive-text-on-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.destructive}"
  badge-success:
    backgroundColor: "{colors.success}"
    textColor: "{colors.success-foreground}"
    typography: "{typography.metadata}"
    rounded: "{rounded.md}"
  badge-warning:
    backgroundColor: "{colors.warning}"
    textColor: "{colors.warning-foreground}"
    typography: "{typography.metadata}"
    rounded: "{rounded.md}"
  divider:
    backgroundColor: "{colors.border}"
  input-border:
    backgroundColor: "{colors.input}"
  chart-series-1:
    backgroundColor: "{colors.chart-1}"
  chart-series-2:
    backgroundColor: "{colors.chart-2}"
  chart-series-3:
    backgroundColor: "{colors.chart-3}"
  chart-series-4:
    backgroundColor: "{colors.chart-4}"
  chart-series-5:
    backgroundColor: "{colors.chart-5}"
  page-dark:
    backgroundColor: "{colors.dark.background}"
    textColor: "{colors.dark.foreground}"
  page-metadata-dark:
    backgroundColor: "{colors.dark.background}"
    textColor: "{colors.dark.muted-foreground}"
  card-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.card-foreground}"
  card-metadata-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.muted-foreground}"
  popover-dark:
    backgroundColor: "{colors.dark.popover}"
    textColor: "{colors.dark.popover-foreground}"
  muted-surface-dark:
    backgroundColor: "{colors.dark.muted}"
    textColor: "{colors.dark.muted-foreground}"
  button-primary-dark:
    backgroundColor: "{colors.dark.primary}"
    textColor: "{colors.dark.primary-foreground}"
  button-secondary-dark:
    backgroundColor: "{colors.dark.secondary}"
    textColor: "{colors.dark.secondary-foreground}"
  link-dark:
    backgroundColor: "{colors.dark.background}"
    textColor: "{colors.dark.primary}"
  focus-ring-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.ring}"
  nav-selected-dark:
    backgroundColor: "{colors.dark.accent}"
    textColor: "{colors.dark.accent-foreground}"
  sidebar-dark:
    backgroundColor: "{colors.dark.sidebar}"
    textColor: "{colors.dark.sidebar-foreground}"
  destructive-text-dark:
    backgroundColor: "{colors.dark.background}"
    textColor: "{colors.dark.destructive}"
  destructive-text-on-card-dark:
    backgroundColor: "{colors.dark.card}"
    textColor: "{colors.dark.destructive}"
  badge-success-dark:
    backgroundColor: "{colors.dark.success}"
    textColor: "{colors.dark.success-foreground}"
  badge-warning-dark:
    backgroundColor: "{colors.dark.warning}"
    textColor: "{colors.dark.warning-foreground}"
  divider-dark:
    backgroundColor: "{colors.dark.border}"
  input-border-dark:
    backgroundColor: "{colors.dark.input}"
  sidebar-divider-dark:
    backgroundColor: "{colors.dark.sidebar-border}"
  chart-series-1-dark:
    backgroundColor: "{colors.dark.chart-1}"
  chart-series-2-dark:
    backgroundColor: "{colors.dark.chart-2}"
  chart-series-3-dark:
    backgroundColor: "{colors.dark.chart-3}"
  chart-series-4-dark:
    backgroundColor: "{colors.dark.chart-4}"
  chart-series-5-dark:
    backgroundColor: "{colors.dark.chart-5}"
---

# Label Suite interface contract

This is the design target for the signed-in suite. It records the established
layout rules; it does not certify that every existing screen already follows them.
See [the rollout checklist](docs/ui-continuity.md) for implementation status.

For the current website expressed as a reusable design language, start with
[the living reference](docs/design-language.md) and **Library / Patterns /
Foundations** in Storybook. The reference records the deployed baseline and
distinguishes observed conventions from adoption rules. Extend these existing
tokens and components when adding screens; keep the website as the reference.

The front matter follows the [DESIGN.md format](https://github.com/google-labs-code/design.md).
`npm test` fails when its `colors` or `rounded` differ from `src/styles/global.css`,
when `@google/design.md` reports an error or a warning (including any component
pair below WCAG AA 4.5:1), or when a checked rule below gains a violation.
After changing a token in `global.css`, run `npm run design:tokens -- --write`.

## Overview

A calm, light artist administration workspace, with the clarity of a music
player. Artwork and the selected artist/release give the page its identity.
Operations remain available without filling the screen with every field.

## Colors

The working baseline is white surfaces, quiet cool-neutral dividers, modest
component corners and a restrained blue selection/focus accent from the existing
Catalog and Campaign studies. The owner approved that blue as the suite accent on
8 December 2026: `--primary`, `--ring` and the selected-navigation `--accent`
in `src/styles/global.css` are the only source of its values, and neutrals stay
untinted or cool rather than violet. Artwork supplies personality. Dark mode,
where explicitly selected, must keep the same structure and semantics.

Use the colour roles described in
[the design language](docs/design-language.md#colour-means-something), always
as a foreground/background pair. The `components` front matter lists the pairs
the app uses; the linter checks each one against WCAG AA in both themes.

## Typography

Geist is the incumbent shared font. Use normal readable text sizes and restrained
headings, not oversize dashboard slogans or pervasive uppercase labels. The
`typography` tokens are the existing Tailwind classes:

| Token | Classes | Use |
| --- | --- | --- |
| `record-title` / `record-title-desktop` | `text-2xl sm:text-3xl font-semibold tracking-tight` | Selected artist, release or work |
| `compact-title` | `text-xl font-semibold` | Inspector or compact selected record |
| `section-heading` | `text-lg font-semibold tracking-tight` | Record sections |
| `supporting-heading` | `text-base font-semibold` | A smaller group of working content |
| `body` / `label` | `text-sm` / `text-sm font-medium` | Reading text, controls and action labels |
| `metadata` | `text-xs text-muted-foreground` | Supporting facts; never the only error explanation |

## Layout

- Show the section name once in navigation. Breadcrumbs may repeat it. Keep an
  accessible page heading, visually hidden when it duplicates navigation.
- The object name is meaningful: artist, release, campaign, work or selected
  track. It may identify the current record. Avoid repeated hero summaries.
- Catalog exposes the selected artist → release → track branch. Other branches
  stay available through deliberate browsing.
- Campaign context belongs in the second column: artwork, name, artist and
  purpose. Main content starts with Overview, Outreach, Content and More; no
  second large artwork or campaign hero above those tabs.
- At first glance show identity, current work, the next useful action and
  blockers relevant to it. Evidence, history, setup, imports and advanced fields
  belong in their tab, inspector, accordion or sheet. Do not remove information
  to make the layout look simpler.
- Lists use rows and quiet dividers. Reserve cards for independently meaningful
  content; avoid a card inside a card inside a card.
- Context columns must collapse and restore smoothly. On phones use accessible
  drawers with sensible focus return. Respect reduced motion; ordinary column
  transitions should take approximately 300–350 ms.

### Responsive

- Review every changed route at 1440, 1024, 390 and 320 pixels wide. Nothing
  may clip actions or make the page wider than the viewport.
- Below Tailwind's `md` breakpoint (768 px) the 200 px sidebar gives way to
  BottomNav, and context columns open as Sheets.
- On phones, buttons, row actions and section controls have targets of at
  least 44 px; desktop sizes stay compact (default Button is 32 px high).
- Spacing comes from the `spacing` tokens: 4/8/12 px within a group, 16/24/32 px
  between groups, and the shell's single 24 px inset.

## Components

Use the installed shadcn/ui components in `src/components/ui`. Use semantic
tokens from `src/styles/global.css`; no page-owned font, palette or radius theme.
The corner scale (`rounded`) was owner-approved on 10 December 2026 as shipped.

Use `Button` default for the principal action, outline/secondary for supporting
actions and ghost for navigation/row controls. A multiline selectable row needs
an automatic height; it must not inherit a compact action button's height.
Use Tabs for views, Accordion for optional evidence, Sheet for contextual mobile
work, Dialog for a focused confirmation/form, Table for comparable records and
Badge for quiet state. Preserve keyboard behavior, labels and focus indicators.

Keep the primary sidebar compact. Secondary work stays in collapsible groups;
show child destinations when their parent is active. Artist Overview shows a
short release selection with a route to the full catalog. Images follows the
core catalog and collaboration tabs. Spotify followers and popularity are
provider-owned, read-only observations, never profile inputs or readiness tasks.

Review shared components and meaningful states in Storybook using the same
tokens and fictional records. Follow `docs/storybook.md`, then check the actual
route: an isolated story does not establish integrated workflow correctness.
The [component baseline](docs/component-library.md) documents shared defaults,
component selection and adoption. Review it before continuing page migrations;
avoid overriding primitive appearance in individual pages.

## Do's and Don'ts

Rules marked *checked* are enforced by `npm run design:rules` (part of
`npm test`). Files that already broke them are listed with their counts in
`scripts/design-rules-baseline.json`; a count may only go down, and the
baseline is lowered as those files are fixed.

Do:

- Take colour from semantic tokens and pair every status colour with words.
- Mark one principal action per view with default `Button`.
- Use rows and dividers for lists; keep cards for independent content.
- Format dates, times and money with the shared helpers: `formatShortDate`
  (`src/lib/dates.ts`) and `formatUtcDate` (`src/lib/utc-format.ts`) for
  date-only values, `formatOrgDateTime` (`src/lib/org-date-time.ts`) for
  date-times in the workspace's time zone, `formatMoney` and
  `formatExactMoney` (`src/components/royalties/money.ts`).
- Show missing data as missing, never as zero.

Don't:

- Use `violet-`, `purple-`, `indigo-` or `fuchsia-` classes (*checked*:
  `off-brand-hue`, no exceptions).
- Ask with the browser's `confirm` (`window.confirm(…)` or a bare
  `confirm(…)`); use AlertDialog through `useConfirm` and return focus to the
  trigger (*checked*: `native-confirm`).
- Use `uppercase` eyebrows or labels (*checked*: `uppercase-label`), or widen
  sentence-case text with letter-spacing such as `tracking-[0.12em]`
  (*checked*: `arbitrary-tracking`; `tracking-tight` headings are fine).
- Call `toLocaleString()`, `toLocaleDateString()`, `toLocaleTimeString()`,
  `Intl.NumberFormat` or `Intl.DateTimeFormat` without an explicit locale in
  rendered UI or in the server and shared modules that build its strings;
  server and browser defaults differ and break hydration
  (*checked*: `locale-default-format`).
- Set arbitrary text sizes such as `text-[11px]`; use the type scale
  (*checked*: `arbitrary-text-size`).
- Restyle a `Button` with colour, border or underline classes without naming
  its `variant`; the default variant's primary fill and compact height leak
  through wherever the classes do not replace them
  (*checked*: `button-implicit-variant`).
- Build a checkbox from `Input type="checkbox"`; `Input` frames it with the
  text-field border and full width. Use `Checkbox`
  (*checked*: `input-checkbox`).
- Frame or pad a `NativeSelect` from the call site. The component owns the
  border, background, text colour and focus ring; pass width and offset
  classes, `h-*` when the row needs a taller control, or `bare` for a
  chrome-free select in a row. Never size it through `[&>select]`: that
  fights the wrapper's own height (*checked*: `native-select-restyle`).
- Nest cards in cards, or put a second hero or artwork above a record's tabs.

## Evidence and truth

Start visual proposals from screenshots of shipped interfaces and the accepted
prototypes. Record the source and capture date alongside private design evidence.
Samply informs audio/version clarity; light music players inform record identity
and track rows; Infinite Catalog informs relational/royalty needs. Their themes
and information density are not automatically part of this contract.

Use ImageGen with those screenshots to explore proposals. Never hand-author SVG
UI mockups. State whether Google Stitch actually generated a proposal; an older
stored Stitch theme does not override later user decisions. Generated concepts
are directional, and must be checked against these rules before implementation.

Keep empty, loading, error, permission and populated states honest. Missing data
is not a zero result. Readiness details, rights, audio versions, timestamps,
provenance and financial controls must survive progressive disclosure.

## Acceptance

Check each tab, nested editor, modal, drawer and empty state, not just landing
pages. Compare real rendered screens at desktop and phone sizes against this
contract. Preserve deep links and mutations; verify targeted behavior tests.
Local preview, CI, owner acceptance, merge and deployment are separate states.

## Known gaps

These are recorded so that new work does not copy them; fixing them is
separate work.

- **Checked rules with existing violations** (see
  `scripts/design-rules-baseline.json`): none. Text sizes now come from the
  type scale (`text-xs`/`text-sm`); uppercase labels are cleared; new UI keeps
  both.
- **Charts need labels or direct values.** The `chart-1`–`chart-5` tokens now
  clear 3:1 against the card in both themes, but series still depend on
  tooltips; each chart should also name its series or show the values.
- **Not checked by the linter:** translucent colours (it treats dark `border`
  and `input` as opaque), the destructive text on its `color-mix` tint (measured
  in [the design language](docs/design-language.md#colour-means-something)),
  44 px phone targets and the 300–350 ms column transition.
