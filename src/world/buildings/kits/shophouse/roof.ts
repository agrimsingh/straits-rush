// Weathered clay roofs and their close-range tile relief.
import { mixHex } from '../../core/geom';
import type { Sink } from '../../core/sink';
import type { Hex, Material, Vec3 } from '../../core/types';
import { dm, hash, quadI, slope, vnoise } from './draw';
import type { Job } from './draw';
import { CLAY_ROOF } from './mats';

/** Matches the clay texture: 9 columns and 7 courses per 2 m. */
const COL = 2 / 9, ROW = 2 / 7;

interface Patch { o: Vec3; u: Vec3; v: Vec3; n: Vec3; w: number; l: number }
function patch(a: Vec3, b: Vec3, d: Vec3): Patch {
  let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const w = Math.hypot(ux, uy, uz) || 1, l = Math.hypot(vx, vy, vz) || 1;
  ux /= w; uy /= w; uz /= w; vx /= l; vy /= l; vz /= l;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const k = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
  nx *= k; ny *= k; nz *= k;
  return { o: a, u: [ux, uy, uz], v: [vx, vy, vz], n: [nx, ny, nz], w, l };
}
function pv(g: Sink, P: Patch, s: number, t: number, h: number, ns: number, nt: number, nn: number, ao: number) {
  const { o, u, v, n } = P, k = 1 / (Math.hypot(ns, nt, nn) || 1);
  return g.vtx(o[0] + u[0] * s + v[0] * t + n[0] * h, o[1] + u[1] * s + v[1] * t + n[1] * h, o[2] + u[2] * s + v[2] * t + n[2] * h,
    (u[0] * ns + v[0] * nt + n[0] * nn) * k, (u[1] * ns + v[1] * nt + n[1] * nn) * k, (u[2] * ns + v[2] * nt + n[2] * nn) * k, s, t, ao);
}
const flipQ = (P: Patch) => (P.u[1] * P.v[2] - P.u[2] * P.v[1]) * P.n[0] + (P.u[2] * P.v[0] - P.u[0] * P.v[2]) * P.n[1] + (P.u[0] * P.v[1] - P.u[1] * P.v[0]) * P.n[2] < 0;
const Q = (g: Sink, fl: boolean, a: number, b: number, c: number, d: number) => (fl ? quadI(g, a, d, c, b) : quadI(g, a, b, c, d));

/** Tone of the roof at a point: soot streaks down the slope and moss toward the eaves. */
function weather(seed: number, wear: number, s: number, t: number, l: number) {
  const streak = vnoise(s * 1.3, t * 0.25, seed), blot = vnoise(s * 0.45 + 9, t * 0.6, seed + 1);
  const low = 1 - t / l;
  return Math.min(1, Math.max(0, (streak * 0.55 + blot * 0.45 - 0.28) * 2 * (0.5 + wear * 1.3) + low * 0.15 * wear));
}

/** Base roof slope with soft weathering. Corners as in `slope`. */
export function roofSlope(j: Job, mat: Material, col: Hex, a: Vec3, b: Vec3, c: Vec3, d: Vec3, seed: number, lo = 1, hi = 1, glow = 0) {
  const g = j.g;
  g.surf({ mat, color: col, glow, scan: mat === 'clay' ? CLAY_ROOF : undefined });
  const skew = Math.abs(Math.hypot(c[0] - d[0], c[2] - d[2]) - Math.hypot(b[0] - a[0], b[2] - a[2]));
  const P = patch(a, b, d);
  const square = skew < 0.3 && Math.abs(P.u[0] * P.v[0] + P.u[2] * P.v[2]) < 0.12;
  if (!j.q || mat !== 'clay' || !square || P.w < 1.5) { slope(g, a, b, c, d, lo, hi); return; }
  const wear = j.part.p.wear, dark = mixHex(col, '#4a4038', 0.75), fl = flipQ(P);
  const nx = Math.min(4, Math.max(2, Math.round(P.w / 1.6))), ny = Math.min(4, Math.max(2, Math.round(P.l / 2)));
  const base = g.vertexCount;
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
    const s = x / nx, t = y / ny;
    const X = (i: number) => (a[i] + (b[i] - a[i]) * s) * (1 - t) + (d[i] + (c[i] - d[i]) * s) * t;
    g.color(mixHex(col, dark, weather(seed, wear, s * P.w, t * P.l, P.l)));
    g.vtx(X(0), X(1), X(2), P.n[0], P.n[1], P.n[2], s * P.w, t * P.l, lo + (hi - lo) * t);
  }
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = base + y * (nx + 1) + x; Q(g, fl, i, i + 1, i + nx + 2, i + nx + 1); }
}

