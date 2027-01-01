// Hero stall interiors: modelled fittings and equipment dressed with photographic textures and layered
// cut-outs, lit per vertex by the stall's own lamps with cast shadows and corner occlusion.
import { rng, type Surface } from '../_kit/kit';
import { N_SIGNS, isDrinks, stripFor, stripUV, type UV } from './atlas';
import type { Front } from './fronts';
import type { Geo, P3 } from './geo';
import { HERO, HERO_H, HERO_W } from './heromap';
import type { Look } from './look';

type V3 = [number, number, number];
type Rand = () => number;
const pick = <T,>(a: readonly T[], R: Rand) => a[Math.floor(R() * a.length) % a.length];

/** UV rectangle of a panel, optionally a sub-rectangle in 0..1 (origin top left). */
export function heroUV(name: string, a = 0, b = 0, c = 1, d = 1, flip = false): UV {
  const [x, y, w, h] = HERO[name], m = name.includes(':') ? 0 : 4;
  const u0 = (x + m + (w - 2 * m) * a) / HERO_W, u1 = (x + m + (w - 2 * m) * c) / HERO_W;
  const v1 = 1 - (y + m + (h - 2 * m) * b) / HERO_H, v0 = 1 - (y + m + (h - 2 * m) * d) / HERO_H;
  return flip ? [u1, v0, u0, v1] : [u0, v0, u1, v1];
}
/** Panel cropped to an aspect ratio, keeping the crop at `at`. */
export function fitUV(name: string, aspect: number, at = 0.5, flip = false): UV {
  const [, , w, h] = HERO[name], k = aspect / (w / h);
  if (k < 1) { const o = (1 - k) * at; return heroUV(name, o, 0, o + k, 1, flip); }
  const o = (1 - 1 / k) * at; return heroUV(name, 0, o, 1, o + 1 / k, flip);
}
const aspect = (name: string) => HERO[name][2] / HERO[name][3];

// ---------- sprite catalogue, with real heights in metres ----------
type Item = [string, number];
const items = (sheet: string, hs: number[]): Item[] => hs.map((h, i) => [`${sheet}:${i}`, h]);
const STOCK = items('shelf-c', [0.32, 0.32, 0.2, 0.32, 0.3, 0.18, 0.24, 0.2, 0.24, 0.3, 0.3, 0.36]);
const MEAL = items('table-food', [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.13, 0.1, 0.3, 0.42]);

// ---------- light rig ----------
interface Lamp { a: V3; b: V3; k: number; r: number }
interface Occ { lo: V3; hi: V3 }

/** Lamps and occluders of one room, in the frame that was current when the rig was made. */
export class Rig {
  lamps: Lamp[] = [];
  occ: Occ[] = [];
  /** Room bounds for corner occlusion. */
  room: Occ | null = null;
  ambient = 0.1;
  /** Light entering through the opening at z = front. */
  front = 0; spill = 0;
  gain = 1;
  private o: V3; private c: number; private s: number;
  constructor(readonly g: Geo, readonly temp = 0.3) {
    this.o = [g.wx(0, 0), g.wy(0), g.wz(0, 0)];
    this.c = g.wx(1, 0) - this.o[0]; this.s = this.o[2] - g.wz(1, 0);
  }
  lamp(a: V3, b: V3, k = 1, r = 0.9) { this.lamps.push({ a, b, k, r }); }
  block(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) { this.occ.push({ lo: [x0, y0, z0], hi: [x1, y1, z1] }); }
  private blocked(p: V3, q: V3) {
    for (const { lo, hi } of this.occ) {
      let t0 = 0.02, t1 = 0.98;
      for (let i = 0; i < 3 && t0 < t1; i++) {
        const d = q[i] - p[i];
        if (Math.abs(d) < 1e-6) { if (p[i] < lo[i] || p[i] > hi[i]) t0 = 2; continue; }
        let a = (lo[i] - p[i]) / d, b = (hi[i] - p[i]) / d;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      }
      if (t0 < t1) return true;
    }
    return false;
  }
  /** Irradiance at a point of the current frame. */
  at(x: number, y: number, z: number, nx: number, ny: number, nz: number, wrap: number) {
    const g = this.g, dx = g.wx(x, z) - this.o[0], dz = g.wz(x, z) - this.o[2];
    const nwx = g.wx(x + nx, z + nz) - g.wx(x, z), nwz = g.wz(x + nx, z + nz) - g.wz(x, z);
    const n: V3 = [nwx * this.c - nwz * this.s, ny, nwx * this.s + nwz * this.c];
    const p: V3 = [dx * this.c - dz * this.s + n[0] * 0.03, g.wy(y) - this.o[1] + ny * 0.03, dx * this.s + dz * this.c + n[2] * 0.03];
    let sum = 0;
    for (const L of this.lamps) {
      const ex = L.b[0] - L.a[0], ey = L.b[1] - L.a[1], ez = L.b[2] - L.a[2], l2 = ex * ex + ey * ey + ez * ez;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - L.a[0]) * ex + (p[1] - L.a[1]) * ey + (p[2] - L.a[2]) * ez) / l2)) : 0;
      const q: V3 = [L.a[0] + ex * t, L.a[1] + ey * t, L.a[2] + ez * t];
      const vx = q[0] - p[0], vy = q[1] - p[1], vz = q[2] - p[2], d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2) + 1e-4;
      const fall = (L.k * L.r * L.r) / (d2 + 0.12);
      if (fall < 0.01) continue;
      const nd = Math.max(0, ((vx * n[0] + vy * n[1] + vz * n[2]) / d + wrap) / (1 + wrap));
      if (nd <= 0) continue;
      // two samples along the tube soften the shadow
      let vis = 1;
      if (this.occ.length) {
        const o = l2 > 0 ? 0.2 : 0;
        const q2: V3 = [L.a[0] + ex * (0.5 + (t - 0.5) * 0.3 + o), L.a[1] + ey * 0.5 + (l2 > 0 ? 0 : 0.05), L.a[2] + ez * 0.5 + (l2 > 0 ? 0 : 0.12)];
        vis = (this.blocked(p, q) ? 0.12 : 0.5) + (this.blocked(p, q2) ? 0.12 : 0.5);
      }
      sum += fall * nd * vis;
    }
    let ao = 1;
    if (this.room) {
      const { lo, hi } = this.room;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(n[i]) > 0.8) continue;
        const e = Math.min(p[i] - lo[i], i === 2 ? 9 : hi[i] - p[i]);
        ao *= 1 - 0.45 * Math.exp(-Math.max(0, e) / 0.22);
      }
    }
    for (const { lo, hi } of this.occ) {
      const e = Math.hypot(Math.max(lo[0] - p[0], 0, p[0] - hi[0]), Math.max(lo[1] - p[1], 0, p[1] - hi[1]), Math.max(lo[2] - p[2], 0, p[2] - hi[2]));
      if (e > 0 && e < 0.4) ao *= 1 - 0.35 * Math.exp(-e / 0.12);
    }
    const depth = Math.max(0, this.front - p[2]);
    const sp = this.spill * Math.exp(-depth / 1.6) * Math.max(0.15, (n[2] + 0.5) / 1.5);
    const amb = this.ambient * (0.75 + 0.25 * n[1]) * (this.room ? Math.exp(-depth / 5) : 1);
    return (sum * (0.4 + 0.6 * ao) + (amb + sp) * ao) * this.gain;
  }
}

