import { describe, expect, it } from 'vitest';
import { destinationPoint } from '@slink/core';
import { FixBuilder } from '../src/gps';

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
