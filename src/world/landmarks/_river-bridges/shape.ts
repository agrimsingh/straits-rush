// Geometry helpers shared by the three river-mouth bridges (cavenagh, anderson, jubilee).
import * as THREE from 'three';
import type { MeshBuilder, Surf, Vec2, Vec3 } from '../_kit/kit';

export type P3 = [number, number, number];
export type P2 = [number, number];

export const mix = (a: Vec3, b: Vec3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const rect = (w: number, h: number, cx = 0, cy = 0): P2[] => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
export const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** I-section profile centred on its mid-depth. */
export function iSection(w: number, h: number, web = 0.04, fl = 0.05): P2[] {
  const a = w / 2, c = h / 2, k = web / 2;
  return [[-a, -c], [a, -c], [a, -c + fl], [k, -c + fl], [k, c - fl], [a, c - fl], [a, c], [-a, c], [-a, c - fl], [-k, c - fl], [-k, -c + fl], [-a, -c + fl]];
}
/** Chamfered rectangle profile. */
export function chamfer(w: number, h: number, c = 0.02, cx = 0, cy = 0): P2[] {
  const a = w / 2, b = h / 2;
  return ([[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]] as P2[]).map(([x, y]) => [x + cx, y + cy]);
}

type Emit = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) => number;

/** Quad that faces along `n` whatever the winding. Call b.begin first. */
export function face(b: MeshBuilder, p: readonly Vec3[], n: Vec3, uv?: readonly Vec2[]) {
  const [a, c, d] = p;
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const dot = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  const ids = p.map((q, i) => b.vert(q[0], q[1], q[2], n[0], n[1], n[2], uv ? uv[i][0] : Math.abs(n[0]) > 0.7 ? q[2] : q[0], uv ? uv[i][1] : Math.abs(n[1]) > 0.7 ? q[2] : q[1]));
  for (let i = 1; i < ids.length - 1; i++) if (dot >= 0) b.tri(ids[0], ids[i], ids[i + 1]); else b.tri(ids[0], ids[i + 1], ids[i]);
}

/** Faceted box from 8 corners: bottom 0..3 then top 4..7, same order. Works for skewed prisms. */
export function hexa(b: MeshBuilder, s: Surf, c: readonly Vec3[], skip = '') {
  b.begin(s);
  const m: P3 = [0, 0, 0];
  for (const p of c) for (let k = 0; k < 3; k++) m[k] += p[k] / 8;
  const F: [string, number[]][] = [['b', [0, 1, 2, 3]], ['t', [4, 5, 6, 7]], ['0', [0, 1, 5, 4]], ['1', [1, 2, 6, 5]], ['2', [2, 3, 7, 6]], ['3', [3, 0, 4, 7]]];
  for (const [k, f] of F) {
    if (skip.includes(k)) continue;
    const q = f.map((i) => c[i]);
    const ux = q[2][0] - q[0][0], uy = q[2][1] - q[0][1], uz = q[2][2] - q[0][2], vx = q[3][0] - q[1][0], vy = q[3][1] - q[1][1], vz = q[3][2] - q[1][2];
    let n: P3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...n) || 1;
    const o = (q[0][0] + q[2][0]) / 2 - m[0], oy = (q[0][1] + q[2][1]) / 2 - m[1], oz = (q[0][2] + q[2][2]) / 2 - m[2];
    const sg = (n[0] * o + n[1] * oy + n[2] * oz < 0 ? -1 : 1) / l;
    n = [n[0] * sg, n[1] * sg, n[2] * sg];
    face(b, q, n);
  }
}
/** Lean axis-aligned box; `skip` lists omitted faces: 'btxXzZ'. */
export function bx(b: MeshBuilder, s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = '') {
  const map: Record<string, string> = { b: 'b', t: 't', z: '0', X: '1', Z: '2', x: '3' };
  hexa(b, s, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [...skip].map((k) => map[k]).join(''));
}

/**
 * Flat bar between two points lying in a plane with normal `n` (bar width across, thickness along n).
 * Cheaper and better oriented than beam(). `sides` limits the faces emitted (2 = only the broad faces).
 */
