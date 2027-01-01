// Continuous hipped clay roof with vent strips, gabled corner pavilions and a raised ridge behind each.
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { crown, eaves, GABLE } from './facade';
import { dir, F, type Kit, W } from './kit';
import { ATTIC, CLAY_RIDGE, CLAY_ROOF, EAVE, PAV, PLASTER_ROUGH, roofAt, ROOF_TINTS, surf, TOP, TRIM, U0, U1, UNIT, V0, V1, WALL } from './look';

type P2 = [number, number];
const P = (k: Kit, q: P2, h: number): Vec3 => { const w = W(q[0], q[1]); return [w[0], k.g + h, w[1]]; };

/** One sloped face from eave a→b up to ridge c→d (c above b, d above a). */
function slope(k: Kit, a: P2, b: P2, c: P2, d: P2, h0: number, h1: number, mat: HeroSurface = CLAY_ROOF) {
  k.use(mat); k.slope(P(k, a, h0), P(k, b, h0), P(k, c, h1), P(k, d, h1));
}
function ridge(k: Kit, a: P2, ha: number, b: P2, hb: number, w = 0.26) {
  if (k.far) return;
  k.use(CLAY_RIDGE); if (k.near) k.rod(P(k, a, ha), P(k, b, hb), w * 0.55, 6); else k.beam(P(k, a, ha + 0.04), P(k, b, hb + 0.04), w, 0.15);
}

export const PAV_EAVE = 0.6, PAV_BASE = ATTIC + 0.12;
const RISE = 0.3; // pitch of the main roof inside the wall line

/** White curved-crown end wall of a raised roof. */
function endWall(k: Kit, f: HeroFrame, foot: number, y: number, rise: number) {
  const c = f.len / 2, L = crown(c, c, y, rise, k.near ? 4 : 2);
  const edge: P2[] = [...L, ...L.slice(0, -1).reverse().map(([s, h]): P2 => [2 * c - s, h])];
  const o: P2[] = [[0, foot], [f.len, foot], ...edge.slice().reverse()];
  k.use(WALL); k.shape(f, o, 0.1); k.polyT(o.map(([s, h]) => k.p(f, s, h, -0.15)), dir(f, 0, 0, -1));
  k.use(TRIM);
  for (let i = 0; i + 1 < edge.length; i++) {
    const [p, q] = [edge[i], edge[i + 1]];
    k.quadT(k.p(f, p[0], p[1], 0.16), k.p(f, q[0], q[1], 0.16), k.p(f, q[0], q[1], -0.2), k.p(f, p[0], p[1], -0.2), dir(f, (p[0] + q[0]) / 2 - c, 1, 0));
    if (k.near) k.bar(f, p[0], p[1] - 0.12, q[0], q[1] - 0.12, 0.24, 0.08, 0.16);
  }
  for (const [s, sg] of [[0, -1], [f.len, 1]]) k.side(f, s, foot, edge[0][1], -0.15, 0.1, sg);
}

function pavilion(k: Kit, v0: number, v1: number, south: boolean) {
  const u0 = U1 - PAV, um = U1 - PAV / 2, h1 = ATTIC + GABLE - 0.35, he = PAV_BASE - PAV_EAVE * 0.42;
  const a = south ? v0 + 0.2 : v0 + 0.1, b = south ? v1 - 0.1 : v1 - 0.2;
  slope(k, [U1 + PAV_EAVE, a], [U1 + PAV_EAVE, b], [um, b], [um, a], he, h1);
  slope(k, [u0 - PAV_EAVE, b], [u0 - PAV_EAVE, a], [um, a], [um, b], he, h1);
  ridge(k, [um, a], h1, [um, b], h1);
  const front = F(U1, v0, U1, v1), back = F(u0, v1, u0, v0), inner = south ? F(U1, v1, u0, v1) : F(u0, v0, U1, v0);
  k.use(WALL); k.rect(back, 0, TOP, back.len, ATTIC + 0.1);
  endWall(k, inner, TOP, ATTIC, GABLE);
  eaves(k, front, a - v0, b - v0, PAV_BASE, PAV_EAVE);
}

