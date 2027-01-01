import { at, frameOn, LOCAL, SIDES, type HeroFrame, type HeroMat, type HeroMesh, type HeroModule, type HeroRoom, type HeroSurface, type HeroWindow } from '../../api';
import { orient, Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number }

export const ALL = SIDES.all, OUT = SIDES.outer | SIDES.bottom, SHELL = 1 | 4 | 8, BAND = 1 | 16 | 32, POST = 15, SOLID = 31;
export const CLEAR: HeroSurface = { mat: 'glass-clear', tint: '#c4d6d6' };
export const lamp = (glowColor: Hex, glow = 1, tint: Hex = '#e6e2da'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor });
export const bulb = (glowColor: Hex, glow = 1, tint: Hex = '#e6e2da'): HeroSurface => ({ mat: 'emissive', tint, glow, glowColor, indoor: 0.8 });
export const inner = (mat: HeroMat, tint: Hex, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 1, ...o });
/** Smooth coated cladding. */
export const clad = (tint: Hex, rough = 0.45, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', tint, detail: 0, rough, ...o });

export const rngOf = (k: number) => new Rng((Math.imul(k + 31, 0x9e3779b1) ^ 0x2f6b) >>> 0);
export const frames = (r: Vec2[]) => r.map((a, i) => frameOn(a, r[(i + 1) % r.length]));
export const xz = (p: Vec3): Vec2 => [p[0], p[2]];
export const P2 = (f: HeroFrame, s: number, d: number): Vec2 => xz(at(f, s, 0, d));
export const y3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shift = (f: HeroFrame, s: number, d: number, len = f.len - s): HeroFrame => ({ o: P2(f, s, d), t: f.t, n: f.n, len });
export const flip = (f: HeroFrame): HeroFrame => frameOn(P2(f, f.len, 0), f.o);
export const frameAt = (p: Vec2, a: number): HeroFrame => { const t: Vec2 = [Math.cos(a), Math.sin(a)]; return { o: p, t, n: [-t[1], t[0]], len: 1 }; };

export function tri(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, hint: Vec3) {
  if (dot(cross(sub(b, a), sub(c, a)), hint) < 0) m.poly([a, c, b]); else m.poly([a, b, c]);
}
export function quadTo(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, hint: Vec3) {
  if (dot(cross(sub(b, a), sub(d, a)), hint) < 0) m.quad(b, a, d, c); else m.quad(a, b, c, d);
}

/** Bar between two points. */
export function bar(m: HeroMesh, a: Vec3, b: Vec3, w: number, sides = 4, up: Vec3 = [0, 1, 0], h = w) {
  const t = norm(sub(b, a));
  let u = cross(t, up); if (Math.hypot(...u) < 1e-3) u = cross(t, [1, 0, 0]);
  u = norm(u); const v = cross(u, t);
  const ring: Vec3[] = sides === 4
    ? [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => add(add([0, 0, 0], u, (i * w) / 2), v, (j * h) / 2))
    : Array.from({ length: sides }, (_, i) => { const q = (i / sides) * Math.PI * 2; return add(add([0, 0, 0], u, Math.cos(q) * w * 0.6), v, Math.sin(q) * h * 0.6); });
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    quadTo(m, add(a, p), add(a, q), add(b, q), add(b, p), add(p, q));
  }
}

/** Smooth tube, one face per facet so baked light samples stay outside. */
export function tube(m: HeroMesh, a: Vec3, b: Vec3, r0: number, r1 = r0, seg = 10, cap = false) {
  const t = norm(sub(b, a)), L = Math.hypot(...sub(b, a));
  let u = cross(t, [0, 1, 0]); if (Math.hypot(...u) < 1e-3) u = [1, 0, 0];
  u = norm(u); const v = cross(t, u);
  const dir = (i: number) => { const q = (i / seg) * Math.PI * 2; return add(add([0, 0, 0], u, Math.cos(q)), v, Math.sin(q)); };
  for (let i = 0; i < seg; i++) {
    const p = dir(i), q = dir(i + 1), s0 = (i / seg) * 6.283 * r0, s1 = ((i + 1) / seg) * 6.283 * r0;
    m.raw([add(a, p, r0), add(a, q, r0), add(b, q, r1), add(b, p, r1)], [p, q, q, p], [[s0, 0], [s1, 0], [s1, L], [s0, L]], [0, 1, 2, 0, 2, 3]);
  }
  if (cap && r1 > 0) m.poly(Array.from({ length: seg }, (_, i) => add(b, dir(i), r1)));
}
export const post = (m: HeroMesh, p: Vec2, r: number, y0: number, y1: number, seg = 12, cap = false, r1 = r) => tube(m, y3(p, y0), y3(p, y1), r, r1, seg, cap);

