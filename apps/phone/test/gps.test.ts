import { describe, expect, it } from 'vitest';
import { destinationPoint } from '@slink/core';
import { FixBuilder, usableSpeedFix } from '../src/gps';

const o = { lat: 40, lon: -100 };
const raw = (
  p: { lat: number; lon: number },
  t: number,
  speed: number | null = null,
  heading: number | null = null,
) => ({
  ...p,
  speed,
  heading,
  accuracy: 5,
  timestamp: t,
});

describe('FixBuilder', () => {
  it('derives speed and heading from movement', () => {
    const b = new FixBuilder();
    b.build(raw(o, 0));
    const f = b.build(raw(destinationPoint(o, 90, 20), 1));
    expect(f.speed).toBeCloseTo(20, 0);
    expect(f.heading).toBeCloseTo(90, 0);
  });
  it('does not derive heading for tiny moves, uses supplied values as-is', () => {
    const b = new FixBuilder();
    b.build(raw(o, 0));
    expect(b.build(raw(destinationPoint(o, 90, 2), 1)).heading).toBeNull();
    const f = b.build(raw(o, 2, 7, 123));
    expect(f.speed).toBe(7);
    expect(f.heading).toBe(123);
  });
});

describe('live GPS speed gate', () => {
  const fix = raw(o, 100, 0, 90);
  it('accepts a real zero and rejects missing or invalid speeds', () => {
    expect(usableSpeedFix(fix, 101)).toBe(true);
    for (const speed of [null, -1, NaN, Infinity]) {
      expect(usableSpeedFix({ ...fix, speed }, 101)).toBe(false);
    }
    expect(usableSpeedFix(null, 101)).toBe(false);
  });
  it('rejects stale, future and low-quality positions', () => {
    expect(usableSpeedFix(fix, 105)).toBe(false);
    expect(usableSpeedFix(fix, 99)).toBe(false);
    expect(usableSpeedFix({ ...fix, lat: NaN }, 101)).toBe(false);
    expect(usableSpeedFix({ ...fix, lon: 181 }, 101)).toBe(false);
    expect(usableSpeedFix({ ...fix, accuracy: 50 }, 104.9)).toBe(true);
    for (const accuracy of [null, -1, 51, NaN]) {
      expect(usableSpeedFix({ ...fix, accuracy }, 101)).toBe(false);
    }
  });
  it('does not infer speed across a GPS outage or a poor fix', () => {
    const b = new FixBuilder();
    b.build(fix);
    expect(b.build(raw(o, 110)).speed).toBeNull();
    b.build({ ...raw(o, 111), accuracy: 200 });
    expect(b.build(raw(o, 112)).speed).toBeNull();
  });
});