/** Height of the main roof at a plan point. */
const mainAt = (u: number, v: number) => roofAt(0) + Math.min(U1 - u, u - U0, v - V0, V1 - v) * RISE;

/** Raised gable roof behind a pavilion, its ridge parallel to Trengganu Street. */
function raised(k: Kit, v0: number, v1: number) {
  const u1 = U1 - 7.5, u0 = u1 - 4.4, um = (u0 + u1) / 2, y = mainAt(u1, (v0 + v1) / 2) + 0.1, h1 = y + 1.5;
  slope(k, [u1 + 0.3, v0], [u1 + 0.3, v1], [um, v1], [um, v0], y - 0.2, h1);
  slope(k, [u0 - 0.3, v1], [u0 - 0.3, v0], [um, v0], [um, v1], y - 0.2, h1);
  ridge(k, [um, v0], h1, [um, v1], h1);
  k.use(WALL); k.rect(F(u1, v0, u1, v1), 0, y - 1.2, v1 - v0, y);
  endWall(k, F(u0, v0, u1, v0), y - 2, y, 1.8); endWall(k, F(u1, v1, u0, v1), y - 2, y, 1.8);
}

export function roof(k: Kit) {
  const h0 = roofAt(EAVE), cut = (U1 - U0) / 2 + EAVE, h1 = roofAt(0) + (cut - EAVE) * RISE;
  const u0 = U0 - EAVE, v0 = V0 - EAVE, u1 = U1 + EAVE, v1 = V1 + EAVE;
  const A: P2 = [u0, v0], B: P2 = [u1, v0], C: P2 = [u1, v1], D: P2 = [u0, v1];
  const a: P2 = [u0 + cut, v0 + cut], d: P2 = [u0 + cut, v1 - cut];
  const tone = (i: number): HeroSurface => ({ ...CLAY_ROOF, tint: ROOF_TINTS[i % ROOF_TINTS.length], wear: 0.4 + 0.1 * (i % 3) });
  const mix = (x: P2, y: P2, t: number): P2 => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t];
  /** Split a long slope into sections that weathered differently. */
  const run = (p: P2, q: P2, r: P2, s: P2, n: number, o: number) => {
    if (!k.near) { slope(k, p, q, r, s, h0, h1); return; }
    for (let i = 0; i < n; i++) slope(k, mix(p, q, i / n), mix(p, q, (i + 1) / n), mix(s, r, (i + 1) / n), mix(s, r, i / n), h0, h1, tone(i * 2 + o));
  };
  slope(k, A, B, a, a, h0, h1, tone(0)); run(B, C, d, a, 7, 1); slope(k, C, D, d, d, h0, h1, tone(2)); run(D, A, a, d, 5, 3);
  ridge(k, A, h0, a, h1); // Start the front hips behind the pavilions.
  const t = 0.6, hm = h0 + (h1 - h0) * t;
  ridge(k, mix(B, a, t), hm, a, h1); ridge(k, mix(C, d, t), hm, d, h1); ridge(k, D, h0, d, h1); ridge(k, a, h1, d, h1, 0.32);

  pavilion(k, V0, V0 + UNIT, true);
  pavilion(k, V1 - UNIT, V1, false);
  raised(k, V0 + UNIT + 3, V0 + UNIT + 11);
  raised(k, V1 - UNIT - 11, V1 - UNIT - 3);
  if (k.far) return;

  // Dark vent strips and low party ridges running down the Trengganu slope.
  const vent = surf('louvre', '#4a4a4c', { metal: 0.2, scale: 1.2, rough: 0.7, wear: 0.4 });
  const on = (inset: number, v: number, lift: number) => P(k, [U1 - inset, v], h0 + ((inset + EAVE) / cut) * (h1 - h0) + lift);
  for (let i = 1; i < 6; i++) {
    const v = V0 + i * UNIT + UNIT / 2;
    k.use(vent); k.beam(on(1.6, v, 0.12), on(6.6, v, 0.12), 0.7, 0.3);
    if (i > 1) { k.use({ ...PLASTER_ROUGH, tint: '#9a7a70' }); k.beam(on(0.4, v - UNIT / 2, 0.1), on(7, v - UNIT / 2, 0.1), 0.3, 0.35); }
  }
}
