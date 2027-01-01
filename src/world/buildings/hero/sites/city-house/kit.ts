// Shared geometry helpers, materials and fittings for City House.
// Everything is authored with y = 0 at ground level; `lift` raises the result onto the terrain.
import { at, frameOn, LOCAL, SIDES } from '../../api';
import type { HeroFrame, HeroMesh, HeroModule, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { bbox, clipRing, signedArea, triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { add3, back, beam, cross3, dot3, extrude, face, facePoly, flat, hash, louvres, norm3, Path, post, side, sub3, tube } from '../cq21/kit';
import type { Lod } from '../cq21/kit';

export { cross3, dot3, at, frameOn, LOCAL, SIDES, add3, back, beam, extrude, face, facePoly, flat, hash, louvres, Path, post, side, sub3, tube, norm3 };
export type { Hex, Lod, HeroFrame, HeroMesh, HeroModule, HeroSurface, HeroWindow, Vec2, Vec3 };

export const BOX = SIDES.outer | SIDES.bottom;
export const ALL = SIDES.all;
export const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];

export function lift(m: HeroMesh, g: number) {
  for (let i = 1; i < m.pos.length; i += 3) m.pos[i] += g;
  const up = (p: Vec3): Vec3 => [p[0], p[1] + g, p[2]];
  for (const i of m.instances) i.o = up(i.o);
  // only fixtures marked live reach the street; the rest sit under roofs
  m.lights = m.lights.map((l) => ({ ...l, pos: up(l.pos), spill: !!l.live }));
  m.surfs = m.surfs.map((s) => (s.wash ? { ...s, wash: [s.wash[0] + g, s.wash[1]] as [number, number] } : s));
  m.signs = m.signs.map((s) => ({ ...s, quad: s.quad.map(up) as [Vec3, Vec3, Vec3, Vec3] }));
}

// ---------- materials ----------
export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const I = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.8, wear: 0.05, ...o });
/** Painted or coated finish that still takes a little grime. */
export const C = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, rough: 0.55, wear: 0.12, detail: 0.6, ...o });
/** Surfaces deep under a canopy: a partial enclosure value stands in for bounced daylight. */
export const shade = (s: HeroSurface, k = 0.35): HeroSurface => ({ ...s, indoor: k });
export const E = (color: Hex, glow: number, tint: Hex = color, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor: color, ...o });

export const M = {
  steel: S('steel-brushed', '#9a9c9a', { rough: 0.38, wear: 0.12 }),
  alu: S('aluminium', '#a6a8a6', { rough: 0.48, wear: 0.15 }),
  dark: C('#34363a', { rough: 0.52, metal: 0.2 }),
  black: C('#222224', { rough: 0.55 }),
  void: C('#171615', { rough: 0.9, ao: 0.5 }),
  glass: S('glass-clear', '#9aa8a6'),
  granite: S('granite', '#8e8c88', { rough: 0.6 }),
  roof: S('roof', '#85857f', { wear: 0.35 }),
  plant: S('paint', '#a4a6a2', { wear: 0.3 }),
  plantDark: S('paint', '#6d7072', { wear: 0.3 }),
  louvre: S('louvre', '#6c7072'),
  door: C('#cfc8b8', { rough: 0.5 }),
  leaf: [S('foliage', '#4e6a34', { scale: 0.4 }), S('foliage', '#5f7a3e', { scale: 0.4 }), S('foliage', '#415c2e', { scale: 0.4 })],
  leafCore: S('foliage', '#3a5229', { scale: 0.5 }),
  lamp: E('#ffdcae', 1.6, '#e6e0d4'),
  inWhite: I('plaster', '#e2ded6'),
  inCeil: I('plaster', '#d8d4cc'),
  inFloor: I('marble', '#cdbfa8'),
  inTimber: I('timber', '#a87c54'),
  inDark: I('steel-dark', '#3a3c3e'),
  inSteel: I('steel-brushed', '#c0c4c4'),
  inSoft: E('#ffcf90', 0.8, '#ffe9cc', { indoor: 0.8 }),
};

