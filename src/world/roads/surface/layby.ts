// Authored carriageway, planted island and outer footway of the Clifford Pier lay-by.
import { acrossFullerton, alongFullerton, fullertonFit, fullertonX, fullertonZ } from '../kit/fullerton';
import { ISLAND_N, ISLAND_S, islandOuter, LAYBY_N, LAYBY_S, laybyOuter, PAD } from '../kit/fullerton-layby';
import { stretchSide } from '../kit/fullerton-sections';
import { lerp, smooth } from '../kit/geom';
import { ROAD_BASE } from './corners';
import type { Net, Strip } from './net';
import { F_FRONT, F_ISLAND, F_SOFT, kerb, nextGroup, quadPiece, type Source } from './pieces';
import { M } from './verge';

export interface LaybyFrame { main(u: number): number; y(u: number, v: number): number; edge: number }

/** The main carriageway's kerb beside the lay-by. */
export function laybyFrame(net: Net): LaybyFrame | null {
  const fit = fullertonFit(net.city.data);
  if (!fit) return null;
  const line: number[][] = [];
  let owner: Strip | null = null;
  for (const id of fit.edges.keys()) {
    const e = net.city.data.edges[id];
    if (stretchSide(e) !== 'east' && e.geo[0] !== 'w670664313:1') continue;
    if (e.geo[0] === 'w670664313:1') owner = net.strip(id);
    const st = net.strip(id);
    for (let i = 0; i < st.n; i++) {
      const x = st.x[i] + st.lx[i] * st.h[i], z = st.z[i] + st.lz[i] * st.h[i];
      line.push([alongFullerton(x, z), acrossFullerton(x, z), st.y[i]]);
    }
  }
  if (!owner) return null;
  line.sort((a, b) => a[0] - b[0]);
  const at = (u: number, k: number) => {
    let i = 1;
    while (i < line.length - 1 && line[i][0] < u) i++;
    const a = line[i - 1], b = line[i];
    return lerp(a[k], b[k], Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0] || 1))));
  };
  return { main: (u) => at(u, 1), y: (u, v) => net.height(fullertonX(u, v), fullertonZ(u, v), at(u, 2)), edge: owner.id };
}

function stations(a: number, b: number, marks: number[]) {
  const cuts = [a, ...marks.filter((m) => m > a && m < b), b].sort((p, q) => p - q), out = [a];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const n = Math.max(1, Math.ceil((cuts[i + 1] - cuts[i]) / 3));
    for (let k = 1; k <= n; k++) out.push(lerp(cuts[i], cuts[i + 1], k / n));
  }
  return out;
}

const MARKS = [-46.6, -46.2, -45.6, -44.8, -44, -42.8, -41.5, -37.5, -37.1, -36.2, -34.5, -25.5, -23, PAD[0], PAD[1], 25.6, 26.4, 26.85, 27, 42, 44];

/** Outward normals of a polyline of [x, z, y], pointing to the left of travel when `sg` is 1. */
function normals(P: number[][], sg: number) {
  return P.map((_, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [(dz / l) * sg, (-dx / l) * sg];
  });
}

export function laybyRoad(net: Net, src: Source, id: number) {
  const F = laybyFrame(net);
  if (!F) return;
  const grp = nextGroup(), prio = ROAD_BASE + 50;
  const V = (u: number, v: number, out = 0) => [fullertonX(u, v), fullertonZ(u, v), F.y(u, v), v, u, v, out];
  const outer = (u: number) => laybyOuter(u, F.main(u)), inner = (u: number) => islandOuter(u, F.main(u));
  const us = stations(LAYBY_S, LAYBY_N, MARKS);
  for (let i = 0; i + 1 < us.length; i++) {
    const a = us[i], b = us[i + 1], isle = a >= ISLAND_S && b <= ISLAND_N;
    const ia = isle ? inner(a) : F.main(a) - 0.6, ib = isle ? inner(b) : F.main(b) - 0.6;
    quadPiece(src, [...V(a, ia), ...V(b, ib), ...V(b, outer(b)), ...V(a, outer(a))], prio, M.asphalt, true, id, grp, 0);
  }
  const run = (P: number[][], sg: number) => {
    const N = normals(P, sg);
    let s = 0;
    for (let i = 0; i + 1 < P.length; i++) { kerb(src, P[i], P[i + 1], N[i], N[i + 1], s, grp, prio, id, 0); s += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); }
  };
  // travelling north, east lies to the right
  run(us.map((u) => V(u, outer(u))), -1);
  run([V(ISLAND_S, F.main(ISLAND_S) - 0.3), ...us.filter((u) => u >= ISLAND_S && u <= ISLAND_N).map((u) => V(u, inner(u))), V(ISLAND_N, F.main(ISLAND_N) - 0.3)], 1);
}

export function laybyVerge(net: Net, src: Source) {
  const F = laybyFrame(net);
  if (!F) return;
  const V = (u: number, v: number, out: number) => [fullertonX(u, v), fullertonZ(u, v), F.y(u, v), out, u, v, out];
  const us = stations(LAYBY_S, LAYBY_N, MARKS), g0 = nextGroup(), g1 = nextGroup();
  // the footway behind the outer kerb, meeting the footway of the main road at both ends
  const back = (u: number) => Math.max(F.main(u) + 6.5, laybyOuter(u, F.main(u)) + 4);
  const bed = (u: number) => 2.6 * smooth(-6, 4, u);
  for (let i = 0; i + 1 < us.length; i++) {
    const a = us[i], b = us[i + 1], ma = F.main(a), mb = F.main(b);
    if (a >= ISLAND_S && b <= ISLAND_N) {
      const pad = a >= PAD[0] && b <= PAD[1], wa = islandOuter(a, ma) - ma, wb = islandOuter(b, mb) - mb;
      quadPiece(src, [...V(a, ma - 0.5, 0), ...V(b, mb - 0.5, 0), ...V(b, mb + wb, wb), ...V(a, ma + wa, wa)], 4000, pad ? M.granite : M.grass, false, F.edge, g0, pad ? 0 : F_ISLAND | F_SOFT);
    }
    const oa = laybyOuter(a, ma), ob = laybyOuter(b, mb), ga = bed(a), gb = bed(b), da = back(a) - oa, db = back(b) - ob;
    if (ga > 0.02 || gb > 0.02) quadPiece(src, [...V(a, oa, 0), ...V(b, ob, 0), ...V(b, ob + gb, gb), ...V(a, oa + ga, ga)], 4000, M.grass, false, F.edge, g1, F_SOFT);
    quadPiece(src, [...V(a, oa + ga, ga), ...V(b, ob + gb, gb), ...V(b, ob + db, db), ...V(a, oa + da, da)], 4000, M.granite, false, F.edge, g1, F_FRONT);
  }
}
