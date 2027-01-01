// Twins, medians and separation of close parallel carriageways.
import { frameAt, lerp } from '../kit/geom';
import type { RoadEdge } from '../kit/types';
import { RANK } from '../sim/movements';
import { push, r2, SegIndex, smoothstep01, type Net } from './common';
import { setPts, setSection } from './graph';

const lanesOf = (e: RoadEdge) => e.fwd.length + e.bwd.length;
const share = (e: RoadEdge, o: RoadEdge) => e.a === o.a || e.a === o.b || e.b === o.a || e.b === o.b;

export function findTwins({ edges, info }: Net, idx: SegIndex) {
  for (const e of edges) {
    if (!e.oneway || e.kind === 'service' || e.link || e.roundabout || e.length < 6) continue;
    const votes = new Map<number, number[]>();
    const nS = Math.max(1, Math.min(5, Math.floor(e.length / 15)));
    for (let k = 0; k < nS; k++) {
      const f = frameAt(e.pts, e.cum, (e.length * (k + 0.5)) / nS);
      for (const h of idx.near(f.x, f.z, 40, (o) => o !== e && o.oneway && !o.link && !o.roundabout && o.kind !== 'service' && info[o.id].mode === info[e.id].mode)) {
        if (h.dx * f.dx + h.dz * f.dz > -0.85 || h.lat > 0) continue; // h.lat<0: we lie right of the other
        const named = !!e.name && e.name === h.e.name;
        if (!named && !(e.ref && e.ref === h.e.ref) && !((!e.name || !h.e.name || e.kind === 'motorway') && h.e.kind === e.kind && RANK[e.kind] >= 2 && h.dist < 25)) continue;
        push(votes, h.e.id, h.dist);
        break;
      }
    }
    let best = -1, score = 0;
    for (const [o, d] of votes) if (d.length > score) { score = d.length; best = o; }
    const total = [...votes.values()].reduce((s, d) => s + d.length, 0);
    if (best < 0 || total < Math.ceil(nS / 2)) continue;
    const all = [...votes.values()].flat().sort((a, b) => a - b);
    e.twin = best;
    e.median = r2(Math.max(0, all[all.length >> 1] - e.width / 2 - edges[best].width / 2));
    e.walkR = e.median > 25 ? e.walkR : 0;
  }
  for (const e of edges) if (e.twin >= 0) {
    const o = edges[e.twin];
    if (o.twin < 0 && o.length < 60) { o.twin = e.id; o.median = e.median; o.walkR = 0; }
  }
}

/** Remove overlaps between parallel carriageways: narrow first, then nudge centrelines apart. */
export function separate({ edges, info, nodes }: Net) {
  let idx = new SegIndex(edges);
  const samples = (e: RoadEdge) => Math.max(2, Math.min(12, Math.ceil(e.length / 12)));
  // skip the stretch near a shared node, where overlap is expected
  const nearJoint = (e: RoadEdge, o: RoadEdge, x: number, z: number, r = 30) => {
    for (const n of [e.a, e.b]) if ((n === o.a || n === o.b) && Math.hypot(nodes[n].x - x, nodes[n].z - z) < r) return true;
    return false;
  };
  const gapWanted = (e: RoadEdge, o: RoadEdge, anti: boolean) => (anti && e.oneway && o.oneway ? 1.2 : 0.6);
  const eligible = (e: RoadEdge, o: RoadEdge) => o !== e && info[o.id].mode === info[e.id].mode && o.layer === e.layer;

  const scale = edges.map(() => 1);
  for (const e of edges) {
    const n = samples(e);
    const acc = new Map<number, number[]>();
    for (let k = 0; k < n; k++) {
      const f = frameAt(e.pts, e.cum, (e.length * (k + 0.5)) / n);
      for (const h of idx.near(f.x, f.z, 30, (o) => eligible(e, o))) {
        const dot = h.dx * f.dx + h.dz * f.dz;
        if (Math.abs(dot) < 0.9 || h.dist < 2.5 || nearJoint(e, h.e, f.x, f.z)) continue;
        if ((h.s < 0.5 || h.s > h.e.length - 0.5) && h.e.length > 10) continue;
        const need = (e.width + h.e.width) / 2, have = h.dist - gapWanted(e, h.e, dot < 0);
        if (have < need) push(acc, h.e.id, have / need);
      }
    }
    for (const [o, v] of acc) {
      if (v.length < 2 || v.length < n * 0.25) continue;
      v.sort((a, b) => a - b);
      const s = v[Math.floor(v.length * 0.3)];
      scale[e.id] = Math.min(scale[e.id], s);
      scale[o] = Math.min(scale[o], s);
    }
  }
  for (const e of edges) if (scale[e.id] < 1) {
    const minW = Math.max(lanesOf(e) * (e.kind === 'service' ? 2.6 : 2.75) + 0.3, e.width * (e.measured ? 0.85 : 0.75));
    if (minW < e.width) setSection(e, Math.max(minW, e.width * scale[e.id]));
  }

  // Lateral pushes.
  idx = new SegIndex(edges);
  const moved = new Map<number, number[]>();
  for (const e of edges) {
    const n = e.cum.length;
    if (n < 3 || e.length < 20) continue;
    const pushv = new Float64Array(n);
    let any = false;
    for (let i = 1; i < n - 1; i++) {
      const f = frameAt(e.pts, e.cum, e.cum[i]);
      for (const h of idx.near(f.x, f.z, 25, (o) => eligible(e, o))) {
        const dot = h.dx * f.dx + h.dz * f.dz;
        if (Math.abs(dot) < 0.9 || h.dist < 2.5 || (share(e, h.e) && nearJoint(e, h.e, f.x, f.z, 45))) continue;
        if (h.s < 1 || h.s > h.e.length - 1) continue;
        const over = (e.width + h.e.width) / 2 + gapWanted(e, h.e, dot < 0) - h.dist;
        if (over <= 0) continue;
        const de = RANK[e.kind] - RANK[h.e.kind], shareOf = de > 0 ? 0.2 : de < 0 ? 0.8 : 0.5;
        const sg = -Math.sign((h.x - f.x) * f.dz - (h.z - f.z) * f.dx);
        const v = sg * Math.min(2.5, over * shareOf);
        if (Math.abs(v) > Math.abs(pushv[i])) { pushv[i] = v; any = true; }
      }
    }
    if (!any) continue;
    let cur = pushv;
    for (let it = 0; it < 4; it++) {
      const nx = Float64Array.from(cur);
      for (let i = 1; i < n - 1; i++) { const m = (cur[i - 1] + 2 * cur[i] + cur[i + 1]) / 4; nx[i] = Math.abs(pushv[i]) > Math.abs(m) ? lerp(m, pushv[i], 0.5) : m; }
      cur = nx;
    }
    const out = e.pts.slice();
    for (let i = 1; i < n - 1; i++) {
      const f = frameAt(e.pts, e.cum, e.cum[i]), t = Math.min(smoothstep01(e.cum[i] / 20), smoothstep01((e.length - e.cum[i]) / 20));
      out[i * 3] += f.dz * cur[i] * t; out[i * 3 + 2] -= f.dx * cur[i] * t;
    }
    moved.set(e.id, out);
  }
  for (const [i, p] of moved) setPts(edges[i], p);
  return { narrowed: scale.filter((s) => s < 1).length, nudged: moved.size };
}