/** Horizontal cap cut into a grid, which bakes into far fewer triangles than long slivers. */
export function tiledCap(m: HeroMesh, ring: Vec2[], y: number, cell: number, down = false, skip?: (x: number, z: number) => boolean) {
  const t = triangulate(ring), [x0, z0] = bbox(ring);
  const cells = new Map<number, Vec2[][]>();
  for (let k = 0; k < t.idx.length; k += 3) {
    const tri = [t.pts[t.idx[k]], t.pts[t.idx[k + 1]], t.pts[t.idx[k + 2]]], [a, b, c, d] = bbox(tri);
    for (let i = Math.floor((a - x0) / cell); x0 + i * cell < c; i++) {
      const col = clipRing(clipRing(tri, x0 + i * cell, 0, 1, 0), x0 + (i + 1) * cell, 0, -1, 0);
      if (col.length < 3) continue;
      for (let j = Math.floor((b - z0) / cell); z0 + j * cell < d; j++) {
        const q = clipRing(clipRing(col, 0, z0 + j * cell, 0, 1), 0, z0 + (j + 1) * cell, 0, -1);
        if (q.length < 3) continue;
        const key = i * 1000 + j, l = cells.get(key); if (l) l.push(q); else cells.set(key, [q]);
      }
    }
  }
  const n: Vec3 = down ? DOWN : UP, pos: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], seen = new Map<string, number>();
  const v = (p: Vec2) => {
    const key = `${Math.round(p[0] * 200)},${Math.round(p[1] * 200)}`;
    let r = seen.get(key); if (r === undefined) { r = pos.length; seen.set(key, r); pos.push([p[0], y, p[1]]); uv.push([p[0], p[1]]); }
    return r;
  };
  const add = (q: Vec2[]) => {
    const s = signedArea(q); if (Math.abs(s) < 1e-4) return;
    const o = (s > 0) !== down ? q : q.slice().reverse(), b = v(o[0]);
    for (let i = 1; i + 1 < o.length; i++) { const c = v(o[i]), d = v(o[i + 1]); if (b !== c && c !== d && b !== d) idx.push(b, c, d); }
  };
  for (const [key, l] of cells) {
    const x = x0 + Math.floor(key / 1000) * cell, z = z0 + (key % 1000) * cell;
    if (skip?.(x + cell / 2, z + cell / 2)) continue;
    const area = l.reduce((s, q) => s + Math.abs(signedArea(q)), 0);
    if (area > cell * cell - 0.01) add([[x, z], [x + cell, z], [x + cell, z + cell], [x, z + cell]]);
    else l.forEach(add);
  }
  if (idx.length) m.raw(pos, pos.map(() => n), uv, idx);
}

// ---------- frames ----------
export const out3 = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const tan3 = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];
/** Frame at (x, z) whose outward normal points along (nx, nz). */
export function facing(x: number, z: number, nx: number, nz: number): HeroFrame {
  const l = Math.hypot(nx, nz) || 1, n: Vec2 = [nx / l, nz / l];
  return { o: [x, z], t: [n[1], -n[0]], n, len: 1 };
}
export const turned = (x: number, z: number, a: number) => facing(x, z, Math.cos(a), Math.sin(a));
/** Sub-frame with its origin at (s, d) of f, turned by `a` radians. */
export function sub(f: HeroFrame, s: number, d: number, a = 0): HeroFrame {
  const p = at(f, s, 0, d), c = Math.cos(a), k = Math.sin(a);
  return facing(p[0], p[2], f.n[0] * c + f.t[0] * k, f.n[1] * c + f.t[1] * k);
}

export function disc(m: HeroMesh, c: Vec3, r: number, seg = 8, down = false) {
  const p: Vec3[] = [];
  for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; p.push([c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]); }
  facePoly(m, p, down ? DOWN : UP);
}
export function downlight(m: HeroMesh, p: Vec3, r = 0.1, s: HeroSurface = M.lamp) { m.use(s); disc(m, [p[0], p[1] - 0.02, p[2]], r, 6, true); }

/** Flat shape in a facade plane with a little thickness. Points are (s, h), convex. */
export function plate(m: HeroMesh, f: HeroFrame, pts: Vec2[], d0: number, d1: number) {
  facePoly(m, pts.map(([s, h]) => at(f, s, h, d1)), out3(f));
  if (d1 - d0 < 0.005) return;
  const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ms = (a[0] + b[0]) / 2 - c[0], mh = (a[1] + b[1]) / 2 - c[1];
    face(m, at(f, a[0], a[1], d0), at(f, b[0], b[1], d0), at(f, b[0], b[1], d1), at(f, a[0], a[1], d1), [f.t[0] * ms, mh, f.t[1] * ms]);
  }
}
export const circle = (s: number, h: number, r: number, n = 12): Vec2[] => Array.from({ length: n }, (_, i) => [s + Math.cos((i / n) * 6.2832) * r, h + Math.sin((i / n) * 6.2832) * r]);

/** Wall rectangle with rectangular holes [s0, h0, s1, h1]. */
export function holed(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: number[][]) {
  const hs = holes.filter((o) => o[2] > s0 && o[0] < s1 && o[3] > h0 && o[1] < h1);
  if (!hs.length) { m.rect(f, s0, h0, s1, h1, d); return; }
  const ys = [...new Set([h0, h1, ...hs.flatMap((o) => [o[1], o[3]]).filter((y) => y > h0 && y < h1)])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const mid = (ys[i] + ys[i + 1]) / 2;
    let x = s0;
    for (const o of hs.filter((q) => q[1] < mid && q[3] > mid).sort((a, b) => a[0] - b[0])) { if (o[0] > x) m.rect(f, x, ys[i], o[0], ys[i + 1], d); x = Math.max(x, o[2]); }
    if (x < s1) m.rect(f, x, ys[i], s1, ys[i + 1], d);
  }
}

