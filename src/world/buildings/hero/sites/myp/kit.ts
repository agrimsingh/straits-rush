import { orient, Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at, frameOn, SIDES } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';

export interface K { m: HeroMesh; lod: 0 | 1 | 2; g: number; r: Rng }

/** Clean coated finish: the unlit face of the emissive layer, which carries no blotches or grime. */
export const coat = (tint: Hex, rough = 0.5, indoor = 0): HeroSurface => ({ mat: 'emissive', tint, glow: 0, rough, wear: 0, indoor });

export const S = {
  mullion: { mat: 'aluminium', tint: '#6e7e8a', rough: 0.35, wear: 0, ao: 1.5 },
  transom: { mat: 'aluminium', tint: '#6e7e8a', rough: 0.35, wear: 0, ao: 1.5 },
  coping: { mat: 'aluminium', tint: '#8d979c', rough: 0.4 },
  pale: coat('#c4c1ba', 0.8),
  soffit: coat('#bdbab3', 0.85),
  clad: coat('#c6c8ca', 0.45),
  clad2: coat('#c0c2c4', 0.45),
  col: coat('#c4c6c8', 0.4),
  joint: coat('#6e7072', 0.7),
  screen: { mat: 'perforated', tint: '#74777a', scale: 0.8, rough: 0.6 },
  fin: coat('#b4b6b8', 0.4),
  steel: { mat: 'steel-brushed', tint: '#d0d2d4', rough: 0.4 },
  dark: coat('#5a5c5f', 0.6),
  void: { mat: 'concrete', tint: '#2a2b2d', ao: 0.6 },
  podSoffit: coat('#b4b6b8', 0.6),
  paving: { mat: 'paving', tint: '#a09d97' },
  asphalt: { mat: 'concrete', tint: '#48494b', wear: 0.4 },
  deck: { mat: 'timber', tint: '#8a7460' },
  grey: { mat: 'concrete', tint: '#9a9b9d', wear: 0.2 },
  roof: { mat: 'roof', tint: '#6f6e6a' },
  glass: { mat: 'glass-clear', tint: '#c9d6d8' },
  crownGlass: { mat: 'glass-clear', tint: '#9fb4c0' },
  water: { mat: 'spandrel', tint: '#1f3a3c', rough: 0.05 },
  leaf: { mat: 'foliage', tint: '#6c9a44', ao: 2, scale: 0.6 },
  leaf2: { mat: 'foliage', tint: '#5c8a3a', ao: 2, scale: 0.6 },
  bark: { mat: 'concrete', tint: '#5a4a3c' },
  blackStone: { mat: 'granite-polished', tint: '#2e2f31' },
  timber: { mat: 'timber' },
  white: { mat: 'plaster', tint: '#d9d6cf' },
  red: coat('#a3262a'),
  gold: { mat: 'emissive', tint: '#e8a830', glow: 0.55, glowColor: '#ffb040' },
  plant: coat('#8a8d8e', 0.6),
  louvre: { mat: 'louvre', tint: '#6a6e70' },
} satisfies Record<string, HeroSurface>;

export const lamp = (c: Hex = '#ffd9a8', glow = 1.2, indoor = 0): HeroSurface => ({ mat: 'emissive', tint: '#e8e4dc', glow, glowColor: c, indoor });
/** Surface inside a modelled interior; lit by the lights placed there. */
export const lit = (mat: HeroSurface['mat'], tint: Hex): HeroSurface => ({ mat, tint, indoor: 1, wear: 0 });

export const ALL = SIDES.all;

export const frames = (ring: Vec2[]): HeroFrame[] => { const r = orient(ring); return r.map((a, i) => frameOn(a, r[(i + 1) % r.length])); };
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
export const nrm = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
export const tan = (f: HeroFrame, k = 1): Vec3 => [f.t[0] * k, 0, f.t[1] * k];

