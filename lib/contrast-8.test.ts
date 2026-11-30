import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/*
 * Contrast floor for the theme tokens in app/globals.css.
 * The Phase 8 audit found the dark muted text on the green diagram
 * fills at 4.43:1, just under the 4.5:1 AA bar for normal text; the
 * fills were darkened to #2b4527 (4.77:1). This test reads the same
 * tokens the pages paint with and fails if any measured pair drops
 * below AA again. Pairs mirror scripts/contrast-8.mjs.
 */

const css = fs.readFileSync(
  path.resolve(__dirname, "../app/globals.css"),
  "utf8",
);

function block(selector: string): Record<string, string> {
  const m = css.match(new RegExp(`\\${selector}\\s*\\{([^}]*)\\}`, "s"));
  if (!m) throw new Error(`no ${selector} block in globals.css`);
  const out: Record<string, string> = {};
  for (const hit of m[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)) {
    out[hit[1]] = hit[2].toLowerCase();
  }
  return out;
}

function luminance(hex: string): number {
  const rgb = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [label, foreground token, background token]
const PAIRS: [string, string, string][] = [
  ["ink on bg", "ink", "bg"],
  ["muted on bg", "muted", "bg"],
  ["ink on surface", "ink", "surface"],
  ["muted on surface", "muted", "surface"],
  ["healthy on bg", "healthy", "bg"],
  ["danger on bg", "danger", "bg"],
  ["amber-ink on bg", "amber-ink", "bg"],
  ["accent-ink on accent", "accent-ink", "accent"],
  ["on-plate on plate", "on-plate", "plate"],
  ["diagram-text on server fill", "diagram-text", "diagram-fill-server"],
  ["diagram-text on user fill", "diagram-text", "diagram-fill-user"],
  ["diagram-text on db fill", "diagram-text", "diagram-fill-db"],
  ["diagram-text-muted on cache fill", "diagram-text-muted", "diagram-fill-cache"],
  ["diagram-text-muted on service fill", "diagram-text-muted", "diagram-fill-service"],
  ["diagram-text-muted on monitoring fill", "diagram-text-muted", "diagram-fill-monitoring"],
];

describe("theme contrast floor", () => {
  for (const [theme, selector] of [
    ["dark", ":root"],
    ["light", ".light"],
  ] as const) {
    it(`${theme} theme: every measured pair meets AA (4.5:1)`, () => {
      const tokens = block(selector);
      for (const [label, fg, bg] of PAIRS) {
        expect(tokens[fg], `${theme} --${fg}`).toBeDefined();
        expect(tokens[bg], `${theme} --${bg}`).toBeDefined();
        expect(
          ratio(tokens[fg], tokens[bg]),
          `${theme} ${label} (${tokens[fg]} on ${tokens[bg]})`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
