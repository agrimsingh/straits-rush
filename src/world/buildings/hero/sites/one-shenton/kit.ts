import { hashStr, orient, Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroMesh, HeroRoom, HeroSurface, HeroWindow } from '../../api';

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

/** Smooth coated finish without scan detail. */
export const coat = (tint: Hex, rough = 0.5, indoor = 0): HeroSurface => ({ mat: 'paint', tint, detail: 0.4, rough: Math.max(rough, 0.45), wear: indoor ? 0.03 : 0.15, indoor });

const S = {
  joint: coat('#4a4640', 0.8),
  steel: { mat: 'steel-brushed', tint: '#d0d2d4', rough: 0.4 },
  dark: coat('#3e4043', 0.6),
  glass: { mat: 'glass-clear', tint: '#c9d6d8' },
  bark: { mat: 'timber', tint: '#5a4a3c' },
} satisfies Record<string, HeroSurface>;

export const lamp = (c: Hex = '#ffd9a8', glow = 1.2, indoor = 0): HeroSurface => ({ mat: 'emissive', tint: '#e8e4dc', glow, glowColor: c, indoor });
/** Surface inside a modelled interior; lit by the lights placed there. */
export const lit = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => ({ mat, tint, indoor: 1, wear: 0 });

export const ALL = SIDES.all;

export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const rectRing = (f: HeroFrame, s0: number, d0: number, s1: number, d1: number): Vec2[] => orient([xz(f, s0, d0), xz(f, s1, d0), xz(f, s1, d1), xz(f, s0, d1)]);

/** Quad facing along `want`, whatever the winding given. */
export function face(m: HeroMesh, p: Vec3[], want: Vec3) {
  const a = p[0], b = p[1], c = p[p.length - 1];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const d = (u[1] * v[2] - u[2] * v[1]) * want[0] + (u[2] * v[0] - u[0] * v[2]) * want[1] + (u[0] * v[1] - u[1] * v[0]) * want[2];
  const q = d < 0 ? p.slice().reverse() : p;
  if (q.length === 4) m.quad(q[0], q[1], q[2], q[3]); else m.poly(q);
}
export const tan = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];

