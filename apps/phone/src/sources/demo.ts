import { RingRoadSim, type GeoFix, type TrafficSample } from '@slink/core';
import { DEMO_WARMUP_S } from '../config';
import type { TrafficSource } from './types';

/**
 * Simulated ring road with 0% Slink cars (so waves form). "You" are car 0,
 * a normal human-driven car; its speed stands in for GPS speed on a desk.
 */
export class DemoSource implements TrafficSource {
  readonly name = 'Demo';
  private sim: RingRoadSim;
  private lastNow: number | null = null;
  private ready = false;

  constructor(
    private horizon = 400,
    private warmupS = DEMO_WARMUP_S,
  ) {
    this.sim = new RingRoadSim({ slinkFraction: 0 });
  }

  start(): void {
    if (!this.ready) {
      this.sim.run(this.warmupS); // let stop-and-go waves form, instantly
      this.ready = true;
    }
    this.lastNow = null;
  }
  stop(): void {}

  /** Advance the simulation to wall-clock `now` (seconds). */
  advance(now: number): void {
    if (!this.ready) this.start();
    if (this.lastNow !== null) {
      const elapsed = Math.min(Math.max(0, now - this.lastNow), 2); // cap after a pause
      this.sim.run(Math.round(elapsed / this.sim.config.dt) * this.sim.config.dt);
    }
    this.lastNow = now;
  }

  /** Simulated GPS speed of "you", m/s. */
  ownSpeed(): number {
    return this.sim.vehicles[0]!.speed;
  }

  samples(now: number, _fix: GeoFix | null): TrafficSample[] {
    this.advance(now);
    const L = this.sim.config.ringLength;
    const me = this.sim.vehicles[0]!.position;
    const out: TrafficSample[] = [];
    for (const v of this.sim.vehicles.slice(1)) {
      const d = (((v.position - me) % L) + L) % L; // ring wrap
      if (d > 0 && d <= this.horizon)
        out.push({ distanceAhead: d, speed: v.speed, timestamp: now });
    }
    return out;
  }

  status(): string {
    return 'simulated ring road';
  }
}
