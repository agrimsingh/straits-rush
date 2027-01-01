// Shared geometry helpers and materials for the Gardens arrival buildings.
// Everything is authored with y = 0 at ground level; `lift` raises the result onto the terrain.
import { at, frameOn, LOCAL, SIDES } from '../../api';
import type { HeroFrame, HeroMesh, HeroModule, HeroSurface, HeroWindow } from '../../api';
import { bbox, clipRing, orient, signedArea, triangulate } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { add3, back, beam, cross3, dot3, face, facePoly, flat, hash, norm3, Path, post, side, sub3, tube } from '../cq21/kit';
import type { Lod } from '../cq21/kit';

export { at, frameOn, LOCAL, SIDES, add3, back, beam, face, facePoly, flat, hash, Path, post, side, sub3, tube, norm3 };
export type { Lod, HeroFrame, HeroMesh, HeroSurface, Vec2, Vec3 };

export const BOX = SIDES.outer | SIDES.bottom;
export const ALL = SIDES.all;
export const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];

export function lift(m: HeroMesh, g: number) {
  for (let i = 1; i < m.pos.length; i += 3) m.pos[i] += g;
  const up = (p: Vec3): Vec3 => [p[0], p[1] + g, p[2]];
  for (const i of m.instances) i.o = up(i.o);
  // only fixtures marked live reach the street; the rest sit under roofs
  m.lights = m.lights.map((l) => ({ ...l, pos: up(l.pos), spill: !!l.live }));
  m.signs = m.signs.map((s) => ({ ...s, quad: s.quad.map(up) as [Vec3, Vec3, Vec3, Vec3] }));
}

// ---------- materials ----------
export const S = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });
export const I = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.7, wear: 0, ...o });
/** Smooth coated finish. */
export const C = (tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'emissive', tint, glow: 0, rough: 0.5, wear: 0, ...o });
/** Surfaces deep under a canopy: a partial enclosure value stands in for bounced daylight. */
export const shade = (s: HeroSurface, k = 0.4): HeroSurface => ({ ...s, indoor: k });
export const E = (color: Hex, glow: number, tint: Hex = color, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor: color, ...o });

