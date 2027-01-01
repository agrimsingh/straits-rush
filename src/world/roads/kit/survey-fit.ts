// Moves baked centrelines sideways onto the middle of the surveyed kerbs when the road data loads.
// The shifts are measured offline by surface/fit-cli.ts; widths, lanes and topology stay as baked.
import { isFitted } from './fullerton';
import { clamp, cumulative, frameAt, frames, headingOf, lerp, project, smooth, wrapAngle } from './geom';
import { SURVEY_FIT } from './survey-fit-data';
import type { Flat3, RoadData, RoadEdge } from './types';

/** [geo id, start x, start z, shift at a, shift midway, shift at b] in metres, + to the left. */
export type FitRow = [string, number, number, number, number, number];

export interface SurveyFit {
  /** edges whose geometry changed, with their length before the fit */
  edges: Map<number, number>;
  /** whether any moved edge reaches into this rect */
  touches(minX: number, minZ: number, maxX: number, maxZ: number): boolean;
  /** displacement of the layout at (x, z), written to `out` */
  shift(x: number, z: number, out: number[]): number[];
}

const fits = new WeakMap<RoadData, SurveyFit>();
/** What `fitSurvey` changed in this data, if anything. */
export const surveyFit = (d: RoadData) => fits.get(d);

/** Metres over which a shift eases between an end and the middle of an edge. */
export const easeOf = (L: number) => Math.min(L / 2, 30);
/** Lateral shift at station s of an edge of length L. */
export function shiftAt(L: number, a: number, m: number, b: number, s: number) {
  const E = easeOf(L);
  if (s < E) return lerp(a, m, smooth(0, E, s));
  if (s > L - E) return lerp(b, m, smooth(0, E, L - s));
  return m;
}

/** Reach of the displacement beyond the kerb, and the part of it moved in full. */
const FULL = 5, FADE = 9;
const NO_SEGS: number[][] = [];
const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** Unit direction leaving node `n` along `e`. */
export function leaving(e: RoadEdge, n: number): [number, number] {
  const atA = e.a === n, k = Math.min(8, e.length);
  const p = frameAt(e.pts, e.cum, atA ? 0 : e.length), q = frameAt(e.pts, e.cum, atA ? k : e.length - k);
  const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
  return [(q.x - p.x) / l, (q.z - p.z) / l];
}