/** Extrude a (d, h) profile along s. Profile runs so that the outside is on the right going up the front. */
export function sweep(m: HeroMesh, f: HeroFrame, s0: number, s1: number, prof: Vec2[], caps = false) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [d0, h0] = prof[i], [d1, h1] = prof[i + 1];
    m.quad(at(f, s0, h0, d0), at(f, s1, h0, d0), at(f, s1, h1, d1), at(f, s0, h1, d1), [s0, h0]);
  }
  if (caps) { face(m, prof.map(([d, h]) => at(f, s0, h, d)), tan(f, -1)); face(m, prof.map(([d, h]) => at(f, s1, h, d)), tan(f, 1)); }
}
/** Slender cap on a curtain wall. Its flanks lean their normals outward so sub-pixel flanks do not sparkle at a distance. */
export function rib(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, vertical: boolean) {
  const pos: Vec3[] = [], nr: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  const q = (p: Vec3[], lean: Vec3) => {
    const i = pos.length, n: Vec3 = [f.n[0] + lean[0] * 0.35, lean[1] * 0.35, f.n[1] + lean[2] * 0.35], l = Math.hypot(...n);
    p.forEach((v, j) => { pos.push(v); nr.push([n[0] / l, n[1] / l, n[2] / l]); uv.push([j === 1 || j === 2 ? 0.05 : 0, j > 1 ? 0.05 : 0]); });
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const P = (s: number, h: number, d: number) => at(f, s, h, d), c = Math.min(s1 - s0, h1 - h0) * 0.2;
  if (vertical) {
    q([P(s0, h0, d0), P(s0 + c, h0, d1), P(s0 + c, h1, d1), P(s0, h1, d0)], tan(f, -1));
    q([P(s0 + c, h0, d1), P(s1 - c, h0, d1), P(s1 - c, h1, d1), P(s0 + c, h1, d1)], [0, 0, 0]);
    q([P(s1 - c, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1 - c, h1, d1)], tan(f));
  } else {
    q([P(s0, h0, d0), P(s1, h0, d0), P(s1, h0 + c, d1), P(s0, h0 + c, d1)], [0, -1, 0]);
    q([P(s0, h0 + c, d1), P(s1, h0 + c, d1), P(s1, h1 - c, d1), P(s0, h1 - c, d1)], [0, 0, 0]);
    q([P(s0, h1 - c, d1), P(s1, h1 - c, d1), P(s1, h1, d0), P(s0, h1, d0)], [0, 1, 0]);
  }
  m.raw(pos, nr, uv, idx);
}
/** Box with a chamfered top and bottom front edge. */
export function ledge(k: K, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.04) {
  if (k.lod) { k.m.box(f, s0, h0, d0, s1, h1, d1, 49); return; }
  sweep(k.m, f, s0, s1, [[d0, h0], [d1 - c, h0], [d1, h0 + c], [d1, h1 - c], [d1 - c, h1], [d0, h1]], true);
}
/** Straight beam between two points. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, w: number) {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
  const t: Vec3 = [d[0] / l, d[1] / l, d[2] / l];
  let u: Vec3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [-t[2], 0, t[0]];
  const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: Vec3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
  const h = w / 2, c = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const P = (p: Vec3, i: number): Vec3 => [0, 1, 2].map((j) => p[j] + (u[j] * c[i][0] + v[j] * c[i][1]) * h) as Vec3;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, o = [0, 1, 2].map((q) => u[q] * (c[i][0] + c[j][0]) + v[q] * (c[i][1] + c[j][1])) as Vec3;
    face(m, [P(a, i), P(a, j), P(b, j), P(b, i)], o);
  }
}
const norm3 = (v: Vec3): Vec3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const LEAVES: HeroSurface[] = (['#3e5628', '#50682e', '#2e4020'] as Hex[]).map((tint) => ({ mat: 'foliage', tint, ao: 1.3, rough: 0.85, detail: 0.6 }));
interface Leaves { pos: Vec3[]; nr: Vec3[]; uv: Vec2[]; idx: number[] }
const batch = (): Leaves[] => LEAVES.map(() => ({ pos: [], nr: [], uv: [], idx: [] }));
/** Scatter two-sided leaves through an ellipsoid. */
function leaves(bs: Leaves[], c: Vec3, r: number, ry: number, count: number, len: number, g: Rng) {
  for (let i = 0; i < count; i++) {
    const n = norm3([g.range(-1, 1), g.range(-0.5, 1), g.range(-1, 1)]), q = g.range(0.5, 1.05);
    const p: Vec3 = [c[0] + n[0] * r * q, c[1] + n[1] * ry * q, c[2] + n[2] * r * q];
    const dir = norm3([n[0] + g.range(-0.6, 0.6), g.range(-0.6, 0.5), n[2] + g.range(-0.6, 0.6)]);
    const side = norm3([-dir[2], g.range(-0.6, 0.6), dir[0]]), l = len * g.range(0.8, 1.3);
    const b = bs[n[1] > 0.4 ? (g.chance(0.6) ? 1 : 0) : n[1] < 0 ? 2 : 0], k = b.pos.length, sn = norm3([n[0], n[1] + 0.5, n[2]]);
    const P = (a: number, s: number): Vec3 => [0, 1, 2].map((j) => p[j] + (dir[j] * a + side[j] * s) * l) as Vec3;
    b.pos.push(P(-0.45, 0.32), P(0.55, 0), P(-0.45, -0.32));
    for (let j = 0; j < 3; j++) { b.nr.push(sn); b.uv.push([p[0] + p[2] * 0.7 + (j === 1 ? 0.3 : 0), p[1] + (j === 2 ? 0.3 : 0)]); }
    b.idx.push(k, k + 1, k + 2, k, k + 2, k + 1);
  }
}
const flush = (m: HeroMesh, bs: Leaves[]) => bs.forEach((b, i) => { if (b.idx.length) m.use(LEAVES[i]).raw(b.pos, b.nr, b.uv, b.idx); });
const turned = (x: number, z: number, a: number): HeroFrame => frameOn([x, z], [x + Math.cos(a), z + Math.sin(a)]);

export function shrub(k: K, x: number, y: number, z: number, r: number, g: Rng) {
  if (k.lod === 2) return;
  if (k.lod) { k.m.use(LEAVES[0]); k.m.cyl(x, z, r * 0.8, y - 0.1, y + r * 0.8, 6, r * 0.5); return; }
  const v = g.int(0, 2);
  const mod = k.m.module(`shrub${v}`, (q) => {
    const t = new Rng(50 + v), bs = batch();
    q.use(LEAVES[2]); q.cyl(0, 0, 0.55, -0.1, 0.6, 7, 0.35);
    for (let i = 0; i < 4; i++) leaves(bs, [t.range(-0.35, 0.35), t.range(0.35, 0.55), t.range(-0.35, 0.35)], 0.6, 0.45, 28, 0.4, t);
    flush(q, bs);
  });
  k.m.place(mod, turned(x, z, g.range(0, 6.28)), 0, y, 0, { scale: [r, r, r] });
}
/** Indoor potted tree. */
export function tree(k: K, x: number, y: number, z: number, h: number, g: Rng, indoor = 1) {
  const v = g.int(0, 1);
  const mod = k.m.module(`tree${v}`, (q) => {
    const t = new Rng(80 + v * 7), bs = batch();
    q.use(S.bark); q.cyl(0, 0, 0.05, 0, 1.4, 6, 0.03, false);
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4, o = i === 5 ? 0 : 0.35, e: Vec3 = [Math.cos(a) * o, 1.3 + i * 0.13, Math.sin(a) * o];
      q.use(S.bark); beam(q, [0, 0.9 + i * 0.08, 0], e, 0.03);
      leaves(bs, e, 0.38, 0.3, 55, 0.23, t);
    }
    flush(q, bs);
  });
  const s = h / 2.2;
  k.m.place(mod, turned(x, z, g.range(0, 6.28)), 0, y, 0, indoor ? { scale: [s, s, s], surf: { indoor } } : { scale: [s, s, s] });
}
/** Grid of cladding panels with hairline joints over a backing. */
export function panels(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pw: number, ph: number, a: HeroSurface, b: HeroSurface) {
  const m = k.m;
  if (k.lod) { m.use(a); m.rect(f, s0, h0, s1, h1, d); return; }
  m.use(S.joint); m.rect(f, s0, h0, s1, h1, d - 0.02);
  const nx = Math.max(1, Math.round((s1 - s0) / pw)), ny = Math.max(1, Math.round((h1 - h0) / ph)), w = (s1 - s0) / nx, h = (h1 - h0) / ny, e = 0.007;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    m.use(hashStr(`${f.o[0].toFixed(1)}:${i}:${j}:${h0}`) % 5 < 2 ? b : a);
    // Outer edges stay flush so neighbouring blocks meet without a gap.
    m.rect(f, s0 + i * w + (i ? e : 0), h0 + j * h + (j ? e : 0), s0 + (i + 1) * w - (i < nx - 1 ? e : 0), h0 + (j + 1) * h - (j < ny - 1 ? e : 0), d);
  }
}

