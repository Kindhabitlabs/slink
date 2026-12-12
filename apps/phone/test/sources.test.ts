import { describe, expect, it, vi } from 'vitest';
import { haversineDistance, type GeoFix } from '@slink/core';
import { TomTomSource } from '../src/sources/tomtom';
import { peersToSamples } from '../src/sources/peers';
import { DemoSource } from '../src/sources/demo';
import { parseSettings } from '../src/settings';

const fix: GeoFix = { lat: 40, lon: -100, speed: 20, heading: 90, timestamp: 0, accuracy: 5 };
const ok = (kmh: number) =>
  ({
    ok: true,
    status: 200,
    json: async () => ({
      flowSegmentData: { currentSpeed: kmh, freeFlowSpeed: 100, confidence: 1 },
    }),
  }) as Response;

describe('TomTomSource', () => {
  it('fetches look-ahead points and converts km/h to m/s', async () => {
    const urls: string[] = [];
    const fetchFn = vi.fn(async (u: any) => {
      urls.push(String(u));
      return ok(36);
    });
    const s = new TomTomSource({
      getKey: () => 'KEY',
      lookAheadM: [400, 1000],
      fetchFn: fetchFn as any,
    });
    await s.poll(fix, 100);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain('flowSegmentData/absolute/10/json?point=');
    expect(urls[0]).toContain('unit=KMPH&key=KEY');
    const pt = urls[1]!.match(/point=([\d.-]+),([\d.-]+)/)!;
    expect(haversineDistance(fix, { lat: +pt[1]!, lon: +pt[2]! })).toBeCloseTo(1000, -1);
    const out = s.samples(101, fix);
    expect(out.map((x) => Math.round(x.distanceAhead))).toEqual([400, 1000]);
    expect(out[0]!.speed).toBeCloseTo(10);
    expect(out[0]!.timestamp).toBe(100);
  });
  it('reports errors in status without throwing and keeps old data', async () => {
    let status = 200;
    const fetchFn = async () => (status === 200 ? ok(72) : ({ ok: false, status } as Response));
    const s = new TomTomSource({ getKey: () => 'K', lookAheadM: [400], fetchFn });
    await s.poll(fix, 0);
    status = 403;
    await s.poll(fix, 60);
    expect(s.status()).toContain('403');
    status = 429;
    await s.poll(fix, 120);
    expect(s.status()).toContain('429');
    expect(s.samples(121, fix)).toHaveLength(1);
    const bad = new TomTomSource({
      getKey: () => 'K',
      lookAheadM: [400],
      fetchFn: async () => {
        throw new Error('x');
      },
    });
    await expect(bad.poll(fix, 0)).resolves.toBeUndefined();
    expect(bad.status()).toContain('network');
  });
  it('needs a key and a heading', async () => {
    const fetchFn = vi.fn();
    const s = new TomTomSource({ getKey: () => '', fetchFn: fetchFn as any });
    await s.poll(fix, 0);
    expect(s.status()).toContain('key');
    const s2 = new TomTomSource({ getKey: () => 'K', fetchFn: fetchFn as any });
    await s2.poll({ ...fix, heading: null }, 0);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe('peers / demo / settings', () => {
  it('peersToSamples backdates by age', () => {
    expect(peersToSamples([{ distanceAhead: 300, speed: 12, age: 2 }], 50)).toEqual([
      { distanceAhead: 300, speed: 12, timestamp: 48 },
    ]);
  });
  it('demo produces samples ahead and a moving own speed', () => {
    const d = new DemoSource(400, 30);
    d.start();
    const s = d.samples(1000, null);
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => x.distanceAhead > 0 && x.distanceAhead <= 400)).toBe(true);
    expect(d.ownSpeed()).toBeGreaterThanOrEqual(0);
    d.samples(1001, null);
  });
  it('parseSettings falls back on bad data', () => {
    expect(parseSettings('garbage').maxSpeedMph).toBe(65);
    expect(
      parseSettings(JSON.stringify({ maxSpeedMph: 'x', mode: 'live', voice: false })).mode,
    ).toBe('live');
    expect(parseSettings(JSON.stringify({ maxSpeedMph: 'x' })).maxSpeedMph).toBe(65);
  });
});
