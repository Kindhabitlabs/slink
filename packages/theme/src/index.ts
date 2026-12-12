/** "Sunset": the shared Slink colour palette. */
export const PALETTE = {
  night: '#120B2E',
  violet: '#4B1D7A',
  purple: '#7B2FBE',
  magenta: '#FF2E88',
  pink: '#FF6FB5',
  orange: '#FF8A3D',
  gold: '#FFC53D',
  teal: '#19D3C5',
  sky: '#4CC9F0',
} as const;

export const BRAND_STOPS: ReadonlyArray<{ offset: number; color: string }> = [
  { offset: 0, color: '#FF2E88' },
  { offset: 0.55, color: '#FF8A3D' },
  { offset: 1, color: '#FFC53D' },
];

export const BRAND_GRADIENT = 'linear-gradient(135deg, #FF2E88 0%, #FF8A3D 55%, #FFC53D 100%)';

/** Slow to fast, perceptually uniform ("plasma"-style ramp). */
export const SPEED_RAMP: readonly string[] = [
  '#0D0887',
  '#6A00A8',
  '#B12A90',
  '#E16462',
  '#FCA636',
  '#F0F921',
];

const hexToRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Colour for t in [0,1] (clamped), interpolated in RGB along SPEED_RAMP. */
export function speedColor(t: number): string {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)) * (SPEED_RAMP.length - 1);
  const i = Math.min(SPEED_RAMP.length - 2, Math.floor(x));
  const f = x - i;
  const a = hexToRgb(SPEED_RAMP[i]);
  const b = hexToRgb(SPEED_RAMP[i + 1]);
  const c = a.map((v, k) => Math.round(v + (b[k] - v) * f));
  return (
    '#' +
    c
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export interface CueColor {
  bg: string;
  fg: string;
}

/** Advice-band colours: green-teal speed up, amber ease off, blue hold, grey none. */
export const CUE_COLORS: Record<'speedUp' | 'easeOff' | 'hold' | 'none', CueColor> = {
  speedUp: { bg: '#12B886', fg: '#120B2E' },
  easeOff: { bg: '#FFB020', fg: '#120B2E' },
  hold: { bg: '#2F66EE', fg: '#FFFFFF' },
  none: { bg: '#6B6280', fg: '#FFFFFF' },
};