/** Box with chamfered front arrises. */
export function bevel(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.05, caps = 0, back = false) {
  const P = (s: number, h: number, d: number) => at(f, s, h, d), dm = d1 - c;
  m.rect(f, s0 + c, h0, s1 - c, h1, d1);
  m.quad(P(s0, h0, dm), P(s0 + c, h0, d1), P(s0 + c, h1, d1), P(s0, h1, dm));
  m.quad(P(s1 - c, h0, d1), P(s1, h0, dm), P(s1, h1, dm), P(s1 - c, h1, d1));
  m.box(f, s0, h0, d0, s1, h1, dm, 4 | 8 | (back ? 2 : 0));
  if (caps & 16) m.poly([P(s0, h1, dm), P(s0 + c, h1, d1), P(s1 - c, h1, d1), P(s1, h1, dm), P(s1, h1, d0), P(s0, h1, d0)]);
  if (caps & 32) m.poly([P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, dm), P(s1 - c, h0, d1), P(s0 + c, h0, d1), P(s0, h0, dm)]);
}

/** Vertical prism with chamfered corners around a point. */
export function pier(m: HeroMesh, f: HeroFrame, s: number, d: number, w: number, h0: number, h1: number, c = 0.08, dep = w) {
  const a = w / 2, b = dep / 2;
  const r: Vec2[] = [[-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c]].map(([x, y]) => P2(f, s + x, d + y));
  m.prism(r, h0, h1, false);
}

export function louvres(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pitch = 0.25, depth = 0.18) {
  const n = Math.max(1, Math.round((h1 - h0) / pitch)), p = (h1 - h0) / n;
  for (let i = 0; i < n; i++) { const h = h0 + i * p; m.quad(at(f, s0, h, d), at(f, s1, h, d), at(f, s1, h + p * 0.95, d - depth), at(f, s0, h + p * 0.95, d - depth)); }
}

/** Batched foliage triangles. */
class Leaves {
  pos: Vec3[] = []; nrm: Vec3[] = []; uv: Vec2[] = []; idx: number[] = [];
  /** Two-sided triangular leaf sharing one shading normal. */
  add(c: Vec3, dir: Vec3, len: number, n: Vec3, r: Rng, two = true) {
    let side = cross(dir, [r.range(-1, 1), r.range(-0.3, 1), r.range(-1, 1)]);
    side = Math.hypot(...side) < 1e-3 ? [1, 0, 0] : norm(side);
    const a = add(c, dir, -len * 0.4), i = this.pos.length;
    for (const p of [add(a, side, len * 0.38), add(c, dir, len * 0.6), add(a, side, -len * 0.38)]) { this.pos.push(p); this.nrm.push(n); this.uv.push([p[0] + p[2] * 0.7, p[1] + p[2] * 0.4]); }
    if (two) this.idx.push(i, i + 1, i + 2, i, i + 2, i + 1);
    else if (dot(cross(sub(this.pos[i + 1], this.pos[i]), sub(this.pos[i + 2], this.pos[i])), n) > 0) this.idx.push(i, i + 1, i + 2);
    else this.idx.push(i, i + 2, i + 1);
  }
  flush(m: HeroMesh, s: HeroSurface) { if (this.idx.length) m.use(s).raw(this.pos, this.nrm, this.uv, this.idx); }
}

