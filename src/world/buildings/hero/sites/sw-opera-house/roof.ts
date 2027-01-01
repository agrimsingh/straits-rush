// Two-tier hipped clay roof over the main block and the lower wing toward Temple Street.
import type { Vec3 } from '../../../core/types';
import type { HeroSurface } from '../../api';
import { F, ring, W, type Kit } from './kit';
import { CLAY_RIDGE, CLAY_ROOF, CLAY_ROOF_17, PITCH, roofAt, STEEL, TIMBER_PAINTED, TIMBER_SOFFIT, WALL } from './look';

type P2 = [number, number];

/** One sloped face from eave a→b up to ridge c→d (c above b, d above a). */
function slope(k: Kit, a: P2, b: P2, c: P2, d: P2, h0: number, h1: number, mat: HeroSurface = CLAY_ROOF) {
  const P = (q: P2, h: number): Vec3 => { const w = W(q[0], q[1]); return [w[0], k.g + h, w[1]]; };
  k.use(mat); k.slope(P(a, h0), P(b, h0), P(c, h1), P(d, h1));
}

function ridge(k: Kit, a: P2, ha: number, b: P2, hb: number, w = 0.28) {
  if (k.far) return;
  const A = W(a[0], a[1]), B = W(b[0], b[1]);
  k.use(CLAY_RIDGE); k.beam([A[0], k.g + ha + 0.04, A[1]], [B[0], k.g + hb + 0.04, B[1]], w, 0.16);
}

/** Hipped roof over a rectangle, cut flat after `cut` metres. */
export function hip(k: Kit, u0: number, v0: number, u1: number, v1: number, h0: number, pitch = PITCH, cut = 99) {
  const du = u1 - u0, dv = v1 - v0, r = Math.min(du, dv) / 2, i = Math.min(r, cut), h1 = h0 + i * pitch;
  const A: P2 = [u0, v0], B: P2 = [u1, v0], C: P2 = [u1, v1], D: P2 = [u0, v1];
  const a: P2 = [u0 + i, v0 + i], b: P2 = [u1 - i, v0 + i], c: P2 = [u1 - i, v1 - i], d: P2 = [u0 + i, v1 - i];
  slope(k, A, B, b, a, h0, h1); slope(k, B, C, c, b, h0, h1); slope(k, C, D, d, c, h0, h1); slope(k, D, A, a, d, h0, h1);
  ridge(k, A, h0, a, h1); ridge(k, B, h0, b, h1); ridge(k, C, h0, c, h1); ridge(k, D, h0, d, h1);
  if (i >= r - 1e-3) ridge(k, a, h1, c, h1, 0.34);
  return h1;
}

/** Gable roof with its ridge along v. */
export function gableV(k: Kit, u0: number, v0: number, u1: number, v1: number, h0: number, ridge0 = v0, pitch = PITCH) {
  const um = (u0 + u1) / 2, h1 = h0 + (um - u0) * pitch;
  slope(k, [u1, v0], [u1, v1], [um, v1], [um, v0], h0, h1, CLAY_ROOF_17); slope(k, [u0, v1], [u0, v0], [um, v0], [um, v1], h0, h1, CLAY_ROOF_17);
  ridge(k, [um, ridge0], h1, [um, v1], h1, 0.3);
  return h1;
}

export function roof(k: Kit, LU: number, LV: number, NU: number, NV: number, E: number) {
  // Main block: lower skirt, clerestory and upper hip.
  const h0 = roofAt(E), cut = 9.5;
  const u0 = -E, v0 = -E, u1 = LU + 0.6, v1 = NV + 0.4;
  const hs = hip(k, u0, v0, u1, v1, h0, PITCH, cut);
  const cu0 = u0 + cut, cv0 = v0 + cut, cu1 = u1 - cut, cv1 = v1 - cut, ch = hs + 1.1;
  const sides = [F(cu0, cv0, cu1, cv0), F(cu1, cv0, cu1, cv1), F(cu1, cv1, cu0, cv1), F(cu0, cv1, cu0, cv0)];
  for (const f of sides) {
    k.use(WALL); k.rect(f, 0, hs - 0.2, f.len, ch);
    if (k.near) {
      k.use({ mat: 'louvre', tint: '#6d6258', metal: 0 }); k.rect(f, 0.4, hs + 0.3, f.len - 0.4, ch - 0.3, 0.03);
      k.use(TIMBER_PAINTED); for (let s = 0.4; s < f.len; s += 1.6) k.box(f, s - 0.08, hs, 0, s + 0.08, ch, 0.08, 13);
    }
  }
  hip(k, cu0 - 0.8, cv0 - 0.8, cu1 + 0.8, cv1 + 0.8, ch - 0.1, 0.42);
  k.use(TIMBER_SOFFIT); k.prism(ring([[cu0 - 0.8, cv0 - 0.8], [cu1 + 0.8, cv0 - 0.8], [cu1 + 0.8, cv1 + 0.8], [cu0 - 0.8, cv1 + 0.8]]), ch - 0.22, ch - 0.1, false, true);

  // Wing toward Temple Street: ridge along v, hipped at the street end.
  const wu0 = NU - 0.3, wu1 = LU + 0.6, wv1 = LV + E, wv0 = NV - 6, wm = (wu0 + wu1) / 2, wr = (wu1 - wu0) / 2, wh = h0 + wr * PITCH;
  const top: P2 = [wm, wv1 - wr];
  slope(k, [wu1, wv1], [wu0, wv1], top, top, h0, wh);
  slope(k, [wu1, wv0], [wu1, wv1], top, [wm, wv0], h0, wh);
  slope(k, [wu0, wv1], [wu0, wv0], [wm, wv0], top, h0, wh);
  ridge(k, [wu1, wv1], h0, top, wh); ridge(k, [wu0, wv1], h0, top, wh); ridge(k, top, wh, [wm, wv0], wh, 0.34);
  // Close the gable where the wing meets the main roof.
  const g = F(wu0, wv0, wu1, wv0);
  k.use(WALL); k.shape(g, [[0, h0 - 1.2], [g.len, h0 - 1.2], [g.len / 2, wh]], 0);

  // Eave edges on the lane and party sides.
  k.use(TIMBER_PAINTED);
  const edge = (a: P2, b: P2) => { const f = F(a[0], a[1], b[0], b[1]); k.rect(f, 0, h0 - 0.18, f.len, h0, 0); k.flat(f, 0, -0.7, f.len, 0, h0 - 0.1, true); };
  edge([u1, 0], [u1, LV]); edge([wu0, wv1 - E], [wu0, NV]);

  if (k.near) {
    // Vent stacks on the lane slope.
    for (const [u, v] of [[wu1 - 4, LV - 12], [wu1 - 5, LV - 15.5], [u1 - 4.5, 9]]) {
      const p = W(u, v), y = h0 + (u1 - u) * PITCH;
      k.use(STEEL); k.cyl(p[0], p[1], 0.16, y - 0.3, y + 0.9, 8, 0.16, false); k.cyl(p[0], p[1], 0.28, y + 0.9, y + 1.05, 8, 0.05);
    }
  }
}
