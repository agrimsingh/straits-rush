import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { LOCAL, at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

/** OSM outlines. Tower: NW, SW, S, SE, E, N. */
export const TOWER: Vec2[] = [[-97, 279.5], [-88.1, 323.6], [-71.4, 320.2], [-64.8, 316.7], [-75.7, 279.3], [-80.4, 276.2]];
/** Podium: 0 Central Boulevard, 1 Marina View, 2-8 Marina View Link, 9 against One Raffles Quay. */
export const PODIUM: Vec2[] = [[-141.2, 288], [-68.9, 336.6], [-39.9, 312.5], [-43.7, 299.3], [-64.8, 316.7], [-75.7, 279.3], [-94.8, 266.5], [-102.1, 252], [-105, 240.2], [-103.4, 231.9]];

export const frames = (ring: Vec2[]): HeroFrame[] => ring.map((a, i) => frameOn(a, ring[(i + 1) % ring.length]));
export const xz = (f: HeroFrame, s: number, d = 0): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
export const loc = (f: HeroFrame, p: Vec2): Vec2 => { const x = p[0] - f.o[0], z = p[1] - f.o[1]; return [x * f.t[0] + z * f.t[1], x * f.n[0] + z * f.n[1]]; };

export const PE = frames(PODIUM);
/** Central Boulevard frame (s toward the south-east, d toward the road) and Marina View frame. */
export const A = PE[0], B = PE[1];
/** Tower frame along the west face: s runs south, negative d runs east. Shifted back so the podium passes in front of its corner. */
export const W: HeroFrame = (() => { const f = frameOn(TOWER[0], TOWER[1]); return { ...f, o: xz(f, -1.2, -1.6) }; })();
export const w = (s: number, e: number): Vec2 => xz(W, s, -e);
export const a = (s: number, d: number): Vec2 => xz(A, s, d);
export const b = (s: number, d: number): Vec2 => xz(B, s, d);
/** Lobby front on Marina View: s runs away from Central Boulevard, d toward the street. */
export const KF = frameOn(a(81, 0), a(90, -45));
export const kf = (s: number, d = 0): Vec2 => xz(KF, s, d);

/** Heights above ground. Row 0 is storey 7; the sky gardens are storeys 27 and 46. */
export const H = { gf: 5.2, screen: 18.6, deck: 21.6, base: 24.6, floor: 3.2, rows: 60, low: 57, sky1: 20, sky2: 39, apex: 225.6 };
/** The three penthouse levels above the lower roof. */
const UPPER = [4.9, 3.5, 4.9];
export const rowY = (r: number) => H.base + Math.min(r, H.low) * H.floor + UPPER.slice(0, Math.max(0, r - H.low)).reduce((t, v) => t + v, 0);
export const rowH = (r: number) => rowY(r + 1) - rowY(r);

export const GLASS: Hex = '#2a7098', WALL: Hex = '#30566e', REFL = 0.8;
export const M: Record<string, HeroSurface> = {
  mullion: { mat: 'panel', tint: '#3a4650', wear: 0, rough: 0.45 },
  slab: { mat: 'panel', tint: '#8a8c8c', wear: 0.1, rough: 0.7 },
  slabEdge: { mat: 'panel', tint: '#8e979c', wear: 0.05, rough: 0.5 },
  party: { mat: 'panel', tint: '#b8b8b4', wear: 0.05, rough: 0.7 },
  alu: { mat: 'panel', tint: '#b3b8bc', wear: 0.05 },
  aluGrey: { mat: 'panel', tint: '#8b9096', wear: 0.05 },
  aluDark: { mat: 'panel', tint: '#4c5258', wear: 0.05 },
  louvre: { mat: 'louvre', tint: '#6f757b' },
  shadow: { mat: 'steel-dark', tint: '#26292e', ao: 0.7 },
  steel: { mat: 'steel-brushed', tint: '#b8bcc0' },
  column: { mat: 'panel', tint: '#b4b7ba', wear: 0, rough: 0.5, metal: 0.15 },
  dark: { mat: 'steel-dark', tint: '#3a3d42' },
  clear: { mat: 'glass-clear' },
  stone: { mat: 'limestone', tint: '#b0aca6', scale: 2, detail: 0.4, wear: 0.12, age: 0.15 },
  stone2: { mat: 'limestone', tint: '#a9a59f', scale: 2, detail: 0.4, wear: 0.12, age: 0.15 },
  granite: { mat: 'granite', tint: '#9c9b98', detail: 0.6 },
  graniteDark: { mat: 'granite-polished', tint: '#3e3f43' },
  wallDark: { mat: 'granite', tint: '#4c4a49', detail: 0.6 },
  paving: { mat: 'paving', tint: '#a29f98' },
  roof: { mat: 'roof', tint: '#8a8a88' },
  concrete: { mat: 'concrete', tint: '#9c9a95', wear: 0.3 },
  leaf: { mat: 'foliage', tint: '#465e34' },
  leaf2: { mat: 'foliage', tint: '#5d703e' },
  leaf3: { mat: 'foliage', tint: '#2c3f24' },
  bark: { mat: 'timber', tint: '#5a4a3c' },
  timber: { mat: 'timber', tint: '#8a6c52' },
  walnut: { mat: 'timber', tint: '#6a4a32' },
  travertine: { mat: 'limestone', tint: '#cbb894', scale: 2 },
  marble: { mat: 'marble', tint: '#d8d6d0', scale: 2.5 },
  plaster: { mat: 'plaster', tint: '#cfcbc4' },
  water: { mat: 'panel', tint: '#2c6e70', rough: 0.1, metal: 0.1, wear: 0, glow: 0.1, glowColor: '#6cc4d8' },
  lamp: { mat: 'emissive', tint: '#f2ece2', glow: 1.4, glowColor: '#ffdcae', indoor: 0.6 },
  lampOut: { mat: 'emissive', tint: '#b8b4ac', glow: 0.8, glowColor: '#ffe2c0' },
};

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number; rng: Rng; indoor?: number }
export const kit = (c: HeroCtx, seed: number): K => ({ m: c.m, lod: c.lod, g: c.b[0].groundY, rng: new Rng(seed) });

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
    for (let i = 0; i < 4; i++) clump(bs, [g.range(-0.4, 0.4), g.range(0.35, 0.6), g.range(-0.4, 0.4)], 0.6, 22, 0.4, g);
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
    for (let i = 0; i < 6; i++) {
      const a = (i / 5) * Math.PI * 2 + g.range(0, 0.7), r = i === 5 ? 0.2 : g.range(0.8, 1.3);
      const s0: Vec3 = [0, g.range(1.7, 2.5), 0], e: Vec3 = [Math.cos(a) * r, i === 5 ? 4.5 : g.range(3.1, 4.1), Math.sin(a) * r];
      const mid: Vec3 = [e[0] * 0.5, (s0[1] + e[1]) / 2 + 0.2, e[2] * 0.5];
      beam(q.use(M.bark), s0, mid, 0.08, 4); beam(q, mid, e, 0.05, 3);
      for (let j = 0; j < 2; j++) {
        const c: Vec3 = [e[0] + g.range(-0.5, 0.5), e[1] + g.range(-0.2, 0.4), e[2] + g.range(-0.5, 0.5)];
        if (!j) beam(q.use(M.bark), mid, c, 0.03, 3);
        clump(bs, c, 0.75, 26, 0.56, g);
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
/** Opaque coated glass: a spandrel or balustrade that reflects like the vision glass beside it. */
export const coated = (seed: number, tint: Hex = GLASS, reflect = REFL): HeroWindow => ({ room: 'dark', tint, lit: 0, reflect, seed, depth: 0.6 });

/** Everything emitted by `fn` is a modelled interior lit by baked lights. */
export function indoors(k: K, fn: () => void, level = 1) {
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

/** Where the line offset `da` from frame p meets the line offset `db` from frame q. */
export function meet(p: HeroFrame, da: number, q: HeroFrame, db: number): Vec2 {
  const u = xz(p, 0, da), v = xz(q, 0, db), den = p.t[0] * q.t[1] - p.t[1] * q.t[0];
  const t = ((v[0] - u[0]) * q.t[1] - (v[1] - u[1]) * q.t[0]) / den;
  return [u[0] + p.t[0] * t, u[1] + p.t[1] * t];
}
/** Vertical quad between two plan points, facing right of travel. */
export function side(m: HeroMesh, p: Vec2, q: Vec2, y0: number, y1: number) { m.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]); }
export const v3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];

