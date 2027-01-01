/** Small modelling helpers over the shared kit batch. */
import * as THREE from 'three';
import { Batch, type Surf, type V3 } from '../../kit/batch';

export const MAT = { wood: 16, planks: 17, hull: 18, paint: 19, fabric: 20, rope: 21, render: 22, steel: 23, enamel: 24, rubber: 25, stone: 26, gloss: 27 } as const;
export const surf = (c: number, r: number, p = 0, m = 0, e = 0): Surf => ({ c, r, p, m, e });

/** Quad facing roughly along n, whatever the winding. */
export function face(b: Batch, a: V3, c1: V3, c2: V3, d: V3, n: V3, uv?: (p: V3) => [number, number]) {
  const ux = c2[0] - a[0], uy = c2[1] - a[1], uz = c2[2] - a[2], vx = d[0] - c1[0], vy = d[1] - c1[1], vz = d[2] - c1[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  let P = [a, c1, c2, d];
  if (nx * n[0] + ny * n[1] + nz * n[2] < 0) { P = [d, c2, c1, a]; nx = -nx; ny = -ny; nz = -nz; }
  const i = b.count, w = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]), h = Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]);
  const def: [number, number][] = [[0, 0], [w, 0], [w, h], [0, h]];
  P.forEach((p, k) => { const t = uv ? uv(p) : def[k]; b.vert(p[0], p[1], p[2], nx, ny, nz, t[0], t[1]); });
  b.tri(i, i + 1, i + 2); b.tri(i, i + 2, i + 3);
}

/** Smooth grid surface. rows[i][j]; `hint` points outward. */
export function grid(b: Batch, rows: V3[][], hint: V3, uv: (p: V3, i: number, j: number) => [number, number]) {
  const R = rows.length, C = rows[0].length, base = b.count;
  const sub = (p: V3, q: V3) => new THREE.Vector3(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const m = sub(rows[R - 1][C - 1], rows[0][0]).cross(sub(rows[0][C - 1], rows[R - 1][0]));
  const mi = Math.floor(R / 2), mj = Math.floor(C / 2);
  const mid = sub(rows[Math.min(R - 1, mi + 1)][mj], rows[Math.max(0, mi - 1)][mj]).cross(sub(rows[mi][Math.min(C - 1, mj + 1)], rows[mi][Math.max(0, mj - 1)]));
  const ref = mid.lengthSq() > 1e-10 ? mid : m;
  const flip = ref.x * hint[0] + ref.y * hint[1] + ref.z * hint[2] < 0;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const p = rows[i][j];
    const n = sub(rows[Math.min(R - 1, i + 1)][j], rows[Math.max(0, i - 1)][j]).cross(sub(rows[i][Math.min(C - 1, j + 1)], rows[i][Math.max(0, j - 1)])).normalize();
    if (flip) n.negate();
    const t = uv(p, i, j);
    b.vert(p[0], p[1], p[2], n.x, n.y, n.z, t[0], t[1]);
  }
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
    const q = base + i * C + j;
    if (flip) { b.tri(q, q + 1, q + C + 1); b.tri(q, q + C + 1, q + C); } else { b.tri(q, q + C, q + C + 1); b.tri(q, q + C + 1, q + 1); }
  }
}

/** Box with chamfered vertical edges and grain along its longest axis. */
export function rbox(b: Batch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0.012) {
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (z0 > z1) [z0, z1] = [z1, z0];
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, o = ((x0 * 7.1 + y0 * 3.3 + z0 * 5.7) % 1 + 1) % 1 * 3;
  c = Math.min(c, dx / 3, dz / 3);
  const ring: [number, number][] = c > 0.001
    ? [[x0 + c, z0], [x1 - c, z0], [x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c]]
    : [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const tall = dy > Math.max(dx, dz);
  let u = o;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const A: V3 = [p[0], y0, p[1]], B: V3 = [q[0], y0, q[1]], C: V3 = [q[0], y1, q[1]], D: V3 = [p[0], y1, p[1]];
    const nx = q[1] - p[1], nz = p[0] - q[0];
    const k = b.count;
    const t = (s: number, y: number): [number, number] => (tall ? [y + o, u + s] : [u + s, y + o]);
    ([[A, 0], [B, l], [C, l], [D, 0]] as [V3, number][]).forEach(([P, s]) => { const w = t(s, P[1]); b.vert(P[0], P[1], P[2], nx, 0, nz, w[0], w[1]); });
    // ring runs clockwise seen from above (+z south)
    b.tri(k, k + 2, k + 1); b.tri(k, k + 3, k + 2);
    u += l;
  }
  const alongX = dx >= dz;
  for (const [y, s] of [[y1, 1], [y0, -1]]) {
    const k = b.count;
    for (const [x, z] of ring) b.vert(x, y, z, 0, s, 0, (alongX ? x : z) + o, (alongX ? z : x) + o);
    for (let i = 1; i < ring.length - 1; i++) s > 0 ? b.tri(k, k + i + 1, k + i) : b.tri(k, k + i, k + i + 1);
  }
}

