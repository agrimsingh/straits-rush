// Surfaces from the site's sculpt atlas: lit interiors, printed signs and weathered walls with baked light.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hole, Kit } from './kit';

/** Site-wide gains, tuned against the dusk exposure. */
export const GAIN = { room: 0.8, sign: 0.9, wall: 0.65, inner: 0.6, way: 0.85, win: 0.8 };
const q = (v: number) => Math.round(v * 100) / 100;
const WALK = 0.12;

/** Colour tile lit through its glow mask. `bg` stands in where the tile is not drawn. */
export const pic = (tile: string, g: number, col: Hex = '#fff0dc', bg: Hex = '#6a5a50', o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint: bg, sculpt: tile, wear: 0, glow: q(g), glowColor: col, ...o });
export const signT = (tile: string, g = 0.8, bg: Hex = '#3a3a3c', col: Hex = '#fff4e6'): HeroSurface => pic(tile, g * GAIN.sign, col, bg);
/** Weathered plaster carrying baked light. */
export const wallT = (tile: string, tint: Hex, g = 0.3, col: Hex = '#ffd8b0'): HeroSurface =>
  ({ mat: 'plaster', tint, sculpt: tile, wear: 0.2, age: 0.3, glow: q(g * GAIN.wall), glowColor: col });

/** Printed face on a wall. */
export function art(k: Kit, f: HeroFrame, tile: string, s0: number, h0: number, s1: number, h1: number, d: number, g = 0.8, bg?: Hex, col?: Hex) {
  k.tex(signT(tile, g, bg, col)); k.crop(f, s0, h0, s1, h1, d);
}
/** Signboard with a printed face. */
export function fascia(k: Kit, f: HeroFrame, tile: string, s0: number, h0: number, s1: number, h1: number, d: number, edge: HeroSurface, g = 0.8, bg?: Hex, d0 = 0, col?: Hex) {
  k.use(edge); k.box(f, s0, h0, d0, s1, h1, d, 60);
  art(k, f, tile, s0, h0, s1, h1, d, g, bg, col);
}
/** Double-sided projecting sign. */
export function bladeT(k: Kit, f: HeroFrame, tile: string, s: number, h0: number, h1: number, w: number, edge: HeroSurface, g = 0.8, gap = 0.3, bg?: Hex, t = 0.06, col?: Hex) {
  k.use(edge); k.box(f, s - t, h0, gap, s + t, h1, gap + w, 51);
  if (k.near) for (const y of [h0 + Math.min(0.25, (h1 - h0) / 3), h1 - Math.min(0.25, (h1 - h0) / 3)]) k.box(f, s - 0.02, y - 0.02, -0.05, s + 0.02, y + 0.02, gap, 60);
  for (const dir of [-1, 1] as const) art(k, k.side(f, s + dir * t, gap, gap + w, dir), tile, 0, h0, w, h1, 0, g, bg, col);
}
/** Round printed face. */
export function disc(k: Kit, f: HeroFrame, s: number, h: number, r: number, d: number, n = 24) {
  k.mapped(f, k.oval(s, h, r, r, n), d, [s - r, h - r, s + r, h + r]);
}
/** Wall field carrying one tile. */
export function field(k: Kit, f: HeroFrame, surf: HeroSurface, box: Hole, holes: Hole[], d = 0, clip: Hole = box) {
  k.tex(surf, box); k.wall(f, clip[0], clip[1], clip[2], clip[3], d, holes); k.map = null;
}
/** Room seen through an upper window. */
export function pane(k: Kit, f: HeroFrame, [p, b, r, t]: Hole, d: number, tile: string, g = 0.6, col: Hex = '#ffd8a8') {
  k.tex(pic(tile, g * GAIN.win, col, '#4a4640', { indoor: 0.2 })); k.crop(f, p, b, r, t, d);
}

