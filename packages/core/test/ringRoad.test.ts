import { describe, it, expect } from 'vitest';
import { RingRoadSim } from '../src/index';

const positions = (s: RingRoadSim) => s.vehicles.map((v) => v.position);

function measured(slinkFraction: number, seed = 1) {
  const sim = new RingRoadSim({ seed, slinkFraction });
  sim.run(300);
  sim.resetMetrics();
  sim.run(300);
  return sim.metrics();
}

describe('RingRoadSim', () => {
  it('is deterministic for a seed', () => {
    const a = new RingRoadSim({ seed: 7 });
    const b = new RingRoadSim({ seed: 7 });
    const c = new RingRoadSim({ seed: 8 });
    a.run(60);
    b.run(60);
    c.run(60);
    expect(positions(a)).toEqual(positions(b));
    expect(positions(a)).not.toEqual(positions(c));
  });

  it('keeps cars from overlapping and positions on the ring', () => {
    const sim = new RingRoadSim();
    sim.run(300);
    for (let i = 0; i < sim.vehicles.length; i++) {
      expect(sim.gapOf(i)).toBeGreaterThanOrEqual(0);
      expect(sim.vehicles[i]!.position).toBeGreaterThanOrEqual(0);
      expect(sim.vehicles[i]!.position).toBeLessThan(sim.config.ringLength);
    }
  });

  describe('waves and Slink effect', () => {
    const base = measured(0);
    const slink = measured(0.1);

    it('forms stop-and-go waves with no Slink cars', () => {
      expect(base.all.speedStd).toBeGreaterThan(2);
      expect(base.all.brakesPerCarHour).toBeGreaterThan(50);
    });

    it('10% Slink clearly reduces speed swings and braking', () => {
      expect(slink.all.speedStd).toBeLessThan(base.all.speedStd / 2);
      expect(slink.all.brakesPerCarHour).toBeLessThan(base.all.brakesPerCarHour / 2);
    });
  });

  it('setSlinkFraction marks rounded count, spread out, and clears', () => {
    const sim = new RingRoadSim();
    sim.run(5);
    sim.setSlinkFraction(0.1);
    const ids = sim.vehicles.filter((v) => v.isSlink).map((v) => v.id);
    expect(ids).toHaveLength(6);
    const n = sim.vehicles.length;
    for (let k = 0; k < ids.length; k++) {
      const d = (ids[(k + 1) % ids.length]! - ids[k]! + n) % n;
      expect(d).toBeGreaterThanOrEqual(Math.floor(n / 6));
      expect(d).toBeLessThanOrEqual(Math.ceil(n / 6));
    }
    sim.run(5);
    expect(sim.vehicles.some((v) => v.isSlink && v.advisory !== null)).toBe(true);
    sim.setSlinkFraction(0);
    expect(sim.vehicles.every((v) => !v.isSlink && v.advisory === null)).toBe(true);
  });

  it('Slink cars get advice with fresh data', () => {
    const sim = new RingRoadSim({ slinkFraction: 0.1, dataDelay: 0 });
    sim.run(20);
    for (const v of sim.vehicles.filter((x) => x.isSlink)) {
      expect(v.advisory).not.toBeNull();
      expect(v.advisory!.targetSpeed).not.toBeNull();
      expect(v.advisory!.cue).not.toBe('none');
    }
  });

  it('gives cue none when data is older than maxDataAge', () => {
    const sim = new RingRoadSim({
      slinkFraction: 0.1,
      dataDelay: 120,
      slink: { maxDataAge: 90 } as never,
    });
    sim.run(250);
    const slinkCars = sim.vehicles.filter((x) => x.isSlink);
    expect(slinkCars.length).toBeGreaterThan(0);
    for (const v of slinkCars) {
      expect(v.advisory).not.toBeNull();
      expect(v.advisory!.cue).toBe('none');
      expect(v.advisory!.targetSpeed).toBeNull();
    }
  });

  // With 10% Slink the ring is smooth (max gap ~20 m < 1.5x avg gap), so a lower gap factor is needed to trigger cut-ins.
  it('cut-ins keep a single cycle of leaders', () => {
    const sim = new RingRoadSim({ slinkFraction: 0.1, cutInRate: 0.2, cutInGapFactor: 1.1 });
    sim.run(300);
    expect(sim.metrics().cutIns).toBeGreaterThan(0);
    const n = sim.vehicles.length;
    const seen = new Set<number>();
    let i = 0;
    for (let k = 0; k < n; k++) {
      expect(seen.has(i)).toBe(false);
      seen.add(i);
      i = sim.leaderOf(i);
    }
    expect(i).toBe(0);
    expect(seen.size).toBe(n);
  });

  it('resetMetrics zeroes measuredTime', () => {
    const sim = new RingRoadSim();
    sim.run(10);
    expect(sim.metrics().measuredTime).toBeCloseTo(10);
    sim.resetMetrics();
    expect(sim.metrics().measuredTime).toBe(0);
  });
});