export const M = {
  white: C('#e4e3de', { ao: 1.6 }),
  soffit: S('paint', '#eceae4', { detail: 0, wear: 0, ao: 3, rough: 0.7, indoor: 0.5 }),
  soffitJoint: C('#c0beb8', { ao: 3, indoor: 0.5 }),
  fascia: C('#d5d5d0', { ao: 1.4 }),
  column: C('#8d8f8f', { rough: 0.4, ao: 1.5 }),
  steel: C('#b9bdbd', { rough: 0.35, ao: 1.3, metal: 0.4 }),
  dark: C('#2c2d2f', { rough: 0.45 }),
  black: C('#18181a', { rough: 0.4 }),
  void: C('#151413', { rough: 0.9, ao: 0.5 }),
  glass: S('glass-clear', '#cfdede'),
  glassDark: S('glass-clear', '#9fb2b4'),
  frost: S('glass-clear', '#e6eeee', { frost: 0.45 }),
  paving: S('paving', '#a9a69e', { wear: 0.2 }),
  concrete: S('concrete', '#a3a19b', { wear: 0.2 }),
  granite: S('granite', '#8e8e8b', { rough: 0.5 }),
  graniteDark: S('granite-polished', '#55585a'),
  roof: S('roof', '#8b8c88', { wear: 0.3 }),
  plant: S('paint', '#a9aba8', { wear: 0.25 }),
  louvre: S('louvre', '#6f7476'),
  lawn: S('foliage', '#5f8a34', { scale: 0.5 }),
  soil: S('soil', '#5a4634'),
  leaf: [S('foliage', '#4f7f2e', { scale: 0.4, ao: 2.2 }), S('foliage', '#66943a', { scale: 0.4, ao: 2.2 }), S('foliage', '#3f6c2a', { scale: 0.4, ao: 2.2 })],
  leafCore: S('foliage', '#3c6428', { scale: 0.5, ao: 2 }),
  lamp: E('#ffdcae', 2.4, '#f4eee2'),
  lampCool: E('#f2f0ff', 2.2, '#f4f4f2'),
  // interiors
  inWhite: I('plaster', '#e6e2da'),
  inCeil: I('plaster', '#dcd8d0'),
  inFloor: I('marble', '#d6cfc2'),
  inStone: I('concrete', '#bdb8ae'),
  inTimber: I('timber', '#b08458'),
  inTimberDark: I('timber', '#6a4630'),
  inDark: I('steel-dark', '#3a3c3e'),
  inSteel: I('steel-brushed', '#c0c4c4'),
  inLamp: E('#ffd7a0', 2.2, '#fff1dc', { indoor: 0.7 }),
  inSoft: E('#ffcf90', 0.9, '#ffe9cc', { indoor: 0.7 }),
  screen: E('#4a6cff', 1.1, '#3a4fd0', { indoor: 0.8 }),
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

/** Catmull-Rom smoothing through control points. */
export function smooth(pts: Vec2[], step: number, closed = false): Vec2[] {
  const n = pts.length, g = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const out: Vec2[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), k = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

/** Round column emitted facet by facet so the baked light stays outside it. */
export function column(m: HeroMesh, x: number, z: number, r: number, h0: number, h1: number, seg = 12, r1 = r, top = false) {
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
    const na: Vec3 = [Math.cos(a), 0, -Math.sin(a)], nb: Vec3 = [Math.cos(b), 0, -Math.sin(b)];
    const P = (n: Vec3, rr: number, h: number): Vec3 => [x + n[0] * rr, h, z + n[2] * rr];
    m.raw([P(na, r, h0), P(nb, r, h0), P(nb, r1, h1), P(na, r1, h1)], [na, nb, nb, na], [[a * r, h0], [b * r, h0], [b * r, h1], [a * r, h1]], [0, 1, 2, 0, 2, 3]);
  }
  if (top) disc(m, [x, h1, z], r1, seg);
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
/** Petal from (s, h) along angle `a`. */
export function petal(s: number, h: number, a: number, r0: number, r1: number, w: number): Vec2[] {
  const c = Math.cos(a), k = Math.sin(a), P = (r: number, o: number): Vec2 => [s + c * r - k * o, h + k * r + c * o], L = r1 - r0;
  return [P(r0, 0), P(r0 + L * 0.55, -w), P(r0 + L * 0.85, -w * 0.8), P(r1, 0), P(r0 + L * 0.85, w * 0.8), P(r0 + L * 0.55, w)];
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
export function doors(m: HeroMesh, f: HeroFrame, c: number, y: number, d: number, w = 2.2, h = 2.6, frame: HeroSurface = M.dark) {
  m.use(frame);
  for (const k of [-1, 1]) m.box(f, c + k * (w / 2 + 0.05) - 0.05, y, d - 0.08, c + k * (w / 2 + 0.05) + 0.05, y + h, d + 0.08, 15);
  m.box(f, c - w / 2 - 0.1, y + h, d - 0.1, c + w / 2 + 0.1, y + h + 0.2, d + 0.1, ALL);
  for (const k of [-1, 1]) {
    const a = k < 0 ? c - w / 2 : c + 0.01, b = k < 0 ? c - 0.01 : c + w / 2;
    m.use(M.glass); m.rect(f, a, y + 0.1, b, y + h - 0.08, d);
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
export function frontage(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, doorAt: number[], o: Parameters<typeof glaze>[7] & { dw?: number } = {}) {
  const dw = o.dw ?? 2.2, dh = 2.6;
  let x = s0;
  for (const c of doorAt) {
    const a = c - dw / 2 - 0.1, b = c + dw / 2 + 0.1;
    if (a - x > 0.2) glaze(m, f, x, a, h0, h1, d, o);
    doors(m, f, c, h0, d, dw, dh, o.frame ?? M.dark);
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

/** Ramp climbing inward from (dOut, y0) to (dIn, y1). */
export function rampIn(m: HeroMesh, f: HeroFrame, s0: number, s1: number, dOut: number, dIn: number, y0: number, y1: number, mat: HeroSurface = M.granite) {
  m.use(mat);
  face(m, at(f, s0, y0, dOut), at(f, s1, y0, dOut), at(f, s1, y1, dIn), at(f, s0, y1, dIn), UP);
  facePoly(m, [at(f, s0, y0, dOut), at(f, s0, y0, dIn), at(f, s0, y1, dIn)], tan3(f, -1));
  facePoly(m, [at(f, s1, y0, dOut), at(f, s1, y0, dIn), at(f, s1, y1, dIn)], tan3(f, 1));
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
export function benchModule(m: HeroMesh): HeroModule {
  return m.module('bench', (q) => {
    q.use(S('timber', '#5c4636'));
    for (let i = 0; i < 4; i++) q.box(LOCAL, -1, 0.42, -0.24 + i * 0.125, 1, 0.46, -0.14 + i * 0.125, BOX);
    q.use(M.dark);
    for (const s of [-0.85, 0.85]) { q.box(LOCAL, s - 0.02, 0, -0.2, s + 0.02, 0.42, -0.16, 15); q.box(LOCAL, s - 0.02, 0, 0.16, s + 0.02, 0.42, 0.2, 15); q.box(LOCAL, s - 0.02, 0.38, -0.2, s + 0.02, 0.42, 0.2, 44); }
  });
}
export function potModule(m: HeroMesh): HeroModule {
  return m.module('pot', (q) => {
    q.use(I('concrete', '#d8d4cc')); q.cyl(0, 0, 0.28, 0, 0.6, 10, 0.36);
    const L = [I('foliage', '#5c9a3c', { scale: 0.4, ao: 2 }), I('foliage', '#7cb04a', { scale: 0.4, ao: 2 })];
    rosette(q, [0, 0.58, 0], 0.7, 0.8, 12, 3, 0.12, L);
    bush(q, [0, 1.3, 0], 0.5, 0.55, 0.5, 30, 4, L, I('foliage', '#4a8034', { ao: 2 }), 0.25);
  });
}
export const ringPath = (pts: Vec2[]) => new Path(orient(pts), true);

/** Continuous planted strip along a path between depths d0 (outer) and d1 (inner). */
export function hedgeRun(m: HeroMesh, path: Path, h: number, d0: number, d1: number, hgt: number, s0 = 0, s1 = path.len, dense = 3, leaves: HeroSurface[] = M.leaf, core: HeroSurface = M.leafCore) {
  const w = d0 - d1, n = Math.max(1, Math.round((s1 - s0) / 1.2));
  const prof = (i: number): Vec3[] => {
    const s = s0 + ((s1 - s0) * i) / n, k = 0.8 + hash(i, (s0 * 7) | 0, 11) * 0.4;
    return [path.at(s, h, d0), path.at(s, h + hgt * 0.6 * k, d0 - w * 0.08), path.at(s, h + hgt * k, d0 - w * 0.5), path.at(s, h + hgt * 0.6 * k, d1 + w * 0.08), path.at(s, h, d1)];
  };
  m.use(core);
  let prev = prof(0);
  for (let i = 1; i <= n; i++) {
    const cur = prof(i), f = path.frameAt(s0 + ((s1 - s0) * (i - 0.5)) / n);
    for (let k = 0; k < 4; k++) {
      const o = [1, 0.6, -0.6, -1][k];
      face(m, prev[k], cur[k], cur[k + 1], prev[k + 1], [f.n[0] * o, k === 1 || k === 2 ? 1 : 0.1, f.n[1] * o]);
    }
    prev = cur;
  }
  if (!dense) return;
  leaves.forEach((mat, g) => {
    const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    const cnt = Math.round((s1 - s0) * dense);
    for (let i = 0; i < cnt; i++) {
      const sd = g * 1000 + ((s1 * 3) | 0), s = s0 + hash(i, sd) * (s1 - s0), t = hash(i, sd, 1), f = path.frameAt(s);
      const o = 1 - 2 * t, p = path.at(s, h + hgt * (0.25 + 0.8 * Math.sin(t * Math.PI)) * (0.8 + hash(i, sd, 2) * 0.3), d0 - w * t);
      const nn = norm3([f.n[0] * o, 0.8, f.n[1] * o]);
      const a = hash(i, sd, 3) * 6.28, dir = norm3([Math.cos(a), 0.3, Math.sin(a)]), sd3 = norm3(cross3(dir, UP)), L = 0.32, mid = add3(p, dir, L * 0.4);
      leafQuad(pos, nrm, uv, idx, [add3(p, dir, -L * 0.3), add3(mid, sd3, 0.12), add3(p, dir, L), add3(mid, sd3, -0.12)], nn, false, i * 0.21);
    }
    if (idx.length) m.use(mat).raw(pos, nrm, uv, idx);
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

/** Hanging strand of blossom: overlapping clumps that shrink toward the tip. */
export function strand(m: HeroMesh, top: Vec3, len: number, r: number, seed: number, mat: HeroSurface, accent: HeroSurface) {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const t = i / n, rr = r * (1 - t * 0.6), hh = (len / n) * 1.5;
    const c: Vec3 = [top[0] + (hash(seed, i, 1) - 0.5) * r, top[1] - t * len - hh, top[2] + (hash(seed, i, 2) - 0.5) * r];
    m.use(i === 1 ? accent : mat);
    lathe(m, c, [[rr * 0.3, 0], [rr, hh * 0.5], [rr * 0.5, hh]], 5, 0.7, seed + i);
  }
  bush(m, [top[0], top[1] - len * 0.45, top[2]], r * 1.1, len * 0.5, r * 1.1, 6, seed, [accent, mat], null, 0.2);
}
