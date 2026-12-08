import { readFileSync } from "node:fs";
import { lint } from "@google/design.md/linter";
import { describe, expect, it } from "vitest";
import { compareWithBaseline, readBaseline, scanViolations } from "./design-rules.mjs";
import { CSS_PATH, DESIGN_PATH, generatedTokens, syncDesignMarkdown } from "./design-tokens.mjs";

const design = readFileSync(DESIGN_PATH, "utf8");
const css = readFileSync(CSS_PATH, "utf8");

describe("DESIGN.md tokens", () => {
  it("match src/styles/global.css (run npm run design:tokens -- --write)", () => {
    expect(syncDesignMarkdown(design, css)).toBe(design);
  });

  it("detect a changed theme value", () => {
    const changed = css.replace(/(\.dark \{[^}]*--primary: )[^;]+/, "$1oklch(0.7 0.2 300)");
    expect(generatedTokens(changed).colors.dark.primary).toBe("oklch(0.7 0.2 300)");
    expect(syncDesignMarkdown(design, changed)).not.toBe(design);
  });

  it("pass the DESIGN.md linter, including WCAG AA for every component pair", () => {
    const { findings } = lint(design);
    expect(findings.filter((finding) => finding.severity !== "info")).toEqual([]);
  });
});

describe("Do's and Don'ts checks", () => {
  it("add no violations beyond scripts/design-rules-baseline.json", () => {
    expect(compareWithBaseline(scanViolations(), readBaseline())).toEqual([]);
  });

  it("report increases and require the baseline to drop when violations are fixed", () => {
    const problems = compareWithBaseline(
      { "native-confirm": { "a.tsx": 2 }, "off-brand-hue": { "b.tsx": 1 } },
      { "native-confirm": { "a.tsx": 1, "c.tsx": 1 } },
    );
    expect(problems).toEqual([
      expect.stringMatching(/^off-brand-hue: b\.tsx has 1, baseline allows 0\./),
      expect.stringMatching(/^native-confirm: a\.tsx has 2, baseline allows 1\./),
      expect.stringMatching(/^native-confirm: c\.tsx now has 0, below its baseline of 1\./),
    ]);
  });
});
