// Mechanical checks for the DESIGN.md Do's and Don'ts.
// Existing violations are listed in design-rules-baseline.json; counts may only move with the code.
// `node scripts/design-rules.mjs` checks; `--write` records the current counts as the baseline.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
export const BASELINE_PATH = `${root}scripts/design-rules-baseline.json`;

// A file that binds its own `confirm` (useConfirm's `const [confirm, dialog]`, a local function) calls that, not the native one.
const LOCAL_CONFIRM = /\b(?:function\s+confirm\b|(?:const|let|var)\s+(?:confirm\b|\[\s*confirm\b|\{[^}]*\bconfirm\s*[,}]))/;

/**
 * Each `<Tag …>` opening tag: its top-level attribute text (braces and strings removed), the source of its
 * `className` value, and whether it spreads props. Strings, template literals and comments inside braces are skipped whole.
 */
function jsxTags(source, name) {
  const tags = [];
  for (const { index } of source.matchAll(new RegExp(`<${name}\\b`, "g"))) {
    let depth = 0;
    let quote = "";
    let attrs = "";
    let className = "";
    let capturing = false;
    let spread = false;
    for (let i = index + 1 + name.length; i < source.length; i++) {
      const start = i;
      const char = source[i];
      const opensValue = depth === 0 && /(?:^|\s)className=$/.test(attrs);
      if (quote) {
        // A JSX attribute string has no escapes; JavaScript strings inside braces do.
        if (char === "\\" && depth > 0) i++;
        else if (char === quote) quote = "";
      } else if (depth > 0 && char === "/" && source[i + 1] === "/") {
        i = source.indexOf("\n", i);
        if (i < 0) break;
      } else if (depth > 0 && char === "/" && source[i + 1] === "*") {
        i = source.indexOf("*/", i + 2) + 1;
        if (i < 1) break;
      } else if (char === '"' || char === "'" || char === "`") {
        capturing ||= opensValue;
        quote = char;
      } else if (char === "{") {
        if (depth === 0 && !/=\s*$/.test(attrs)) spread = true;
        capturing ||= opensValue;
        depth++;
      } else if (char === "}") depth--;
      else if (char === ">" && depth === 0) {
        tags.push({ attrs, className, spread, raw: source.slice(index, i + 1) });
        break;
      } else if (depth === 0) attrs += char;
      if (capturing) {
        className += source.slice(start, i + 1);
        if (depth === 0 && !quote) capturing = false;
      }
    }
  }
  return tags;
}

