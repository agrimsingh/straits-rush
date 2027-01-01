import { Rng, inset } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { FIT, LOOK, grade } from './look';

/** OSM outline: west, south, south kink, east, north, north kink. */
export const RING: Vec2[] = [[214.9, 371], [227.7, 393.2], [255.2, 378.2], [271.3, 358.1], [252.3, 345.6], [237.1, 360]];
/** The flush glass blade sits inside the outline; the balcony blocks project back out to it. */
export const PROJ = 0.8;
export const CORE: Vec2[] = inset(RING, PROJ);
export const EDGES: HeroFrame[] = CORE.map((a, i) => frameOn(a, CORE[(i + 1) % 6]));
export const OUTER: HeroFrame[] = RING.map((a, i) => frameOn(a, RING[(i + 1) % 6]));

/** Heights above ground. Row 0 starts at the soffit. */
export const H = { ground: 5.5, deck: 13, soffit: 20, floor: 3.5, rows: 50, band: 3, last: 47, spa: 22, lounge: 41, apex: 222, heel: 205 };
export const rowY = (r: number) => H.soffit + r * H.floor;
export const ROOF = rowY(H.rows);

export const GLASS: Hex = LOOK.glass, REFL = 0.85;
export const M: Record<string, HeroSurface> = {
  mullion: { mat: 'panel', tint: '#8a9aa8', wear: 0, rough: 0.5, detail: 0 },
  fin: { mat: 'panel', tint: '#b4bec6', wear: 0, rough: 0.5, detail: 0, fill: 0.12, glow: LOOK.line, glowColor: '#f0dcc8' },
  finUnder: { mat: 'panel', tint: '#7c8a96', wear: 0, rough: 0.5, detail: 0, glow: LOOK.line * 0.5, glowColor: '#f0dcc8' },
  slab: { mat: 'paint', tint: '#6a7888', wear: 0.05 },
  alu: { mat: 'paint', tint: '#b8bec4', wear: 0.05, rough: 0.4 },
  aluGrey: { mat: 'paint', tint: '#8a929a', wear: 0.05 },
  aluDark: { mat: 'paint', tint: '#565d65', wear: 0.05 },
  louvre: { mat: 'louvre', tint: '#8a929a' },
  shadow: { mat: 'steel-dark', tint: '#26292e', ao: 0.6 },
  steel: { mat: 'steel-brushed', tint: '#b8bcc0' },
  column: { mat: 'paint', tint: '#b4b9be', wear: 0, rough: 0.3 },
  dark: { mat: 'steel-dark', tint: '#3a3d42' },
  clear: { mat: 'glass-clear' },
  granite: { mat: 'granite', tint: '#a9a8a4' },
  graniteDark: { mat: 'granite-polished', tint: '#45464a' },
  paving: { mat: 'paving', tint: '#a8a59e' },
  roof: { mat: 'roof', tint: '#8a8a88' },
  concrete: { mat: 'concrete', tint: '#9c9a95', wear: 0.3 },
  leaf: { mat: 'foliage' },
  leaf2: { mat: 'foliage', tint: '#5f7a36' },
  leaf3: { mat: 'foliage', tint: '#2f4a22' },
  bark: { mat: 'timber', tint: '#5a4a3c' },
  timber: { mat: 'timber' },
  walnut: { mat: 'timber', tint: '#6a4a32' },
  travertine: { mat: 'limestone', tint: '#cbb894', scale: 2 },
  marble: { mat: 'marble', tint: '#d8d6d0', scale: 2.5 },
  soffit: { mat: 'plaster', tint: '#cfcbc4' },
  lamp: { mat: 'emissive', tint: '#f2ece2', glow: 1.4, glowColor: '#ffdcae', indoor: 0.6 },
};

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng; indoor?: number }
export const kit = (c: HeroCtx, seed: number): K => ({ m: c.m, lod: c.lod, g: c.b[0].groundY, rng: new Rng(seed) });