// ---------- planting ----------
/** Double-sided leaf with an outward-biased normal. */
function leafQuad(pos: Vec3[], nrm: Vec3[], uv: Vec2[], idx: number[], q: Vec3[], n: Vec3, both: boolean, u: number) {
  const b = pos.length, g = dot3(cross3(sub3(q[1], q[0]), sub3(q[3], q[0])), n) >= 0;
  for (let i = 0; i < 4; i++) { pos.push(q[i]); nrm.push(n); uv.push([u + (i & 1) * 0.3, u * 0.7 + (i >> 1) * 0.3]); }
  if (g || both) idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  if (!g || both) idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
}

/** Leafy mass: a low core with scattered leaves. */
export function bush(m: HeroMesh, c: Vec3, rx: number, ry: number, rz: number, n: number, seed: number, mats: HeroSurface[] = M.leaf, core: HeroSurface | null = M.leafCore, size = 0.22) {
  if (core) {
    m.use(core);
    const seg = 6, rows = 3, pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
      const th = (i / rows) * Math.PI * 0.85, ph = (k / seg) * 6.2832, j = 0.7 + hash(seed, i, k % seg) * 0.2;
      const o: Vec3 = [Math.sin(th) * Math.cos(ph), Math.cos(th), -Math.sin(th) * Math.sin(ph)];
      pos.push([c[0] + o[0] * rx * j, c[1] + o[1] * ry * j, c[2] + o[2] * rz * j]); nrm.push(o); uv.push([k * rx, i * ry]);
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    m.raw(pos, nrm, uv, idx);
  }
  mats.forEach((mat, g) => {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = g; i < n; i += mats.length) {
      const y = -0.5 + hash(seed, i, 1) * 1.5, a = hash(seed, i, 2) * 6.2832, q = Math.sqrt(1 - y * y), dep = 0.75 + hash(seed, i, 3) * 0.35;
      const o: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q], p: Vec3 = [c[0] + o[0] * rx * dep, c[1] + o[1] * ry * dep, c[2] + o[2] * rz * dep];
      const t = norm3([o[0] + hash(seed, i, 4) * 2 - 1, o[1] + hash(seed, i, 5) * 1.4 - 0.9, o[2] + hash(seed, i, 6) * 2 - 1]), w = norm3(cross3(o, t));
      const L = size * (0.7 + hash(seed, i, 7) * 0.6), mid = add3(p, t, L * 0.5);
      leafQuad(pos, nrm, uv, idx, [p, add3(mid, w, L * 0.35), add3(p, t, L), add3(mid, w, -L * 0.35)], norm3([o[0], o[1] + 0.5, o[2]]), !core, hash(seed, i, 8) * 4);
    }
    if (idx.length) m.use(mat).raw(pos, nrm, uv, idx);
  });
}

/** Rosette of arching strap or paddle leaves. */
export function rosette(m: HeroMesh, c: Vec3, r: number, h: number, n: number, seed: number, w = 0.07, mats: HeroSurface[] = M.leaf) {
  mats.forEach((mat, g) => {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = g; i < n; i += mats.length) {
      const a = i * 2.4 + hash(seed, i) * 0.7, L = r * (0.55 + 0.6 * hash(seed, i, 1)), H = h * (0.6 + 0.6 * hash(seed, i, 2));
      const d: Vec3 = [Math.cos(a), 0, Math.sin(a)], s: Vec3 = [-d[2] * w, 0, d[0] * w];
      const b = add3(c, d, r * 0.15), mid = add3(add3(b, d, L * 0.5), UP, H), tip = add3(add3(b, d, L), UP, H * 0.75), nn = norm3([d[0] * 0.5, 1, d[2] * 0.5]);
      leafQuad(pos, nrm, uv, idx, [b, add3(mid, s, 1), tip, add3(mid, s, -1)], nn, true, i * 0.37);
    }
    if (idx.length) m.use(mat).raw(pos, nrm, uv, idx);
  });
}

// ---------- fittings ----------
/** Glazed screen with mullions and transoms. */
export function glaze(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, o: { pitch?: number; rows?: number[]; frame?: HeroSurface; glass?: HeroSurface; w?: number; dep?: number } = {}) {
  const n = Math.max(1, Math.round((s1 - s0) / (o.pitch ?? 1.6))), w = (s1 - s0) / n, bw = (o.w ?? 0.07) / 2, dep = o.dep ?? 0.07;
  m.use(o.glass ?? M.glass); m.rect(f, s0, h0, s1, h1, d);
  m.use(o.frame ?? M.dark);
  for (let i = 0; i <= n; i++) m.box(f, s0 + i * w - bw, h0, d - dep, s0 + i * w + bw, h1, d + dep, 15);
  for (const r of o.rows ?? [h0 + 2.8]) if (r < h1 - 0.1) m.box(f, s0, r - bw, d - dep * 0.8, s1, r + bw, d + dep * 0.8, 51);
  m.box(f, s0, h0, d - dep, s1, h0 + 0.1, d + dep, 19);
  m.box(f, s0, h1 - 0.12, d - dep, s1, h1, d + dep, 35);
}

