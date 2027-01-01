import type { City } from '../kit/city';
import { bbox, frameAt, Grid, headingOf, inRing, laneCenter, project, segDist } from '../kit/geom';
import { KERB_HEIGHT, type Junction, type Rect, type RoadEdge, type RoadKind, type WalkEdge } from '../kit/types';

// Pure spatial queries for placement. No three.js: shared with collision.

export const RANK: Record<RoadKind, number> = { service: 0, minor: 1, tertiary: 2, secondary: 3, primary: 4, trunk: 5, motorway: 6 };
export const atGrade = (e: RoadEdge) => e.grade === 'ground' || e.grade === 'ramp';
export const isFast = (e: RoadEdge) => e.kind === 'motorway' || (e.kind === 'trunk' && e.speed >= 70 && !e.walkL);

export interface Near { e: RoadEdge; s: number; lat: number; dist: number; y: number; out: number; dx: number; dz: number }

const rectOf = (x: number, z: number, r = 0): Rect => ({ minX: x - r, minZ: z - r, maxX: x + r, maxZ: z + r });
export { rectOf };

/** Occupied disc or capsule. */
interface Occ { x0: number; z0: number; x1: number; z1: number; r: number; y: number }

function segSeg(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) > 1e-9) {
    const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  const d = (x: number, z: number, px: number, pz: number, qx: number, qz: number) => {
    const ex = qx - px, ez = qz - pz, l = ex * ex + ez * ez;
    const t = l > 1e-9 ? Math.max(0, Math.min(1, ((x - px) * ex + (z - pz) * ez) / l)) : 0;
    return Math.hypot(x - px - ex * t, z - pz - ez * t);
  };
  return Math.min(d(ax, az, cx, cz, dx, dz), d(bx, bz, cx, cz, dx, dz), d(cx, cz, ax, az, bx, bz), d(dx, dz, ax, az, bx, bz));
}

/** Set of reserved capsules. */
export class Zones {
  private g = new Grid<Occ>(32);
  add(x0: number, z0: number, r: number, y = NaN, x1 = x0, z1 = z0) {
    this.g.insert({ minX: Math.min(x0, x1) - r, maxX: Math.max(x0, x1) + r, minZ: Math.min(z0, z1) - r, maxZ: Math.max(z0, z1) + r }, { x0, z0, x1, z1, r, y });
  }
  /** Release every capsule that starts inside a rectangle. */
  release(r: { minX: number; minZ: number; maxX: number; maxZ: number }) {
    for (const o of this.g.query(r)) if (o.x0 > r.minX && o.x0 < r.maxX && o.z0 > r.minZ && o.z0 < r.maxZ) o.r = -Infinity;
  }
  hits(x0: number, z0: number, r: number, y = NaN, x1 = x0, z1 = z0) {
    const l = x0 === x1 && z0 === z1 && r < 0.01 ? this.g.cell(x0, z0)
      : this.g.query({ minX: Math.min(x0, x1) - r, maxX: Math.max(x0, x1) + r, minZ: Math.min(z0, z1) - r, maxZ: Math.max(z0, z1) + r });
    for (const o of l) {
      if (Math.abs(o.y - y) > 3.5) continue;
      if (segSeg(x0, z0, x1, z1, o.x0, o.z0, o.x1, o.z1) < o.r + r) return true;
    }
    return false;
  }
}

/** Waterfront reaches where the ground layer lowers steps or a walk behind the shoreline: [depth, radius, line]. */
const INSETS: [number, number, number[]][] = [
  [5.5, 14, [112, -236, 150, -340]], [6.5, 16, [600, -165, 575, -128, 569, -88, 562, -68]], [4.5, 14, [556, -58, 530, -18]],
  [5, 14, [190, 248, 290, 300]], [4.5, 12, [212, -652, 296, -649]], [4.5, 12, [405, -643, 470, -640]],
  [5, 14, [-180, -299, -300, -322, -358, -385, -390, -456, -396, -510, -390, -558, -408, -640]], [4, 12, [-505, -703, -590, -736]],
  [4.5, 14, [-285, -548, -200, -433]], [4.5, 14, [-375, -675, -335, -615]], [4.5, 16, [-750, -782, -700, -790, -640, -788]],
  [4.5, 16, [-880, -660, -960, -712, -988, -780]], [4.5, 14, [-715, -727, -800, -690]], [4.5, 12, [860, -622, 930, -618]],
];
/** Depth of lowered waterfront behind the shoreline at (x, z). */
export function insetAt(x: number, z: number) {
  for (const [d, r, p] of INSETS) {
    if (Math.abs(p[0] - x) > 500 || Math.abs(p[1] - z) > 500) continue;
    for (let i = 0; i + 3 < p.length; i += 2) if (segDist(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]) < r + 8) return d;
  }
  return 0;
}