/** Five-foot way floor and ceiling with baked pools of light. */
export function way(k: Kit, f: HeroFrame, a: number, b: number, depth: number, top: number, col: Hex, g = 0.4, floor = 'walk', ceil = 'soffit') {
  const n = Math.max(1, Math.round((b - a) / 4.8));
  for (let i = 0; i < n; i++) {
    const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n;
    k.tex(pic(floor, g * GAIN.way, col, '#8a6a5a')); k.hq(f, s0, 0.05, s1, -depth, WALK);
    k.tex(pic(ceil, g * 0.8 * GAIN.way, col, '#c8c4bc')); k.hq(f, s0, 0, s1, -depth, top, true);
  }
  k.use({ mat: 'granite', tint: '#8a8884', wear: 0.4 }); k.rect(f, a, -0.4, b, WALK, 0.05);
  k.use({ mat: 'plaster', tint: '#c8c4bc', glow: 0.2 * g * GAIN.way * 1.8, glowColor: col });
  for (let s = a + 1.5; s < b - 1; s += 1.6) k.box(f, s, top - 0.16, -depth, s + 0.2, top, -0.3, 44);
}
/** Skin on the side of a pier that faces oncoming drivers. */
export function pierSkin(k: Kit, f: HeroFrame, s: number, d0: number, d1: number, top: number, tint: Hex, g = 0.3, col: Hex = '#ffd8b0') {
  k.tex(wallT('pier', tint, (g * GAIN.inner) / GAIN.wall, col)); k.wq(f, s - 0.006, d0, s - 0.006, d1, 0, top);
}
/** Inner wall of the arcade, lit from its ceiling. */
export function inner(k: Kit, g: HeroFrame, a: number, b: number, top: number, tint: Hex, holes: Hole[], lv = 0.3, col: Hex = '#ffdcb8') {
  const n = Math.max(1, Math.round((b - a) / 5));
  for (let i = 0; i < n; i++) field(k, g, wallT('winner', tint, (lv * GAIN.inner) / GAIN.wall, col), [a + ((b - a) * i) / n, 0, a + ((b - a) * (i + 1)) / n, top], holes);
}

export interface Room { tile: string; g?: number; col?: Hex; depth?: number; floor?: string; ceil?: string; side?: Hex; aspect?: number; u?: number; lean?: number; lamps?: number; fit?: 'table' | 'counter' | 'rack' | 'none'; top?: Hex; seat?: Hex; body?: Hex }

/**
 * Shop interior behind the opening s0..s1 at depth d0. Drivers approach from -s, so the photographed fit-out
 * runs on a slant from the back left to the front right and faces them.
 */
