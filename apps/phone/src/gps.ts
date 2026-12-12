import { haversineDistance, initialBearing, type GeoFix } from '@slink/core';

/** Moving less than this (metres) between fixes is treated as GPS jitter: no heading is derived. */
export const MIN_HEADING_MOVE_M = 5;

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
    else this.lastHeading = heading;
    const fix: GeoFix = {
      lat: raw.lat,
      lon: raw.lon,
      speed,
      heading,
      timestamp: raw.timestamp,
      accuracy: raw.accuracy,
    };
    // Only advance the reference point once we have moved enough, so slow driving still yields a heading.
    if (!p || haversineDistance(p, raw) > MIN_HEADING_MOVE_M || raw.timestamp - p.timestamp > 5)
      this.prev = fix;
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
        this.error = err.code === 1 ? 'GPS permission denied (needs HTTPS)' : 'GPS unavailable';
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  stop(): void {
    if (this.id !== null) navigator.geolocation.clearWatch(this.id);
    this.id = null;
  }
}