/** Emits lit, subdivided geometry. */
class Pen {
  big = 1;
  /** Multiplier on every subdivision step. */
  coarse = 1;
  constructor(readonly g: Geo, readonly rig: Rig, readonly L: Look, readonly step = 0.3) {}
  v(p: V3, n: V3, u: number, w: number, wrap = 0.1, k = 1) {
    this.g.light = this.rig.at(p[0], p[1], p[2], n[0], n[1], n[2], wrap) * k;
    this.g.par = this.rig.temp; this.g.ao = 1;
    return this.g.v(p[0], p[1], p[2], n[0], n[1], n[2], u, w);
  }
  /** Quad a (bottom left), b, c, d, subdivided so the baked light has room. */
  quad(m: Surface, a: V3, b: V3, c: V3, d: V3, r: UV = [0, 0, 1, 1], k = 1, step = this.step) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const n: V3 = [nx, ny, nz];
    step *= this.coarse;
    const nu = Math.max(1, Math.min(14, Math.round(Math.hypot(ux, uy, uz) / step))), nv = Math.max(1, Math.min(10, Math.round(Math.hypot(vx, vy, vz) / step)));
    this.g.use(m);
    let prev: number[] = [];
    for (let j = 0; j <= nv; j++) {
      const t = j / nv, cur: number[] = [];
      for (let i = 0; i <= nu; i++) {
        const s = i / nu;
        const p = [0, 1, 2].map((q) => (a[q] + (b[q] - a[q]) * s) * (1 - t) + (d[q] + (c[q] - d[q]) * s) * t) as V3;
        cur.push(this.v(p, n, r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t, 0.1, k));
      }
      if (j) for (let i = 0; i < nu; i++) this.g.q(prev[i], prev[i + 1], cur[i + 1], cur[i]);
      prev = cur;
    }
  }
  z(m: Surface, x0: number, x1: number, y0: number, y1: number, z: number, r?: UV, k = 1, step?: number) { this.quad(m, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], r, k, step); }
  box(m: Surface, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'yz', front?: [Surface, UV], step = 0.6) {
    const Q = (f: string, a: V3, b: V3, c: V3, d: V3) => { if (!skip.includes(f)) { if (f === 'Z' && front) this.quad(front[0], a, b, c, d, front[1], 1, step); else this.quad(m, a, b, c, d, undefined, 1, step); } };
    Q('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    Q('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    Q('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    Q('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    Q('Y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    Q('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  lathe(m: Surface, prof: [number, number][], x: number, y: number, z: number, seg = 10) {
    this.g.use(m);
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, h0] = prof[k], [r1, h1] = prof[k + 1], dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh) || 1;
      let pa = -1, pb = -1;
      for (let i = 0; i <= seg; i++) {
        const an = (i / seg) * Math.PI * 2, c = Math.cos(an), s = -Math.sin(an), n: V3 = [(c * dh) / l, -dr / l, (s * dh) / l];
        const A = this.v([x + c * r0, y + h0, z + s * r0], n, i / seg, h0), B = this.v([x + c * r1, y + h1, z + s * r1], n, i / seg, h1);
        if (i) this.g.q(pa, A, B, pb);
        pa = A; pb = B;
      }
    }
  }
  /** Cut-out card bowed toward the viewer so it holds some volume. (x, y, z) is its foot, or its hook when hung. */
  card([name, h0]: Item, x: number, y: number, z: number, o: { rot?: number; hang?: boolean; s?: number; flip?: boolean; k?: number; bow?: number; lean?: number } = {}) {
    const h = h0 * (o.s ?? 1) * this.big, w = h * aspect(name), r = heroUV(name, 0, 0, 1, 1, o.flip), y0 = o.hang ? y - h : y - 0.01;
    const rot = o.rot ?? 0, c = Math.cos(rot), s = Math.sin(rot), bow = (o.bow ?? 0.18) * Math.min(w, 0.5), lean = o.lean ?? 0;
    this.g.use(this.L.heroCut);
    let prev: number[] = [];
    const N = 2;
    for (let j = 0; j <= 1; j++) {
      const t = j, cur: number[] = [];
      for (let i = 0; i <= N; i++) {
        const q = i / N, e = q * 2 - 1, lx = e * w * 0.5, lz = bow * (1 - e * e) - lean * t * h;
        const nl = e * 0.8, ny = 0.25, l = Math.hypot(nl, ny, 1);
        const n: V3 = [(nl * c + s) / l, ny / l, (-nl * s + c) / l];
        cur.push(this.v([x + lx * c + lz * s, y0 + t * h, z - lx * s + lz * c], n, r[0] + (r[2] - r[0]) * q, r[1] + (r[3] - r[1]) * t, 0.7, (o.k ?? 1) * (o.hang ? 1 : 0.8 + 0.25 * t)));
      }
      if (j) for (let i = 0; i < N; i++) this.g.q(prev[i], prev[i + 1], cur[i + 1], cur[i]);
      prev = cur;
    }
    return w;
  }
  /** Fill a run along x with standing items. */
  row(set: Item[], x0: number, x1: number, y: number, z: number, R: Rand, o: { hang?: boolean; gap?: number; s?: number; maxH?: number; jit?: number; turn?: number } = {}) {
    let x = x0 + R() * 0.05;
    for (let i = 0; i < 40; i++) {
      const it = pick(set, R), s = Math.min(o.s ?? 1, (o.maxH ?? 9) / (it[1] * this.big)) * (0.9 + R() * 0.2), w = it[1] * s * this.big * aspect(it[0]);
      if (x + w > x1) { if (x1 - x < 0.12 || i > 30) break; continue; }
      this.card(it, x + w / 2, y, z + (R() - 0.5) * (o.jit ?? 0.08), { s, hang: o.hang, flip: R() < 0.5, rot: (R() - 0.5) * (o.turn ?? 0.5) });
      x += w * 0.92 + (o.gap ?? 0.0) * (0.3 + R() * 1.4);
    }
  }
  /** A continuous photographed row of goods filling x0..x1, cropped from a random stretch of the band. */
  band(name: string, x0: number, x1: number, y: number, z: number, h: number, R: Rand, hang = false, k = 1) {
    const full = h * aspect(name), w = x1 - x0;
    if (w < 0.15) return;
    const n = Math.max(1, Math.round(w / full)), seg = w / n, u = Math.min(1, seg / full);
    for (let i = 0; i < n; i++) {
      const o = R() * (1 - u), r = heroUV(name, o, 0, o + u, 1, R() < 0.5), a = x0 + i * seg, y0 = hang ? y - h : y - 0.01;
      this.g.use(this.L.heroCut);
      const N = Math.max(1, Math.ceil(seg / (0.5 * this.coarse)));
      let prev: number[] = [];
      for (let j = 0; j <= 1; j++) {
        const t = j, cur: number[] = [];
        for (let q = 0; q <= N; q++) {
          const s = q / N;
          cur.push(this.v([a + seg * s, y0 + t * h, z + 0.03 * Math.sin(s * 9)], [0, 0.3, 0.954], r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t, 0.7, k * (hang ? 1 : 0.85 + 0.2 * t)));
        }
        if (j) for (let q = 0; q < N; q++) this.g.q(prev[q], prev[q + 1], cur[q + 1], cur[q]);
        prev = cur;
      }
    }
  }
  /** Heaped tray of food: a displaced grid carrying one tray photograph. */
  tray(i: number, x0: number, x1: number, z0: number, z1: number, y: number, heap: number, R: Rand) {
    const cx = (i % 3) / 3, cy = Math.floor((i % 9) / 3) / 3, r = heroUV('trays', cx + 0.004, cy + 0.004, cx + 0.329, cy + 0.329, R() < 0.5);
    this.g.use(this.L.heroFood);
    const N = 3, ph = R() * 6;
    let prev: number[] = [];
    for (let j = 0; j <= N; j++) {
      const cur: number[] = [], t = j / N;
      for (let q = 0; q <= N; q++) {
        const s = q / N, ex = s * 2 - 1, ez = 1 - t * 2, b = Math.max(0, 1 - Math.max(Math.abs(ex), Math.abs(ez)) ** 2.5);
        const h = heap * b * (0.8 + 0.3 * Math.sin(ph + s * 9 + t * 7)), l = Math.hypot(ex * 0.6, 1, ez * 0.6);
        cur.push(this.v([x0 + (x1 - x0) * s, y + h, z1 + (z0 - z1) * t], [(ex * 0.6) / l, 1 / l, (ez * 0.6) / l], r[0] + (r[2] - r[0]) * s, r[1] + (r[3] - r[1]) * t, 0.3));
      }
      if (j) for (let q = 0; q < N; q++) this.g.q(prev[q], prev[q + 1], cur[q + 1], cur[q]);
      prev = cur;
    }
  }
}