/** `low`: a deck segment close enough to the terrain to obstruct ground furniture. */
interface Seg { e: RoadEdge; i: number; k: number; low: boolean }

export class Space {
  private segs = new Grid<Seg>(24);
  private junc = new Grid<{ j: Junction; r: number; ring: number[] }>(48);
  /** crossings, signal poles, entrances */
  readonly keepOut = new Zones();
  /** placed furniture */
  readonly used = new Zones();
  /** surveyed tree trunks */
  readonly trees = new Zones();
  private walks = new Grid<{ w: WalkEdge; i: number }>(16);

  constructor(readonly c: City) {
    const d = c.data;
    for (const e of d.edges) {
      const h = e.width / 2 + 6, p = e.pts;
      for (let k = 0; k + 1 < e.cum.length; k++) {
        const i = k * 3;
        const low = e.grade === 'elevated' && (p[i + 1] - c.ground(p[i], p[i + 2]) < 3.5 || p[i + 4] - c.ground(p[i + 3], p[i + 5]) < 3.5);
        this.segs.insert({ minX: Math.min(p[i], p[i + 3]) - h, maxX: Math.max(p[i], p[i + 3]) + h, minZ: Math.min(p[i + 2], p[i + 5]) - h, maxZ: Math.max(p[i + 2], p[i + 5]) + h }, { e, i, k, low });
      }
    }
    for (const j of d.junctions) {
      if (j.kind === 'merge' || c.edge(j.arms[0]?.edge ?? 0)?.grade !== 'ground') continue;
      const ring = j.outline ?? [];
      const others = j.arms.map((a) => c.edge(a.edge)).filter((e) => e.kind !== 'service');
      const r = others.length >= 3 ? 0.5 * Math.max(...others.map((e) => e.width)) + 2 : 0;
      if (ring.length || r) this.junc.insert(ring.length ? bbox(ring) : rectOf(j.x, j.z, r), { j, r, ring });
    }
    for (const w of d.walks) {
      if (w.grade !== 'ground' || w.owner === 'none' || w.kind === 'sidewalk' || w.owner === 'surface') continue;
      for (let i = 0; i + 5 < w.pts.length; i += 3) {
        const r = bbox(w.pts.slice(i, i + 6), 3), h = w.width / 2 + 1;
        this.walks.insert({ minX: r.minX - h, minZ: r.minZ - h, maxX: r.maxX + h, maxZ: r.maxZ + h }, { w, i });
      }
    }
    // crossings across the full width plus waiting space on both footways
    for (const x of d.crossings) {
      if (x.kind === 'informal') continue;
      const e = c.edge(x.at.edge), f = frameAt(e.pts, e.cum, x.at.s), h = e.width / 2 + 3.5;
      this.keepOut.add(f.x + f.dz * h, f.z - f.dx * h, x.width / 2 + 0.6, f.y, f.x - f.dz * h, f.z + f.dx * h);
    }
    // likely primary signal poles beside each controlled stop line
    for (const j of d.junctions) {
      if (j.signal < 0) continue;
      for (const a of j.arms) {
        if (a.group < 0) continue;
        const e = c.edge(a.edge);
        let s = a.atA ? e.trimA + 1 : e.length - e.trimB - 1;
        for (const x of c.crossingsByEdge.get(e.id) ?? []) {
          const q = x.at.s + (a.atA ? 1 : -1) * (x.width / 2 + 1.5);
          if ((a.atA ? q : e.length - q) < 40) s = a.atA ? Math.max(s, q) : Math.min(s, q);
        }
        const f = frameAt(e.pts, e.cum, s);
        for (const sd of [1, -1]) { const l = sd * (e.width / 2 + 1.2); this.keepOut.add(f.x + f.dz * l, f.z - f.dx * l, 1.5, f.y); }
      }
    }
    for (const f of c.featureKinds.get('sign') ?? []) if (f.props?.mount === 'signal' || f.props?.mount === 'two_poles') this.keepOut.add(f.x, f.z, 1.2);
    for (const f of c.featureKinds.get('tree') ?? []) this.trees.add(f.x, f.z, 0.4);
    for (const f of c.featureKinds.get('mrtEntrance') ?? []) this.keepOut.add(f.x, f.z, 5);
    for (const f of c.featureKinds.get('lift') ?? []) this.keepOut.add(f.x, f.z, 3);
    for (const k of ['erp', 'gantry']) for (const f of c.featureKinds.get(k) ?? []) if (f.pts && f.pts.length >= 4 && !f.props?.level) {
      this.keepOut.add(f.pts[0], f.pts[1], 2); this.keepOut.add(f.pts[f.pts.length - 2], f.pts[f.pts.length - 1], 2);
    }
  }