/** Pair of glass doors centred on c. */
export function doors(m: HeroMesh, f: HeroFrame, c: number, y: number, d: number, w = 2.2, h = 2.6, frame: HeroSurface = M.dark, glass: HeroSurface = M.glass) {
  m.use(frame);
  for (const k of [-1, 1]) m.box(f, c + k * (w / 2 + 0.05) - 0.05, y, d - 0.08, c + k * (w / 2 + 0.05) + 0.05, y + h, d + 0.08, 15);
  m.box(f, c - w / 2 - 0.1, y + h, d - 0.1, c + w / 2 + 0.1, y + h + 0.2, d + 0.1, ALL);
  for (const k of [-1, 1]) {
    const a = k < 0 ? c - w / 2 : c + 0.01, b = k < 0 ? c - 0.01 : c + w / 2;
    m.use(glass); m.rect(f, a, y + 0.1, b, y + h - 0.08, d);
    m.use(frame);
    m.box(f, a, y, d - 0.03, b, y + 0.1, d + 0.03, 19); m.box(f, a, y + h - 0.08, d - 0.03, b, y + h, d + 0.03, 35);
    m.box(f, c + k * 0.03 - 0.02, y, d - 0.03, c + k * 0.03 + 0.02, y + h, d + 0.03, 15);
    m.use(M.steel);
    const x = c + k * 0.14;
    tube(m, at(f, x, y + 0.7, d + 0.1), at(f, x, y + 1.8, d + 0.1), 0.018, 5);
    for (const hh of [0.85, 1.65]) beam(m, at(f, x, y + hh, d), at(f, x, y + hh, d + 0.1), 0.02);
  }
}

/** Glazed screen with doors let into it. */
export function frontage(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, doorAt: number[], o: Parameters<typeof glaze>[7] & { dw?: number; dh?: number } = {}) {
  const dw = o.dw ?? 2.2, dh = o.dh ?? 2.6;
  let x = s0;
  for (const c of doorAt) {
    const a = c - dw / 2 - 0.1, b = c + dw / 2 + 0.1;
    if (a - x > 0.2) glaze(m, f, x, a, h0, h1, d, o);
    doors(m, f, c, h0, d, dw, dh, o.frame ?? M.dark, o.glass ?? M.glass);
    m.use(o.glass ?? M.glass); m.rect(f, a, h0 + dh + 0.2, b, h1, d);
    m.use(o.frame ?? M.dark); m.box(f, a, h1 - 0.12, d - 0.07, b, h1, d + 0.07, 35);
    for (const r of o.rows ?? []) if (r > h0 + dh + 0.4 && r < h1 - 0.1) m.box(f, a, r - 0.035, d - 0.05, b, r + 0.035, d + 0.05, 51);
    x = b;
  }
  if (s1 - x > 0.2) glaze(m, f, x, s1, h0, h1, d, o);
}

export function farGlass(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, w: HeroWindow) {
  m.pane(f, s0, h0, s1, h1, d, { tint: '#6f8288', depth: 8, ...w });
}

/** Interior shell behind an opening. */
export function room(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d0: number, d1: number, floor = M.inFloor, wall = M.inWhite, ceil = M.inCeil) {
  m.use(floor); flat(m, f, s0, s1, d0, d1, h0);
  m.use(ceil); flat(m, f, s0, s1, d0, d1, h1, true);
  m.use(wall); m.rect(f, s0, h0, s1, h1, d0); side(m, f, s0, h0, h1, d0, d1, 1); side(m, f, s1, h0, h1, d0, d1, -1);
}

export function rail(m: HeroMesh, a: Vec3, b: Vec3, hgt = 0.95, mat: HeroSurface = M.steel, mid = true) {
  m.use(mat);
  const up = (p: Vec3, k: number): Vec3 => [p[0], p[1] + k, p[2]];
  beam(m, up(a, hgt), up(b, hgt), 0.05);
  if (mid) beam(m, up(a, hgt * 0.65), up(b, hgt * 0.65), 0.035);
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.6));
  for (let i = 0; i <= n; i++) { const p = add3(a, sub3(b, a), i / n); beam(m, p, up(p, hgt), 0.04); }
}

export function steps(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d: number, y0: number, y1: number, n: number, tread = 0.34, mat: HeroSurface = M.granite) {
  const r = (y1 - y0) / n;
  m.use(mat);
  for (let i = 0; i < n; i++) m.box(f, s0, y0, d - n * tread, s1, y0 + (i + 1) * r, d - i * tread, 29);
  return d - n * tread;
}

