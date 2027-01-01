// Terracotta roof of the godown: a hipped range whose ridge runs parallel to the river front, a lower inner
// range behind a valley, and three small raised monitors. Every face is planar.
import { inset, Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import type { Kit } from './kit';
import { C, clay, lamp, M, paint, trim, wall } from './look';
import { glass, moved, turned } from './parts';
import { EAVE, GODOWN, OVER, WEST } from './plan';

const BASE = EAVE + 0.2;
/** Depth of the front ridge behind the river wall and its rise over the eave. */
const RIDGE_D = -11, RISE = 3.7;
/** Valley between the two ranges. */
const VALLEY_D = -16.5, VALLEY_H = 1.9;
const TONES: Hex[] = ['#8c5a48', '#845446', '#916050', '#7e5244'];

/** Height above the eave: h = a*x + b*z + c, in world plan. */
interface Plane { a: number; b: number; c: number; t: Vec2; tone: number; hip: boolean }
const hAt = (p: Plane, q: Vec2) => p.a * q[0] + p.b * q[1] + p.c;

/** Plane rising inward at `k` from height h0 on the edge p→q (edges run left to right seen from outside). */
function rising(p: Vec2, q: Vec2, k: number, h0: number, tone: number, hip = true): Plane {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]), t: Vec2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  const a = t[1] * k, b = -t[0] * k;
  return { a, b, c: h0 - a * p[0] - b * p[1], t, tone, hip };
}

/** Keep the part of a convex polygon where f(q) >= 0. */
function clip(poly: Vec2[], f: (q: Vec2) => number): Vec2[] {
  const o: Vec2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp >= 0) o.push(p);
    if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) { const t = fp / (fp - fq); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return o.filter((p, i) => { const q = o[(i + o.length - 1) % o.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02; });
}
const area = (p: Vec2[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

/** Upward planar face with tile courses running along `t`. */
function face(k: Kit, pts: Vec3[], t: Vec2) {
  let nx = 0, ny = 0, nz = 0;
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); });
  if (ny < 0) { pts = pts.slice().reverse(); nx = -nx; ny = -ny; nz = -nz; }
  const l = Math.hypot(nx, ny, nz) || 1, n: Vec3 = [nx / l, ny / l, nz / l];
  const v: Vec3 = [n[1] * t[1], n[2] * t[0] - n[0] * t[1], -n[1] * t[0]], s = v[1] < 0 ? -1 : 1;
  const idx: number[] = []; for (let i = 1; i + 1 < pts.length; i++) idx.push(0, i, i + 1);
  k.m.raw(pts, pts.map(() => n), pts.map((p): Vec2 => [p[0] * t[0] + p[2] * t[1], s * (p[0] * v[0] + p[1] * v[1] + p[2] * v[2])]), idx);
}

/** Lower envelope of `planes` over a convex footprint. */
function range(k: Kit, foot: Vec2[], planes: Plane[]) {
  const at = (p: Plane, q: Vec2): Vec3 => [q[0], k.g + BASE + hAt(p, q), q[1]];
  const hips: [Vec3, Vec3][] = [];
  planes.forEach((p, i) => {
    let poly = foot;
    planes.forEach((o, j) => { if (j !== i && poly.length > 2) poly = clip(poly, (q) => hAt(o, q) - hAt(p, q)); });
    if (poly.length < 3 || area(poly) < 0.05) return;
    k.use(clay(TONES[p.tone % 4])); face(k, poly.map((q) => at(p, q)), p.t);
    if (!p.hip) return;
    poly.forEach((a, e) => {
      const b = poly[(e + 1) % poly.length];
      if (planes.some((o, j) => j > i && o.hip && Math.abs(hAt(o, a) - hAt(p, a)) < 0.01 && Math.abs(hAt(o, b) - hAt(p, b)) < 0.01)) hips.push([at(p, a), at(p, b)]);
    });
  });
  return hips;
}

