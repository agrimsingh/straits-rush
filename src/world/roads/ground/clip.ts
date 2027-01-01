import { signedArea } from '../kit/geom';
import type { Flat2, Poly, Rect } from '../kit/types';

/** Directed edge, stored top (z0) to bottom (z1). `dw` is the winding step when crossing left to right. */
export interface Edge { x0: number; z0: number; x1: number; z1: number; k: number; dw: number; g: number; side: number }

/** Trapezoid between z0 and z1. l/r are x at z0; l1/r1 are x at z1. */
export interface Trap { z0: number; z1: number; l0: number; r0: number; l1: number; r1: number; le: Edge | null; re: Edge | null }

export const xAt = (e: Edge, z: number) => (z <= e.z0 ? e.x0 : z >= e.z1 ? e.x1 : e.x0 + (z - e.z0) * e.k);

/** Add a closed ring to an edge list. `hole` subtracts from the filled area. `tag` is kept in `side`. */
export function addRing(out: Edge[], ring: Flat2, sign = 1, g = 0, tag = 0) {
  const a = signedArea(ring);
  if (Math.abs(a) < 1e-6) return;
  // Normalise so that a positive ring adds +1 on entry from the left.
  const s = (a > 0 ? 1 : -1) * sign;
  const n = ring.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    let ax = ring[i], az = ring[i + 1], bx = ring[j], bz = ring[j + 1];
    if (az === bz) continue;
    // positive shoelace ring runs upward (dz<0) on its left side
    let dw = s;
    if (bz > az) dw = -s; else { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; }
    out.push({ x0: ax, z0: az, x1: bx, z1: bz, k: (bx - ax) / (bz - az), dw, g, side: tag });
  }
}
export function addPoly(out: Edge[], p: Poly, g = 0, tag = 0) {
  addRing(out, p.ring, 1, g, tag);
  for (const h of p.holes) addRing(out, h, -1, g, tag);
}


/** Edges overlapping a rect's z-span, with those wholly to the right dropped. */
export function gather(edges: Edge[], r: Rect, into: Edge[] = []): Edge[] {
  for (const e of edges) {
    if (e.z1 <= r.minZ || e.z0 >= r.maxZ) continue;
    if (Math.min(e.x0, e.x1) >= r.maxX) continue;
    into.push(e);
  }
  return into;
}

interface Seg { e: Edge; lo: number; hi: number }

/**
 * Exact trapezoidal decomposition of (union of group 0) minus (union of group 1) inside `r`.
 * `edges` must contain every edge crossing the z-span whose x reaches left of r.maxX.
 * With `both`, group 2 must also cover the point.
 */