/** Back-painted spandrel glass drawn as reflective glazing so it shares the curtain wall's sheen. */
export const spandrel = (tint: Hex, seed: number, reflect = 0.42): HeroWindow => ({ room: 'dark', tint, lit: 0, reflect, seed, depth: 0.5 });

// ---------- interiors ----------
/** Room shell behind a shopfront. */
export function shell(k: K, f: HeroFrame, s0: number, s1: number, y: number, h: number, d: number, depth: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface) {
  const m = k.m, b = d - depth;
  m.use(wall);
  m.rect(f, s0, y, s1, y + h, b);
  m.quad(at(f, s0, y, d), at(f, s0, y, b), at(f, s0, y + h, b), at(f, s0, y + h, d));
  m.quad(at(f, s1, y, b), at(f, s1, y, d), at(f, s1, y + h, d), at(f, s1, y + h, b));
  m.use(floor); m.cap(rectRing(f, s0, b, s1, d), y);
  m.use(ceil); m.cap(rectRing(f, s0, b, s1, d), y + h, true);
}
export function downlights(k: K, f: HeroFrame, s0: number, s1: number, y: number, d0: number, d1: number, step: number, c: Hex, long = false, indoor = 0) {
  k.m.use(lamp(c, indoor ? 1.0 : 1.2, indoor));
  const nx = Math.max(1, Math.round((s1 - s0) / step)), nz = Math.max(1, Math.round((d1 - d0) / step));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const s = s0 + ((i + 0.5) * (s1 - s0)) / nx, d = d0 + ((j + 0.5) * (d1 - d0)) / nz, a = long ? 0.7 : 0.12, b = long ? 0.08 : 0.12;
    k.m.box(f, s - a, y - 0.03, d - b, s + a, y, d + b, 32);
  }
}
/** Clear glazing with mullions and a pair of doors. */
export function front(k: K, f: HeroFrame, s0: number, s1: number, y: number, h: number, d: number, door: number | null, frame: HeroSurface = S.steel, pitch = 1.8, glass: HeroSurface = S.glass) {
  const m = k.m, n = Math.max(2, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n, dh = Math.min(2.8, h - 0.3);
  m.use(glass); m.rect(f, s0, y, s1, y + h, d);
  m.use(frame);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; m.box(f, s - 0.03, door !== null && Math.abs(s - door) < 1.15 ? y + dh : y, d - 0.06, s + 0.03, y + h, d + 0.06, 15); }
  m.box(f, s0, y + dh, d - 0.06, s1, y + dh + 0.1, d + 0.08, 49);
  for (let t = dh + 3; t < h - 0.8; t += 3) m.box(f, s0, y + t, d - 0.06, s1, y + t + 0.08, d + 0.06, 49);
  m.box(f, s0, y, d - 0.05, s1, y + 0.1, d + 0.05, 17);
  m.box(f, s0, y + h - 0.08, d - 0.05, s1, y + h, d + 0.06, 33);
  if (door === null) return;
  for (const o of [-1.1, 0, 1.1]) m.box(f, door + o - 0.04, y, d - 0.05, door + o + 0.04, y + dh, d + 0.1, 13);
  m.box(f, door - 1.1, y + dh - 0.15, d - 0.05, door + 1.1, y + dh, d + 0.1, 49);
  m.box(f, door - 1.1, y, d - 0.05, door + 1.1, y + 0.18, d + 0.1, 17);
  for (const o of [-0.15, 0.15]) m.box(f, door + o - 0.02, y + 0.8, d + 0.14, door + o + 0.02, y + 1.8, d + 0.18, 63);
}

