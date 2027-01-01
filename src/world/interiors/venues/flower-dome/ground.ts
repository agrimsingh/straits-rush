import { contours, relax } from './contour';
import { cell, G, type Field } from './field';
import { doorAt, doorO, doorT, F0 } from './frame';
import { Geo } from './geo';
import { CENTRE, CENTRE_R, hallH, hallTop, isArrival, isCafe, isHall, leafyAt, TERRACES, Zone } from './layout';
import type { World } from './scene';
import { M } from './shaders';
import { clamp, fbm2, hash2, lin, segD2, type P2, type V3 } from './util';

/** Begonia colours after the 2018 "Begonia Brilliance" display; the last entries serve other gardens. */
export const BLOOMS: V3[] = [0xf0100c, 0xff6000, 0xffbc00, 0xee4a80, 0xc82860, 0x8a60c0, 0x6078c8, 0xe8e2d6, 0xf09078].map((h) => lin(h, 1.25));
/** The same colours, held back for small clusters among foliage. */
export const SOFT: V3[] = BLOOMS.map(([r, g, b]) => [r * 0.4 + 0.05, g * 0.4 + 0.05, b * 0.4 + 0.05]);
const SHOW = [0, 1, 2, 0, 3, 7, 1, 4, 2, 1, 0, 3];
export const leafyBed = (x: number, z: number) => leafyAt(x, z) > 0.5;
/** Soft pink and white planting at the foot of the western wall. */
export const wallBed = (x: number, z: number) => Math.hypot(x + 78, z + 46) < 7;
/** Blocks of colour across the field. */
export function bloomAt(x: number, z: number) {
  if (wallBed(x, z)) return [3, 7, 8, 7][Math.floor(hash2(Math.floor(x / 1.1), Math.floor(z / 1.1)) * 4)];
  if (leafyBed(x, z)) return [0, 3, 4, 7][Math.floor(hash2(Math.floor(x / 1.3), Math.floor(z / 1.3)) * 4)];
  const a = Math.atan2(z - CENTRE[1], x - CENTRE[0]), d = Math.hypot(x - CENTRE[0], z - CENTRE[1]);
  const v = d / 2.4 + a * 2.6 + fbm2(x * 0.2, z * 0.2) * 3;
  return SHOW[((Math.floor(v) % SHOW.length) + SHOW.length) % SHOW.length];
}

const SOIL: [number, V3, number][] = [
  [M.Bed, [1, 1, 1], 200], [M.Bed, [1, 1, 1], 0], [M.Gravel, lin(0xb08a62), 0], [M.Gravel, lin(0x8a5a40), 0], [M.Gravel, lin(0x6e6454), 0],
  [M.Bed, [1, 1, 1], 0], [M.Bed, [1, 1, 1], 0], [M.Gravel, lin(0x7e7464), 0], [M.Gravel, lin(0x8a7458), 0], [M.Plain, lin(0x20282a), 0],
];
const GREEN_BED: [number, V3, number] = [M.Bed, [1, 1, 1], 0];
const soilAt = (zn: number, x: number, z: number): [number, V3, number] => (zn !== Zone.Field ? SOIL[zn] : isArrival(x, z) ? GREEN_BED : leafyBed(x, z) || wallBed(x, z) ? GREEN_BED : [M.Bed, BLOOMS[bloomAt(x, z)], 255]);
/** Wall style per zone: [material, colour, coping]. */
const PLUM: [number, V3, V3] = [M.Panel, lin(0x644656), lin(0x5a3e4c)], RED: [number, V3, V3] = [M.Grille, lin(0xa04a34), lin(0x4a4440)];
const WALL: [number, V3, V3][] = [
  [M.Metal, lin(0x3e342c), lin(0x3e342c)], PLUM, PLUM, RED, RED, RED,
  [M.Panel, lin(0x8a4a36), lin(0x5a4a42)], [M.Stone, lin(0x9a8c78), lin(0xa89a84)], [M.Slats, lin(0x4a3a30), lin(0x5a4636)], [M.Plain, lin(0x3a3c3e), lin(0x4a4c4e)],
];
export const isHallWall = (x: number, z: number, rise: number) => rise > 3 && isHall(x, z);

/** Stretch of the arrival promenade lined with seating. */
export const isLedge = (p: { x: number; z: number; nz: number; zone: number }) => p.zone === Zone.Field && p.nz > 0.5 && p.x > -21 && p.x < -12 && p.z > -24 && p.z < -14;

export interface Edge { pts: { x: number; z: number; nx: number; nz: number; lo: number; hi: number; zone: number }[]; path: boolean }