export function bar(b: MeshBuilder, s: Surf, a: Vec3, c: Vec3, w: number, t: number, n: Vec3, mode: 'full' | 'open' | 'flat' | 'one' = 'open') {
  b.begin(s);
  let dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
  const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
  let sx = dy * n[2] - dz * n[1], sy = dz * n[0] - dx * n[2], sz = dx * n[1] - dy * n[0];
  const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
  const emit: Emit = (x, y, z, nx, ny, nz, u, v) => b.vert(x, y, z, nx, ny, nz, u, v);
  const side = (ox: number, oy: number, oz: number, o: number, ex: number, ey: number, ez: number, e: number) => {
    const px = ox * o, py = oy * o, pz = oz * o, qx = ex * e, qy = ey * e, qz = ez * e;
    const A = emit(a[0] + px - qx, a[1] + py - qy, a[2] + pz - qz, ox, oy, oz, 0, 0);
    const B = emit(c[0] + px - qx, c[1] + py - qy, c[2] + pz - qz, ox, oy, oz, L, 0);
    const C = emit(c[0] + px + qx, c[1] + py + qy, c[2] + pz + qz, ox, oy, oz, L, 2 * e);
    const D = emit(a[0] + px + qx, a[1] + py + qy, a[2] + pz + qz, ox, oy, oz, 0, 2 * e);
    const cr = (dy * ez - dz * ey) * ox + (dz * ex - dx * ez) * oy + (dx * ey - dy * ex) * oz;
    if (cr > 0) { b.tri(A, B, C); b.tri(A, C, D); } else { b.tri(A, C, B); b.tri(A, D, C); }
  };
  const hw = w / 2, ht = t / 2;
  if (mode === 'one') return side(n[0], n[1], n[2], 0, sx, sy, sz, hw);
  side(n[0], n[1], n[2], mode === 'flat' ? 0 : ht, sx, sy, sz, hw);
  side(-n[0], -n[1], -n[2], mode === 'flat' ? 0 : ht, sx, sy, sz, hw);
  if (mode === 'flat') return;
  side(sx, sy, sz, hw, n[0], n[1], n[2], ht);
  side(-sx, -sy, -sz, hw, n[0], n[1], n[2], ht);
  if (mode === 'full') {
    const q = (p: Vec3, k: number) => face(b, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): Vec3 => [p[0] + sx * hw * i + n[0] * ht * j, p[1] + sy * hw * i + n[1] * ht * j, p[2] + sz * hw * i + n[2] * ht * j]), [dx * k, dy * k, dz * k]);
    q(a, -1); q(c, 1);
  }
}

/** Triangular-section rod (6 triangles), for thin cables and hangers. */
export function rod(b: MeshBuilder, s: Surf, a: Vec3, c: Vec3, r: number, sides = 4) {
  b.begin(s);
  let tx = c[0] - a[0], ty = c[1] - a[1], tz = c[2] - a[2];
  const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
  let ux = Math.abs(ty) > 0.9 ? 1 : 0, uy = Math.abs(ty) > 0.9 ? 0 : 1, uz = 0;
  let rx = ty * uz - tz * uy, ry = tz * ux - tx * uz, rz = tx * uy - ty * ux;
  const rl = Math.hypot(rx, ry, rz); rx /= rl; ry /= rl; rz /= rl;
  ux = ty * rz - tz * ry; uy = tz * rx - tx * rz; uz = tx * ry - ty * rx;
  let f = 0;
  for (let k = 0; k < sides; k++) {
    const an = (k / sides) * Math.PI * 2 + 0.4, co = Math.cos(an), si = Math.sin(an);
    const nx = rx * co + ux * si, ny = ry * co + uy * si, nz = rz * co + uz * si;
    const i = b.vert(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, 0, k * r);
    if (!k) f = i;
    b.vert(c[0] + nx * r, c[1] + ny * r, c[2] + nz * r, nx, ny, nz, L, k * r);
  }
  for (let k = 0; k < sides; k++) {
    const p = f + k * 2, q = f + ((k + 1) % sides) * 2;
    b.tri(p, q, q + 1); b.tri(p, q + 1, p + 1);
  }
}

/**
 * Skin through consecutive cross-sections. Each section is a list of points going around.
 * Outward direction is taken from the section centroid unless `flip`. Use hard=true for facets.
 */
