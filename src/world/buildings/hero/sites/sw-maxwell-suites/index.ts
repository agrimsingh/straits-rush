// Maxwell Chambers Suites, 28 Maxwell Road: the former Traffic Police headquarters of 1928, lit for the evening.
import { defineHero, frameOn } from '../../api';
import type { HeroBuilding } from '../../api';
import { inset, orient } from '../../../core/geom';
import { bands, endWall, frontage, rear } from './facade';
import { Pen, S, tube } from './kit';
import type { Vec2, Vec3 } from './kit';
import { BACK, EAVE, OVER, RIDGE, ROOF } from './look';

// Plan in metres: u runs south-east along Maxwell Road from the Peck Seah Street corner, v runs into the site.
const O: Vec2 = [-866.2, 454], LEN = Math.hypot(52.5, 69.7), U: Vec2 = [52.5 / LEN, 69.7 / LEN];
const W = (u: number, v: number): Vec2 => [O[0] + U[0] * u - U[1] * v, O[1] + U[1] * u + U[0] * v];

/** The mapped outline with the frontage drawn straight, as the photographs show it. Edge 0 faces Maxwell Road. */
const PLAN: Vec2[] = [
  [158.8, -1.2], [0, 0], [0, 9], [15.6, 26.8], [73.4, 24], [73.4, 28], [90.7, 28], [90.7, 24.6],
  [162.4, 22.4], [163.2, 15.6], [162.8, 2.6],
];
const RING = PLAN.map(([u, v]) => W(u, v));

/** Hipped roof over a convex eave outline. Each eave edge rises to the nearest points of the ridge, so every face is planar. */
function hip(k: Pen, c: Vec2[], y: number, rise: number, r0: Vec2, r1: Vec2) {
  const P = ([u, v]: Vec2, h = 0): Vec3 => { const p = W(u, v); return [p[0], k.g + y + h, p[1]]; };
  const surf = k.lod === 2 ? S('clay-roof', '#9a6450') : ROOF;
  const ax: Vec2 = [r1[0] - r0[0], r1[1] - r0[1]], al = Math.hypot(...ax);
  const on = (p: Vec2): Vec2 => { const t = Math.max(0, Math.min(1, ((p[0] - r0[0]) * ax[0] + (p[1] - r0[1]) * ax[1]) / (al * al))); return [r0[0] + ax[0] * t, r0[1] + ax[1] * t]; };
  const ctr = c.reduce<Vec2>((m, p) => [m[0] + p[0] / c.length, m[1] + p[1] / c.length], [0, 0]);
  const ccw = (c[1][0] - c[0][0]) * (ctr[1] - c[0][1]) - (c[1][1] - c[0][1]) * (ctr[0] - c[0][0]) < 0;
  const ring = ccw ? c : c.slice().reverse();
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t: Vec2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    let qa = on(a), qb = on(b);
    const par = Math.abs((t[0] * ax[0] + t[1] * ax[1]) / al) > 0.999;
    if (!par) qa = qb = on([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    const sl = (p: Vec2) => Math.abs((p[0] - a[0]) * t[1] - (p[1] - a[1]) * t[0]);
    const uv = (p: Vec2, h: number): Vec2 => [(p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1], Math.hypot(sl(p), h)];
    const pts = qa === qb || Math.hypot(qa[0] - qb[0], qa[1] - qb[1]) < 0.01 ? [[a, 0], [b, 0], [qa, rise]] as [Vec2, number][] : [[a, 0], [b, 0], [qb, rise], [qa, rise]] as [Vec2, number][];
    const V = pts.map(([p, h]) => P(p, h));
    const e1 = V[1].map((x, j) => x - V[0][j]), e2 = V[2].map((x, j) => x - V[0][j]);
    let n: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nl = Math.hypot(...n); n = [n[0] / nl, n[1] / nl, n[2] / nl];
    k.use(surf); k.m.raw(V, V.map(() => n), pts.map(([p, h]) => uv(p, h)), V.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]);
    if (!k.lod) { k.use(RIDGE); tube(k.m, P(a), P(qa, rise), 0.13, 5); }
  });
  if (!k.lod) { k.use(RIDGE); tube(k.m, P(r0, rise), P(r1, rise), 0.16, 6); }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-maxwell-suites',
  replaces: ['w117055140'],
  relief: false,
  shadowInset: 0.1,
  sculpt: 'e-r2/sculpt.json',
  atlas: { fallback: '#c8ccd2' },
  finish: { preset: 'kept', combine: true, probes: [], glass: { gain: 0.9, see: 0.9, falloff: 0.6, blinds: 0.15, grime: 0.25, sat: 0.6 }, weather: 0.4 },
  build({ lod, m, b }) {
    const g = b[0].groundY;
    const ring = orient(RING);
    if (ring[0] !== RING[0]) throw new Error('plan winding');
    const k0 = new Pen(m, frameOn(ring[0], ring[1]), g, lod);
    ring.forEach((p, i) => {
      const k = new Pen(m, frameOn(p, ring[(i + 1) % ring.length]), g, lod);
      if (i === 0) frontage(k);
      else if (i === 1) endWall(k, 3, 2, true);
      else if (i === 2) endWall(k, 6, 3, true);
      else if (i >= 8) endWall(k, Math.max(1, Math.round(k.w / 4)), i, false);
      else rear(k);
    });
    bands(k0, ring, 0, (i) => i <= 2);
    const y = EAVE + 0.3, e = -(BACK + OVER);
    m.use(S('roof', '#77736e')); m.cap(inset(ring, e), g + y - 0.02);
    hip(k0, [[e, e], [160, e], [160, 23], [13.4, 23], [e, 9]], y, 3.2, [16, 11.5], [148, 11.5]);
  },
})];
