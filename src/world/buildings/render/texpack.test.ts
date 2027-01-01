import { describe, expect, it } from 'vitest';
import { encodeBC5, pack } from './texpack-core';

const image = (w: number, h: number) => Uint8Array.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : ((i >> 2) * (i % 4 + 1)) % 256));

describe('lean textures', () => {
  it('caps the longest side and builds a full mip chain', () => {
    const m = pack(image(64, 32), 64, 32, { kind: 'color', codec: 'bc1', max: 32 });
    expect([m[0].width, m[0].height, m[0].data.length]).toEqual([32, 16, 256]);
    expect(m.length).toBe(6);
    expect(pack(image(64, 32), 64, 32, { kind: 'data', codec: 'raw', max: 16 })).toMatchObject([{ width: 16, height: 8 }]);
  });

  it('keeps array layers apart', () => {
    const px = new Uint8Array(8 * 8 * 4 * 2).fill(255); px.fill(0, 0, 256);
    const m = pack(px, 8, 8, { kind: 'color', codec: 'bc1', max: 8, layers: 2 });
    expect(m[0].data.length).toBe(64);
    expect(m[0].data[0] | m[0].data[1]).toBe(0);
    expect(m[0].data[32]).toBeGreaterThan(0);
  });

  it('stores both normal channels in BC5', () => {
    const px = image(4, 4), o = encodeBC5(px, 4, 4);
    for (let c = 0; c < 2; c++) {
      const hi = o[c * 8], lo = o[c * 8 + 1];
      for (let i = 0; i < 16; i++) {
        const p = c * 8 + 2 + (i >> 3) * 3, k = ((o[p] | (o[p + 1] << 8) | (o[p + 2] << 16)) >> ((i & 7) * 3)) & 7;
        const v = k === 0 ? hi : k === 1 ? lo : hi + ((lo - hi) * (k - 1)) / 7;
        expect(Math.abs(v - px[i * 4 + c])).toBeLessThanOrEqual((hi - lo) / 14 + 0.01);
      }
    }
  });
});