/** Raised monitor centred on (s, d) of the river frame, its ridge turned `a` from the front. */
function monitor(k: Kit, s: number, d: number, a: number, len: number, wid: number, top: number, tone: number) {
  const g = turned(WEST, s, d, a), l = len / 2, w = wid / 2, o = 0.35, y0 = BASE + 0.3, rise = 0.75, y1 = top - rise;
  const Q = (x: number, y: number, z: number) => k.p(g, x, y, z);
  const Wm = wall(C.white2, 0.5);
  k.use(Wm); k.box(g, -l, y0, -w, l, y1, w, 15);
  for (const e of [-1, 1]) k.polyT([Q(e * l, y1, -w), Q(e * l, y1, w), Q(e * l, top - 0.08, 0)], [g.t[0] * e, 0, g.t[1] * e]);
  const eaveY = y1 - (o * rise) / w + 0.1;
  for (const e of [-1, 1]) {
    const pts = [Q(-l - o, eaveY, e * (w + o)), Q(l + o, eaveY, e * (w + o)), Q(l + o, top + 0.1, 0), Q(-l - o, top + 0.1, 0)];
    k.use(clay(TONES[tone % 4])); face(k, pts, g.t);
    if (k.far) continue;
    const lo = pts.map((p): Vec3 => [p[0], p[1] - 0.14, p[2]]);
    k.use(paint('#cfcac0', { fill: 0.15 })); k.quadT(lo[0], lo[1], lo[2], lo[3], [0, -1, 0]);
    k.use(trim(C.trim));
    k.quadT(lo[0], lo[1], pts[1], pts[0], [g.n[0] * e, 0, g.n[1] * e]);
    k.quadT(lo[1], lo[2], pts[2], pts[1], [g.t[0], 0, g.t[1]]); k.quadT(lo[0], lo[3], pts[3], pts[0], [-g.t[0], 0, -g.t[1]]);
  }
  if (k.far) return;
  const n = Math.max(3, Math.round(len / 1.1)), sides: HeroFrame[] = [moved(g, w), turned(g, 0, -w, Math.PI)];
  for (const q of sides) {
    const win = { ...glass(new Rng(tone + 4), 0.15), bars: [n, 1] as [number, number], frameColor: '#c8c4ba' as Hex, tint: '#7a8084' as Hex };
    k.pane(q, -l + 0.3, y1 - 1.5, l - 0.3, y1 - 0.3, 0.03, win);
    if (!k.near) continue;
    k.use(trim(C.trim));
    k.box(q, -l + 0.2, y1 - 0.3, 0, l - 0.2, y1 - 0.18, 0.1, 61);
    for (let i = 0; i <= n; i++) { const x = -l + 0.3 + ((2 * l - 0.6) * i) / n; k.box(q, x - 0.06, y1 - 1.5, 0, x + 0.06, y1 - 0.3, 0.08, 13); }
  }
  if (k.near) { k.use(M.ridge); k.rod(Q(-l - o, top + 0.12, 0), Q(l + o, top + 0.12, 0), 0.1, 5); }
}

export function roof(k: Kit) {
  const E = inset(GODOWN, -OVER), f = WEST;
  const dep = (q: Vec2) => (q[0] - f.o[0]) * f.n[0] + (q[1] - f.o[1]) * f.n[1];
  const P = (s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
  const kf = RISE / (OVER - RIDGE_D), kb = (RISE - VALLEY_H) / (RIDGE_D - VALLEY_D);
  const west = rising(E[10], E[11], kf, 0, 0), south = rising(E[11], E[12], 0.46, 0, 1);
  const east = rising(E[12], E[13], 0.2, 0, 3), lane = rising(E[13], E[0], 0.36, 0, 2);
  const corner = [0, 2, 4, 6, 8].map((i) => rising(E[i], E[i + 2], 0.34, 0, 0, false));
  // The chords of the corner facets cut slightly inside the eave; drop them so they meet it.
  for (const p of corner) p.c -= 0.02;
  const back = rising(P(40, VALLEY_D), P(0, VALLEY_D), kb, VALLEY_H, 3);
  const front = clip(E, (q) => dep(q) - VALLEY_D), rear = clip(E, (q) => VALLEY_D - dep(q));
  const hips = range(k, front, [west, south, lane, back, ...corner]);
  // Lower inner range, its ridge also roughly across the plot.
  hips.push(...range(k, rear, [rising(P(0, VALLEY_D), P(40, VALLEY_D), 0.12, VALLEY_H, 2), south, lane, east]));

  k.use(k.near ? { mat: 'timber-painted', tint: '#8a7a6c', sculpt: 'soffit', fill: 0.15 } : paint('#7a6c60')); k.cap(E, EAVE, true);
  k.use(M.gutter); k.curve([...E, E[0]], EAVE - 0.05, BASE + 0.03);

  const R = BASE + RISE;
  monitor(k, 20.3, -14, 0, 6.4, 2.6, R + 1.5, 0);
  monitor(k, 25.5, -18.5, Math.PI / 2, 4, 2.6, R + 0.8, 1);
  monitor(k, 18.5, -20, 0.5, 6, 2.8, R + 1.5, 2);
  if (!k.near) return;
  k.use(M.ridge); for (const [a, b] of hips) k.rod(a, b, 0.12, 5);
  // Thin warm strip under the eave and a little light grazing the tiles.
  k.use(lamp('#ffb060', 0.7, '#8a7a6c'));
  k.curve([...inset(GODOWN, -OVER + 0.06), inset(GODOWN, -OVER + 0.06)[0]], EAVE - 0.1, EAVE - 0.05);
  for (const s of [9, 25]) k.light(k.p(f, s, EAVE + 1.2, 2.5), '#ffa048', 1.4, 12, [-f.n[0], 0.35, -f.n[1]], 0.8);
}
