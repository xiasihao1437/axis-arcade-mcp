import test from 'node:test';
import assert from 'node:assert/strict';
import { createZip, readZip, crc32 } from '../src/zip.js';
import { imageSize, encodePNG, placeholderArt } from '../src/image.js';

test('zip round trip (deflated, stored, utf-8 names)', () => {
  const big = Buffer.from('hello '.repeat(1000));
  const tiny = Buffer.from([1, 2, 3]);
  const zip = createZip([{ name: 'a/b.txt', data: big }, { name: '中文.bin', data: tiny }, { name: 'empty', data: Buffer.alloc(0) }]);
  const entries = readZip(zip);
  assert.deepEqual(entries.map((e) => e.name), ['a/b.txt', '中文.bin', 'empty']);
  assert.ok(entries[0].read().equals(big));
  assert.ok(entries[1].read().equals(tiny));
  assert.equal(entries[2].read().length, 0);
});

test('crc32 known value', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('readZip rejects garbage', () => {
  assert.throws(() => readZip(Buffer.from('not a zip at all, sorry')), /not a valid zip/);
});

test('imageSize: png, gif, jpeg, webp, svg', () => {
  assert.deepEqual(imageSize(encodePNG(3, 2, new Uint8Array(18))), { type: 'png', width: 3, height: 2 });
  assert.deepEqual(imageSize(placeholderArt(64, 36)), { type: 'png', width: 64, height: 36 });
  const gif = Buffer.from('GIF89a\x0a\x00\x05\x00\x00\x00\x00', 'latin1');
  assert.deepEqual(imageSize(gif), { type: 'gif', width: 10, height: 5 });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03, 0, 0, 0, 0]);
  assert.deepEqual(imageSize(jpg), { type: 'jpeg', width: 1280, height: 720 });
  const webp = Buffer.alloc(30);
  webp.write('RIFF', 0); webp.write('WEBP', 8); webp.write('VP8X', 12);
  webp.writeUIntLE(1279, 24, 3); webp.writeUIntLE(719, 27, 3);
  assert.deepEqual(imageSize(webp), { type: 'webp', width: 1280, height: 720 });
  assert.deepEqual(imageSize(Buffer.from('<svg viewBox="0 0 160 90" xmlns="http://www.w3.org/2000/svg"></svg>')), { type: 'svg', width: 160, height: 90 });
  assert.equal(imageSize(Buffer.from('plain text file')), null);
});
