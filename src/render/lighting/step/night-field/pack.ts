import { DataUtils } from 'three';
import type { FieldOverlay } from './api';
import { CH, TEXEL, TILE, TILE_M } from './bake';

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v: number): number {
  f32[0] = v;
  const x = u32[0]!, e = (x >> 23) & 0xff;
  if (e < 113) return e < 100 ? 0 : DataUtils.toHalfFloat(v);
  return ((x >> 16) & 0x8000) | ((x >> 13) & 0x3ff) | (Math.min(e - 112, 30) << 10);
}

/** Half floats for the atlas: the light plane, then the direction plane. */
export function packTile(t: Float32Array): Uint16Array {
  const p = new Uint16Array(TILE * TILE * 8), half2 = TILE * TILE * 4;
  for (let o = 0; o < TILE * TILE; o++) {
    const a = o * CH, b = o * 4;
    p[b] = half(t[a]!); p[b + 1] = half(t[a + 1]!); p[b + 2] = half(t[a + 2]!); p[b + 3] = half(t[a + 3]!);
    p[half2 + b] = half(t[a + 4]!); p[half2 + b + 1] = half(t[a + 5]!); p[half2 + b + 2] = half(t[a + 6]!); p[half2 + b + 3] = half(Math.max(0, t[a + 7]! + 64));
  }
  return p;
}

/** Apply an overlay to a packed tile. */
export function overlayTile(src: Uint16Array, ti: number, tj: number, ov: FieldOverlay): Uint16Array {
  const x0 = ti * TILE_M, z0 = tj * TILE_M, B = ov.bounds;
  if (x0 > B[2] || z0 > B[3] || x0 + TILE_M < B[0] || z0 + TILE_M < B[1]) return src;
  const out = new Float32Array(TILE * TILE * CH), half2 = TILE * TILE * 4, F = DataUtils.fromHalfFloat;
  for (let o = 0; o < TILE * TILE; o++) {
    const p = o * CH;
    for (let c = 0; c < 4; c++) { out[p + c] = F(src[o * 4 + c]!); out[p + 4 + c] = F(src[half2 + o * 4 + c]!); }
    out[p + 7] = out[p + 7]! - 64;
    if (out[p + 3]! > 0) ov.texel(x0 + ((o % TILE) + 0.5) * TEXEL, out[p + 7]!, z0 + (((o / TILE) | 0) + 0.5) * TEXEL, out, p);
  }
  return packTile(out);
}
