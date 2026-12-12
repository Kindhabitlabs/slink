/**
 * The Slink brain: turns speed reports from the road ahead into one steady
 * recommended speed.
 *
 * Idea: a stop-and-go wave is traffic swinging between fast and stopped.
 * Its average speed is what everyone actually gets. If you drive that average
 * the whole time, you arrive no later, you never stop, and the gap in front of
 * you soaks up the wave instead of passing it back to the car behind.
 *
 * Steps on every update:
 * 1. Keep only reports that are on the road ahead (within `horizon`) and fresh
 *    (younger than `maxDataAge`). No fresh reports means no advice.
 * 2. Average their speeds.
 * 3. Blend that into the running advice slowly (`smoothingTime`), so the
 *    advice follows the wave's average, not its peaks and stops.
 * 4. Limit how fast the advice may rise or fall, so it never asks for hard
 *    acceleration or braking.
 * 5. Keep it between a floor and the driver's max speed. It only goes below
 *    the floor when traffic ahead really is slower than that.
 */
import type { Advisory, Cue, TrafficSample } from './types';
import { clamp } from './units';

export interface SlinkConfig {
  /** Only use reports this far ahead, metres. */
  horizon: number;
  /** Ignore reports older than this, seconds. */
  maxDataAge: number;
  /** How long the running average remembers, seconds. Bigger = steadier. */
  smoothingTime: number;
  /** Fastest the advice may rise, m/s per second. */
  maxRise: number;
  /** Fastest the advice may fall, m/s per second. */
  maxFall: number;
  /** Never advise below this unless traffic ahead is slower, m/s. */
  minSpeed: number;
  /** Never advise above this (speed limit / driver's max), m/s. */
  maxSpeed: number;
  /** Within this much of the advice, the cue says "hold", m/s. */
  holdBand: number;
  /** Fewest fresh reports needed before giving advice. */
  minSamples: number;
}

/** Defaults for the phone app. The simulator overrides `horizon` for its short ring road. */
export const DEFAULT_SLINK_CONFIG: SlinkConfig = {
  horizon: 1500, // ≈ 0.9 mile
  maxDataAge: 90,
  smoothingTime: 20,
  maxRise: 0.5, // ≈ 1.1 mph per second
  maxFall: 0.7, // ≈ 1.6 mph per second
  minSpeed: 2.2, // ≈ 5 mph
  maxSpeed: 29, // ≈ 65 mph
  holdBand: 1.0, // ≈ 2 mph
  minSamples: 1,
};

export interface SlinkInput {
  /** Current time, seconds (same clock as sample timestamps). */
  now: number;
  /** Seconds since the last update. */
  dt: number;
  /** The car's own speed, m/s. */
  ownSpeed: number;
  /** Latest reports from the road ahead. */
  samples: readonly TrafficSample[];
}

export class SlinkController {
  readonly config: SlinkConfig;
  private target: number | null = null;

  constructor(config: Partial<SlinkConfig> = {}) {
    this.config = { ...DEFAULT_SLINK_CONFIG, ...config };
  }

  /** Forget the running average (e.g. after a long data gap or a new trip). */
  reset(): void {
    this.target = null;
  }

  update(input: SlinkInput): Advisory {
    const c = this.config;
    const { now, dt, ownSpeed } = input;

    let sum = 0;
    let count = 0;
    let newest = -Infinity;
    for (const s of input.samples) {
      const age = now - s.timestamp;
      if (s.distanceAhead < 0 || s.distanceAhead > c.horizon) continue;
      if (age > c.maxDataAge || age < -1) continue;
      if (!Number.isFinite(s.speed) || s.speed < 0) continue;
      sum += s.speed;
      count++;
      if (s.timestamp > newest) newest = s.timestamp;
    }

    if (count < c.minSamples) {
      this.target = null;
      return {
        targetSpeed: null,
        cue: 'none',
        reason: 'No fresh traffic data ahead',
        dataAge: null,
        sampleCount: 0,
      };
    }

    const average = sum / count;
    if (this.target === null) {
      this.target = average;
    } else {
      const blend = 1 - Math.exp(-Math.max(0, dt) / c.smoothingTime);
      const step = clamp((average - this.target) * blend, -c.maxFall * dt, c.maxRise * dt);
      this.target += step;
    }

    const floor = Math.min(c.minSpeed, average);
    this.target = clamp(this.target, floor, c.maxSpeed);

    const diff = this.target - ownSpeed;
    const cue: Cue = diff > c.holdBand ? 'speedUp' : diff < -c.holdBand ? 'easeOff' : 'hold';
    const reason =
      cue === 'easeOff'
        ? 'Traffic ahead is slower: ease off now to avoid braking later'
        : cue === 'speedUp'
          ? 'Traffic ahead is moving: speed up gently'
          : 'Holding the average speed of traffic ahead';

    return { targetSpeed: this.target, cue, reason, dataAge: now - newest, sampleCount: count };
  }
}
