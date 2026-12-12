// Generates the PNG icons (no dependencies, built-in zlib only).
// Run: npm run icons -w @slink/phone
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

/** A wavy line that settles into a straight one, on a dark rounded square. */
function render(size, rounded) {
  const S = 3; // supersampling per axis
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const bg = [11, 18, 32];
  const fg = [29, 185, 84];
  const radius = rounded ? size * 0.19 : 0;
  const curveY = (x) => {
    const u = x / size; // 0..1
    const x0 = 0.12;
    const x1 = 0.88;
    if (u < x0 || u > x1) return 0.5;
    const t = (u - x0) / (x1 - x0);
    const amp = 0.22 * Math.pow(1 - t, 1.5);
    return 0.5 - amp * Math.sin(t * Math.PI * 4);
  };
  const half = size * 0.035;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const px = x + (sx + 0.5) / S,
            py = y + (sy + 0.5) / S;
          // inside rounded square?
          const cx = Math.min(Math.max(px, radius), size - radius),
            cy = Math.min(Math.max(py, radius), size - radius);
          if ((px - cx) ** 2 + (py - cy) ** 2 > radius * radius) continue;
          // near the curve (vertical distance approximation, good enough for a thick line)
          const cyv = curveY(px) * size;
          const slope = ((curveY(px + 1) - curveY(px - 1)) * size) / 2;
          const dist = Math.abs(py - cyv) / Math.sqrt(1 + slope * slope);
          const c = dist < half && px > size * 0.1 && px < size * 0.9 ? fg : bg;
          r += c[0];
          g += c[1];
          b += c[2];
          a++;
        }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const n = S * S;
      raw[o] = a ? r / a : 0;
      raw[o + 1] = a ? g / a : 0;
      raw[o + 2] = a ? b / a : 0;
      raw[o + 3] = Math.round((255 * a) / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

writeFileSync(join(out, 'icon-192.png'), render(192, true));
writeFileSync(join(out, 'icon-512.png'), render(512, true));
// iOS applies its own rounding, so give it a full-bleed square.
writeFileSync(join(out, 'apple-touch-icon.png'), render(180, false));
console.log('icons written to', out);
