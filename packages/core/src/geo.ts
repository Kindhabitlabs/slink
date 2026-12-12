/** Geography helpers. Metres, seconds, m/s; angles in degrees. */

export interface GeoFix {
  lat: number;
  lon: number;
  /** m/s, or null if unknown. */
  speed: number | null;
  /** Degrees clockwise from north, or null if unknown. */
  heading: number | null;
  /** Seconds (same clock as TrafficSample timestamps). */
  timestamp: number;
  /** Horizontal accuracy, metres, or null. */
  accuracy: number | null;
}

type LatLon = { lat: number; lon: number };

const EARTH_RADIUS = 6371008.8; // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in metres. */
export function haversineDistance(a: LatLon, b: LatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing from a to b, 0–360 (0 = north, 90 = east). */
export function initialBearing(a: LatLon, b: LatLon): number {
  const p1 = rad(a.lat);
  const p2 = rad(b.lat);
  const dLon = rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** The point reached by travelling distanceM from `from` on a constant initial bearing. */
export function destinationPoint(from: LatLon, bearingDeg: number, distanceM: number): LatLon {
  const d = distanceM / EARTH_RADIUS;
  const br = rad(bearingDeg);
  const p1 = rad(from.lat);
  const l1 = rad(from.lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(br));
  const l2 =
    l1 +
    Math.atan2(
      Math.sin(br) * Math.sin(d) * Math.cos(p1),
      Math.cos(d) - Math.sin(p1) * Math.sin(p2),
    );
  return { lat: deg(p2), lon: ((deg(l2) + 540) % 360) - 180 };
}

/** Signed difference a − b wrapped to −180..180. */
export function angleDiff(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

/**
 * How far ahead `to` is along `headingDeg` (distance × cos(angle)), or null if
 * it is not within ±maxAngle of the heading (including behind).
 */
export function distanceAheadAlongHeading(
  from: LatLon,
  headingDeg: number,
  to: LatLon,
  opts: { maxAngle?: number } = {},
): number | null {
  const maxAngle = opts.maxAngle ?? 30;
  const dist = haversineDistance(from, to);
  if (dist === 0) return 0;
  const angle = Math.abs(angleDiff(initialBearing(from, to), headingDeg));
  if (angle > maxAngle) return null;
  return dist * Math.cos(rad(angle));
}
