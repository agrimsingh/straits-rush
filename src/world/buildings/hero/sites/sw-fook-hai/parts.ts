// Fittings, signs and furniture.
import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { ART } from './art';
import type { Kit, P2 } from './kit';
import { cloth, lamp, M, paint, vary } from './look';
import { on as plan } from './plan';

export const out = (f: HeroFrame, k = 1): Vec3 => [f.n[0] * k, 0, f.n[1] * k];
/** Frame perpendicular to f at s, starting at depth d and running outward; faces +s when dir > 0. */
export function across(f: HeroFrame, s: number, d: number, len: number, dir: number): HeroFrame {
  return dir > 0 ? frameOn(plan(f, s, d + len), plan(f, s, d)) : frameOn(plan(f, s, d), plan(f, s, d + len));
}
/** Frame turned by `a` radians about (s, d), with s = 0 at the pivot. */
export function turned(f: HeroFrame, s: number, d: number, a: number): HeroFrame {
  const o = plan(f, s, d), c = Math.cos(a), n = Math.sin(a), t: Vec2 = [f.t[0] * c - f.n[0] * n, f.t[1] * c - f.n[1] * n];
  return frameOn(o, [o[0] + t[0], o[1] + t[1]]);
}

let seedN = 1;
export const reseed = () => { seedN = 1; };
const rngAt = (s: number, h: number) => new Rng(Math.round(s * 131 + h * 977) * 7919 + seedN);

export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul(Math.round(a * 10) | 0, 374761393) ^ Math.imul(Math.round(b * 10) | 0, 668265263) ^ Math.imul(Math.round(c * 10) | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const arc = (c: number, y: number, r: number, n: number, a0 = 0, a1 = Math.PI): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(a) * r, y + Math.sin(a) * r]; });
export const disc = (c: number, y: number, r: number, n = 16): P2[] => arc(c, y, r, n, 0, Math.PI * 2).slice(0, n);

/** Retractable canvas awning. */
export function awning(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, proj: number, col: Hex, o: { d0?: number; val?: number; scallop?: boolean; art?: string } = {}) {
  const d0 = o.d0 ?? 0, d1 = d0 + proj, val = o.val ?? 0.2, up: Vec3 = [f.n[0], 2, f.n[1]];
  if (o.art && !k.far) k.pic(o.art, f, s0, h1 - val, s1, h1, d1 + 0.02, 0.25, { mat: 'fabric', rough: 0.9 });
  k.use(cloth(col));
  if (!k.near) {
    k.sheet(f, [s0, h1, d1], [s1, h1, d1], [s1, h0, d0], [s0, h0, d0], up);
    if (val > 0) k.sheet(f, [s0, h1 - val, d1], [s1, h1 - val, d1], [s1, h1, d1], [s0, h1, d1], out(f));
    return;
  }
  const W = s1 - s0, bays = Math.max(2, Math.round(W / 1.6)), r = rngAt(s0, h0);
  for (let i = 0; i < bays; i++) {
    const a = s0 + (W * i) / bays, b = s0 + (W * (i + 1)) / bays, sag = r.range(0.05, 0.08), ph = r.range(0, 6);
    const c = shadeHex(col, r.range(0.97, 1.03));
    k.use(cloth(c, r.range(0.6, 1)));
    // Canvas bellies between the ribs and creases toward the corners.
    k.grid(f, 6, 4, (u, v) => { const e = Math.sin(u * Math.PI) * Math.sin(v * Math.PI); return [a + (b - a) * u, h1 + (h0 - h1) * v - sag * e + 0.012 * e * Math.sin(u * 13 + v * 7 + ph), d1 - proj * v]; }, up, true);
    if (val > 0) {
      const sc = Math.max(2, Math.round((b - a) / 0.4));
      const V = (u: number, v: number): Vec3 => {
        const drop = val + (o.scallop ? 0.05 * Math.sin(((u * sc) % 1) * Math.PI) : 0.02 * Math.sin(u * Math.PI));
        return [a + (b - a) * u, h1 - drop * (1 - v), d1 + (o.art ? 0 : (1 - v) * 0.025 * Math.sin(u * Math.PI * 4 + ph))];
      };
      if (o.art) k.grid(f, 1, 1, V, out(f, -1));
      else {
        k.grid(f, o.scallop ? sc * 4 : 8, 1, (u, v) => V(u, 0.18 + v * 0.82), out(f), true);
        k.use(cloth(shadeHex(c, 0.85), 0.9)); k.grid(f, o.scallop ? sc * 4 : 8, 1, (u, v) => V(u, v * 0.18), out(f), true);
      }
    }
  }
  k.use(M.steel);
  k.stick(f, [s0, h1 - 0.04, d1 - 0.04], [s1, h1 - 0.04, d1 - 0.04], 0.025, 5);
  k.stick(f, [s0, h0 - 0.05, d0 + 0.06], [s1, h0 - 0.05, d0 + 0.06], 0.05, 6);
  for (let i = 1; i < bays; i++) { const s = s0 + (W * i) / bays; k.stick(f, [s, h0 - 0.04, d0], [s, h1 - 0.04, d1 - 0.04], 0.018, 4); }
  // Stitched seams over the ribs.
  k.use(cloth(shadeHex(col, 0.86), 1));
  for (let i = 1; i < bays; i++) { const s = s0 + (W * i) / bays; k.quadT(k.p(f, s - 0.03, h1 + 0.008, d1), k.p(f, s + 0.03, h1 + 0.008, d1), k.p(f, s + 0.03, h0 + 0.008, d0), k.p(f, s - 0.03, h0 + 0.008, d0), up); }
  k.use(M.steel);
  for (const s of [s0 + 0.12, s1 - 0.12]) k.stick(f, [s, h1 - 0.45, d0], [s, h1 - 0.03, d1 - 0.05], 0.022, 4);
}