// ---------- modules ----------
export function cafeModule(m: HeroMesh, key: string, top: HeroSurface, seat: HeroSurface, leg: HeroSurface): HeroModule {
  return m.module(key, (q) => {
    q.use(leg); q.cyl(0, 0, 0.04, 0, 0.72, 4, 0.04, false); disc(q, [0, 0.03, 0], 0.25, 6);
    q.use(top); q.cyl(0, 0, 0.45, 0.72, 0.76, 10);
    for (let i = 0; i < 3; i++) {
      const g = turned(0, 0, i * 2.094 + 0.4);
      q.use(seat); q.box(g, -0.22, 0.4, 0.5, 0.22, 0.46, 0.92, 31); q.box(g, -0.22, 0.46, 0.88, 0.22, 0.88, 0.93, 19);
      q.use(leg); for (const s of [-0.2, 0.17]) for (const d of [0.53, 0.87]) q.box(g, s, 0, d, s + 0.03, 0.4, d + 0.03, 5);
    }
  });
}
export function potModule(m: HeroMesh): HeroModule {
  return m.module('pot', (q) => {
    q.use(I('concrete', '#d8d4cc')); q.cyl(0, 0, 0.28, 0, 0.6, 10, 0.36);
    const L = [I('foliage', '#5a8440', { scale: 0.4, ao: 2 }), I('foliage', '#6e9448', { scale: 0.4, ao: 2 })];
    rosette(q, [0, 0.58, 0], 0.7, 0.8, 12, 3, 0.12, L);
    bush(q, [0, 1.3, 0], 0.5, 0.55, 0.5, 30, 4, L, I('foliage', '#4a8034', { ao: 2 }), 0.25);
  });
}

/** Abstract painting or poster filling a rectangle: layered, overlapping strokes over a ground colour. */
export function artwork(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, seed: number, pal: string[], mat: (c: string) => HeroSurface, detail = 1) {
  const w = s1 - s0, h = h1 - h0, c = (i: number) => mat(pal[i % pal.length]);
  m.use(c(0)); m.rect(f, s0, h0, s1, h1, d);
  const kind = seed % 3;
  const cl = (p: Vec2): Vec2 => [Math.min(s1, Math.max(s0, p[0])), Math.min(h1, Math.max(h0, p[1]))];
  const blob = (x: number, y: number, rx: number, ry: number, z: number, sd: number, n = 9) =>
    plate(m, f, Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, r = 0.8 + hash(sd, i, seed) * 0.3; return cl([s0 + (x + Math.cos(a) * rx * r) * w, h0 + (y + Math.sin(a) * ry * r) * h]); }), d + z, d + z);
  if (kind === 0) {
    // landscape bands
    for (let i = 0; i < 5; i++) {
      const y = h0 + h * (0.12 + i * 0.13), amp = h * 0.06, z = d + 0.04 - i * 0.006, N = detail ? 8 : 4;
      m.use(c(i + 1));
      const pts: Vec2[] = [];
      for (let k = 0; k <= N; k++) pts.push([s0 + (w * k) / N, y + Math.sin(k * 1.1 + seed + i * 2) * amp + (hash(seed, i, k) - 0.5) * amp]);
      for (let k = 0; k < N; k++) face(m, at(f, pts[k][0], h0, z), at(f, pts[k + 1][0], h0, z), at(f, pts[k + 1][0], pts[k + 1][1], z), at(f, pts[k][0], pts[k][1], z), out3(f));
    }
    m.use(c(4)); plate(m, f, circle(s0 + w * 0.7, h0 + h * 0.84, Math.min(w, h) * 0.08, 10), d + 0.005, d + 0.005);
  } else if (kind === 1) {
    // still life
    m.use(c(1)); m.rect(f, s0, h0, s1, h0 + h * 0.38, d + 0.005);
    const items = [[0.3, 0.42, 0.2, 0.17, 2], [0.62, 0.5, 0.22, 0.24, 3], [0.48, 0.3, 0.16, 0.13, 4], [0.8, 0.32, 0.12, 0.1, 2], [0.66, 0.8, 0.1, 0.08, 4]];
    items.forEach(([x, y, rx, ry, k], i) => { m.use(c(k)); blob(x + (hash(seed, i) - 0.5) * 0.08, y, rx, ry, 0.01 + i * 0.005, i); });
  } else {
    const n = detail ? 16 : 6;
    for (let i = 0; i < n; i++) {
      m.use(c(i + 1));
      const r = 0.08 + hash(seed, i, 3) * 0.2;
      blob(0.1 + hash(seed, i, 1) * 0.8, 0.1 + hash(seed, i, 2) * 0.8, r, r * (0.6 + hash(seed, i, 4)), 0.004 + i * 0.003, i, detail ? 8 : 6);
    }
  }
}

/** Smooth closed or open lathe around a vertical axis; profile is [radius, height] from bottom to top. */
export function lathe(m: HeroMesh, c: Vec3, prof: Vec2[], seg = 8, wobble = 0, seed = 0) {
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  prof.forEach(([r, h], i) => {
    const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dr = b[0] - a[0], dh = b[1] - a[1];
    for (let k = 0; k <= seg; k++) {
      const g = (k / seg) * 6.2832, cx = Math.cos(g), cz = -Math.sin(g), rr = r * (1 + (hash(seed, i, k % seg) - 0.5) * wobble);
      pos.push([c[0] + cx * rr, c[1] + h, c[2] + cz * rr]); nrm.push(norm3([cx * dh, -dr, cz * dh])); uv.push([g * 0.5, h]);
    }
  });
  for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  m.raw(pos, nrm, uv, idx);
}

