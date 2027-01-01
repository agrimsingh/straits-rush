// Clay roofs, dormers, the rear wall and the pool deck on the annex.
import { mixHex, Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec3 } from '../../../core/types';
import { LOCAL } from '../../api';
import type { HeroFrame } from '../../api';
import { crs, sub } from './kit';
import type { Kit } from './kit';
import { C, clay, M, paint, S } from './look';
import { room } from './parts';
import { ANNEX, BAY, bayU, DEEP, east, EAVE, fr, LEN, NORTH, RET, RIDGE, ring, SOUTH, STEP, W, west } from './plan';
import { GT } from './bays';

const P = (k: Kit, u: number, v: number, h: number): Vec3 => { const [x, z] = W(u, v); return [x, k.g + h, z]; };
/** Upward roof face; a-b is the eave. */
function slope(k: Kit, a: Vec3, b: Vec3, c: Vec3, d?: Vec3) {
  const n = crs(sub(b, a), sub(c, a)), up = n[1] > 0;
  if (d) { if (up) k.quad(a, b, c, d); else k.quad(b, a, d, c); } else k.m.poly(up ? [a, b, c] : [b, a, c]);
}

interface Hip { u0: number; u1: number; v0: number; v1: number; e: number; r: number; hip0: number; hip1: number }
const mid = (H: Hip) => (H.v0 + H.v1) / 2;
const at = (H: Hip, v: number) => H.e + (H.r - H.e) * (1 - Math.abs(v - mid(H)) / ((H.v1 - H.v0) / 2));

/** Hipped roof over a rectangle, split into per-bay planes of slightly different tone. */
function hip(k: Kit, H: Hip, cuts: number[], seed: number, tone: Hex) {
  const m = mid(H), a = H.u0 + H.hip0, b = H.u1 - H.hip1, r = new Rng(seed);
  const us = [a, ...(k.near ? cuts.filter((u) => u > a + 1 && u < b - 1) : []), b];
  for (const v of [H.v0, H.v1]) {
    for (let i = 0; i + 1 < us.length; i++) {
      const t = mixHex(shadeHex(tone, r.range(0.96, 1.04)), '#7a5c54', r.range(0, 0.12)), wear = +r.range(0.4, 0.75).toFixed(2);
      const bands = k.near && v === H.v0 ? [0, r.range(0.3, 0.45), r.range(0.65, 0.8), 1] : [0, 1];
      for (let j = 0; j + 1 < bands.length; j++) {
        const va = v + (m - v) * bands[j], vb = v + (m - v) * bands[j + 1];
        k.use(clay(shadeHex(mixHex(t, '#6e625c', j ? 0 : 0.06), 1 - (bands.length > 1 ? (1 - j) * 0.015 : 0)), wear));
        slope(k, P(k, us[i], va, at(H, va)), P(k, us[i + 1], va, at(H, va)), P(k, us[i + 1], vb, at(H, vb)), P(k, us[i], vb, at(H, vb)));
      }
    }
  }
  k.use(clay(shadeHex(tone, 0.98), 0.55));
  slope(k, P(k, H.u0, H.v0, H.e), P(k, H.u0, H.v1, H.e), P(k, a, m, H.r));
  slope(k, P(k, H.u1, H.v0, H.e), P(k, H.u1, H.v1, H.e), P(k, b, m, H.r));
  if (!k.far) {
    k.use(clay(shadeHex(tone, 0.85), 0.5));
    const seg = k.near ? 5 : 3;
    k.rod(P(k, a, m, H.r), P(k, b, m, H.r), 0.14, seg);
    for (const [u, q] of [[H.u0, a], [H.u1, b]]) for (const v of [H.v0, H.v1]) k.rod(P(k, u, v, H.e), P(k, q, m, H.r), 0.12, seg);
  }
  // Soffit and fascia.
  k.use(M.soffit); k.cap(ring([H.u0, H.v0], [H.u1, H.v0], [H.u1, H.v1], [H.u0, H.v1]), H.e - 0.12, true);
  k.use(M.gutter); k.prism(ring([H.u0, H.v0], [H.u1, H.v0], [H.u1, H.v1], [H.u0, H.v1]), H.e - 0.14, H.e + 0.02, false);
}

type UV = [number, number];
/** Plan of the attic behind the tower, `d` metres inside the corner walls. */
function atticPlan(d: number, u1: number, v1: number): UV[] {
  const l = Math.hypot(-NORTH, 4.9), a = 4.9 / l, b = -NORTH / l, c = d + 0.35;
  return [[(c - b * d) / a, d], [u1, d], [u1, v1], [NORTH + d, v1], [NORTH + d, (c - a * (NORTH + d)) / b]];
}

