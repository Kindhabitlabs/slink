/** Unit helpers. The code works in m/s; people read mph. */

export const MPS_PER_MPH = 0.44704;
export const MPS_PER_KMH = 1 / 3.6;

export const mphToMps = (mph: number): number => mph * MPS_PER_MPH;
export const mpsToMph = (mps: number): number => mps / MPS_PER_MPH;
export const kmhToMps = (kmh: number): number => kmh * MPS_PER_KMH;
export const mpsToKmh = (mps: number): number => mps / MPS_PER_KMH;

/** Litres per 100 km to US miles per gallon. */
export const l100kmToMpg = (l100: number): number => (l100 > 0 ? 235.215 / l100 : Infinity);

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