/** Air-con condenser on braced wall brackets, with insulated refrigerant lines. */
export function ac(k: Kit, f: HeroFrame, s: number, h: number, o: { d?: number; fine?: boolean } = {}) {
  if (k.far) return;
  const d = o.d ?? 0.12, r = rngAt(s, h), w = 0.42, ht = 0.6, e = d + 0.32, v = r.int(0, 2);
  const body = paint((['#cfcdc6', '#c6c1b7', '#d3d1cb'] as Hex[])[v], { wear: 0.6, rough: 0.6 });
  k.use(body);
  if (!k.near) { k.box(f, s - w, h, d, s + w, h + ht, e, 29); return; }
  if (o.fine) k.soft(f, s - w, h, d, s + w, h + ht, e, 0.02, 63); else k.box(f, s - w, h, d, s + w, h + ht, e, 62);
  const i = o.fine ? 0.02 : 0; k.pic(`ac${v}`, f, s - w + i, h + i, s + w - i, h + ht - i, e + 0.006);
  k.use(o.fine ? M.galv : M.iron);
  for (const q of [-0.28, 0.28]) {
    k.box(f, s + q - 0.02, h - 0.04, d - 0.12, s + q + 0.02, h, e + 0.04, 44);
    k.stick(f, [s + q, h - 0.32, d - 0.1], [s + q, h - 0.03, e - 0.06], 0.016, 3);
    if (o.fine) k.box(f, s + q - 0.025, h - 0.38, d - 0.12, s + q + 0.025, h + 0.05, d - 0.09, 13);
  }
  // Refrigerant pair in foam lagging, looping out of the side and back into the wall.
  const x = s + w, y = h + 0.14, up = r.range(0.1, 0.35);
  k.use(paint(r.chance(0.6) ? '#2e2d2c' : '#bdbab2', { wear: 0.6, rough: 0.9 }));
  k.tube(f, [[x - 0.02, y, d + 0.14], [x + 0.1, y - 0.02, d + 0.12], [x + 0.16, y + 0.08, d + 0.04], [x + 0.17, y + up, d - 0.07], [x + 0.17, y + up + 0.08, d - 0.12]], o.fine ? 0.035 : 0.03, o.fine ? 6 : 3);
  if (o.fine) {
    k.use(M.pvc); k.tube(f, [[x - 0.1, h, d + 0.1], [x - 0.05, h - 0.12, d + 0.05], [x + 0.05, h - 0.2, d - 0.08], [x + 0.08, h - 0.6, d - 0.08]], 0.012, 4);
  }
}