const sub = (a: Item[], ...i: number[]) => i.map((k) => a[k]);
const XI = (n: string, h: number): Item => [`x-${n}:0`, h];
const CRATES = XI('crates', 0.45), LADLES = XI('ladles', 0.36), BAGS = XI('plastic-bags', 0.36);
// trays that suit each cuisine
const TRAYS = [[1, 3, 4, 6, 8], [5, 4, 3, 2, 7], [3, 5, 8, 2, 1], [0, 3, 7, 4, 5], [8, 1, 2, 4, 6]];

/**
 * One stall interior between x = ±hw, from the back wall zb to the counter front zf.
 * `rich` stalls get the full dressing.
 */
export function heroStall(g: Geo, L: Look, hw: number, zb: number, zf: number, open: number, id: number, rich: boolean, F: Front) {
  const R = rng(9100 + id * 13), si = (id * 5) % N_SIGNS, cu = stripFor(si), drinks = isDrinks(si);
  const roast = si === 0 || si === 8 || si === 18 || si === 7;
  const w = hw * 2, D = zf - zb, top = Math.min(open + 0.55, 3.0), flip = id % 2 ? -1 : 1;
  const temp = [0.35, 0.8, 0.5, 1.0, 0.65][(id * 3) % 5];
  const rig = new Rig(g, temp), P = new Pen(g, rig, L, rich ? 0.42 : 0.9);
  if (!rich) P.coarse = 1.6;
  const X = (t: number) => -hw + w * (flip > 0 ? t : 1 - t); // mirrored layout
  const span = (a: number, b: number): [number, number] => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
  const back = zb + 0.04, bench = back + 0.65, by = 0.9;
  rig.room = { lo: [-hw, 0, back], hi: [hw, top, zf] };
  rig.front = zf; rig.spill = 0.12; rig.ambient = 0.05; P.big = 1.3;

  // layout along the back wall: cooking range under a hood, prep bench, tall fridge
  const [ha, hb] = span(0.03, drinks ? 0.03 : 0.5), [pa, pb] = span(drinks ? 0.03 : 0.52, 0.78), [fa, fb] = span(0.79, 0.99);
  const hoodY = 1.95, hoodZ = back + 0.85;
  const tubes: [number, number, number, number][] = [[-hw * 0.55, hw * 0.55, zf - 0.85, Math.min(open + 0.02, top - 0.1)]];
  if (D > 2.6) tubes.push([-hw * 0.4, hw * 0.4, Math.max(bench + 0.45, zf - 1.9), top - 0.12]);
  for (const [a, b, z, y] of tubes) rig.lamp([a * 0.7, y - 0.06, z], [b * 0.7, y - 0.06, z], 1.0, 0.85);
  if (!drinks) {
    rig.block(ha, hoodY, back, hb, top, hoodZ);
    rig.lamp([ha + 0.3, hoodY - 0.08, back + 0.5], [hb - 0.3, hoodY - 0.08, back + 0.5], 1.3, 0.8);
  }
  rig.block(fa, 0, back, fb, 2.0, back + 0.62);
  const shelves = [1.5, 1.98];
  for (const y of shelves) rig.block(pa, y - 0.03, back, pb, y, back + 0.3);

  // display case on the counter
  const C = counterPlan(hw, F);
  const cy = 0.98, cw = Math.min(w * 0.5, 1.3 + R() * 0.5, C.split - C.a0 - 0.1), [ca, cb] = span(C.a0 / w, (C.a0 + cw) / w), ch = roast ? 0.85 : [0.62, 0.5, 0.72][id % 3], za = zf + F.pushA, zc = zf + F.pushB, c0 = za - 0.56, c1 = za - 0.08;
  if (!drinks) rig.lamp([ca + 0.1, cy + ch - 0.06, c1 - 0.12], [cb - 0.1, cy + ch - 0.06, c1 - 0.12], 1.1, 0.55);
  // side shelving
  const sideS = flip > 0 ? 1 : -1, sz0 = back + 0.75, sz1 = zf - 0.8, hasSide = sz1 - sz0 > 0.6;
  if (hasSide) for (const y of shelves) rig.block(sideS > 0 ? hw - 0.32 : -hw, y - 0.03, sz0, sideS > 0 ? hw : -hw + 0.32, y, sz1);

  const shelfB = () => (drinks ? 'band-d:1' : R() < 0.5 ? 'band-c:0' : 'band-c:1');
  const benchB = () => (drinks ? 'band-d:0' : R() < 0.6 ? 'band-a:1' : 'band-c:1');
  // ---- shell
  const wall = ['tile', 'side', 'tile'][id % 3];
  P.z(L.heroTile, -hw, hw, 0.6, top, back, wall === 'tile' && id % 2 ? heroUV('tile', 0.25, 0.2, 1, 1, true) : fitUV(wall, w / (top - 0.6), R(), R() < 0.5));
  // a far layer: the rest of the kitchen seen past the prep bench
  const deep = ['d-chicken-rice', 'd-wok', 'd-noodle', 'd-curry', 'd-noodle', 'd-drinks'][cu];
  if (id % 4 !== 3) P.z(L.heroDeep, pa, pb, by, top - 0.3, back + 0.015, fitUV(deep, (pb - pa) / (top - 0.3 - by), R()), 1, 1);
  if (!drinks) P.z(L.heroSteelT, ha, hb, by, hoodY, back + 0.015, fitUV('steel', (hb - ha) / (hoodY - by), R(), R() < 0.5), 0.9);
  const sw = id % 2 ? heroUV('side', 0, 0.1, 0.55, 0.9, R() < 0.5) : heroUV('tile', 0.3, 0.3, 0.72, 0.95, R() < 0.5);
  const sw2m = id % 3 === 0 ? L.heroSteelT : L.heroTile, swb = id % 3 === 0 ? fitUV('steel', D / (top - 0.6), R()) : sw;
  const wl = F.counter === 'open' ? 0 : 0.6;
  P.quad(sw2m, [-hw + 0.04, wl, zf - 0.1], [-hw + 0.04, wl, back], [-hw + 0.04, top, back], [-hw + 0.04, top, zf - 0.1], swb);
  P.quad(sw2m, [hw - 0.04, wl, back], [hw - 0.04, wl, zf - 0.1], [hw - 0.04, top, zf - 0.1], [hw - 0.04, top, back], [swb[2], swb[1], swb[0], swb[3]]);
  P.quad(L.heroCeil, [-hw, top, back], [hw, top, back], [hw, top, zf - 0.1], [-hw, top, zf - 0.1], undefined, 1.6);
  const fl = F.counter === 'open' ? zf : zf - 0.6;
  P.quad(L.heroFloor, [-hw, 0.01, fl], [hw, 0.01, fl], [hw, 0.01, back], [-hw, 0.01, back], undefined, 1, 0.8);
  for (const [a, b, z, y] of tubes) {
    g.set(1.5); g.box(L.strip, a, y - 0.05, z - 0.04, b, y, z + 0.04, 'Y');
    if (y < top - 0.2) for (const x of [a + 0.1, b - 0.1]) P.box(L.heroBlack, x - 0.01, y, z - 0.01, x + 0.01, top, z + 0.01, 'yY');
  }

  // ---- back run
  const [ka, kb] = [Math.min(ha, pa), Math.max(hb, pb)];
  const nc = Math.max(2, Math.round((kb - ka) / 0.8));
  P.box(L.heroSteel, ka, 0, back, kb, by, bench, 'yzZ');
  for (let i = 0; i < nc; i++) P.z(L.heroSteelT, ka + ((kb - ka) * i) / nc, ka + ((kb - ka) * (i + 1)) / nc, 0.05, by, bench, heroUV('cabinet', 0, 0.36, 1, 1), 1, 0.6);
  P.box(L.heroSteel, ka, by, back, kb, by + 0.04, bench + 0.03, 'z');
  if (!drinks) {
    // extractor hood with a sloped face and baffle filters
    const lip = hoodY + 0.16;
    P.z(L.heroSteelT, ha, hb, hoodY, lip, hoodZ, heroUV('plain', 0, 0, 1, 0.5));
    P.quad(L.heroSteelT, [ha, lip, hoodZ], [hb, lip, hoodZ], [hb, top, back + 0.45], [ha, top, back + 0.45], heroUV('plain'));
    for (const [x, s] of [[ha, -1], [hb, 1]]) {
      const q: V3[] = [[x, hoodY, hoodZ], [x, hoodY, back], [x, top, back], [x, top, back + 0.45]];
      if (s > 0) P.quad(L.heroSteel, q[0], q[1], q[2], q[3]); else P.quad(L.heroSteel, q[1], q[0], q[3], q[2]);
    }
    const nb = Math.max(2, Math.round((hb - ha) / 0.5));
    for (let i = 0; i < nb; i++) {
      const a = ha + ((hb - ha) * i) / nb, b = a + (hb - ha) / nb;
      P.quad(L.heroSteelT, [a, hoodY + 0.02, back + 0.05], [b, hoodY + 0.02, back + 0.05], [b, hoodY + 0.1, hoodZ - 0.05], [a, hoodY + 0.1, hoodZ - 0.05], heroUV('baffle', 0.05, 0.3, 0.95, 0.75), 1.3, 1);
    }
    g.set(1.2); g.box(L.strip, ha + 0.3, hoodY - 0.01, back + 0.62, hb - 0.3, hoodY + 0.02, back + 0.68, 'Y');
    P.band('band-b:1', ha + 0.05, hb - 0.05, by + 0.04, back + 0.4, 0.55, R);
    // utensils on a rail under the hood
    if (rich) { P.box(L.heroSteel, ha + 0.1, 1.86, back + 0.08, hb - 0.1, 1.88, back + 0.1, 'z'); P.card(LADLES, (ha + hb) / 2, 1.88, back + 0.1, { hang: true, s: 0.8 }); }
  }
  // shelves over the prep bench
  for (const y of shelves) {
    P.box(L.heroSteel, pa, y - 0.03, back, pb, y, back + 0.3, 'z');
    for (const x of [pa + 0.1, pb - 0.1]) P.box(L.heroSteel, x - 0.01, y - 0.2, back, x + 0.01, y - 0.03, back + 0.2, 'zY');
    P.band(shelfB(), pa + 0.02, pb - 0.02, y, back + 0.15, 0.34, R);
  }
  P.band(benchB(), pa + 0.03, pb - 0.03, by + 0.04, back + 0.35, 0.45, R);
  // tall fridge
  const chill = drinks || R() < 0.4;
  P.box(L.heroSteel, fa, 0, back, fb, 2.0, back + 0.62, 'yz', [chill ? L.heroGlow : L.heroSteelT, heroUV(chill ? 'chiller' : 'fridge')]);
  P.box(L.heroSteel, fa + 0.08, 0.9, back + 0.62, fa + 0.11, 1.4, back + 0.67, 'z');

  // ---- side walls, which face the driver
  if (hasSide) {
    const len = sz1 - sz0, mid = (sz0 + sz1) / 2;
    g.at(sideS * (hw - 0.05), mid, (-sideS * Math.PI) / 2, () => {
      for (const y of shelves) {
        P.box(L.heroSteel, -len / 2, y - 0.03, 0, len / 2, y, 0.27, 'z');
        P.band(shelfB(), -len / 2 + 0.03, len / 2 - 0.03, y, 0.14, 0.34, R);
      }
      P.box(L.heroSteel, -len / 2, 0, 0, len / 2, 0.9, 0.5, 'yz', [L.heroSteelT, heroUV('cabinet', 0, 0.36, 1, 1)]);
      P.band(benchB(), -len / 2 + 0.05, len / 2 - 0.05, 0.9, 0.28, 0.42, R);
    });
    g.at(-sideS * (hw - 0.05), mid, (sideS * Math.PI) / 2, () => {
      if (id % 2 === 1 && len > 0.9) {
        // doorway through to a deeper kitchen, framed in steel
        const dw = Math.min(0.55, len / 2 - 0.08);
        P.z(L.heroDeep, -dw, dw, 0.5, 2.3, 0.01, fitUV(drinks ? 'd-drinks' : [deep, 'deepA', 'deepB'][(id >> 1) % 3], (2 * dw) / 1.8, 0.3 + R() * 0.4), 1, 2);
        for (const s of [-1, 1]) P.box(L.heroSteel, s * dw - 0.04, 0.5, 0, s * dw + 0.04, 2.34, 0.12, 'yz');
        P.box(L.heroSteel, -dw - 0.04, 2.3, 0, dw + 0.04, 2.38, 0.12, 'z');
        P.box(L.heroSteel, -dw, 0, 0, dw, 0.9, 0.45, 'yz', [L.heroSteelT, heroUV('cabinet', 0, 0.36, 1, 1)]);
        P.band(benchB(), -dw + 0.05, 0, 0.9, 0.25, 0.4, R);
      } else {
        P.box(L.heroSteel, -len / 2 + 0.1, 2.15, 0.08, len / 2 - 0.1, 2.18, 0.11, 'z');
        P.row(drinks ? [BAGS] : [LADLES, BAGS], -len / 2 + 0.12, len / 2 - 0.12, 2.17, 0.1, R, { hang: true, gap: 0.2, s: 0.85 });
        P.box(L.heroSteel, -len / 2, 0, 0, len / 2, 0.9, 0.5, 'yz', [L.heroSteelT, heroUV('cabinet', 0, 0.36, 1, 1)]);
        P.band(benchB(), -len / 2 + 0.05, len / 2 - 0.05, 0.9, 0.28, 0.45, R);
      }
    });
  }
  // ---- middle layer: the aisle between bench and counter is left for staff; a rail of goods hangs over it
  const mz = bench + 0.25;
  if (rich && zf - 0.65 - bench > 1.1) {
    P.box(L.heroSteel, -hw * 0.7, 2.25, mz - 0.01, hw * 0.7, 2.27, mz + 0.01, '');
    for (const x of [-hw * 0.65, hw * 0.65]) P.box(L.heroSteel, x - 0.01, 2.25, mz - 0.01, x + 0.01, top, mz + 0.01, 'yY');
    if (roast) P.band('band-b:0', -hw * 0.6, hw * 0.6, 2.27, mz, 0.5, R, true);
    else P.card(drinks || id % 2 ? BAGS : LADLES, (R() - 0.5) * hw, 2.27, mz, { hang: true, s: 0.8, rot: (R() - 0.5) });
  }

  // ---- counter top
  rig.ambient = 0.3; rig.room = null; rig.occ = []; P.big = 1.15;
  rig.lamp([-hw, 2.7, za + 0.5], [hw, 2.7, za + 0.5], 0.7, 1.0);
  if (drinks) {
    P.band('band-d:0', ca, cb, cy, za - 0.36, 0.5, R);
  } else {
    P.box(L.heroSteel, ca, cy, c0, cb, cy + 0.06, c1);
    // some cases have a raked front
    const rake = !roast && id % 2 === 0 ? 0.16 : 0;
    for (const x of [ca, cb]) {
      P.box(L.heroSteel, x - 0.012, cy + 0.06, c0, x + 0.012, cy + ch, c0 + 0.03, 'yY');
      g.set(1); g.beam(L.steel, [x, cy + 0.06, c1 - 0.015], [x, cy + ch, c1 - 0.015 - rake], 0.025);
    }
    P.box(L.heroSteel, ca - 0.02, cy + ch, c0 - 0.01, cb + 0.02, cy + ch + 0.06, c1 + 0.01 - rake, '');
    P.box(L.heroSteel, ca, cy + 0.06, c1 - 0.03, cb, cy + 0.09, c1, 'y');
    g.set(1.3); g.box(L.strip, ca + 0.05, cy + ch - 0.025, c1 - 0.1 - rake, cb - 0.05, cy + ch, c1 - 0.06 - rake, 'Y');
    if (roast) {
      P.band('band-b:0', ca + 0.03, cb - 0.03, cy + ch, c0 + 0.12, 0.55, R, true, 0.7);
      P.band('band-b:0', ca + 0.03, cb - 0.03, cy + ch, c1 - 0.16, 0.5, R, true);
    } else if (cu === 2 || cu === 4) {
      P.z(L.heroSteelT, ca, cb, cy + 0.06, cy + ch, c0 + 0.02, fitUV('steel', cw / ch, R()), 1.2);
      P.band('band-b:1', ca + 0.03, cb - 0.03, cy + 0.06, c0 + 0.2, 0.45, R);
    } else {
      const n = Math.max(2, Math.round(cw / 0.36)), tw = cw / n;
      for (let j = 0; j < n; j++) {
        const a = ca + j * tw + 0.01;
        P.box(L.heroSteel, a, cy + 0.06, c1 - 0.26, a + tw - 0.02, cy + 0.1, c1 - 0.03, 'yY', undefined, 1);
        P.tray(TRAYS[cu][(j + id) % 5], a, a + tw - 0.02, c1 - 0.26, c1 - 0.03, cy + 0.1, 0.04, R);
      }
      P.band('band-a:0', ca + 0.03, cb - 0.03, cy + 0.12, c0 + 0.16, 0.34, R);
    }
    g.set(0.6);
    g.opoly(L.glass, [[ca, cy + 0.06, c1 - 0.01], [cb, cy + 0.06, c1 - 0.01], [cb, cy + ch, c1 - 0.01 - rake], [ca, cy + ch, c1 - 0.01 - rake]], [0, 0, 1]);
    for (const x of [ca, cb]) g.opoly(L.glass, [[x, cy + 0.06, c0], [x, cy + 0.06, c1], [x, cy + ch, c1 - rake], [x, cy + ch, c0]], [x === ca ? -1 : 1, 0, 0]);
  }
  const [oa, ob] = span(Math.max(C.split + 0.1, C.a0 + cw + 0.5) / w, (C.b1 - 0.1) / w);
  P.band(drinks ? 'band-d:1' : 'band-a:1', oa, ob, cy, zc - 0.36, 0.36, R);
  g.set();
}