/** Centred chamfered block standing on y. */
export const blk = (b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, c = 0.012) => rbox(b, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, c);

/** Torus around local `axis`. `paint` may restyle each segment. */
export function torus(b: Batch, c: V3, R: number, r: number, axis: 'x' | 'y' | 'z', seg = 16, sides = 8, flat = 1, paint?: (i: number) => void) {
  const P = (u: number, v: number): [V3, V3] => {
    const cu = Math.cos(u), su = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
    const rr = R + r * cv, w = r * sv * flat;
    const put = (a: number, q: number, n: number): V3 => (axis === 'x' ? [n, a, q] : axis === 'y' ? [q, n, a] : [a, q, n]);
    const p = put(cu * rr, su * rr, w);
    return [[c[0] + p[0], c[1] + p[1], c[2] + p[2]], put(cu * cv, su * cv, sv)];
  };
  for (let i = 0; i < seg; i++) {
    paint?.(i);
    const k = b.count;
    for (let e = 0; e < 2; e++) for (let j = 0; j <= sides; j++) {
      const [p, n] = P(((i + e) / seg) * Math.PI * 2, (j / sides) * Math.PI * 2);
      b.vert(p[0], p[1], p[2], n[0], n[1], n[2], ((i + e) / seg) * R * 6.28, (j / sides) * r * 6.28);
    }
    for (let j = 0; j < sides; j++) { const a = k + j, d = a + sides + 1; b.tri(a, d, d + 1); b.tri(a, d + 1, a + 1); }
  }
}

/** Tube swept through points, with optional sag. */
export function sweep(b: Batch, pts: V3[], r: number | ((i: number) => number), sides = 6, caps = false) {
  const P = pts.map((p) => new THREE.Vector3(...p)), n = P.length, base = b.count;
  let nor = new THREE.Vector3(0, 1, 0), len = 0;
  const tan = new THREE.Vector3(), d = new THREE.Vector3(), bin = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    tan.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
    if (Math.abs(nor.dot(tan)) > 0.95) nor.set(1, 0, 0);
    bin.crossVectors(tan, nor).normalize(); nor.crossVectors(bin, tan).normalize();
    if (i) len += P[i].distanceTo(P[i - 1]);
    const rad = typeof r === 'number' ? r : r(i);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      d.copy(nor).multiplyScalar(Math.cos(a)).addScaledVector(bin, Math.sin(a));
      b.vert(P[i].x + d.x * rad, P[i].y + d.y * rad, P[i].z + d.z * rad, d.x, d.y, d.z, len, a * rad);
    }
    if (i) for (let j = 0; j < sides; j++) { const q = base + (i - 1) * (sides + 1) + j, s = q + sides + 1; b.tri(q, q + 1, s + 1); b.tri(q, s + 1, s); }
  }
  if (caps) for (const [i, s] of [[0, -1], [n - 1, 1]]) {
    tan.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize().multiplyScalar(s);
    const k = b.count, rad = typeof r === 'number' ? r : r(i);
    bin.crossVectors(tan, nor).normalize(); const nn = new THREE.Vector3().crossVectors(bin, tan);
    for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2; d.copy(nn).multiplyScalar(Math.cos(a) * rad).addScaledVector(bin, Math.sin(a) * rad).add(P[i]); b.vert(d.x, d.y, d.z, tan.x, tan.y, tan.z, d.x, d.z); }
    for (let j = 1; j < sides - 1; j++) b.tri(k, k + j, k + j + 1);
  }
}

export function sag(a: V3, c: V3, drop: number, n = 8): V3[] {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t] as V3; });
}