export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, m: HeroSurface = M.pvc, d = 0.1, r = 0.055) {
  if (!k.near) return;
  k.use(m); k.post(f, s, d, r, h0, h1, 8, r, false);
  k.use(vary(m, 0.85)); for (let h = h0 + 1; h < h1 - 0.3; h += 2.2) k.box(f, s - r - 0.03, h, 0, s + r + 0.03, h + 0.05, d + r + 0.01, 29);
}

export function cctv(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  if (!k.near) return;
  k.use(paint('#d8d6d0')); k.box(f, s - 0.02, h - 0.02, d, s + 0.02, h + 0.02, d + 0.15, 60);
  const g = turned(f, s, d + 0.2, 0.5); k.soft(g, -0.05, h - 0.05, -0.12, 0.05, h + 0.05, 0.12, 0.02, 63);
  k.use(M.void); k.rect(g, -0.03, h - 0.03, 0.03, h + 0.03, 0.125);
}
/** Small louvred vent. */
export function vent(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, m: HeroSurface = M.pvc, d = 0) {
  if (k.far) return;
  k.use(M.void); k.rect(f, s0, h0, s1, h1, d + (k.near ? 0.01 : 0.04));
  if (!k.near) return;
  k.use(m);
  for (let h = h0 + 0.02; h < h1 - 0.06; h += 0.09) k.quad(k.p(f, s0, h, d + 0.05), k.p(f, s1, h, d + 0.05), k.p(f, s1, h + 0.07, d + 0.015), k.p(f, s0, h + 0.07, d + 0.015));
  k.box(f, s0 - 0.05, h1, d, s1 + 0.05, h1 + 0.05, d + 0.06, 61); k.box(f, s0 - 0.05, h0 - 0.05, d, s1 + 0.05, h0, d + 0.06, 61);
}

/** Potted plant built from many small curved leaves on stems. */
export function potted(k: Kit, f: HeroFrame, s: number, h: number, d: number, size = 1, o: { pot?: Hex; indoor?: boolean; tall?: number } = {}) {
  if (!k.near) return;
  const r = rngAt(s + d, h), I = (m: HeroSurface): HeroSurface => (o.indoor ? { ...m, indoor: 1, glow: 0.08, glowColor: '#ffcf98', bounce: 0 } : m);
  const ph = 0.42 * size, pr = 0.24 * size;
  k.use(I(paint(o.pot ?? '#4a4642', { rough: 0.75 })));
  k.lathe2(f, s, d, [[pr * 0.7, h], [pr * 0.95, h + ph * 0.8], [pr * 1.05, h + ph * 0.85], [pr * 1.05, h + ph], [pr * 0.9, h + ph], [pr * 0.9, h + ph * 0.9]], 14);
  k.use(I({ mat: 'soil' })); k.post(f, s, d, pr * 0.9, h + ph * 0.88, h + ph * 0.9, 10);
  const [cx, cy, cz] = k.p(f, s, h + ph * 0.9, d), H = (o.tall ?? 0.9) * size;
  const tones: Hex[] = ['#3d5229', '#4a5f30', '#344726'];
  for (let t = 0; t < 3; t++) {
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i < 34; i++) {
      const a = r.range(0, 6.283), ca = Math.cos(a), sa = Math.sin(a), u = r.next();
      const rad = (0.08 + 0.3 * Math.sin(0.4 + u * 2.4) * r.range(0.5, 1)) * size, y = cy + H * (0.15 + 0.85 * u);
      const L = r.range(0.15, 0.23) * size, W = L * 0.32, lift = r.range(-0.1, 0.7), roll = r.range(-0.5, 0.5);
      const bx = cx + ca * rad * 0.7, bz = cz + sa * rad * 0.7, b = pos.length;
      const P = (q: number, w: number): Vec3 => [bx + ca * L * q - sa * w, y + L * (lift * q - 0.35 * q * q) + w * roll, bz + sa * L * q + ca * w];
      pos.push(P(0, 0), P(0.45, W), P(1, 0), P(0.45, -W), P(0.5, 0));
      pos[b + 4][1] += L * 0.08;
      const n: Vec3 = [ca * 0.55, 0.83, sa * 0.55];
      for (let j = 0; j < 5; j++) { nn.push(n); uv.push([i * 0.37 + j * 0.05, t + j * 0.04]); }
      idx.push(b, b + 1, b + 4, b + 1, b + 2, b + 4, b + 2, b + 3, b + 4, b + 3, b, b + 4, b, b + 4, b + 1, b + 1, b + 4, b + 2, b + 2, b + 4, b + 3, b + 3, b + 4, b);
    }
    k.use(I({ mat: 'foliage', tint: tones[t], rough: 0.7, detail: 0.4 })); k.m.raw(pos, nn, uv, idx);
  }
  k.use(I(paint('#4d4436')));
  for (let i = 0; i < 4; i++) { const a = i * 1.6; k.rod([cx, cy, cz], [cx + Math.cos(a) * 0.15 * size, cy + H * 0.75, cz + Math.sin(a) * 0.15 * size], 0.012, 3); }
}