// ---------- street grid ----------
/** Local grid: u runs along `north`, v a quarter turn from it. */
export function grid(o: Vec2, north: Vec2) {
  const l = Math.hypot(north[0], north[1]), U: Vec2 = [north[0] / l, north[1] / l], V: Vec2 = [-U[1], U[0]];
  const P = (u: number, v: number): Vec2 => [o[0] + U[0] * u + V[0] * v, o[1] + U[1] * u + V[1] * v];
  return {
    P,
    W: (u: number, h: number, v: number): Vec3 => { const p = P(u, v); return [p[0], h, p[1]]; },
    /** Frame from (u0, v0) to (u1, v1); the outside is on the right of travel seen from above. */
    F: (u0: number, v0: number, u1: number, v1: number) => frameOn(P(u0, v0), P(u1, v1)),
    ring: (pts: Vec2[]) => pts.map(([u, v]) => P(u, v)),
    rect: (u0: number, v0: number, u1: number, v1: number): Vec2[] => [P(u0, v0), P(u0, v1), P(u1, v1), P(u1, v0)],
  };
}
export type Grid = ReturnType<typeof grid>;

// ---------- occupancy ----------
const KELVIN = [3000, 3400, 3800, 4200, 2800, 4800, 3600, 5300, 3200];
/** One tenant zone of a floor. `occ` is the share of the floor that stays lit; lit zones cluster at one end. */
export function tenant(seed: number, fl: number, zone: number, zones: number, occ: number, tint: Hex, o: Partial<HeroWindow> = {}): HeroWindow {
  const flip = hash(seed, fl, 7) < 0.5, x = (flip ? zones - 1 - zone : zone) / zones;
  const on = occ > 0 && x + (hash(seed + fl, zone, 3) - 0.3) * 0.3 < occ;
  const r = hash(seed + fl, zone, 11), k = KELVIN[Math.floor(hash(seed, fl, 5) * KELVIN.length)];
  const room: HeroRoom = r < 0.55 ? 'office-open' : r < 0.85 ? 'office' : 'meeting';
  const lvl = 0.4 + hash(seed, fl, 9) * 0.35;
  return { room, tint, lit: on ? +(lvl * (0.85 + 0.15 * hash(seed + fl, zone, 20))).toFixed(2) : 0, kelvin: k, depth: room === 'office-open' ? 8 : 5, seed: seed * 1000 + fl * 37 + zone, reflect: 0.6, ...o };
}
export function blindFor(seed: number, fl: number, k: number, lit: number, bias = 0.4) {
  const fb = hash(seed, fl, 40), grp = hash(seed + fl, k >> 1, 41), r = hash(seed + fl, k, 42);
  if (lit > 0) return r < 0.75 ? 0 : +(0.15 + (r - 0.75)).toFixed(2);
  if (grp > bias * (0.4 + fb * 1.2)) return 0;
  return +Math.min(1, 0.3 + hash(seed + fl, k >> 1, 43) * 0.65 + (r - 0.5) * 0.15).toFixed(2);
}

// ---------- shared fittings ----------
/** Lettering with a darker copy behind it for a little depth. */
export function letters(m: HeroMesh, lod: Lod, f: HeroFrame, c: number, h: number, w: number, hgt: number, d: number, text: string, color: Hex, o: { glow?: number; font?: 'sans' | 'serif' | 'condensed'; weight?: number; back?: Hex; vertical?: boolean } = {}) {
  const { back: bk, ...rest } = o, q = { text, glow: 0.8, weight: 600, ...rest };
  if (lod === 0 && bk) m.sign(f, c - w / 2 + hgt * 0.02, h - hgt * 0.04, c + w / 2 + hgt * 0.02, h + hgt * 0.96, d + 0.03, { ...q, color: bk, glow: 0 });
  m.sign(f, c - w / 2, h, c + w / 2, h + hgt, d + (lod === 0 ? 0.08 : 0.06), { ...q, color });
}

/** Louvred opening over a dark backing. */
export function vent(m: HeroMesh, lod: Lod, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, mat: HeroSurface = M.plantDark, pitch = 0.18) {
  if (lod) { m.use(M.louvre); m.rect(f, s0, h0, s1, h1, d); return; }
  m.use(M.void); m.rect(f, s0, h0, s1, h1, d - 0.16);
  m.use(mat); louvres(m, f, s0, h0, s1, h1, d, pitch, 0.14);
  const n = Math.max(1, Math.round((s1 - s0) / 1.6));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.box(f, s - 0.03, h0, d - 0.16, s + 0.03, h1, d + 0.02, 13); }
}

