// Diverging wall noses at branch splits. Each acts as one deflecting wedge with a single contact.
import type { Vec3, Wall } from './types';

const STEP = 1;
const MAX_LEN = 40;
/** Metres ahead of the tip over which a centred kart is eased aside. */
const TAPER = 3;

interface Station { x: number; y: number; z: number; tx: number; tz: number; sx: number; sz: number; half: number }

export interface Nose {
  tip: Vec3;
  /** Unit direction into the wedge, along travel. */
  dx: number;
  dz: number;
  /** Indices into the wall list. Arm 0 belongs to the preferred (lower-index) route. */
  walls: [number, number];
  paths: [number, number];
  /** Distance of the tip along each arm's path. */
  s: [number, number];
  /** Leading segments of each arm whose collision the nose provides. */
  segs: [number, number];
  stations: Station[];
}

function resample(pts: Vec3[]): Vec3[] {
  const out = [pts[0]];
  let acc = 0;
  for (let i = 0; i + 1 < pts.length && out.length <= MAX_LEN; i++) {
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z);
    while (l > 0 && out.length <= MAX_LEN && acc + l >= out.length * STEP) {
      const u = (out.length * STEP - acc) / l;
      out.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u });
    }
    acc += l;
  }
  return out;
}

type Cut = { lat: number; i: number; u: number };
/** Where a polyline crosses the cross-section through (cx, cz). */
function cross(pts: Vec3[], cx: number, cz: number, tx: number, tz: number, sx: number, sz: number): Cut | null {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const da = (a.x - cx) * tx + (a.z - cz) * tz, db = (b.x - cx) * tx + (b.z - cz) * tz;
    if (da <= 1e-6 && db > 0) {
      const u = Math.max(0, da / (da - db));
      return { lat: (a.x + (b.x - a.x) * u - cx) * sx + (a.z + (b.z - a.z) * u - cz) * sz, i, u };
    }
  }
  return null;
}

function split(w: Wall, c: Cut): number {
  const P = w.points[c.i], Q = w.points[c.i + 1];
  w.points.splice(c.i + 1, 0, { x: P.x + (Q.x - P.x) * c.u, y: P.y + (Q.y - P.y) * c.u, z: P.z + (Q.z - P.z) * c.u });
  return c.i + 1;
}

/** Find noses formed by two walls that start together. Splits those walls at the end of each nose. */
export function findNoses(walls: Wall[]): Nose[] {
  const out: Nose[] = [];
  const used = new Set<number>();
  const ok = (w: Wall) => w.side !== 0 && !w.invisible && !w.rideable && w.points.length >= 2;
  for (let ia = 0; ia < walls.length; ia++) {
    const A = walls[ia];
    if (!ok(A) || used.has(ia)) continue;
    for (let ib = ia + 1; ib < walls.length; ib++) {
      const B = walls[ib];
      if (!ok(B) || B.side === A.side || B.path === A.path || used.has(ib)) continue;
      const p = A.points[0], q = B.points[0];
      if (Math.hypot(p.x - q.x, p.z - q.z) > 1 || Math.abs(p.y - q.y) > 3) continue;
      const ids: [number, number] = A.path <= B.path ? [ia, ib] : [ib, ia];
      const W0 = walls[ids[0]], W1 = walls[ids[1]];
      const a = resample(W0.points), b = resample(W1.points);
      const n = Math.min(a.length, b.length);
      if (n < 5) continue;
      // A right-hand wall has its road on the left of travel.
      const sign = W0.side < 0 ? 1 : -1;
      const cx = (i: number) => (a[i].x + b[i].x) / 2, cz = (i: number) => (a[i].z + b[i].z) / 2;
      const st: Station[] = [];
      let cut0: Cut | null = null, cut1: Cut | null = null;
      for (let i = 0; i < n - 1; i++) {
        const i0 = Math.max(0, i - 3), i1 = Math.min(n - 1, i + 3);
        const l = Math.hypot(cx(i1) - cx(i0), cz(i1) - cz(i0)) || 1;
        const tx = (cx(i1) - cx(i0)) / l, tz = (cz(i1) - cz(i0)) / l;
        const sx = tz * sign, sz = -tx * sign;
        if (i === 0) { st.push({ x: p.x, y: p.y, z: p.z, tx, tz, sx, sz, half: 0 }); continue; }
        const c0 = cross(W0.points, cx(i), cz(i), tx, tz, sx, sz), c1 = cross(W1.points, cx(i), cz(i), tx, tz, sx, sz);
        if (!c0 || !c1) break;
        cut0 = c0; cut1 = c1;
        const m = (c0.lat + c1.lat) / 2, half = Math.max(0, (c0.lat - c1.lat) / 2);
        st.push({ x: cx(i) + sx * m, y: (a[i].y + b[i].y) / 2, z: cz(i) + sz * m, tx, tz, sx, sz, half });
        if (i > 5 && half > 3.5) break;
      }
      if (!cut0 || !cut1 || st.length < 3) continue;
      out.push({ tip: { x: p.x, y: p.y, z: p.z }, dx: st[0].tx, dz: st[0].tz, walls: ids, paths: [W0.path, W1.path], s: [W0.s0, W1.s0], segs: [split(W0, cut0), split(W1, cut1)], stations: st });
      used.add(ia); used.add(ib);
      break;
    }
  }
  return out;
}

export interface NoseHit { nx: number; nz: number; depth: number; x: number; z: number; arm: number }

/** The one contact against a nose. It always pushes across the wedge toward one route. */
export function noseContact(N: Nose, x: number, y: number, z: number, r: number, o: NoseHit): boolean {
  const S = N.stations, last = S.length - 1;
  let k = 0, bd = Infinity;
  for (let i = 0; i <= last; i++) {
    const d = (x - S[i].x) ** 2 + (z - S[i].z) ** 2;
    if (d < bd) { bd = d; k = i; }
  }
  const m = S[k];
  if (y < m.y - 2.5 || y > m.y + 8) return false;
  const u = (x - m.x) * m.tx + (z - m.z) * m.tz;
  let w = (x - m.x) * m.sx + (z - m.z) * m.sz, half = m.half;
  if (k === 0 && u < 0) {
    if (u < -TAPER) return false;
    half = (r * u) / TAPER;
  } else if (k === last && u > 0.2) return false;
  else {
    const j = S[Math.max(0, Math.min(last, k + (u > 0 ? 1 : -1)))];
    if (j !== m) {
      const f = Math.min(1, Math.abs(u) / Math.max(0.2, Math.hypot(j.x - m.x, j.z - m.z)));
      half += (j.half - half) * f;
      w -= ((j.x - m.x) * m.sx + (j.z - m.z) * m.sz) * f;
    }
  }
  const sg = w >= 0 ? 1 : -1;
  const depth = half + r - w * sg;
  if (depth <= 0) return false;
  o.nx = m.sx * sg; o.nz = m.sz * sg; o.depth = depth; o.arm = sg > 0 ? 0 : 1;
  o.x = x + o.nx * (depth - r); o.z = z + o.nz * (depth - r);
  return true;
}