/** Box bevelled on every edge. */
export function bbox(b: Batch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0.012) {
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (z0 > z1) [z0, z1] = [z1, z0];
  c = Math.min(c, (x1 - x0) / 3, (y1 - y0) / 3, (z1 - z0) / 3);
  const X = [x0, x1], Y = [y0, y1], Z = [z0, z1], o = (((x0 * 7.1 + y0 * 3.3 + z0 * 5.7) % 1) + 1) % 1 * 3;
  const L = [X, Y, Z], long = [x1 - x0, y1 - y0, z1 - z0];
  // Corner point of the box, pulled in along every axis but `keep`.
  const P = (k: number[], keep: number): V3 => [0, 1, 2].map((a) => L[a][k[a]] + (a === keep ? 0 : k[a] ? -c : c)) as V3;
  const uv = (p: V3, n: number[]): [number, number] => {
    const ax = Math.abs(n[0]) > 0.7 ? 0 : Math.abs(n[1]) > 0.7 ? 1 : 2, [i, j] = [0, 1, 2].filter((a) => a !== ax);
    return long[i] >= long[j] ? [p[i] + o, p[j] + o] : [p[j] + o, p[i] + o];
  };
  const F = (a: V3, d: V3, e: V3, f: V3, n: V3) => face(b, a, d, e, f, n, (p) => uv(p, n));
  for (let a = 0; a < 3; a++) for (const s of [0, 1]) {
    const i = (a + 1) % 3, j = (a + 2) % 3, n: V3 = [0, 0, 0]; n[a] = s ? 1 : -1;
    const K = (u: number, v: number) => { const k = [0, 0, 0]; k[a] = s; k[i] = u; k[j] = v; return P(k, a); };
    F(K(0, 0), K(1, 0), K(1, 1), K(0, 1), n);
    if (s) continue;
    for (const u of [0, 1]) for (const v of [0, 1]) {
      const K2 = (w: number, keep: number) => { const k = [0, 0, 0]; k[a] = w; k[i] = u; k[j] = v; return P(k, keep); };
      const m: V3 = [0, 0, 0]; m[i] = u ? 1 : -1; m[j] = v ? 1 : -1;
      F(K2(0, i), K2(1, i), K2(1, j), K2(0, j), m);
    }
  }
  for (let q = 0; q < 8; q++) {
    const k = [q & 1, (q >> 1) & 1, (q >> 2) & 1];
    F(P(k, 0), P(k, 1), P(k, 2), P(k, 2), [k[0] ? 1 : -1, k[1] ? 1 : -1, k[2] ? 1 : -1]);
  }
}