/** Wall-hung air-conditioning condenser. */
export function acModule(m: HeroMesh): HeroModule {
  return m.module('ac', (q) => {
    q.use(C('#cfcabd', { rough: 0.6 })); q.box(LOCAL, -0.42, 0, 0.08, 0.42, 0.58, 0.4, ALL);
    q.use(M.dark); plate(q, LOCAL, circle(-0.1, 0.29, 0.22, 10), 0.41, 0.41);
    q.use(M.plantDark); plate(q, LOCAL, circle(-0.1, 0.29, 0.07, 6), 0.42, 0.42);
    for (const s of [-0.3, 0.3]) q.box(LOCAL, s - 0.02, -0.05, 0, s + 0.02, 0, 0.42, 45);
    q.box(LOCAL, 0.42, 0.15, 0.1, 0.6, 0.22, 0.17, 49);
  });
}

/** Rooftop air handler with fans. */
export function ahu(m: HeroMesh, lod: Lod, f: HeroFrame, s: number, d: number, y: number, w = 3, dp = 1.8, h = 1.6) {
  m.use(M.plant); m.box(f, s - w / 2, y, d - dp / 2, s + w / 2, y + h, d + dp / 2, 31);
  if (lod) return;
  m.use(M.plantDark); m.box(f, s - w / 2 - 0.05, y, d - dp / 2 - 0.05, s + w / 2 + 0.05, y + 0.15, d + dp / 2 + 0.05, 31);
  m.use(M.louvre); m.rect(f, s - w / 2 + 0.2, y + 0.35, s + w / 2 - 0.2, y + h - 0.25, d + dp / 2 + 0.02);
  const n = Math.max(1, Math.floor(w / 1.4));
  for (let i = 0; i < n; i++) {
    const p = at(f, s - w / 2 + ((i + 0.5) * w) / n, y + h, d), r = Math.min(0.6, dp * 0.4);
    m.use(M.plantDark); m.cyl(p[0], p[2], r, p[1], p[1] + 0.2, 10, r, false);
    m.use(M.void); disc(m, [p[0], p[1] + 0.15, p[2]], r, 10);
  }
}

/** Vertical pipe with brackets. */
export function pipe(m: HeroMesh, f: HeroFrame, s: number, h0: number, h1: number, r = 0.06, mat: HeroSurface = M.alu) {
  const p = at(f, s, 0, r + 0.08);
  m.use(mat); m.cyl(p[0], p[2], r, h0, h1, 6, r, false);
  for (let h = h0 + 1; h < h1; h += 3.2) m.box(f, s - r - 0.02, h, 0, s + r + 0.02, h + 0.05, r * 2 + 0.1, 45);
}

/** Rectangular dining table with four chairs. */
export function tableModule(m: HeroMesh, key: string, top: HeroSurface, seat: HeroSurface, leg: HeroSurface = seat): HeroModule {
  return m.module(key, (q) => {
    q.use(top); q.box(LOCAL, -0.6, 0.72, -0.36, 0.6, 0.76, 0.36, ALL);
    q.use(leg); for (const s of [-0.54, 0.5]) for (const d of [-0.3, 0.26]) q.box(LOCAL, s, 0, d, s + 0.04, 0.72, d + 0.04, 15);
    for (const k of [-1, 1]) for (const s of [-0.3, 0.3]) {
      const g = sub(LOCAL, s, k * 0.62, k > 0 ? 0 : Math.PI);
      q.use(seat); q.box(g, -0.2, 0.42, -0.2, 0.2, 0.46, 0.2, 63); q.box(g, -0.2, 0.46, 0.17, 0.2, 0.86, 0.21, 31);
      q.use(leg); for (const a of [-0.19, 0.16]) for (const b of [-0.19, 0.16]) q.box(g, a, 0, b, a + 0.03, 0.42, b + 0.03, 5);
    }
  });
}

/** Office desk with a monitor and chair, facing inward (-d). */
export function deskModule(m: HeroMesh): HeroModule {
  return m.module('desk', (q) => {
    q.use(I('paint', '#d8d6d0', { detail: 0 })); q.box(LOCAL, -0.75, 0.71, -0.38, 0.75, 0.75, 0.38, ALL);
    q.use(I('fabric', '#6f7a80')); q.box(LOCAL, -0.75, 0.75, -0.4, 0.75, 1.15, -0.37, 31);
    q.use(M.inDark);
    for (const s of [-0.72, 0.68]) q.box(LOCAL, s, 0, -0.35, s + 0.04, 0.71, 0.35, 15);
    q.box(LOCAL, -0.3, 0.88, -0.25, 0.3, 1.24, -0.22, ALL); q.box(LOCAL, -0.03, 0.75, -0.28, 0.03, 0.88, -0.24, 15);
    q.box(LOCAL, -0.24, 0.42, 0.5, 0.24, 0.5, 0.95, 63); q.box(LOCAL, -0.22, 0.5, 0.92, 0.22, 1.0, 0.97, 31);
    q.cyl(0, 0.72, 0.04, 0, 0.42, 4, 0.04, false);
  });
}

