// Junction clustering, slip roads and trims.
import { clamp, frameAt, headingOf, offX, offZ, wrapAngle } from '../kit/geom';
import type { Junction, JunctionArm, RoadEdge } from '../kit/types';
import { RANK } from '../sim/movements';
import { DSU, push, r2, r4, type Net } from './common';

/** Direction pointing away from node along e, measured over a short reach. */
export function away(e: RoadEdge, atA: boolean, reach = 10): [number, number] {
  const r = Math.min(e.length, reach);
  const p = frameAt(e.pts, e.cum, atA ? 0 : e.length), q = frameAt(e.pts, e.cum, atA ? r : e.length - r);
  const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
  return [(q.x - p.x) / l, (q.z - p.z) / l];
}

export function detectSlips({ nodes, edges }: Net) {
  for (const e of edges) {
    if (!e.oneway || e.kind === 'motorway' || e.kind === 'service' || e.length > 130 || e.length < 8 || e.fwd.length > 3 || e.roundabout) continue;
    if (nodes[e.a].edges.length < 3 || nodes[e.b].edges.length < 3) continue;
    const s = frameAt(e.pts, e.cum, Math.min(3, e.length / 4)), t = frameAt(e.pts, e.cum, e.length - Math.min(3, e.length / 4));
    const turn = wrapAngle(headingOf(t.dx, t.dz) - headingOf(s.dx, s.dz));
    // is there another short path a -> b through a junction node?
    let via = false;
    for (const oi of nodes[e.a].edges) {
      const o = edges[oi];
      if (o === e || (o.oneway && o.a !== e.a) || o.length > 120) continue;
      const m = o.a === e.a ? o.b : o.a;
      if (m === e.b) continue;
      for (const qi of nodes[m].edges) {
        let q = edges[qi];
        if (q === o || (q.oneway && q.a !== m)) continue;
        let end = q.a === m ? q.b : q.a, walked = o.length + q.length;
        for (let hop = 0; hop < 3 && end !== e.b && walked < e.length * 1.6; hop++) {
          const nx = nodes[end].edges.map((i) => edges[i]).find((z) => z !== q && (!z.oneway || z.a === end) && [(z.a === end ? z.b : z.a)].some((w) => w === e.b || (z.name === q.name && nodes[end].edges.length === 2)));
          if (!nx) break;
          end = nx.a === end ? nx.b : nx.a; walked += nx.length; q = nx;
        }
        if (end === e.b && walked < e.length * 1.7 && RANK[o.kind] >= RANK[e.kind] - 1 && o.kind !== 'service') {
          const [ox, oz] = away(o, o.a === e.a), [ex, ez] = away(e, true);
          // slip diverges to the left of the main path
          if (wrapAngle(headingOf(ex, ez) - headingOf(ox, oz)) > -0.05) via = true;
        }
      }
    }
    if (via && (e.link || ((!e.name || RANK[e.kind] >= 2) && turn > 0.4 && e.fwd.length <= 2 && turn < 2.6))) e.slip = true;
  }
}

function isFork({ nodes, edges }: Net, n: number) {
  const es = nodes[n].edges.map((i) => edges[i]);
  if (es.length !== 3 || !es.every((e) => e.oneway)) return false;
  const maxCos = Math.max(...es.flatMap((e, i) => es.slice(i + 1).map((o) => { const a = away(e, e.a === n), b = away(o, o.a === n); return a[0] * b[0] + a[1] * b[1]; })));
  return maxCos > 0.8 && es.some((e) => e.link || e.slip || e.kind === 'motorway');
}

export interface Cluster { nodes: number[]; inner: number[] }

