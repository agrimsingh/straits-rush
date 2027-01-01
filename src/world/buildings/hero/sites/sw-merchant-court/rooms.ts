// Modelled ground-floor interiors seen through clear glass.
import { Rng } from '../../../core/geom';
import type { HeroFrame, HeroSurface } from '../../api';
import { Kit } from './kit';

const I = (mat: HeroSurface['mat'], tint: string, glow = 0.03, rough?: number): HeroSurface => ({ mat, tint, indoor: 1, glow, glowColor: '#ffcf9c', wear: 0, ...(rough === undefined ? {} : { rough }) });
const WOOD = I('timber', '#6e4630'), WOOD2 = I('timber', '#9a6a48'), CREAM = I('fabric', '#e6dccb'), TEAL = I('fabric', '#3a5c5e'), RUST = I('fabric', '#9a5a46'), DADO = I('timber-painted', '#6f7a6c');
const STONE = I('marble', '#d8cfc2', 0.03, 0.16), DARKS = I('granite-polished', '#3a3532', 0.03, 0.14), GOLD = I('bronze', '#b8986a', 0.1, 0.3), LEAF = I('foliage', '#4c743a', 0.07);
const GLOW: HeroSurface = { mat: 'emissive', tint: '#fff0d8', glow: 0.8, glowColor: '#ffd09a', indoor: 1 };
const SHELF = I('timber', '#c09a70', 0.25);

export type RoomKind = 'cafe' | 'lobby' | 'lounge';

function table(k: Kit, f: HeroFrame, s: number, h: number, d: number, seat: HeroSurface) {
  k.use(DARKS); k.box(f, s - 0.06, h, d - 0.06, s + 0.06, h + 0.72, d + 0.06, 15);
  k.use(CREAM); k.box(f, s - 0.55, h + 0.7, d - 0.45, s + 0.55, h + 0.78, d + 0.45, 29);
  k.use(seat);
  for (const m of [-1, 1]) {
    const x = s + m * 0.85;
    k.box(f, x - 0.22, h + 0.4, d - 0.22, x + 0.22, h + 0.48, d + 0.22, 17);
    k.box(f, x + m * 0.2 - 0.04, h, d - 0.22, x + m * 0.2 + 0.04, h + 0.95, d + 0.22, 13);
  }
}
function pendant(k: Kit, f: HeroFrame, s: number, h: number, d: number, ceil: number) {
  k.use(GOLD); k.box(f, s - 0.02, h + 0.3, d - 0.02, s + 0.02, ceil, d + 0.02, 13);
  k.use(GLOW); k.box(f, s - 0.25, h, d - 0.25, s + 0.25, h + 0.32, d + 0.25, 47);
}
function plant(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  k.use(DARKS); k.box(f, s - 0.3, h, d - 0.3, s + 0.3, h + 0.6, d + 0.3, 29);
  k.use(LEAF); k.blob(k.p(f, s, h + 1.2, d), 0.45, 0.65, 0.45, 8, 0.3); k.leaves(k.p(f, s, h + 1.2, d), 0.5, 0.7, 0.5, 30, 0.16);
}

