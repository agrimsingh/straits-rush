import * as THREE from 'three';
import { FIT } from './fit';
import type { KartAnchors } from './types';

/**
 * Ground footprint of one kart model, derived from its geometry: how much sky the body hides
 * from each point of the road, and the outlines of the body, for drawing cast shadows.
 */

/** Texels per side. */
export const FOOT_N = 64;
/** Outline distances are stored over -FOOT_IN..FOOT_REACH. */
export const FOOT_REACH = 0.6, FOOT_IN = 0.2;
/** Half extents in metres. */
export const FOOT_HX = 1.6, FOOT_HZ = 1.9;

export interface Footprint {
  /** RGBA8: near and wide occlusion, then signed distances to the outlines of the lower and upper body. */
  data: Uint8Array;
  /** Half widths and radii of the front and rear tyres. */
  tyres: [number, number, number, number];
}

const N = FOOT_N, CX = (2 * FOOT_HX) / N, CZ = (2 * FOOT_HZ) / N;
const EMPTY = 9;

interface Field { lo: Float32Array; hi: Float32Array; cover: Float32Array; tyres?: TyreProbe[] }
interface TyreProbe { x: number; z: number; r: number; x0: number; x1: number; top: number }
const field = (tyres?: TyreProbe[]): Field => ({ lo: new Float32Array(N * N).fill(EMPTY), hi: new Float32Array(N * N), cover: new Float32Array(N * N), tyres });
const cellX = (i: number) => (i + 0.5) * CX - FOOT_HX, cellZ = (j: number) => (j + 0.5) * CZ - FOOT_HZ;

function splat(f: Field, x: number, y: number, z: number, w: number) {
  const i = Math.floor((x + FOOT_HX) / CX), j = Math.floor((z + FOOT_HZ) / CZ);
  if (i < 0 || j < 0 || i >= N || j >= N || y > 1.6) return;
  const k = j * N + i;
  if (y < f.lo[k]) f.lo[k] = y;
  if (y > f.hi[k]) f.hi[k] = y;
  f.cover[k] += w;
}

/** Fill the field from the visible opaque meshes under `root`, in the frame of `root`. */
function rasterize(root: THREE.Object3D, skip: THREE.Object3D | null, f: Field): number {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), toRoot = new THREE.Matrix4();
  let tris = 0;
  const visit = (o: THREE.Object3D) => {
    if (!o.visible || o === skip) return;
    const m = o as THREE.SkinnedMesh;
    if (m.isMesh && m.geometry?.attributes.position) {
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
      if (mat && !mat.transparent && mat.colorWrite !== false) tris += rasterMesh(m, toRoot.multiplyMatrices(inv, m.matrixWorld), f);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return tris;
}

function rasterMesh(m: THREE.SkinnedMesh, toRoot: THREE.Matrix4, f: Field): number {
  const g = m.geometry, P = g.attributes.position, n = P.count;
  if (!P.array || n === 0) return 0;
  const out = new Float32Array(n * 3);
  const SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const skel = m.isSkinnedMesh && SI && SW ? m.skeleton : null;
  let bones: Float32Array | null = null;
  if (skel) {
    skel.update();
    const count = skel.bones.length, t = new THREE.Matrix4(), u = new THREE.Matrix4();
    bones = new Float32Array(count * 16);
    for (let b = 0; b < count; b++) {
      t.fromArray(skel.boneMatrices!, b * 16);
      u.multiplyMatrices(m.bindMatrixInverse, t).multiply(m.bindMatrix).premultiply(toRoot).toArray(bones, b * 16);
    }
  }
  const e0 = toRoot.elements;
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    let e: ArrayLike<number> = e0, o = 0;
    if (bones) { e = bones; o = SI.getX(i) * 16; }
    out[i * 3] = e[o] * x + e[o + 4] * y + e[o + 8] * z + e[o + 12];
    out[i * 3 + 1] = e[o + 1] * x + e[o + 5] * y + e[o + 9] * z + e[o + 13];
    out[i * 3 + 2] = e[o + 2] * x + e[o + 6] * y + e[o + 10] * z + e[o + 14];
  }
  for (const t of f.tyres ?? []) for (let i = 0; i < n * 3; i += 3) {
    const x = out[i], y = out[i + 1], z = out[i + 2];
    if (Math.abs(x - t.x) > 0.2 || Math.abs(z - t.z) > t.r * 0.3) continue;
    if (y < 0.03) { if (x < t.x0) t.x0 = x; if (x > t.x1) t.x1 = x; }
  }
  for (const t of f.tyres ?? []) for (let i = 0; i < n * 3; i += 3) {
    const x = out[i], y = out[i + 1], z = out[i + 2];
    if (x > t.x0 + 0.03 && x < t.x1 - 0.03 && Math.abs(z - t.z) < 0.06 && y < t.r * 2.4 && y > t.top) t.top = y;
  }
  const I = g.index?.array, count = I ? I.length : n;
  const cell = CX * CZ;
  for (let t = 0; t + 2 < count; t += 3) {
    const a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
    const ax = out[a], ay = out[a + 1], az = out[a + 2];
    const ux = out[b] - ax, uy = out[b + 1] - ay, uz = out[b + 2] - az;
    const vx = out[c] - ax, vy = out[c + 1] - ay, vz = out[c + 2] - az;
    const area = Math.abs(ux * vz - uz * vx) * 0.5;
    const len = Math.max(Math.abs(ux), Math.abs(uz), Math.abs(vx), Math.abs(vz), Math.abs(ux - vx), Math.abs(uz - vz));
    if (!(len < 4)) continue;
    const s = Math.min(24, Math.ceil(len / (CX * 0.7)));
    // Walls seen edge-on still close the outline a little.
    const w = Math.max(area, len * 0.004) / cell;
    if (s <= 1) { splat(f, ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3, w); continue; }
    const k = w / ((s * (s + 1)) / 2);
    for (let i = 0; i < s; i++) for (let j = 0; j < s - i; j++) {
      const p = (i + 0.33) / s, q = (j + 0.33) / s;
      splat(f, ax + ux * p + vx * q, ay + uy * p + vy * q, az + uz * p + vz * q, k);
    }
  }
  return count / 3;
}

