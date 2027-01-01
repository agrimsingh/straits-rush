// Hand-fitted layout of Fullerton Road between the foot of Esplanade Bridge and the head of Collyer Quay.
// The baked centrelines sit 2-3 m off the surveyed kerb lines here. `fitFullerton` moves them onto the
// survey when the road data loads, so every consumer (surface, traffic, furniture, planting) agrees.
import { clamp, cumulative, frameAt, headingOf, inRing, lerp, project, smooth } from './geom';
import type { Flat3, Rect, RoadData, RoadEdge } from './types';

/** Content area of the Fullerton stretch. */
export const FULLERTON_RECT: Rect = { minX: -130, minZ: -480, maxX: 180, maxZ: -160 };
/** Area whose generated surface changes with the refit. */
export const FULLERTON_FIT_RECT: Rect = { minX: -48, minZ: -392, maxX: 120, maxZ: -96 };

// Corridor frame: `u` runs north along the road from (0, -150), `v` runs east across it.
const OX = 0, OZ = -150, LEN = Math.hypot(90, 220), UX = 90 / LEN, UZ = -220 / LEN;
export const alongFullerton = (x: number, z: number) => (x - OX) * UX + (z - OZ) * UZ;
export const acrossFullerton = (x: number, z: number) => -(x - OX) * UZ + (z - OZ) * UX;
export const fullertonX = (u: number, v: number) => OX + UX * u - UZ * v;
export const fullertonZ = (u: number, v: number) => OZ + UZ * u + UX * v;

type Line = [number, number][];
/** Fitted centreline of the southbound (east) carriageway as [u, v]. */
const SOUTH: Line = [[-60, 10.6], [0, 9.4], [26, 8.8], [40, 8.9], [50, 9.3], [60, 9.7], [70, 10.3], [80, 10.9], [90, 11.4], [100, 11.75], [112, 11.9], [140, 12.0], [165, 12.0], [180, 11.8], [200, 11.5], [215, 11.0], [240, 8.5]];
/** Fitted centreline of the northbound (west) carriageway. */
const NORTH: Line = [[0, -10.6], [12, -10.4], [30, -9.0], [50, -8.0], [70, -7.1], [82, -7.0], [100, -7.4], [166.6, -6.7], [169.1, -6.86], [176.5, -7.25], [190, -8.0], [202, -8.4], [215, -8.8], [240, -12]];

interface Fit { geo: string; line: 'south' | 'north'; width: number; median: number; /** lane width where hatched shoulders flank the lanes */ lane?: number }
const FITS: Fit[] = [
  { geo: 'w22919331:0', line: 'south', width: 14.6, median: 3.7 },
  { geo: 'w22919331:2', line: 'south', width: 13.8, median: 3.0 },
  { geo: 'w670664313:0', line: 'south', width: 13.8, median: 3.1 },
  { geo: 'w670664313:1', line: 'south', width: 16.2, median: 2.6 },
  { geo: 'w635276800:0', line: 'north', width: 14.8, median: 2.8 },
  { geo: 'w479332225:0', line: 'north', width: 18.1, median: 3.3 },
  { geo: 'w479332225:1', line: 'north', width: 18.1, median: 3.0 },
  { geo: 'w634751407:0', line: 'north', width: 17.0, median: 3.7, lane: 3.5 },
  { geo: 'w634751407:1', line: 'north', width: 17.0, median: 3.9, lane: 3.5 },
  { geo: 'w634751407:2', line: 'north', width: 17.0, median: 3.9 },
  { geo: 'w1124074831:0', line: 'north', width: 16.75, median: 3.76 },
];
const SLIP = 'w649059109:0', CROSSOVER = 'w1083770146:0', DRIVE = 'w750530409:0', DRIVE_MID = 'w750530408:0', DRIVE_OUT = 'w670667890:0';
/** Centreline of the lay-by loop in front of Clifford Pier, in driving order, split at its two inner nodes. */
const LOOP: Line[] = [
  [[26.4, 8.8], [25.5, 13], [24, 17.5], [21, 21], [17, 23.8], [12, 26.2], [5, 28.2], [-7, 29.2]],
  [[-7, 29.2], [-13, 28.8], [-19, 27], [-25, 25.4], [-32, 25.4], [-38, 25.8]],
  [[-38, 25.8], [-41.5, 25], [-44.5, 22.5], [-48, 18], [-55.8, 13]],
];

