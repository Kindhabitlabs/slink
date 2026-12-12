import { mpsToMph } from '@slink/core';
import { SIM_DEFAULTS } from './config';

const LUT_SIZE = 256;

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Precomputed lookup table: index 0 = slowest, 255 = fastest.
const lut: string[] = (() => {
  const stops = SIM_DEFAULTS.speedRamp.map(hexToRgb);
  const out: string[] = [];
  for (let i = 0; i < LUT_SIZE; i++) {
    const x = (i / (LUT_SIZE - 1)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(x));
    const f = x - k;
    const c = stops[k]!.map((v, j) => Math.round(v + (stops[k + 1]![j]! - v) * f));
    out.push(`rgb(${c[0]},${c[1]},${c[2]})`);
  }
  return out;
})();

/** Colour for a speed in m/s. */
export function speedColor(mps: number): string {
  const t = mpsToMph(mps) / SIM_DEFAULTS.speedScaleMaxMph;
  return lut[Math.max(0, Math.min(LUT_SIZE - 1, Math.round(t * (LUT_SIZE - 1))))]!;
}

/** Fill a legend element with the ramp as a CSS gradient. */
export function rampGradientCss(): string {
  return `linear-gradient(to right, ${SIM_DEFAULTS.speedRamp.join(', ')})`;
}
