import { speedColor as paletteColor, SPEED_RAMP } from '@slink/theme';
import { mpsToMph } from '@slink/core';
import { SIM_DEFAULTS } from './config';

const LUT_SIZE = 256;

// Keep interpolation out of the per-car animation loop.
const lut = Array.from({ length: LUT_SIZE }, (_, i) => paletteColor(i / (LUT_SIZE - 1)));

/** Colour for a speed in m/s. */
export function speedColor(mps: number): string {
  const t = mpsToMph(mps) / SIM_DEFAULTS.speedScaleMaxMph;
  return lut[Math.max(0, Math.min(LUT_SIZE - 1, Math.round(t * (LUT_SIZE - 1))))]!;
}

/** Fill a legend element with the ramp as a CSS gradient. */
export function rampGradientCss(): string {
  return `linear-gradient(to right, ${SPEED_RAMP.join(', ')})`;
}