export const frames = (ring: Vec2[]): HeroFrame[] => ring.map((a, i) => frameOn(a, ring[(i + 1) % ring.length]));
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const along = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Polygon wound to face along `dir`. */
export function face(m: HeroMesh, p: Vec3[], dir: Vec3) {
  const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
  if (Math.hypot(n[0], n[1], n[2]) < 1e-8) return;
  const q = dot(n, dir) < 0 ? p.slice().reverse() : p;
  if (q.length === 4) m.quad(q[0], q[1], q[2], q[3]); else m.poly(q);
}
/** Straight member of square section between two points. */
export function beam(m: HeroMesh, a: Vec3, b: Vec3, w: number, sides = 4) {
  const t = norm(sub(b, a)), u = norm(cross(t, Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), v = cross(t, u);
  const ring: Vec3[] = [];
  for (let i = 0; i < sides; i++) { const q = ((i + 0.5) / sides) * Math.PI * 2; ring.push(add(add([0, 0, 0], u, Math.cos(q) * w * 0.7), v, Math.sin(q) * w * 0.7)); }
  for (let i = 0; i < sides; i++) {
    const p = ring[i], q = ring[(i + 1) % sides];
    face(m, [add(a, p), add(a, q), add(b, q), add(b, p)], add(p, q));
  }
}

/** Vertical wall along a polyline; faces right of travel when `out` is 1. */
export function wall(m: HeroMesh, pts: Vec2[], y0: number | number[], y1: number | number[], out: 1 | -1 | 0 = 1) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], f = frameOn(a, b);
    const A = typeof y0 === 'number' ? y0 : y0[i], B = typeof y0 === 'number' ? y0 : y0[i + 1];
    const C = typeof y1 === 'number' ? y1 : y1[i + 1], D = typeof y1 === 'number' ? y1 : y1[i];
    const p: Vec3[] = [[a[0], A, a[1]], [b[0], B, b[1]], [b[0], C, b[1]], [a[0], D, a[1]]];
    if (out >= 0) face(m, p, [f.n[0], 0, f.n[1]]);
    if (out <= 0) face(m, p, [-f.n[0], 0, -f.n[1]]);
  }
}
/** Horizontal strip between two polylines of equal length. */
export function strip(m: HeroMesh, a: Vec2[], b: Vec2[], y: number, down = false) {
  for (let i = 0; i + 1 < a.length; i++) face(m, [[a[i][0], y, a[i][1]], [a[i + 1][0], y, a[i + 1][1]], [b[i + 1][0], y, b[i + 1][1]], [b[i][0], y, b[i][1]]], [0, down ? -1 : 1, 0]);
}

/** Room shell seen from inside, open toward +d. */
export function shell(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, fl: HeroSurface, wl: HeroSurface, cl: HeroSurface) {
  const P = (s: number, h: number, d: number) => at(f, s, h, d);
  m.use(fl).quad(P(s0, h0, d1), P(s1, h0, d1), P(s1, h0, d0), P(s0, h0, d0));
  m.use(cl).quad(P(s0, h1, d0), P(s1, h1, d0), P(s1, h1, d1), P(s0, h1, d1));
  m.use(wl).rect(f, s0, h0, s1, h1, d0);
  m.quad(P(s0, h0, d1), P(s0, h0, d0), P(s0, h1, d0), P(s0, h1, d1));
  m.quad(P(s1, h0, d0), P(s1, h0, d1), P(s1, h1, d1), P(s1, h1, d0));
}

/** Horizontal louvre blades in front of a dark backing. */
export function louvres(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, pitch = 0.25, dep = 0.16) {
  const m = k.m;
  if (k.lod > 0) { m.use(M.louvre).rect(f, s0, h0, s1, h1, k.lod === 1 ? d - dep - 0.1 : d); return; }
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  m.use(M.shadow).rect(f, s0, h0, s1, h1, d - dep - 0.03);
  m.use(M.aluGrey);
  for (let i = 0; i < n; i++) {
    const y = h0 + i * p;
    m.quad(at(f, s0, y, d), at(f, s1, y, d), at(f, s1, y + p * 0.8, d - dep), at(f, s0, y + p * 0.8, d - dep));
    m.quad(at(f, s0, y + p * 0.8 - 0.04, d - dep), at(f, s1, y + p * 0.8 - 0.04, d - dep), at(f, s1, y - 0.04, d), at(f, s0, y - 0.04, d));
    m.rect(f, s0, y - 0.04, s1, y, d);
  }
}