export function skin(b: MeshBuilder, s: Surf, rows: readonly (readonly Vec3[])[], o: { closed?: boolean; hard?: boolean; flip?: boolean; u?: (i: number) => number; uv?: (i: number, j: number) => Vec2 } = {}) {
  b.begin(s);
  const n = rows[0].length, E = o.closed ? n : n - 1;
  const sub = (p: Vec3, q: Vec3): P3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const cr = (p: Vec3, q: Vec3): P3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const last = rows.length - 1;
  // orientation: front = cross(along, around)
  let flip = !!o.flip;
  const acc = [0];
  for (let i = 1; i <= last; i++) acc.push(acc[i - 1] + Math.hypot(...sub(rows[i][0], rows[i - 1][0])));
  const vacc = [0];
  for (let j = 0; j < E; j++) vacc.push(vacc[j] + Math.hypot(...sub(rows[0][(j + 1) % n], rows[0][j])));
  if (o.closed) {
    const m = rows.length >> 1, r = rows[m];
    const c: P3 = [0, 0, 0]; for (const p of r) for (let k = 0; k < 3; k++) c[k] += p[k] / n;
    const t = sub(rows[Math.min(last, m + 1)][0], rows[Math.max(0, Math.min(last, m + 1) - 1)][0]);
    let sum = 0;
    for (let j = 0; j < E; j++) { const nn = cr(t, sub(r[(j + 1) % n], r[j])), d = sub(r[j], c); sum += nn[0] * d[0] + nn[1] * d[1] + nn[2] * d[2]; }
    flip = sum < 0;
  }
  const nrm = (p: P3): P3 => { const l = (Math.hypot(...p) || 1) * (flip ? -1 : 1); return [p[0] / l, p[1] / l, p[2] / l]; };
  const T = (i: number, j: number) => sub(rows[Math.min(last, i + 1)][j], rows[Math.max(0, i - 1)][j]);
  const V = (i: number, j: number, nn: Vec3) => {
    const p = rows[i][j % n], t = o.uv ? o.uv(i, j) : [o.u ? o.u(i) : acc[i], vacc[j]];
    return b.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], t[0], t[1]);
  };
  const quad = (a: number, c: number, d: number, e: number) => { if (flip) { b.tri(a, d, c); b.tri(a, e, d); } else { b.tri(a, c, d); b.tri(a, d, e); } };
  if (o.hard) {
    for (let j = 0; j < E; j++) {
      let A = 0, B = 0;
      for (let i = 0; i <= last; i++) {
        const nn = nrm(cr(T(i, j), sub(rows[i][(j + 1) % n], rows[i][j])));
        const C = V(i, j, nn), D = V(i, j + 1, nn);
        if (i) quad(A, C, D, B);
        A = C; B = D;
      }
    }
    return;
  }
  let base = 0;
  for (let i = 0; i <= last; i++) for (let j = 0; j <= E; j++) {
    const jj = j % n;
    const p0 = rows[i][o.closed ? (jj - 1 + n) % n : Math.max(0, jj - 1)], p1 = rows[i][o.closed ? (jj + 1) % n : Math.min(n - 1, jj + 1)];
    const id = V(i, j, nrm(cr(T(i, jj), sub(p1, p0))));
    if (!i && !j) base = id;
  }
  for (let i = 0; i < last; i++) for (let j = 0; j < E; j++) { const a = base + i * (E + 1) + j; quad(a, a + E + 1, a + E + 2, a + 1); }
}

