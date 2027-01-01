import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vitest starts in the frontend folder.
const css = readFileSync("src/styles.css", "utf8");
const end = css.indexOf("\n}");
const tokens = Object.fromEntries([...css.slice(0, end).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map(([, name, color]) => [name, color]));

const luminance = (color: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

const SURFACES = ["bg-app", "bg-panel", "bg-raised", "bg-field"];
const onSurfaces = (...names: string[]) => names.flatMap((name) => SURFACES.map((surface) => [name, surface] as const));

describe("colors of the interface", () => {
  it("calculates the contrast as WCAG does", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  // WCAG 1.4.11: what shows the limits of a control, or its state.
  it.each(onSurfaces("border-strong", "accent", "danger"))("%s has 3:1 on %s", (mark, surface) => {
    expect(contrast(tokens[mark], tokens[surface])).toBeGreaterThanOrEqual(3);
  });

  // WCAG 1.4.3: text.
  it.each<readonly [string, string]>([
    ...onSurfaces("text-primary", "text-secondary", "text-muted", "accent-text", "ok", "attention", "danger"),
    ["text-primary", "bg-hover"],
    ["text-secondary", "bg-hover"],
    ["text-primary", "accent-soft"],
    ["text-secondary", "accent-soft"],
    ["text-muted", "accent-soft"],
    ["accent-text", "accent-soft"],
    ["danger", "danger-soft"],
    ["attention", "attention-soft"],
    ["on-accent", "accent"],
    ["on-accent", "accent-hover"],
  ])("the text %s has 4.5:1 on %s", (text, surface) => {
    expect(contrast(tokens[text], tokens[surface])).toBeGreaterThanOrEqual(4.5);
  });

  it("are the same on the canvas", () => {
    const marks = readFileSync("src/components/CanvasMarks.tsx", "utf8");
    expect(marks).toContain(`const SELECTION = "${tokens.accent}"`);
    expect(marks).toContain(`const ON_SELECTION = "${tokens["on-accent"]}"`);
  });

  it("are all at the top of styles.css", () => {
    const rest = css.slice(end).match(/#[0-9a-f]{3,8}\b(?=[^{}]*;)|rgba?\((?!0, 0, 0)[^)]*\)/gi);
    expect(rest ?? []).toEqual([]);
  });
});
