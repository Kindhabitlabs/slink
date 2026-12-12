// WCAG contrast check for every text/background pair in theme.css.
// Run: npx tsx packages/theme/scripts/contrast.ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CUE_COLORS } from '../src/index';

const css = readFileSync(fileURLToPath(new URL('../src/theme.css', import.meta.url)), 'utf8');
const mediaAt = css.indexOf('@media');
const light = parse(css.slice(0, mediaAt));
const overrideAt = css.indexOf('/* Manual theme override');
const dark = { ...light, ...parse(css.slice(mediaAt, overrideAt)) };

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
/** sRGB mix like CSS color-mix(in srgb, a pct%, b). */
function mix(a: string, pct: number, b: string): string {
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const ch = (sh: number) =>
    Math.round((((x >> sh) & 255) * pct) / 100 + (((y >> sh) & 255) * (100 - pct)) / 100);
  return '#' + [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join('');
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
    ['value pill', t.accent, mix(t.accent, 8, t.surface)],
    ['btn top stop', t['accent-fg'], mix(t.accent, 92, '#ffffff')],
    ['btn bottom stop', t['accent-fg'], t.accent],
    ['ghost/bg', t.fg, t.bg],
    ['ghost/surface', t.fg, t.surface],
    ['ghost hover/surface', t.fg, mix(t.accent, 10, t.surface)],
    ['ghost hover/bg', t.fg, mix(t.accent, 10, t.bg)],
    ['segmented sel', t.accent, t.surface],
    ['segmented sel dark', t.accent, t['surface-2']],
    ['segmented idle dark', t.muted, t.bg],
    ['segmented idle', t.muted, t['surface-2']],
    ['stat label', t.muted, t['surface-2']],
    ['stat value', t.fg, t['surface-2']],
    ['delta good', t['good-fg'], t['good-bg']],
    ['delta bad', t['bad-fg'], t['bad-bg']],
    ['delta neutral', t.muted, t.surface],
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