/** Clipped hedge along a polyline, softened with leaf cards at LOD0. */
export function hedge(k: K, p: Vec2, q: Vec2, y: number, h = 0.9, wd = 0.9) {
  const m = k.m, f = frameOn(p, q);
  if (k.lod === 2) { m.use(M.leaf).box(f, 0, y, -wd / 2, f.len, y + h, wd / 2, 19); return; }
  if (k.lod === 1) { m.use(M.leaf).box(f, 0, y, -wd / 2, f.len, y + h, wd / 2, 31); return; }
  const L = 3, n = Math.max(1, Math.round(f.len / L));
  const mod = m.module(`hedge${h}${wd}`, (o) => {
    const g = new Rng(7), bs = LEAVES.map(() => new Batch());
    o.use(M.leaf3).box(LOCAL, 0, 0, -wd / 2 + 0.12, L, h - 0.12, wd / 2 - 0.12, 19);
    for (let i = 0; i < 70; i++) {
      const s = g.range(0, L), u = g.range(-1, 1), top = Math.abs(u) < 0.6;
      const nrm: Vec3 = top ? norm([0, 1, u]) : norm([0, 0.3, Math.sign(u)]);
      const c: Vec3 = top ? [s, h - 0.08, (u / 0.6) * wd / 2] : [s, g.range(0.1, h), Math.sign(u) * (wd / 2 - 0.08)];
      bs[top ? (g.chance(0.5) ? 1 : 0) : g.chance(0.5) ? 0 : 2].leaf(c, norm([g.range(-1, 1), g.range(-0.5, 0.8), g.range(-1, 1)]), 0.42, nrm, g);
    }
    bs.forEach((bb, i) => bb.flush(o, LEAVES[i]));
  });
  for (let i = 0; i < n; i++) m.place(mod, f, (i * f.len) / n, y, 0, { scale: [f.len / n / L, 1, 1] });
}