/** Lumpy ellipsoid core. */
function blob(m: HeroMesh, c: Vec3, rad: Vec3, r: Rng, seg = 6, rows = 3) {
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], a0 = r.range(0, 6);
  for (let j = 0; j <= rows; j++) for (let i = 0; i < seg; i++) {
    const v = (j / rows) * Math.PI, u = a0 + ((i + (j % 2) * 0.5) / seg) * Math.PI * 2, q = j === 0 || j === rows ? 0.9 : r.range(0.8, 1.15);
    const n: Vec3 = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
    pos.push([c[0] + n[0] * rad[0] * q, c[1] + n[1] * rad[1] * q, c[2] + n[2] * rad[2] * q]); nrm.push(norm([n[0], n[1] + 0.35, n[2]])); uv.push([u * rad[0], v * rad[1]]);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * seg + i, b = j * seg + ((i + 1) % seg), d = a + seg, e = b + seg;
    if (j > 0) idx.push(a, b, e);
    if (j < rows - 1) idx.push(a, e, d);
  }
  m.raw(pos, nrm, uv, idx);
}

export const GREENS: Hex[] = ['#46692c', '#527434', '#3c5e2a', '#5a7a38'];
const leafS = (tint: Hex): HeroSurface => ({ mat: 'foliage', tint, ao: 1.35 });

function scatter(L: Leaves[], c: Vec3, rad: Vec3, n: number, len: number, r: Rng, two = true) {
  for (let i = 0; i < n; i++) {
    const d = norm([r.range(-1, 1), r.range(-0.6, 1), r.range(-1, 1)]), q = r.range(0.75, 1.1);
    const p: Vec3 = [c[0] + d[0] * rad[0] * q, c[1] + d[1] * rad[1] * q, c[2] + d[2] * rad[2] * q];
    const dir = norm([d[0] + r.range(-0.8, 0.8), r.range(-0.7, 0.5), d[2] + r.range(-0.8, 0.8)]);
    L[d[1] > 0.35 ? L.length - 1 : 0].add(p, dir, len * r.range(0.8, 1.3), norm(add(d, [0, 0.5, 0])), r, two);
  }
}

