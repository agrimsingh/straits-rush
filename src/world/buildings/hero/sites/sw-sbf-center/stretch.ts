// Shared kit for the frontages along lower Maxwell Road, Cecil Street and McCallum Street.
import { orient } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';

export const hash = (a: number, b = 0, c = 0) => {
  let h = Math.imul(Math.round(a * 16) | 0, 374761393) ^ Math.imul(Math.round(b * 16) | 0, 668265263) ^ Math.imul(Math.round(c * 16) | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export const q = (v: number, st = 0.05) => +(Math.round(v / st) * st).toFixed(3);

/** Coated metal cladding with a faint dusk sheen. */
export const coat = (tint: Hex, glow = 0, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint, rough: 0.5, metal: 0.15, detail: 0.15, wear: 0.2, bounce: 0.35, ...(glow ? { glow, glowColor: '#e6ecf4' as Hex } : {}), ...o });
export const lamp = (glowColor: Hex, glow = 1.2, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'emissive', tint: '#e8e4dc', glow, glowColor, ...o });
export const leaf = (i: number): HeroSurface => ({ mat: 'foliage', tint: (['#3f5a30', '#4a6434', '#36502c'] as Hex[])[i % 3], rough: 0.95, bounce: 0.3 });

export interface Occupancy { share: number; level: number; kelvin: number[]; seed: number; /** modules per tenant run */ run?: number }

/**
 * Night light of one module on an office floor. Tenants take one or two floors and light a stretch of them,
 * so lit rooms gather in broken rows. Returns [level, kelvin, run id].
 */
export function occupancy(o: Occupancy, floor: number, mod: number, side = 0): [number, number, number] {
  const s = o.seed * 7 + side, run = o.run ?? 3;
  const tenant = Math.floor((floor + Math.floor(hash(s, 1) * 2)) / 2);
  const act = hash(s, floor, 3) < 0.6 ? hash(s, tenant, 2) : hash(s, floor, 7);
  const off = Math.floor(hash(s, floor, 4) * run), grp = Math.floor((mod + off) / run);
  // A share of the floors is in use; the rest keep the odd lit room.
  const busy = Math.min(0.8, 0.3 + o.share), idle = o.share * 0.15;
  const p = act < busy ? Math.min(1, ((o.share / 0.88 - idle * (1 - busy)) / busy) * (0.65 + 0.7 * hash(s, floor, 6))) : idle;
  const kelvin = o.kelvin[Math.floor(hash(s, tenant, 5) * o.kelvin.length)];
  const id = Math.floor(hash(s, floor, grp + 50) * 9000) + 1;
  if (hash(s, floor, grp + 100) > p) return [0, kelvin, id];
  if (hash(s, floor, mod + 400) < 0.12) return [0, kelvin, id];
  return [q(o.level * (0.6 + 0.6 * hash(s, floor, grp + 200)) * (0.9 + 0.2 * hash(s, floor, mod + 300))), kelvin, id];
}

/** Splits a floor of `n` modules into runs [a, b, level, kelvin, id] of like light. */
export function runs(o: Occupancy, floor: number, n: number, side = 0, max = 4): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [v, k, id] = occupancy(o, floor, i, side), last = out[out.length - 1];
    if (last && last[1] - last[0] < max && (last[2] > 0) === (v > 0) && (v === 0 || last[4] === id)) last[1] = i + 1;
    else out.push([i, i + 1, v, k, id]);
  }
  return out;
}

export const office = (tint: Hex, lit: number, kelvin: number, seed: number, o: Partial<HeroWindow> = {}): HeroWindow =>
  ({ room: 'office-open', tint, lit, kelvin, seed, depth: 8, reflect: 0.8, ...o });

/** Outward frames around a ring. */
export function frames(ring: Vec2[]): HeroFrame[] {
  const r = orient(ring);
  return r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Quad wound to face `toward`. */
export function face(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, toward: Vec3) {
  const n = crs(sub(b, a), sub(d, a));
  if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) m.quad(b, a, d, c); else m.quad(a, b, c, d);
}

