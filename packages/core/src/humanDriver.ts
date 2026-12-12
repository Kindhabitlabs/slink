/**
 * A normal human driver: the Intelligent Driver Model (IDM).
 *
 * IDM is the standard traffic-science formula for a driver who looks only at
 * the car directly ahead. It speeds up toward a desired speed and brakes when
 * the gap to the car ahead gets shorter than they like. Add a reaction delay
 * and a little randomness, and stop-and-go waves appear on their own, just as
 * in real traffic.
 */
import { clamp } from './units';

export interface IdmParams {
  /** Speed the driver wants on an empty road, m/s. */
  desiredSpeed: number;
  /** Preferred time gap to the car ahead, seconds. */
  timeHeadway: number;
  /** Bumper-to-bumper gap kept when stopped, metres. */
  minGap: number;
  /** Normal acceleration, m/s². */
  maxAccel: number;
  /** Comfortable braking, m/s². */
  comfortDecel: number;
  /** How sharply the driver eases off near desired speed (IDM uses 4). */
  delta: number;
  /** Seconds between seeing something and reacting to it. */
  reactionTime: number;
  /** Random wobble in the driver's pedal input, m/s² (standard deviation). */
  noise: number;
}

/**
 * Defaults tuned so a ring road of everyday drivers forms stop-and-go waves.
 * Change these to make drivers calmer (lower reactionTime/noise) or worse.
 */
export const DEFAULT_IDM: IdmParams = {
  desiredSpeed: 30, // ≈ 67 mph
  timeHeadway: 1.5,
  minGap: 2,
  maxAccel: 1.0,
  comfortDecel: 1.5,
  delta: 4,
  reactionTime: 0.8,
  noise: 0.3,
};

/** Hardest braking a car can physically do, m/s². */
export const MAX_BRAKE = 9;

/**
 * IDM acceleration for a car going `speed` with `gap` metres of clear road
 * to a car going `leadSpeed`.
 */
export function idmAccel(
  speed: number,
  gap: number,
  leadSpeed: number,
  p: IdmParams,
  desiredSpeed: number = p.desiredSpeed,
): number {
  const v = Math.max(0, speed);
  const dv = v - leadSpeed;
  const desiredGap =
    p.minGap +
    Math.max(0, v * p.timeHeadway + (v * dv) / (2 * Math.sqrt(p.maxAccel * p.comfortDecel)));
  const freeRoad = 1 - Math.pow(v / Math.max(desiredSpeed, 0.1), p.delta);
  const interaction = Math.pow(desiredGap / Math.max(gap, 0.1), 2);
  return clamp(p.maxAccel * (freeRoad - interaction), -MAX_BRAKE, p.maxAccel);
}

/** Steady speed an IDM driver settles at with a fixed `gap` to the car ahead. */
export function idmEquilibriumSpeed(gap: number, p: IdmParams): number {
  let lo = 0;
  let hi = p.desiredSpeed;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (idmAccel(mid, gap, mid, p) > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