export type Fin = (m: HeroSurface) => HeroSurface;
export type Chair = 'bistro' | 'slat' | 'tub';
const same: Fin = (m) => m;

/** Dining chair at (s, d); its back is toward +s of the turned frame. */
export function chair(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, seat: HeroSurface, leg: HeroSurface, kind: Chair = 'bistro') {
  const g = turned(f, s, d, a), T: Vec3 = [g.t[0], 0, g.t[1]];
  k.use(seat);
  k.box(g, -0.21, h + 0.42, -0.21, 0.21, h + 0.47, 0.21, 31);
  if (kind === 'tub') {
    // Upholstered shell wrapping the seat.
    k.grid(g, 6, 1, (u, v) => { const t = (u - 0.5) * 3.6, R = 0.23 + v * 0.04; return [Math.cos(t) * R, h + 0.45 + v * (0.2 + 0.2 * Math.cos(t * 0.8)), Math.sin(t) * R]; }, T, true);
  } else if (kind === 'slat') {
    for (const q of [-0.13, 0, 0.13]) k.box(g, 0.2, h + 0.55, q - 0.035, 0.22, h + 0.85, q + 0.035, 12);
    k.box(g, 0.19, h + 0.82, -0.21, 0.23, h + 0.92, 0.21, 63);
  } else k.grid(g, 3, 1, (u, v) => { const q = u * 2 - 1; return [0.2 + 0.06 * (1 - q * q) + v * 0.04, h + 0.64 + v * 0.22, q * 0.21]; }, T, true);
  k.use(leg);
  for (const q of [-0.18, 0.18]) {
    k.stick(g, [-0.2, h, q * 1.1], [-0.17, h + 0.43, q], 0.018, 3);
    k.stick(g, [0.23, h, q * 1.1], [0.21, h + (kind === 'tub' ? 0.43 : 0.86), q], 0.018, 3);
  }
}

export interface TableO { round?: boolean; fin?: Fin; four?: boolean; a?: number; seed?: number; cloth?: boolean; big?: number; lazy?: boolean; seat2?: HeroSurface; kind?: Chair; /** Dishes and drinks laid out. */ set?: boolean; /** Leave out the first chair, for banquettes. */ skip?: boolean }