  /** Nearest carriageway edge within 6 m (beyond its kerb), by clearance `out`. */
  near(x: number, z: number, y?: number, filter?: (e: RoadEdge) => boolean): Near | null {
    let best: Near | null = null, bo = 6, bs: Seg | null = null, bt = 0;
    for (const s of this.segs.cell(x, z)) {
      const p = s.e.pts, i = s.i, ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az, l2 = ex * ex + ez * ez || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
      const yy = p[i + 1] + (p[i + 4] - p[i + 1]) * t;
      if (y === undefined ? !atGrade(s.e) && !(s.low && yy - this.c.ground(x, z) < 3.5) : Math.abs(yy - y) > 3) continue;
      const o = Math.hypot(x - ax - ex * t, z - az - ez * t) - s.e.width / 2;
      if (o < bo && (!filter || filter(s.e))) { bo = o; bs = s; bt = t; }
    }
    if (bs) {
      const e = bs.e, p = e.pts, i = bs.i, ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l = Math.hypot(ex, ez) || 1;
      best = { e, s: e.cum[bs.k] + bt * l, lat: ((x - p[i]) * ez - (z - p[i + 2]) * ex) / l, dist: bo + e.width / 2, y: p[i + 1] + (p[i + 4] - p[i + 1]) * bt, out: bo, dx: ex / l, dz: ez / l };
    }
    return best;
  }
  /** True within `d` of the centre of any lane near height y. */
  nearLane(x: number, z: number, y: number, d: number) {
    for (const s of this.segs.cell(x, z)) {
      const e = s.e, p = e.pts, i = s.i, ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l2 = ex * ex + ez * ez;
      if (l2 < 1e-8) continue;
      const raw = ((x - p[i]) * ex + (z - p[i + 2]) * ez) / l2, t = Math.max(0, Math.min(1, raw));
      if (Math.abs(p[i + 1] + (p[i + 4] - p[i + 1]) * t - y) > 2.5) continue;
      const l = Math.sqrt(l2), px = x - p[i] - ex * t, pz = z - p[i + 2] - ez * t;
      if (px * px + pz * pz > (e.width / 2 + d) ** 2) continue;
      const lat = (px * ez - pz * ex) / l, along = (px * ex + pz * ez) / l;
      for (let k = 0; k < e.fwd.length; k++) if (Math.hypot(lat - laneCenter(e, 1, k), along) < d) return true;
      for (let k = 0; k < e.bwd.length; k++) if (Math.hypot(lat - laneCenter(e, -1, k), along) < d) return true;
    }
    return false;
  }
  underDeck(x: number, z: number) { for (const s of this.segs.cell(x, z)) if (s.e.grade === 'elevated' || s.e.grade === 'ramp') return true; return false; }
  onRoad(x: number, z: number, m = 0.2, y?: number) {
    const n = this.near(x, z, y);
    if (n && n.out < m) return true;
    return y === undefined && this.inJunction(x, z, m);
  }
  inJunction(x: number, z: number, m = 0.2) {
    for (const q of this.junc.cell(x, z)) if (q.ring.length ? inRing(q.ring, x, z) : Math.hypot(q.j.x - x, q.j.z - z) < q.r + m) return true;
    return false;
  }
  /** Inside a building; very low construction plots do not count. */
  walled(x: number, z: number) { const b = this.c.buildingAt(x, z); return !!b && (b.height > 4 || !b.construction); }
  inBuilding(x: number, z: number, r = 0) {
    if (this.walled(x, z)) return true;
    return r > 0.2 && (this.walled(x + r, z) || this.walled(x - r, z) || this.walled(x, z + r) || this.walled(x, z - r));
  }
  /** True if a footprint of radius r fits on open ground. */
  free(x: number, z: number, r: number, soft = true) {
    if (this.onRoad(x, z, Math.min(r, 0.6) + 0.25) || this.inBuilding(x, z, r)) return false;
    const y = this.c.ground(x, z);
    if (this.used.hits(x, z, r, y)) return false;
    if (soft && this.keepOut.hits(x, z, r, y)) return false;
    return this.dry(x, z);
  }
  dry(x: number, z: number) {
    if (!this.c.data.land.length) return true;
    const d = this.c.shoreDist(x, z, 10);
    if (d >= 10) return this.c.isLandFast(x, z);
    return d > insetAt(x, z) + 0.9 && this.c.isLand(x, z);
  }
  /** Independent footpath at (x, z), ignoring the sidewalks that run beside roads. */
  walkAt(x: number, z: number, m = 0): WalkEdge | null {
    for (const { w, i } of this.walks.cell(x, z)) { const p = w.pts; if (segDist(x, z, p[i], p[i + 2], p[i + 3], p[i + 5]) < w.width / 2 + m) return w; }
    return null;
  }
  /** Approximate height for collision and occupancy; generators resolve the exact surface lazily. */
  y(x: number, z: number) {
    const n = this.near(x, z);
    if (n && n.out < (n.lat > 0 ? n.e.walkL : n.e.walkR)) return n.y + KERB_HEIGHT;
    return this.c.ground(x, z);
  }

