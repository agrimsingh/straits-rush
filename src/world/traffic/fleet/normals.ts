/**
 * Body normals baked into a small map per model. Each texel holds the normal where a ray from a
 * core inside the tub or the cabin leaves the surface, so one filtered lookup replaces evaluating
 * the hull field per pixel.
 */
import type { Hull } from './hull';
import { clamp, mix, type V3 } from './kit';

export const NM_W = 128;
/** Share of the map width given to each end. */
export const NM_END = 0.25;

/**
 * Rays leave a vertical strip between z0 and z1. Below y1 they run level from y0 up; above it
 * they fan up to vertical. `lo` is the lowest elevation; with y0 == y1 the whole map is a fan.
 */
export interface NormalMap { z0: number; z1: number; y0: number; y1: number; lo: number; rows: number; row: number; cab: boolean }

/** Height in metres that the fanned part is worth beside the level part. */
export const NM_FAN = 1.2;

export function normalMaps(h: Hull): NormalMap[] {
  const o = h.o, out: NormalMap[] = [];
  if (h.hasCab) {
    out.push({ z0: h.zf + 0.9, z1: h.zr - 0.9, y0: 0.5, y1: 0.5, lo: -1.2, rows: 44, row: 0, cab: false });
    const [a, b] = o.core ?? [mix(h.c0, h.c1, 0.4), mix(h.c0, h.c1, 0.65)];
    out.push({ z0: h.z(a), z1: h.z(b), y0: h.cabY, y1: h.cabY, lo: -0.25, rows: 28, row: 0, cab: true });
  } else {
    const [a, b] = o.ends ?? [0.9, o.L - 0.9], mid = (a + b) / 2;
    const top = h.deck(mid), y0 = h.floor(mid) + 0.1, y1 = Math.max(y0 + 0.1, Math.min(top, h.deck(a), h.deck(b)) - 0.45);
    out.push({ z0: h.z(a), z1: h.z(b), y0, y1, lo: 0, rows: o.L > 8 ? 72 : 56, row: 0, cab: false });
  }
  return out;
}

/** Octahedral encoding about +x, the outward axis of the baked half. */
export function encodeNormal(n: ArrayLike<number>, out: Float32Array, o: number) {
  const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) || 1;
  let u = n[1] / l, v = n[2] / l;
  if (n[0] < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; v = b; }
  out[o] = u; out[o + 1] = v;
}

/** Bakes the right half of one shell into two floats per texel. */
export function bakeNormals(h: Hull, m: NormalMap, out: Float32Array) {
  const f = m.cab ? h.cab : h.tub, rows = m.rows, level = m.y1 - m.y0;
  const g = new Float32Array(NM_W * rows * 3);
  for (let i = 0; i < NM_W; i++) {
    const u = i / (NM_W - 1);
    let z = m.z0, az = 0;
    if (u < NM_END) az = -((1 - u / NM_END) * Math.PI) / 2;
    else if (u > 1 - NM_END) { z = m.z1; az = (((u - 1 + NM_END) / NM_END) * Math.PI) / 2; }
    else z = mix(m.z0, m.z1, (u - NM_END) / (1 - 2 * NM_END));
    for (let j = 0; j < rows; j++) {
      const v = j / (rows - 1);
      let el: number, y = m.y0;
      if (level > 0) {
        const k = v * (level + NM_FAN);
        y = m.y0 + Math.min(k, level); el = (Math.max(0, k - level) / NM_FAN) * (Math.PI / 2);
      } else el = mix(m.lo, Math.PI / 2, v);
      const ce = Math.cos(el), dx = Math.cos(az) * ce, dy = Math.sin(el), dz = Math.sin(az) * ce;
      let t = m.cab || level > 0 ? 0.02 : 0.3;
      for (let k = 0; k < 100; k++) { const d = f(dx * t, y + dy * t, z + dz * t); if (d > -0.0005) break; t += clamp(-d, 0.004, 0.3); }
      const n: V3 = h.grad(dx * t, y + dy * t, z + dz * t, f, level > 0 ? 0.04 : 0.025);
      const o = (j * NM_W + i) * 3;
      g[o] = i === 0 || i === NM_W - 1 || j === rows - 1 ? 0 : n[0]; g[o + 1] = n[1]; g[o + 2] = n[2];
    }
  }
  // one light smoothing pass takes the kinks out of reflections
  const n = [0, 0, 0];
  for (let j = 0; j < rows; j++) for (let i = 0; i < NM_W; i++) {
    const c = (j * NM_W + i) * 3;
    const l = (j * NM_W + Math.max(0, i - 1)) * 3, r = (j * NM_W + Math.min(NM_W - 1, i + 1)) * 3;
    const d = (Math.max(0, j - 1) * NM_W + i) * 3, u = (Math.min(rows - 1, j + 1) * NM_W + i) * 3;
    for (let k = 0; k < 3; k++) n[k] = g[c + k] * 4 + g[l + k] + g[r + k] + g[d + k] + g[u + k];
    if (i === 0 || i === NM_W - 1 || j === rows - 1) n[0] = 0;
    encodeNormal(n, out, ((m.row + j) * NM_W + i) * 2);
  }
}
