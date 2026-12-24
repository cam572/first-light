// Draws the home-screen icons without any image library. Run: node tools/make-icons.mjs
import zlib from 'node:zlib'; import fs from 'node:fs';
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(n) {
  const raw = Buffer.alloc(n * (n * 3 + 1)), ell = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i / n, y = j / n, t = Math.min(1, y / 0.62);
    let c = y < 0.62 ? [18 + 215 * t ** 2, 24 + 110 * t ** 2, 60 + 20 * t] : [30, 50, 66];
    if (y < 0.62 && ell(x, y, 0.7, 0.6, 0.13, 0.13)) c = [255, 226, 150];
    const wingTop = y > 0.2 && y < 0.47 && x > 0.3 + (0.47 - y) * 0.35 && x < 0.56 - (0.47 - y) * 0.25;
    if (ell(x, y, 0.45, 0.47, 0.25, 0.085) || ell(x, y, 0.76, 0.41, 0.065, 0.065) || (x > 0.62 && x < 0.76 && Math.abs(y - (0.47 - (x - 0.62) * 0.4)) < 0.035) || (x > 0.8 && x < 0.93 && Math.abs(y - 0.42) < (0.93 - x) * 0.22) || wingTop) c = [12, 14, 20];
    const o = j * (n * 3 + 1) + 1 + i * 3; raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
for (const n of [180, 192, 512]) fs.writeFileSync(new URL(`../icons/icon-${n}.png`, import.meta.url), png(n));
