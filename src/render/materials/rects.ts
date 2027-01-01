import * as THREE from 'three';

/**
 * Extents of flat faces, so weathering, lane wear and window interiors can follow the geometry.
 * Derived once per geometry, shortly after its first draw, and stored as two extra vertex attributes:
 *  srmRect: (a, b, lenA, lenB) position inside the face rectangle and its size, object units.
 *  srmAxis: (axisA.xyz, rectFill) object-space direction of `a`. `b` runs along cross(normal, axisA).
 * Faces that are not flat or where vertices are shared across planes get zeros.
 */
const MAX_TRIS = 10000;
const done = new WeakSet<THREE.BufferGeometry>();

export const hasRects = (geometry: THREE.BufferGeometry) => done.has(geometry);

/** Call outside a draw: three.js uploads attributes before drawing, and one added mid-frame stays unbound. */
export function ensureRects(geometry: THREE.BufferGeometry, object: THREE.Object3D): number {
  if (done.has(geometry)) return 0;
  done.add(geometry);
  const o = object as any;
  // Attributes copied in by a merge can be stale after transforms, so they are always rebuilt.
  geometry.deleteAttribute('srmRect'); geometry.deleteAttribute('srmAxis');
  if (o.isSkinnedMesh || o.isBatchedMesh) return 0;
  const pos = geometry.attributes.position as THREE.BufferAttribute | undefined;
  const nrm = geometry.attributes.normal as THREE.BufferAttribute | undefined;
  if (!pos || !nrm || (pos as any).isGLBufferAttribute || pos.usage === THREE.DynamicDrawUsage) return 0;
  if (Object.keys(geometry.morphAttributes).length) return 0;
  const out = computeRects(geometry);
  if (out) {
    geometry.setAttribute('srmRect', new THREE.BufferAttribute(out.rect, 4));
    geometry.setAttribute('srmAxis', new THREE.BufferAttribute(out.axis, 4));
  }
  const nt = (geometry.index ?? pos).count / 3;
  return nt > MAX_TRIS ? 0 : nt;
}

