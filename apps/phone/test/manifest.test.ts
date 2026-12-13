import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pub = (name: string) => new URL(`../public/${name}`, import.meta.url);
const manifest = JSON.parse(readFileSync(pub('manifest.webmanifest'), 'utf8'));
const sw = readFileSync(pub('sw.js'), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function pngSize(name: string): [number, number] {
  const b = readFileSync(pub(name));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe('install metadata', () => {
  it('uses the midnight indigo brand colour everywhere', () => {
    expect(manifest.theme_color).toBe('#120B2E');
    expect(manifest.background_color).toBe('#120B2E');
    expect(html).toContain('<meta name="theme-color" content="#120B2E" />');
  });

  it('declares every icon file, and each exists', () => {
    for (const icon of manifest.icons) expect(existsSync(pub(icon.src)), icon.src).toBe(true);
  });

  it('keeps "any" and "maskable" icons separate', () => {
    const purposes = manifest.icons.map((i: { purpose?: string }) => i.purpose ?? 'any');
    expect(purposes).toContain('any');
    expect(purposes).toContain('maskable');
    expect(purposes.filter((p: string) => p.includes('any') && p.includes('maskable'))).toEqual([]);
  });

  it('has icon files of the sizes they claim', () => {
    for (const icon of manifest.icons.filter((i: { type: string }) => i.type === 'image/png')) {
      const [w, h] = icon.sizes.split('x').map(Number);
      expect(pngSize(icon.src), icon.src).toEqual([w, h]);
    }
    expect(pngSize('apple-touch-icon.png')).toEqual([180, 180]);
  });

  it('caches every icon in the offline shell', () => {
    for (const name of [
      ...manifest.icons.map((i: { src: string }) => i.src),
      'apple-touch-icon.png',
      'manifest.webmanifest',
    ])
      expect(sw, name).toContain(`'${name}'`);
  });
});
