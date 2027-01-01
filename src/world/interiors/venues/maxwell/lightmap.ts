import * as THREE from 'three';
import { yieldFrame } from '../../kit/atlas';
import { GAP0, GAP1, hash, stalls, tables, TOILET, Z0, Z1 } from './layout';
import { lamps, RACKS, RUNS } from './plan';

/** Extent of the top-down light map in local metres. */
export const LM = { x0: -22, z0: -36, w: 44, h: 80 };
/** A footprint that shades the floor: centre, half extents, reach and strength. */
export interface Foot { x: number; z: number; hx: number; hz: number; reach: number; k: number }

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * Top-down bake of the hall. R floor visibility, G downlight pools, B spill from open stalls, A daylight.
 */
export async function bakeLight(feet: Foot[], res: number, signal?: AbortSignal) {
  const W = Math.round(LM.w * res), H = Math.round(LM.h * res), N = W * H;
  const ao = new Float32Array(N).fill(1), pool = new Float32Array(N), spill = new Float32Array(N);
  let t0 = performance.now();
  const tick = async () => { if (performance.now() - t0 > 4) { await yieldFrame(); signal?.throwIfAborted(); t0 = performance.now(); } };
  const each = (x0: number, z0: number, x1: number, z1: number, f: (i: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor((x0 - LM.x0) * res)), i1 = Math.min(W - 1, Math.ceil((x1 - LM.x0) * res));
    const j0 = Math.max(0, Math.floor((z0 - LM.z0) * res)), j1 = Math.min(H - 1, Math.ceil((z1 - LM.z0) * res));
    for (let j = j0; j <= j1; j++) { const z = LM.z0 + (j + 0.5) / res; for (let i = i0; i <= i1; i++) f(j * W + i, LM.x0 + (i + 0.5) / res, z); }
  };
  const shade = ({ x, z, hx, hz, reach, k }: Foot) => each(x - hx - reach, z - hz - reach, x + hx + reach, z + hz + reach, (i, px, pz) => {
    const d = Math.hypot(Math.max(0, Math.abs(px - x) - hx), Math.max(0, Math.abs(pz - z) - hz));
    if (d < reach) { const t = 1 - d / reach; ao[i] *= 1 - k * t * t; }
  });
  const disc = (x: number, z: number, r0: number, r1: number, k: number) => each(x - r1, z - r1, x + r1, z + r1, (i, px, pz) => {
    ao[i] *= 1 - k * (1 - smooth(r0, r1, Math.hypot(px - x, pz - z)));
  });

  for (const t of tables) {
    disc(t.x, t.z, t.r * 0.5, t.r + 0.8, 0.6);
    disc(t.x, t.z, 0.1, 0.4, 0.55);
    for (const [x, z] of t.seats) disc(x, z, 0.12, 0.42, 0.6);
    await tick();
  }
  for (const f of feet) { shade(f); await tick(); }
  shade({ x: (TOILET.x0 + TOILET.x1) / 2, z: (TOILET.z0 + TOILET.z1) / 2, hx: 3, hz: (TOILET.z1 - TOILET.z0) / 2, reach: 1.6, k: 0.55 });
  for (const [x, z] of RACKS) shade({ x, z, hx: 0.5, hz: 0.25, reach: 0.7, k: 0.6 });

  for (const [x, face, z0, z1] of RUNS) { shade({ x: x - face * 1.5, z: (z0 + z1) / 2, hx: 1.5, hz: (z1 - z0) / 2, reach: 1.4, k: 0.55 }); await tick(); }
  for (const s of stalls) {
    if (s.open) {
      const k = 0.75 + 0.45 * hash(s.n * 5.1);
      const a = s.x, b = s.x + s.face * 7;
      each(Math.min(a, b), s.z - 5, Math.max(a, b), s.z + 5, (i, x, z) => {
        const d = (x - s.x) * s.face, l = Math.max(0, Math.abs(z - s.z) - 1.0);
        const q = d * d + l * l * 1.6;
        spill[i] += k * (1 / (1 + q / 2.2)) * (1 - smooth(4, 7, d)) * (1 - smooth(2.5, 4, l));
      });
    }
    await tick();
  }
  for (const l of lamps) {
    each(l.x - 6, l.z - 6, l.x + 6, l.z + 6, (i, x, z) => {
      const q = (x - l.x) ** 2 + (z - l.z) ** 2, c = 14.8 / (14.8 + q);
      pool[i] += l.k * c * c * (1 - smooth(16, 36, q));
    });
    await tick();
  }

  const out = new Uint8Array(N * 4);
  for (let j = 0; j < H; j++) {
    const z = LM.z0 + (j + 0.5) / res;
    const dz = Math.max(0, Math.min(z - Z0, Z1 - z)), gap = Math.max(0, GAP0 - z, z - GAP1);
    for (let i = 0; i < W; i++) {
      const x = LM.x0 + (i + 0.5) / res, n = j * W + i;
      // Light from the open long side is cut off by the stall islands.
      const side = Math.exp(-Math.max(0, x + 21) / 8) * (x > -11.8 && gap > 0 && z > -27 ? 0.25 : 1);
      const end = Math.exp(-dz / 7), door = Math.exp(-Math.hypot(Math.max(0, 20.5 - x), gap * 1.5) / 6);
      const day = 1 - (1 - side) * (1 - end) * (1 - door);
      out[n * 4] = ao[n] * 255; out[n * 4 + 1] = Math.min(255, pool[n] * 160); out[n * 4 + 2] = Math.min(255, spill[n] * 160); out[n * 4 + 3] = day * 255;
    }
    if (j % 32 === 0) await tick();
  }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}