const GOODS: Hex[] = ['#a86a60', '#c8b088', '#6f8aa0', '#7f9a78', '#dcd8cc', '#8a7484'];
export type ShopKind = 'shop' | 'cafe' | 'office' | 'restaurant';
export interface ShopOpts { h?: number; depth?: number; fascia?: HeroSurface; frame?: HeroSurface; accent?: Hex; light?: Hex; wall?: Hex; seed?: number }
/** Furnished shop, cafe, restaurant or office behind clear glass, with a fascia above. */
export function shop(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, kind: ShopKind, o: ShopOpts = {}) {
  const m = k.m, h = o.h ?? 3.6, D = o.depth ?? 8, W = s1 - s0, r = new Rng(o.seed ?? Math.round(s0 * 7 + f.o[0]));
  const food = kind === 'cafe' || kind === 'restaurant';
  const c: Hex = o.light ?? (food ? '#ffc890' : kind === 'shop' ? '#eef4ff' : '#ffe6c8');
  shell(k, f, s0, s1, y, h, d, D, coat(o.wall ?? (food ? '#a08a70' : '#b4b2ac'), 0.7, 1), lit(food ? 'timber' : 'tile', food ? '#7a5a40' : '#c8c6c0'), coat('#e4e2dc', 0.8, 1));
  front(k, f, s0, s1, y, h, d, s0 + Math.max(1.3, W * 0.3), o.frame ?? (kind === 'office' ? S.steel : S.dark));
  downlights(k, f, s0, s1, y + h, d - D, d, 2.2, c, !food, 1);
  m.use(o.fascia ?? S.dark); ledge(k, f, s0, y + h, d - 0.1, s1, y + h + 0.8, d + 0.15);
  const Wt = coat('#d0d0cc', 0.5, 1), dark = lit('steel-dark', '#2a3036'), back = d - D;
  if (kind === 'shop') {
    const z0 = back + (D < 6 ? 0.8 : 1.5), z1 = d - 1.2;
    for (let i = 0, s = s0 + Math.max(1.3, W * 0.3) + 1.8; s < s1 - 0.8; i++, s += 1.8) {
      m.use(Wt); m.box(f, s - 0.3, y, z0, s + 0.3, y + 0.15, z1, 31); m.box(f, s - 0.04, y, z0, s + 0.04, y + 1.6, z1, 31);
      const nz = Math.floor((z1 - z0 - 0.1) / 0.4);
      for (let l = 0; l < 4; l++) for (let z = 0; z < nz; z++) {
        m.use(coat(GOODS[(i * 3 + l + (z >> 1) + r.int(0, 1)) % 6], 0.5, 1));
        m.box(f, s - 0.28, y + 0.15 + l * 0.36, z0 + 0.1 + z * 0.4, s + 0.28, y + 0.36 + r.range(0, 0.08) + l * 0.36, z0 + 0.45 + z * 0.4, 31);
      }
    }
    m.use(o.accent ? coat(o.accent, 0.5, 1) : lamp('#e8f2ff', 0.6, 1)); m.rect(f, s0 + 0.5, y + 0.3, s1 - 0.5, y + 2.3, back + 0.05);
    m.use(dark); for (let s = s0 + 0.5; s <= s1 - 0.4; s += 0.9) m.box(f, s - 0.03, y + 0.3, back, s + 0.03, y + 2.3, back + 0.1, 13);
    m.use(Wt); m.box(f, s0 + 0.5, y, back + 1, s0 + 1.2, y + 1, back + 3, 31);
    // Window display beside the door.
    const dw = Math.max(1.3, W * 0.3) - 1.5;
    if (dw > 0.8) {
      m.use(lit('timber', '#8a6a4c')); m.box(f, s0 + 0.3, y, d - 1.4, s0 + dw, y + 0.7, d - 0.6, 31);
      m.use(coat(GOODS[r.int(0, 3)], 0.5, 1)); m.box(f, s0 + 0.5, y + 0.7, d - 1.2, s0 + dw - 0.2, y + 1.0, d - 0.8, 31);
    }
    // Shelving along the back wall.
    for (let l = 0; l < 4; l++) for (let s = s0 + 0.6, j = 0; s < s1 - 0.9; s += 0.45, j++) {
      m.use(coat(GOODS[(l * 2 + (j >> 1)) % 6], 0.5, 1)); m.box(f, s, y + 0.5 + l * 0.45, back + 0.05, s + 0.38, y + 0.78 + l * 0.45, back + 0.35, 29);
    }
  } else if (food) {
    const cz = back + 1.6;
    m.use(lit('timber', '#6a4a34')); m.box(f, s0 + 0.8, y, cz, s1 - 1.2, y + 1.05, cz + 0.7, 31);
    m.use(lit('marble', '#d8d2c6')); m.box(f, s0 + 0.75, y + 1.05, cz - 0.05, s1 - 1.15, y + 1.1, cz + 0.75, ALL);
    m.use(lit('steel-brushed', '#c8cacc')); m.box(f, s0 + 1.6, y + 1.1, cz + 0.1, s0 + 2.5, y + 1.6, cz + 0.5, 31);
    if (o.accent) { m.use(coat(o.accent, 0.6, 1)); m.rect(f, s0, y, s1, y + h, back + 0.02); }
    for (let s = s0 + 1.2; s < s1 - 1.8; s += 1.5) {
      m.use(dark); m.rect(f, s, y + 2.1, s + 1.2, y + Math.min(2.9, h - 0.2), back + 0.05);
      m.use(lamp(c, r.pick([0.3, 0.4, 0.5]), 1)); for (let j = 0; j < 4; j++) m.rect(f, s + 0.15, y + 2.2 + j * 0.16, s + r.range(0.6, 1.05), y + 2.26 + j * 0.16, back + 0.07);
    }
    for (let s = s0 + 1.3; s < s1 - 1.1; s += 2.3) for (let z = d - 1.6; z > cz + 1.8; z -= 2.1) {
      const p = xz(f, s, z);
      m.use(dark); m.cyl(p[0], p[1], 0.04, y, y + 0.72, 6, 0.04, false);
      m.use(lit('timber', '#8a6444')); m.cyl(p[0], p[1], 0.4, y + 0.72, y + 0.76, 12);
      for (const q of [-0.65, 0.65]) { m.use(lit('fabric', o.accent ?? '#5d6168')); m.cyl(p[0] + q * f.t[0], p[1] + q * f.t[1], 0.2, y, y + 0.45, 8); }
      m.use(lamp('#ffb870', 2, 1)); m.cyl(p[0], p[1], 0.15, y + 2.3, y + 2.5, 8, 0.05);
      m.use(dark); m.cyl(p[0], p[1], 0.01, y + 2.5, y + h, 4, 0.01, false);
    }
  } else {
    for (let s = s0 + 2; s < s1 - 1.2; s += 3) for (let z = d - 2.2; z > back + 1.2; z -= 2.4) {
      m.use(Wt); m.box(f, s - 0.8, y + 0.72, z - 0.4, s + 0.8, y + 0.76, z + 0.4, ALL);
      m.use(dark); m.box(f, s - 0.75, y, z - 0.35, s - 0.7, y + 0.72, z + 0.35, 15); m.box(f, s + 0.7, y, z - 0.35, s + 0.75, y + 0.72, z + 0.35, 15);
      m.box(f, s - 0.3, y + 0.85, z - 0.2, s + 0.3, y + 1.2, z - 0.17, ALL);
      m.use(lit('fabric', '#5d6168')); m.box(f, s - 0.25, y, z - 0.9, s + 0.25, y + 0.48, z - 0.45, 31); m.box(f, s - 0.25, y + 0.48, z - 0.95, s + 0.25, y + 1, z - 0.88, 31);
    }
    m.use(coat(o.accent ?? '#2c4a6e', 0.5, 1)); m.box(f, s0 + 1, y, back, s1 - 1, y + h, back + 0.1, 13);
    for (let s = s0 + 1.4; s < s1 - 2.6; s += 2.6) {
      m.use(dark); m.box(f, s, y + 1.3, back + 0.1, s + 1.6, y + 2.3, back + 0.16, 13);
      m.use(lamp('#cfe0f0', 0.35, 1)); m.rect(f, s + 0.06, y + 1.36, s + 1.54, y + 2.24, back + 0.18);
      m.use(lit('timber', '#8a6a4c')); m.box(f, s - 0.2, y, back + 0.1, s + 1.8, y + 0.8, back + 0.6, 29);
    }
  }
  const n = Math.max(1, Math.round(W / 8));
  for (let i = 0; i < n; i++) for (const z of [2.2, D - 2.2]) m.light({ pos: at(f, s0 + ((i + 0.5) * W) / n, y + h - 0.5, d - z), color: c, intensity: 0.45, range: 10 });
}
/** Stand-in shopfront for distant LODs and secondary faces. */
export function farFront(k: K, f: HeroFrame, s0: number, s1: number, y: number, h: number, d: number, rm: HeroRoom, kelvin = 3800, seed = 1, level = 0.8) {
  const m = k.m, n = Math.max(1, Math.round((s1 - s0) / 8));
  for (let i = 0; i < n; i++) m.pane(f, s0 + ((s1 - s0) * i) / n, y, s0 + ((s1 - s0) * (i + 1)) / n, y + h, d, { room: rm, tint: '#6a7478', lit: level, kelvin, seed: seed + i, reflect: 0.2 });
  if (k.lod) return;
  m.use(S.dark);
  const nb = Math.max(1, Math.round((s1 - s0) / 1.8));
  for (let i = 0; i <= nb; i++) { const s = s0 + (i * (s1 - s0)) / nb; m.box(f, s - 0.04, y, d, s + 0.04, y + h, d + 0.1, 13); }
  m.box(f, s0, y + Math.min(2.8, h - 0.5), d, s1, y + Math.min(2.9, h - 0.4), d + 0.1, 49);
}