/** Polyline with rounded corners, for bent tube. */
export function bend(pts: V3[], r: number, n = 3): V3[] {
  const V = pts.map((p) => new THREE.Vector3(...p)), out: V3[] = [pts[0]];
  for (let i = 1; i < V.length - 1; i++) {
    const a = V[i - 1].clone().sub(V[i]), c = V[i + 1].clone().sub(V[i]);
    const k = Math.min(r, a.length() / 2, c.length() / 2), A = V[i].clone().addScaledVector(a.normalize(), k), C = V[i].clone().addScaledVector(c.normalize(), k);
    for (let j = 0; j <= n; j++) { const t = j / n, p = A.clone().lerp(V[i], t).lerp(V[i].clone().lerp(C, t), t); out.push([p.x, p.y, p.z]); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * Batch that records occlusion per vertex and sorts triangles into three runs, so one mesh serves both
 * levels of detail: [far only | shared | near only].
 */
export class Geo extends Batch {
  occ: number[] = [];
  /** Occlusion of following vertices; `inner` marks surfaces inside a kiosk. */
  ao = 1; inner = 0;
  private run = 1; private runs: number[][] = [[], [], []];
  override vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) {
    this.occ.push(this.ao, this.inner);
    return super.vert(x, y, z, nx, ny, nz, u, v);
  }
  override tri(a: number, b: number, c: number) { this.runs[this.run].push(a, b, c); }
  near(f: () => void) { this.run = 2; f(); this.run = 1; }
  far(f: () => void) { this.run = 0; f(); this.run = 1; }
  /** Run `f` with occlusion `ao`. */
  dim(ao: number, f: () => void) { const o = this.ao; this.ao = o * ao; f(); this.ao = o; }
  override build(fn?: (p: THREE.Vector3, n: THREE.Vector3, out: number[]) => void) {
    const g = super.build(fn), [far, mid, near] = this.runs;
    const I = new Uint32Array(far.length + mid.length + near.length); I.set(far); I.set(mid, far.length); I.set(near, far.length + mid.length);
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.userData.lod = [far.length, mid.length, near.length];
    setDetail(g, true);
    return g;
  }
}
export function setDetail(g: THREE.BufferGeometry, near: boolean) {
  const l = g.userData.lod as number[] | undefined;
  if (l) near ? g.setDrawRange(l[0], l[1] + l[2]) : g.setDrawRange(0, l[0] + l[1]);
}

/** Rectangular frame around an opening, facing +Z. */
export function frame(b: Batch, x0: number, y0: number, x1: number, y1: number, w: number, z0: number, z1: number, skip = 'z') {
  b.box(x0 - w, y1, z0, x1 + w, y1 + w, z1, skip); b.box(x0 - w, y0 - w, z0, x1 + w, y0, z1, skip);
  b.box(x0 - w, y0, z0, x0, y1, z1, skip + 'yY'); b.box(x1, y0, z0, x1 + w, y1, z1, skip + 'yY');
}

/** Wall slab facing +Z with rectangular openings [x0, y0, x1, y1]; reveals take occlusion `rev`. */
export function wall(b: Geo, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, holes: number[][], rev = 0.7) {
  const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h[0], h[2]])])].sort((p, q) => p - q);
  const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[1], h[3]])])].sort((p, q) => p - q);
  const open = (x: number, y: number) => holes.some((h) => x > h[0] && x < h[2] && y > h[1] && y < h[3]);
  for (let j = 0; j + 1 < ys.length; j++) {
    let a = -1;
    for (let i = 0; i < xs.length; i++) {
      const solid = i + 1 < xs.length && !open((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
      if (solid && a < 0) a = i;
      if (!solid && a >= 0) {
        const A = xs[a], B = xs[i], C = ys[j], D = ys[j + 1];
        b.quad([A, C, z1], [B, C, z1], [B, D, z1], [A, D, z1], [A, C, B, D], Math.max(1, Math.round((B - A) / 0.4)), Math.max(1, Math.round((D - C) / 0.4)));
        b.quad([B, C, z0], [A, C, z0], [A, D, z0], [B, D, z0], [-B, C, -A, D]);
        a = -1;
      }
    }
  }
  b.dim(rev, () => {
    for (const [A, C, B, D] of holes) {
      face(b, [A, C, z0], [A, C, z1], [A, D, z1], [A, D, z0], [1, 0, 0]); face(b, [B, C, z0], [B, C, z1], [B, D, z1], [B, D, z0], [-1, 0, 0]);
      face(b, [A, D, z0], [B, D, z0], [B, D, z1], [A, D, z1], [0, -1, 0]); face(b, [A, C, z0], [B, C, z0], [B, C, z1], [A, C, z1], [0, 1, 0]);
    }
  });
}

/** Soft rounded form standing on y: cushions, bags, bolsters. `sq` squares it off. */
export function puff(b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, sq = 0.5, n = 10, taper = 0) {
  const rows: V3[][] = [], m = Math.max(4, n >> 1);
  const e = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), sq);
  for (let i = 0; i <= m; i++) {
    const t = i / m, la = (t - 0.5) * Math.PI, r = Math.max(0.001, Math.pow(Math.cos(la), sq)) * (1 - taper * t);
    rows.push(Array.from({ length: n + 1 }, (_, j) => { const a = (j / n) * Math.PI * 2; return [x + e(Math.cos(a)) * r * w / 2, y + h / 2 + e(Math.sin(la)) * h / 2, z + e(Math.sin(a)) * r * d / 2] as V3; }));
  }
  grid(b, rows, [-1, 0, 0], (_p, i, j) => [(j / n) * (w + d) * 1.6, (i / m) * h]);
}

/** Cheap bevelled slab on a wall, facing +Z, open at the back. */
export function slab(b: Batch, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c = 0.008) {
  const o = hash(x0 + y0 * 3) * 3, zm = z1 - c;
  const R = (i: number, z: number): V3[] => [[x0 + i, y0 + i, z], [x1 - i, y0 + i, z], [x1 - i, y1 - i, z], [x0 + i, y1 - i, z]];
  const A = R(0, z0), B = R(0, zm), C = R(c, z1), N: V3[] = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
  const uv = (p: V3): [number, number] => [p[0] + o, p[1] + p[2] + o];
  face(b, C[0], C[1], C[2], C[3], [0, 0, 1], uv);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(b, A[i], A[j], B[j], B[i], N[i], uv); face(b, B[i], B[j], C[j], C[i], [N[i][0], N[i][1], 1], uv); }
}