/** Attic storey tucked behind the tower, with a deep eave that follows the chamfer. */
function attic(k: Kit) {
  const e = 14.9, r = 17.9, E = atticPlan(1.3, 8.6, 12.6), Wl = atticPlan(2.0, 8.2, 12.2);
  const A: Vec3 = P(k, 3.4, 7.4, r), B: Vec3 = P(k, 5.6, 8.2, r), Cc: Vec3 = P(k, 3.0, 9.8, r);
  const top = [B, B, Cc, Cc, A];
  k.use(M.white); k.prism(ring(...Wl), 11.9, e - 0.1, false);
  k.use(clay(C.clay, 0.55));
  const ev = E.map(([u, v]) => P(k, u, v, e));
  ev.forEach((p, i) => {
    const j = (i + 1) % ev.length, t0 = top[(i + ev.length - 1) % ev.length], t1 = top[i];
    slope(k, p, ev[j], t1, t0 === t1 ? undefined : t0);
  });
  slope(k, A, B, Cc);
  if (!k.far) {
    k.use(clay(shadeHex(C.clay, 0.85), 0.5));
    ev.forEach((p, i) => k.rod(p, top[(i + ev.length - 1) % ev.length], 0.11, k.near ? 5 : 3));
    const pane = { room: 'hotel' as const, lit: 0, kelvin: 2800, blind: 0.5, depth: 3, bars: [3, 1] as [number, number], frameColor: '#8a847c' as Hex };
    const fn = fr(...Wl[4], ...Wl[3]);
    k.pane(fn, 1.2, e - 1.1, 3.4, e - 0.45, 0.03, pane);
    if (k.near) { k.use(M.trim); k.box(fn, 1.1, e - 1.22, 0, 3.5, e - 1.1, 0.14, 61); k.box(fn, 1.1, e - 0.45, 0, 3.5, e - 0.35, 0.1, 61); }
  }
  k.use(M.soffit); k.cap(ring(...E), e - 0.14, true);
  k.use(M.gutter); k.prism(ring(...E), e - 0.16, e + 0.02, false);
}

/** Low hipped dormer just below the ridge. */
function dormer(k: Kit, f: HeroFrame, h: number, lit: number) {
  const w = 1.5, L = 2.4, t = 0.5;
  if (k.far) return;
  const build = (q: Kit, g: HeroFrame, y: number) => {
    q.use(clay(shadeHex(C.clay2, 0.8), 0.4)); q.box(g, -w, y - 0.6, -L, w, y + t, 0, 12);
    q.pane(g, -w, y - 0.3, w, y + t, 0, { room: 'hotel', lit: 0, kelvin: 2800, blind: 0.5, depth: 3, bars: [4, 1], frameColor: '#8a847c' });
    q.use(clay(C.clay2, 0.4));
    const o = 0.2, A = q.p(g, -w - o, y + t, o), B = q.p(g, w + o, y + t, o), Cc = q.p(g, w - 0.5, y + t + 0.6, -0.8), D = q.p(g, -w + 0.5, y + t + 0.6, -0.8);
    const E2 = q.p(g, w + o, y + t, -L), F2 = q.p(g, -w - o, y + t, -L), G = q.p(g, w - 0.5, y + t + 0.6, -L), Hh = q.p(g, -w + 0.5, y + t + 0.6, -L);
    q.quad(A, B, Cc, D); q.quad(B, E2, G, Cc); q.quad(F2, A, D, Hh); q.quad(D, Cc, G, Hh); q.quad(E2, F2, Hh, G);
    if (q.near) { q.use(M.soffit); q.floor(g, -w - o, -L, w + o, o, y + t - 0.01, true); }
  };
  if (k.near) k.put(k.mod('dormer', (q) => build(q, LOCAL, 0)), f, 0, h, 0, { win: { lit } });
  else build(k, f, h);
}