// ---------- site furniture ----------
export function planter(k: K, f: HeroFrame, s0: number, d0: number, s1: number, d1: number, y: number, r: Rng, wall: HeroSurface = { mat: 'granite', tint: '#7c7c7a' }, h = 0.5) {
  if (k.lod === 2) return;
  const m = k.m;
  m.use(wall); m.box(f, s0, y - 0.2, d0, s1, y + h, d1, k.lod ? 31 : 15);
  if (!k.lod) { m.use('soil'); m.cap(rectRing(f, s0, d0, s1, d1), y + h - 0.05); }
  const w = d1 - d0, step = k.lod ? 1.2 : 0.8;
  for (let s = s0 + 0.45; s < s1 - 0.3; s += step) { const p = xz(f, s, (d0 + d1) / 2 + r.range(-0.1, 0.1)); shrub(k, p[0], y + h - 0.05, p[1], Math.min(0.9, w * 0.55) * r.range(0.9, 1.1), r); }
}
export function bollards(k: K, f: HeroFrame, s0: number, s1: number, d: number, y: number, step = 1.6) {
  if (k.lod) return;
  k.m.use(S.steel); for (let s = s0; s <= s1; s += step) { const p = xz(f, s, d); k.m.cyl(p[0], p[1], 0.08, y - 0.2, y + 0.9, 10); }
}
/** Outdoor tree. */
export function shade(k: K, x: number, y: number, z: number, h: number, g: Rng) {
  if (k.lod === 2) return;
  if (k.lod) { k.m.use(S.bark); k.m.cyl(x, z, 0.15, y, y + h * 0.6, 4, 0.1, false); k.m.use(LEAVES[0]); k.m.cyl(x, z, h * 0.3, y + h * 0.55, y + h, 6, h * 0.15); return; }
  tree(k, x, y, z, h, g, 0);
}
const IVY: HeroSurface[] = (['#52583a', '#5c6242', '#464a32', '#666648'] as Hex[]).map((tint) => ({ mat: 'foliage', tint, ao: 1.5, rough: 1, detail: 0.35 }));
/** Loose patch of creeper about 2 m across, lying on the facade plane. */
export function ivy(k: K, f: HeroFrame, s: number, y: number, d: number, size: number, g: Rng, sy = 1) {
  const v = g.int(0, 5);
  if (k.lod) {
    const w = size * 0.9, h = size * 0.7 * sy, j = (v - 2.5) * 0.08;
    k.m.use(IVY[v % 3]); k.m.poly([at(f, s - w, y - h * 0.4, d), at(f, s - w * 0.3 + j, y - h, d), at(f, s + w * 0.6, y - h * 0.7, d), at(f, s + w, y + j, d), at(f, s + w * 0.3, y + h, d), at(f, s - w * 0.6, y + h * 0.7, d)]);
    return;
  }
  const mod = k.m.module(`ivy${v}`, (q) => {
    const t = new Rng(300 + v * 13), bs: Leaves[] = IVY.map(() => ({ pos: [], nr: [], uv: [], idx: [] }));
    const lobes = [0, 1, 2].map(() => [t.range(-0.5, 0.5), t.range(-0.4, 0.4), t.range(0.45, 0.7)]);
    for (let i = 0; i < 64; i++) {
      const [cx, cy, cr] = lobes[i % 3], a = t.range(0, 6.28), r = Math.sqrt(t.next()) * cr, x = cx + Math.cos(a) * r * 1.2, h = cy + Math.sin(a) * r, z = 0.02 + t.range(0, 0.16);
      const c0 = t.next(), b = bs[c0 < 0.4 ? 0 : c0 < 0.65 ? 1 : c0 < 0.92 ? 2 : 3], o = b.pos.length, l = t.range(0.14, 0.26), w = t.range(0, 6.28), c = Math.cos(w) * l, e = Math.sin(w) * l;
      b.pos.push([x - c, h - e, z], [x + c, h + e, z], [x - e * 1.5, h + c * 1.5, z + 0.1]);
      const n = norm3([t.range(-0.7, 0.7), t.range(-0.3, 0.5), 1]);
      for (let j = 0; j < 3; j++) b.nr.push(n);
      b.uv.push([x, h], [x + 0.3, h], [x, h + 0.3]);
      b.idx.push(o, o + 1, o + 2);
    }
    bs.forEach((b, i) => { if (b.idx.length) q.use(IVY[i]).raw(b.pos, b.nr, b.uv, b.idx); });
  });
  k.m.place(mod, f, s, y, d, { scale: [size, size * sy * g.range(0.8, 1.15), 1] });
}
/** Round column wrapped in creeper. */
export function greenColumn(k: K, f: HeroFrame, s: number, y: number, d: number, h: number) {
  const p = xz(f, s, d);
  if (k.lod) { k.m.use(LEAVES[0]); k.m.cyl(p[0], p[1], 0.6, y, y + h, 6, 0.6, false); return; }
  const mod = k.m.module(`gcol${h.toFixed(1)}`, (q) => {
    const t = new Rng(77), bs = batch();
    q.use({ mat: 'terracotta-floor', tint: '#8a5a40' }); q.cyl(0, 0, 0.75, 0, 0.5, 12);
    q.use(LEAVES[2]); q.cyl(0, 0, 0.5, 0.5, h, 10, 0.5, false);
    for (let v = 0.8; v < h; v += 0.6) leaves(bs, [t.range(-0.06, 0.06), v, t.range(-0.06, 0.06)], t.range(0.62, 0.74), 0.4, 30, 0.38, t);
    flush(q, bs);
  });
  k.m.place(mod, f, s, y, d);
}