function nearest(r: P2[], x: number, z: number): P2 {
  let best = 1e18, o: P2 = [x, z];
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i], d = segD2(x, z, a[0], a[1], b[0], b[1]);
    if (d < best) { best = d; const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)); o = [a[0] + dx * t, a[1] + dz * t]; }
  }
  return o;
}
const grad = (f: Field, x: number, z: number): P2 => { const e = 0.3, gx = f.d(x + e, z) - f.d(x - e, z), gz = f.d(x, z + e) - f.d(x, z - e), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };

/** With `far`, writes a coarse copy of the same surfaces into that mesh. */
export function* buildGround(f: Field, W: World, step: number, far?: Geo, known?: Edge[]): Generator<void, Edge[]> {
  const g = far ?? W.ground, h = far ?? W.hard, { nx, nz } = G;
  const X = (i: number) => G.x0 + i * G.s, Z = (j: number) => G.z0 + j * G.s;
  const inDoor = (x: number, z: number) => doorO(x, z) > -7.5 && Math.abs(doorT(x, z)) < 5.2;

  // Smoothed bed heights that stay within one level.
  const sm = new Float32Array(f.bedY);
  for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const k = j * nx + i; let s = 0, n = 0;
    for (const o of [0, 1, -1, nx, -nx]) if (f.terrace[k + o] === f.terrace[k] && f.walk[k + o] > 0) { s += f.bedY[k + o]; n++; }
    if (n) sm[k] = s / n;
  }
  yield;

  // ---- paving ----
  const vid = new Int32Array(nx * nz).fill(-1);
  const pv = (i: number, j: number) => {
    const k = j * nx + i; if (vid[k] >= 0) return vid[k];
    let x = X(i), z = Z(j); const d = f.walk[k];
    if (d > 0.15 && !far) { const [gx, gz] = grad(f, x, z); x -= gx * (d - 0.15); z -= gz * (d - 0.15); }
    const y = f.y(x, z) - (far ? 0.05 : 0);
    // Vertex occlusion carries the distance to the edge for grime and wear.
    g.set(lin(0x8a8680), M.Pave, 30, 0, x > -44 && z > -34 && z < -12 ? 1 : 0); g.ao = clamp(-d / 3);
    return (vid[k] = g.v(x, y, z, 0, 1, 0, x, z));
  };
  for (let j = 0; j < nz - step; j += step) {
    if (j % 40 === 0) yield;
    for (let i = 0; i < nx - step; i += step) {
      let any = false;
      for (let b = 0; b <= step && !any; b++) for (let a = 0; a <= step; a++) if (f.walk[(j + b) * nx + i + a] < 0) { any = true; break; }
      if (!any) continue;
      if (doorO(X(i), Z(j)) > (far ? -10 : -6.6) && Math.abs(doorT(X(i), Z(j))) < (far ? 10 : 7)) continue;
      if (step === 2 && Math.abs(f.walk[(j + 1) * nx + i + 1]) < 1.6) { for (let q = 0; q < 4; q++) { const a = i + (q & 1), c = j + (q >> 1); g.quad(pv(a, c), pv(a, c + 1), pv(a + 1, c + 1), pv(a + 1, c)); } continue; }
      g.quad(pv(i, j), pv(i, j + step), pv(i + step, j + step), pv(i + step, j));
    }
  }

  // Straight threshold over the seam with the vestibule floor.
  const th = (o: number, t: number) => { const [x, z] = doorAt(o, t); return g.v(x, F0 + 0.006, z, 0, 1, 0, x, z); };
  g.set(lin(0x8a8680), M.Pave, 30); g.ao = 0.6;
  g.quad(th(-7.5, -4.8), th(-5.4, -4.8), th(-5.4, 4.8), th(-7.5, 4.8));
  g.set(lin(0x3a3a3a), M.Metal, 60); g.ao = 1;
  const th2 = (o: number, t: number) => { const [x, z] = doorAt(o, t); return g.v(x, F0 + 0.012, z, 0, 1, 0, x, z); };
  g.quad(th2(-5.5, -4.8), th2(-5.35, -4.8), th2(-5.35, 4.8), th2(-5.5, 4.8));
  // ---- beds, one sheet per level ----
  for (let lv = -1; lv < TERRACES.length; lv++) {
    vid.fill(-1);
    const bv = (i: number, j: number, src: number) => {
      const k = j * nx + i; if (vid[k] >= 0) return vid[k];
      let x = X(i), z = Z(j), s = k;
      if (f.terrace[k] !== lv) { s = src; [x, z] = nearest(TERRACES[lv >= 0 ? lv : f.terrace[k]].ring, x, z); const qx = X(s % nx) - x, qz = Z((s / nx) | 0) - z, l = Math.hypot(qx, qz) || 1; if (lv >= 0) { x += (qx / l) * 0.15; z += (qz / l) * 0.15; } }
      const d = f.d(x, z);
      if (d < 0.12 && !far) { const [gx, gz] = grad(f, x, z); x += gx * (0.12 - d); z += gz * (0.12 - d); const k2 = cell(x + gx * 0.5, z + gz * 0.5); if (f.terrace[k2] === lv) s = k2; }
      const [m, c, vr] = soilAt(f.zone[s], x, z);
      g.set(c, m, 0, 0, vr);
      const ii = s % nx, jj = (s / nx) | 0, y = sm[s];
      const at = (a: number, b: number) => { const q = clamp(b, 0, nz - 1) * nx + clamp(a, 0, nx - 1); return f.terrace[q] === lv && f.walk[q] > 0 ? sm[q] : y; };
      const dx = at(ii + 2, jj) - at(ii - 2, jj), dz = at(ii, jj + 2) - at(ii, jj - 2), l = Math.hypot(dx, 2, dz);
      return (vid[k] = g.v(x, y, z, -dx / l, 2 / l, -dz / l, x, z));
    };
    const st = step;
    // Vertices pushed off a narrow path can stretch a triangle across it.
    const bq = (a: number, b: number, c: number, d: number) => {
      if (far) { g.quad(a, b, c, d); return; }
      const P = g.p.a;
      for (const [i, j, k] of [[a, b, c], [a, c, d]]) {
        let spill = f.d((P[i * 3] + P[j * 3] + P[k * 3]) / 3, (P[i * 3 + 2] + P[j * 3 + 2] + P[k * 3 + 2]) / 3) < -0.04;
        for (const [u, v] of [[i, j], [j, k], [k, i]]) {
          const L = Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 2] - P[v * 3 + 2]);
          if (L > 1.2) for (let t = 0.25; t < 1; t += 0.25) if (f.d(P[u * 3] + (P[v * 3] - P[u * 3]) * t, P[u * 3 + 2] + (P[v * 3 + 2] - P[u * 3 + 2]) * t) < -0.4) spill = true;
        }
        if (!spill) g.tri(i, j, k);
      }
    };
    for (let j = 0; j < nz - st; j += st) {
      if (j % 60 === 0) yield;
      for (let i = 0; i < nx - st; i += st) {
        const k = j * nx + i;
        if (f.edge[k] > (lv < 0 ? 4.5 : 3)) continue;
        let src = -1, bed = false;
        for (let b = 0; b <= st; b++) for (let a = 0; a <= st; a++) { const q = k + b * nx + a; if (f.terrace[q] === lv) { if (src < 0 || f.walk[q] > f.walk[src]) src = q; if (f.walk[q] > 0) bed = true; } }
        if (src < 0 || !bed) continue;
        // Coarse cells would spill across the entrance floor.
        if (far && doorO(X(i + 3), Z(j + 3)) > -12 && Math.abs(doorT(X(i + 3), Z(j + 3))) < 11) continue;
        if (lv < 0 && f.roof[k] < 0.3 && f.edge[k] > 2) continue;
        if (st === 2 && (f.walk[src] < 1.6 || f.terrace[k] !== lv || f.terrace[k + 2] !== lv || f.terrace[k + 2 * nx] !== lv || f.terrace[k + 2 * nx + 2] !== lv || f.walk[k] < 1 || f.walk[k + 2 * nx + 2] < 1)) {
          for (let q = 0; q < 4; q++) { const a = i + (q & 1), c = j + (q >> 1); bq(bv(a, c, src), bv(a, c + 1, src), bv(a + 1, c + 1, src), bv(a + 1, c, src)); }
          continue;
        }
        bq(bv(i, j, src), bv(i, j + st, src), bv(i + st, j + st, src), bv(i + st, j, src));
      }
    }
  }

  // ---- edges ----
  const edges: Edge[] = known ? [...known] : [];
  const bedNear = (x: number, z: number) => sm[cell(x, z)];
  const cs = known ? [] : contours(f.walk); yield;
  for (const c of cs) {
    const line = relax(c, 0.8);
    const pts = line.map(([x, z]) => {
      const [gx, gz] = grad(f, x, z);
      return { x, z, nx: gx, nz: gz, lo: f.y(x - gx * 0.3, z - gz * 0.3), hi: bedNear(x + gx * 0.6, z + gz * 0.6), zone: f.zoneAt(x + gx * 0.8, z + gz * 0.8) as number };
    });
    // Relax heights along the edge.
    for (let it = 0; it < 2; it++) for (let i = 1; i < pts.length - 1; i++) if (Math.abs(pts[i - 1].hi - pts[i + 1].hi) < 0.8) pts[i].hi = (pts[i - 1].hi + pts[i].hi * 2 + pts[i + 1].hi) / 4;
    edges.push({ pts, path: true });
    yield;
  }
  yield;
  if (!known) TERRACES.forEach((t, lv) => {
    const r = t.ring; let cur: Edge['pts'] = [];
    const flush = () => { if (cur.length > 2) edges.push({ pts: cur, path: false }); cur = []; };
    for (let i = 0; i <= r.length; i++) {
      const p = r[i % r.length], a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      let ox = -tz, oz = tx; // inward
      if (f.terrace[cell(p[0] + ox, p[1] + oz)] !== lv) { ox = -ox; oz = -oz; }
      const ok = f.d(p[0], p[1]) > 0.3 && f.inside(p[0], p[1]) < 1.5;
      if (!ok) { flush(); continue; }
      cur.push({ x: p[0], z: p[1], nx: ox, nz: oz, lo: bedNear(p[0] - ox, p[1] - oz) - 0.1, hi: bedNear(p[0] + ox, p[1] + oz), zone: f.zoneAt(p[0] + ox, p[1] + oz) });
    }
    flush();
  });
  if (!known) for (const e of edges) if (!e.path) for (let it = 0; it < 6; it++) { const c = e.pts.map((p) => p.hi); for (let i = 1; i < c.length - 1; i++) e.pts[i].hi = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4; }

  // ---- walls ----
  const every = far ? 3 : 1;
  for (const e of edges) {
    let u = 0;
    for (let i = 0; i < e.pts.length - 1; i += every) {
      const A = e.pts[i], B = e.pts[Math.min(i + every, e.pts.length - 1)], L = Math.hypot(B.x - A.x, B.z - A.z), u1 = u + L;
      if (inDoor(A.x, A.z) || inDoor(B.x, B.z)) { u = u1; continue; }
      const centre = Math.hypot(A.x - CENTRE[0], A.z - CENTRE[1]) < CENTRE_R + 0.5;
      const rise = (A.hi - A.lo + B.hi - B.lo) / 2;
      let [m, c, cap] = WALL[A.zone];
      if (A.zone === Zone.Field && isArrival(A.x, A.z)) [m, c, cap] = [M.Slats, lin(0x4a3c32), lin(0x8a6444)];
      if (centre) [m, c, cap] = [M.Wood, lin(0x6a4a34), lin(0x7a5a40)];
      const drop = rise < -0.25, tall = rise > 1.5;
      if (drop) [m, c, cap] = [M.Panel, lin(0x5a4a44), lin(0x8a6a4a)];
      else if (tall && m === M.Grille) [m, c, cap] = [M.Panel, lin(0x9a4a36), lin(0x8a4232)];
      const P = (q: typeof A, o: number, y: number): V3 => [q.x + q.nx * o, y, q.z + q.nz * o];
      // Quad facing outward (-n) unless flipped.
      const strip = (o0: number, ya0: number, yb0: number, o1: number, ya1: number, yb1: number, n: V3, nb: V3, ao0 = 1, ao1 = 1, v0 = ya0, v1 = ya1) => {
        const pa = P(A, o0, ya0), pb = P(B, o0, yb0), pd = P(A, o1, ya1);
        const a = h.V(pa, n, u, v0, ao0), b = h.V(pb, nb, u1, v0 + (yb0 - ya0), ao0), cc = h.V(P(B, o1, yb1), nb, u1, v1 + (yb1 - ya1), ao1), d = h.V(pd, n, u, v1, ao1);
        const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], e2 = [pd[0] - pa[0], pd[1] - pa[1], pd[2] - pa[2]];
        const cr = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
        if (cr >= 0) h.quad(a, b, cc, d); else h.quad(a, d, cc, b);
      };
      const na: V3 = [-A.nx, 0, -A.nz], nb: V3 = [-B.nx, 0, -B.nz], ia: V3 = [A.nx, 0, A.nz], ib: V3 = [B.nx, 0, B.nz], U: V3 = [0, 1, 0], D: V3 = [0, -1, 0];
      const ba: V3 = [-A.nx * 0.7, 0.7, -A.nz * 0.7], bb: V3 = [-B.nx * 0.7, 0.7, -B.nz * 0.7];
      // Relief: a point and a quad wound to face `n` anywhere along the segment.
      const at = (t: number, o: number, y: number): V3 => [A.x + (B.x - A.x) * t + (A.nx + (B.nx - A.nx) * t) * o, y, A.z + (B.z - A.z) * t + (A.nz + (B.nz - A.nz) * t) * o];
      const qf = (a: V3, b: V3, c2: V3, d: V3, n: V3, ao0 = 1, ao1 = 1) => {
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        const cr = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
        const k = [a, b, c2, d].map((p, j) => h.V(p, n, p[0] * 0.7 + p[2] * 0.7, p[1], j < 2 ? ao0 : ao1));
        if (cr >= 0) h.quad(k[0], k[1], k[2], k[3]); else h.quad(k[0], k[3], k[2], k[1]);
      };
      const T: V3 = [(B.x - A.x) / (L || 1), 0, (B.z - A.z) / (L || 1)], T2: V3 = [-T[0], 0, -T[2]];
      const skin = (t0: number, t1: number, o: number, y0: number, y1: number, ao0 = 1, ao1 = 1) => qf(at(t0, o, y0), at(t1, o, y0), at(t1, o, y1), at(t0, o, y1), na, ao0, ao1);
      /** Block standing out from offset o1 to o0. */
      const blk = (t0: number, t1: number, o0: number, o1: number, y0: number, y1: number, ao = 1) => {
        skin(t0, t1, o0, y0, y1, ao * 0.8, ao);
        qf(at(t0, o1, y0), at(t0, o0, y0), at(t0, o0, y1), at(t0, o1, y1), T2, ao * 0.6, ao * 0.8);
        qf(at(t1, o1, y0), at(t1, o0, y0), at(t1, o0, y1), at(t1, o1, y1), T, ao * 0.6, ao * 0.8);
        qf(at(t0, o0, y1), at(t1, o0, y1), at(t1, o1, y1), at(t0, o1, y1), U, ao, ao);
      };
      if (drop) {
        // Retaining wall below the path, with a parapet.
        h.set(c, m, 20); strip(0.2, A.hi - 0.3, B.hi - 0.3, 0.2, A.lo + 0.5, B.lo + 0.5, ia, ib, 0.6, 1);
        strip(0, A.lo - 0.05, B.lo - 0.05, 0, A.lo + 0.5, B.lo + 0.5, na, nb, 0.7, 1);
        h.set(cap, M.Wood, 40); strip(-0.03, A.lo + 0.5, B.lo + 0.5, 0.23, A.lo + 0.5, B.lo + 0.5, U, U, 1, 1, 0, 0.26);
      } else if (m === M.Metal) {
        h.set(c, m, 50); const ta = Math.max(A.hi, A.lo) + 0.04, tb = Math.max(B.hi, B.lo) + 0.04;
        strip(0, A.lo - 0.05, B.lo - 0.05, 0, ta, tb, na, nb, 0.6, 0.9);
        if (!far) {
          // Folded lip and a stake at each joint.
          strip(0, ta, tb, 0.05, ta, tb, U, U, 1, 1, 0, 0.05); strip(-0.015, ta - 0.03, tb - 0.03, -0.015, ta, tb, na, nb); strip(0, ta - 0.03, tb - 0.03, -0.015, ta - 0.03, tb - 0.03, D, D, 0.5, 0.5);
          if (i % 2 === 0) blk(0, 0.06 / (L || 1), -0.025, 0, A.lo - 0.02, ta - 0.03, 0.9);
        }
      } else if (isHallWall(A.x, A.z, rise)) {
        // Ribbed fascia cantilevered over recessed glazing.
        const ta = hallTop(A.x), tb = hallTop(B.x), rec = isCafe(A.x, A.z) ? 3.4 : 1.1, HALL_H = hallH(A.x), HB = hallH(B.x);
        h.set([1, 1, 1], M.Hall, 200, 0, rec > 2 ? 1 : 0); strip(rec, 0, 0, rec, HALL_H, HB, na, nb, 1, 1);
        if (rec > 2) h.set(lin(0x9a7048), M.Wood, 40, 0, 1); else h.set(lin(0x6a6864), M.Plain, 20);
        strip(-0.3, 0.3, 0.3, rec, 0.3, 0.3, U, U, 0.9, 0.7, 0, rec + 0.3);
        h.set(lin(0x8a8480), M.Plain, 10, 0, 0); strip(rec, HALL_H, HB, -0.1, HALL_H, HB, D, D, 0.7, 0.9, 0, rec);
        h.set(lin(0x6a4c4c), M.Fascia, 25); strip(-0.1, HALL_H, HB, -0.1, ta, tb, na, nb, 0.85, 1);
        h.set(lin(0x4a343c), M.Plain, 30); strip(-0.1, ta, tb, 0.3, ta, tb, U, U, 1, 1, 0, 0.4);
        if (!far) {
          strip(0.3, ta, tb, 0.3, A.hi - 0.15, B.hi - 0.15, ia, ib, 1, 0.6);
          // Fascia ribs between a cornice and a drip edge; mullions and a transom stand proud of the glass.
          h.set(lin(0x5e4246), M.Plain, 30);
          for (let k = 0, n = Math.max(1, Math.round(L / 0.55)); k < n; k++) { const t = (k + 0.5) / n; blk(t - 0.03 / L, t + 0.03 / L, -0.17, -0.1, HALL_H + (HB - HALL_H) * t + 0.12, ta + (tb - ta) * t - 0.12); }
          h.set(lin(0x4a343c), M.Plain, 30);
          strip(-0.2, ta - 0.12, tb - 0.12, -0.2, ta, tb, na, nb); strip(-0.1, ta - 0.12, tb - 0.12, -0.2, ta - 0.12, tb - 0.12, D, D, 0.5, 0.5); strip(-0.2, ta, tb, -0.1, ta, tb, U, U);
          strip(-0.16, HALL_H, HB, -0.16, HALL_H + 0.12, HB + 0.12, na, nb); strip(-0.16, HALL_H + 0.12, HB + 0.12, -0.1, HALL_H + 0.12, HB + 0.12, U, U); strip(-0.1, HALL_H, HB, -0.16, HALL_H, HB, D, D, 0.6, 0.6);
          h.set(lin(0x2c2a2a), M.Metal, 80);
          const mu = Math.ceil(u / 1.8) * 1.8;
          if (mu < u1) { const t = (mu - u) / L; blk(t - 0.04 / L, t + 0.04 / L, rec - 0.12, rec, 0.3, HALL_H); }
          strip(rec - 0.08, 2.7, 2.7, rec - 0.08, 2.78, 2.78, na, nb); strip(rec - 0.08, 2.78, 2.78, rec, 2.78, 2.78, U, U); strip(rec, 2.7, 2.7, rec - 0.08, 2.7, 2.7, D, D, 0.6, 0.6);
          strip(rec - 0.1, 0.3, 0.3, rec - 0.1, 0.45, 0.45, na, nb); strip(rec - 0.1, 0.45, 0.45, rec, 0.45, 0.45, U, U);
          h.set(lin(0x4a343c), M.Plain, 30);
        }
        // Close the ends of the recess.
        const C = e.pts[i - every], E = e.pts[i + every * 2];
        if (!C || !isHallWall(C.x, C.z, (C.hi - C.lo + A.hi - A.lo) / 2) || isCafe(C.x, C.z) !== isCafe(A.x, A.z)) h.face(P(A, rec, A.lo - 0.2), P(A, -0.1, A.lo - 0.2), P(A, -0.1, HALL_H), P(A, rec, HALL_H)), h.face(P(A, -0.1, A.lo - 0.2), P(A, rec, A.lo - 0.2), P(A, rec, HALL_H), P(A, -0.1, HALL_H));
        if (!E || !isHallWall(B.x, B.z, (B.hi - B.lo + E.hi - E.lo) / 2) || isCafe(B.x, B.z) !== isCafe(A.x, A.z)) h.face(P(B, rec, B.lo - 0.2), P(B, -0.1, B.lo - 0.2), P(B, -0.1, HALL_H), P(B, rec, HALL_H)), h.face(P(B, -0.1, B.lo - 0.2), P(B, rec, B.lo - 0.2), P(B, rec, HALL_H), P(B, -0.1, HALL_H));
      } else if (e.path && !far && isLedge(A) && isLedge(B)) {
        // Continuous timber seating ledge with a warm strip beneath.
        const s0 = A.lo + 0.46, s1 = B.lo + 0.46;
        h.set(lin(0x6a4a30), M.Plain, 0, 25); strip(-0.3, A.lo, B.lo, -0.3, s0 - 0.08, s1 - 0.08, na, nb, 0.6, 0.8);
        h.set(lin(0xffa850), M.Emit, 0, 200); strip(-0.34, s0 - 0.18, s1 - 0.18, -0.34, s0 - 0.08, s1 - 0.08, na, nb);
        h.set(lin(0x9a6c46), M.Wood, 40, 0, 1);
        strip(-0.6, s0 - 0.08, s1 - 0.08, -0.6, s0, s1, na, nb); strip(-0.3, s0 - 0.08, s1 - 0.08, -0.6, s0 - 0.08, s1 - 0.08, D, D, 0.7, 0.7, 0, 0.3);
        strip(0.25, s0, s1, 0.25, A.hi - 0.15, B.hi - 0.15, ia, ib);
        // Separate seat boards over a dark gap.
        for (let k = 0; k < 6; k++) {
          const o0 = -0.6 + k * 0.142, o1 = o0 + 0.125, v = 0.88 + 0.24 * hash2(i, k);
          h.set(lin(0x9a6c46, v), M.Wood, 40, 0, 1);
          strip(o0, s0, s1, o1, s0, s1, U, U, 1, 1, k * 0.3, k * 0.3 + 0.12); strip(o1, s0, s1, o1, s0 - 0.04, s1 - 0.04, ia, ib, 0.7, 0.3); strip(o0, s0 - 0.04, s1 - 0.04, o0, s0, s1, na, nb, 0.3, 0.7);
        }
        h.set(lin(0x1e1610), M.Plain, 0); strip(-0.6, s0 - 0.04, s1 - 0.04, 0.25, s0 - 0.04, s1 - 0.04, U, U, 0.3, 0.3);
        h.set(lin(0x9a6c46), M.Wood, 40, 0, 1);
        for (const [q, o] of [[A, e.pts[i - 1]], [B, e.pts[i + 2]]] as [typeof A, typeof A | undefined][]) if (!o || !isLedge(o)) {
          const c4: V3[] = [P(q, -0.6, q.lo), P(q, 0.25, q.lo), P(q, 0.25, q.lo + 0.46), P(q, -0.6, q.lo + 0.46)];
          h.face(c4[0], c4[1], c4[2], c4[3]); h.face(c4[1], c4[0], c4[3], c4[2]);
        }
      } else {
        const lipH = tall ? 0.35 : 0.08, ta = Math.max(A.hi, A.lo + 0.1) + lipH, tb = Math.max(B.hi, B.lo + 0.1) + lipH;
        const band = tall ? 0.12 : m === M.Grille ? 0.05 : Math.min(0.24, Math.max(0.08, rise * 0.3));
        h.set(c, m, 20, 0, tall ? 1 : 0);
        if (far) strip(0, A.lo - 0.1, B.lo - 0.1, 0, ta, tb, na, nb, 0.6, 1, A.lo - 0.1 - (m === M.Grille ? A.lo : 0), ta - (m === M.Grille ? A.lo : 0));
        else {
          const o = m === M.Grille ? A.lo : 0, ov = tall ? 0.1 : 0.05, bk = 0.06;
          const y0 = Math.max(A.lo, B.lo), y1 = Math.min(ta, tb) - band, vent = m === M.Grille && y1 - y0 > 0.42 && L > 0.5;
          if (vent) {
            // Recessed vent with reveals and louvres.
            const w = 0.1 / L, v0 = y0 + 0.14, v1 = Math.min(y1 - 0.08, v0 + 0.32), l0 = 0.5 - w, l1 = 0.5 + w;
            h.set(c, M.Plain, 20);
            qf(at(0, bk, A.lo - 0.1), at(1, bk, B.lo - 0.1), at(1, bk, v0), at(0, bk, v0), na, 0.55, 0.8);
            qf(at(0, bk, v1), at(1, bk, v1), at(1, bk, tb - band), at(0, bk, ta - band), na, 0.95, 0.6);
            skin(0, l0, bk, v0, v1, 0.8, 0.95); skin(l1, 1, bk, v0, v1, 0.8, 0.95);
            qf(at(l0, bk, v0), at(l0, bk + 0.1, v0), at(l0, bk + 0.1, v1), at(l0, bk, v1), T, 0.6, 0.6);
            qf(at(l1, bk, v0), at(l1, bk + 0.1, v0), at(l1, bk + 0.1, v1), at(l1, bk, v1), T2, 0.6, 0.6);
            qf(at(l0, bk, v0), at(l1, bk, v0), at(l1, bk + 0.1, v0), at(l0, bk + 0.1, v0), U, 0.8, 0.4);
            qf(at(l0, bk, v1), at(l1, bk, v1), at(l1, bk + 0.1, v1), at(l0, bk + 0.1, v1), D, 0.4, 0.3);
            h.set(lin(0x1c1816), M.Plain, 0); skin(l0, l1, bk + 0.1, v0, v1, 0.4, 0.4);
            h.set(lin(0x4a3a34), M.Metal, 50);
            for (let y = v0 + 0.03; y < v1 - 0.02; y += 0.055) qf(at(l0, bk + 0.02, y), at(l1, bk + 0.02, y), at(l1, bk + 0.07, y + 0.035), at(l0, bk + 0.07, y + 0.035), ba, 0.8, 0.5);
          } else {
            if (m === M.Grille) h.set(c, M.Plain, 20);
            strip(bk, A.lo - 0.1, B.lo - 0.1, bk, ta - band - 0.12, tb - band - 0.12, na, nb, 0.55, 0.95, A.lo - 0.1 - o, ta - band - 0.12 - o);
            strip(bk, ta - band - 0.12, tb - band - 0.12, bk, ta - band, tb - band, na, nb, 0.95, 0.5, ta - band - 0.12 - o, ta - band - o);
          }
          if (y1 - y0 > 0.2 && L > 0.2) {
            if (m === M.Slats) for (let k = 0, n = Math.round(L / 0.16); k < n; k++) {
              const t = (k + 0.5) / n; h.set(lin(0x4a3c32, 0.8 + 0.5 * hash2(i, k)), M.Wood, 25, 0, 1);
              blk(t - 0.05 / L, t + 0.05 / L, bk - 0.04, bk, y0 - 0.05, ta + (tb - ta) * t - band);
            } else if (m === M.Panel || m === M.Stone || m === M.Wood) {
              // Pilaster at panel joints and a plinth along the foot.
              h.set([c[0] * 0.85, c[1] * 0.85, c[2] * 0.85], m === M.Panel ? M.Plain : m, 25);
              const gap = tall ? 1.8 : 1.6, j = Math.ceil(u / gap) * gap;
              if (j < u1) { const t = clamp((j - u) / L, 0.1, 0.9), w = (tall ? 0.09 : 0.05) / L; blk(t - w, t + w, bk - (tall ? 0.12 : 0.05), bk, y0 - 0.05, y1); }
              if (y1 - y0 > 0.4) { strip(bk - 0.04, A.lo - 0.1, B.lo - 0.1, bk - 0.04, A.lo + 0.14, B.lo + 0.14, na, nb, 0.6, 0.9); strip(bk - 0.04, A.lo + 0.14, B.lo + 0.14, bk, A.lo + 0.14, B.lo + 0.14, U, U); }
              if (tall && y1 - y0 > 2) { const yb = 1.3; strip(bk - 0.06, ta - yb, tb - yb, bk - 0.06, ta - yb + 0.1, tb - yb + 0.1, na, nb); strip(bk - 0.06, ta - yb + 0.1, tb - yb + 0.1, bk, ta - yb + 0.1, tb - yb + 0.1, U, U); strip(bk, ta - yb, tb - yb, bk - 0.06, ta - yb, tb - yb, D, D, 0.5, 0.5); }
            }
          }
          h.set(cap, m === M.Stone ? M.Stone : m === M.Slats ? M.Wood : M.Plain, 35, 0);
          const e0 = bk - ov;
          strip(e0, ta - band, tb - band, e0, ta - 0.02, tb - 0.02, na, nb, 0.9, 1);
          strip(e0, ta - 0.02, tb - 0.02, e0 + 0.02, ta, tb, ba, bb, 1, 1);
          strip(bk, ta - band, tb - band, e0, ta - band, tb - band, D, D, 0.5, 0.5, 0, ov);
          strip(e0 + 0.02, ta, tb, 0.25, ta, tb, U, U, 1, 1, 0, 0.23);
          strip(0.25, ta, tb, 0.25, A.hi - 0.15, B.hi - 0.15, ia, ib, 1, 0.6);
        }
      }
      // Apron of bed surface sealing the seam behind the edge.
      if (!far && !isHallWall(A.x, A.z, rise)) {
        const [sm2, sc, sv] = soilAt(A.zone, A.x, A.z), o = m === M.Metal || drop ? 0.03 : 0.22, ya = drop ? A.hi : Math.max(A.hi, A.lo + 0.08), yb = drop ? B.hi : Math.max(B.hi, B.lo + 0.08);
        h.set(sc, sm2, 0, 0, sv);
        const deep = (q: typeof A) => (f.d(q.x + q.nx * 1.5, q.z + q.nz * 1.5) > 0.6 && f.d(q.x + q.nx * 0.8, q.z + q.nz * 0.8) > 0.3 ? 1.5 : 0.5);
        const pa = P(A, o, ya), pb = P(B, o, yb), pc = P(B, deep(B), B.hi - 0.12), pd = P(A, deep(A), A.hi - 0.12);
        const i0 = h.V(pa, U, pa[0], pa[2], 0.8), i1 = h.V(pb, U, pb[0], pb[2], 0.8), i2 = h.V(pc, U, pc[0], pc[2]), i3 = h.V(pd, U, pd[0], pd[2]);
        if ((pb[2] - pa[2]) * (pd[0] - pa[0]) - (pb[0] - pa[0]) * (pd[2] - pa[2]) >= 0) h.quad(i0, i1, i2, i3); else h.quad(i0, i3, i2, i1);
      }
      // Handrail where a path runs beside a drop.
      if (e.path && drop && !far) rail(W, A, B, i);
      u = u1;
    }
    yield;
  }
  return edges;
}

function rail(W: World, A: Edge['pts'][0], B: Edge['pts'][0], i: number) {
  const g = W.detail; g.set(lin(0x2e2c2a), M.Metal, 90);
  const pa: V3 = [A.x + A.nx * 0.1, A.lo + 1.05, A.z + A.nz * 0.1], pb: V3 = [B.x + B.nx * 0.1, B.lo + 1.05, B.z + B.nz * 0.1];
  g.beam(pa, pb, 0.03, 5);
  if (i % 2 === 0) g.beam([pa[0], A.lo + 0.5, pa[2]], pa, 0.025, 4);
}