export function computeRects(geometry: THREE.BufferGeometry): { rect: Float32Array; axis: Float32Array } | null {
  const pos = geometry.attributes.position!, nrm = geometry.attributes.normal!, index = geometry.index;
  const nt = Math.floor((index ? index.count : pos.count) / 3), nv = pos.count;
  if (nt < 2 || nt > MAX_TRIS) return null;
  const vi = (t: number, k: number) => (index ? index.getX(t * 3 + k) : t * 3 + k);

  const P = new Float32Array(nv * 3);
  let ext = 0;
  for (let i = 0; i < nv; i++) {
    P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i);
    ext = Math.max(ext, Math.abs(P[i * 3]!), Math.abs(P[i * 3 + 1]!), Math.abs(P[i * 3 + 2]!));
  }
  const q = 1 / Math.max(1e-4, ext * 2e-6);

  const T = new Float64Array(nt * 4), area = new Float64Array(nt), flat = new Uint8Array(nt);
  const parent = new Int32Array(nt);
  const find = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
  const seen = new Map<number, number[]>();

  for (let t = 0; t < nt; t++) {
    parent[t] = t;
    const a = vi(t, 0) * 3, b = vi(t, 1) * 3, c = vi(t, 2) * 3;
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
    const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    nx /= l; ny /= l; nz /= l;
    area[t] = l / 2;
    let smooth = false;
    for (let k = 0; k < 3; k++) {
      const i = vi(t, k), d = nrm.getX(i) * nx + nrm.getY(i) * ny + nrm.getZ(i) * nz;
      if (Math.abs(d) < 0.995) { smooth = true; break; }
      if (d < 0) { nx = -nx; ny = -ny; nz = -nz; }
    }
    if (smooth) continue;
    flat[t] = 1;
    T[t * 4] = nx; T[t * 4 + 1] = ny; T[t * 4 + 2] = nz; T[t * 4 + 3] = nx * P[a]! + ny * P[a + 1]! + nz * P[a + 2]!;
    for (let k = 0; k < 3; k++) {
      const o = vi(t, k) * 3;
      const key = (Math.imul(Math.round(P[o]! * q), 73856093) ^ Math.imul(Math.round(P[o + 1]! * q), 19349663) ^ Math.imul(Math.round(P[o + 2]! * q), 83492791)) | 0;
      const list = seen.get(key);
      if (!list) { seen.set(key, [t]); continue; }
      let joined = false;
      for (const s of list) {
        const dd = T[s * 4]! * nx + T[s * 4 + 1]! * ny + T[s * 4 + 2]! * nz;
        if (dd > 0.999 && Math.abs(T[s * 4 + 3]! - T[t * 4 + 3]!) * q < 50) { parent[find(t)] = find(s); joined = true; break; }
      }
      if (!joined) list.push(t);
    }
  }

  const groups = new Map<number, number[]>();
  for (let t = 0; t < nt; t++) {
    if (!flat[t]) continue;
    const r = find(t), g = groups.get(r);
    if (g) g.push(t); else groups.set(r, [t]);
  }

  const rect = new Float32Array(nv * 4), axis = new Float32Array(nv * 4), owner = new Int32Array(nv).fill(-1);
  const n = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), e1 = new THREE.Vector3(), cand = new THREE.Vector3(), cb = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  const dotv = (v: THREE.Vector3, i: number) => v.x * P[i * 3]! + v.y * P[i * 3 + 1]! + v.z * P[i * 3 + 2]!;
  let any = false;

  for (const [root, tris] of groups) {
    if (tris.length < 2) continue;
    n.set(T[root * 4]!, T[root * 4 + 1]!, T[root * 4 + 2]!);
    const verts = new Set<number>();
    let sum = 0;
    for (const t of tris) { sum += area[t]!; for (let k = 0; k < 3; k++) verts.add(vi(t, k)); }
    const bounds = (a: THREE.Vector3, b: THREE.Vector3) => {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const i of verts) {
        const x = dotv(a, i), y = dotv(b, i);
        if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y;
      }
      return [a0, a1, b0, b1] as const;
    };
    const wallLike = Math.abs(n.y) < 0.7;
    A.crossVectors(wallLike ? Y : X, n).normalize();
    B.crossVectors(n, A);
    let bb = bounds(A, B);
    if (!wallLike) {
      // Try a few edge directions so rotated floor slabs get a tight rectangle.
      let best = (bb[1] - bb[0]) * (bb[3] - bb[2]);
      const step = Math.max(1, Math.floor(tris.length / 12));
      for (let s = 0; s < tris.length && sum < best * 0.98; s += step) {
        const t = tris[s]!;
        for (let k = 0; k < 3; k++) {
          const i = vi(t, k) * 3, j = vi(t, (k + 1) % 3) * 3;
          cand.set(P[j]! - P[i]!, P[j + 1]! - P[i + 1]!, P[j + 2]! - P[i + 2]!).normalize();
          cb.crossVectors(n, cand);
          const r = bounds(cand, cb), ar = (r[1] - r[0]) * (r[3] - r[2]);
          if (ar < best * 0.98) { best = ar; bb = r; A.copy(cand); B.copy(cb); }
        }
      }
    }
    e1.set(bb[1] - bb[0], bb[3] - bb[2], 0);
    if (e1.x < 1e-6 || e1.y < 1e-6) continue;
    const fill = Math.min(1, sum / (e1.x * e1.y));
    for (const i of verts) {
      if (owner[i]! >= 0) { owner[i] = -2; continue; }
      owner[i] = root;
      rect.set([dotv(A, i) - bb[0], dotv(B, i) - bb[2], e1.x, e1.y], i * 4);
      axis.set([A.x, A.y, A.z, fill], i * 4);
    }
    any = true;
  }
  if (!any) return null;
  // Drop regions whose vertices are shared with anything else.
  const bad = new Set<number>();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const i = vi(t, k);
    if (owner[i] === -2 || (!flat[t] && owner[i]! >= 0 && area[t]! > 0)) {
      if (flat[t]) bad.add(find(t));
      if (owner[i]! >= 0) bad.add(owner[i]!);
    }
  }
  if (bad.size) for (let i = 0; i < nv; i++) if (owner[i] === -2 || bad.has(owner[i]!)) { rect.fill(0, i * 4, i * 4 + 4); axis.fill(0, i * 4, i * 4 + 4); }
  return { rect, axis };
}
