// Image helpers without dependencies: read the size of PNG / JPEG / GIF /
// WebP / SVG files, and draw simple PNG covers for the game template.
import zlib from 'node:zlib';
import { crc32 } from './zip.js';

/** {type, width, height} or null when the bytes aren't a known image. */
export function imageSize(buf) {
  if (!buf || buf.length < 10) return null;
  // PNG
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString('ascii', 12, 16) === 'IHDR') {
    return { type: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF
  if (buf.toString('ascii', 0, 3) === 'GIF') {
    return { type: 'gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WebP
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { type: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { type: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { type: 'webp', width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) };
    }
    return null;
  }
  // JPEG: walk the segments to a start-of-frame marker
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { type: 'jpeg', width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
    return null;
  }
  // SVG (size from width/height or viewBox)
  const head = buf.subarray(0, 4096).toString('utf8');
  if (/<svg[\s>]/i.test(head)) {
    const tag = head.match(/<svg[^>]*>/i)?.[0] || '';
    const w = tag.match(/\swidth\s*=\s*["']?([\d.]+)/i);
    const h = tag.match(/\sheight\s*=\s*["']?([\d.]+)/i);
    const vb = tag.match(/viewBox\s*=\s*["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    return { type: 'svg', width: Math.round(Number(w?.[1] || vb?.[1] || 0)), height: Math.round(Number(h?.[1] || vb?.[2] || 0)) };
  }
  return null;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Encode an RGB image (Uint8Array w*h*3) as PNG. */
export function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }

/**
 * A placeholder cover / icon for the template: a vertical gradient, a few
 * "stars", a ship-like triangle and some rocks. Replace it with a real
 * screenshot of the game before submitting for a better listing.
 */
export function placeholderArt(w, h, { top = '#0b1030', bottom = '#2a1660', accent = '#4fc3f7', seed = 7 } = {}) {
  const rgb = new Uint8Array(w * h * 3);
  const a = hex(top), b = hex(bottom), c = hex(accent);
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1);
    const r = a[0] + (b[0] - a[0]) * t, g = a[1] + (b[1] - a[1]) * t, bl = a[2] + (b[2] - a[2]) * t;
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 3; rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = bl; }
  }
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const disc = (cx, cy, rad, col) => {
    for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(h, cy + rad); y++) {
      for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(w, cx + rad); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= rad * rad) { const i = (y * w + x) * 3; rgb[i] = col[0]; rgb[i + 1] = col[1]; rgb[i + 2] = col[2]; }
      }
    }
  };
  const u = Math.min(w, h);
  for (let k = 0; k < 120; k++) disc(rnd() * w, rnd() * h, 1 + rnd() * u / 400, [230, 236, 255]);
  for (let k = 0; k < 6; k++) disc(rnd() * w, rnd() * h * 0.7, u * (0.04 + rnd() * 0.05), [140, 120, 160]);
  // the ship: a triangle near the bottom centre
  const sx = w / 2, sy = h * 0.78, sz = u * 0.12;
  for (let y = Math.floor(sy - sz); y < sy + sz * 0.6 && y < h; y++) {
    const half = ((y - (sy - sz)) / (sz * 1.6)) * sz * 0.8;
    for (let x = Math.floor(sx - half); x <= sx + half; x++) {
      if (x >= 0 && x < w && y >= 0) { const i = (y * w + x) * 3; rgb[i] = c[0]; rgb[i + 1] = c[1]; rgb[i + 2] = c[2]; }
    }
  }
  disc(sx, sy + sz * 0.7, sz * 0.18, [255, 180, 60]);
  return encodePNG(w, h, rgb);
}
