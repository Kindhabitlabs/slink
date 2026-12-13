import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../src/index';

const css = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');

/** Custom properties declared in one CSS block, as { name: '#rrggbb' } (solid hex values only). */
function vars(block: string): Record<string, string> {
  return Object.fromEntries(
    Array.from(block.matchAll(/--slink-([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g), (m) => [
      m[1],
      m[2]!.toLowerCase(),
    ]),
  );
}
const light = vars(/:root\s*\{([^}]*)\}/.exec(css)![1]!);
const dark = vars(
  /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)![1]!,
);

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) =>
    c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('brand palette', () => {
  it('uses the logo colours', () => {
    expect(PALETTE.night).toBe('#120B2E');
    expect(PALETTE.red).toBe('#F52236');
    expect(PALETTE.yellow).toBe('#FFCC17');
    expect(PALETTE.green).toBe('#19BC58');
    expect(light.red).toBe(PALETTE.red.toLowerCase());
    expect(light.yellow).toBe(PALETTE.yellow.toLowerCase());
    expect(light.green).toBe(PALETTE.green.toLowerCase());
  });
});

describe.each([
  ['light', { ...light }],
  ['dark', { ...light, ...dark }],
] as const)('%s scheme contrast (WCAG AA, 4.5:1)', (_name, t) => {
  const pairs: Array<[string, string, string]> = [
    ['fg', 'bg', 'text on page'],
    ['fg', 'surface', 'text on card'],
    ['muted', 'bg', 'secondary text on page'],
    ['muted', 'surface', 'secondary text on card'],
    ['accent-fg', 'accent', 'button label'],
    ['accent', 'bg', 'accent text on page'],
    ['focus', 'bg', 'focus ring'],
    ['good-fg', 'good-bg', 'good badge'],
    ['bad-fg', 'bad-bg', 'warning badge'],
  ];
  it.each(pairs)('%s on %s (%s)', (fg, bg) => {
    expect(contrast(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('advice cues (night text on the cue colour)', () => {
  it.each(['speedup', 'easeoff', 'hold', 'none'])('%s is readable', (cue) => {
    expect(contrast(light[`cue-${cue}-fg`]!, light[`cue-${cue}`]!)).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps the four cues visually distinct', () => {
    const colours = ['speedup', 'easeoff', 'hold', 'none'].map((c) => light[`cue-${c}`]);
    expect(new Set(colours).size).toBe(4);
  });
});