function defaultTyres(a: KartAnchors): Footprint['tyres'] {
  return [0.11, 0.13, a.wheelRadius, a.wheelRadius * 1.06];
}

/** Tyre sizes from the geometry touching the road around each right-hand contact point. */
function measureTyres(f: Field, a: KartAnchors): Footprint['tyres'] {
  const t = defaultTyres(a);
  f.tyres?.forEach((p, e) => {
    if (p.x1 - p.x0 < 0.08) return;
    t[e] = THREE.MathUtils.clamp((p.x1 - p.x0) / 2, 0.07, 0.17);
    t[e + 2] = THREE.MathUtils.clamp(p.top / 2, a.wheelRadius * 0.92, a.wheelRadius * 1.12);
  });
  return t;
}

/** A plain kart body for models whose geometry cannot be read. */
function genericField(a: KartAnchors): Field {
  const f = field(), [, fr, , rr] = a.wheels, t = defaultTyres(a);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = Math.abs(cellX(i)), z = cellZ(j), k = j * N + i;
    const u = (z - fr[2] + 0.4) / (rr[2] - fr[2] + 0.8);
    const half = u < 0 || u > 1 ? -1 : 0.3 + 0.2 * Math.sin(Math.PI * u);
    if (x < half) { f.lo[k] = 0.12; f.hi[k] = 0.5; f.cover[k] = 1; }
    for (const [w, e] of [[fr, 0], [rr, 1]] as const) {
      const dz = Math.abs(z - w[2]), r = t[e + 2];
      if (Math.abs(x - Math.abs(w[0])) < t[e] && dz < r) { const h = Math.sqrt(r * r - dz * dz); f.lo[k] = r - h; f.hi[k] = r + h; f.cover[k] = 1; }
    }
  }
  return f;
}

function blur(src: Float32Array, passes = 1): Float32Array {
  let a = src;
  for (let p = 0; p < passes; p++) for (const d of [1, N]) {
    const b = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, c = d === 1 ? i : j;
      b[k] = 0.5 * a[k] + 0.25 * (a[c > 0 ? k - d : k] + a[c < N - 1 ? k + d : k]);
    }
    a = b;
  }
  return a;
}

const DIRS = 10;
const STEPS = [0.03, 0.06, 0.1, 0.15, 0.2, 0.26, 0.33, 0.41, 0.5, 0.62, 0.76, 0.92, 1.12, 1.35];
const pop = (x: number) => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24); };
/** Bits for the band of sin²(elevation) between a and b. */
const bits = (a: number, b: number) => {
  const i = Math.round(a * 32), n = Math.round(b * 32) - i;
  return n <= 0 ? 0 : n >= 32 ? -1 : ((2 ** n - 1) << i) | 0;
};

/** Sky hidden at each point, marching outward in several directions over the height field. */
function occlusion(f: Field, cov: Float32Array): [Float32Array, Float32Array] {
  const near = new Float32Array(N * N), wide = new Float32Array(N * N);
  const off = Array.from({ length: DIRS }, (_, s) => STEPS.map((d) => {
    const an = ((s + 0.5) / DIRS) * Math.PI * 2;
    return [Math.round((Math.cos(an) * d) / CX), Math.round((Math.sin(an) * d) / CZ)];
  }));
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
    const k = j * N + i;
    let own = 0;
    if (cov[k] > 0.3) { const lo = Math.max(f.lo[k], 0.01); own = bits((lo * lo) / (lo * lo + 0.0016), 1); }
    let sn = 0, sw = 0;
    for (let s = 0; s < DIRS; s++) {
      let mn = own, mw = own, last = k, on = pop(own) / 32, ow = on;
      for (let q = 0; q < STEPS.length; q++) {
        const x = i + off[s][q][0], z = j + off[s][q][1];
        if (x < 0 || z < 0 || x >= N || z >= N) break;
        const c = z * N + x;
        if (c === last) continue;
        last = c;
        const w = cov[c];
        if (w <= 0) continue;
        const d = STEPS[q], d2 = d * d, lo = f.lo[c], hi = f.hi[c];
        const m = bits((lo * lo) / (lo * lo + d2), (hi * hi) / (hi * hi + d2));
        const add = pop(m & ~mw) / 32;
        if (!add) continue;
        ow += add * w * (1 - (d / 1.6) ** 2);
        if (d < 0.45) { on += (pop(m & ~mn) / 32) * w * (1 - (d / 0.5) ** 2); if (w > 0.5) mn |= m; }
        if (w > 0.5) mw |= m;
      }
      sn += Math.min(1, on); sw += Math.min(1, ow);
    }
    near[k] = sn / DIRS; wide[k] = sw / DIRS;
  }
  return [blur(near, 2), blur(wide, 3)];
}

