import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBaked } from './baked';

const file = 'public/__cursor/assets/vehicles/items/pickups.bin';

const medium = ['albedo-m', 'data-m'].map((n) => `public/__cursor/assets/vehicles/items/${n}.jpg`);

/** GPU bytes of an uncompressed RGBA texture with mipmaps, read from the JPEG frame header. */
function gpuBytes(path: string) {
  const b = readFileSync(path);
  for (let o = 2; o < b.length - 9; o += 2 + b.readUInt16BE(o + 2)) {
    if (b[o + 1] >= 0xc0 && b[o + 1] <= 0xc2) return (b.readUInt16BE(o + 5) * b.readUInt16BE(o + 7) * 4 * 4) / 3;
  }
  throw new Error(`no JPEG frame in ${path}`);
}

describe('baked pickups', () => {
  it.skipIf(!medium.every(existsSync))('keeps the medium textures near 8 MB', () => {
    expect(medium.reduce((s, p) => s + gpuBytes(p), 0)).toBeLessThanOrEqual(8 * 1024 * 1024);
  });
  it('rejects foreign data', () => expect(() => parseBaked(new ArrayBuffer(16))).toThrow());
  it.skipIf(!existsSync(file))('keeps sizes and budgets', () => {
    const b = readFileSync(file), set = parseBaked(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    for (const [k, size] of [['guli', 0.6], ['tingkat', 1.2], ['tingkat3', 1.45]] as const) {
      const hi = set.get(`${k}/lod0`)!, lo = set.get(`${k}/lod1`)!;
      expect(Math.max(...hi.size.toArray())).toBeCloseTo(size, 2);
      expect(hi.tris).toBeLessThanOrEqual(3000);
      expect(lo.tris).toBeLessThanOrEqual(800);
      expect(set.get(`${k}/rich`)!.tris).toBeLessThanOrEqual(8000);
      expect(Array.from(hi.solid.attributes.position.array).every(Number.isFinite)).toBe(true);
      expect(!!hi.film).toBe(k === 'guli');
    }
  });
});