/** Round member between two points. */
export function rod(m: HeroMesh, A: Vec3, B: Vec3, r: number, seg = 5) {
  const t = nrm(sub(B, A)), u = nrm(crs(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = crs(t, u);
  const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], len = Math.hypot(...sub(B, A));
  for (let k = 0; k <= seg; k++) {
    const an = (k / seg) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an), n: Vec3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
    pos.push([A[0] + n[0] * r, A[1] + n[1] * r, A[2] + n[2] * r], [B[0] + n[0] * r, B[1] + n[1] * r, B[2] + n[2] * r]); nn.push(n, n); uv.push([an * r, 0], [an * r, len]);
    if (k < seg) { const i = k * 2; idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
  }
  m.raw(pos, nn, uv, idx);
}

/** Lumpy clump of foliage centred on c. */
export function clump(m: HeroMesh, c: Vec3, rx: number, ry: number, seg = 6, rows = 4) {
  const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= seg; k++) {
    const th = (i / rows) * Math.PI, ph = (k / seg) * Math.PI * 2, j = i === 0 || i === rows ? 1 : 0.8 + 0.4 * hash(c[0] + i, c[2], k % seg);
    const x = Math.sin(th) * Math.cos(ph), y = -Math.cos(th), z = -Math.sin(th) * Math.sin(ph);
    pos.push([c[0] + x * rx * j, c[1] + y * ry * j, c[2] + z * rx * j]); nn.push(nrm([x, y * 1.3 + 0.3, z])); uv.push([(k / seg) * 6.28 * rx, (i / rows) * 3.14 * ry]);
  }
  for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  m.raw(pos, nn, uv, idx);
}

/**
 * Band of constant thickness `th` along a polyline of [s, h] on a frame, standing `d` proud.
 * Corners are mitred so kinked runs keep their width.
 */
export function ribbon(m: HeroMesh, f: HeroFrame, pts: [number, number][], th: number, d: number, flat = false, under?: HeroSurface, back = 0) {
  const top = m.current, n = pts.length;
  const dir = (i: number): Vec2 => { const x = pts[i + 1][0] - pts[i][0], y = pts[i + 1][1] - pts[i][1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const off: Vec2[] = pts.map((_, i) => {
    const a = dir(Math.max(0, i - 1)), b = dir(Math.min(n - 2, i));
    const mx = -(a[1] + b[1]), my = a[0] + b[0], l = Math.hypot(mx, my) || 1, k = th / 2 / Math.max(0.5, (mx * -a[1] + my * a[0]) / l);
    return [(mx / l) * k, (my / l) * k];
  });
  const P = (i: number, sg: number, dd: number) => at(f, pts[i][0] + off[i][0] * sg, pts[i][1] + off[i][1] * sg, dd);
  for (let i = 0; i + 1 < n; i++) {
    m.use(top); m.quad(P(i, -1, d), P(i + 1, -1, d), P(i + 1, 1, d), P(i, 1, d));
    if (flat) continue;
    m.quad(P(i, 1, d), P(i + 1, 1, d), P(i + 1, 1, back), P(i, 1, back));
    if (under) m.use(under);
    m.quad(P(i, -1, back), P(i + 1, -1, back), P(i + 1, -1, d), P(i, -1, d));
  }
  m.use(top);
  if (flat) return;
  m.quad(P(0, -1, back), P(0, -1, d), P(0, 1, d), P(0, 1, back));
  m.quad(P(n - 1, -1, d), P(n - 1, -1, back), P(n - 1, 1, back), P(n - 1, 1, d));
}

/** Wall with rectangular openings [s0, h0, s1, h1]. */
export function pierced(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, holes: number[][], d = 0) {
  const ys = [...new Set([h0, h1, ...holes.flatMap((h) => [h[1], h[3]]).filter((y) => y > h0 && y < h1)])].sort((a, b) => a - b);
  for (let j = 0; j + 1 < ys.length; j++) {
    const a = ys[j], b = ys[j + 1];
    let x = s0;
    for (const h of holes.filter((o) => o[1] <= a + 1e-6 && o[3] >= b - 1e-6).sort((p, r) => p[0] - r[0])) {
      if (h[0] - x > 1e-3) m.rect(f, x, a, h[0], b, d);
      x = h[2];
    }
    if (s1 - x > 1e-3) m.rect(f, x, a, s1, b, d);
  }
}

/** Rewrites every surface and window already in a mesh, instances included. */
export function remap(m: HeroMesh, surf?: (s: HeroSurface) => HeroSurface, win?: (w: HeroWindow) => HeroWindow) {
  if (surf) m.surfs = m.surfs.map(surf);
  if (win) m.wins = m.wins.map(win);
  for (const mod of m.modules.values()) remap(mod.mesh, surf, win);
  for (const I of m.instances) {
    const { surf: so, win: wo } = I.opts;
    if (surf && so) I.opts.surf = (s) => surf({ ...s, ...((typeof so === 'function' ? so(s) : so) ?? {}) });
    if (win && wo) I.opts.win = (w, i) => win({ ...w, ...((typeof wo === 'function' ? wo(w, i) : wo) ?? {}) });
  }
}
