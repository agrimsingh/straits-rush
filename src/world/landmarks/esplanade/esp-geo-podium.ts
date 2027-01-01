/** Relief and fittings added to the podium frontage: sills, string courses, piers and lit shop fascias. */
import { outside, within } from './esp-geo-base';
import { ROLE } from './esp-geo-front';
import type { FrontSpec, Wall } from './front';
import { hash } from './layout';
import type { Mesh } from './mesh';

const trimOf = (color: number) => outside(ROLE.trim, { color, roughness: 0.75, variation: 0.2, grime: 0.25, scan: 'cast-stone' }, 0.15);
const SIGN = within(ROLE.sign, 0x8a8478, { day: 0.6 });
const FASCIA = outside(ROLE.fascia, { color: 0x4a4642, roughness: 0.6, metalness: 0.3 }, 0.2);
const LENS = within(ROLE.cove, 0xd8d0c0, { day: 0.5 });

export const onPodium = (W: Wall) => { const [x, z] = W.pts[0]; return x < 400 && z < -664; };

export interface Bay { i: number; r: number; s0: number; s1: number; y0: number; y1: number; L: number; door: boolean }

/** Dress one modelled frontage. */
export function dressFront(m: Mesh, W: Wall, y0: number, y1: number, f: FrontSpec, bays: Bay[]) {
  const [bw, bh] = f.bay, oh = f.opening[1], seed = f.seed ?? 3;
  if (f.room) {
    // Shopfronts: a fascia over each bay carrying a lit sign.
    for (const b of bays) {
      if (f.unglazed || b.y1 + 0.7 > y1) continue;
      const r = hash(b.i, seed, 71), c = (b.s0 + b.s1) / 2, hw = (b.s1 - b.s0) * (0.25 + 0.15 * r);
      m.use(FASCIA, 0.9, 0.3);
      W.block(m, b.s0 - 0.1, b.s1 + 0.1, b.y1 + 0.08, b.y1 + 0.75, -0.15, 0);
      if (r < 0.8 || b.door) {
        m.use(SIGN, 1, 0.6 + 0.5 * hash(b.i, seed, 72)).phase(hash(b.i, seed, 73));
        W.face(m, c - hw, c + hw, b.y1 + 0.2, b.y1 + 0.62, -0.17, { u: (s) => (s - c + hw) / (2 * hw), v: (y) => (y - b.y1 - 0.2) / 0.42 });
      }
      m.use(LENS, 1, 0.8);
      W.flat(m, b.s0 + 0.3, b.s1 - 0.3, b.y1 + 0.07, -0.12, -0.04, false);
    }
    return;
  }
  const T = trimOf(f.wall);
  for (const b of bays) {
    // Projecting sill and a slim lintel.
    m.use(T, 1, 0.25 + 0.4 * b.L);
    W.block(m, b.s0 - 0.12, b.s1 + 0.12, b.y0 - 0.16, b.y0, -0.14, 0.05);
    m.use(T, 0.9, 0.1);
    W.block(m, b.s0 - 0.12, b.s1 + 0.12, b.y1, b.y1 + 0.14, -0.08, 0.05);
  }
  // String course under each row and a cornice at the head of the wall.
  for (let r = 0; r < f.rows; r++) {
    const y = f.y + r * bh + (bh - oh) / 2 - 0.55;
    if (y < Math.max(y0, 0) + 0.4) continue;
    m.use(T, 1, 0.3);
    W.moulding(m, 0, W.L, y - 0.12, y + 0.12, -0.1, 0.02);
  }
  if (y1 > 12 && f.rows > 0) {
    m.use(T, 1, 0.05);
    W.moulding(m, 0, W.L, y1 - 0.5, y1 - 0.15, -0.18, 0.02);
  }
  // Shallow piers on every other bay line.
  const n = Math.max(1, Math.round(W.L / bw));
  if (f.rows > 1) for (let i = 2; i < n; i += 2) {
    const s = (i * W.L) / n;
    m.use(T, 1, 0.2);
    W.block(m, s - 0.25, s + 0.25, Math.max(y0, f.y - 0.5), y1 - 0.5, -0.12, 0.02);
  }
}