/** Furnished office behind a stretch of clear glazing at depth d. */
export function officeRoom(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, d: number, depth: number, hgt = 2.8, warm = '#fff0e0') {
  room(m, f, s0, s1, y, y + hgt, d - depth, d, I('fabric', '#55585a', { indoor: 0.5 }), I('plaster', '#a8a8a2', { indoor: 0.5 }), I('plaster', '#b0b0aa', { indoor: 0.5 }));
  const desk = deskModule(m), n = Math.max(1, Math.floor((s1 - s0) / 1.8));
  for (let i = 0; i < n; i++) {
    const s = s0 + ((i + 0.5) * (s1 - s0)) / n;
    m.place(desk, f, s, y, d - 1.6);
    if (depth > 4.5) m.place(desk, sub(f, s, d - 3.6, Math.PI), 0, y, 0);
  }
  m.use(E('#f4f2ff', 1.0, '#e8e8e6', { indoor: 0.5 }));
  for (let s = s0 + 0.8; s < s1 - 0.5; s += 2.4) for (let k = 1; k < depth - 0.5; k += 2.4) flat(m, f, s - 0.5, s + 0.5, d - k - 0.3, d - k + 0.3, y + hgt - 0.02, true);
  m.use(I('paint', '#b8b4aa')); m.box(f, s0 + 0.3, y, d - depth, s0 + Math.min(3, s1 - s0 - 0.6), y + 1.1, d - depth + 0.45);
  m.light({ pos: at(f, (s0 + s1) / 2, y + hgt - 0.5, d - depth / 2), color: warm, intensity: 0.6, range: Math.max(7, (s1 - s0) * 0.8) });
}

/** Counter with a lit menu board behind it. */
export function counter(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, d: number, body: HeroSurface, top: HeroSurface = M.inSteel) {
  m.use(body); m.box(f, s0, y, d - 0.7, s1, y + 0.95, d, 13);
  m.use(top); m.box(f, s0 - 0.05, y + 0.95, d - 0.75, s1 + 0.05, y + 1.0, d + 0.08, BOX);
}

/** Row of lit menu panels. */
export function menu(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h: number, d: number, seed: number, pal = ['#e8a040', '#c85030', '#e8d8b0', '#7a9a40', '#a06030']) {
  const n = Math.max(1, Math.round((s1 - s0) / 0.6)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const c = pal[Math.floor(hash(seed, i) * pal.length)];
    m.use(E('#e8dcc4', 0.5, '#d8ccb4', { indoor: 0.7 })); m.rect(f, s0 + i * w + 0.03, h, s0 + (i + 1) * w - 0.03, h + 0.45, d);
    m.use(E(c, 0.5, c, { indoor: 0.7 })); plate(m, f, circle(s0 + (i + 0.5) * w, h + 0.25, Math.min(0.16, w * 0.35), 8), d + 0.01, d + 0.01);
  }
}

/**
 * Builds an interior seen through tinted glazing. Clear glass passes nearly all light, so the room's own
 * surfaces are darkened and its daytime fill is held down; `night` restores the glow after dark.
 */
export function behindGlass(m: HeroMesh, day: number, night: number, warm: Hex, build: () => void) {
  const i0 = m.instances.length, l0 = m.lights.length;
  const dim = (c: Hex) => {
    const n = parseInt(c.slice(1), 16);
    return '#' + [16, 8, 0].map((b, i) => Math.round(((n >> b) & 255) * day * [0.94, 1, 1.02][i]).toString(16).padStart(2, '0')).join('');
  };
  const grade = (s: HeroSurface): HeroSurface => {
    if (s.mat === 'glass-clear' || !s.tint) return s;
    if (s.mat === 'emissive' && s.indoor === 1) return s; // fixtures left on through the day
    if (s.mat === 'emissive') return { ...s, tint: dim(s.tint), indoor: 0.3, glow: (s.glow ?? 1) * 1.1 };
    return { ...s, tint: dim(s.tint), indoor: 0.1, ao: Math.min(s.ao ?? 1, 0.8), glow: +(night * (s.glow ?? 1)).toFixed(3), glowColor: warm, weather: 0 };
  };
  const f0 = m.faces.length;
  build();
  const copy = new Map<number, number>();
  for (let i = f0; i < m.faces.length; i++) {
    const F = m.faces[i];
    if (F.surf < 0) continue;
    let j = copy.get(F.surf);
    if (j === undefined) copy.set(F.surf, (j = m.surfs.push(grade(m.surfs[F.surf])) - 1));
    F.surf = j;
  }
  for (let i = i0; i < m.instances.length; i++) m.instances[i].opts = { ...m.instances[i].opts, surf: grade };
  for (let i = l0; i < m.lights.length; i++) m.lights[i] = { ...m.lights[i], intensity: m.lights[i].intensity * 1.2 };
}
