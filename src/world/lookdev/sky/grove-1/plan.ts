// Ground plan of the planted colonnade that rings Supertree Grove. Pure data, safe to import early.

export type XZ = [number, number];

export const SYSTEM = 'lookdev-sky-grove-1';
export const TRACK = 'supertree-loop';
/** `?sky.grove-1=0` keeps the grove stretch's own short colonnade. */
export const grove1On = (raw?: URLSearchParams) => raw?.get('sky.grove-1') !== '0';

/** Least distance kept between the colonnade and a drivable deck. */
export const CLEARANCE = 3;
/** Nominal bay between columns, clear height under the fascia and height of the parapet. */
export const BAY = 6.2, SOFFIT = 4.3, TOP = 5.8;
/** How far the deck projects in front of the column line. */
export const EAVES = 1.1;
/** Depth of the open walk in front of the back wall and in front of the food hall's glazing. */
export const WALK = 5.2, TERRACE = 4.2;
/** How far the pale floor reaches out in front of the columns. */
export const APRON = 1.8;

export interface RunDef {
  id: string;
  /** Column line, clockwise seen from above, so the grove lies to the right of travel. */
  line: XZ[];
  depth: number;
  /** Share of the length taken by the food hall. */
  hall?: [number, number];
  /** How far in front of the columns the forecourt is kept open, in metres. */
  court: number;
  /** Floor height at shares of the length. */
  floor: [number, number][];
}

/**
 * The mapped perimeter walk of the grove. The race route crosses it twice and the skyway ramp once, so
 * the ring is built in three runs. The east run's cut end turns outward to show its open side to the
 * approach, as the walk does in photos taken there.
 */
export const RUNS: RunDef[] = [
  {
    id: 'east', depth: 11, hall: [0.61, 1], court: 7, floor: [[0, 5.02], [0.2, 4.95], [0.4, 4.55], [0.6, 4.6], [0.85, 4.95], [1, 5.15]],
    line: [[1316, 71], [1307, 76.5], [1300, 82.5], [1295.5, 90], [1295, 100], [1298, 112], [1301, 123], [1300, 132], [1293, 141],
      [1284, 150], [1275.5, 159], [1267, 169], [1260, 179], [1254.5, 189], [1251.5, 198], [1251, 206]],
  },
  { id: 'south', depth: 8, court: 8, floor: [[0, 4.55], [1, 4.75]], line: [[1224, 232.5], [1220.5, 227], [1213, 224.5], [1202, 225], [1190, 225.5]] },
  { id: 'west', depth: 9, court: 8, floor: [[0, 4.15], [1, 4.15]], line: [[1169, 226], [1158, 227], [1146, 231], [1138, 230], [1132, 222], [1130, 212], [1135, 200], [1141, 188], [1143, 178]] },
];

export interface Frame {
  x: number; z: number;
  /** Unit direction of travel. */
  tx: number; tz: number;
  /** Unit direction out of the front, toward the grove. */
  nx: number; nz: number;
}

export class Run {
  readonly pts: XZ[];
  readonly cum: number[];
  readonly length: number;
  readonly bays: number;
  readonly bay: number;
  /** Bays [first, end) of the food hall. */
  readonly hall: [number, number];
  readonly box: [number, number, number, number];
  /** Coarser copy of the line for lookups: x, z, s. */
  private coarse: number[] = [];

  constructor(readonly def: RunDef) {
    let P = def.line;
    for (let k = 0; k < 3; k++) {
      const Q: XZ[] = [P[0]];
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i], b = P[i + 1];
        Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      Q.push(P[P.length - 1]); P = Q;
    }
    this.pts = P; this.cum = [0];
    for (let i = 1; i < P.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    this.length = this.cum[this.cum.length - 1];
    this.bays = Math.max(1, Math.round(this.length / BAY)); this.bay = this.length / this.bays;
    this.hall = def.hall ? [Math.round(def.hall[0] * this.bays), Math.round(def.hall[1] * this.bays)] : [0, 0];
    const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), m = 40;
    this.box = [Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m];
    const n = Math.ceil(this.length / 3);
    for (let i = 0; i <= n; i++) { const s = (this.length * i) / n; this.coarse.push(...this.raw(s), s); }
  }

  private raw(s: number): XZ {
    const C = this.cum, P = this.pts, n = C.length - 1;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m] <= s) lo = m; else hi = m; }
    const t = (s - C[lo]) / (C[lo + 1] - C[lo] || 1);
    return [P[lo][0] + (P[lo + 1][0] - P[lo][0]) * t, P[lo][1] + (P[lo + 1][1] - P[lo][1]) * t];
  }

  /** Frame `s` metres along the column line. */
  at(s: number): Frame {
    const c = Math.max(0, Math.min(this.length, s)), [x, z] = this.raw(c);
    const a = this.raw(Math.max(0, c - 1.5)), b = this.raw(Math.min(this.length, c + 1.5)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    return { x: x + tx * (s - c), z: z + tz * (s - c), tx, tz, nx: -tz, nz: tx };
  }

  /** Point `d` metres behind the column line. */
  xz(s: number, d: number): XZ { const f = this.at(s); return [f.x - f.nx * d, f.z - f.nz * d]; }

  /** Height of the floor `s` metres along. */
  y(s: number) {
    const F = this.def.floor, u = Math.max(0, Math.min(1, s / this.length));
    let i = 1;
    while (i < F.length - 1 && F[i][0] < u) i++;
    const [a, ya] = F[i - 1], [b, yb] = F[i], t = (u - a) / (b - a);
    return ya + (yb - ya) * t * t * (3 - 2 * t);
  }

  isHall(bay: number) { return bay >= this.hall[0] && bay < this.hall[1]; }

  /** Nearest place along the line and the depth behind it. */
  locate(x: number, z: number): { s: number; d: number } | null {
    const B = this.box;
    if (x < B[0] || z < B[1] || x > B[2] || z > B[3]) return null;
    let best = 1e9, s = 0, d = 0;
    const C = this.coarse, n = C.length / 3 - 1;
    for (let i = 0; i < n; i++) {
      const o = i * 3, ax = C[o], az = C[o + 1], ex = C[o + 3] - ax, ez = C[o + 4] - az, l = C[o + 5] - C[o + 2], l2 = ex * ex + ez * ez;
      const t0 = ((x - ax) * ex + (z - az) * ez) / l2, t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0;
      const qx = x - ax - ex * t, qz = z - az - ez * t, q = qx * qx + qz * qz;
      if (q >= best) continue;
      best = q;
      const u = (i === 0 && t0 < 0) || (i === n - 1 && t0 > 1) ? t0 : t;
      s = C[o + 2] + u * l;
      d = ((x - ax) * ez - (z - az) * ex) / Math.sqrt(l2);
    }
    return { s, d };
  }

  /** Outline of the strip between depths d0 and d1. */
  outline(d0: number, d1: number, pad = 0, s0 = 0, s1 = this.length): XZ[] {
    const n = Math.max(2, Math.ceil((s1 - s0) / 4)), A: XZ[] = [], B: XZ[] = [];
    for (let i = 0; i <= n; i++) { const s = s0 - pad + ((s1 - s0 + 2 * pad) * i) / n; A.push(this.xz(s, d0)); B.push(this.xz(s, d1)); }
    return [...A, ...B.reverse()];
  }
}

