/*
 * Phase 8 contrast re-measurement: reads the theme tokens out of
 * app/globals.css (:root is the dark-first default, .light the
 * light theme) and prints WCAG contrast ratios for the pairs the
 * UI actually renders. Run: node scripts/contrast-8.mjs
 * (from the project dir). No browser needed — the tokens are the
 * same values the pages paint with.
 */

import fs from 'node:fs';

const css = fs.readFileSync('app/globals.css', 'utf8');

function block(selector) {
  const m = css.match(new RegExp(`\\${selector}\\s*\\{([^}]*)\\}`, 's'));
  if (!m) throw new Error(`no ${selector} block`);
  return m[1];
}

function tokens(text) {
  const out = {};
  for (const m of text.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)) {
    out[m[1]] = m[2].toLowerCase();
  }
  return out;
}

function lum(hex) {
  const rgb = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function ratio(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// The pairs the UI renders: text on its background, in both themes.
const pairs = [
  ['ink on bg', 'ink', 'bg'],
  ['muted on bg', 'muted', 'bg'],
  ['ink on surface', 'ink', 'surface'],
  ['muted on surface', 'muted', 'surface'],
  ['healthy on bg', 'healthy', 'bg'],
  ['danger on bg', 'danger', 'bg'],
  ['amber-ink on bg', 'amber-ink', 'bg'],
  ['accent-ink on accent', 'accent-ink', 'accent'],
  ['on-plate on plate', 'on-plate', 'plate'],
  ['diagram-text on diagram-fill-server', 'diagram-text', 'diagram-fill-server'],
  ['diagram-text on diagram-fill-user', 'diagram-text', 'diagram-fill-user'],
  ['diagram-text on diagram-fill-db', 'diagram-text', 'diagram-fill-db'],
  ['diagram-text-muted on diagram-fill-cache', 'diagram-text-muted', 'diagram-fill-cache'],
];

for (const [name, theme] of [
  ['dark (:root, first paint)', block(':root')],
  ['light (.light)', block('.light')],
]) {
  const t = tokens(theme);
  console.log(`\n${name}`);
  for (const [label, fg, bg] of pairs) {
    if (!t[fg] || !t[bg]) {
      console.log(`  ${label}: token missing (${fg}=${t[fg] ?? '?'}, ${bg}=${t[bg] ?? '?'})`);
      continue;
    }
    const r = ratio(t[fg], t[bg]);
    const verdict = r >= 7 ? 'AAA' : r >= 4.5 ? 'AA ' : 'FAIL';
    console.log(`  ${verdict} ${r.toFixed(2)}:1  ${label}  (${t[fg]} on ${t[bg]})`);
  }
}
