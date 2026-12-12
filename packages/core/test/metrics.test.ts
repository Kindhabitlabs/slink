import { describe, it, expect } from 'vitest';
import { fuelRate, MetricsAccumulator } from '../src/index';

describe('fuelRate', () => {
  it('equals idle at rest', () => {
    expect(fuelRate(0, 0)).toBeCloseTo(0.25);
  });
  it('rises with speed', () => {
    expect(fuelRate(30, 0)).toBeGreaterThan(fuelRate(15, 0));
    expect(fuelRate(15, 0)).toBeGreaterThan(fuelRate(0, 0));
  });
  it('is higher when accelerating than cruising', () => {
    expect(fuelRate(15, 1)).toBeGreaterThan(fuelRate(15, 0));
  });
  it('never drops below idle when braking', () => {
    expect(fuelRate(15, -3)).toBeGreaterThanOrEqual(0.25);
    expect(fuelRate(0, -3)).toBeGreaterThanOrEqual(0.25);
  });
});

describe('MetricsAccumulator', () => {
  it('returns zeros when empty', () => {
    const s = new MetricsAccumulator().summary();
    expect(s.vehicles).toBe(0);
    for (const k of [
      'meanSpeed',
      'speedStd',
      'brakesPerCarHour',
      'fuelL100km',
      'stoppedFraction',
    ] as const) {
      expect(s[k]).toBe(0);
    }
    expect(Number.isNaN(s.mpg)).toBe(false);
  });

  it('summarises a hand-built sequence', () => {
    const m = new MetricsAccumulator();
    // one car, 10 s each of 0 and 20 m/s, one brake event
    m.add(1, 0, 0, 10, true);
    m.add(1, 20, 0, 10, false);
    m.add(2, 10, 0, 20, false);
    const s = m.summary();
    expect(s.vehicles).toBe(2);
    // distance = 0 + 200 + 200 = 400 over 40 s
    expect(s.meanSpeed).toBeCloseTo(10);
    expect(s.stoppedFraction).toBeCloseTo(10 / 40);
    expect(s.brakesPerCarHour).toBeCloseTo(1 / (40 / 3600));
    expect(s.speedStd).toBeCloseTo(Math.sqrt((0 + 400 + 100) / 3 - (30 / 3) ** 2));
    expect(s.fuelL100km).toBeGreaterThan(0);
    expect(s.mpg).toBeGreaterThan(0);
  });
});