/** Plate in the local XY plane (thickness along z, centred on z=0) with holes. */
export function plate(b: MeshBuilder, s: Surf, outer: readonly Vec2[], holes: readonly (readonly Vec2[])[], t: number, m?: THREE.Matrix4, edges = true) {
  const area = (r: readonly Vec2[]) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const O = area(outer) < 0 ? [...outer].reverse() : [...outer];
  const H = holes.map((h) => (area(h) > 0 ? [...h].reverse() : [...h]));
  const v2 = (r: Vec2[]) => r.map((p) => new THREE.Vector2(p[0], p[1]));
  const tris = THREE.ShapeUtils.triangulateShape(v2(O), H.map(v2));
  if (m) b.save().transform(m);
  b.begin(s);
  const all = [...O, ...H.flat()];
  for (const k of [1, -1]) {
    const ids = all.map((p) => b.vert(p[0], p[1], (k * t) / 2, 0, 0, k, p[0], p[1]));
    for (const [i, j, l] of tris) {
      const A = all[i], B = all[j], C = all[l];
      const ccw = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]) > 0;
      if (ccw === k > 0) b.tri(ids[i], ids[j], ids[l]); else b.tri(ids[i], ids[l], ids[j]);
    }
  }
  if (edges) for (const r of [O, ...H]) r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
    face(b, [[p[0], p[1], -t / 2], [q[0], q[1], -t / 2], [q[0], q[1], t / 2], [p[0], p[1], t / 2]], [dy / l, -dx / l, 0]);
  });
  if (m) b.restore();
}
/** Matrix placing an XY plate at (x,y,z) turned by rotY. */
export const place = (x: number, y: number, z: number, rotY = 0) => new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);

/** Annulus (flat ring) in a plane through c spanned by unit axes u and v. */
export function ring(b: MeshBuilder, s: Surf, c: Vec3, u: Vec3, v: Vec3, r: number, w: number, t: number, seg = 12, sides = true) {
  b.begin(s);
  const n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const P = (a: number, rr: number, k: number): P3 => { const co = Math.cos(a) * rr, si = Math.sin(a) * rr, o = (k * t) / 2; return [c[0] + u[0] * co + v[0] * si + n[0] * o, c[1] + u[1] * co + v[1] * si + n[1] * o, c[2] + u[2] * co + v[2] * si + n[2] * o]; };
  for (const k of [1, -1]) {
    let A = 0, B = 0;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, p = P(a, r - w / 2, k), q = P(a, r + w / 2, k);
      const C = b.vert(...p, n[0] * k, n[1] * k, n[2] * k, a * r, 0), D = b.vert(...q, n[0] * k, n[1] * k, n[2] * k, a * r, w);
      if (i) { if (k > 0) { b.tri(A, B, D); b.tri(A, D, C); } else { b.tri(A, D, B); b.tri(A, C, D); } }
      A = C; B = D;
    }
  }
  if (sides) for (const k of [1, -1]) {
    let A = 0, B = 0;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, co = Math.cos(a) * k, si = Math.sin(a) * k, p = P(a, r + (k * w) / 2, -1), q = P(a, r + (k * w) / 2, 1);
      const nn: P3 = [u[0] * co + v[0] * si, u[1] * co + v[1] * si, u[2] * co + v[2] * si];
      const C = b.vert(...p, ...nn, a * r, 0), D = b.vert(...q, ...nn, a * r, t);
      if (i) { if (k > 0) { b.tri(A, C, D); b.tri(A, D, B); } else { b.tri(A, D, C); b.tri(A, B, D); } }
      A = C; B = D;
    }
  }
}

/** Closed disc on an axis (for pins and bosses). Axis 'x' | 'z'. */
export function disc(b: MeshBuilder, s: Surf, c: Vec3, r: number, len: number, axis: 'x' | 'z' = 'x', seg = 8) {
  b.begin(s);
  const P = (a: number, k: number): P3 => axis === 'x' ? [c[0] + k * len / 2, c[1] + Math.cos(a) * r, c[2] + Math.sin(a) * r] : [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + k * len / 2];
  for (const k of [1, -1]) face(b, Array.from({ length: seg }, (_, i) => P((i / seg) * 2 * Math.PI, k)), axis === 'x' ? [k, 0, 0] : [0, 0, k]);
  // k=+1 is the +axis end; (x, y, z) with y=cos, z=sin rotates from +y to +z, a right-handed turn about +x.
  let A = 0, B = 0;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * 2 * Math.PI, p = P(a, -1), q = P(a, 1);
    const nn: P3 = axis === 'x' ? [0, Math.cos(a), Math.sin(a)] : [Math.cos(a), Math.sin(a), 0];
    const C = b.vert(...p, ...nn, a * r, 0), D = b.vert(...q, ...nn, a * r, len);
    if (i) { b.tri(A, C, D); b.tri(A, D, B); }
    A = C; B = D;
  }
}
