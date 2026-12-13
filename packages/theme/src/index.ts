/** The shared Slink colour palette: midnight indigo plus the red, yellow and green of the logo arch. */
export const PALETTE = {
  night: '#120B2E',
  violet: '#4B1D7A',
  purple: '#7B2FBE',
  red: '#F52236',
  pink: '#FF6FB5',
  orange: '#FF8A3D',
  yellow: '#FFCC17',
  green: '#19BC58',
  sky: '#4CC9F0',
} as const;

export const BRAND_STOPS: ReadonlyArray<{ offset: number; color: string }> = [
  { offset: 0, color: '#F52236' },
  { offset: 0.5, color: '#FFCC17' },
  { offset: 1, color: '#19BC58' },
];

export const BRAND_GRADIENT = 'linear-gradient(90deg, #F52236 0%, #FFCC17 50%, #19BC58 100%)';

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

/**
 * Fill percentage for a range, as a CSS string such as '37.5%'. Clamped to
 * 0%..100%; returns '0%' when max <= min or any input is not finite.
 */
export function rangeFill(min: number, max: number, value: number): string {
  if (![min, max, value].every(Number.isFinite) || max <= min) return '0%';
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return `${+(t * 100).toFixed(4)}%`;
}

/** Minimal shape of a range input needed by syncRange. */
export type RangeLike = Pick<HTMLInputElement, 'min' | 'max' | 'value'> & {
  style: Pick<CSSStyleDeclaration, 'setProperty'>;
};

/**
 * Set the `--fill` custom property on a `.slink-range` from its min/max/value
 * (HTML defaults: min 0, max 100).
 */
export function syncRange(input: RangeLike): void {
  const min = input.min === '' ? 0 : Number(input.min);
  const max = input.max === '' ? 100 : Number(input.max);
  input.style.setProperty('--fill', rangeFill(min, max, Number(input.value)));
}

/**
 * Sync every `input.slink-range` under `root` and keep `--fill` updated on
 * `input` and `change` events (delegated, so ranges added later work too).
 * Returns a cleanup function that removes the listeners.
 */
export function enhanceRanges(root: ParentNode = document): () => void {
  const sel = 'input.slink-range';
  const all = () => root.querySelectorAll<HTMLInputElement>(sel);
  all().forEach(syncRange);
  const onEvent = (e: Event) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.matches(sel)) syncRange(t);
  };
  root.addEventListener('input', onEvent);
  root.addEventListener('change', onEvent);
  return () => {
    root.removeEventListener('input', onEvent);
    root.removeEventListener('change', onEvent);
  };
}

/**
 * Programmatically set a range value. Setting `.value` directly fires no
 * event, so the fill would go stale: always use this (or call syncRange
 * afterwards) for resets. Dispatches a bubbling `input` event unless
 * `emit` is false.
 */
export function setRangeValue(
  input: HTMLInputElement,
  value: number | string,
  { emit = true }: { emit?: boolean } = {},
): void {
  input.value = String(value);
  syncRange(input);
  if (emit) input.dispatchEvent(new Event('input', { bubbles: true }));
}