let runs: Run[] | null = null;
export const plan = () => (runs ??= RUNS.map((r) => new Run(r)));

/** Metres outside the nearest run's footprint, negative inside. `front` widens it toward the grove. */
export function footDist(x: number, z: number, front = EAVES, pad = 0) {
  let best = 1e3;
  for (const r of plan()) { const q = r.locate(x, z); if (q) best = Math.min(best, gap(r, q.s, q.d, front, pad)); }
  return best;
}

/** The run nearest (x, z) and the place along it. */
export function nearest(x: number, z: number) {
  let best: { run: Run; s: number; d: number; e: number } | null = null;
  for (const run of plan()) {
    const q = run.locate(x, z);
    if (!q) continue;
    const e = gap(run, q.s, q.d, 0, 0);
    if (!best || e < best.e) best = { run, s: q.s, d: q.d, e };
  }
  return best;
}

/**
 * What becomes of a tree standing at (x, z): `roof` moves it onto the planted deck, `lift` raises its
 * crown so the walk shows beneath, as in photos across the grove.
 */
export function treeFate(x: number, z: number, crown: number, tall: boolean) {
  const q = nearest(x, z);
  if (!q) return null;
  const { run, s, d } = q, D = run.def.depth;
  if (s < -6 || s > run.length + 6) return null;
  const inside = s > -1.5 && s < run.length + 1.5;
  if (inside && d > -APRON - 1.5 && d < D + 1) return { ...q, fate: 'roof' as const };
  if (d > 0) return null;
  const reach = run.def.court + (run.def.id === 'east' ? 16 : 20) + crown * 0.3;
  if (-d > reach) return null;
  // The short south run is seen head on from the route, so its forecourt stays open.
  const keep = run.def.id === 'south' ? -d > 20 || (s > 18 && -d > 10) : -d > 4;
  return { ...q, fate: tall && keep ? 'lift' as const : 'roof' as const };
}

export const clearsBed = (x: number, z: number) => footDist(x, z, 5, 1) < 0;

/** `footDist` and the nearest run, sampled once on a grid for the many lookups of a build. */
export class Footprint {
  private x0 = 1110; private z0 = 50; private nx = 230; private nz = 210;
  private s: Float32Array; private d: Float32Array; private id: Int8Array;
  constructor() {
    const N = this.nx * this.nz, R = plan();
    this.s = new Float32Array(N); this.d = new Float32Array(N); this.id = new Int8Array(N).fill(-1);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + i + 0.5, z = this.z0 + j + 0.5, k = j * this.nx + i;
      let best = 1e9;
      R.forEach((r, n) => {
        const q = r.locate(x, z);
        if (!q) return;
        const e = gap(r, q.s, q.d, 0, 0);
        if (e < best) { best = e; this.s[k] = q.s; this.d[k] = q.d; this.id[k] = n; }
      });
    }
  }
  private k(x: number, z: number) {
    const i = Math.floor(x - this.x0), j = Math.floor(z - this.z0);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  /** Metres outside the footprint widened by `front` toward the grove and `pad` elsewhere. */
  dist(x: number, z: number, front = EAVES, pad = 0) {
    const k = this.k(x, z);
    return k < 0 || this.id[k] < 0 ? 1e3 : gap(plan()[this.id[k]], this.s[k], this.d[k], front, pad);
  }
  at(x: number, z: number) {
    const k = this.k(x, z);
    return k < 0 || this.id[k] < 0 ? null : { run: plan()[this.id[k]], i: this.id[k], s: this.s[k], d: this.d[k] };
  }
}

function gap(r: Run, s: number, d: number, front: number, pad: number) {
  const a = Math.max(-pad - s, s - r.length - pad), b = Math.max(-front - d, d - r.def.depth - pad);
  return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b);
}
