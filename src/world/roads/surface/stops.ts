// Stop-line positions read from surveyed markings.
import type { City } from '../kit/city';
import { Grid, project } from '../kit/geom';
import type { RoadEdge } from '../kit/types';

interface Seg { ax: number; az: number; bx: number; bz: number; stop: boolean }
const index = new WeakMap<City, Grid<Seg>>();

function indexOf(city: City) {
  let g = index.get(city);
  if (g) return g;
  index.set(city, (g = new Grid<Seg>(32)));
  for (const f of city.featureKinds.get('laneMark') ?? []) {
    const p = f.pts, sub = String(f.props?.subtype ?? ''), code = String(f.props?.code ?? '');
    if (!p || p.length < 4 || f.props?.level) continue;
    const stop = sub === 'stop_line' || sub === 'stop_or_shoulder' || (sub === 'edge' && code === 'M');
    if (!stop && sub !== 'lane_approach' && sub !== 'lane') continue;
    const n = p.length;
    const s = { ax: p[0], az: p[1], bx: p[n - 2], bz: p[n - 1], stop };
    g.insert({ minX: Math.min(s.ax, s.bx), maxX: Math.max(s.ax, s.bx), minZ: Math.min(s.az, s.bz), maxZ: Math.max(s.az, s.bz) }, s);
  }
  return g;
}

/**
 * Distance back from the junction node at which surveyed paint stops: a transverse line across the
 * approach, or failing that the common end of its lane lines. -1 when the survey says nothing clear.
 */
export function surveyedStop(city: City, e: RoadEdge, atB: boolean): number {
  if (e.grade !== 'ground' || !city.featureKinds.has('laneMark')) return -1;
  let m = memo.get(city);
  if (!m) memo.set(city, (m = new Map()));
  const key = e.id * 2 + (atB ? 1 : 0);
  let v = m.get(key);
  if (v === undefined) m.set(key, (v = find(city, e, atB)));
  return v;
}
const memo = new WeakMap<City, Map<number, number>>();
function find(city: City, e: RoadEdge, atB: boolean): number {
  const g = indexOf(city), L = e.length, d = atB ? 1 : -1;
  const i = atB ? e.pts.length - 3 : 0, x = e.pts[i], z = e.pts[i + 2], R = 45;
  const back = (s: number) => (atB ? L - s : s);
  const lanes = (atB ? e.fwd : e.bwd).length * e.laneWidth;
  if (!lanes) return -1;
  let best = -1, ends: number[] = [];
  for (const q of g.query({ minX: x - R, maxX: x + R, minZ: z - R, maxZ: z + R })) {
    const len = Math.hypot(q.bx - q.ax, q.bz - q.az);
    if (len < 5 || Math.min(Math.hypot(q.ax - x, q.az - z), Math.hypot(q.bx - x, q.bz - z)) > R + 10) continue;
    const A = project(e.pts, e.cum, q.ax, q.az), B = project(e.pts, e.cum, q.bx, q.bz);
    const along = Math.abs(B.s - A.s) / len;
    const inLanes = (lat: number, m: number) => { const o = (lat - e.split) * d; return o > -m && o < lanes + m; };
    if (q.stop) {
      if (along > 0.35 || Math.abs(B.lat - A.lat) < Math.max(5, lanes * 0.5)) continue;
      const k = back((A.s + B.s) / 2);
      if (k < 3 || k > 40 || !inLanes((A.lat + B.lat) / 2, 0)) continue;
      if (best < 0 || k < best) best = k;
    } else if (along > 0.9) {
      const N = back(A.s) < back(B.s) ? A : B, k = back(N.s);
      if (k > 3 && k < 40 && inLanes(N.lat, -1)) ends.push(k);
    }
  }
  if (best >= 0) return best;
  ends = ends.sort((a, b) => a - b);
  for (let a = 0; a + 1 < ends.length; a++) {
    const grp = ends.filter((v) => v >= ends[a] && v < ends[a] + 2.5);
    if (grp.length >= 2) return grp[0];
  }
  return -1;
}