export function clusterJunctions(net: Net): Cluster[] {
  const { nodes, edges } = net;
  const deg = (i: number) => nodes[i].edges.length;
  const fork = nodes.map((n) => isFork(net, n.id));
  const dsu = new DSU(nodes.length);
  const members = new Map<number, number[]>(nodes.map((n) => [n.id, [n.id]]));
  const cand: { e: RoadEdge; score: number }[] = [];
  const crossW = (n: number, e: RoadEdge) => {
    const [dx, dz] = away(e, e.a === n);
    let w = 0, cross = false, pub = 0;
    for (const i of nodes[n].edges) {
      const o = edges[i];
      if (o === e) continue;
      const [ox, oz] = away(o, o.a === n), c = Math.abs(dx * ox + dz * oz);
      if (o.kind !== 'service') pub++;
      if (c < 0.8) { cross = true; w = Math.max(w, o.width); }
    }
    return { w, cross, pub };
  };
  for (const e of edges) {
    if (deg(e.a) < 3 || deg(e.b) < 3 || e.a === e.b || e.length > 42 || e.slip || e.roundabout || e.kind === 'motorway') continue;
    if (fork[e.a] || fork[e.b]) continue;
    const A = crossW(e.a, e), B = crossW(e.b, e);
    const half = (A.w + B.w) / 2;
    if (e.kind === 'service' && e.length > half) continue;
    // staggered driveways along one road are not a complex junction
    if ((A.pub < 2 || B.pub < 2) && e.length > 8) continue;
    const twinSplit = [e.a, e.b].every((n) => nodes[n].edges.some((i) => i !== e.id && edges[i].twin >= 0));
    const lim = A.cross && B.cross ? clamp(half + (twinSplit ? 14 : 8), 10, twinSplit ? 36 : 24) : 9;
    if (e.length <= lim) cand.push({ e, score: e.length - half });
  }
  cand.sort((p, q) => p.score - q.score || p.e.id - q.e.id);
  for (const { e } of cand) {
    const ra = dsu.find(e.a), rb = dsu.find(e.b);
    if (ra === rb) continue;
    const all = [...members.get(ra)!, ...members.get(rb)!];
    let d = 0, dy = 0;
    for (const p of all) for (const q of all) { d = Math.max(d, Math.hypot(nodes[p].x - nodes[q].x, nodes[p].z - nodes[q].z)); dy = Math.max(dy, Math.abs(nodes[p].y - nodes[q].y)); }
    if (d > 48 || all.length > 8 || dy > 4) continue;
    dsu.union(ra, rb);
    members.set(dsu.find(ra), all);
    members.delete(ra === dsu.find(ra) ? rb : ra);
  }
  const groups = new Map<number, number[]>();
  for (const n of nodes) if (deg(n.id) >= 3) push(groups, dsu.find(n.id), n.id);
  return [...groups.values()].map((g) => {
    const s = new Set(g);
    const inner = [...new Set(g.flatMap((i) => nodes[i].edges))].filter((i) => { const e = edges[i]; return s.has(e.a) && s.has(e.b) && e.a !== e.b && e.length < 60; });
    return { nodes: g, inner };
  });
}

/** How far along arm (e) one must go before clearing arm (o). */
function clearance(e: RoadEdge, atA: boolean, o: RoadEdge, oAtA: boolean, cap: number) {
  const [ex, ez] = away(e, atA, 15), [ox, oz] = away(o, oAtA, 15);
  const cos = ex * ox + ez * oz;
  const start = frameAt(e.pts, e.cum, atA ? 0 : e.length), os = frameAt(o.pts, o.cum, oAtA ? 0 : o.length);
  const gap = Math.hypot(start.x - os.x, start.z - os.z);
  if (cos < -0.85) return 0; // opposite continuation
  const lim = Math.min(cap, e.length);
  const L = cos > 0.8 ? Math.min(o.length, 80) : Math.min(o.length, 60);
  let last = -1;
  for (let d = 0; d <= lim; d += 1) {
    const f = frameAt(e.pts, e.cum, atA ? d : e.length - d);
    let hit = false;
    for (const l of [-0.5, 0, 0.5]) {
      const x = offX(f, l * e.width), z = offZ(f, l * e.width);
      if (Math.hypot(x - os.x, z - os.z) > L + o.width) continue;
      const p = quickDist(o, oAtA, x, z, L);
      if (p < o.width / 2) { hit = true; break; }
    }
    if (hit) last = d;
    else if (d > last + 12 && d > gap + 6) break;
  }
  return last < 0 ? 0 : last + 1;
}