// Background, text colour, border and underline classes, at any state prefix.
const COLOUR_CLASS =
  /(?<![\w-])(?:[\w-]+:)*(?:bg-(?!none\b|clip-)|text-(?:(?!(?:xs|sm|base|lg|[2-9]?xl|left|right|center|start|end|justify|balance|pretty|wrap|nowrap|ellipsis|clip)\b)[a-z]|\[(?!\d)|\()|border(?![\w-])|border-(?!0\b|none\b|transparent\b|[xytrbl]\b|[xytrbl]-[02]\b|\d)|underline\b)/;

// Multi-line row layout, which the default variant's fixed height and nowrap clamp.
const ROW_LAYOUT = /(?<![\w-])(?:[\w-]+:)*(?:h-auto|whitespace-normal|text-left|flex-col|grid)(?![\w-])/;

/** A literal class list, following a `className={constant}` to the constant declared in the same file. */
function classText(source, className) {
  const identifier = /^\{\s*([A-Za-z_$][\w$]*)\s*\}$/.exec(className);
  if (!identifier) return className;
  const declared = new RegExp(
    "(?:const|let|var)\\s+" + identifier[1] + "\\s*=\\s*[\"'`]([^\"'`]*)[\"'`]",
  ).exec(source);
  return declared ? declared[1] : "";
}

// UI rules scan these roots; a rule with `roots` scans those instead.
const UI_ROOTS = ["src/components", "src/pages", "src/layouts"];

/** Rules give a global `pattern`, or `count(source)` when a match depends on the rest of the file. */
export const RULES = {
  "off-brand-hue": {
    pattern: /\b(?:violet|purple|indigo|fuchsia)-\d{2,3}\b/g,
    fix: "Use the semantic tokens (primary, accent) instead of violet/purple/indigo/fuchsia classes.",
  },
  "native-confirm": {
    // window.confirm(...) always; a bare confirm(...) unless the file binds its own confirm.
    // useConfirm's confirm({ ... }) takes an object literal and never counts.
    count: (source) =>
      (source.match(/\b(?:window|globalThis)\.confirm\(/g)?.length ?? 0) +
      (LOCAL_CONFIRM.test(source) ? 0 : source.match(/(?<![.\w])confirm\((?!\s*\{)/g)?.length ?? 0),
    fix: "Confirm with AlertDialog and return focus to the trigger.",
  },
  "uppercase-label": {
    pattern: /\buppercase\b/g,
    fix: "Use sentence-case headings and labels from the type scale.",
  },
  "arbitrary-tracking": {
    // Wide letter-spacing was tuned for uppercase labels; sentence-case text uses the default.
    pattern: /\btracking-\[(?!-)[^\]]*\]/g,
    fix: "Drop the letter-spacing; tighter tracking-tight or tracking-[-…] headings are allowed.",
  },
  "locale-default-format": {
    // No locale, `undefined` or `[]` falls back to the runtime default, as do Intl formatters given only options.
    // Server and shared modules produce strings the UI renders, so they are scanned too.
    pattern: /\.toLocale(?:Date|Time)?String\(\s*(?:\)|undefined\b|\[\s*\])|\bIntl\.(?:NumberFormat|DateTimeFormat)\(\s*(?:\)|undefined\b|\[\s*\]|\{)/g,
    roots: [...UI_ROOTS, "src/server", "src/lib"],
    fix: "Format with the shared helpers; the server and the browser use different default locales.",
  },
  "arbitrary-text-size": {
    pattern: /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/g,
    fix: "Use a type-scale class (text-xs, text-sm, ...) instead of an arbitrary size.",
  },
  "button-implicit-variant": {
    // The default variant is the filled primary action at a fixed compact height; colour classes on top of it
    // leak bg-primary wherever they do not replace it (a quiet row turns into a blue bar).
    count: (source) =>
      jsxTags(source, "Button").filter(
        ({ attrs, className, spread }) =>
          !spread &&
          !/(?:^|\s)variant=/.test(attrs) &&
          (COLOUR_CLASS.test(classText(source, className)) || ROW_LAYOUT.test(classText(source, className))),
      ).length,
    fix: "Give the Button the variant it looks like (outline, secondary, ghost, destructive, link) instead of restyling the default one.",
  },
  "input-checkbox": {
    // Input paints a text-field frame (h-8, border, full width) around whatever type it is given.
    count: (source) => jsxTags(source, "Input").filter(({ raw }) => /\btype="checkbox"/.test(raw)).length,
    fix: "Use the Checkbox component; Input frames a checkbox like a text field.",
  },
  "native-select-restyle": {
    // The wrapper already draws the frame; colour, padding or size classes from the call site land on it as a second box.
    count: (source) =>
      jsxTags(source, "NativeSelect").filter(({ attrs, className }) => {
        if (/(?:^|\s)bare(?:\s|$)/.test(attrs)) return false;
        const classes = classText(source, className);
        // A child-selector height hack fights the wrapper's own height; padding, colour and size restyle its box.
        return (
          /\[&>select\]|\[&_select\]/.test(classes) ||
          /(?:^|\s)(?:border|bg-|rounded|p[xytrbl]?-|text-sm\b|focus:|outline)/.test(classes)
        );
      }).length,
    fix: "NativeSelect draws its own frame; pass width and offset classes, or bare for a select without chrome.",
  },
};

const EXCLUDED = [/\.test\.[cm]?[jt]sx?$/, /\.stories\.[jt]sx?$/, /^src\/components\/press\//, /^src\/pages\/api\//];

function sourceFiles() {
  const roots = new Set(Object.values(RULES).flatMap(({ roots = UI_ROOTS }) => roots));
  return [...roots].flatMap((dir) =>
    readdirSync(`${root}${dir}`, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.(?:tsx?|astro)$/.test(entry.name))
      .map((entry) => `${entry.parentPath.slice(root.length)}/${entry.name}`)
      .filter((path) => !EXCLUDED.some((pattern) => pattern.test(path))),
  ).sort();
}

/** `{ rule: count }` for one source text, over every rule or the given rule names. */
export function countViolations(source, rules = Object.keys(RULES)) {
  return Object.fromEntries(
    rules.map((rule) => {
      const { pattern, count } = RULES[rule];
      return [rule, count ? count(source) : source.match(pattern)?.length ?? 0];
    }),
  );
}

/** `{ rule: { file: count } }` for every rule, files sorted. */
export function scanViolations() {
  const result = Object.fromEntries(Object.keys(RULES).map((rule) => [rule, {}]));
  for (const file of sourceFiles()) {
    const rules = Object.keys(RULES).filter((rule) => (RULES[rule].roots ?? UI_ROOTS).some((dir) => file.startsWith(`${dir}/`)));
    for (const [rule, count] of Object.entries(countViolations(readFileSync(`${root}${file}`, "utf8"), rules))) {
      if (count) result[rule][file] = count;
    }
  }
  return result;
}

export function readBaseline() {
  return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
}

/** Human-readable differences between the scan and the baseline. */
export function compareWithBaseline(actual, baseline) {
  const problems = [];
  for (const [rule, { fix }] of Object.entries(RULES)) {
    const files = new Set([...Object.keys(actual[rule] ?? {}), ...Object.keys(baseline[rule] ?? {})]);
    for (const file of [...files].sort()) {
      const now = actual[rule]?.[file] ?? 0;
      const allowed = baseline[rule]?.[file] ?? 0;
      if (now > allowed) problems.push(`${rule}: ${file} has ${now}, baseline allows ${allowed}. ${fix}`);
      if (now < allowed) problems.push(`${rule}: ${file} now has ${now}, below its baseline of ${allowed}. Lower the baseline with npm run design:rules -- --write.`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const actual = scanViolations();
  if (process.argv.includes("--write")) {
    writeFileSync(BASELINE_PATH, `${JSON.stringify(actual, null, 2)}\n`);
  } else {
    const problems = compareWithBaseline(actual, readBaseline());
    for (const problem of problems) console.error(problem);
    if (problems.length) process.exitCode = 1;
  }
}
