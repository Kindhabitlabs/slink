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
 * 2. Average their speeds, nearer reports counting more (`weightLength`).
 * 3. Blend that into the running advice slowly (`smoothingTime`), so the
 *    advice follows the wave's average, not its peaks and stops.
 * 4. Limit how fast the advice may rise or fall, so it never asks for hard
 *    acceleration or braking.
 * 5. If the gap to the car ahead has grown much bigger than a normal driver
 *    leaves, never advise slower than that car (see `maxGapFactor`).
 * 6. Keep it between a floor and the driver's max speed. It only goes below
 *    the floor when traffic ahead really is slower than that.
 */
import type { Advisory, Cue, TrafficSample } from './types';
import { clamp } from './units';

export interface SlinkConfig {
  /** Only use reports this far ahead, metres. */
  horizon: number;
  /**
   * Reports are weighted by exp(-distanceAhead / weightLength), so the cars
   * just ahead count most and the far road (e.g. a slow merge zone 800 m away)
   * does not drag the advice down early. Metres. Infinity (the default) means
   * every report counts equally: a plain mean, as the phone app uses. The
   * simulators opt in with horizon / 3.
   */
  weightLength: number;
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
  /**
   * Gap cap: when the gap to the car ahead exceeds maxGapFactor times the
   * normal following gap (minGap + speed * timeHeadway), the advice is not
   * allowed below that car's speed. Needs `gapAhead` and `leadSpeed` inputs.
   * Tuned on the highway on-ramp benchmark: 1.5 and up slow the section; about
   * 1.2 keeps throughput. A big value switches the cap off in practice.
   */
  maxGapFactor: number;
  /** Normal standstill gap, metres (matches DEFAULT_IDM). */
  minGap: number;
  /** Normal time headway, seconds (matches DEFAULT_IDM). */
  timeHeadway: number;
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
  weightLength: Infinity, // plain mean; the simulators opt in with horizon / 3
  maxGapFactor: 1.2, // tuned on the highway rush-hour benchmark (see highwaySim.ts)
  minGap: 2,
  timeHeadway: 1.5,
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
  /** Optional: clear gap to the car directly ahead, bumper to bumper, metres. */
  gapAhead?: number;
  /** Optional: speed of the car directly ahead, m/s. */
  leadSpeed?: number;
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

    // A weightLength that is NaN or <= 0 is invalid and treated as Infinity
    // (plain mean). Infinity means plain mean, computed without exp().
    const L = c.weightLength > 0 ? c.weightLength : Infinity;
    const valid: TrafficSample[] = [];
    let dMin = Infinity;
    let newest = -Infinity;
    for (const s of input.samples) {
      if (!Number.isFinite(s.distanceAhead) || !Number.isFinite(s.timestamp)) continue;
      if (!Number.isFinite(s.speed) || s.speed < 0) continue;
      const age = now - s.timestamp;
      if (s.distanceAhead < 0 || s.distanceAhead > c.horizon) continue;
      if (age > c.maxDataAge || age < -1) continue;
      valid.push(s);
      if (s.distanceAhead < dMin) dMin = s.distanceAhead;
      if (s.timestamp > newest) newest = s.timestamp;
    }
    // Weights are relative to the nearest sample, so they cannot all underflow.
    let sum = 0;
    let weightSum = 0;
    for (const s of valid) {
      const w = L === Infinity ? 1 : Math.exp(-(s.distanceAhead - dMin) / L);
      sum += w * s.speed;
      weightSum += w;
    }
    const count = valid.length;
    const average = sum / weightSum;
    // Never turn a missing or zero denominator into "traffic is stopped".
    const noData = count < c.minSamples || !(weightSum > 0) || !Number.isFinite(average);

    if (noData) {
      this.target = null;
      return {
        targetSpeed: null,
        cue: 'none',
        reason: 'No fresh traffic data ahead',
        dataAge: null,
        sampleCount: 0,
      };
    }

    const before = this.target;
    if (this.target === null) {
      this.target = average;
    } else {
      const blend = 1 - Math.exp(-Math.max(0, dt) / c.smoothingTime);
      const step = clamp((average - this.target) * blend, -c.maxFall * dt, c.maxRise * dt);
      this.target += step;
    }

    // Gap cap: don't open holes the road behind can't fill. A big gap in front
    // wastes road space, so close it by keeping up with the car ahead
    // (the FollowerStopper idea from the CIRCLES research).
    let closingGap = false;
    const { gapAhead, leadSpeed } = input;
    if (
      gapAhead !== undefined &&
      leadSpeed !== undefined &&
      Number.isFinite(gapAhead) &&
      Number.isFinite(leadSpeed) &&
      gapAhead > c.maxGapFactor * (c.minGap + Math.max(0, ownSpeed) * c.timeHeadway)
    ) {
      const wanted = Math.min(leadSpeed, c.maxSpeed);
      if (this.target < wanted) {
        const reach = before === null ? wanted : Math.min(wanted, before + c.maxRise * dt);
        if (reach > this.target) {
          this.target = reach;
          closingGap = true;
        }
      }
    }

    const floor = Math.min(c.minSpeed, average);
    this.target = clamp(this.target, floor, c.maxSpeed);

    const diff = this.target - ownSpeed;
    const cue: Cue = diff > c.holdBand ? 'speedUp' : diff < -c.holdBand ? 'easeOff' : 'hold';
    const reason = closingGap
      ? 'Closing a large gap: keep up with the car ahead'
      : cue === 'easeOff'
        ? 'Traffic ahead is slower: ease off now to avoid braking later'
        : cue === 'speedUp'
          ? 'Traffic ahead is moving: speed up gently'
          : 'Holding the average speed of traffic ahead';

    return { targetSpeed: this.target, cue, reason, dataAge: now - newest, sampleCount: count };
  }
}