function quickDist(o: RoadEdge, atA: boolean, x: number, z: number, L: number) {
  let best = Infinity;
  const n = o.cum.length - 1;
  for (let j = 0; j < n; j++) {
    const k = atA ? j : n - 1 - j;
    if ((atA ? o.cum[k] : o.length - o.cum[k + 1]) > L) break;
    const i = k * 3, ax = o.pts[i], az = o.pts[i + 2], ex = o.pts[i + 3] - ax, ez = o.pts[i + 5] - az;
    const t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

export function buildJunctions(net: Net, clusters: Cluster[]): Junction[] {
  const { nodes, edges, info } = net;
  const out: Junction[] = [];
  const ends = new Map<number, number>();
  const live: { c: Cluster; arms: { e: RoadEdge; atA: boolean }[]; fork: boolean }[] = [];
  for (const c of clusters) {
    const s = new Set(c.nodes), inner = new Set(c.inner);
    const arms: { e: RoadEdge; atA: boolean }[] = [];
    for (const i of new Set(c.nodes.flatMap((n) => nodes[n].edges))) {
      if (inner.has(i)) continue;
      const e = edges[i];
      if (s.has(e.a)) arms.push({ e, atA: true });
      if (s.has(e.b)) arms.push({ e, atA: false });
    }
    if (arms.length < 3) {
      // Invalid cluster (e.g. two parallel links): fall back to single-node junctions.
      if (c.nodes.length > 1) for (const n of c.nodes) {
        const one = nodes[n].edges.map((i) => ({ e: edges[i], atA: edges[i].a === n }));
        live.push({ c: { nodes: [n], inner: [] }, arms: one, fork: false });
      }
      continue;
    }
    live.push({ c, arms, fork: c.nodes.length === 1 && (isFork(net, c.nodes[0]) || arms.every((a) => a.e.kind === 'motorway')) });
  }
  for (const l of live) for (const a of l.arms) ends.set(a.e.id, (ends.get(a.e.id) ?? 0) + 1);

  for (const { c, arms: list, fork } of live) {
    const id = out.length;
    const x = c.nodes.reduce((s, i) => s + nodes[i].x, 0) / c.nodes.length, z = c.nodes.reduce((s, i) => s + nodes[i].z, 0) / c.nodes.length, y = c.nodes.reduce((s, i) => s + nodes[i].y, 0) / c.nodes.length;
    const top = Math.max(...list.map((a) => RANK[a.e.kind]));
    const major = list.filter((a) => RANK[a.e.kind] >= 2);
    const radius = top >= 4 ? 3 : top >= 2 ? 2.2 : 1.2;
    const arms: JunctionArm[] = list.map(({ e, atA }) => {
      const maxTrim = Math.max(0, e.length * ((ends.get(e.id) ?? 1) > 1 ? 0.42 : 0.7));
      const cap = fork ? 36 : e.link ? 28 : 24;
      let t = 0;
      for (const o of list) if (o.e !== e || o.atA !== atA) {
        // service driveways barely eat into an arterial
        const v = clearance(e, atA, o.e, o.atA, cap);
        t = Math.max(t, o.e.kind === 'service' && e.kind !== 'service' ? Math.min(v, 8) : v);
      }
      const small = e.kind !== 'service' && list.every((o) => o.e === e || o.e.kind === 'service' || isStraight(e, atA, o.e, o.atA));
      const trim = r2(Math.min(maxTrim, Math.min(cap, t) + (fork ? 2 : small ? 0.5 : radius)));
      const tr = Math.floor(trim * 100) / 100;
      if (atA) e.trimA = tr; else e.trimB = tr;
      const s = atA ? tr : e.length - tr, f = frameAt(e.pts, e.cum, s);
      const sg = atA ? 1 : -1;
      // heading averaged over the next few metres
      const q = frameAt(e.pts, e.cum, clamp(s + sg * 6, 0, e.length));
      const far = Math.hypot(q.x - f.x, q.z - f.z) > 1;
      const h = far ? headingOf(q.x - f.x, q.z - f.z) : headingOf(f.dx * sg, f.dz * sg);
      return { edge: e.id, atA, heading: r4(h), s: r2(Math.min(s, e.length)), x: r2(f.x), y: r2(f.y), z: r2(f.z), group: -1 };
    });
    // Order arms around the centre so fans and outlines stay simple.
    const ang = (a: JunctionArm) => (Math.hypot(a.x - x, a.z - z) > 0.5 ? headingOf(a.x - x, a.z - z) : a.heading);
    arms.sort((p, q) => ang(p) - ang(q));
    for (const i of c.nodes) nodes[i].junction = id;
    for (const i of c.inner) info[i].inner = id;
    const dirs: number[] = [];
    for (const a of arms) if (!dirs.some((d) => Math.abs(wrapAngle(d - a.heading)) < 0.7)) dirs.push(a.heading);
    out.push({
      id, nodes: c.nodes, inner: c.inner, arms, x: r2(x), y: r2(y), z: r2(z),
      kind: list.some((a) => a.e.roundabout) ? 'roundabout' : fork ? 'merge' : dirs.length >= 4 ? 'cross' : 'tee',
      yellowBox: !fork && major.length >= 3 && top >= 3 && dirs.length >= 4, signal: -1,
    });
  }
  return out;
}
const isStraight = (e: RoadEdge, a: boolean, o: RoadEdge, b: boolean) => { const p = away(e, a), q = away(o, b); return p[0] * q[0] + p[1] * q[1] < -0.85; };