export function table(k: Kit, f: HeroFrame, s: number, d: number, h: number, top: HeroSurface, seat: HeroSurface, leg: HeroSurface, o: TableO = {}) {
  const fin = o.fin ?? same, r = new Rng((o.seed ?? 1) * 131 + Math.round(s * 50 + d * 70)), a = (o.a ?? 0) + r.range(-0.08, 0.08), g = turned(f, s, d, a);
  k.use(top);
  const R0 = o.big ?? 0.42, y = h + 0.76;
  if (o.round) k.lathe2(g, 0, 0, [[R0, h + 0.72], [R0, y], [0.001, y]], o.big ? 18 : 12);
  else if (o.cloth) {
    // Tablecloth falling over the edges; the corners hang lowest.
    k.floor(g, -0.4, -0.4, 0.4, 0.4, y);
    for (let i = 0; i < 4; i++) { const q = turned(f, s, d, a + (i * Math.PI) / 2); k.grid(q, 6, 1, (u, v) => { const e = Math.abs(u * 2 - 1), o2 = 0.4 + (1 - v) * 0.04, fall = 0.14 + 0.2 * e * e; return [(u * 2 - 1) * o2, y - (1 - v) * fall, o2 + (1 - v) * (1 - e) * 0.03 * Math.sin(u * 19)]; }, out(q)); }
  } else k.box(g, -0.38, h + 0.72, -0.4, 0.38, y, 0.4, 63);
  if (o.lazy) k.lathe2(g, 0, 0, [[R0 * 0.55, y], [R0 * 0.55, y + 0.04], [0.001, y + 0.04]], 14);
  k.use(leg); k.post(g, 0, 0, 0.035, h, h + 0.72, 5, 0.035, false); k.post(g, 0, 0, 0.22, h, h + 0.03, 6, 0.18);
  const n = o.lazy ? 6 : o.four ? 4 : 2;
  k.use(fin(paint('#e2ded6', { rough: 0.4 })));
  for (let i = 0; i < n; i++) { const t = (i * Math.PI * 2) / n + (o.four ? 0.6 : 0), q = o.lazy ? R0 * 0.78 : 0.24; k.post(g, Math.cos(t) * q, -Math.sin(t) * q, 0.11, y, y + 0.012, 7); }
  if (o.set) {
    // Drinks, a shared dish, condiments and a table card.
    k.use(fin(paint(r.pick<Hex>(['#c88a2a', '#b8c4c0', '#6a2a24']), { rough: 0.3 })));
    for (const q of [-1, 1]) k.post(g, q * 0.16, q * 0.2, 0.03, y, y + 0.13, 6, 0.038);
    if (r.chance(0.7)) { k.use(fin(paint('#e2ded6'))); k.lathe2(g, 0, 0, [[0.05, y], [0.09, y + 0.07], [0.001, y + 0.06]], 8); }
    k.use(fin(paint('#8a2a22'))); k.post(g, 0.02, -0.28, 0.025, y, y + 0.14, 5, 0.02);
    k.use(fin(paint('#d8d0c0'))); k.box(g, -0.05, y, 0.24, 0.05, y + 0.08, 0.32, 31);
    k.use(fin(paint('#2a2a2a'))); k.box(g, -0.005, y, 0.12, 0.005, y + 0.2, 0.24, 12);
  } else if (!o.lazy) { k.use(fin(paint(r.pick<Hex>(['#5a3a2c', '#3c4a3a', '#b0a48c'])))); k.post(g, 0, -0.24, 0.035, y, y + 0.18, 5, 0.02); }
  for (let i = o.skip ? 1 : 0; i < n; i++) {
    const b = a + (i * Math.PI * 2) / n + (o.four ? 0.6 : 0), R = R0 + 0.2 + r.range(-0.04, 0.06);
    const [x, , z] = k.p(turned(f, s, d, b), R, 0, 0), dx = x - f.o[0], dz = z - f.o[1];
    // Convert back into f's (possibly skewed) coordinates.
    const det = f.t[0] * f.n[1] - f.t[1] * f.n[0];
    chair(k, f, (dx * f.n[1] - dz * f.n[0]) / det, (f.t[0] * dz - f.t[1] * dx) / det, h, b + r.range(-0.2, 0.2), i % 2 && o.seat2 ? o.seat2 : seat, leg, o.kind);
  }
}

export function stool(k: Kit, f: HeroFrame, s: number, d: number, h: number, seat: HeroSurface, leg: HeroSurface) {
  k.use(seat); k.lathe2(f, s, d, [[0.17, h + 0.72], [0.17, h + 0.78], [0.001, h + 0.78]], 8);
  k.use(leg); k.post(f, s, d, 0.025, h, h + 0.72, 4, 0.025, false); k.post(f, s, d, 0.17, h, h + 0.03, 6, 0.14);
}

const glowOf = (c: Hex, g: number, tint: Hex, indoor: boolean): HeroSurface => (indoor ? { ...lamp(c, g, tint), indoor: 1 } : lamp(c, g, tint));

export function pendant(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex, r = 0.17, shade: HeroSurface = M.iron, indoor = true) {
  const y = ceil - drop;
  k.use(M.iron); k.post(f, s, d, 0.01, y, ceil, 3, 0.01, false);
  k.use(shade); k.lathe2(f, s, d, [[r, y - 0.18], [r * 0.7, y - 0.07], [0.03, y]], 10);
  k.use(glowOf(glow, 1.5, '#efe4cc', indoor)); k.lathe2(f, s, d, [[0.001, y - 0.25], [r * 0.45, y - 0.22], [r * 0.9, y - 0.17]], 8);
}

