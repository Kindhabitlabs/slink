import type { GeoFix, TrafficSample } from '@slink/core';
import { PEER_SEND_INTERVAL_S } from '../config';
import type { TrafficSource } from './types';

export interface PeerReport {
  distanceAhead: number;
  speed: number;
  age: number;
}

/** Convert relay reports to samples: the measurement happened `age` seconds ago. */
export function peersToSamples(peers: readonly PeerReport[], now: number): TrafficSample[] {
  return peers
    .filter(
      (p) => Number.isFinite(p.distanceAhead) && Number.isFinite(p.speed) && Number.isFinite(p.age),
    )
    .map((p) => ({ distanceAhead: p.distanceAhead, speed: p.speed, timestamp: now - p.age }));
}

const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');

export class PeersSource implements TrafficSource {
  readonly name = 'Peers';
  /** Random per session; not linked to the person. */
  readonly id = randomId();
  private ws: WebSocket | null = null;
  private running = false;
  private backoffMs = 1000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSend = -Infinity;
  private peers: PeerReport[] = [];
  private peersAt = 0;
  private connected = false;

  constructor(private url: string) {}

  start(): void {
    this.running = true;
    this.connect();
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }

  private connect(): void {
    if (!this.running) return;
    try {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        this.backoffMs = 1000;
      };
      ws.onmessage = (e) => {
        try {
          const m = JSON.parse(String(e.data));
          if (m?.type === 'peers' && Array.isArray(m.peers)) {
            this.peers = m.peers;
            this.peersAt = Date.now() / 1000;
          }
        } catch {
          /* ignore bad messages */
        }
      };
      ws.onclose = () => {
        this.connected = false;
        this.peers = [];
        if (this.running) {
          this.timer = setTimeout(() => this.connect(), this.backoffMs);
          this.backoffMs = Math.min(this.backoffMs * 2, 30000); // backoff cap
        }
      };
      ws.onerror = () => ws.close();
    } catch {
      this.timer = setTimeout(() => this.connect(), this.backoffMs);
      this.backoffMs = Math.min(this.backoffMs * 2, 30000);
    }
  }

  samples(now: number, fix: GeoFix | null): TrafficSample[] {
    if (
      this.connected &&
      fix &&
      fix.speed !== null &&
      fix.heading !== null &&
      now - this.lastSend >= PEER_SEND_INTERVAL_S
    ) {
      this.lastSend = now;
      this.ws?.send(
        JSON.stringify({
          type: 'fix',
          id: this.id,
          lat: fix.lat,
          lon: fix.lon,
          speed: fix.speed,
          heading: fix.heading,
        }),
      );
    }
    // Reports age while waiting for the next reply.
    const extra = Math.max(0, now - this.peersAt);
    return peersToSamples(
      this.peers.map((p) => ({ ...p, age: p.age + extra })),
      now,
    );
  }

  status(): string {
    return this.connected ? `connected, ${this.peers.length} peers ahead` : 'disconnected';
  }
}
