// Keeps the generated token sections of DESIGN.md in step with src/styles/global.css.
// `node scripts/design-tokens.mjs` checks; `--write` rewrites `colors` and `rounded`.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
export const DESIGN_PATH = `${root}DESIGN.md`;
export const CSS_PATH = `${root}src/styles/global.css`;

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n/;

function block(css, selector) {
  const start = css.search(new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`, "m"));
  if (start < 0) throw new Error(`global.css has no top-level ${selector} block`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

function declarations(body) {
  return [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]);
}

/** Literal colour tokens; `var()` aliases are not separate values. */
function themeColors(body) {
  return Object.fromEntries(declarations(body).filter(([name, value]) => name !== "radius" && !value.startsWith("var(")));
}

function rem(value) {
  return `${Number(value.toFixed(4))}rem`;
}

/** The Tailwind radius scale, resolved from the base `--radius`. */
function radiusScale(css) {
  const base = declarations(block(css, ":root")).find(([name]) => name === "radius")?.[1];
  const baseRem = base?.endsWith("rem") ? Number.parseFloat(base) : Number.NaN;
  if (!Number.isFinite(baseRem)) throw new Error(`--radius must be a rem value, found ${base}`);
  const scale = {};
  for (const [name, value] of declarations(block(css, "@theme inline"))) {
    const step = name.match(/^radius-(\w+)$/)?.[1];
    if (!step) continue;
    const factor = value === "var(--radius)" ? 1 : Number(value.match(/^calc\(var\(--radius\) \* ([\d.]+)\)$/)?.[1]);
    if (!Number.isFinite(factor)) throw new Error(`Unsupported --radius-${step} value: ${value}`);
    scale[step] = rem(baseRem * factor);
  }
  return scale;
}

/** The DESIGN.md token sections derived from global.css. */
export function generatedTokens(css) {
  return {
    colors: { ...themeColors(block(css, ":root")), dark: themeColors(block(css, ".dark")) },
    rounded: radiusScale(css),
  };
}

function frontMatter(markdown) {
  const match = markdown.match(FRONT_MATTER);
  if (!match) throw new Error("DESIGN.md must start with YAML front matter");
  return { yaml: match[1], body: markdown.slice(match[0].length) };
}

/** DESIGN.md with its generated sections replaced; hand-written tokens and prose are kept. */
export function syncDesignMarkdown(markdown, css) {
  const { yaml, body } = frontMatter(markdown);
  const document = parseDocument(yaml);
  for (const [key, value] of Object.entries(generatedTokens(css))) document.set(key, value);
  return `---\n${document.toString({ lineWidth: 0 }).trimEnd()}\n---\n${body}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const markdown = readFileSync(DESIGN_PATH, "utf8");
  const synced = syncDesignMarkdown(markdown, readFileSync(CSS_PATH, "utf8"));
  if (process.argv.includes("--write")) {
    writeFileSync(DESIGN_PATH, synced);
  } else if (synced !== markdown) {
    console.error("DESIGN.md tokens differ from src/styles/global.css. Run: npm run design:tokens -- --write");
    process.exitCode = 1;
  }
}