export function fitSurvey(d: RoadData, rows: readonly FitRow[] = SURVEY_FIT): RoadData {
  if (fits.has(d) || !rows.length || !d.edges?.length) return d;
  const byGeo = new Map(rows.map((r) => [r[0], r]));
  const plan = new Map<number, FitRow>();
  for (const e of d.edges) {
    const r = byGeo.get(e.geo?.[0]);
    // only the geometry this row was measured against
    if (r && !isFitted(e) && Math.hypot(e.pts[0] - r[1], e.pts[2] - r[2]) < 0.3) plan.set(e.id, r);
  }
  if (!plan.size) return d;

  // Node displacement: the mean of what the planned edges ask for, or none when one of them is pinned.
  const acc = new Map<number, number[]>();
  for (const [id, r] of plan) {
    const e = d.edges[id];
    for (const [n, v] of [[e.a, r[3]], [e.b, r[5]]]) {
      const [dx, dz] = leaving(e, n), sg = n === e.a ? 1 : -1;
      const q = acc.get(n) ?? [0, 0, 0, 0];
      q[0] += dz * v * sg; q[1] -= dx * v * sg; q[2]++;
      if (v === 0) q[3] = 1;
      acc.set(n, q);
    }
  }
  const move = new Map<number, [number, number]>();
  for (const [n, q] of acc) {
    const N = d.nodes[n];
    if (q[3] || N.edges.some((i) => isFitted(d.edges[i]) || d.edges[i].grade !== 'ground')) continue;
    move.set(n, [q[0] / q[2], q[1] / q[2]]);
  }
  const ZERO: [number, number] = [0, 0];

  const old = new Map<number, { pts: Flat3; cum: number[]; side: (s: number) => number }>();
  // displacement segments: ax az bx bz, shift at a (x, z), shift at b (x, z), half width
  const segs = new Map<number, number[][]>(), cell = (i: number, j: number) => (i + 1024) * 2048 + j + 1024;
  const touched = new Set<number>();
  for (const id of plan.keys()) touched.add(id);
  for (const n of move.keys()) for (const i of d.nodes[n].edges) touched.add(i);

  for (const id of touched) {
    const e = d.edges[id], r = plan.get(id), L = e.length;
    const A = move.get(e.a) ?? ZERO, B = move.get(e.b) ?? ZERO;
    if (!r && A === ZERO && B === ZERO) continue;
    const F = frames(e.pts, e.cum, 0, L, 10), E = easeOf(L);
    const lat = (n: number, v: [number, number]) => { const [dx, dz] = leaving(e, n), sg = n === e.a ? 1 : -1; return (v[0] * dz - v[1] * dx) * sg; };
    const la = lat(e.a, A), lb = lat(e.b, B), m = r ? r[4] : 0;
    old.set(id, { pts: e.pts, cum: e.cum, side: (s) => shiftAt(L, la, m, lb, s) });
    const D: number[] = [];
    for (const f of F) {
      const v = shiftAt(L, la, m, lb, f.s), wa = 1 - smooth(0, E, f.s), wb = 1 - smooth(0, E, L - f.s);
      // carry whatever part of the end displacement is not purely sideways
      D.push(f.dz * v + (A[0] - f.dz * la) * wa + (B[0] - f.dz * lb) * wb, -f.dx * v + (A[1] + f.dx * la) * wa + (B[1] + f.dx * lb) * wb);
    }
    D[0] = A[0]; D[1] = A[1]; D[D.length - 2] = B[0]; D[D.length - 1] = B[1];
    const pts: number[] = [];
    F.forEach((f, i) => pts.push(r2(f.x + D[i * 2]), f.y, r2(f.z + D[i * 2 + 1])));
    const h = e.width / 2, R = h + FULL + FADE;
    for (let i = 0; i + 1 < F.length; i++) {
      const p = F[i], q = F[i + 1];
      const s = [p.x, p.z, q.x, q.z, D[i * 2], D[i * 2 + 1], D[i * 2 + 2], D[i * 2 + 3], h];
      for (let a = Math.floor((Math.min(p.x, q.x) - R) / 32); a <= Math.floor((Math.max(p.x, q.x) + R) / 32); a++) for (let b = Math.floor((Math.min(p.z, q.z) - R) / 32); b <= Math.floor((Math.max(p.z, q.z) + R) / 32); b++) {
        const k = cell(a, b), l = segs.get(k);
        if (l) l.push(s); else segs.set(k, [s]);
      }
    }
    e.pts = pts;
    e.cum = cumulative(pts);
    e.length = e.cum[e.cum.length - 1];
  }
  for (const [n, v] of move) { d.nodes[n].x = r2(d.nodes[n].x + v[0]); d.nodes[n].z = r2(d.nodes[n].z + v[1]); }

  const shift = (x: number, z: number, out: number[]) => {
    let best = Infinity, bx = 0, bz = 0;
    for (const s of segs.get(cell(Math.floor(x / 32), Math.floor(z / 32))) ?? NO_SEGS) {
      const ex = s[2] - s[0], ez = s[3] - s[1], t = clamp(((x - s[0]) * ex + (z - s[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1);
      const px = x - s[0] - ex * t, pz = z - s[1] - ez * t, o = Math.sqrt(px * px + pz * pz) - s[8];
      if (o >= best) continue;
      best = o; bx = lerp(s[4], s[6], t); bz = lerp(s[5], s[7], t);
    }
    const w = best === Infinity ? 0 : 1 - smooth(FULL, FULL + FADE, best);
    out[0] = bx * w; out[1] = bz * w;
    return out;
  };

  const scale = (id: number) => { const c = old.get(id)!.cum; return d.edges[id].length / (c[c.length - 1] || 1); };
  const seen = new Set<number>();
  for (const id of old.keys()) {
    const e = d.edges[id], o = old.get(id)!;
    for (const n of [e.a, e.b]) {
      const j = d.junctions[d.nodes[n].junction];
      if (!j || seen.has(j.id)) continue;
      seen.add(j.id);
      let sx = 0, sz = 0;
      for (const k of j.nodes) { const v = move.get(k) ?? ZERO; sx += v[0]; sz += v[1]; }
      j.x = r2(j.x + sx / j.nodes.length); j.z = r2(j.z + sz / j.nodes.length);
      if (j.outline) { const v = [0, 0]; j.outline = j.outline.map((c, i, a) => (i & 1 ? r2(c + shift(a[i - 1], c, v)[1]) : r2(c + shift(c, a[i + 1], v)[0]))); }
    }
    if (e.trimA + e.trimB > e.length) { e.trimA = Math.min(e.trimA, e.length); e.trimB = Math.max(0, Math.floor((e.length - e.trimA) * 100) / 100); }
    for (const n of [e.a, e.b]) for (const a of d.junctions[d.nodes[n].junction]?.arms ?? []) {
      if (a.edge !== id) continue;
      const s = a.atA ? e.trimA : e.length - e.trimB, sg = a.atA ? 1 : -1, f = frameAt(e.pts, e.cum, s);
      const turn = (p: Flat3, c: number[], t: number) => { const u = frameAt(p, c, t), w = frameAt(p, c, t + sg * 6); return headingOf(w.x - u.x, w.z - u.z); };
      a.heading = r4(wrapAngle(a.heading + wrapAngle(turn(e.pts, e.cum, s) - turn(o.pts, o.cum, a.s))));
      a.s = r2(s); a.x = r2(f.x); a.z = r2(f.z);
    }
    if (e.twin >= 0) {
      const t = d.edges[e.twin], f = frameAt(e.pts, e.cum, e.length / 2), g = frameAt(o.pts, o.cum, o.cum[o.cum.length - 1] / 2), to = old.get(t.id) ?? t;
      e.median = r2(Math.max(0, e.median + project(t.pts, t.cum, f.x, f.z).dist - project(to.pts, to.cum, g.x, g.z).dist));
    }
  }
  for (const c of d.crossings) if (old.has(c.at.edge)) c.at.s = r2(c.at.s * scale(c.at.edge));
  for (const f of d.features) {
    if (!f.at || !old.has(f.at.edge)) continue;
    const e = d.edges[f.at.edge];
    let lat = f.at.lat === 0 ? 0 : f.at.lat - old.get(e.id)!.side(f.at.s);
    // keep each feature on the side it was assigned to
    if (f.at.lat !== 0 && lat * f.at.lat <= 0) lat = Math.sign(f.at.lat) * 0.05;
    f.at = { edge: e.id, s: r2(clamp(f.at.s * scale(e.id), 0, e.length)), dir: f.at.dir, lat: r2(lat) };
  }

  fits.set(d, {
    edges: new Map([...old].map(([id, o]) => [id, o.cum[o.cum.length - 1]])),
    touches: (minX, minZ, maxX, maxZ) => {
      for (let a = Math.floor(minX / 32); a <= Math.floor(maxX / 32); a++) for (let b = Math.floor(minZ / 32); b <= Math.floor(maxZ / 32); b++) if (segs.has(cell(a, b))) return true;
      return false;
    },
    shift,
  });
  return d;
}