/** Modelled tile rolls and course lips over the same slope. `reach` limits how far up the slope rolls run. */
export function tileRelief(j: Job, d: Sink, col: Hex, a: Vec3, b: Vec3, c: Vec3, e: Vec3, seed: number, inset0: number, inset1: number, reach = 99, lip = true) {
  const P = patch(a, b, e);
  const skew = Math.abs(Math.hypot(c[0] - e[0], c[2] - e[2]) - P.w);
  if (skew > 0.3 || Math.abs(P.u[0] * P.v[0] + P.u[2] * P.v[2]) > 0.12 || P.w < 1.5 || P.w > 16) return;
  const wear = j.part.p.wear, dark = mixHex(col, '#4a4038', 0.75), fl = flipQ(P);
  const tones = [0, 0.25, 0.5, 0.75, 1].map((k) => mixHex(col, dark, k));
  const tone = (s: number, t: number) => d.color(tones[Math.round(weather(seed, wear, s, t, P.l) * 4)]);
  dm(d, 'clay', col);
  const L = Math.min(P.l - 0.15, reach), segs = Math.max(1, Math.round(L / (j.rich < 0.5 ? 4 : 2.5)));
  const i0 = Math.ceil(inset0 / COL), i1 = Math.floor((P.w - inset1) / COL);
  // rolls sit on the crest of the texture wave
  for (let i = i0; i < i1; i++) {
    const s = (i + 0.25) * COL, r = 0.065, h = 0.055;
    const base = d.vertexCount;
    for (let k = 0; k <= segs; k++) {
      const t = (L * k) / segs; tone(s, t);
      pv(d, P, s - r, t, 0.004, -0.8, 0, 0.6, 0.7); pv(d, P, s, t, h, 0, 0, 1, 1); pv(d, P, s + r, t, 0.004, 0.8, 0, 0.6, 0.7);
      if (k) { const v = base + k * 3; Q(d, fl, v - 3, v - 2, v + 1, v); Q(d, fl, v - 2, v - 1, v + 2, v + 1); }
    }
    if (lip) {
      tone(s, 0);
      const v = pv(d, P, s - r, 0, -0.03, 0, -1, 0, 0.8); pv(d, P, s + r, 0, -0.03, 0, -1, 0, 0.8); pv(d, P, s, 0, h, 0, -1, 0, 1);
      fl ? d.tri(v, v + 2, v + 1) : d.tri(v, v + 1, v + 2);
    }
  }
  // course lips between the rolls
  const s0 = inset0, s1 = P.w - inset1, step = ROW * 2;
  for (let t = step; t < L; t += step) {
    tone((s0 + s1) / 2 + (hash(seed, t * 10) - 0.5) * 2, t);
    const v = pv(d, P, s0, t, 0.002, 0, -1, 0.2, 0.55); pv(d, P, s1, t, 0.002, 0, -1, 0.2, 0.55); pv(d, P, s1, t, 0.03, 0, -1, 0.2, 0.8); pv(d, P, s0, t, 0.03, 0, -1, 0.2, 0.8);
    Q(d, fl, v, v + 1, v + 2, v + 3);
    const w = pv(d, P, s0, t, 0.03, 0, 0.1, 1, 1); pv(d, P, s1, t, 0.03, 0, 0.1, 1, 1); pv(d, P, s1, t + 0.3, 0.002, 0, 0.1, 1, 0.85); pv(d, P, s0, t + 0.3, 0.002, 0, 0.1, 1, 0.85);
    Q(d, fl, w, w + 1, w + 2, w + 3);
  }
}