/** Glowing drum shade hung from the ceiling. */
export function drum(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex, r = 0.24) {
  const y = ceil - drop;
  k.use(M.iron); k.post(f, s, d, 0.01, y, ceil, 3, 0.01, false);
  k.use(glowOf(glow, 0.8, '#e4d2ae', true)); k.lathe2(f, s, d, [[0.001, y - 0.2], [r, y - 0.2], [r, y]], 14);
}

/** Ribbed paper lantern. */
export function lantern(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex = '#ff7a00', r = 0.16, indoor = false) {
  const y = ceil - drop, L = r * 2.6;
  k.use(M.iron); k.post(f, s, d, 0.01, y, ceil, 3, 0.01, false); k.post(f, s, d, r * 0.5, y - 0.03, y, 6, r * 0.5, false);
  k.use(glowOf(glow, indoor ? 0.5 : 0.8, '#e0701a', indoor));
  k.lathe2(f, s, d, [[0.001, y - L], [r * 0.55, y - L], [r * 0.95, y - L * 0.75], [r, y - L * 0.5], [r * 0.95, y - L * 0.25], [r * 0.5, y - 0.03]], 8);
}

/** Bare bulb on a flex. */
export function bulb(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, drop: number, glow: Hex = '#ffb060', indoor = false) {
  const y = ceil - drop;
  k.use(M.iron); k.post(f, s, d, 0.008, y, ceil, 3, 0.008, false);
  k.use(glowOf(glow, 2.2, '#e8d8b8', indoor)); k.lathe2(f, s, d, [[0.001, y - 0.12], [0.05, y - 0.07], [0.02, y]], 6);
}


/** Framed signboard `w` wide, centred on (c, h). */
export function board(k: Kit, f: HeroFrame, art: string, c: number, h: number, w: number, d: number, glow = 0.5, o: Partial<HeroSurface> = {}, edge: HeroSurface = M.iron, t = 0.1) {
  const ht = w / ART[art][0];
  if (k.far) return;
  k.use(edge); k.box(f, c - w / 2 - 0.03, h - ht / 2 - 0.03, d, c + w / 2 + 0.03, h + ht / 2 + 0.03, d + t, 60);
  k.pic(art, f, c - w / 2, h - ht / 2, c + w / 2, h + ht / 2, d + t, glow, o);
}

/** Lightbox on by day. */
export const DAY: Partial<HeroSurface> = { indoor: 0.7, bounce: 0.2 };

/** Free-standing menu lightbox. */
export function stand(k: Kit, f: HeroFrame, s: number, d: number, h: number, a: number, art: string, ht = 1.1) {
  if (!k.near) return;
  const g = turned(f, s, d, a), w = (ht * ART[art][0]) / 2, y0 = h + 0.35, y1 = y0 + ht;
  k.contact(g, 0, 0, h, 0.5, 0.4);
  k.use(M.iron);
  k.box(g, -w - 0.03, y0 - 0.03, -0.05, w + 0.03, y1 + 0.03, 0.05, 63);
  k.box(g, -w * 0.8, h, -0.2, w * 0.8, h + 0.05, 0.2, 31);
  for (const q of [-w * 0.6, w * 0.6]) k.box(g, q - 0.02, h, -0.02, q + 0.02, y0, 0.02, 15);
  for (const q of [g, turned(g, 0, 0, Math.PI)]) k.pic(art, q, -w, y0, w, y1, 0.058, 0.4, DAY);
}

/** Stainless guard rail with rounded panel frames. */
export function rail(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / 1.7)), w = (s1 - s0) / n, top = h + 1.0, r = 0.12;
  k.use(M.steel);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w + 0.04, b = a + w - 0.08;
    k.tube(f, [[a, h, d], [a, top - r, d], [a + r * 0.3, top - r * 0.3, d], [a + r, top, d], [b - r, top, d], [b - r * 0.3, top - r * 0.3, d], [b, top - r, d], [b, h, d]], 0.025, 5);
    k.stick(f, [a, h + 0.5, d], [b, h + 0.5, d], 0.018, 4);
    k.box(f, a - 0.05, h, d - 0.05, a + 0.05, h + 0.02, d + 0.05, 31); k.box(f, b - 0.05, h, d - 0.05, b + 0.05, h + 0.02, d + 0.05, 31);
  }
}

