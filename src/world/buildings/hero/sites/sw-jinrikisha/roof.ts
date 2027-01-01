// Clay roofs of the two wings, the raised party walls with shaped gables, and the louvred jack roof.
import type { Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import { louvres } from './corner';
import { EAVE } from './front';
import { F, W, edges, ring } from './kit';
import type { Kit } from './kit';
import { BACK, CLAY, JOINERY, RIDGE, TRIM, TRIM2, WHITE, tile } from './look';
import { CS, L0, LEN_E, LEN_N, OUTLINE, P1, P2, SN, U0, meet, outline, side, sp } from './plan';

const RIDGE_I = 4.6, PITCH = 0.5, UP: Vec3 = [0, 1, 0];
const roofH = (i: number) => EAVE + 0.05 + PITCH * ((i < RIDGE_I ? i : 2 * RIDGE_I - i) + 0.6);
const TOP = roofH(RIDGE_I);

type Q = [number, number];
/** Keep the part of a (l, i) polygon where g >= 0. */
function clip(p: Q[], g: (q: Q) => number): Q[] {
  const o: Q[] = [];
  p.forEach((a, j) => {
    const b = p[(j + 1) % p.length], ga = g(a), gb = g(b);
    if (ga >= 0) o.push(a);
    if (ga >= 0 !== gb >= 0) { const t = ga / (ga - gb); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return o;
}

function slope(k: Kit, sd: 1 | -1, l0: number, l1: number, i0: number, i1: number, ) {
  // stop behind the corner front so the slopes stay clear of the pediment
  const p = clip(clip([[l0, i0], [l1, i0], [l1, i1], [l0, i1]], (q) => q[0] - meet(q[1])), (q) => q[0] * CS + q[1] * SN - (U0 + 1.0));
  if (p.length >= 3) k.polyT(p.map(([l, i]) => sp(k, sd, l, i, roofH(i))), UP);
}

/** Party wall across a wing with a shaped gable over the ridge. */
function party(k: Kit, sd: 1 | -1, l: number, len: number, dated: boolean, jack = 0) {
  const a = W(...side(sd, l, 0)), b = W(...side(sd, l, len)), f0 = frameOn(a, b);
  const faces: [HeroFrame, (i: number) => number][] = [[f0, (i) => i], [frameOn(b, a), (i) => len - i]];
  const th = 0.16, lift = 0.35, g0 = RIDGE_I - 1.0, g1 = RIDGE_I + 1.0, gt = TOP + 1.1 + jack * 0.6;
  const prof: [number, number][] = [[0.1, roofH(0.1) + lift], [g0 - 0.5, roofH(g0 - 0.5) + lift], [g0, TOP + 0.45 + jack * 0.4], [g0, gt], [g1, gt], [g1, TOP + 0.45 + jack * 0.4], ...(len > g1 + 0.6 ? [[g1 + 0.5, roofH(g1 + 0.5) + lift] as [number, number]] : []), [Math.max(len, g1 + 0.2), roofH(len) + lift]];
  const crown = (i: number) => gt + 0.45 * Math.sin(((i - g0) / (g1 - g0)) * Math.PI);
  const N = k.near ? 8 : 2;
  for (const [f, S] of faces) {
    k.use(TRIM2);
    for (let j = 0; j + 1 < prof.length; j++) {
      const [ia, ha] = prof[j], [ib, hb] = prof[j + 1];
      if (ib - ia < 1e-3) continue;
      k.shape(f, [[S(ia), roofH(ia) - 0.3], [S(ib), roofH(ib) - 0.3], [S(ib), hb], [S(ia), ha]], th);
    }
    for (let j = 0; j < N; j++) {
      const ia = g0 + ((g1 - g0) * j) / N, ib = g0 + ((g1 - g0) * (j + 1)) / N;
      k.shape(f, [[S(ia), gt], [S(ib), gt], [S(ib), crown(ib)], [S(ia), crown(ia)]], th);
    }
    if (k.near) {
      k.use(TRIM);
      for (let j = 0; j + 1 < prof.length; j++) {
        const [ia, ha] = prof[j], [ib, hb] = prof[j + 1];
        if (j === 3) continue;
        const [p, q] = S(ia) <= S(ib) ? [[S(ia), ha], [S(ib), hb]] : [[S(ib), hb], [S(ia), ha]];
        k.bar(f, p[0], p[1], q[0], q[1], 0.14, th, th + 0.08);
      }
      for (let j = 0; j < N; j++) {
        const ia = g0 + ((g1 - g0) * j) / N, ib = g0 + ((g1 - g0) * (j + 1)) / N;
        const [p, q] = S(ia) <= S(ib) ? [[S(ia), crown(ia)], [S(ib), crown(ib)]] : [[S(ib), crown(ib)], [S(ia), crown(ia)]];
        k.bar(f, p[0], p[1], q[0], q[1], 0.14, th, th + 0.08);
      }
      if (dated) { k.use(tile('date', WHITE)); k.rect(f, S(RIDGE_I) - 0.8, gt - 0.75, S(RIDGE_I) + 0.8, gt - 0.05, th + 0.02); }
    }
  }
  // coping
  k.use(TRIM);
  const top: [number, number][] = [...prof.slice(0, 4), ...Array.from({ length: N - 1 }, (_, j) => { const i = g0 + ((g1 - g0) * (j + 1)) / N; return [i, crown(i)] as [number, number]; }), ...prof.slice(4)];
  for (let j = 0; j + 1 < top.length; j++) {
    const [ia, ha] = top[j], [ib, hb] = top[j + 1], di = ib - ia, dh = hb - ha;
    const o = sp(k, sd, l, -dh, di), z = sp(k, sd, l, 0, 0);
    k.quadT(k.p(f0, ia, ha, -th), k.p(f0, ib, hb, -th), k.p(f0, ib, hb, th), k.p(f0, ia, ha, th), [o[0] - z[0], o[1] - z[1], o[2] - z[2]]);
  }
  if (k.near) k.box(frameOn(W(...side(sd, l - sd * 0.25, 0)), W(...side(sd, l + sd * 0.25, 0))), 0, EAVE, -0.3, 0.5, EAVE + 0.45, 0.3);
}

export function roof(k: Kit) {
  const wn = (LEN_N - L0) / 8, we = (LEN_E - L0) / 12;
  const cutsN = [0, L0 + 3 * wn, L0 + 6 * wn, LEN_N], cutsE = [0, L0 + 4 * we, L0 + 8 * we, LEN_E];
  const IN = (sd: 1 | -1) => (sd > 0 ? 9.4 : 7.8);
  for (const [sd, cuts] of [[1, cutsN], [-1, cutsE]] as const) for (let j = 0; j + 1 < cuts.length; j++) {
    const inner = IN(sd);
    k.use(CLAY[(j + (sd > 0 ? 0 : 1)) % 3]);
    slope(k, sd, cuts[j], cuts[j + 1], -0.6, RIDGE_I);
    slope(k, sd, cuts[j], cuts[j + 1], RIDGE_I, inner);
  }
  // deck under the corner and over the courtyard behind the wings
  k.use(CLAY[1]);
  k.cap(outline(), EAVE - 0.12);

  // close the cut ends of the slopes beside the tower
  k.use(TRIM2);
  const uc = U0 + 1.0, vc = (uc * SN) / CS, hc = roofH(0);
  for (const sd of [1, -1]) k.quadT(k.wp(uc, 0, EAVE - 0.12), k.wp(uc, sd * vc, EAVE - 0.12), k.wp(uc, sd * vc, hc), k.wp(uc, 0, roofH(uc * SN)), [k.wp(-1, 0, 0)[0] - k.wp(0, 0, 0)[0], 0, k.wp(-1, 0, 0)[2] - k.wp(0, 0, 0)[2]]);

  // end walls
  const E = edges(outline());
  k.use(BACK);
  for (const f of E) {
    const mid: [number, number] = [f.o[0] + (f.t[0] * f.len) / 2, f.o[1] + (f.t[1] * f.len) / 2];
    const near = (p: [number, number]) => { const q = W(...p); return Math.hypot(q[0] - mid[0], q[1] - mid[1]) < 0.5; };
    const half = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if ([half(OUTLINE[2], P1), half(P1, P2), half(P2, OUTLINE[5])].some(near)) k.rect(f, 0, -0.4, f.len, EAVE);
  }
  for (const [sd, len] of [[1, LEN_N], [-1, LEN_E]] as const) {
    const inner = IN(sd);
    const o = sp(k, sd, len + 1, 0, 0), z = sp(k, sd, len, 0, 0), t: Vec3 = [o[0] - z[0], 0, o[2] - z[2]];
    k.use(BACK); k.polyT([sp(k, sd, len, 0, EAVE - 0.2), sp(k, sd, len, inner, EAVE - 0.2), sp(k, sd, len, inner, roofH(inner)), sp(k, sd, len, RIDGE_I, TOP), sp(k, sd, len, 0, roofH(0))], t);
    const q = sp(k, sd, len, inner + 1, 0), r = sp(k, sd, len, inner, 0);
    k.quadT(sp(k, sd, meet(inner), inner, EAVE - 0.2), sp(k, sd, len, inner, EAVE - 0.2), sp(k, sd, len, inner, roofH(inner)), sp(k, sd, meet(inner), inner, roofH(inner)), [q[0] - r[0], 0, q[2] - r[2]]);
    // close the gap under the overhanging eave
    k.use(TRIM); k.quadT(sp(k, sd, L0, 0, EAVE - 0.1), sp(k, sd, len, 0, EAVE - 0.1), sp(k, sd, len, 0, roofH(0)), sp(k, sd, L0, 0, roofH(0)), [r[0] - q[0], 0, r[2] - q[2]]);
    if (k.near) { k.use(RIDGE); k.rod(sp(k, sd, meet(RIDGE_I), RIDGE_I, TOP + 0.02), sp(k, sd, len, RIDGE_I, TOP + 0.02), 0.14, 6); }
  }
  if (k.far) { k.use(CLAY[1]); k.prism(ring([side(-1, cutsE[1], 4), side(-1, cutsE[2], 4), side(-1, cutsE[2], 7), side(-1, cutsE[1], 7)]), TOP, TOP + 1.4); return; }

  party(k, 1, cutsN[1], Math.min(IN(1), (cutsN[1] * SN) / CS), true);
  party(k, 1, cutsN[2], IN(1), false);
  party(k, -1, cutsE[1], IN(-1), true, 1);
  party(k, -1, cutsE[2], IN(-1), true, 1);
  jack(k, cutsE[1] + 0.2, cutsE[2] - 0.2);
}

function jack(k: Kit, l0: number, l1: number) {
  const i0 = 3.2, i1 = 6.0, y0 = roofH(i0) - 0.1, y1 = y0 + 1.5;
  const fr = [F(...side(-1, l1, i0), ...side(-1, l0, i0)), F(...side(-1, l0, i1), ...side(-1, l1, i1))];
  for (const f of fr) {
    const n = 6, w = f.len / n;
    if (!k.near) louvres(k, f, 0, y0 + 0.2, f.len, y1, 0);
    else for (let j = 0; j < n; j++) {
      louvres(k, f, j * w, y0 + 0.2, (j + 1) * w, y1, 0, 0.18);
      if (k.near) { k.use(JOINERY); k.box(f, j * w - 0.07, y0, 0, j * w + 0.07, y1, 0.14, 13); }
    }
    k.use(JOINERY); k.box(f, 0, y0 - 0.1, 0, f.len, y0 + 0.2, 0.14, 17);
  }
  k.use(CLAY[2]);
  const apex = y1 + 0.85;
  for (const [ia, sg] of [[i0 - 0.4, -1], [i1 + 0.4, 1]]) {
    k.use(CLAY[2]); k.quadT(sp(k, -1, l0, ia, y1 - 0.1), sp(k, -1, l1, ia, y1 - 0.1), sp(k, -1, l1, RIDGE_I, apex), sp(k, -1, l0, RIDGE_I, apex), UP);
    k.use(TRIM2); k.quadT(sp(k, -1, l0, ia, y1 - 0.12), sp(k, -1, l1, ia, y1 - 0.12), sp(k, -1, l1, ia - sg * 0.5, y1), sp(k, -1, l0, ia - sg * 0.5, y1), [0, -1, 0]);
  }
  for (const [l, s] of [[l0, -1], [l1, 1]]) {
    const o = sp(k, -1, l + s, 0, 0), z = sp(k, -1, l, 0, 0);
    k.use(TRIM2); k.polyT([sp(k, -1, l, i0, y0), sp(k, -1, l, i1, y0), sp(k, -1, l, i1, y1), sp(k, -1, l, RIDGE_I, apex), sp(k, -1, l, i0, y1)], [o[0] - z[0], 0, o[2] - z[2]]);
  }
}