export function decompose(edges: Edge[], r: Rect, out: Trap[] = [], both = false): Trap[] {
  const w = [0, 0, both ? 0 : 1];
  const filled = () => w[0] > 0 && w[1] <= 0 && w[2] > 0;
  const { minX, maxX, minZ, maxZ } = r;
  const local: Edge[] = [], left: Edge[] = [];
  for (const e of edges) {
    if (e.z1 <= minZ || e.z0 >= maxZ) continue;
    const za = Math.max(e.z0, minZ), zb = Math.min(e.z1, maxZ);
    const xa = xAt(e, za), xb = xAt(e, zb);
    const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
    if (lo >= maxX) continue;
    if (hi <= minX) left.push(e); else local.push(e);
  }
  let split = local.length > 0;
  if (!split) for (const e of left) if (e.z0 > minZ || e.z1 < maxZ) { split = true; break; }
  if (!split) {
    const zm = (minZ + maxZ) / 2;
    for (const e of left) if (e.z0 <= zm && e.z1 > zm) w[e.g] += e.dw;
    if (filled()) out.push({ z0: minZ, z1: maxZ, l0: minX, r0: maxX, l1: minX, r1: maxX, le: null, re: null });
    return out;
  }
  const zs: number[] = [minZ, maxZ];
  for (const e of left) { if (e.z0 > minZ) zs.push(e.z0); if (e.z1 < maxZ) zs.push(e.z1); }
  const n = local.length;
  for (let i = 0; i < n; i++) {
    const e = local[i];
    if (e.z0 > minZ) zs.push(e.z0);
    if (e.z1 < maxZ) zs.push(e.z1);
    if (e.k !== 0) {
      const zc = e.z0 + (minX - e.x0) / e.k; if (zc > minZ && zc < maxZ && zc > e.z0 && zc < e.z1) zs.push(zc);
      const zd = e.z0 + (maxX - e.x0) / e.k; if (zd > minZ && zd < maxZ && zd > e.z0 && zd < e.z1) zs.push(zd);
    }
  }
  // mutual crossings
  const segs: Seg[] = local.map((e) => {
    const a = xAt(e, Math.max(e.z0, minZ)), b = xAt(e, Math.min(e.z1, maxZ));
    return { e, lo: Math.min(a, b), hi: Math.max(a, b) };
  }).sort((a, b) => a.lo - b.lo);
  for (let i = 0; i < n; i++) {
    const A = segs[i], a = A.e;
    for (let j = i + 1; j < n && segs[j].lo < A.hi; j++) {
      const b = segs[j].e;
      const za = Math.max(a.z0, b.z0, minZ), zb = Math.min(a.z1, b.z1, maxZ);
      if (zb <= za) continue;
      const d0 = xAt(a, za) - xAt(b, za), d1 = xAt(a, zb) - xAt(b, zb);
      if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) zs.push(za + ((zb - za) * d0) / (d0 - d1));
    }
  }
  zs.sort((a, b) => a - b);

  // active-edge sweep
  const byZ = local.slice().sort((a, b) => a.z0 - b.z0);
  const leftZ = left.sort((a, b) => a.z0 - b.z0);
  let act: Edge[] = [], actL: Edge[] = [], ip = 0, il = 0;
  const xs = new Float64Array(n), idx: number[] = [];
  const cmp = (a: number, b: number) => xs[a] - xs[b];
  let open: Trap[] = [];
  const EPS = 1e-7;
  let z0 = zs[0];
  for (let zi = 1; zi < zs.length; zi++) {
    let z1 = zs[zi];
    if (z1 - z0 < EPS) { if (zi < zs.length - 1) continue; }
    if (zi < zs.length - 1 && maxZ - z1 < EPS) z1 = maxZ;
    if (z1 <= z0) continue;
    const zm = (z0 + z1) / 2;
    while (ip < n && byZ[ip].z0 <= zm) act.push(byZ[ip++]);
    while (il < leftZ.length && leftZ[il].z0 <= zm) actL.push(leftZ[il++]);
    w[0] = w[1] = 0; w[2] = both ? 0 : 1;
    actL = actL.filter((e) => e.z1 > zm);
    for (const e of actL) w[e.g] += e.dw;
    act = act.filter((e) => e.z1 > zm);
    idx.length = act.length;
    for (let i = 0; i < act.length; i++) { xs[i] = xAt(act[i], zm); idx[i] = i; }
    idx.sort(cmp);
    let on = false, started = false, le: Edge | null = null, lx = minX;
    const next: Trap[] = [];
    const span = (re: Edge | null, rx: number) => {
      if (rx - lx < 1e-9) return;
      const cl = (e: Edge | null, z: number, d: number) => (e ? Math.min(maxX, Math.max(minX, xAt(e, z))) : d);
      const t: Trap = { z0, z1, l0: cl(le, z0, minX), l1: cl(le, z1, minX), r0: cl(re, z0, maxX), r1: cl(re, z1, maxX), le, re };
      if (t.r0 < t.l0) t.r0 = t.l0 = (t.r0 + t.l0) / 2;
      if (t.r1 < t.l1) t.r1 = t.l1 = (t.r1 + t.l1) / 2;
      // merge with the span directly above when both sides continue
      const prev = open.find((o) => o.le === le && o.re === re && Math.abs(o.l1 - t.l0) < 1e-6 && Math.abs(o.r1 - t.r0) < 1e-6);
      if (prev) { prev.z1 = z1; prev.l1 = t.l1; prev.r1 = t.r1; next.push(prev); } else { out.push(t); next.push(t); }
    };
    for (const i of idx) {
      const x = xs[i], e = act[i];
      if (!started && x > minX) { started = true; on = filled(); le = null; lx = minX; }
      if (x >= maxX) break;
      w[e.g] += e.dw;
      if (!started) continue;
      const now = filled();
      if (now && !on) { le = e; lx = x; } else if (!now && on) span(e, x);
      on = now;
    }
    if (!started) { on = filled(); le = null; lx = minX; }
    if (on) span(null, maxX);
    open = next;
    z0 = z1;
  }
  return out;
}

export const trapArea = (t: Trap) => ((t.r0 - t.l0 + t.r1 - t.l1) / 2) * (t.z1 - t.z0);

/** Corridor around a polyline as overlapping quads; round joins add small fans. */
export function corridorRings(path: Flat2, hw: number, round = true): Flat2[] {
  const out: Flat2[] = [];
  const n = path.length / 2;
  for (let i = 0; i + 1 < n; i++) {
    const ax = path[i * 2], az = path[i * 2 + 1], bx = path[i * 2 + 2], bz = path[i * 2 + 3];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const nx = (-(bz - az) / L) * hw, nz = ((bx - ax) / L) * hw;
    out.push([ax + nx, az + nz, bx + nx, bz + nz, bx - nx, bz - nz, ax - nx, az - nz]);
  }
  if (round) {
    const k = hw > 6 ? 16 : 10;
    for (let i = 0; i < n; i++) {
      const c: number[] = [];
      for (let j = 0; j < k; j++) { const a = (j / k) * Math.PI * 2 + 0.1; c.push(path[i * 2] + Math.cos(a) * hw, path[i * 2 + 1] + Math.sin(a) * hw); }
      out.push(c);
    }
  }
  return out;
}

/** Strip outline around an open polyline with mitred joins. */
export function stripRing(path: Flat2, hl: number, hr = hl): Flat2 {
  const n = path.length / 2, L: number[] = [], R: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let d0x = path[i * 2] - path[a * 2], d0z = path[i * 2 + 1] - path[a * 2 + 1];
    let d1x = path[b * 2] - path[i * 2], d1z = path[b * 2 + 1] - path[i * 2 + 1];
    const l0 = Math.hypot(d0x, d0z), l1 = Math.hypot(d1x, d1z);
    if (l0 > 0) { d0x /= l0; d0z /= l0; } else { d0x = d1x / l1; d0z = d1z / l1; }
    if (l1 > 0) { d1x /= l1; d1z /= l1; } else { d1x = d0x; d1z = d0z; }
    let tx = d0x + d1x, tz = d0z + d1z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const m = 1 / Math.max(0.5, tx * d0x + tz * d0z);
    L.push(path[i * 2] + tz * hl * m, path[i * 2 + 1] - tx * hl * m);
    R.push(path[i * 2] - tz * hr * m, path[i * 2 + 1] + tx * hr * m);
  }
  for (let i = R.length - 2; i >= 0; i -= 2) L.push(R[i], R[i + 1]);
  return L;
}