/** Continuous planted trough along +s in module space. */
export function trough(m: HeroMesh, s0: number, s1: number, h: number, d: number, r: Rng, fine: boolean) {
  const n = fine ? 8 : 5, pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  const prof: [number, number][] = [[0.45, 0], [0.5, 0.55], [0.1, 1], [-0.45, 0.7]];
  const hs: number[] = [];
  for (let i = 0; i <= n; i++) {
    const edge = i === 0 || i === n ? 0.45 : 1, H = r.range(0.6, 1.25) * edge, s = s0 + ((s1 - s0) * i) / n; hs.push(H);
    for (const [z, y] of prof) { pos.push([s, h + y * H, d + z * (0.7 + 0.3 * edge)]); nrm.push(norm([0, 0.4 + y, z * 1.5])); uv.push([s, h + y + z]); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 4; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  m.use(leafS(r.pick(GREENS))).raw(pos, nrm, uv, idx);
  if (!fine) return;
  const L = new Leaves();
  for (let i = 0; i < 10; i++) {
    const t = r.range(0.05, 0.95), H = hs[Math.round(t * n)], y = r.range(0.3, 1);
    L.add([s0 + (s1 - s0) * t, h + y * H, d + 0.55 - y * 0.35], norm([r.range(-1, 1), r.range(-0.6, 0.8), 0.4]), r.range(0.35, 0.55), norm([r.range(-0.4, 0.4), 0.8, 0.8]), r);
  }
  L.flush(m, leafS('#5f8040'));
}

/** Small broadleaf tree with branches. */
export function tree(m: HeroMesh, key: string, H: number, detail = 1, inside = false): HeroModule {
  return m.module(`tree-${key}`, (q) => {
    const r = rngOf(key.length * 97 + Math.round(H * 13) + key.charCodeAt(key.length - 1));
    const fork: Vec3 = [r.range(-0.2, 0.2), H * 0.4, r.range(-0.2, 0.2)];
    const bark: HeroSurface = { mat: 'timber', tint: '#6a5a4a' };
    if (detail === 0) {
      q.use(bark); bar(q, [0, 0, 0], fork, H * 0.05, 3);
      q.use(leafS('#46692c')); blob(q, [0, H * 0.68, 0], [H * 0.32, H * 0.26, H * 0.32], r, 6, 3);
      return;
    }
    q.use(bark); tube(q, [0, 0, 0], fork, H * 0.03, H * 0.022, 6);
    const L = [new Leaves(), new Leaves()], n = 5, per = Math.round((inside ? 70 : 40) * detail);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r.range(0, 0.8), sp = i === 0 ? 0.04 * H : H * r.range(0.15, 0.22);
      const e: Vec3 = [fork[0] + Math.cos(a) * sp, H * (i === 0 ? 0.8 : r.range(0.6, 0.7)), fork[2] + Math.sin(a) * sp];
      q.use(bark); bar(q, fork, e, H * 0.022, 3);
      const R = H * r.range(0.17, 0.21);
      q.use(leafS('#34522a')); blob(q, e, [R * 0.85, R * 0.65, R * 0.85], r, 6, 3);
      scatter(L, e, [R, R * 0.78, R], per, R * (inside ? 0.4 : 0.55), r);
    }
    L[0].flush(q, leafS('#46692c')); L[1].flush(q, leafS('#5f8040'));
  });
}
export function placeTree(m: HeroMesh, p: Vec2, y: number, H: number, r: Rng, detail = 1, inside = false) {
  const v = r.int(0, 2), base = Math.round(H);
  const mod = tree(m, `${base}${detail}${inside ? 'i' : ''}${'abc'[v]}`, base, detail, inside), k = (H / base) * r.range(0.9, 1.1);
  m.place(mod, frameAt(p, r.range(0, 6.28)), 0, y, 0, { scale: [k, k, k], surf: inside ? { indoor: 0.8 } : undefined });
}

/** Shrub run along a frame. */
export function hedge(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h: number, d: number, r: Rng, size = 0.5, leaves = 5, tints = GREENS) {
  const n = Math.max(1, Math.round((s1 - s0) / (size * 1.5)));
  for (let i = 0; i < n; i++) {
    const v = r.int(0, tints.length + 1), tint = tints[v % tints.length];
    const mod = m.module(`bush-${size}-${leaves}-${tint}-${v}`, (q) => {
      const rr = rngOf(v * 11 + 5), c: Vec3 = [0, size * 0.35, 0], rad: Vec3 = [size * 0.95, size * rr.range(0.65, 0.9), size * 0.9];
      q.use(leafS(tint)); blob(q, c, rad, rr, 6, 3);
      const L = [new Leaves()]; scatter(L, c, rad, leaves * 6, size * 0.6, rr); L[0].flush(q, leafS(tint));
    });
    m.place(mod, frameAt(P2(f, s0 + ((i + 0.5) / n) * (s1 - s0), d + r.range(-0.1, 0.1)), r.range(0, 6.28)), 0, h, 0);
  }
}

// ---------- night occupancy ----------
export interface Tenant { on: boolean; k: number; lvl: number; room: HeroRoom; blind: number; from: number; to: number }
const KELVINS = [3000, 3400, 3800, 4000, 4200, 4500, 5000, 5500];
/** Per-floor tenant state; tenants span 1–3 floors and part of the perimeter. */
export function tenants(floors: number, share: number, seed: number, kelvins = KELVINS): Tenant[] {
  const r = rngOf(seed), out: Tenant[] = [];
  while (out.length < floors) {
    const n = r.int(1, 3), on = r.chance(share * 1.9), from = r.range(0, 1);
    const t: Tenant = { on, k: r.pick(kelvins), lvl: r.range(0.45, 0.85), room: r.pick<HeroRoom>(['office', 'office-open', 'office-open']), blind: r.chance(0.5) ? r.range(0.15, 0.6) : 0, from, to: from + r.range(0.3, 0.75) };
    for (let i = 0; i < n; i++) out.push({ ...t, from: t.from + r.range(-0.05, 0.05) });
  }
  return out;
}
/** Window state for one bay at perimeter fraction u. */
export function occupancy(t: Tenant, u: number, r: Rng, base: Partial<HeroWindow> = {}): Partial<HeroWindow> {
  const inside = (u - t.from + 2) % 1 < t.to - t.from;
  const lit = t.on && inside ? (r.chance(0.85) ? Math.round(t.lvl * r.range(0.7, 1.1) * 10) / 10 : 0) : r.chance(0.035) ? 0.5 : 0;
  const blind = t.blind ? Math.round(Math.min(0.95, Math.max(0, t.blind + r.range(-0.2, 0.2))) * 10) / 10 : r.chance(0.12) ? r.pick([0.3, 0.5, 0.8]) : 0;
  return { room: r.chance(0.15) ? 'meeting' : t.room, lit: Math.min(1, lit), kelvin: t.k, blind, seed: r.int(1, 9999), ...base };
}

// ---------- ground floor pieces ----------
export function room(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, depth: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface, sides = 15) {
  const e = d - depth, P = (s: number, h: number, q: number) => at(f, s, h, q);
  m.use(wall);
  if (sides & 1) m.rect(f, s0, h0, s1, h1, e);
  if (sides & 4) m.quad(P(s0, h0, d), P(s0, h0, e), P(s0, h1, e), P(s0, h1, d));
  if (sides & 8) m.quad(P(s1, h0, e), P(s1, h0, d), P(s1, h1, d), P(s1, h1, e));
  m.use(floor); m.quad(P(s0, h0, d), P(s1, h0, d), P(s1, h0, e), P(s0, h0, e));
  m.use(ceil); m.quad(P(s0, h1, e), P(s1, h1, e), P(s1, h1, d), P(s0, h1, d));
}

export function doors(m: HeroMesh, f: HeroFrame, c: number, h0: number, d: number, frame: HeroSurface, w = 2.2, H = 2.7) {
  const a = w / 2;
  m.use(frame);
  for (const o of [-a, 0, a]) m.box(f, c + o - 0.05, h0, d - 0.06, c + o + 0.05, h0 + H, d + 0.08, SHELL);
  m.box(f, c - a - 0.05, h0 + H, d - 0.06, c + a + 0.05, h0 + H + 0.12, d + 0.08, BAND);
  m.box(f, c - a, h0, d - 0.05, c + a, h0 + 0.16, d + 0.07, 1 | 16);
  m.use({ mat: 'steel-brushed', ao: 2 });
  for (const o of [-0.15, 0.15]) {
    m.box(f, c + o - 0.02, h0 + 0.7, d + 0.14, c + o + 0.02, h0 + 1.9, d + 0.18, ALL);
    for (const h of [0.85, 1.7]) m.box(f, c + o - 0.015, h0 + h, d, c + o + 0.015, h0 + h + 0.03, d + 0.14, 4 | 8 | 16 | 32);
  }
}

export function glazing(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, frame: HeroSurface, o: { pitch?: number; rows?: number[]; door?: number[]; glass?: HeroSurface; depth?: number } = {}) {
  const n = Math.max(1, Math.round((s1 - s0) / (o.pitch ?? 1.6))), w = (s1 - s0) / n, dp = o.depth ?? 0.12;
  m.use(o.glass ?? CLEAR); m.rect(f, s0, h0, s1, h1, d);
  m.use(frame);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; m.box(f, s - 0.04, h0, d - dp, s + 0.04, h1, d + 0.05, SHELL); }
  m.box(f, s0, h0, d - 0.08, s1, h0 + 0.1, d + 0.05, 1 | 16);
  m.box(f, s0, h1 - 0.1, d - 0.08, s1, h1, d + 0.05, 1 | 32);
  for (const h of o.rows ?? [3]) if (h1 - h0 - h > 0.5) m.box(f, s0, h0 + h, d - 0.08, s1, h0 + h + 0.08, d + 0.05, BAND);
  for (const c of o.door ?? []) doors(m, f, c, h0, d, frame);
}

