// WCAG contrast check for every text/background pair in theme.css.
// Run: npx tsx packages/theme/scripts/contrast.ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CUE_COLORS } from '../src/index';

const css = readFileSync(fileURLToPath(new URL('../src/theme.css', import.meta.url)), 'utf8');
const mediaAt = css.indexOf('@media');
const light = parse(css.slice(0, mediaAt));
const dark = { ...light, ...parse(css.slice(mediaAt)) };

function parse(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/--slink-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}
function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const MIN = 4.5;
let failed = false;
const rows: string[] = [];
for (const [mode, t] of [
  ['light', light],
  ['dark', dark],
] as const) {
  const pairs: Array<[string, string, string]> = [
    ['fg/bg', t.fg, t.bg],
    ['fg/surface', t.fg, t.surface],
    ['muted/bg', t.muted, t.bg],
    ['muted/surface', t.muted, t.surface],
    ['accent/bg', t.accent, t.bg],
    ['accent/surface', t.accent, t.surface],
    ['accent-fg/accent', t['accent-fg'], t.accent],
  ];
  for (const [k, c] of Object.entries(CUE_COLORS)) pairs.push([`cue ${k}`, c.fg, c.bg]);
  // css cue tokens must match the TS constants
  const css2ts: Record<string, string> = {
    speedUp: 'speedup',
    easeOff: 'easeoff',
    hold: 'hold',
    none: 'none',
  };
  for (const [k, c] of Object.entries(CUE_COLORS)) {
    const n = css2ts[k];
    if (
      t[`cue-${n}`]?.toLowerCase() !== c.bg.toLowerCase() ||
      t[`cue-${n}-fg`]?.toLowerCase() !== c.fg.toLowerCase()
    ) {
      console.error(`theme.css cue-${n} does not match CUE_COLORS`);
      failed = true;
    }
  }
  for (const [name, fg, bg] of pairs) {
    const r = ratio(fg, bg);
    const ok = r >= MIN;
    if (!ok) failed = true;
    rows.push(
      `${mode.padEnd(6)} ${name.padEnd(18)} ${fg} on ${bg}  ${r.toFixed(2).padStart(6)}  ${ok ? 'ok' : 'FAIL'}`,
    );
  }
}
console.log(rows.join('\n'));
for (const mode of ['light', 'dark']) {
  const v = rows
    .filter((r) => r.startsWith(mode))
    .map((r) => parseFloat(r.split(/\s+/).slice(-2)[0]));
  console.log(`min ${mode}: ${Math.min(...v).toFixed(2)}`);
}
if (failed) process.exit(1);