export function room(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, head: number, o: Room) {
  const W = s1 - s0, D = o.depth ?? Math.min(3.6, Math.max(1.8, W * 0.9)), y = WALK + 0.03, c = Math.max(head + 0.15, 3.05), H = c - y;
  const g = (o.g ?? 0.75) * GAIN.room, col = o.col ?? '#ffe6c8', a = s0 - 0.1, b = s1 + 0.1;
  const lean = o.lean ?? 0.75;
  // back plane from A (deep, left) to B (shallow, right)
  const A: [number, number] = [a + W * 0.12, d0 - D], B: [number, number] = [b, d0 - D * (1 - lean)];
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), span = Math.min(1, len / (H * (o.aspect ?? 1.78))), u0 = (o.u ?? 0.5) * (1 - span);
  const vs = len > H * (o.aspect ?? 1.78) ? Math.min(0.2, (1 - (H * (o.aspect ?? 1.78)) / len) / 2) : 0;
  const skin = pic(o.tile, g, col, '#8a7460', { indoor: 0.5 });
  k.tex(skin); k.wq(f, A[0], A[1], B[0], B[1], y, c, [u0, vs, u0 + span, 1 - vs]);
  k.tex(pic(o.tile, g * 0.8, col, '#8a7460', { indoor: 0.5 }));
  k.wq(f, a, d0, A[0], A[1], y, c, [0.3, vs, 0, 1 - vs]);
  k.wq(f, B[0], B[1], b, d0, y, c, [1, vs, 0.9, 1 - vs]);
  const P = (s: number, h: number, d: number) => k.p(f, s, h, d);
  const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  k.tex(pic(o.floor ?? 'f_wood', g * 0.8, col, '#7a6450', { indoor: 0.5 })); k.uvq([P(a, y, d0), P(b, y, d0), P(B[0], y, B[1]), P(A[0], y, A[1])], uv, [0, 1, 0]);
  k.tex(pic(o.ceil ?? 'c_pale', g * 0.8, col, '#c8c0b0', { indoor: 0.5 })); k.uvq([P(a, c, d0), P(b, c, d0), P(B[0], c, B[1]), P(A[0], c, A[1])], uv, [0, -1, 0]);
  k.indoor = 0.55; k.amb = q(0.3 * g); k.ambCol = col;
  const S = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => ({ mat, tint });
  k.use(S('plaster', o.side ?? '#b8a890'));
  const back = (p: number, h0: number, r: number, h1: number) => k.quad(P(r, h0, d0 - 0.01), P(p, h0, d0 - 0.01), P(p, h1, d0 - 0.01), P(r, h1, d0 - 0.01));
  back(s0, head, s1, c); back(a, y, s0, c); back(s1, y, b, c);
  const at = (t: number, out: number): [number, number] => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + out];
  const lamps = o.lamps ?? Math.max(1, Math.round(W / 1.6));
  for (let i = 0; i < lamps; i++) {
    const [x, z] = at((i + 0.7) / (lamps + 0.6), 0.6), zz = Math.min(z, d0 - 0.4);
    k.use(S('steel-dark', '#222222')); k.box(f, x - 0.01, c - 0.55, zz - 0.01, x + 0.01, c, zz + 0.01, 5);
    k.m.use({ mat: 'emissive', tint: '#fff0d8', glow: 0.9, glowColor: col, indoor: 0.8 }); k.blob(P(x, c - 0.65, zz), 0.11, 0.1, 0.11, 8);
  }
  const top = o.top ?? '#8a6444', body = o.body ?? '#4a3628';
  if (o.fit === 'table') {
    const n = Math.max(1, Math.floor(W / 1.8));
    for (let i = 0; i < n; i++) {
      const [x, z] = at(0.15 + (i * 0.6) / n, 0.9);
      k.use(S('timber', top)); k.box(f, x - 0.4, y + 0.71, z - 0.4, x + 0.4, y + 0.76, z + 0.4, 61);
      k.use(S('steel-dark', '#2a2a2a')); k.box(f, x - 0.04, y, z - 0.04, x + 0.04, y + 0.71, z + 0.04, 13);
      k.use(S('fabric', o.seat ?? '#6a4a38'));
      for (const e of [-1, 1]) { k.box(f, x - 0.2, y + 0.42, z + e * 0.62 - 0.2, x + 0.2, y + 0.48, z + e * 0.62 + 0.2, 61); k.box(f, x - 0.2, y + 0.48, z + e * 0.82 - 0.03, x + 0.2, y + 0.9, z + e * 0.82 + 0.03, 15); }
      k.use(S('paint', '#f0ece4')); k.post(f, x + 0.1, z, 0.08, y + 0.76, y + 0.86, 6, 0.1, true);
    }
  } else if (o.fit === 'counter' || o.fit === 'rack') {
    const h = o.fit === 'rack' ? 1.5 : 0.95, [x, z] = at(0.3, 0.8), l = Math.min(1.6, W * 0.4);
    k.use(S('timber', body)); k.box(f, x - 0.3, y, z - l / 2, x + 0.3, y + h, z + l / 2, 17 | 8);
    k.use(S('timber', top)); k.box(f, x - 0.33, y + h, z - l / 2, x + 0.33, y + h + 0.05, z + l / 2 + 0.03, 61);
    k.tex(pic(o.tile, g, col, '#8a7460', { indoor: 0.5 })); k.wq(f, x - 0.305, z - l / 2, x - 0.305, z + l / 2, y, y + h, [0.1, 0.05, 0.1 + l / 5.3, 0.05 + h / 3]);
  }
  k.indoor = 0; k.amb = 0;
}