/** Square market umbrella. */
export function umbrella(k: Kit, f: HeroFrame, s: number, d: number, h: number, R: number, col: Hex, a = 0) {
  if (k.far) return;
  const g = turned(f, s, d, a), y = h + 2.35, top = y + 0.55;
  k.use(cloth(col));
  for (let i = 0; i < 4; i++) {
    const q = turned(g, 0, 0, (i * Math.PI) / 2);
    if (!k.near) { k.sheet(q, [-R, y, R], [R, y, R], [0.05, top, 0.05], [-0.05, top, 0.05]); continue; }
    k.grid(q, 6, 3, (u, v) => { const e = u * 2 - 1, rr = R * (1 - v * 0.97), sag = 0.07 * (1 - e * e) * (1 - v * 0.6); return [e * rr, y + (top - y) * v - sag, rr - sag]; }, [0, 1, 0], true);
    k.grid(q, 4, 1, (u, v) => { const e = u * 2 - 1; return [e * R, y - 0.07 * (1 - e * e) - (1 - v) * 0.16, R - 0.07 * (1 - e * e)]; }, out(q), true);
  }
  if (!k.near) return;
  k.use(M.iron);
  k.post(g, 0, 0, 0.03, h, top, 6, 0.03, false);
  k.box(g, -0.3, h, -0.3, 0.3, h + 0.1, 0.3, 31);
  for (let i = 0; i < 4; i++) { const q = turned(g, 0, 0, (i * Math.PI) / 2); k.stick(q, [0, top - 0.05, 0], [R, y - 0.03, R], 0.015, 3); }
}

/** Square recessed fitting in the soffit. */
export function fitting(k: Kit, f: HeroFrame, s: number, d: number, ceil: number, p = 0, col: Hex = '#eef2ff') {
  if (!k.near) return;
  k.use(paint('#8a867e', { bounce: 0.7, fill: 0.04 })); k.floor(f, s - 0.3, d - 0.3, s + 0.3, d + 0.3, ceil - 0.01, true);
  k.use({ ...lamp(col, 1.2, '#7c7a76'), bounce: 0.6, fill: 0.03 }); k.floor(f, s - 0.25, d - 0.25, s + 0.25, d + 0.25, ceil - 0.02, true);
  k.use(paint('#6a6864', { bounce: 0.6, fill: 0.03 }));
  for (const q of [-0.12, 0, 0.12]) k.floor(f, s - 0.25, d + q - 0.012, s + 0.25, d + q + 0.012, ceil - 0.03, true);
  if (p) k.light(k.p(f, s, ceil - 0.6, d), col, p, 7, [0, -1, 0], 1.2);
}

/** Roller shutter in a recess. */
export function shutter(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number) {
  k.use(M.shutter);
  if (!k.near) { k.rect(f, s0, h0, s1, h1, d); return; }
  k.run(f, s0, h0, s1, h1 - 0.3, d - 0.15, 2.5);
  k.use(M.mullL); k.reveal(f, s0, h0, s1, h1, d - 0.15, d);
  k.box(f, s0, h1 - 0.3, d - 0.15, s1, h1, d + 0.05, 33);
  for (const s of [s0, s1 - 0.07]) k.box(f, s, h0, d - 0.15, s + 0.07, h1 - 0.3, d - 0.05, 13);
}

/** Louvre bank. */
export function louvres(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, fine = false) {
  if (!k.near || !fine) { k.use(M.louvre); k.run(f, s0, h0, s1, h1, d + 0.01, Math.max(1, h1 - h0)); return; }
  vent(k, f, s0, h0, s1, h1, M.mullL, d);
}

/** Cheap condenser for the upper floors. */
export function acFar(k: Kit, f: HeroFrame, s: number, h: number, d: number) {
  if (!k.near) return;
  const v = Math.floor(hash(s, h, f.o[0]) * 3);
  k.inst(`ac${v}`, f, s, h, d, (q, L) => {
    q.use(paint((['#c8c6c0', '#bdb9b0', '#cfcfcb'] as Hex[])[v], { wear: 0.6 }));
    q.box(L, -0.42, 0, 0.05, 0.42, 0.6, 0.36, 60);
    q.pic(`ac${v}`, L, -0.42, 0, 0.42, 0.6, 0.36);
    q.use(M.iron); for (const x of [-0.28, 0.28]) q.box(L, x - 0.02, -0.05, 0, x + 0.02, 0, 0.4, 44);
  });
}
