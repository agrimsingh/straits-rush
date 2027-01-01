import { expect, it } from 'vitest';
import { decodeBC } from '../../../world/engine/assets/textures';
import { buildTiles, layoutTiles, TILE_LEVELS } from './bodytiles';

it('moves each chart into its person\'s tile', () => {
  // Two people, two bodies each, two quads per body scattered over a 256 x 128 atlas.
  const W = 256, H = 128, color = new Uint8Array(W * H * 4), detail = new Uint8Array((W / 2) * (H / 2) * 4);
  const uv: number[] = [], idx: number[] = [], meshes = [], tint: number[] = [];
  for (let m = 0; m < 4; m++) {
    meshes.push({ v: [m * 8, 8] as [number, number], i: [m * 12, 12] as [number, number] });
    for (let q = 0; q < 2; q++) {
      const k = q * 4 + m, x0 = (k % 4) * 64 + 8, y0 = (k >> 2) * 64 + 8, c = 30 + k * 25;
      tint.push(c);
      for (let y = y0 - 4; y < y0 + 44; y++) for (let x = x0 - 4; x < x0 + 44; x++) {
        color.set([c, 255 - c, 90, 255], (y * W + x) * 4);
        detail.set([128, 128, 128, c], ((y >> 1) * (W / 2) + (x >> 1)) * 4);
      }
      uv.push(x0, y0, x0 + 40, y0, x0 + 40, y0 + 40, x0, y0 + 40);
      idx.push(...[0, 1, 2, 0, 2, 3].map((i) => i + q * 4));
    }
  }
  const U = Float32Array.from(uv), I = Uint16Array.from(idx);
  const L = layoutTiles(U, I, meshes, W, H, 128);
  expect(L.layouts.map((l) => l.charts.length)).toEqual([4, 4]);
  const T = buildTiles({ w: W, h: H, data: color }, { w: W / 2, h: H / 2, data: detail }, U, I, meshes, 128);
  expect(T.tiles).toHaveLength(2);
  T.tiles.forEach((t, p) => {
    expect(t.color).toHaveLength(TILE_LEVELS);
    const C = decodeBC(t.color[0]!, T.w, t.rows, false), D = decodeBC(t.detail[0]!, T.w / 2, t.rows / 2, true);
    for (let v = p * 16; v < p * 16 + 16; v += 4) {
      const x = (T.uv[v * 2]! + T.uv[v * 2 + 4]!) / 8, y = (T.uv[v * 2 + 1]! + T.uv[v * 2 + 5]!) / 8, c = tint[v / 4]!;
      expect(Math.abs(C[(y * T.w + x) * 4]! - c)).toBeLessThan(6);
      expect(Math.abs(D[((y / 2) * (T.w / 2) + x / 2) * 4 + 3]! - c)).toBeLessThan(3);
    }
  });
});
