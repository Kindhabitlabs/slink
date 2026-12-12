/**
 * Shared types. All internal units are SI: metres, seconds, metres per second.
 * Convert to mph only at the screen (see units.ts).
 */

/** One speed report from the road ahead (a probe car, a phone, or a traffic feed). */
export interface TrafficSample {
  /** Metres ahead of the driver along the road (0 = right here). */
  distanceAhead: number;
  /** Measured speed, m/s. */
  speed: number;
  /** When it was measured, in seconds, on the same clock as `now`. */
  timestamp: number;
}

/**
 * What the driver should do.
 * speedUp = green, easeOff = yellow, hold = blue, none = no trustworthy data.
 */
export type Cue = 'speedUp' | 'easeOff' | 'hold' | 'none';

/** The advice Slink gives at one moment. */
export interface Advisory {
  /** Recommended speed in m/s, or null when there is no trustworthy data. */
  targetSpeed: number | null;
  cue: Cue;
  /** Short human-readable explanation, for logs and debugging. */
  reason: string;
  /** Age in seconds of the newest sample used, or null if none. */
  dataAge: number | null;
  /** How many samples went into this advice. */
  sampleCount: number;
}