export function railing(k: K, pts: Vec2[], y: number, h = 1.1) {
  const m = k.m;
  if (k.lod === 2) return;
  if (k.lod === 1) { wall(m.use(M.steel), pts, y + h - 0.12, y + h, 0); return; }
  wall(m.use(M.clear), pts, y + 0.08, y + h - 0.06, 1);
  m.use(M.steel);
  for (let i = 0; i + 1 < pts.length; i++) {
    const f = frameOn(pts[i], pts[i + 1]), n = Math.max(1, Math.round(f.len / 1.6));
    m.box(f, 0, y + h - 0.06, -0.03, f.len, y + h, 0.03, 51);
    for (let j = 0; j <= n; j++) { const s = (j / n) * f.len; m.box(f, s - 0.025, y, -0.025, s + 0.025, y + h, 0.025, 15); }
  }
}

/** Collects many small triangles into one raw face. */
export class Batch {
  pos: Vec3[] = []; nrm: Vec3[] = []; uv: Vec2[] = []; idx: number[] = [];
  tri(a: Vec3, b: Vec3, c: Vec3, n?: Vec3) {
    const g = norm(cross(sub(b, a), sub(c, a))), i = this.pos.length;
    this.pos.push(a, b, c); this.nrm.push(n ?? g, n ?? g, n ?? g);
    for (const p of [a, b, c]) this.uv.push([p[0] + p[2] * 0.7, p[1] + p[2] * 0.4]);
    this.idx.push(i, i + 1, i + 2);
  }
  /** Two-sided leaf with a shared shading normal. */
  leaf(c: Vec3, dir: Vec3, len: number, n: Vec3, rng: Rng) {
    const side = norm(cross(dir, norm([rng.range(-1, 1), rng.range(-0.3, 1), rng.range(-1, 1)])));
    const a = add(c, dir, -len * 0.45), b = add(c, dir, len * 0.55), l = add(a, side, len * 0.32), r = add(a, side, -len * 0.32);
    this.tri(l, b, r, n); this.tri(r, b, l, n);
  }
  flush(m: HeroMesh, s: HeroSurface) { if (this.idx.length) m.use(s).raw(this.pos, this.nrm, this.uv, this.idx); }
}

function blob(m: HeroMesh, c: Vec3, r: number, ry: number, rng: Rng, seg: number) {
  const rows = Math.max(2, seg >> 1), pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i < seg; i++) {
    const v = (j / rows) * Math.PI, u = (i / seg) * Math.PI * 2, q = rng.range(0.75, 1.2);
    const n: Vec3 = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
    pos.push([c[0] + n[0] * r * q, c[1] + n[1] * ry * q, c[2] + n[2] * r * q]); nrm.push(n); uv.push([u * r, v * r]);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * seg + i, b = j * seg + ((i + 1) % seg), d = a + seg, e = b + seg;
    if (j > 0) idx.push(a, b, e);
    if (j < rows - 1) idx.push(a, e, d);
  }
  m.raw(pos, nrm, uv, idx);
}

const LEAVES = [M.leaf, M.leaf2, M.leaf3];
function clump(bs: Batch[], c: Vec3, r: number, count: number, len: number, rng: Rng) {
  for (let i = 0; i < count; i++) {
    const n = norm([rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)]), q = r * rng.range(0.45, 1.05);
    const p: Vec3 = [c[0] + n[0] * q, c[1] + n[1] * q * 0.7, c[2] + n[2] * q];
    const dir = norm([n[0] + rng.range(-0.6, 0.6), rng.range(-0.7, 0.4), n[2] + rng.range(-0.6, 0.6)]);
    bs[n[1] > 0.4 ? (rng.chance(0.6) ? 1 : 0) : n[1] < 0 ? 2 : 0].leaf(p, dir, len * rng.range(0.8, 1.3), norm(add(n, [0, 0.5, 0])), rng);
  }
}
const turned = (x: number, z: number, a: number): HeroFrame => frameOn([x, z], [x + Math.cos(a), z + Math.sin(a)]);