/** Sun lounger with its head toward -d. */
export function lounger(k: K, f: HeroFrame, s: number, y: number, d: number) {
  if (k.lod) return;
  const mod = k.m.module('lounger', (o) => {
    o.use(M.dark).box(LOCAL, -0.35, 0.15, -0.9, 0.35, 0.25, 1, 29);
    o.use({ mat: 'fabric', tint: '#6e6a64' }).box(LOCAL, -0.32, 0.25, -0.3, 0.32, 0.33, 0.98, 29);
    face(o, [[-0.32, 0.33, -0.3], [0.32, 0.33, -0.3], [0.32, 0.8, -0.9], [-0.32, 0.8, -0.9]], [0, 1, 1]);
    face(o.use(M.dark), [[-0.32, 0.25, -0.3], [0.32, 0.25, -0.3], [0.32, 0.75, -0.92], [-0.32, 0.75, -0.92]], [0, -1, -1]);
  });
  k.m.place(mod, f, s, y, d);
}

/** Box whose front vertical edges are chamfered at LOD0. */
export function soft(k: K, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.04, sides = 13) {
  const m = k.m;
  if (k.lod) { m.box(f, s0, h0, d0, s1, h1, d1, sides); return; }
  m.box(f, s0 + c, h0, d0, s1 - c, h1, d1, sides & 51);
  m.box(f, s0, h0, d0, s1, h1, d1 - c, sides & 12);
  m.quad(at(f, s0, h0, d1 - c), at(f, s0 + c, h0, d1), at(f, s0 + c, h1, d1), at(f, s0, h1, d1 - c));
  m.quad(at(f, s1 - c, h0, d1), at(f, s1, h0, d1 - c), at(f, s1, h1, d1 - c), at(f, s1 - c, h1, d1));
}