/** Counter layout in metres from the display end: where the straight run starts, splits and ends. */
function counterPlan(hw: number, F: Front) {
  const w = hw * 2, e = F.counter === 'chamfered' ? 0.45 : F.counter === 'bowed' ? 0.5 : 0.18;
  return { a0: e, split: w * (F.cut ? 0.5 : 0.56), b1: w - Math.max(e, F.cut + 0.1) };
}

/** Photographed cladding on a counter front, washed by a strip under the worktop. */
export function heroCounter(g: Geo, L: Look, hw: number, z: number, id: number, rich: boolean, F: Front) {
  const rig = new Rig(g, 0.6), P = new Pen(g, rig, L, rich ? 0.5 : 1.2);
  rig.ambient = 0.32; rig.front = z + 3;
  const led = id % 3 !== 2, flip = id % 2 ? -1 : 1, w = hw * 2, C = counterPlan(hw, F);
  const skin = ['c-chevron', 'c-metal', 'c-mosaic', 'chevron', 'slats'][id % 5], mat = skin === 'c-mosaic' ? L.heroTile : L.heroMatte;
  const k = skin === 'slats' ? 1.5 : skin === 'c-metal' ? 0.8 : 1, tile = 0.78 * aspect(skin), back = z - 0.65;
  // outline of the front in (metres from the display end, z)
  const a = 0.06, b = w - Math.max(0.06, F.cut), za = z + F.pushA, zb = z + F.pushB;
  let line: [number, number][];
  switch (F.counter) {
    case 'straight': case 'open': line = [[a, za], [b, za]]; break;
    case 'stepped': line = [[a, za], [C.split, za], [C.split + 0.12, zb], [b, zb]]; break;
    case 'chamfered': line = [[a, z - 0.05], [a + 0.4, za], [b - 0.4, za], [b, z - 0.05]]; break;
    case 'bowed': line = Array.from({ length: 9 }, (_, i): [number, number] => [a + ((b - a) * i) / 8, z + (F.pushA + 0.08) * Math.sin((i / 8) * Math.PI) ** 0.6]); break;
    default: { const n: never = F.counter; throw new Error(n); }
  }
  let pts = line.map(([t, q]): [number, number] => [flip * (t - hw), q]);
  if (flip < 0) pts = pts.reverse();
  if (led) rig.lamp([-hw + 0.1, 0.9, Math.max(za, zb) + 0.1], [hw - 0.1, 0.9, Math.max(za, zb) + 0.1], 0.55, 0.5);
  const topM = id % 3 === 1 ? L.heroSteel : null;
  let run = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, q0] = pts[i], [x1, q1] = pts[i + 1], len = Math.hypot(x1 - x0, q1 - q0);
    const nx = -(q1 - q0) / len, nz = (x1 - x0) / len, n = Math.max(1, Math.ceil(len / tile - 0.2));
    const at = (t: number, y: number, o: number): V3 => [x0 + (x1 - x0) * t + nx * o, y, q0 + (q1 - q0) * t + nz * o];
    for (let j = 0; j < n; j++) {
      const s0 = j / n, s1 = (j + 1) / n, u = Math.min(1, len / n / tile), o = ((run + id * 0.37) % 1) * (1 - u);
      run += 0.37;
      P.quad(mat, at(s0, 0.12, -0.04), at(s1, 0.12, -0.04), at(s1, 0.9, -0.04), at(s0, 0.9, -0.04), heroUV(skin, o, 0, o + u, 1), k);
    }
    g.set(0.8); g.opoly(L.black, [at(0, 0, -0.1), at(1, 0, -0.1), at(1, 0.92, -0.1), at(0, 0.92, -0.1)], [nx, 0, nz]);
    P.quad(L.heroWood, at(0, 0.08, 0), at(1, 0.08, 0), at(1, 0.15, 0), at(0, 0.15, 0));
    P.quad(L.heroWood, at(0, 0.15, 0), at(1, 0.15, 0), at(1, 0.15, -0.1), at(0, 0.15, -0.1));
    if (F.counter !== 'bowed') {
      const np = Math.max(1, Math.round(len / 1.1));
      for (let j = 0; j <= np; j++) { const [px, , pz] = at(0.03 / len + ((1 - 0.06 / len) * j) / np, 0, -0.03); P.box(L.heroWood, px - 0.04, 0.1, pz - 0.04, px + 0.04, 0.92, pz + 0.04, 'yY'); }
    }
    if (led) { g.set(0.9); g.opoly(L.strip, [at(0, 0.895, 0.03), at(1, 0.895, 0.03), at(1, 0.915, 0.03), at(0, 0.915, 0.03)], [nx, 0, nz]); }
    // worktop
    const slab: V3[] = [[x0, 0.98, q0 + 0.1], [x1, 0.98, q1 + 0.1], [x1, 0.98, back], [x0, 0.98, back]];
    const lip: V3[] = [[x0, 0.92, q0 + 0.1], [x1, 0.92, q1 + 0.1], [x1, 0.98, q1 + 0.1], [x0, 0.98, q0 + 0.1]];
    if (topM) { P.quad(topM, slab[0], slab[1], slab[2], slab[3]); P.quad(topM, lip[0], lip[1], lip[2], lip[3]); }
    else { g.set(1.1); g.opoly(id % 5 === 3 ? L.topGrey : L.topDark, slab, [0, 1, 0]); g.opoly(id % 5 === 3 ? L.topGrey : L.topDark, lip, [nx, 0, nz]); g.opoly(L.black, slab.map(([x, , q]): V3 => [x, 0.92, q]), [0, -1, 0]); }
  }
  // closed ends
  for (const [i, s] of [[0, -1], [pts.length - 1, 1]]) {
    const [x, q] = pts[i], f0 = s > 0 ? q - 0.04 : back, f1 = s > 0 ? back : q - 0.04;
    P.quad(mat, [x, 0.1, f0], [x, 0.1, f1], [x, 0.92, f1], [x, 0.92, f0], fitUV(skin, (q - back) / 0.82, 0.5), k);
    g.set(1); g.opoly(L.topDark, [[x, 0.92, back], [x, 0.92, q + 0.1], [x, 0.98, q + 0.1], [x, 0.98, back]], [s, 0, 0]);
  }
  g.set();
}

