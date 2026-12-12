import { haversineDistance, initialBearing, type GeoFix } from '@slink/core';

/** Moving less than this (metres) between fixes is treated as GPS jitter: no heading is derived. */
export const MIN_HEADING_MOVE_M = 5;

// Prototype quality limits for live display. A real zero speed is valid.
const MAX_AGE_S = 5;
const MAX_ACCURACY_M = 50;
function usablePosition(fix: RawPosition) {
  return (
    Number.isFinite(fix.lat) &&
    Math.abs(fix.lat) <= 90 &&
    Number.isFinite(fix.lon) &&
    Math.abs(fix.lon) <= 180 &&
    Number.isFinite(fix.timestamp) &&
    fix.accuracy !== null &&
    fix.accuracy >= 0 &&
    fix.accuracy <= MAX_ACCURACY_M
  );
}

export function usableSpeedFix(fix: GeoFix | null, now: number): fix is GeoFix & { speed: number } {
  return (
    fix !== null &&
    usablePosition(fix) &&
    now >= fix.timestamp &&
    now - fix.timestamp < MAX_AGE_S &&
    fix.speed !== null &&
    Number.isFinite(fix.speed) &&
    fix.speed >= 0
  );
}

export interface RawPosition {
  lat: number;
  lon: number;
  /** m/s or null */
  speed: number | null;
  /** degrees or null */
  heading: number | null;
  accuracy: number | null;
  /** seconds */
  timestamp: number;
}

/**
 * Turns raw browser positions into GeoFix, filling in speed (from distance / time)
 * and heading (from movement) when the device does not supply them.
 */
export class FixBuilder {
  private prev: GeoFix | null = null;
  private lastHeading: number | null = null;

  build(raw: RawPosition): GeoFix {
    // Do not estimate speed across stale or low-quality positions.
    const valid = usablePosition(raw);
    if (
      !valid ||
      (this.prev &&
        (raw.timestamp < this.prev.timestamp || raw.timestamp - this.prev.timestamp >= MAX_AGE_S))
    ) {
      this.prev = null;
      this.lastHeading = null;
    }
    const p = this.prev;
    let speed = raw.speed !== null && Number.isFinite(raw.speed) ? raw.speed : null;
    let heading = raw.heading !== null && Number.isFinite(raw.heading) ? raw.heading : null;
    if (p) {
      const dt = raw.timestamp - p.timestamp;
      const moved = haversineDistance(p, raw);
      if (speed === null && dt > 0) speed = moved / dt;
      if (heading === null && moved > MIN_HEADING_MOVE_M) heading = initialBearing(p, raw);
    }
    if (heading === null)
      heading = this.lastHeading; // keep last known while stopped
    else if (valid) this.lastHeading = heading;
    const fix: GeoFix = {
      lat: raw.lat,
      lon: raw.lon,
      speed,
      heading,
      timestamp: raw.timestamp,
      accuracy: raw.accuracy,
    };
    // Only advance the reference point once we have moved enough, so slow driving still yields a heading.
    if (valid && (!p || haversineDistance(p, raw) > MIN_HEADING_MOVE_M)) this.prev = fix;
    return fix;
  }
}

/** Wraps navigator.geolocation.watchPosition. */
export class GpsWatcher {
  fix: GeoFix | null = null;
  error: string | null = null;
  private id: number | null = null;
  private builder = new FixBuilder();

  start(): void {
    if (this.id !== null) return;
    if (!('geolocation' in navigator)) {
      this.error = 'No GPS in this browser';
      return;
    }
    this.id = navigator.geolocation.watchPosition(
      (pos) => {
        this.error = null;
        const c = pos.coords;
        this.fix = this.builder.build({
          lat: c.latitude,
          lon: c.longitude,
          speed: c.speed,
          heading: c.heading,
          accuracy: c.accuracy,
          timestamp: pos.timestamp / 1000,
        });
      },
      (err) => {
        this.fix = null;
        this.builder = new FixBuilder();
        this.error = err.code === 1 ? 'GPS permission denied (needs HTTPS)' : 'GPS unavailable';
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  stop(): void {
    if (this.id !== null) navigator.geolocation.clearWatch(this.id);
    this.id = null;
    this.fix = null;
    this.error = null;
    this.builder = new FixBuilder();
  }
}