function chamfer(seed: (k: number) => boolean): Float32Array {
  const dist = new Float32Array(N * N), diag = Math.hypot(CX, CZ);
  for (let k = 0; k < N * N; k++) dist[k] = seed(k) ? 0 : FOOT_REACH;
  for (const dir of [1, -1]) for (let n = 0; n < N * N; n++) {
    const k = dir > 0 ? n : N * N - 1 - n, i = k % N, j = (k / N) | 0;
    let d = dist[k];
    if (d === 0) continue;
    const pi = i - dir, pj = j - dir;
    if (pi >= 0 && pi < N) d = Math.min(d, dist[k - dir] + CX);
    if (pj >= 0 && pj < N) {
      const o = k - dir * N;
      d = Math.min(d, dist[o] + CZ);
      if (i > 0) d = Math.min(d, dist[o - 1] + diag);
      if (i < N - 1) d = Math.min(d, dist[o + 1] + diag);
    }
    dist[k] = d;
  }
  return dist;
}

/** Signed distance to a smoothed outline, so thin parts and notches cast no ragged edge. */
function outline(solid: Float32Array): Float32Array {
  const sm = blur(solid, 2), inside = (k: number) => sm[k] > 0.5;
  const out = chamfer(inside), inn = chamfer((k) => !inside(k));
  for (let k = 0; k < N * N; k++) out[k] = inside(k) ? 0.025 - inn[k] : out[k] - 0.025;
  return blur(out, 2);
}

/** Build the footprint of a kart. `skip` is a subtree to leave out, such as the driver. */
export function bakeFootprint(root: THREE.Object3D | null, a: KartAnchors, skip: THREE.Object3D | null = null): Footprint {
  let f = field([1, 3].map((i) => ({ x: a.wheels[i][0], z: a.wheels[i][2], r: a.wheelRadius, x0: 9, x1: -9, top: 0 })));
  const real = !!root && rasterize(root, skip, f) > 20 && f.cover.reduce((s, v) => s + Math.min(1, v), 0) > 150;
  if (!real) f = genericField(a);
  const tyres = real ? measureTyres(f, a) : defaultTyres(a);
  const cov = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) {
    cov[k] = Math.min(1, f.cover[k] * 1.3);
    if (cov[k] < 0.08) { cov[k] = 0; f.lo[k] = EMPTY; f.hi[k] = 0; }
    else { f.lo[k] = Math.max(0, f.lo[k]); f.hi[k] = Math.max(f.hi[k], f.lo[k] + 0.04); }
  }
  // The driver fills the open cockpit.
  const occ = field();
  occ.lo.set(f.lo); occ.hi.set(f.hi);
  const ocov = cov.slice();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = cellX(i) / 0.26, z = (cellZ(j) - FIT.seat[2] + 0.1) / 0.36, k = j * N + i;
    if (x * x + z * z < 1) { occ.lo[k] = Math.min(occ.lo[k], 0.3); occ.hi[k] = Math.max(occ.hi[k], 0.95); ocov[k] = 1; }
  }
  const [near, wide] = occlusion(occ, ocov);

  // Outlines of the bodywork without the tyres, which the shader draws exactly.
  const low = new Float32Array(N * N), high = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = Math.abs(cellX(i)), z = cellZ(j);
    if (!cov[k]) continue;
    let tyre = false;
    for (const e of [0, 1]) { const w = a.wheels[e * 2 + 1]; if (Math.abs(x - Math.abs(w[0])) < tyres[e] + 0.03 && Math.abs(z - w[2]) < tyres[e + 2] + 0.03) tyre = true; }
    if (tyre) continue;
    if (f.lo[k] < 0.55) low[k] = cov[k];
    if (f.hi[k] > 0.42 && f.lo[k] < 0.7) high[k] = cov[k];
  }
  const D0 = outline(low), D1 = outline(high);
  const data = new Uint8Array(N * N * 4), q8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, e = Math.min(1, Math.min(i, j, N - 1 - i, N - 1 - j) / 6);
    data[k * 4] = q8(near[k] * e); data[k * 4 + 1] = q8(wide[k] * e);
    data[k * 4 + 2] = q8((D0[k] + FOOT_IN) / (FOOT_IN + FOOT_REACH)); data[k * 4 + 3] = q8((D1[k] + FOOT_IN) / (FOOT_IN + FOOT_REACH));
  }
  return { data, tyres };
}
