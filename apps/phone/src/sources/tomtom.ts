import {
  destinationPoint,
  haversineDistance,
  kmhToMps,
  type GeoFix,
  type TrafficSample,
} from '@slink/core';
import { PHONE_DEFAULTS } from '../config';
import type { TrafficSource } from './types';

export interface TomTomOptions {
  getKey: () => string;
  intervalS?: number;
  lookAheadM?: number[];
  /** Injectable for tests. */
  fetchFn?: typeof fetch;
}

const URL_BASE = 'https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json';

export class TomTomSource implements TrafficSource {
  readonly name = 'TomTom';
  private results: { distance: number; speed: number; timestamp: number }[] = [];
  private pollFix: GeoFix | null = null;
  private lastPollAt = -Infinity;
  private busy = false;
  private running = false;
  private msg = 'waiting for GPS heading';
  private readonly intervalS: number;
  private readonly lookAheadM: number[];
  private readonly fetchFn: typeof fetch;

  constructor(private opts: TomTomOptions) {
    this.intervalS = opts.intervalS ?? PHONE_DEFAULTS.tomtomIntervalS;
    this.lookAheadM = opts.lookAheadM ?? PHONE_DEFAULTS.lookAheadM;
    this.fetchFn = opts.fetchFn ?? ((...a) => fetch(...a));
  }

  start(): void {
    this.running = true;
  }
  stop(): void {
    this.running = false;
  }

  /** Fetch every look-ahead point now. Never throws. */
  async poll(fix: GeoFix, now: number): Promise<void> {
    const key = this.opts.getKey().trim();
    if (!key) {
      this.msg = 'no API key';
      return;
    }
    if (fix.heading === null) {
      this.msg = 'waiting for GPS heading';
      return;
    }
    this.busy = true;
    this.lastPollAt = now;
    try {
      const fresh: typeof this.results = [];
      let error: string | null = null;
      for (const d of this.lookAheadM) {
        const pt = destinationPoint(fix, fix.heading, d);
        const url = `${URL_BASE}?point=${pt.lat.toFixed(6)},${pt.lon.toFixed(6)}&unit=KMPH&key=${encodeURIComponent(key)}`;
        try {
          const res = await this.fetchFn(url);
          if (!res.ok) {
            error =
              res.status === 403
                ? 'bad API key (403)'
                : res.status === 429
                  ? 'quota exceeded (429)'
                  : `HTTP ${res.status}`;
            continue;
          }
          const data: any = await res.json();
          const kmh = data?.flowSegmentData?.currentSpeed;
          if (typeof kmh !== 'number' || !Number.isFinite(kmh)) {
            error = 'unexpected response';
            continue;
          }
          fresh.push({ distance: d, speed: kmhToMps(kmh), timestamp: now });
        } catch {
          error = 'network error';
        }
      }
      if (fresh.length > 0) {
        this.results = fresh;
        this.pollFix = fix;
        this.msg = error
          ? `ok (${fresh.length}/${this.lookAheadM.length}; ${error})`
          : `ok (${fresh.length} points)`;
      } else {
        this.msg = error ?? 'no result'; // keep older results; the controller drops them when stale
      }
    } finally {
      this.busy = false;
    }
  }

  samples(now: number, fix: GeoFix | null): TrafficSample[] {
    if (this.running && fix && !this.busy && now - this.lastPollAt >= this.intervalS)
      void this.poll(fix, now);
    // Points get closer as you drive toward them.
    const travelled = fix && this.pollFix ? haversineDistance(this.pollFix, fix) : 0;
    return this.results.map((r) => ({
      distanceAhead: Math.max(0, r.distance - travelled),
      speed: r.speed,
      timestamp: r.timestamp,
    }));
  }

  status(): string {
    return this.msg;
  }
}
