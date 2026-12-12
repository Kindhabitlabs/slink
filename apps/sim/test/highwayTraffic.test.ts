import { describe, expect, it } from 'vitest';
import {
  advance,
  brake,
  type Car,
  gate,
  laneY,
  merge,
  spacing,
  spawnSpeed,
  split,
  taper,
} from '../src/highwayTraffic';

const car = (x: number, v: number, lane = 1): Car => ({
  x,
  v,
  lane,
  enter: lane === 2,
  exit: false,
});
const dt = 1 / 60;
describe('interchange', () => {
  it('keeps a blocked entrance parallel until the through car clears', () => {
    const ramp = car(gate - 1, 0, 2),
      blocker = car(gate, 0);
    for (let i = 0; i < 120; i++) {
      blocker.v = 0;
      advance([ramp, blocker], dt);
      expect(ramp.merging).toBeFalsy();
      expect(ramp.x).toBeLessThanOrEqual(gate);
      expect(laneY(2, ramp.x) - laneY(1, ramp.x)).toBeGreaterThanOrEqual(42);
    }
    for (let i = 0; i < 400; i++) advance([ramp, blocker], dt);
    expect(ramp.lane).toBe(1);
    expect(blocker.x - ramp.x).toBeGreaterThanOrEqual(spacing);
  });
  it('accepts a stopped follower with clearance and holds the slot through the taper', () => {
    const ramp = car(gate, 0, 2),
      follower = car(gate - 35, 0);
    advance([ramp, follower], dt);
    expect(ramp.merging).toBe(true);
    for (let i = 0; i < 300; i++) {
      advance([ramp, follower], dt);
      expect(ramp.x - follower.x).toBeGreaterThanOrEqual(spacing);
    }
    expect(ramp.x).toBeGreaterThan(merge);
    expect(ramp.lane).toBe(1);
  });
  it('lets a fast follower pass instead of cutting it off', () => {
    const ramp = car(gate, 0, 2),
      fast = car(gate - 75, 100);
    for (let i = 0; i < 60; i++) {
      advance([ramp, fast], dt);
      expect(ramp.merging).toBeFalsy();
      expect(fast.v).toBeGreaterThanOrEqual(100);
    }
    expect(fast.x).toBeGreaterThan(gate);
  });
  it('holds a through follower behind a slow exit until the bodies clear', () => {
    const exiting = car(split, 8),
      follower = car(split - 36, 10);
    exiting.exit = true;
    for (let i = 0; i < 1000 && exiting.x < split + taper; i++) {
      exiting.v = 8;
      advance([exiting, follower], dt);
      expect(exiting.lane).toBe(3);
      expect(exiting.x - follower.x).toBeGreaterThanOrEqual(spacing);
    }
    expect(exiting.x).toBeGreaterThanOrEqual(split + taper);
    for (let i = 0; i < 180; i++) {
      exiting.v = 8;
      advance([exiting, follower], dt);
    }
    expect(follower.x).toBeGreaterThan(exiting.x);
    expect(laneY(3, exiting.x) - laneY(1, follower.x)).toBeGreaterThanOrEqual(42);
  });
  it.each([30, 60])('prevents overlaps and starvation at maximum demand at %i Hz', (hz) => {
    const cars: Car[] = [];
    const arrivals = [0, 0, 0],
      passed = [0, 0, 0];
    let minDistance = Infinity,
      peakBrake = 0;
    for (let step = 0; step < 120 * hz; step++) {
      for (let lane = 0; lane < 3; lane++) {
        arrivals[lane] += (lane === 2 ? 1600 : 2200) / (3600 * hz);
        if (arrivals[lane] >= 1 && !cars.some((c) => c.lane === lane && c.x < 35)) {
          arrivals[lane]--;
          const c = car(-20, spawnSpeed(lane, -20, cars), lane);
          c.exit = lane === 1 && step % 3 !== 0;
          cars.push(c);
        }
      }
      const speeds = new Map(cars.map((c) => [c, c.v]));
      advance(cars, 1 / hz);
      for (let i = cars.length - 1; i >= 0; i--) {
        const c = cars[i];
        peakBrake = Math.max(peakBrake, (speeds.get(c)! - c.v) * hz);
        for (let j = 0; j < i; j++) {
          const o = cars[j];
          if (o.x - c.x > 2 * spacing) continue;
          minDistance = Math.min(
            minDistance,
            Math.hypot(o.x - c.x, laneY(c.lane, c.x) - laneY(o.lane, o.x)),
          );
        }
        if (c.x > 1220) {
          passed[c.enter ? 2 : c.lane === 0 ? 0 : 1]++;
          cars.splice(i, 1);
        }
      }
    }
    expect(Number.isFinite(minDistance)).toBe(true);
    expect(minDistance).toBeGreaterThanOrEqual(spacing - 1e-6);
    expect(peakBrake).toBeLessThanOrEqual(brake + 1e-6);
    expect(Math.abs(passed[1] - passed[2])).toBeLessThan(6);
    expect(Math.min(...passed)).toBeGreaterThan(10);
  });
});