/** Photographed boards over any four-sided face of a stall front, lit from below. */
export function heroSkin(g: Geo, L: Look, name: string, a: P3, b: P3, c: P3, d: P3, k = 1, seed = 0) {
  const rig = new Rig(g, 0.5), P = new Pen(g, rig, L, 0.7);
  rig.ambient = 0.55; rig.front = Math.max(a[2], c[2]) + 3;
  rig.lamp([a[0], a[1] - 0.1, a[2] + 0.5], [b[0], b[1] - 0.1, b[2] + 0.5], 0.5, 0.8);
  const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  const tile = h * aspect(name), n = Math.max(1, Math.round(w / tile));
  const L3 = (p: P3, q: P3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  for (let i = 0; i < n; i++) {
    const s0 = i / n, s1 = (i + 1) / n;
    P.quad(L.heroMatte, L3(a, b, s0), L3(a, b, s1), L3(d, c, s1), L3(d, c, s0), fitUV(name, w / n / h, ((seed + i) * 0.37) % 1, i % 2 === 1), k);
  }
  g.set();
}

/** Open-air rig for loose dressing lit by the hall. */
function loose(g: Geo, L: Look, k = 0.75) { const rig = new Rig(g, 0.35); rig.ambient = k; rig.front = 1e3; return new Pen(g, rig, L); }

/** Crossed pair of cards, readable from every side. */
function cross(P: Pen, it: Item, x: number, y: number, z: number, rot: number, s = 1) {
  P.card(it, x, y, z, { rot, s, bow: 0.1 }); P.card(it, x, y, z, { rot: rot + Math.PI / 2, s, bow: 0.1 });
}

/** A meal on a tray at table height, in the table's frame. */
export function heroMeal(g: Geo, L: Look, R: Rand, tray: Surface) {
  const P = loose(g, L);
  g.set(1.25); g.lump(tray, 0, 0.78, 0, 0.42, 0.02, 0.3);
  const m = MEAL[Math.floor(R() * 6)];
  P.card(m, -0.06, 0.8, 0, { rot: (R() - 0.5) * 0.8, s: 1.15, lean: 0.7, bow: 0.15 });
  P.card(m, -0.06, 0.8, 0, { rot: Math.PI + (R() - 0.5) * 0.8, s: 1.15, lean: 0.7, bow: 0.15 });
  cross(P, MEAL[6 + Math.floor(R() * 3)], 0.13, 0.8, -0.05, R() * 3);
  g.set();
}
export function heroLoose(g: Geo, L: Look, kind: 'bag' | 'pack' | 'tissue' | 'stock', x: number, y: number, z: number, R: Rand, k = 0.75) {
  const it = kind === 'bag' ? MEAL[10] : kind === 'pack' ? MEAL[11] : kind === 'tissue' ? MEAL[9] : pick([CRATES, ...sub(STOCK, 0, 1, 5)], R);
  cross(loose(g, L, k), it, x, y, z, R() * 3, kind === 'stock' ? 1.5 : kind === 'tissue' ? 1.3 : 1.1);
  g.set();
}

/** Back bar and counter goods of one kiosk face. */
export function heroKiosk(g: Geo, L: Look, core: number, cw: number, r: number, top: number, k: number) {
  const R = rng(7700 + k), rig = new Rig(g, 0.6), P = new Pen(g, rig, L, 0.5);
  rig.ambient = 0.35; rig.front = r + 2; P.big = 1.25;
  rig.lamp([-1.2, top - 0.08, r - 0.87], [1.2, top - 0.08, r - 0.87], 1.3, 1.3);
  rig.block(-cw, 0, core, cw, 1.0, core + 0.5);
  for (const y of [1.62, 2.05]) rig.block(-cw, y - 0.03, core, cw, y, core + 0.26);
  P.z(L.heroMatte, -cw, cw, 1.0, top, core + 0.02, fitUV('slats', (2 * cw) / (top - 1), (k * 0.13) % 1), 1.6);
  P.box(L.heroSteel, -cw, 0, core, cw, 1.0, core + 0.5, 'yz', [L.heroGlow, heroUV('chiller', 0.1, 0.1, 0.9, 0.6)]);
  for (const y of [1.62, 2.05]) {
    P.box(L.heroWood, -cw, y - 0.04, core, cw, y, core + 0.26, 'z');
    P.band('band-d:1', -cw + 0.03, cw - 0.03, y, core + 0.14, 0.32, R);
  }
  P.band('band-d:0', -cw + 0.03, cw - 0.03, 1.0, core + 0.3, 0.5, R);
  rig.occ = []; rig.ambient = 0.5;
  if (k % 2) {
    P.band('band-d:0', 0.3, 1.45, 1.0, r - 0.3, 0.45, R);
    g.set(0.9); g.box(L.black, -1.4, 1.02, r - 0.16, 0.2, 1.3, r - 0.1, 'zZ');
    g.set(0.85); g.rectZ(L.sign, -1.4, 0.2, 1.02, 1.3, r - 0.09, stripUV(5));
  } else {
    P.band('band-a:1', -1.4, -0.4, 1.0, r - 0.3, 0.34, R);
    P.band('band-d:1', -0.2, 1.45, 1.0, r - 0.3, 0.32, R);
  }
  g.set();
}