export function shrub(k: K, x: number, y: number, z: number, r: number) {
  const rng = new Rng(Math.round(x * 31 + z * 17) >>> 0);
  if (k.lod > 0) { blob(k.m.use(M.leaf), [x, y + r * 0.4, z], r, r * 0.7, rng, 6); return; }
  const v = rng.int(0, 2);
  const mod = k.m.module(`shrub${v}`, (q) => {
    const g = new Rng(50 + v), bs = LEAVES.map(() => new Batch());
    blob(q.use(M.leaf3), [0, 0.4, 0], 0.6, 0.45, g, 6);
    for (let i = 0; i < 4; i++) clump(bs, [g.range(-0.4, 0.4), g.range(0.35, 0.6), g.range(-0.4, 0.4)], 0.6, 44, 0.36, g);
    bs.forEach((b, i) => b.flush(q, LEAVES[i]));
  });
  k.m.place(mod, turned(x, z, rng.range(0, 6.28)), 0, y, 0, { scale: [r, r, r], surf: k.indoor ? { indoor: k.indoor } : undefined });
}

export function tree(k: K, x: number, y: number, z: number, h: number) {
  const m = k.m, rng = new Rng(Math.round(x * 13 - z * 29) >>> 0);
  if (k.lod > 0) {
    m.use(M.bark).cyl(x, z, 0.03 * h, y, y + h * 0.6, 4, 0.02 * h, false);
    blob(m.use(M.leaf), [x, y + h * 0.72, z], h * 0.28, h * 0.24, rng, 7); return;
  }
  const v = rng.int(0, 2), H0 = 5;
  const mod = m.module(`tree${v}`, (q) => {
    const g = new Rng(80 + v * 7), bs = LEAVES.map(() => new Batch());
    q.use(M.bark).cyl(0, 0, 0.13, 0, 2.6, 8, 0.08, false);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + g.range(0, 0.7), r = i === 6 ? 0.2 : g.range(0.8, 1.3);
      const s0: Vec3 = [0, g.range(1.7, 2.5), 0], e: Vec3 = [Math.cos(a) * r, i === 6 ? 4.5 : g.range(3.1, 4.1), Math.sin(a) * r];
      const mid: Vec3 = [e[0] * 0.5, (s0[1] + e[1]) / 2 + 0.2, e[2] * 0.5];
      beam(q.use(M.bark), s0, mid, 0.08, 4); beam(q, mid, e, 0.05, 3);
      for (let j = 0; j < 3; j++) {
        const c: Vec3 = [e[0] + g.range(-0.5, 0.5), e[1] + g.range(-0.2, 0.4), e[2] + g.range(-0.5, 0.5)];
        beam(q.use(M.bark), mid, c, 0.03, 3);
        clump(bs, c, 0.8, 80, 0.45, g);
      }
    }
    bs.forEach((b, i) => b.flush(q, LEAVES[i]));
  });
  const sc = h / H0;
  m.place(mod, turned(x, z, rng.range(0, 6.28)), 0, y, 0, { scale: [sc, sc, sc], surf: k.indoor ? { indoor: k.indoor } : undefined });
}

export function table(k: K, x: number, y: number, z: number, chairs = 3) {
  if (k.lod > 0) return;
  const mod = k.m.module(`table${chairs}`, (m) => {
    m.use(M.dark).cyl(0, 0, 0.04, 0, 0.72, 6, 0.04, false); m.cyl(0, 0, 0.25, 0, 0.03, 8);
    m.use(M.timber).cyl(0, 0, 0.45, 0.72, 0.76, 12);
    for (let i = 0; i < chairs; i++) {
      const a = (i / chairs) * Math.PI * 2, cx = Math.cos(a) * 0.75, cz = Math.sin(a) * 0.75;
      // +d of this frame points toward the table.
      const f = frameOn([cx + Math.sin(a) * 0.22, cz - Math.cos(a) * 0.22], [cx - Math.sin(a) * 0.22, cz + Math.cos(a) * 0.22]);
      m.use({ mat: 'fabric', tint: '#6d5a48' });
      m.box(f, 0, 0.42, -0.22, 0.44, 0.48, 0.22, 63);
      m.box(f, 0, 0.48, -0.23, 0.44, 0.86, -0.18, 31);
      m.use(M.dark);
      for (const [s, d] of [[0.03, -0.19], [0.41, -0.19], [0.03, 0.19], [0.41, 0.19]]) m.box(f, s - 0.015, 0, d - 0.015, s + 0.015, 0.42, d + 0.015, 15);
    }
  });
  k.m.place(mod, turned(x, z, x), 0, y, 0, { surf: k.indoor ? { indoor: k.indoor } : undefined });
}

