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

  describe('distance weighting', () => {
    it('is off by default: plain mean regardless of distance', () => {
      expect(DEFAULT_SLINK_CONFIG.weightLength).toBe(Infinity);
      const a = new SlinkController().update(input([S(10, 10), S(20, 1000)]));
      expect(a.targetSpeed).toBeCloseTo(15);
    });

    it('lets nearer samples dominate when weightLength is set', () => {
      const near = new SlinkController({ weightLength: 100 }).update(
        input([S(10, 10), S(20, 1000)]),
      );
      expect(near.targetSpeed!).toBeLessThan(10.01);
      const far = new SlinkController({ weightLength: 100 }).update(
        input([S(10, 1000), S(20, 10)]),
      );
      expect(far.targetSpeed!).toBeGreaterThan(19.99);
    });

    it('with equal distances equals the plain mean', () => {
      const a = new SlinkController({ weightLength: 100 }).update(input([S(10, 50), S(20, 50)]));
      expect(a.targetSpeed).toBeCloseTo(15);
    });
  });

  describe('invalid input', () => {
    it('ignores invalid samples mixed with valid ones', () => {
      const valid = [S(10, 50), S(20, 300)];
      const bad = [S(15, NaN), S(15, 100, NaN), S(NaN, 100), S(15, Infinity), S(15, 100, Infinity)];
      for (const weightLength of [Infinity, 150]) {
        const a = new SlinkController({ weightLength }).update(input(valid));
        const b = new SlinkController({ weightLength }).update(input([...bad, ...valid]));
        expect(b.targetSpeed).toBeCloseTo(a.targetSpeed!);
        expect(b.sampleCount).toBe(2);
      }
    });

    it('gives no advice for a NaN distance alone', () => {
      for (const weightLength of [Infinity, 100]) {
        const a = new SlinkController({ weightLength }).update(input([S(15, NaN)]));
        expect(a.targetSpeed).toBeNull();
        expect(a.cue).toBe('none');
      }
    });

    it('a tiny weightLength gives a finite target near the nearest sample', () => {
      const a = new SlinkController({ weightLength: 0.1 }).update(
        input([S(15, 200), S(25, 600), S(5, 700)]),
      );
      expect(a.targetSpeed).toBeCloseTo(15);
    });

    it('treats weightLength <= 0 or NaN as invalid, i.e. a plain mean', () => {
      for (const weightLength of [0, -5, NaN]) {
        const a = new SlinkController({ weightLength }).update(input([S(10, 10), S(20, 1000)]));
        expect(a.targetSpeed).toBeCloseTo(15);
      }
    });
  });

  describe('gap cap', () => {
    // Own 10 m/s: normal gap 2 + 10 * 1.5 = 17 m; cap factor 2 -> 34 m.
    const mk = () => new SlinkController({ maxGapFactor: 2 });
    const slow = [S(5)];

    it('raises advice to the lead speed when the gap is large', () => {
      const c = mk();
      c.update(input(slow, { ownSpeed: 10 }));
      // Lead goes 12 m/s with a 100 m gap: advice must reach it, at the rise rate.
      const a = c.update({
        ...input([S(5, 100, 101)], { now: 101, ownSpeed: 10 }),
        gapAhead: 100,
        leadSpeed: 12,
      });
      expect(a.targetSpeed).toBeCloseTo(5 + DEFAULT_SLINK_CONFIG.maxRise);
      expect(a.reason).toMatch(/gap/i);
      let last = a;
      for (let t = 2; t < 30; t++)
        last = c.update({
          ...input([S(5, 100, 100 + t)], { now: 100 + t, ownSpeed: 10 }),
          gapAhead: 100,
          leadSpeed: 12,
        });
      expect(last.targetSpeed).toBeCloseTo(12);
    });

    it('never raises above maxSpeed', () => {
      const c = new SlinkController({ maxGapFactor: 2, maxSpeed: 8 });
      c.update(input(slow, { ownSpeed: 10 }));
      let a = c.update(input(slow, { ownSpeed: 10 }));
      for (let t = 1; t < 30; t++)
        a = c.update({
          ...input([S(5, 100, 100 + t)], { now: 100 + t, ownSpeed: 10 }),
          gapAhead: 100,
          leadSpeed: 12,
        });
      expect(a.targetSpeed).toBeCloseTo(8);
    });

    it('does nothing for a small gap', () => {
      const a = mk().update({ ...input(slow, { ownSpeed: 10 }), gapAhead: 30, leadSpeed: 12 });
      expect(a.targetSpeed).toBeCloseTo(5);
      expect(a.reason).not.toMatch(/gap/i);
    });

    it('does nothing when the inputs are absent or partial', () => {
      const plain = mk().update(input(slow, { ownSpeed: 10 }));
      const onlyGap = mk().update({ ...input(slow, { ownSpeed: 10 }), gapAhead: 500 });
      const onlyLead = mk().update({ ...input(slow, { ownSpeed: 10 }), leadSpeed: 12 });
      expect(plain.targetSpeed).toBeCloseTo(5);
      expect(onlyGap.targetSpeed).toBeCloseTo(5);
      expect(onlyLead.targetSpeed).toBeCloseTo(5);
    });

    it('does not lower advice that is already above the lead speed', () => {
      const a = mk().update({
        ...input([S(20)], { ownSpeed: 10 }),
        gapAhead: 100,
        leadSpeed: 12,
      });
      expect(a.targetSpeed).toBeCloseTo(20);
    });
  });

  it('is backwards compatible: default config over a sample set equals the old plain mean and smoothing', () => {
    const samples = [S(8, 20), S(12, 300), S(30, 1400)];
    const a = new SlinkController().update(input(samples));
    expect(a.targetSpeed).toBeCloseTo((8 + 12 + 30) / 3);
    const b = new SlinkController().update({ ...input(samples), gapAhead: undefined });
    expect(b.targetSpeed).toBeCloseTo(a.targetSpeed!);
    expect(b.cue).toBe(a.cue);
    expect(b.reason).toBe(a.reason);
  });
});

function syntheticMean() {
  return 12;
}
