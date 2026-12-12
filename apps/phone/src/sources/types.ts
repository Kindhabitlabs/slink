import type { GeoFix, TrafficSample } from '@slink/core';

export interface TrafficSource {
  readonly name: string;
  start(): void;
  stop(): void;
  /** Current reports. `now` in seconds; `fix` is the latest GPS fix, if any. */
  samples(now: number, fix: GeoFix | null): TrafficSample[];
  /** Short text for the status line / settings. */
  status(): string;
}
