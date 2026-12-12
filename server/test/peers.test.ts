import { describe, expect, it } from 'vitest';
import { destinationPoint } from '@slink/core';
import { PeerStore, parseFixMessage, peersAhead, type PeerFix } from '../src/peers';

const base = { lat: 40, lon: -100 };
const mk = (
  id: string,
  p: { lat: number; lon: number },
  heading: number,
  receivedAt = 100,
  speed = 20,
): PeerFix => ({
  id,
  lat: p.lat,
  lon: p.lon,
  speed,
  heading,
  receivedAt,
});

describe('peersAhead', () => {
  const me = mk('me', base, 90);
  it('finds a peer ahead heading the same way', () => {
    const front = mk('f', destinationPoint(base, 90, 500), 90, 99, 15);
    const r = peersAhead(me, [me, front], 100);
    expect(r).toHaveLength(1);
    expect(r[0]!.distanceAhead).toBeCloseTo(500, 0);
    expect(r[0]!.speed).toBe(15);
    expect(r[0]!.age).toBeCloseTo(1);
  });
  it('excludes peers behind, opposite direction, far, off to the side, or stale', () => {
    const behind = mk('b', destinationPoint(base, 270, 500), 90);
    const oncoming = mk('o', destinationPoint(base, 90, 500), 270);
    const far = mk('far', destinationPoint(base, 90, 2500), 90);
    const side = mk('s', destinationPoint(base, 0, 500), 90);
    const stale = mk('st', destinationPoint(base, 90, 500), 90, 60);
    expect(peersAhead(me, [behind, oncoming, far, side, stale], 100)).toEqual([]);
  });
  it('the rear client sees the front, the front does not see the rear', () => {
    const rear = mk('rear', base, 0);
    const front = mk('front', destinationPoint(base, 0, 500), 0);
    expect(peersAhead(rear, [rear, front], 100)).toHaveLength(1);
    expect(peersAhead(front, [rear, front], 100)).toHaveLength(0);
  });
});

describe('PeerStore', () => {
  it('keeps the latest per id, prunes after 30 s, removes on request', () => {
    const s = new PeerStore();
    s.set(mk('a', base, 0, 100));
    s.set(mk('a', base, 0, 110));
    s.set(mk('b', base, 0, 100));
    expect(s.size()).toBe(2);
    expect(s.all(135).map((f) => f.id)).toEqual(['a']);
    s.remove('a');
    expect(s.size()).toBe(0);
  });
});

describe('parseFixMessage', () => {
  const ok = { type: 'fix', id: 'x', lat: 1, lon: 2, speed: 3, heading: 4 };
  it('accepts valid', () => expect(parseFixMessage(JSON.stringify(ok))?.id).toBe('x'));
  it('rejects bad input', () => {
    expect(parseFixMessage('nope')).toBeNull();
    expect(parseFixMessage(JSON.stringify({ ...ok, lat: 91 }))).toBeNull();
    expect(parseFixMessage(JSON.stringify({ ...ok, speed: null }))).toBeNull();
    expect(parseFixMessage(JSON.stringify({ ...ok, type: 'x' }))).toBeNull();
    expect(parseFixMessage(JSON.stringify({ ...ok, id: 'x'.repeat(2000) }))).toBeNull();
  });
});
