import { readFileSync } from "node:fs";
import { contrastRatio, lint } from "@google/design.md/linter";
import { describe, expect, it } from "vitest";
import { compareWithBaseline, countViolations, readBaseline, scanViolations } from "./design-rules.mjs";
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

  it("keep every chart series at 3:1 or more against the card in both themes", () => {
    const { colors } = lint(design).designSystem;
    for (const theme of ["", "dark."]) {
      for (const series of [1, 2, 3, 4, 5]) {
        const ratio = contrastRatio(colors.get(`${theme}chart-${series}`), colors.get(`${theme}card`));
        expect(ratio, `${theme}chart-${series}`).toBeGreaterThanOrEqual(3);
      }
    }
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

  it("count native confirm calls but not useConfirm's object calls", () => {
    const nativeConfirms = (source) => countViolations(source)["native-confirm"];
    expect(nativeConfirms(`if (confirm("Delete?")) remove();`)).toBe(1);
    expect(nativeConfirms("if (confirm(message)) remove();")).toBe(1);
    expect(nativeConfirms("if (window.confirm(`Delete ${name}?`)) remove();")).toBe(1);
    expect(nativeConfirms("const ok = globalThis.confirm(text);")).toBe(1);
    expect(nativeConfirms(`const [confirm, dialog] = useConfirm();\nif (!(await confirm({ title: "Leave?" }))) return;`)).toBe(0);
    expect(nativeConfirms(`const [confirm, dialog] = useConfirm();\nconst leave = () => confirm(dirty ? leaveDraft : leaveForm);`)).toBe(0);
    expect(nativeConfirms("await confirm({\n  title: \"Archive?\",\n});")).toBe(0);
    expect(nativeConfirms("async function confirm() {}\nonClick={() => void confirm()}")).toBe(0);
    expect(nativeConfirms("onConfirm(id); dialog.confirm(id);")).toBe(0);
  });

  it("count wide arbitrary letter-spacing but allow tighter tracking", () => {
    const tracking = (source) => countViolations(source)["arbitrary-tracking"];
    expect(tracking(`className="text-xs tracking-[0.14em]"`)).toBe(1);
    expect(tracking(`className="tracking-[2px] tracking-tight tracking-[-0.02em]"`)).toBe(1);
  });

  it("count Buttons restyled without a variant", () => {
    const implicit = (source) => countViolations(source)["button-implicit-variant"];
    expect(implicit(`<Button type="button" onClick={() => open(id)} className="grid w-full text-left hover:bg-muted/45">`)).toBe(1);
    expect(implicit(`<Button className="grid w-full text-left" onClick={() => open(id)}>`)).toBe(1);
    expect(implicit(`<Button className={\`h-9 \${active ? "bg-foreground" : "text-muted-foreground"}\`} onClick={() => a > b}>`)).toBe(1);
    expect(implicit(`<Button className="border border-border px-3">`)).toBe(1);
    expect(implicit(`<Button className="hover:bg-transparent">`)).toBe(1);
    expect(implicit(`<Button className="text-(--brand)">`)).toBe(1);
    expect(implicit(`<Button onClick={() => setForm({ ...form })} className="bg-muted">`)).toBe(1);
    expect(implicit(`<Button data-variant="quiet" className="bg-muted">`)).toBe(1);
    expect(implicit(`<Button onClick={() => { /* don't */ go(); }} className="bg-muted">`)).toBe(1);
    expect(implicit(`<Button className="mt-4 w-full text-sm" onClick={() => go()}>`)).toBe(0);
    expect(implicit(`<Button aria-label="Toggle border" aria-describedby="text-help" className="mt-4">`)).toBe(0);
    expect(implicit(`<Button render={<a className="text-primary" />} className="w-full">`)).toBe(0);
    expect(implicit(`<Button variant="ghost" className="text-muted-foreground hover:bg-muted">`)).toBe(0);
    expect(implicit(`<Button {...buttonProps} className="text-muted-foreground">`)).toBe(0);
  });

  it("count checkboxes built from Input", () => {
    const boxes = (source) => countViolations(source)["input-checkbox"];
    expect(boxes(`<Input type="checkbox" checked={on} onChange={toggle} />`)).toBe(1);
    expect(boxes(`<Input\n  type="checkbox"\n  checked={on}\n  className="mt-1"\n/>`)).toBe(1);
    expect(boxes(`<Checkbox checked={on} onCheckedChange={toggle} />`)).toBe(0);
    expect(boxes(`<Input type="text" value={query} onChange={edit} />`)).toBe(0);
    expect(boxes(`<Input aria-label="type='checkbox'" />`)).toBe(0);
  });

  it("count NativeSelects restyled from the call site", () => {
    const selects = (source) => countViolations(source)["native-select-restyle"];
    expect(selects(`<NativeSelect className="w-full border border-input bg-background p-2 text-sm" />`)).toBe(1);
    expect(selects(`<NativeSelect className="max-w-40 bg-transparent" />`)).toBe(1);
    expect(selects(`<NativeSelect bare className="px-1 text-xs" />`)).toBe(0);
    expect(selects(`<NativeSelect bare className="max-w-40" />`)).toBe(0);
    expect(selects(`<NativeSelect className="mt-1 h-10 w-full" />`)).toBe(0);
    // A child-select height fights the wrapper's own height instead of asking it to grow.
    expect(selects(`<NativeSelect className="[&>select]:min-h-11" />`)).toBe(1);
    expect(selects(`<NativeSelect className="h-10 w-full" />`)).toBe(0);
    // A shared constant is followed into the file, so a restyled select cannot hide behind one.
    expect(selects(`const fieldClass = "mt-1 h-10 w-full border border-border px-3";\nconst F = () => <NativeSelect className={fieldClass} />;`)).toBe(1);
    expect(selects(`const fieldClass = "mt-1 h-10 w-full";\nconst F = () => <NativeSelect className={fieldClass} />;`)).toBe(0);
  });
});
