// Measures how far each baked centreline sits from the middle of its surveyed kerbs and writes kit/survey-fit-data.ts.
// npm run headless -- src/world/roads/surface/fit-cli.ts <kerbs.json> <tracks-centrelines.json> [out.ts]
import fs from 'node:fs';
import { City } from '../kit/city';
import { fitFullerton, isFitted } from '../kit/fullerton';
import { clamp, frameAt, Grid, segDist, type Frame } from '../kit/geom';
import { leaving, shiftAt, type FitRow } from '../kit/survey-fit';
import type { RoadEdge } from '../kit/types';
import { readRoadData } from '../sim/data';
import { rankOf } from './net';

/** Largest sideways move, and the smallest worth making. */
const MAX = 2.5, MIN = 0.5;
/** Roads within this distance of a race route are fitted first; elsewhere only busy streets. */
const CORRIDOR = 120;

const median = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const r1 = (v: number) => Math.round(v * 10) / 10 || 0;

export default async function main([kerbFile, trackFile, out = 'src/world/roads/kit/survey-fit-data.ts']: string[]) {
  const d = fitFullerton(await readRoadData()), city = new City(d);
  const kerbs = new Grid<number[]>(16);
  for (const k of JSON.parse(fs.readFileSync(kerbFile, 'utf8')).items) {
    if (k.level || !k.points) continue;
    const p: number[][] = k.points;
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      kerbs.insert({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) }, [ax, az, bx, bz]);
    }
  }
  const routes = new Grid<number[]>(64), live = new Grid<number[]>(32);
  for (const t of JSON.parse(fs.readFileSync(trackFile, 'utf8')).tracks) {
    const c: number[][] = t.centreline;
    for (let i = 0; i + 1 < c.length; i++) {
      const [ax, az] = c[i], [bx, bz] = c[i + 1];
      if (t.source === 'main') live.insert({ minX: Math.min(ax, bx) - 30, maxX: Math.max(ax, bx) + 30, minZ: Math.min(az, bz) - 30, maxZ: Math.max(az, bz) + 30 }, [ax, az, bx, bz, t.approxY[i], t.widthM[i] / 2]);
      routes.insert({ minX: Math.min(ax, bx) - CORRIDOR, maxX: Math.max(ax, bx) + CORRIDOR, minZ: Math.min(az, bz) - CORRIDOR, maxZ: Math.max(az, bz) + CORRIDOR }, [ax, az, bx, bz]);
    }
  }
  const onRoute = (f: Frame) => routes.cell(f.x, f.z).some((s) => segDist(f.x, f.z, s[0], s[1], s[2], s[3]) < CORRIDOR);

  const eligible = (e: RoadEdge) => e.grade === 'ground' && e.structure < 0 && rankOf(e) >= 1 && rankOf(e) <= 5 && !e.link && !e.slip && !e.roundabout && !e.inBuilding
    && !isFitted(e) && !city.innerEdges.has(e.id) && e.geo.length > 0 && e.a !== e.b;

  /** Sideways offset of the surveyed middle at f, or NaN. */
  const measure = (e: RoadEdge, f: Frame) => {
    const h = e.width / 2, R = h + 4, hits: number[] = [];
    for (const q of kerbs.query({ minX: f.x - R, maxX: f.x + R, minZ: f.z - R, maxZ: f.z + R })) {
      const ex = q[2] - q[0], ez = q[3] - q[1], el = Math.hypot(ex, ez);
      if (el < 0.05 || Math.abs((ex * f.dx + ez * f.dz) / el) < 0.94) continue;
      const a = (q[0] - f.x) * f.dx + (q[1] - f.z) * f.dz, b = (q[2] - f.x) * f.dx + (q[3] - f.z) * f.dz;
      if (a * b > 0 || a === b) continue;
      const t = a / (a - b);
      hits.push((q[0] + ex * t - f.x) * f.dz - (q[1] + ez * t - f.z) * f.dx);
    }
    // the pair of kerbs whose spacing best matches the carriageway
    let best = NaN, cost = Infinity;
    for (const l of hits) for (const r of hits) {
      const w = l - r, mid = (l + r) / 2;
      if (w < e.width * 0.8 || w > e.width * 1.25 + 0.5 || Math.abs(mid) > 3.5) continue;
      const c = Math.abs(w - e.width) + Math.abs(mid) * 0.5;
      if (c < cost) { cost = c; best = mid; }
    }
    return best;
  };

  const want = new Map<number, number>();
  let routed = 0;
  for (const e of d.edges) {
    if (!eligible(e)) continue;
    const near = onRoute(frameAt(e.pts, e.cum, e.length / 2));
    if (!near && !(rankOf(e) >= 3 || (e.flow ?? 0) > 800)) continue;
    const s0 = e.trimA + 5, s1 = e.length - e.trimB - 5;
    if (s1 - s0 < 8) continue;
    const n = Math.max(3, Math.ceil((s1 - s0) / 5)), got: number[] = [];
    for (let i = 0; i <= n; i++) { const v = measure(e, frameAt(e.pts, e.cum, s0 + ((s1 - s0) * i) / n)); if (v === v) got.push(v); }
    if (got.length < (n + 1) * 0.6) continue;
    const m = median(got);
    if (median(got.map((v) => Math.abs(v - m))) > 0.6) continue;
    want.set(e.id, Math.abs(m) < MIN ? 0 : clamp(m, -MAX, MAX));
    if (near && Math.abs(m) >= MIN) routed++;
  }

  // Pair the edges that continue each other through a node.
  const link = new Map<number, number>(); // 2 * edge + atB
  const end = (e: RoadEdge, n: number) => e.id * 2 + (e.b === n ? 1 : 0);
  for (const N of d.nodes) {
    if (N.boundary || N.edges.length < 2) continue;
    const j = d.junctions[N.junction];
    if (j && (j.nodes.length > 1 || j.kind === 'merge' || j.kind === 'roundabout')) continue;
    const E = N.edges.map((i) => d.edges[i]);
    if (E.some((e) => e.grade !== 'ground' || isFitted(e) || e.structure >= 0)) continue;
    let pair: RoadEdge[] | null = null, bd = -0.85;
    for (let i = 0; i < E.length; i++) for (let k = i + 1; k < E.length; k++) {
      const A = E[i], B = E[k];
      if (!eligible(A) || !eligible(B) || A.oneway !== B.oneway || (A.oneway && (A.a === N.id) === (B.a === N.id))) continue;
      const u = leaving(A, N.id), v = leaving(B, N.id), dot = u[0] * v[0] + u[1] * v[1] - (A.name && A.name === B.name ? 0.05 : 0);
      if (dot < bd) { bd = dot; pair = [A, B]; }
    }
    if (!pair) continue;
    // a short side road cannot absorb a moved end
    if (E.some((e) => !pair!.includes(e) && e.length < 12)) continue;
    link.set(end(pair[0], N.id), end(pair[1], N.id)); link.set(end(pair[1], N.id), end(pair[0], N.id));
  }

  // Short unmeasured edges between measured ones take their neighbours' shift.
  const val = new Map(want);
  const across = (k: number) => { const o = link.get(k); if (o === undefined) return undefined; const v = val.get(o >> 1); return v === undefined ? undefined : ((k ^ o) & 1 ? v : -v); };
  for (let it = 0; it < 3; it++) for (const e of d.edges) {
    if (val.has(e.id) || !eligible(e) || e.length > 60) continue;
    const a = across(e.id * 2), b = across(e.id * 2 + 1);
    if (a !== undefined && b !== undefined) val.set(e.id, (a + b) / 2);
    else if ((a ?? b) !== undefined && e.length < 30) val.set(e.id, (a ?? b)!);
  }

  // Keep clear of parallel carriageways and buildings.
  const room = (e: RoadEdge, v: number) => {
    if (!v) return 0;
    let lim = Math.abs(v);
    const sg = Math.sign(v);
    for (let s = e.trimA + 4; s < e.length - e.trimB - 4; s += 6) {
      const f = frameAt(e.pts, e.cum, s), h = e.width / 2;
      for (const q of city.nearEdges(f.x, f.z, h + 25, (o) => o !== e && o.grade === 'ground')) {
        const o = q.edge, g = frameAt(o.pts, o.cum, q.s), dot = g.dx * f.dx + g.dz * f.dz;
        if (Math.abs(dot) < 0.8 || q.lat * sg > 0) continue;
        if ((o.a === e.a || o.a === e.b || o.b === e.a || o.b === e.b) && [e.a, e.b].some((n) => Math.hypot(d.nodes[n].x - f.x, d.nodes[n].z - f.z) < 30)) continue;
        const gap = q.dist - h - o.width / 2, away = (val.get(o.id) ?? 0) * Math.sign(dot) * sg;
        lim = Math.min(lim, Math.max(0, gap + away - Math.min(gap, 1.0)));
      }
      // live race routes were laid on the baked roads: keep the carriageway under them
      for (const q of live.cell(f.x, f.z)) {
        if (Math.abs(q[4] - f.y) > 3 || segDist(f.x, f.z, q[0], q[1], q[2], q[3]) > h) continue;
        const ex = q[2] - q[0], ez = q[3] - q[1], t = clamp(((f.x - q[0]) * ex + (f.z - q[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1);
        const lat = ((q[0] + ex * t - f.x) * f.dz - (q[1] + ez * t - f.z) * f.dx) * sg;
        lim = Math.min(lim, Math.max(0.5, h + lat - q[5]));
      }
      const at = (o: number) => city.buildingAt(f.x + f.dz * o * sg, f.z - f.dx * o * sg);
      if (!at(h + 0.8)) for (let o = 0.5; o <= lim + 0.01; o += 0.5) if (at(h + 0.8 + o)) { lim = o - 0.5; break; }
    }
    return sg * lim;
  };
  const lim = new Map([...val].map(([id, v]) => [id, room(d.edges[id], v)]));
  for (const [id, v] of lim) val.set(id, v);

  // Solve end shifts so linked edges meet and no edge kinks.
  const ends = new Map<number, number>();
  const solve = () => {
    ends.clear();
    for (const [id, v] of val) for (const k of [id * 2, id * 2 + 1]) {
      const o = across(k);
      ends.set(k, o === undefined ? 0 : (v + o) / 2);
    }
    for (const [id, v] of val) {
      const e = d.edges[id], cap = e.length * 0.06;
      for (const k of [id * 2, id * 2 + 1]) {
        const o = link.get(k);
        if (o === undefined || !val.has(o >> 1)) continue;
        const sg = (k ^ o) & 1 ? 1 : -1, w = val.get(o >> 1)! * sg, c2 = d.edges[o >> 1].length * 0.06;
        const lo = Math.max(v - cap, w - c2), hi = Math.min(v + cap, w + c2);
        const x = lo <= hi ? clamp(ends.get(k)!, lo, hi) : (lo + hi) / 2;
        ends.set(k, x); ends.set(o, x * sg);
      }
    }
  };
  // A pinned end limits how far a short edge can move.
  for (const [id, v] of val) {
    const cap = d.edges[id].length * 0.06;
    if (across(id * 2) === undefined || across(id * 2 + 1) === undefined) val.set(id, clamp(v, -cap, cap));
  }
  for (const [id, v] of val) if (Math.abs(v) < 0.3) val.set(id, 0);
  solve();

  const rows: FitRow[] = [];
  let metres = 0, moved = 0;
  for (const [id, v] of [...val].sort((a, b) => a[0] - b[0])) {
    const e = d.edges[id], a = r1(ends.get(id * 2)!), b = r1(ends.get(id * 2 + 1)!), m = r1(v);
    if (!a && !b && !m) continue;
    rows.push([e.geo[0], e.pts[0], e.pts[2], a, m, b]);
    moved += Math.abs(shiftAt(e.length, a, m, b, e.length / 2)) * e.length; metres += e.length;
  }
  console.log(`measured ${want.size} edges (${routed} off-centre near routes); fitted ${rows.length} edges, ${(metres / 1000).toFixed(1)} km, mean shift ${(moved / (metres || 1)).toFixed(2)} m`);
  fs.writeFileSync(out, `// Sideways shifts that centre baked carriageways between surveyed kerbs. Generated by surface/fit-cli.ts.
// Contains information from LTA DataMall geospatial datasets accessed on 2026-12-29 from LTA DataMall
// (Land Transport Authority), made available under the Singapore Open Data Licence version 1.0.
import type { FitRow } from './survey-fit';

export const SURVEY_FIT: FitRow[] = [
${rows.map((r) => JSON.stringify(r).replace(/"/g, "'")).join(',\n')},
];
`);
}