/** Room behind frame f from depth `d` back by `depth`. */
export function interior(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, kind: RoomKind, seed: number, light = 0.6) {
  if (!k.near) return;
  const r = new Rng(seed), b = d - depth, c = (s0 + s1) / 2, w = s1 - s0;
  const wall = I('plaster', kind === 'cafe' ? '#b8946f' : '#bfae98'), floor = kind === 'cafe' ? I('terracotta-floor', '#8e6652') : I('marble', '#b8ab9a', 0.03, 0.16);
  k.use(wall); k.box(f, s0 - 0.1, h0, b, s0, h1, d, 8); k.box(f, s1, h0, b, s1 + 0.1, h1, d, 4); k.rect(f, s0, h0, s1, h1, b);
  k.use(floor); k.box(f, s0, h0 - 0.1, b, s1, h0, d, 16);
  k.use(I('plaster', '#d9cfc0', 0.07)); k.box(f, s0, h1, b, s1, h1 + 0.1, d, 32);
  k.use(kind === 'cafe' ? DADO : WOOD); k.rect(f, s0, h0, s1, h0 + 1.1, b + 0.03);
  // ceiling beams
  k.use(WOOD2); for (let x = s0 + 1.5; x < s1 - 1; x += 3) k.box(f, x, h1 - 0.35, b, x + 0.3, h1, d, 44);
  if (kind === 'cafe') {
    // buffet counter and shelving
    const cw = Math.min(w - 1.6, 6);
    k.use(WOOD); k.box(f, c - cw / 2, h0, b + 1.0, c + cw / 2, h0 + 0.9, b + 1.8, 29);
    k.use(STONE); k.box(f, c - cw / 2 - 0.05, h0 + 0.9, b + 0.95, c + cw / 2 + 0.05, h0 + 0.98, b + 1.85, 29);
    k.use(SHELF); k.rect(f, c - cw / 2, h0 + 1.6, c + cw / 2, h0 + 3.2, b + 0.04);
    k.use(WOOD); for (let y = 1.6; y < 3.3; y += 0.53) k.box(f, c - cw / 2, h0 + y, b, c + cw / 2, h0 + y + 0.06, b + 0.35, 49);
    for (let x = c - cw / 2; x <= c + cw / 2 + 0.01; x += cw / 4) k.box(f, x - 0.04, h0 + 1.6, b, x + 0.04, h0 + 3.2, b + 0.35, 13);
    const n = Math.max(1, Math.floor(w / 2.8));
    for (let i = 0; i < n; i++) {
      const x = s0 + ((i + 0.5) / n) * w;
      table(k, f, x, h0, d - 1.4, i % 2 ? TEAL : RUST);
      if (depth > 6) table(k, f, x + r.range(-0.2, 0.2), h0, d - 3.4, RUST);
      pendant(k, f, x, h0 + 2.5, d - 1.4, h1);
    }
  } else if (kind === 'lobby') {
    const cw = Math.min(w - 2, 7);
    k.use(DARKS); k.box(f, c - cw / 2, h0, b + 1.2, c + cw / 2, h0 + 1.05, b + 2.0, 29);
    k.use(STONE); k.box(f, c - cw / 2 - 0.05, h0 + 1.05, b + 1.15, c + cw / 2 + 0.05, h0 + 1.12, b + 2.08, 29);
    k.use(WOOD2); for (let x = c - cw / 2; x < c + cw / 2; x += 0.5) k.box(f, x, h0 + 1.3, b, x + 0.25, h1 - 0.6, b + 0.15, 13);
    k.use(STONE); for (const x of [s0 + w * 0.25, s0 + w * 0.75]) if (w > 8) k.box(f, x - 0.35, h0, d - depth / 2 - 0.35, x + 0.35, h1, d - depth / 2 + 0.35, 15);
    // chandelier
    // in the wide lobby the chandeliers hang behind the side glazing
    for (const x of w > 20 ? [s0 + w / 6, s1 - w / 6] : [c]) {
      const C = k.p(f, x, 0, d - depth / 2), cr = Math.min(1.3, w * 0.18);
      k.use(GLOW); for (let i = 0; i < 3; i++) { const q = cr * (1 - i * 0.27), y = h1 - 1.2 - i * 0.4; k.cyl(C[0], C[2], q * 0.85, y, y + 0.3, 12, q, false); }
      k.use(GOLD); k.cyl(C[0], C[2], cr * 0.4, h1 - 2.1, h1 - 2.0, 12, cr * 0.4, true);
      k.box(f, x - 0.04, h1 - 0.9, d - depth / 2 - 0.04, x + 0.04, h1, d - depth / 2 + 0.04, 13);
    }
    if (w > 6) { plant(k, f, s0 + 1, h0, d - 1.2); plant(k, f, s1 - 1, h0, d - 1.2); }
    if (w > 8) { sofa(k, f, s0 + w * 0.2, h0, d - 2.6, TEAL); sofa(k, f, s0 + w * 0.8, h0, d - 2.6, RUST); }
    else sofa(k, f, c, h0, d - 2.2, TEAL);
  } else {
    const n = Math.max(1, Math.floor(w / 4));
    for (let i = 0; i < n; i++) {
      const x = s0 + ((i + 0.5) / n) * w;
      sofa(k, f, x, h0, b + 0.8, i % 2 ? RUST : TEAL);
      k.use(WOOD2); k.box(f, x - 0.6, h0, b + 2.0, x + 0.6, h0 + 0.45, b + 2.7, 29);
      pendant(k, f, x, h1 - 1.6, d - depth / 2, h1);
      k.use(I('fabric', r.pick(['#7c5a3c', '#4d6670', '#8c6d4a']), 0.08)); k.rect(f, x - 0.9, h0 + 1.6, x + 0.9, h0 + 3.2, b + 0.05);
    }
    plant(k, f, s0 + 0.7, h0, d - 1);
  }
  const nl = Math.max(1, Math.round(w / 9));
  for (let i = 0; i < nl; i++) k.light(k.p(f, s0 + ((i + 0.5) / nl) * w, h1 - 0.8, d - depth * 0.45), kind === 'lobby' ? '#ffd8ac' : '#ffc890', light * 0.85, Math.max(7, depth * 1.3));
}
function sofa(k: Kit, f: HeroFrame, s: number, h: number, d: number, m: HeroSurface) {
  k.use(m); k.box(f, s - 1.1, h, d - 0.4, s + 1.1, h + 0.45, d + 0.4, 29); k.box(f, s - 1.1, h + 0.45, d - 0.4, s + 1.1, h + 0.9, d - 0.18, 29);
  k.box(f, s - 1.25, h, d - 0.4, s - 1.05, h + 0.65, d + 0.4, 29); k.box(f, s + 1.05, h, d - 0.4, s + 1.25, h + 0.65, d + 0.4, 29);
}
