import { describe, it, expect } from 'vitest';
import { HighwaySim, idmAccel, DEFAULT_IDM } from '../src/index';

const positions = (s: HighwaySim) => s.vehicles.map((v) => v.position);

describe('HighwaySim', () => {
  it('is deterministic for a seed', () => {
    const a = new HighwaySim({ seed: 7 });
    const b = new HighwaySim({ seed: 7 });
    const c = new HighwaySim({ seed: 8 });
    a.run(200);
    b.run(200);
    c.run(200);
    expect(a.vehicles.length).toBeGreaterThan(0);
    expect(positions(a)).toEqual(positions(b));
    expect(positions(a)).not.toEqual(positions(c));
  });

  it('keeps cars sorted and not overlapping', () => {
    const sim = new HighwaySim({ slinkFraction: 0.2 });
    sim.run(700);
    for (let i = 1; i < sim.vehicles.length; i++) {
      expect(sim.vehicles[i - 1]!.position).toBeGreaterThan(sim.vehicles[i]!.position);
      expect(sim.gapOf(i)).toBeGreaterThanOrEqual(0);
    }
  });

  it('lets cars exit with positive travel times, and merges ramp cars', () => {
    const sim = new HighwaySim({ inflowPerHour: 1200, rampInflowPerHour: 300 });
    sim.run(600);
    sim.resetMetrics();
    sim.run(600);
    const m = sim.metrics();
    expect(m.exitsPerHour).toBeGreaterThan(0);
    expect(m.meanTravelTime).toBeGreaterThan(0);
    expect(m.merged).toBeGreaterThan(0);
    expect(m.rampQueue).toBeLessThan(20);
    expect(m.collisionsPrevented).toBe(0);
    for (const v of sim.vehicles) expect(v.position).toBeLessThanOrEqual(sim.config.roadLength);
  });

  it('forms stop-and-go waves upstream of the ramp with no Slink cars', () => {
    const sim = new HighwaySim({ seed: 3 });
    sim.run(600);
    sim.resetMetrics();
    sim.run(600);
    const m = sim.metrics();
    expect(m.all.speedStd).toBeGreaterThan(2);
    expect(m.all.brakesPerCarHour).toBeGreaterThan(30);
    expect(m.all.meanSpeed).toBeGreaterThan(3);
    expect(m.all.meanSpeed).toBeLessThan(25);
  });

  it('gives Slink cars advice with fresh data, none with stale data', () => {
    const advice = (dataDelay: number) => {
      const sim = new HighwaySim({ slinkFraction: 1, dataDelay });
      sim.run(300);
      return sim.vehicles.filter((v) => v.isSlink).map((v) => v.advisory);
    };
    const fresh = advice(0);
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.some((a) => a !== null && a.targetSpeed !== null)).toBe(true);
    const stale = advice(100); // beyond slink.maxDataAge (90 s)
    expect(stale.length).toBeGreaterThan(0);
    for (const a of stale) expect(a === null || a.cue === 'none').toBe(true);
  });

  it('empties the road when demand stops', () => {
    const sim = new HighwaySim();
    sim.run(300);
    sim.setLive({ inflowPerHour: 0, rampInflowPerHour: 0 });
    sim.run(900);
    expect(sim.vehicles.length).toBe(0);
  });

  it('empties the road when only mainline demand stops', () => {
    const sim = new HighwaySim({ rampInflowPerHour: 0 });
    sim.run(300);
    sim.setLive({ inflowPerHour: 0 });
    sim.run(600);
    expect(sim.vehicles.length).toBe(0);
  });
  it('merged cars react to the real gap on their first step (no phantom braking)', () => {
    // Regression: a new car's history was compared with its leader's older history,
    // so it perceived a much shorter gap and braked hard for no reason.
    const sim = new HighwaySim({ seed: 1, human: { ...DEFAULT_IDM, noise: 0 } });
    sim.run(60);
    let checked = 0;
    let phantom = 0;
    let seen = sim.metrics().merged;
    for (let s = 0; s < 15000 && checked < 40; s++) {
      sim.step();
      const merged = sim.metrics().merged;
      if (merged === seen) continue;
      seen = merged;
      // The newest car not at the entrance is the one that just merged.
      const i = sim.vehicles.reduce(
        (best, v, k) =>
          v.position > 100 && v.entryTime > sim.vehicles[best]!.entryTime ? k : best,
        0,
      );
      if (i === 0) continue;
      const car = sim.vehicles[i]!;
      const lead = sim.vehicles[i - 1]!;
      const expected = idmAccel(car.speed, sim.gapOf(i), lead.speed, sim.config.human);
      sim.step();
      checked++;
      if (car.accel < expected - 1.5) phantom++;
    }
    expect(checked).toBeGreaterThan(10);
    expect(phantom).toBe(0);
  });
});