export function tableSet(m: HeroMesh, key: string, top: HeroSurface, seat: HeroSurface): HeroModule {
  return m.module(`table-${key}`, (q) => {
    const f = LOCAL, dark = inner('paint', '#2c2b2a');
    q.use(top); q.box(f, -0.45, 0.72, -0.45, 0.45, 0.76, 0.45, ALL);
    q.use(dark); q.box(f, -0.04, 0, -0.04, 0.04, 0.72, 0.04, POST); q.box(f, -0.25, 0, -0.25, 0.25, 0.03, 0.25, SOLID);
    for (const o of [-1, 1]) {
      const c = o * 0.75;
      q.use(seat); q.box(f, c - 0.22, 0.42, -0.22, c + 0.22, 0.48, 0.22, ALL); q.box(f, c + o * 0.2 - 0.03, 0.48, -0.22, c + o * 0.2 + 0.03, 0.88, 0.22, 31);
      q.use(dark); for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) q.box(f, c + a - 0.015, 0, b - 0.015, c + a + 0.015, 0.42, b + 0.015, 1 | 4 | 8);
    }
  });
}

export interface Shop { room: HeroRoom; name?: string; kelvin: number; glow: Hex; wall: Hex; accent: Hex; depth: number; sign?: Hex; signBg?: Hex; font?: 'sans' | 'serif' | 'condensed' }

