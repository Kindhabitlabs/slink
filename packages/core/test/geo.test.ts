import { describe, expect, it } from 'vitest';
import {
  angleDiff,
  destinationPoint,
  distanceAheadAlongHeading,
  haversineDistance,
  initialBearing,
} from '../src/geo';

const o = { lat: 40, lon: -100 };

describe('geo', () => {
  it('1 degree of latitude is about 111.2 km', () => {
    expect(haversineDistance({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111195, -2);
  });
  it('bearings', () => {
    expect(initialBearing(o, { lat: 41, lon: -100 })).toBeCloseTo(0, 3);
    expect(initialBearing(o, { lat: 40, lon: -99 })).toBeGreaterThan(89);
    expect(initialBearing(o, { lat: 39, lon: -100 })).toBeCloseTo(180, 3);
    expect(initialBearing(o, { lat: 40, lon: -101 })).toBeGreaterThan(269);
  });
  it('destinationPoint round-trips with distance and bearing', () => {
    const p = destinationPoint(o, 45, 1000);
    expect(haversineDistance(o, p)).toBeCloseTo(1000, 1);
    expect(initialBearing(o, p)).toBeCloseTo(45, 2);
  });
  it('angleDiff wraps', () => {
    expect(angleDiff(10, 350)).toBe(20);
    expect(angleDiff(350, 10)).toBe(-20);
    expect(angleDiff(180, 0)).toBe(-180);
    expect(angleDiff(90, 90)).toBe(0);
  });
  it('distanceAheadAlongHeading', () => {
    const ahead = destinationPoint(o, 90, 500);
    expect(distanceAheadAlongHeading(o, 90, ahead)).toBeCloseTo(500, 0);
    expect(distanceAheadAlongHeading(o, 270, ahead)).toBeNull();
    expect(distanceAheadAlongHeading(o, 0, ahead)).toBeNull();
    const off = destinationPoint(o, 60, 1000); // 30 deg off a 90 heading: borderline
    expect(distanceAheadAlongHeading(o, 90, off, { maxAngle: 40 })).toBeCloseTo(
      1000 * Math.cos(Math.PI / 6),
      0,
    );
    expect(distanceAheadAlongHeading(o, 90, off, { maxAngle: 10 })).toBeNull();
  });
});