/** Extrude a (d, h) profile along s. Profile runs so that the outside is on the right going up the front. */
export function sweep(m: HeroMesh, f: HeroFrame, s0: number, s1: number, prof: Vec2[], caps = false) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [d0, h0] = prof[i], [d1, h1] = prof[i + 1];
    m.quad(at(f, s0, h0, d0), at(f, s1, h0, d0), at(f, s1, h1, d1), at(f, s0, h1, d1), [s0, h0]);
  }
  if (caps) { face(m, prof.map(([d, h]) => at(f, s0, h, d)), tan(f, -1)); face(m, prof.map(([d, h]) => at(f, s1, h, d)), tan(f, 1)); }
}
/** Extrude an (s, d) profile vertically; profile runs left to right across the front. */
export function post(m: HeroMesh, f: HeroFrame, h0: number, h1: number, prof: Vec2[]) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [s0, d0] = prof[i], [s1, d1] = prof[i + 1];
    m.quad(at(f, s0, h0, d0), at(f, s1, h0, d1), at(f, s1, h1, d1), at(f, s0, h1, d0), [s0, h0]);
  }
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
/** Box with chamfered vertical edges. */
export function pier(k: K, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.06, top = false) {
  if (k.lod) { k.m.box(f, s0, h0, d0, s1, h1, d1, 15 | (top ? 16 : 0)); return; }
  const r: Vec2[] = [[s0, d0 + c], [s0, d1 - c], [s0 + c, d1], [s1 - c, d1], [s1, d1 - c], [s1, d0 + c], [s1 - c, d0], [s0 + c, d0]];
  post(k.m, f, h0, h1, [...r, r[0]]);
  if (top) k.m.cap(r.map(([s, d]) => xz(f, s, d)), h1);
}
/** Box with a chamfered top and bottom front edge. */
export function ledge(k: K, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.04) {
  if (k.lod) { k.m.box(f, s0, h0, d0, s1, h1, d1, 49); return; }
  sweep(k.m, f, s0, s1, [[d0, h0], [d1 - c, h0], [d1, h0 + c], [d1, h1 - c], [d1 - c, h1], [d0, h1]], true);
}
/** Band around a ring between two insets. */
export function band(m: HeroMesh, outer: Vec2[], inner: Vec2[], y: number, down = false) {
  const o = orient(outer), i = orient(inner);
  for (let j = 0; j < o.length; j++) {
    const n = (j + 1) % o.length;
    face(m, [[o[j][0], y, o[j][1]], [o[n][0], y, o[n][1]], [i[n][0], y, i[n][1]], [i[j][0], y, i[j][1]]], [0, down ? -1 : 1, 0]);
  }
}
export function walls(m: HeroMesh, ring: Vec2[], y0: number, y1: number, inward = false) {
  for (const f of frames(ring)) {
    if (inward) m.quad(at(f, f.len, y0), at(f, 0, y0), at(f, 0, y1), at(f, f.len, y1)); else m.rect(f, 0, y0, f.len, y1);
  }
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
/** One folded leaf spray, double-sided, shaded with an upward-biased normal. */
function spray(pos: Vec3[], nr: Vec3[], uv: Vec2[], idx: number[], c: Vec3, out: Vec3, l: number, w: number, r: Rng) {
  const side = norm3([-out[2] + r.range(-0.3, 0.3), r.range(-0.5, 0.5), out[0] + r.range(-0.3, 0.3)]);
  const P = (a: number, b: number, u = 0): Vec3 => [c[0] + out[0] * a + side[0] * b, c[1] + out[1] * a + side[1] * b + u, c[2] + out[2] * a + side[2] * b];
  const n = norm3([out[0] * 0.5, Math.max(0.5, out[1] + 0.8), out[2] * 0.5]), i = pos.length, o = r.range(0, 3);
  pos.push(P(-l * 0.5, 0), P(0, w, -l * 0.12), P(l * 0.6, 0, -l * 0.1), P(0, -w, -l * 0.12));
  for (let j = 0; j < 4; j++) nr.push(n);
  uv.push([o, 0], [o + l * 0.5, w], [o + l, 0], [o + l * 0.5, -w]);
  idx.push(i, i + 1, i + 2, i, i + 2, i + 3, i, i + 2, i + 1, i, i + 3, i + 2);
}
/** Foliage mass: a small core wrapped in leaf sprays. */
export function clump(k: K, x: number, y: number, z: number, rx: number, ry: number, r: Rng, sprays = 26, indoor = 0) {
  const m = k.m;
  if (k.lod === 2) return;
  const surf = r.chance(0.5) ? S.leaf : S.leaf2;
  m.use(indoor ? { ...surf, indoor } : surf);
  const n = k.lod ? 6 : 7, rows = k.lod ? 3 : 4, pos: Vec3[] = [], nr: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  const ph = r.range(0, 6), core = k.lod ? 1 : 0.72;
  for (let j = 0; j <= rows; j++) {
    const v = -0.7 + (j / rows) * (Math.PI / 2 + 0.7);
    for (let i = 0; i <= n; i++) {
      const a = (i % n) / n * Math.PI * 2 + ph, wob = (j === rows ? 1 : 0.85 + 0.25 * Math.abs(Math.sin(i % n * 2.7 + j * 1.9 + ph))) * core;
      const c = Math.cos(v), nx = Math.cos(a) * c, nz = -Math.sin(a) * c, ny = Math.sin(v);
      pos.push([x + nx * rx * wob, y + ny * ry * wob, z + nz * rx * wob]); nr.push(norm3([nx * 0.6, ny + 0.7, nz * 0.6])); uv.push([a * rx, v * ry]);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const q = j * (n + 1) + i; idx.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1); }
  if (!k.lod) for (let i = 0; i < sprays; i++) {
    const a = i * 2.4 + ph, v = -0.4 + (i / sprays) * 1.8, c = Math.cos(v);
    const o: Vec3 = [Math.cos(a) * c, Math.sin(v), Math.sin(a) * c], d = r.range(0.8, 1.0), l = rx * r.range(0.45, 0.7);
    spray(pos, nr, uv, idx, [x + o[0] * rx * d, y + o[1] * ry * d, z + o[2] * rx * d], norm3([o[0] + r.range(-0.4, 0.4), o[1] * 0.6 + 0.2, o[2] + r.range(-0.4, 0.4)]), l, l * 0.32, r);
  }
  m.raw(pos, nr, uv, idx);
}
export function shrub(k: K, x: number, y: number, z: number, s: number, r: Rng, sprays = 22) {
  if (k.lod === 2) return;
  clump(k, x, y + s * 0.45, z, s, s * 0.85, r, sprays);
}
export function tree(k: K, x: number, y: number, z: number, h: number, r: Rng, indoor = 0) {
  if (k.lod === 2) return;
  const bark = indoor ? { ...S.bark, indoor } : S.bark;
  k.m.use(bark); k.m.cyl(x, z, 0.08, y, y + h * 0.6, k.lod ? 4 : 6, 0.05, false);
  const n = k.lod ? 1 : 4;
  for (let i = 0; i < n; i++) {
    const a = i * 1.6 + r.range(0, 1), o = k.lod ? 0 : h * 0.2;
    const p: Vec3 = [x + Math.cos(a) * o, y + h * r.range(0.68, 0.88), z + Math.sin(a) * o];
    if (!k.lod) { k.m.use(bark); beam(k.m, [x, y + h * 0.5, z], p, 0.05); }
    clump(k, p[0], p[1], p[2], h * (k.lod ? 0.3 : 0.2), h * 0.16, r, 24, indoor);
  }
}
/** Grid of cladding panels with recessed joints. */
export function panels(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, pw = 2.2, ph = 1.4, a: HeroSurface = S.clad, b: HeroSurface = S.clad2) {
  const m = k.m;
  if (k.lod) { m.use(a); m.rect(f, s0, h0, s1, h1, d); return; }
  m.use(S.joint); m.rect(f, s0, h0, s1, h1, d - 0.03);
  const nx = Math.max(1, Math.round((s1 - s0) / pw)), ny = Math.max(1, Math.round((h1 - h0) / ph)), w = (s1 - s0) / nx, h = (h1 - h0) / ny, e = 0.01;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    m.use((i * 7 + j * 3) % 5 < 2 ? b : a);
    m.box(f, s0 + i * w + e, h0 + j * h + e, d - 0.03, s0 + (i + 1) * w - e, h0 + (j + 1) * h - e, d, 1 | 16 | 32 | 4 | 8);
  }
}