/** Furnished ground-floor tenancy behind clear glass. */
export function shop(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, u: Shop, seed: number, frame: HeroSurface) {
  const { m, lod } = k, W = s1 - s0, c = (s0 + s1) / 2;
  if (lod > 0) { m.pane(f, s0, h0, s1, h1, d, { room: u.room, lit: 0.9, kelvin: u.kelvin, depth: u.depth, seed, tint: '#9aa8a6', reflect: 0.2, bars: [Math.max(1, Math.round(W / 1.8)), 1] }); return; }
  const r = rngOf(seed), e = d - u.depth, food = u.room === 'cafe' || u.room === 'restaurant';
  room(m, f, s0, s1, h0, h1, d, u.depth, inner('plaster', u.wall, { indoor: 0.8 }), inner(food ? 'timber' : 'limestone', food ? '#8a6a4e' : '#b8b0a4', { indoor: 0.8 }), inner('plaster', '#6e665c', { indoor: 0.8 }));
  glazing(m, f, s0, s1, h0, h1, d, frame, { door: [c], rows: [2.85] });
  // fascia and sign
  m.use({ mat: 'paint', tint: u.signBg ?? '#2a2a2a', wear: 0.05 }); m.box(f, s0 + 0.05, h1 - 0.75, d, s1 - 0.05, h1, d + 0.18, OUT);
  if (u.name) { const sw = Math.min(W - 1.8, 4.6), sh = Math.min(0.5, sw / (u.name.length * 0.85)); m.sign(f, c - sw / 2, h1 - 0.38 - sh / 2, c + sw / 2, h1 - 0.38 + sh / 2, d + 0.2, { text: u.name, color: u.sign ?? '#f4efe6', glow: 1.1, font: u.font ?? 'sans', weight: 600 }); }
  // ceiling battens and lights
  m.use(inner('timber', '#8a6444'));
  for (let s = s0 + 0.4; s < s1 - 0.3; s += 0.8) m.box(f, s, h1 - 0.2, e + 0.3, s + 0.08, h1, d - 0.4, 4 | 8 | 32);
  m.use(bulb(u.glow, 1.2));
  for (let q = d - 1.2; q > e + 0.6; q -= 2.2) m.box(f, s0 + 0.7, h1 - 0.26, q - 0.06, s1 - 0.7, h1 - 0.22, q + 0.06, 32 | 1);
  // back feature wall with shelves
  m.use(inner('timber', u.accent)); m.box(f, s0 + 0.4, h0, e, s1 - 0.4, h0 + 3.2, e + 0.1, 1);
  for (const h of [1.3, 1.8, 2.3]) {
    m.use(inner('timber', '#6a4c36')); m.box(f, s0 + 0.8, h0 + h, e + 0.1, s1 - 0.8, h0 + h + 0.05, e + 0.45, 1 | 16 | 32);
    m.use(bulb(u.glow, 0.8)); m.box(f, s0 + 0.8, h0 + h - 0.03, e + 0.3, s1 - 0.8, h0 + h, e + 0.4, 32 | 1);
    for (let s = s0 + 1; s < s1 - 1.2; s += r.range(0.35, 0.8)) {
      m.use(inner('paint', r.pick(['#b8a48a', '#7a5a44', '#c8c0b0', '#5a6a5a', '#a8744a'])));
      m.box(f, s, h0 + h + 0.05, e + 0.18, s + r.range(0.12, 0.3), h0 + h + r.range(0.2, 0.4), e + 0.38, 1 | 4 | 8 | 16);
    }
  }
  // counter
  const cw = Math.min(W * 0.6, 5);
  m.use(inner('timber', u.accent)); m.box(f, c - cw / 2, h0, e + 1.4, c + cw / 2, h0 + 1, e + 2.1, 1 | 4 | 8);
  m.use(inner('marble', '#d8d2c8')); m.box(f, c - cw / 2 - 0.05, h0 + 1, e + 1.35, c + cw / 2 + 0.05, h0 + 1.06, e + 2.18, OUT);
  m.use(bulb(u.glow, 0.7)); m.rect(f, c - cw / 2, h0 + 0.05, c + cw / 2, h0 + 0.1, e + 2.12);
  if (food) {
    const t = tableSet(m, u.accent, inner('marble', '#cfc8bc'), inner('fabric', u.accent));
    for (let q = d - 1.5; q > e + 3.2; q -= 2.3) for (let s = s0 + 1.5; s < s1 - 1.3; s += 2.8) {
      if (Math.abs(s - c) < 1.1 && q > d - 2) continue;
      m.place(t, f, s, h0, q);
      m.use(inner('paint', '#222222')); m.box(f, s - 0.01, h0 + 2.3, q - 0.01, s + 0.01, h1, q + 0.01, 1 | 4);
      m.use(bulb('#ffc890', 1.5)); m.box(f, s - 0.16, h0 + 2.1, q - 0.16, s + 0.16, h0 + 2.3, q + 0.16, 15 | 32);
    }
  } else {
    for (let s = s0 + 1.6; s < s1 - 1.4; s += 3) {
      const q = d - 2;
      m.use(inner('plaster', '#d8d2c8')); m.box(f, s - 0.7, h0, q - 0.4, s + 0.7, h0 + 0.85, q + 0.4, SOLID);
      m.use(bulb(u.glow, 0.6, '#cfc6b4')); m.box(f, s - 0.6, h0 + 0.85, q - 0.3, s + 0.6, h0 + 0.88, q + 0.3, 16);
      m.use(CLEAR); m.box(f, s - 0.7, h0 + 0.85, q - 0.4, s + 0.7, h0 + 1.2, q + 0.4, SOLID);
    }
  }
  m.light({ pos: at(f, c, Math.min(h1 - 0.6, h0 + 3.4), d - u.depth * 0.45), color: u.glow, intensity: 0.9, range: Math.max(9, W * 1.1) });
  m.light({ pos: at(f, c, h0 + 3, d + 1.2), color: u.glow, intensity: 0.35, range: 7 });
}

export const ring = (r: Vec2[]) => orient(r);

/** Large horizontal surface, tessellated coarsely for baked light. */
export function deck(m: HeroMesh, r: Vec2[], y: number, down = false, holes: Vec2[][] = []) {
  const surf = m.current, o = r[0];
  const mod = m.module(`deck${m.modules.size}`, (q) => { q.use(surf); const L = (p: Vec2): Vec2 => [p[0] - o[0], p[1] - o[1]]; q.cap(r.map(L), 0, down, holes.map((h) => h.map(L))); });
  m.place(mod, { ...LOCAL, o }, 0, y, 0);
}

/** Geometry authored in world space but tessellated at the coarser module step. */
export function coarse(m: HeroMesh, o: Vec3, build: (q: HeroMesh) => void) {
  const mod = m.module(`coarse${m.modules.size}`, (q) => {
    q.use(m.current); build(q);
    for (let i = 0; i < q.pos.length; i += 3) { q.pos[i] -= o[0]; q.pos[i + 1] -= o[1]; q.pos[i + 2] -= o[2]; }
    for (const I of q.instances) I.o = sub(I.o, o);
  });
  m.place(mod, { ...LOCAL, o: [o[0], o[2]] }, 0, o[1], 0);
}
