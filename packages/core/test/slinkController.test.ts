import { describe, it, expect } from 'vitest';
import { SlinkController, DEFAULT_SLINK_CONFIG } from '../src/index';
import type { TrafficSample } from '../src/index';

const S = (speed: number, distanceAhead = 100, timestamp = 100): TrafficSample => ({
  distanceAhead,
  speed,
  timestamp,
});
const input = (
  samples: TrafficSample[],
  o: { now?: number; dt?: number; ownSpeed?: number } = {},
) => ({
  now: 100,
  dt: 1,
  ownSpeed: 15,
  samples,
  ...o,
});

describe('SlinkController', () => {
  it('gives no advice without samples', () => {
    const a = new SlinkController().update(input([]));
    expect(a.targetSpeed).toBeNull();
    expect(a.cue).toBe('none');
    expect(a.dataAge).toBeNull();
    expect(a.sampleCount).toBe(0);
  });

  it('ignores invalid samples', () => {
    const c = new SlinkController();
    const h = DEFAULT_SLINK_CONFIG.horizon;
    const a = c.update(
      input([
        S(10),
        S(25, h + 1), // beyond horizon
        S(25, -5), // behind
        S(25, 100, 100 - DEFAULT_SLINK_CONFIG.maxDataAge - 1), // stale
        S(NaN),
        S(Infinity),
        S(-3),
      ]),
    );
    expect(a.sampleCount).toBe(1);
    expect(a.targetSpeed).toBeCloseTo(10);
  });

  it('returns none when every sample is invalid', () => {
    const a = new SlinkController().update(input([S(10, -1), S(10, 1e9)]));
    expect(a.targetSpeed).toBeNull();
    expect(a.cue).toBe('none');
  });

  it('initialises to the plain average', () => {
    const a = new SlinkController().update(input([S(10), S(14), S(syntheticMean())]));
    expect(a.targetSpeed).toBeCloseTo((10 + 14 + 12) / 3);
    expect(a.sampleCount).toBe(3);
  });

  it('limits the rise per update', () => {
    const c = new SlinkController();
    c.update(input([S(10)], { now: 100 }));
    const a = c.update(input([S(28, 100, 101)], { now: 101 }));
    expect(a.targetSpeed).toBeCloseTo(10 + DEFAULT_SLINK_CONFIG.maxRise);
  });

  it('limits the fall per update', () => {
    const c = new SlinkController();
    c.update(input([S(25)], { now: 100 }));
    const a = c.update(input([S(5, 100, 101)], { now: 101 }));
    expect(a.targetSpeed).toBeCloseTo(25 - DEFAULT_SLINK_CONFIG.maxFall);
  });

  it('smooths toward a new constant average', () => {
    const c = new SlinkController();
    c.update(input([S(10)], { now: 100 }));
    let last = 10;
    for (let t = 1; t <= 600; t++) {
      const a = c.update(input([S(20, 100, 100 + t)], { now: 100 + t }));
      expect(a.targetSpeed!).toBeGreaterThanOrEqual(last - 1e-9);
      last = a.targetSpeed!;
    }
    expect(last).toBeCloseTo(20, 1);
  });

  it('never exceeds maxSpeed', () => {
    const c = new SlinkController({ maxSpeed: 25 });
    expect(c.update(input([S(40)])).targetSpeed).toBe(25);
    for (let t = 1; t < 50; t++) {
      expect(
        c.update(input([S(40, 100, 100 + t)], { now: 100 + t })).targetSpeed,
      ).toBeLessThanOrEqual(25);
    }
  });

  it('does not go below minSpeed unless the average is lower', () => {
    const c = new SlinkController({ minSpeed: 3 });
    c.update(input([S(10)], { now: 100 }));
    let a = c.update(input([S(1, 100, 101)], { now: 101, dt: 1 }));
    // average 1 < minSpeed: floor is the average
    expect(a.targetSpeed!).toBeGreaterThanOrEqual(1);
    for (let t = 2; t < 400; t++) a = c.update(input([S(1, 100, 100 + t)], { now: 100 + t }));
    expect(a.targetSpeed).toBeCloseTo(1, 2);

    const c2 = new SlinkController({ minSpeed: 3 });
    c2.update(input([S(10)], { now: 100 }));
    // average 5 > minSpeed: never below 3
    for (let t = 1; t < 200; t++) {
      expect(
        c2.update(input([S(5, 100, 100 + t)], { now: 100 + t })).targetSpeed!,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('chooses the cue from target minus own speed', () => {
    const mk = (own: number) =>
      new SlinkController({ holdBand: 1 }).update(input([S(20)], { ownSpeed: own }));
    expect(mk(15).cue).toBe('speedUp');
    expect(mk(25).cue).toBe('easeOff');
    expect(mk(20.5).cue).toBe('hold');
    expect(mk(19.5).cue).toBe('hold');
  });

  it('reports dataAge from the newest valid sample', () => {
    const a = new SlinkController().update(
      input([S(10, 100, 90), S(10, 100, 97), S(10, 5000, 99.5)], { now: 100 }),
    );
    expect(a.dataAge).toBeCloseTo(3);
    expect(a.sampleCount).toBe(2);
  });

  it('reset() re-initialises to the current average', () => {
    const c = new SlinkController();
    c.update(input([S(10)], { now: 100 }));
    c.reset();
    expect(c.update(input([S(25, 100, 101)], { now: 101 })).targetSpeed).toBeCloseTo(25);
  });

  it('re-initialises after data goes stale', () => {
    const c = new SlinkController();
    c.update(input([S(10)], { now: 100 }));
    expect(c.update(input([S(10, 100, 100)], { now: 300 })).targetSpeed).toBeNull();
    expect(c.update(input([S(25, 100, 301)], { now: 301 })).targetSpeed).toBeCloseTo(25);
  });
});

function syntheticMean() {
  return 12;
}