/** Share of the fit applied at `u`: it eases out before the bridge foot and toward Collyer Quay. */
function weight(line: Fit['line'], u: number) {
  return line === 'south' ? smooth(-52, 20, u) * (1 - smooth(205, 237, u)) : smooth(12, 34, u) * (1 - smooth(200, 238, u));
}

function sample(l: Line, u: number) {
  if (u <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++) if (u <= l[i][0]) return lerp(l[i - 1][1], l[i][1], (u - l[i - 1][0]) / (l[i][0] - l[i - 1][0]));
  return l[l.length - 1][1];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

export interface FullertonFit {
  /** edges whose geometry changed, with their length before the fit */
  edges: Map<number, number>;
  /** how far the nearest kerb moved at a roadside point */
  shift: (x: number, z: number) => [number, number];
}
const fitted = new WeakMap<RoadData, FullertonFit>();
const fittedEdges = new WeakSet<RoadEdge>();
/** True for an edge moved by `fitFullerton`. */
export const isFitted = (e: RoadEdge) => fittedEdges.has(e);
/** What `fitFullerton` changed in this data, if anything. */
export const fullertonFit = (d: RoadData) => fitted.get(d);

function section(e: RoadEdge, width: number) {
  const n = e.fwd.length, margin = clamp(width * 0.03, 0.1, 0.3);
  e.width = r2(width);
  e.laneWidth = Math.floor(((e.width - 2 * margin) / n) * 100 + 1e-6) / 100;
  e.split = r2(-((n * e.laneWidth) / 2));
}

function resample(pts: Flat3, cum: number[], step = 5): Flat3 {
  const L = cum[cum.length - 1], n = Math.max(1, Math.ceil(L / step)), out: number[] = [];
  for (let i = 0; i <= n; i++) { const f = frameAt(pts, cum, (L * i) / n); out.push(f.x, f.y, f.z); }
  return out;
}

/** Move Fullerton Road's carriageways onto the surveyed kerb lines. Mutates and returns `d`; idempotent. */
export function fitFullerton(d: RoadData): RoadData {
  if (fitted.has(d) || !d.edges?.length) return d;
  const byGeo = new Map<string, RoadEdge>();
  const want = new Set([...FITS.map((f) => f.geo), SLIP, CROSSOVER, DRIVE, DRIVE_MID, DRIVE_OUT]);
  for (const e of d.edges) if (e.geo && want.has(e.geo[0])) byGeo.set(e.geo[0], e);
  // Only the release this table was measured against.
  if (byGeo.size !== want.size || FITS.some((f) => !byGeo.get(f.geo)!.oneway) || Math.abs(byGeo.get('w670664313:0')!.width - 13.88) > 0.05) return d;

  const old = new Map<number, { pts: Flat3; cum: number[]; length: number; width: number }>();
  const keep = (e: RoadEdge) => { if (!old.has(e.id)) old.set(e.id, { pts: e.pts, cum: e.cum, length: e.length, width: e.width }); return old.get(e.id)!; };
  const moved = new Map<number, [number, number]>();
  const set = (e: RoadEdge, pts: Flat3) => {
    keep(e);
    const k = pts.length - 3;
    for (const [n, i] of [[e.a, 0], [e.b, k]]) {
      const N = d.nodes[n], m = moved.get(n);
      if (m) { pts[i] = m[0]; pts[i + 2] = m[1]; } else moved.set(n, [pts[i], pts[i + 2]]);
      N.x = pts[i]; N.z = pts[i + 2];
    }
    e.pts = pts.map(r2);
    e.cum = cumulative(e.pts);
    e.length = e.cum[e.cum.length - 1];
  };

  for (const f of FITS) {
    const e = byGeo.get(f.geo)!, o = keep(e);
    const pts = resample(o.pts, o.cum);
    const line = f.line === 'south' ? SOUTH : NORTH;
    for (let i = 0; i < pts.length; i += 3) {
      const u = alongFullerton(pts[i], pts[i + 2]), v = acrossFullerton(pts[i], pts[i + 2]);
      const w = weight(f.line, u);
      if (w <= 0) continue;
      const nv = lerp(v, sample(line, u), w);
      pts[i] = fullertonX(u, nv); pts[i + 2] = fullertonZ(u, nv);
    }
    set(e, pts);
    section(e, f.width);
    if (f.lane) { e.laneWidth = f.lane; e.split = r2(-(e.fwd.length * f.lane) / 2); }
    e.median = f.median;
    e.measured = true;
    if (e.fwd[0].bus === 'part') e.fwd[0] = { ...e.fwd[0], bus: 'full' };
  }

  /** Carry a side edge along with its moved ends, easing the offset out over `reach` metres. */
  const follow = (e: RoadEdge, reach: number, bend?: (u: number, v: number, t: number) => [number, number]) => {
    const o = keep(e), k = o.pts.length - 3, A = d.nodes[e.a], B = d.nodes[e.b];
    const ax = A.x - o.pts[0], az = A.z - o.pts[2], bx = B.x - o.pts[k], bz = B.z - o.pts[k + 2];
    moved.set(e.a, [A.x, A.z]); moved.set(e.b, [B.x, B.z]);
    const pts = resample(o.pts, o.cum, 3), n = pts.length / 3 - 1, R = Math.min(reach, o.length);
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = t * o.length, wa = 1 - smooth(0, R, s), wb = 1 - smooth(0, R, o.length - s);
      let x = pts[i * 3] + ax * wa + bx * wb, z = pts[i * 3 + 2] + az * wa + bz * wb;
      if (bend) { const [u, v] = bend(alongFullerton(x, z), acrossFullerton(x, z), t); x = fullertonX(u, v); z = fullertonZ(u, v); }
      pts[i * 3] = x; pts[i * 3 + 2] = z;
    }
    set(e, pts);
  };

  // Fullerton Square leaves along the west kerb.
  const slip = byGeo.get(SLIP)!;
  follow(slip, 20, (u, v) => [u, v - 2.2 * smooth(14, 45, u) * (1 - smooth(66, 84, u))]);
  section(slip, 7.0);
  slip.measured = true;

  // Crossover: pass through the gap in the median.
  const cross = byGeo.get(CROSSOVER)!;
  follow(cross, 1e3, (u, v, t) => {
    const k = Math.sin(Math.PI * t) ** 2;
    return [lerp(u, 165 + (v - 3.5) * 0.4, k), v];
  });
  cross.median = 3.0;
  cross.walkL = cross.walkR = 0;

  // Lay-by loop: the middle edge is stored against the flow.
  const loop = [DRIVE, DRIVE_MID, DRIVE_OUT].map((g) => byGeo.get(g)!);
  loop.forEach((e, i) => {
    const o = keep(e), back = i === 1, line = back ? LOOP[i].slice().reverse() : LOOP[i], y = o.pts[1];
    const pts: number[] = [];
    line.forEach(([u, v], k) => {
      const end = k === 0 ? e.a : k === line.length - 1 ? e.b : -1, pinned = (i === 0 && k === 0) || (i === 2 && k === line.length - 1);
      if (pinned) pts.push(d.nodes[end].x, y, d.nodes[end].z); else pts.push(r2(fullertonX(u, v)), y, r2(fullertonZ(u, v)));
    });
    set(e, resample(pts, cumulative(pts), 3));
    e.surface = 'asphalt';
  });

  // Everything positioned along the moved edges.
  const remap = (id: number, s: number) => {
    const o = old.get(id)!, e = d.edges[id], f = frameAt(o.pts, o.cum, s);
    return r2(project(e.pts, e.cum, f.x, f.z).s);
  };
  for (const id of old.keys()) {
    const e = d.edges[id];
    for (const n of [e.a, e.b]) {
      const j = d.junctions[d.nodes[n].junction];
      if (!j) continue;
      if (j.nodes.length === 1) { const N = d.nodes[n]; j.x = N.x; j.z = N.z; }
      for (const a of j.arms) {
        if (a.edge !== id) continue;
        if (e.trimA + e.trimB > e.length * 0.9) e.trimA = e.trimB = Math.floor(e.length * 42) / 100;
        const s = a.atA ? e.trimA : e.length - e.trimB, f = frameAt(e.pts, e.cum, s), sg = a.atA ? 1 : -1;
        const q = frameAt(e.pts, e.cum, clamp(s + sg * 6, 0, e.length));
        a.heading = r4(Math.hypot(q.x - f.x, q.z - f.z) > 1 ? headingOf(q.x - f.x, q.z - f.z) : headingOf(f.dx * sg, f.dz * sg));
        a.s = r2(s); a.x = r2(f.x); a.y = r2(f.y); a.z = r2(f.z);
      }
    }
  }
  for (const c of d.crossings) if (old.has(c.at.edge)) c.at.s = remap(c.at.edge, c.at.s);
  for (const f of d.features) {
    if (!f.at || !old.has(f.at.edge)) continue;
    const e = d.edges[f.at.edge], p = project(e.pts, e.cum, f.x, f.z);
    // features pinned to the centreline stay there
    f.at = { edge: e.id, s: r2(p.s), dir: f.at.dir, lat: f.at.lat === 0 ? 0 : r2(p.lat) };
  }
  const main = FITS.map((f) => byGeo.get(f.geo)!);
  for (const id of old.keys()) fittedEdges.add(d.edges[id]);
  fitted.set(d, {
    edges: new Map([...old].map(([id, o]) => [id, o.length])),
    shift: (x, z) => {
      let best: [number, number] = [0, 0], bd = 20;
      for (const e of main) {
        const o = old.get(e.id)!, p = project(o.pts, o.cum, x, z);
        if (p.dist >= bd) continue;
        bd = p.dist;
        const q = project(e.pts, e.cum, p.x, p.z), f = frameAt(e.pts, e.cum, q.s), g = (Math.sign(p.lat) * (e.width - o.width)) / 2;
        best = [q.x - p.x + f.dz * g, q.z - p.z - f.dx * g];
      }
      return best;
    },
  });
  return d;
}

/** Hotel forecourt paved flush with the surrounding footways, `FORECOURT_RISE` above terrain. */
export const FORECOURT_RING = [-13.9, -300, 35.5, -300, 31, -290, 27, -280, 22.5, -270, 18.5, -260, 13, -246, 11, -248, 7, -252, -1.5, -256, -10, -259.5, -9.9, -261, -8.4, -267, -6.8, -273, -6.5, -276, -6.5, -281, -7.4, -286, -9, -290, -11.4, -295];
export const FORECOURT_RISE = 0.16;
/** Over its last metres to the north the forecourt ramps down to the ground beside the hotel. */
export const FORECOURT_RAMP = 4;
/** Share of the full rise at z. */
export const forecourtShare = (z: number) => clamp((z - FORECOURT_RING[1]) / FORECOURT_RAMP, 0, 1);
export const forecourtRise = (d: RoadData, x: number, z: number) => (x > -14 && x < 36 && z > -300 && z < -246 && fitted.has(d) && inRing(FORECOURT_RING, x, z) ? FORECOURT_RISE * forecourtShare(z) : 0);
