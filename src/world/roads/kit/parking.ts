// Widens narrow one-way streets to the surveyed kerbs and marks kerbside parking when the road data loads.
// The table is measured offline by surface/parking-cli.ts from surveyed kerbs, no-parking lines and parking lots.
import { isFitted } from './fullerton';
import { bbox, clamp, frameAt, Grid, laneCenter } from './geom';
import { PARKING_ROWS, PARKING_SHIFT } from './parking-data';
import type { FitRow } from './survey-fit';
import { SURVEY_FIT } from './survey-fit-data';
import type { ParkingStretch, RoadData, RoadEdge } from './types';

/**
 * [geo id, start x, start z, width before, width after (0 keeps it), white paint, ...runs]
 * Each run is [side, s0, s1, bays]. A run with 0 bays is a surveyed stretch of double yellow; side 0 only says the survey covers the edge.
 */
export type ParkingRow = [string, number, number, number, number, number, ...number[]];

export const BAY_LENGTH = 5.4;
/** Least carriageway width for one row and for two rows of bays beside a single driving lane. */
export const ONE_ROW = 5.2, TWO_ROWS = 7;

/** Bay width that leaves a driving lane on a carriageway of this width. */
export function bayWidth(e: Pick<RoadEdge, 'width' | 'fwd' | 'bwd'>, rows: number) {
  const pass = e.bwd.length ? 4.6 : 2.9;
  return Math.floor(clamp((e.width - pass) / rows, 2.1, 2.4) * 10 + 1e-6) / 10;
}

export interface Widened {
  /** widened edges with their width before */
  edges: Map<number, number>;
  touches(minX: number, minZ: number, maxX: number, maxZ: number): boolean;
  /** Distance outside the kerb of the nearest widened edge, or Infinity. `out` receives the outward direction and the growth. */
  near(x: number, z: number, out: number[]): number;
}

const done = new WeakMap<RoadData, Widened>();
/** What `fitParking` widened in this data, if anything. */
export const widened = (d: RoadData) => done.get(d);
/** Reach beyond a widened kerb within which the roadside layout changes. */
export const WIDEN_REACH = 6;

/** Sideways shifts for `fitSurvey`, including those that centre widened streets between their kerbs. */
export const fitRows = (): readonly FitRow[] => [...SURVEY_FIT, ...PARKING_SHIFT];

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Offset at which traffic passes bays on `side`. */
function driveLat(e: RoadEdge, side: 1 | -1, dir: 1 | -1, w: number, both: boolean) {
  const n = (dir === 1 ? e.fwd : e.bwd).length, inner = e.width / 2 - w;
  if (n > 1) {
    if (both && !e.bwd.length) return 0;
    return clamp(laneCenter(e, dir, side === dir ? 1 : n - 2) * side, -e.width / 2 + 1.1, inner - 1.2) * side;
  }
  if (e.bwd.length) return (Math.min(laneCenter(e, dir, 0) * side, inner - 1.15)) * side;
  if (both) return 0;
  return clamp(Math.min(0, inner - 1.5), -e.width / 2 + 1.3, inner - 1.3) * side;
}

