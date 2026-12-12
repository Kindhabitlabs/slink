import { angleDiff, distanceAheadAlongHeading } from '@slink/core';

export interface PeerFix {
  id: string;
  lat: number;
  lon: number;
  /** m/s */
  speed: number;
  /** degrees, 0 = north */
  heading: number;
  /** Server receive time, seconds. */
  receivedAt: number;
}

export interface PeerReport {
  distanceAhead: number;
  speed: number;
  /** Seconds since the peer's fix was received. */
  age: number;
}

/** Drop fixes older than this, seconds. */
export const MAX_FIX_AGE = 30;

export interface PeerOptions {
  /** Only peers this far ahead, metres. */
  maxDistance: number;
  /** Peer must be within this angle of my heading, degrees. */
  maxBearingAngle: number;
  /** Peer must be travelling within this angle of my heading, degrees. */
  maxHeadingDiff: number;
}

export const DEFAULT_PEER_OPTIONS: PeerOptions = {
  maxDistance: 2000,
  maxBearingAngle: 30,
  maxHeadingDiff: 45,
};

/** Latest fix per client id, in memory only. */
export class PeerStore {
  private fixes = new Map<string, PeerFix>();

  set(fix: PeerFix): void {
    this.fixes.set(fix.id, fix);
  }

  remove(id: string): void {
    this.fixes.delete(id);
  }

  size(): number {
    return this.fixes.size;
  }

  prune(now: number): void {
    for (const [id, f] of this.fixes) if (now - f.receivedAt > MAX_FIX_AGE) this.fixes.delete(id);
  }

  /** All current fixes (after pruning). */
  all(now: number): PeerFix[] {
    this.prune(now);
    return [...this.fixes.values()];
  }

  peersFor(
    me: Pick<PeerFix, 'id' | 'lat' | 'lon' | 'heading'>,
    now: number,
    opts?: Partial<PeerOptions>,
  ): PeerReport[] {
    return peersAhead(me, this.all(now), now, opts);
  }
}

/** Peers ahead of `me` in my direction of travel and heading the same way, nearest first. */
export function peersAhead(
  me: Pick<PeerFix, 'id' | 'lat' | 'lon' | 'heading'>,
  all: readonly PeerFix[],
  now: number,
  options: Partial<PeerOptions> = {},
): PeerReport[] {
  const o = { ...DEFAULT_PEER_OPTIONS, ...options };
  const out: PeerReport[] = [];
  for (const p of all) {
    if (p.id === me.id) continue;
    const age = now - p.receivedAt;
    if (age > MAX_FIX_AGE) continue;
    if (Math.abs(angleDiff(p.heading, me.heading)) > o.maxHeadingDiff) continue;
    const d = distanceAheadAlongHeading(me, me.heading, p, { maxAngle: o.maxBearingAngle });
    if (d === null || d <= 0 || d > o.maxDistance) continue;
    out.push({ distanceAhead: d, speed: p.speed, age: Math.max(0, age) });
  }
  return out.sort((a, b) => a.distanceAhead - b.distanceAhead);
}

/** Validate a raw client message. Returns a fix (without receive time) or null. */
export function parseFixMessage(raw: string): Omit<PeerFix, 'receivedAt'> | null {
  if (raw.length > 1024) return null;
  let m: any;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || m.type !== 'fix') return null;
  if (typeof m.id !== 'string' || m.id.length === 0 || m.id.length > 64) return null;
  const { lat, lon, speed, heading } = m;
  for (const v of [lat, lon, speed, heading])
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  if (speed < 0 || speed > 100) return null;
  if (heading < 0 || heading > 360) return null;
  return { id: m.id, lat, lon, speed, heading };
}