export function roof(k: Kit) {
  const cuts = Array.from({ length: 13 }, (_, i) => bayU(i));
  const A: Hip = { u0: 0.2, u1: bayU(7) + 0.6, v0: -0.6, v1: DEEP + 0.8, e: EAVE, r: RIDGE, hip0: 4.5, hip1: 5 };
  hip(k, A, cuts, 11, C.clay);
  // Roof over the north wing, behind the parapet.
  hip(k, { u0: -3.6, u1: 14, v0: 5.2, v1: 27.6, e: 12.7, r: 17.0, hip0: 6, hip1: 8 }, [], 14, C.clay);
  attic(k);
  const B: Hip = { u0: bayU(7) + 0.3, u1: LEN - 0.4, v0: -0.8, v1: ANNEX + 0.6, e: GT + 0.05, r: GT + 4.0, hip0: 5, hip1: 6 };
  hip(k, B, cuts, 12, mixHex(C.clay, '#7e5a50', 0.3));
  const r = new Rng(5);
  for (const [H, i0, i1] of [[A, 1, 5], [B, 8, 11]] as const) for (let i = i0; i <= i1; i++) {
    const u = bayU(i) + BAY / 2, v = mid(H) - 2.1;
    dormer(k, east(u - 1, u, v), at(H, v) + 0.05, r.chance(0.3) ? 0.3 : 0);
  }
  // White party-wall ridges on the southern roof.
  if (k.near) {
    k.use(M.white);
    for (let i = 8; i <= 11; i++) { const u = bayU(i), f = east(u - 0.15, u + 0.15); const y0 = at(B, 0.5), y1 = at(B, 5.2); k.quad(k.p(f, 0, y0 + 0.15, -0.5), k.p(f, 0.3, y0 + 0.15, -0.5), k.p(f, 0.3, y1 + 0.15, -5.2), k.p(f, 0, y1 + 0.15, -5.2)); for (const [s, d] of [[0, -1], [0.3, 1]]) k.quadT(k.p(f, s, y0 - 0.1, -0.5), k.p(f, s, y1 - 0.1, -5.2), k.p(f, s, y1 + 0.15, -5.2), k.p(f, s, y0 + 0.15, -0.5), [f.t[0] * d, 0, f.t[1] * d]); }
  }
  // Close the raised parapets of the south corner.
  k.use(M.white);
  k.prism(ring([bayU(12) + 0.1, 0.1], [LEN - 0.05, 0.1], [SOUTH - 0.1, 3.15], [SOUTH - 0.1, 3.1 + 4.1], [bayU(12) + 0.1, 3.1 + 4.1]), GT - 0.2, GT + 1.4);
}

const DECK = 4.8;

/** Rear elevation, annex and lap pool. Kept simple: the route never sees it. */
export function rear(k: Kit) {
  const cells = (f: HeroFrame, h0: number, h1: number, seed: number) => k.pane(f, 0, h0, f.len, h1, 0, { ...room(0.5, { seed, blind: 0.4 }), cell: [BAY / 2, 3.8], litShare: 0.2, frame: [0.55, 0.55], frameColor: '#d6d3cc', bars: [2, 1] });
  const R1 = fr(RET, DEEP, bayU(7), DEEP), R2 = fr(bayU(7), ANNEX, SOUTH, ANNEX);
  cells(R1, DECK, EAVE + 0.6, 71);
  cells(R2, DECK, GT + 0.5, 72);
  k.use(M.rear); k.rect(R2, STEP - bayU(7), -0.5, R2.len, DECK);
  // Corner block behind the north face.
  const deck = ring([RET, DEEP], [RET, west(RET)], [41.6, west(41.6)], [STEP, west(STEP)], [STEP, ANNEX], [bayU(7), ANNEX], [bayU(7), DEEP]);
  const N1 = fr(NORTH, west(NORTH), RET, west(RET)), N2 = fr(RET, west(RET), RET, DEEP);
  cells(N1, -0.3, 12.9, 73); cells(N2, DECK, 12.9, 74);
  // Annex walls.
  const walls = [fr(RET, west(RET), 41.6, west(41.6)), fr(41.6, west(41.6), STEP, west(STEP)), fr(STEP, west(STEP), STEP, ANNEX)];
  for (const f of walls) {
    k.use(M.rear); k.rect(f, 0, -0.5, f.len, DECK + 1.0);
    if (!k.far) { k.use(M.trim); k.box(f, 0, DECK, -0.25, f.len, DECK + 1.0, 0, 18); }
  }
  const S3 = walls[2];
  for (const s of [0.7, 4.9]) {
    k.pane(S3, s, 0.5, s + 3.5, 3.4, 0.03, { room: 'restaurant', lit: 0.4, kelvin: 3000, blind: 0.6, bars: [6, 1], frameColor: C.dark, seed: 80 + s });
  }
  k.use(S('paving', '#b8ae9c', { wear: 0.4 })); k.cap(deck, DECK);
  // Lap pool.
  const pool = fr(16, 24.2, 56, 23.2);
  k.use(S('limestone', '#cfc8ba')); k.box(pool, 0, DECK, -3.4, pool.len, DECK + 0.4, 0, k.far ? 16 : 31);
  k.use({ mat: 'panel', tint: '#2f6f86', rough: 0.08, glow: 0.25, glowColor: '#58b8d8', weather: 0 }); k.floor(pool, 0.35, -3.05, pool.len - 0.35, -0.35, DECK + 0.42);
  if (k.near) {
    k.use(paint('#9a3a32', { rough: 0.8 }));
    for (let i = 0; i < 8; i++) { const s = 6 + i * 2.2; k.box(pool, s, DECK + 0.25, 1.0, s + 0.7, DECK + 0.35, 2.9, 31); }
    k.use(paint('#8e3a32')); k.box(pool, pool.len - 8, DECK + 1.3, 0.1, pool.len, DECK + 1.36, 0.16, 63);
    for (let s = pool.len - 8; s <= pool.len; s += 2) k.box(pool, s - 0.03, DECK, 0.1, s + 0.03, DECK + 1.3, 0.16, 15);
  }
}