/** Apply the measured widths and parking rows. Run after `fitSurvey`. Mutates and returns `d`; idempotent. */
export function fitParking(d: RoadData, rows: readonly ParkingRow[] = PARKING_ROWS): RoadData {
  if (done.has(d) || !rows.length || !d.edges?.length) return d;
  const byGeo = new Map(rows.map((r) => [r[0], r]));
  const edges = new Map<number, number>();
  let any = false;
  for (const e of d.edges) {
    const r = byGeo.get(e.geo?.[0]);
    if (!r || isFitted(e) || Math.abs(e.width - r[3]) > 0.05 || Math.hypot(e.pts[0] - r[1], e.pts[2] - r[2]) > 0.5) continue;
    any = true;
    if (r[4] > e.width && e.fwd.length && !e.bwd.length) {
      edges.set(e.id, e.width);
      const n = e.fwd.length, margin = clamp(r[4] * 0.03, 0.1, 0.3);
      e.width = r[4];
      e.laneWidth = Math.floor(((e.width - 2 * margin) / n) * 100 + 1e-6) / 100;
      e.split = r2(-((n * e.laneWidth) / 2));
      e.measured = true;
    }
    const runs: number[] = [];
    for (let i = 6; i < r.length; i += 4) {
      const [side, s0, s1, n] = r.slice(i, i + 4) as number[];
      if (n) { runs.push(side, s0, s1, n); continue; }
      e.noParking ??= [];
      if (side) e.noParking.push([side as 1 | -1, s0, s1]);
    }
    if (!runs.length) continue;
    let sides = 0;
    for (let i = 0; i < runs.length; i += 4) sides |= runs[i] > 0 ? 1 : 2;
    const w = bayWidth(e, sides === 3 ? 2 : 1), list: ParkingStretch[] = [];
    for (let i = 0; i < runs.length; i += 4) {
      const side = runs[i] as 1 | -1, dir: 1 | -1 = e.bwd.length && side < 0 ? -1 : 1;
      list.push({ side, dir, s0: runs[i + 1], s1: runs[i + 2], bays: runs[i + 3], lat: r2(side * (e.width / 2 - w / 2)), width: w, drive: r2(driveLat(e, side, dir, w, sides === 3)), paint: r[5] ? 'white' : 'yellow' });
    }
    e.parking = list;
  }
  if (!any) return d;
  d.meta = { terrain: 'geo', ...d.meta, parking: true };

  // roadside furniture surveyed or placed inside the new carriageway steps back behind the kerb
  for (const f of d.features) {
    if (!f.at || !edges.has(f.at.edge) || f.at.lat === 0 || f.pts || f.ring || ROADSIDE_SKIP.has(f.kind)) continue;
    const e = d.edges[f.at.edge], a = Math.abs(f.at.lat), old = edges.get(e.id)! / 2;
    if (a < old - 0.3 || a > e.width / 2 + 0.5) continue;
    const lat = Math.sign(f.at.lat) * (e.width / 2 + clamp(a - old, 0.5, 1)), fr = frameAt(e.pts, e.cum, f.at.s);
    f.x = r2(fr.x + fr.dz * lat); f.z = r2(fr.z - fr.dx * lat);
    f.at = { ...f.at, lat: r2(lat) };
  }

  const segs = new Grid<number[]>(16);
  for (const [id, old] of edges) {
    const e = d.edges[id], p = e.pts, R = e.width / 2 + WIDEN_REACH;
    for (let i = 0; i + 5 < p.length; i += 3) {
      const b = bbox(p.slice(i, i + 6), 3);
      segs.insert({ minX: b.minX - R, minZ: b.minZ - R, maxX: b.maxX + R, maxZ: b.maxZ + R }, [p[i], p[i + 2], p[i + 3], p[i + 5], e.width / 2, (e.width - old) / 2]);
    }
  }
  done.set(d, {
    edges,
    touches: (minX, minZ, maxX, maxZ) => segs.query({ minX, minZ, maxX, maxZ }).length > 0,
    near(x, z, out) {
      let best = Infinity;
      for (const s of segs.cell(x, z)) {
        const ex = s[2] - s[0], ez = s[3] - s[1], l2 = ex * ex + ez * ez || 1, t = clamp(((x - s[0]) * ex + (z - s[1]) * ez) / l2, 0, 1);
        const px = x - s[0] - ex * t, pz = z - s[1] - ez * t, l = Math.hypot(px, pz), o = l - s[4];
        if (o >= best) continue;
        best = o; out[0] = l > 1e-3 ? px / l : 0; out[1] = l > 1e-3 ? pz / l : 0; out[2] = s[5];
      }
      return best;
    },
  });
  return d;
}
const ROADSIDE_SKIP = new Set(['hump', 'arrow', 'roadText', 'laneMark', 'detectorLoop', 'yellowBox', 'rumbleStrip', 'kerbLine', 'streetPaint', 'pier', 'gantry', 'erp', 'exit']);