/** Cloth awning with a slight sag, lit from below. */
export function cloth(k: Kit, f: HeroFrame, tile: string, s0: number, s1: number, h: number, proj: number, drop: number, d0 = 0, val = 0.2, g = 0.3, bg: Hex = '#c8c8c4', valTile?: string) {
  const d1 = d0 + proj, h1 = h - drop, n = k.near ? 4 : 1, m = k.near ? 3 : 1;
  const P = (i: number, j: number): Vec3 => { const t = j / m, sag = Math.sin(t * Math.PI) * 0.03; return k.p(f, s0 + ((s1 - s0) * i) / n, h - drop * t - sag, d0 + proj * t); };
  const U = (i: number) => ((s1 - s0) * i) / n;
  for (const [dir, gg] of [[1, g * 0.2], [-1, g]] as const) {
    k.tex(pic(tile, gg * GAIN.sign, '#ffe4c4', bg));
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++)
      k.uvq([P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)], [[U(i), 1 - (j + 1) / m], [U(i + 1), 1 - (j + 1) / m], [U(i + 1), 1 - j / m], [U(i), 1 - j / m]], [0, dir, 0]);
  }
  if (valTile) art(k, f, valTile, s0, h1 - val, s1, h1, d1, g * 0.6, bg);
  else { k.tex(pic(tile, g * 0.6 * GAIN.sign, '#ffe4c4', bg)); k.crop(f, s0, h1 - val, s1, h1, d1, [0, 0, s1 - s0, 0.3]); }
  k.tex(pic(tile, g * GAIN.sign, '#ffe4c4', bg)); k.wq(f, s1, d1 - 0.005, s0, d1 - 0.005, h1 - val, h1, [0, 0, s1 - s0, 0.3]);
  if (k.near) {
    k.use({ mat: 'aluminium', tint: '#b5b8b8', rough: 0.4 });
    k.rod(k.p(f, s0, h1 - 0.02, d1 - 0.03), k.p(f, s1, h1 - 0.02, d1 - 0.03), 0.025, 5);
    for (const s of [s0 + 0.2, s1 - 0.2]) k.rod(k.p(f, s, h - 0.12, d0), k.p(f, s, h1 - 0.05, d1 - 0.05), 0.018, 4);
  }
}

/** Standing poster board turned toward oncoming drivers. */
export function standee(k: Kit, f: HeroFrame, tile: string, s: number, d: number, w = 0.6, h = 1.6, lift = 0.1, g = 0.35, turn = 0.6) {
  const ds = Math.sin(turn), dd = Math.cos(turn);
  // face normal points toward -s and +d
  const a: [number, number] = [s - (ds * w) / 2, d - (dd * w) / 2], b: [number, number] = [s + (ds * w) / 2, d + (dd * w) / 2];
  const y0 = WALK + lift, y1 = y0 + h, ns = -dd * 0.03, nd = ds * 0.03;
  k.tex(signT(tile, g, '#8a8078')); k.wq(f, a[0] + ns, a[1] + nd, b[0] + ns, b[1] + nd, y0, y1);
  k.use({ mat: 'panel', tint: '#2e2e30', rough: 0.6 });
  k.quad(k.p(f, b[0], y0, b[1]), k.p(f, a[0], y0, a[1]), k.p(f, a[0], y1, a[1]), k.p(f, b[0], y1, b[1]));
  k.box(f, s - 0.25, WALK, d - 0.2, s + 0.25, WALK + 0.05, d + 0.2, 31);
  if (lift > 0.15) k.box(f, s - 0.03, WALK, d - 0.03, s + 0.03, y0, d + 0.03, 15);
}