/** Glazed double door in a frame. */
export function door(k: K, f: HeroFrame, s: number, y: number, d: number, w = 2.2, h = 2.7) {
  const m = k.m;
  if (k.lod > 0) return;
  m.use(M.steel);
  for (const q of [s - w / 2, s, s + w / 2]) m.box(f, q - 0.04, y, d - 0.05, q + 0.04, y + h, d + 0.05, 15);
  m.box(f, s - w / 2, y + h, d - 0.06, s + w / 2, y + h + 0.14, d + 0.06, 51);
  m.box(f, s - w / 2, y, d - 0.05, s + w / 2, y + 0.15, d + 0.05, 19);
  for (const q of [-0.15, 0.15]) m.box(f, s + q - 0.02, y + 0.8, d + 0.06, s + q + 0.02, y + 1.7, d + 0.1, 15);
}
/** Opaque coated glass: a spandrel that reflects like the vision glass beside it. Its faint night light keeps the mass readable. */
export const coated = (seed: number, tint: Hex = GLASS, reflect = REFL): HeroWindow => ({ room: 'dark', tint, lit: LOOK.sheen, kelvin: FIT.sheenK, reflect, seed, depth: 0.6, grade: grade() });

/** Everything emitted by `fn` is a modelled interior lit by baked lights. */
export function indoors(k: K, fn: () => void, level = 0.6) {
  const m = k.m, use = m.use.bind(m);
  k.indoor = level;
  m.use = (s) => { const v: HeroSurface = typeof s === 'string' ? { mat: s } : s; return use(v.mat === 'glass-clear' || v.indoor !== undefined ? v : { ...v, indoor: level }); };
  try { fn(); } finally { m.use = use; k.indoor = undefined; }
}

export const FIN = 13, LEDGE = 49;

/** Smooth round column, one face per facet so the baker lights each from outside. */
export function column(k: K, x: number, z: number, r: number, y0: number, y1: number, seg = 16) {
  const n = k.lod === 2 ? 5 : k.lod ? 8 : seg;
  const P = (i: number): [number, number] => { const a = (i / n) * Math.PI * 2; return [Math.cos(a), -Math.sin(a)]; };
  for (let i = 0; i < n; i++) {
    const a = P(i), b = P(i + 1), u0 = (i / n) * 6.283 * r, u1 = ((i + 1) / n) * 6.283 * r;
    k.m.raw([[x + a[0] * r, y0, z + a[1] * r], [x + a[0] * r, y1, z + a[1] * r], [x + b[0] * r, y0, z + b[1] * r], [x + b[0] * r, y1, z + b[1] * r]],
      [[a[0], 0, a[1]], [a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], 0, b[1]]], [[u0, y0], [u0, y1], [u1, y0], [u1, y1]], [0, 2, 3, 0, 3, 1]);
  }
}

/** Where the lines offset `d` from two consecutive frames meet. */
export function mitre(a: HeroFrame, b: HeroFrame, d: number): Vec2 {
  const p = xz(a, 0, d), q = xz(b, 0, d), den = a.t[0] * b.t[1] - a.t[1] * b.t[0];
  const t = ((q[0] - p[0]) * b.t[1] - (q[1] - p[1]) * b.t[0]) / den;
  return [p[0] + a.t[0] * t, p[1] + a.t[1] * t];
}
