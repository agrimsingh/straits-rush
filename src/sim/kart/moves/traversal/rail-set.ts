import type { RailHit, Vec3 } from '../../types';

export interface RailInput {
  id: number;
  /** Polyline of the riding surface (where the kart's wheels sit). */
  points: readonly Vec3[];
  /** Join the last point back to the first. */
  closed?: boolean;
}

/** RailHit plus a flag the traversal move uses to loop closed rails. */
export interface RailSetHit extends RailHit {
  closed: boolean;
}

export interface RailSet {
  /** Nearest point on any rail within maxDist (3D metres), else null. Returns a fresh object. */
  nearestRail(x: number, y: number, z: number, maxDist: number): RailSetHit | null;
  /** Point at distance s, clamped to the ends (wrapped on closed rails). Null for unknown ids. */
  railAt(id: number, s: number): RailSetHit | null;
  /** Total 3D length of a rail, 0 if unknown. */
  length(id: number): number;
  ids: number[];
}

interface Rail {
  id: number;
  closed: boolean;
  px: number[];
  py: number[];
  pz: number[];
  /** Cumulative arc length at each point. */
  acc: number[];
  /** Per-segment unit directions. */
  seg: Vec3[];
  /** Smoothed tangents at the start and end of each segment. */
  t0: Vec3[];
  t1: Vec3[];
  length: number;
}

const CELL = 16;
const SMOOTH_COS = Math.cos((40 * Math.PI) / 180);

function unit(x: number, y: number, z: number): Vec3 {
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
}

function joint(a: Vec3 | undefined, b: Vec3): Vec3 {
  if (!a || a.x * b.x + a.y * b.y + a.z * b.z < SMOOTH_COS) return b;
  return unit(a.x + b.x, a.y + b.y, a.z + b.z);
}

function build(input: RailInput): Rail | null {
  const r: Rail = { id: input.id, closed: !!input.closed, px: [], py: [], pz: [], acc: [], seg: [], t0: [], t1: [], length: 0 };
  const add = (p: Vec3) => {
    const n = r.px.length;
    if (n === 0) r.acc.push(0);
    else {
      const dx = p.x - r.px[n - 1];
      const dy = p.y - r.py[n - 1];
      const dz = p.z - r.pz[n - 1];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-6) return;
      r.length += l;
      r.acc.push(r.length);
      r.seg.push({ x: dx / l, y: dy / l, z: dz / l });
    }
    r.px.push(p.x);
    r.py.push(p.y);
    r.pz.push(p.z);
  };
  for (const p of input.points) add(p);
  if (r.closed && r.px.length > 2) add({ x: r.px[0], y: r.py[0], z: r.pz[0] });
  const m = r.seg.length;
  if (m === 0) return null;
  for (let i = 0; i < m; i++) {
    const prev = i > 0 ? r.seg[i - 1] : r.closed ? r.seg[m - 1] : undefined;
    const next = i < m - 1 ? r.seg[i + 1] : r.closed ? r.seg[0] : undefined;
    r.t0.push(joint(prev, r.seg[i]));
    r.t1.push(joint(next, r.seg[i]));
  }
  return r;
}

function hit(r: Rail, i: number, u: number): RailSetHit {
  const a = r.t0[i];
  const b = r.t1[i];
  const l = r.acc[i + 1] - r.acc[i];
  return {
    id: r.id,
    s: r.acc[i] + l * u,
    length: r.length,
    pos: {
      x: r.px[i] + (r.px[i + 1] - r.px[i]) * u,
      y: r.py[i] + (r.py[i + 1] - r.py[i]) * u,
      z: r.pz[i] + (r.pz[i + 1] - r.pz[i]) * u,
    },
    dir: unit(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u),
    closed: r.closed,
  };
}

const cellKey = (cx: number, cz: number) => cx * 100003 + cz;

/**
 * Build rail queries from polylines. Attach the result to a KartWorld:
 *   const rails = makeRailSet(layout.rails);
 *   world.nearestRail = rails.nearestRail; world.railAt = rails.railAt;
 * Sample curves densely (every 2-4 m) since positions follow the straight segments.
 */
export function makeRailSet(input: readonly RailInput[]): RailSet {
  const rails = new Map<number, Rail>();
  const grid = new Map<number, { r: Rail; i: number }[]>();
  const all: { r: Rail; i: number }[] = [];
  for (const inp of input) {
    const r = build(inp);
    if (!r) continue;
    rails.set(r.id, r);
    for (let i = 0; i < r.seg.length; i++) {
      const e = { r, i };
      all.push(e);
      const x0 = Math.floor(Math.min(r.px[i], r.px[i + 1]) / CELL);
      const x1 = Math.floor(Math.max(r.px[i], r.px[i + 1]) / CELL);
      const z0 = Math.floor(Math.min(r.pz[i], r.pz[i + 1]) / CELL);
      const z1 = Math.floor(Math.max(r.pz[i], r.pz[i + 1]) / CELL);
      for (let cx = x0; cx <= x1; cx++)
        for (let cz = z0; cz <= z1; cz++) {
          const key = cellKey(cx, cz);
          const list = grid.get(key);
          if (list) list.push(e);
          else grid.set(key, [e]);
        }
    }
  }

  return {
    ids: [...rails.keys()],
    length: (id) => rails.get(id)?.length ?? 0,
    railAt(id, s) {
      const r = rails.get(id);
      if (!r) return null;
      s = r.closed ? ((s % r.length) + r.length) % r.length : Math.max(0, Math.min(r.length, s));
      let lo = 0;
      let hi = r.seg.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (r.acc[mid] <= s) lo = mid;
        else hi = mid - 1;
      }
      return hit(r, lo, (s - r.acc[lo]) / (r.acc[lo + 1] - r.acc[lo]));
    },
    nearestRail(x, y, z, maxDist) {
      let best = maxDist * maxDist;
      let found: Rail | null = null;
      let fi = 0;
      let fu = 0;
      const test = (e: { r: Rail; i: number }) => {
        const { r, i } = e;
        const d = r.seg[i];
        const l = r.acc[i + 1] - r.acc[i];
        const ox = x - r.px[i];
        const oy = y - r.py[i];
        const oz = z - r.pz[i];
        const along = Math.max(0, Math.min(l, ox * d.x + oy * d.y + oz * d.z));
        const qx = ox - d.x * along;
        const qy = oy - d.y * along;
        const qz = oz - d.z * along;
        const d2 = qx * qx + qy * qy + qz * qz;
        if (d2 < best || (d2 === best && !found)) {
          best = d2;
          found = r;
          fi = i;
          fu = along / l;
        }
      };
      const x0 = Math.floor((x - maxDist) / CELL);
      const x1 = Math.floor((x + maxDist) / CELL);
      const z0 = Math.floor((z - maxDist) / CELL);
      const z1 = Math.floor((z + maxDist) / CELL);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > grid.size) all.forEach(test);
      else
        for (let cx = x0; cx <= x1; cx++)
          for (let cz = z0; cz <= z1; cz++) {
            const list = grid.get(cellKey(cx, cz));
            if (list) for (const e of list) test(e);
          }
      return found ? hit(found, fi, fu) : null;
    },
  };
}
