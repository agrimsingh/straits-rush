// Hand-placed markings of the Fullerton stretch that belong to no single edge.
import { fullertonFit, fullertonX, fullertonZ, acrossFullerton } from '../kit/fullerton';
import { ISLAND_N, islandOuter, LAYBY_N, LAYBY_S, laybyOuter } from '../kit/fullerton-layby';
import { project } from '../kit/geom';
import { model } from '../surface/footway';
import { laybyFrame } from '../surface/layby';
import type { RoadEdge } from '../kit/types';
import type { P, Painter } from './painter';
import type { Plan } from './plan';
import { STYLE as S } from './styles';

const at = (u: number, v: number): P => ({ x: fullertonX(u, v), y: 4, z: fullertonZ(u, v) });

/** Corridor v of the kerb of `e` on the given side where it crosses u. */
function kerbV(e: RoadEdge, u: number, guess: number, side: 1 | -1) {
  const q = at(u, guess), p = project(e.pts, e.cum, q.x, q.z);
  return acrossFullerton(p.x, p.z) - side * (e.width / 2);
}

export function paintFullerton(pl: Plan, pt: Painter) {
  const d = pl.city.data, fit = fullertonFit(d);
  if (!fit) return;
  const edges = [...fit.edges.keys()].map((i) => d.edges[i]);
  const main = edges.find((e) => e.geo[0] === 'w635276800:0'), slip = edges.find((e) => e.geo[0] === 'w649059109:0');
  pt.wear = 0.8;
  paintLayby(pl, pt);
  if (!main || !slip) return;

  // chevron gore where Fullerton Square leaves the main carriageway
  let nose = -1;
  for (let u = 40; u < 80; u += 0.5) {
    const v = (kerbV(main, u, -8, 1) + kerbV(slip, u, -18, -1)) / 2;
    if (!pt.ok(at(u, v))) { nose = u; break; }
  }
  if (nose < 0) return;
  const u1 = nose - 1.2, u0 = u1 - 20, mid = (u: number) => (kerbV(main, u, -8, 1) + kerbV(slip, u, -18, -1)) / 2;
  const w = Math.max(1.6, Math.min(2.6, kerbV(main, u1, -8, 1) - kerbV(slip, u1, -18, -1) + 0.6));
  const tip = mid(u0), end = mid(u1);
  const C = (u: number) => tip + ((end - tip) * (u - u0)) / (u1 - u0), H = (u: number) => ((w / 2) * (u - u0)) / (u1 - u0);
  const side = (k: number) => Array.from({ length: 6 }, (_, i) => { const u = u0 + ((u1 - u0) * i) / 5; return at(u, C(u) + k * H(u)); });
  pt.stroke(S.m, side(1)); pt.stroke(S.m, side(-1));
  pt.stroke(S.h, [at(u0 - 6, tip), at(u0, tip)]);
  if (pt.lod === 0) for (let u = u0 + 7; u < u1; u += 2.6) {
    const b = Math.min(1.2, H(u) * 1.1), q = u + b / 2;
    pt.stroke(S.hatch, [at(q, C(q) + H(q)), at(u - b / 2, C(u)), at(q, C(q) - H(q))]);
  }
}

/** Double yellow lines round the lay-by and a chevron at the nose of its island. */
function paintLayby(pl: Plan, pt: Painter) {
  const F = laybyFrame(model(pl.city).net);
  if (!F) return;
  const P = (u: number, v: number): P => ({ x: fullertonX(u, v), y: F.y(u, v), z: fullertonZ(u, v) });
  const outer = (u: number) => laybyOuter(u, F.main(u));
  const pts: P[] = [];
  const flush = () => { if (pts.length > 1) pt.stroke(S.i, pts.splice(0)); pts.length = 0; };
  for (let u = LAYBY_N + 0.5; u >= LAYBY_S + 3; u -= 1.5) {
    const k = (outer(u + 0.5) - outer(u - 0.5)), l = Math.hypot(1, k);
    const q = P(u + (0.45 * k) / l, outer(u) - 0.45 / l);
    if (pt.ctx.owns(q.x, q.z)) { pts.push(q); if (pts.length > 8) { const last = pts[pts.length - 1]; flush(); pts.push(last); } }
    else { if (pts.length) pts.push(q); flush(); }
  }
  flush();
  const tip = P(ISLAND_N + 12, F.main(ISLAND_N + 12) + 0.3);
  if (!pt.ctx.owns(tip.x, tip.z)) return;
  const a = P(ISLAND_N - 0.5, F.main(ISLAND_N - 0.5) + 0.15), b = P(ISLAND_N - 0.5, islandOuter(ISLAND_N - 0.5, F.main(ISLAND_N - 0.5)) + 0.3);
  pt.stroke(S.m, [a, tip, b]);
  if (pt.lod === 0) for (const t of [0.25, 0.45, 0.65]) pt.line(S.chev, { x: a.x + (tip.x - a.x) * t, y: a.y, z: a.z + (tip.z - a.z) * t }, { x: b.x + (tip.x - b.x) * (t - 0.12), y: b.y, z: b.z + (tip.z - b.z) * (t - 0.12) });
}

/** Surveyed lane dividers of the southbound carriageway: [u, bus line, middle line, right line] left of the centreline. */
const EAST_LANES = [[-30, 0.2, -3.4, -7.4], [-14, 1.0, -2.5, -6.7], [1, 2.0, -1.5, -5.6], [17, 2.6, -0.4, -4.7], [34, 2.9, -0.2, -4.5], [58, 2.4, -0.6, -3.9],
  [82, 2.4, -0.7, -3.9], [106, 2.8, -0.4, -3.5], [130, 2.7, -0.4, -3.6], [160, 2.35, -0.45, -3.75], [180, 2.7, -0.3, -3.7], [204, 3.4, 0.1, -3.5]];

/** Moves the nominal lanes of a four-lane southbound edge onto the surveyed dividers, which give the bus lane more room. */
export function eastLanes(e: RoadEdge, u: (s: number) => number, base: (s: number, lat: number) => number) {
  if (e.fwd.length !== 4 || e.bwd.length) return base;
  return (s: number, lat: number) => {
    const q = u(s), T = EAST_LANES, nom = base(s, lat);
    const w = Math.min(1, (q - T[0][0] + 20) / 20, (T[T.length - 1][0] + 16 - q) / 16);
    if (w <= 0) return nom;
    let i = 0;
    while (i < T.length - 2 && q > T[i + 1][0]) i++;
    const A = T[i], B = T[i + 1], t = Math.max(0, Math.min(1, (q - A[0]) / (B[0] - A[0])));
    const D = (k: number) => A[k] + (B[k] - A[k]) * t;
    const r = D(3), m = D(2), l = D(1), k = (lat - e.split) / e.laneWidth;
    const fit = k <= 2 ? r + (k - 1) * (m - r) : k <= 3 ? m + (k - 2) * (l - m) : l + (k - 3) * (e.split + 4 * e.laneWidth - l);
    return nom + (fit - nom) * w;
  };
}