  /** Point `out` beyond the kerb. */
  beside(e: RoadEdge, s: number, side: 1 | -1, out: number, kerb = e.width / 2) {
    const f = frameAt(e.pts, e.cum, s), l = side * (kerb + out);
    return { x: f.x + f.dz * l, z: f.z - f.dx * l, y: f.y + KERB_HEIGHT, f };
  }
}

/** Heading from a point beside the road toward the centreline. */
export const towardRoad = (f: { dx: number; dz: number }, side: number) => headingOf(-f.dz * side, f.dx * side);
export const proj = (e: RoadEdge, x: number, z: number) => project(e.pts, e.cum, x, z);
export const frame = (e: RoadEdge, s: number) => frameAt(e.pts, e.cum, s);

export const isCore = (d: string) => d === 'marina-bay' || d === 'cbd';
export const usable = (c: City, e: RoadEdge) => e.kind !== 'service' && !e.inBuilding && !e.restricted && !c.innerEdges.has(e.id) && e.grade === 'ground';

/** Outline of the bay race circuit around Marina Bay, as [x, z] pairs. */
const CIRCUIT = [700, -742, 417, -757, 215, -929, 178, -806, 150, -690, 93, -400, 46, -216, 30, -153, 330, -140, 415, 41, 457, 131, 612, 232, 722, 48, 831, -124, 869, -290, 887, -733, 700, -742];
/** The bayside district around the circuit, where dressing is densest. */
export const inBay = (x: number, z: number) => x > -120 && x < 1020 && z > -1100 && z < 340;
/** Distance to the circuit centreline. */
export function circuitDist(x: number, z: number) {
  if (!inBay(x, z)) return Infinity;
  let d = Infinity;
  for (let i = 0; i + 3 < CIRCUIT.length; i += 2) d = Math.min(d, segDist(x, z, CIRCUIT[i], CIRCUIT[i + 1], CIRCUIT[i + 2], CIRCUIT[i + 3]));
  return d;
}
export const onCircuit = (e: RoadEdge) => { const i = (e.cum.length >> 1) * 3; return circuitDist(e.pts[i], e.pts[i + 2]) < 45; };

/** What each street around the circuit carries, read from street-level photographs. */
export interface StreetKit { median: 'rail' | 'pots' | 'none'; kerbRail: boolean; kerb: 'pots' | 'steel' | 'stone' | 'bollard' | 'none'; back: boolean }
const KITS: Record<string, StreetKit> = {
  'Esplanade Drive': { median: 'pots', kerbRail: false, kerb: 'none', back: false },
  'Fullerton Road': { median: 'rail', kerbRail: false, kerb: 'none', back: false },
  'Collyer Quay': { median: 'rail', kerbRail: false, kerb: 'none', back: false },
  'Bayfront Avenue': { median: 'none', kerbRail: false, kerb: 'none', back: false },
  'Bayfront Link': { median: 'none', kerbRail: false, kerb: 'none', back: false },
  'Nicoll Highway': { median: 'rail', kerbRail: false, kerb: 'steel', back: false },
  'Raffles Avenue': { median: 'rail', kerbRail: true, kerb: 'pots', back: true },
};
export const kitOf = (e: RoadEdge | null | undefined): StreetKit | undefined => (e?.name ? KITS[e.name] : undefined);

/** Timber boardwalk in front of The Shoppes. */
export const onBoardwalk = (x: number, z: number) => x > 440 && x < 665 && z > -262 && z < 80;
/** How lively the waterfront lighting is: dim under the southern towers, bright by Clifford Pier, the Fullerton and the Esplanade. */
export function shoreGlow(x: number, z: number) {
  if (x < 380 && z > 60) return 0.25;
  if ((x < 260 && z <= 60) || (z < -600 && x > 150 && x < 520)) return 1;
  return 0.65;
}
