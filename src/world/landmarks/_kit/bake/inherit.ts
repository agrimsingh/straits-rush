// Light for geometry that has no lightmap charts of its own: each vertex borrows the coordinates of the
// nearest point on a baked surface.
import * as THREE from 'three';
import { surfaceAt } from '../material';
import { grow } from './format';

const CELL = 2;
const REACH = 8;
/** Step inside the triangle so filtering never lands on the chart edge. */
const INSET = 0.08;

const cellKey = (x: number, y: number, z: number) => ((x + 4096) * 8192 + (y + 4096)) * 8192 + (z + 4096);

/** Spatial index over baked triangles. */
export class BakeSampler {
  private P: Float32Array; private N: Float32Array; private U: Float32Array;
  private cells = new Map<number, number[]>();
  /** Occupancy at REACH scale, so points far from any baked surface fail at once. */
  private coarse = new Set<number>();
  private seen: Int32Array;
  private stamp = 0;
  readonly count: number;

  /** Index the baked triangles of `meshes`, optionally only those near `within`. */
  constructor(meshes: readonly THREE.Mesh[], within?: THREE.Box3) {
    const P: number[] = [], N: number[] = [], U: number[] = [];
    const box = within?.clone().expandByScalar(REACH);
    for (const m of meshes) {
      const g = m.geometry, L = g.attributes.lmBake, I = g.index;
      if (!L || !I) continue;
      const pos = g.attributes.position.array as Float32Array, nrm = g.attributes.normal;
      for (let i = 0; i < I.count; i += 3) {
        const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2);
        if (L.getX(a) <= 0 || L.getX(b) <= 0 || L.getX(c) <= 0) continue;
        const A = a * 3, B = b * 3, C = c * 3;
        const x0 = Math.min(pos[A], pos[B], pos[C]), x1 = Math.max(pos[A], pos[B], pos[C]);
        const y0 = Math.min(pos[A + 1], pos[B + 1], pos[C + 1]), y1 = Math.max(pos[A + 1], pos[B + 1], pos[C + 1]);
        const z0 = Math.min(pos[A + 2], pos[B + 2], pos[C + 2]), z1 = Math.max(pos[A + 2], pos[B + 2], pos[C + 2]);
        if (box && (x1 < box.min.x || x0 > box.max.x || y1 < box.min.y || y0 > box.max.y || z1 < box.min.z || z0 > box.max.z)) continue;
        const t = P.length / 9;
        const cu = (L.getX(a) + L.getX(b) + L.getX(c)) / 3, cv = (L.getY(a) + L.getY(b) + L.getY(c)) / 3;
        for (const v of [a, b, c]) {
          P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
          U.push(L.getX(v) + (cu - L.getX(v)) * INSET, L.getY(v) + (cv - L.getY(v)) * INSET);
        }
        N.push(nrm.getX(a), nrm.getY(a), nrm.getZ(a));
        const lo = (v: number, min: number | undefined) => Math.floor(Math.max(v, min ?? -Infinity) / CELL);
        const hi = (v: number, max: number | undefined) => Math.floor(Math.min(v, max ?? Infinity) / CELL);
        for (let x = Math.floor(Math.max(x0, box?.min.x ?? -Infinity) / REACH); x <= Math.floor(Math.min(x1, box?.max.x ?? Infinity) / REACH); x++)
          for (let y = Math.floor(Math.max(y0, box?.min.y ?? -Infinity) / REACH); y <= Math.floor(Math.min(y1, box?.max.y ?? Infinity) / REACH); y++)
            for (let z = Math.floor(Math.max(z0, box?.min.z ?? -Infinity) / REACH); z <= Math.floor(Math.min(z1, box?.max.z ?? Infinity) / REACH); z++) this.coarse.add(cellKey(x, y, z));
        for (let x = lo(x0, box?.min.x); x <= hi(x1, box?.max.x); x++)
          for (let y = lo(y0, box?.min.y); y <= hi(y1, box?.max.y); y++)
            for (let z = lo(z0, box?.min.z); z <= hi(z1, box?.max.z); z++) {
              const k = cellKey(x, y, z), list = this.cells.get(k);
              if (list) list.push(t); else this.cells.set(k, [t]);
            }
      }
    }
    this.P = Float32Array.from(P); this.N = Float32Array.from(N); this.U = Float32Array.from(U);
    this.count = N.length / 3;
    this.seen = new Int32Array(this.count);
  }

  /** Write the lightmap coordinates nearest (x, y, z) into out. Returns false when nothing is in reach. */
  sample(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: [number, number]): boolean {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL);
    const { P, N, U, seen } = this;
    const X = Math.floor(x / REACH), Y = Math.floor(y / REACH), Z = Math.floor(z / REACH);
    let near = false;
    for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++) for (let k = -1; k <= 1; k++) if (this.coarse.has(cellKey(X + i, Y + j, Z + k))) { near = true; break; }
    if (!near) return false;
    const stamp = ++this.stamp;
    let best = Infinity, bt = -1, bu = 0, bv = 0;
    const R = Math.ceil(REACH / CELL);
    for (let r = 0; r <= R; r++) {
      // Everything in this shell is at least (r - 1) cells away.
      if (bt >= 0 && (r - 1) * CELL > best) break;
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
        const edge = Math.abs(i) === r || Math.abs(j) === r;
        for (let k = -r; k <= r; k += edge || r === 0 ? 1 : 2 * r) {
          const list = this.cells.get(cellKey(cx + i, cy + j, cz + k));
          if (!list) continue;
          for (const t of list) {
            if (seen[t] === stamp) continue;
            seen[t] = stamp;
            const o = t * 9;
            const ax = P[o], ay = P[o + 1], az = P[o + 2];
            const e1x = P[o + 3] - ax, e1y = P[o + 4] - ay, e1z = P[o + 5] - az;
            const e2x = P[o + 6] - ax, e2y = P[o + 7] - ay, e2z = P[o + 8] - az;
            const lim = best < REACH ? best : REACH;
            if (x < ax + Math.min(0, e1x, e2x) - lim || x > ax + Math.max(0, e1x, e2x) + lim || y < ay + Math.min(0, e1y, e2y) - lim || y > ay + Math.max(0, e1y, e2y) + lim
              || z < az + Math.min(0, e1z, e2z) - lim || z > az + Math.max(0, e1z, e2z) + lim) continue;
            closest(x - ax, y - ay, z - az, e1x, e1y, e1z, e2x, e2y, e2z);
            const dx = x - ax - e1x * W[0] - e2x * W[1], dy = y - ay - e1y * W[0] - e2y * W[1], dz = z - az - e1z * W[0] - e2z * W[1];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d > REACH) continue;
            // Prefer surfaces facing the same way and lying behind the point.
            const n = t * 3, face = N[n] * nx + N[n + 1] * ny + N[n + 2] * nz, side = N[n] * dx + N[n + 1] * dy + N[n + 2] * dz;
            const score = d + 0.15 * (1 - face) + (side < -0.05 ? 0.5 : 0);
            if (score < best) { best = score; bt = t; bu = W[0]; bv = W[1]; }
          }
        }
      }
    }
    if (bt < 0) return false;
    const q = bt * 6, w = 1 - bu - bv;
    out[0] = U[q] * w + U[q + 2] * bu + U[q + 4] * bv;
    out[1] = U[q + 1] * w + U[q + 3] * bu + U[q + 5] * bv;
    return true;
  }
}

const W = [0, 0];
/** Barycentric weights (of e1, e2) of the point on triangle (0, e1, e2) closest to p. */
function closest(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const d1 = ax * px + ay * py + az * pz, d2 = bx * px + by * py + bz * pz;
  if (d1 <= 0 && d2 <= 0) { W[0] = 0; W[1] = 0; return; }
  let qx = px - ax, qy = py - ay, qz = pz - az;
  const d3 = ax * qx + ay * qy + az * qz, d4 = bx * qx + by * qy + bz * qz;
  if (d3 >= 0 && d4 <= d3) { W[0] = 1; W[1] = 0; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { W[0] = d1 / (d1 - d3); W[1] = 0; return; }
  qx = px - bx; qy = py - by; qz = pz - bz;
  const d5 = ax * qx + ay * qy + az * qz, d6 = bx * qx + by * qy + bz * qz;
  if (d6 >= 0 && d5 <= d6) { W[0] = 0; W[1] = 1; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { W[0] = 0; W[1] = d2 / (d2 - d6); return; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); W[0] = 1 - w; W[1] = w; return; }
  const den = 1 / (va + vb + vc);
  W[0] = vb * den; W[1] = vc * den;
}

/** Long pieces take a fresh sample every this many metres. */
const SPAN = 2;

/**
 * Give `targets` lightmap coordinates borrowed from `sources`. Each connected piece, or each SPAN-sized stretch
 * of a long one, takes one sample, because interpolating between unrelated charts would read arbitrary texels.
 * Returns the number of vertices lit.
 */
export function inheritBake(sources: readonly THREE.Mesh[], targets: readonly THREE.Mesh[], only?: (vertex: number, g: THREE.BufferGeometry) => boolean): number {
  if (!targets.length) return 0;
  const box = new THREE.Box3();
  for (const t of targets) { if (!t.geometry.boundingBox) t.geometry.computeBoundingBox(); box.union(t.geometry.boundingBox!); }
  const s = new BakeSampler(sources, box);
  if (!s.count) return 0;
  let lit = 0;
  const uv: [number, number] = [0, 0];
  for (const t of targets) {
    const g = t.geometry, pos = g.attributes.position.array as Float32Array, nrm = g.attributes.normal, I = g.index!.array as Uint32Array;
    const n = pos.length / 3, par = new Int32Array(n), prev = only ? g.attributes.lmBake : undefined;
    const take = new Uint8Array(n).fill(only ? 0 : 1);
    if (only) for (let i = 0; i < n; i++) if (only(i, g) && !(prev && prev.getX(i) > 0)) take[i] = 1;
    for (let i = 0; i < n; i++) par[i] = i;
    const find = (a: number) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) par[b] = a; };
    // Faces of one box share positions but not vertices.
    let cap = 16; while (cap < n * 2) cap *= 2;
    const weld = new Int32Array(cap).fill(-1), mask = cap - 1, Q = new Int32Array(n * 3);
    for (let i = 0; i < n; i++) {
      if (!take[i]) continue;
      const qx = Math.round(pos[i * 3] * 500), qy = Math.round(pos[i * 3 + 1] * 500), qz = Math.round(pos[i * 3 + 2] * 500);
      Q[i * 3] = qx; Q[i * 3 + 1] = qy; Q[i * 3 + 2] = qz;
      let h = Math.imul(Math.imul(qx, 0x9e3779b1) ^ Math.imul(qy, 0x85ebca6b) ^ Math.imul(qz, 0xc2b2ae35), 0x27d4eb2f);
      for (h = (h ^ (h >>> 15)) & mask; ; h = (h + 1) & mask) {
        const w = weld[h];
        if (w < 0) { weld[h] = i; break; }
        if (Q[w * 3] === qx && Q[w * 3 + 1] === qy && Q[w * 3 + 2] === qz) { join(w, i); break; }
      }
    }
    for (let i = 0; i < I.length; i += 3) if (take[I[i]]) { join(I[i], I[i + 1]); join(I[i], I[i + 2]); }
    const ext = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) if (take[i] && par[i] === i) { ext.fill(Infinity, i * 6, i * 6 + 3); ext.fill(-Infinity, i * 6 + 3, i * 6 + 6); }
    for (let i = 0; i < n; i++) {
      if (!take[i]) continue;
      const o = find(i) * 6;
      for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < ext[o + k]) ext[o + k] = v; if (v > ext[o + 3 + k]) ext[o + 3 + k] = v; }
    }
    // Cluster triangles.
    const ids = new Map<number, number>(), acc: number[] = [], owner = new Int32Array(n).fill(-1), cl = new Int32Array(I.length / 3);
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i], b = I[i + 1], c = I[i + 2];
      if (!take[a]) continue;
      const r = find(a), o = r * 6;
      const x = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3, y = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3, z = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3;
      const cell = (v: number, k: number) => { const e = ext[o + 3 + k] - ext[o + k]; return e <= SPAN * 1.5 ? 0 : Math.min(Math.floor(((v - ext[o + k]) / e) * Math.min(Math.round(e / SPAN), 256)), 255); };
      const key = r * 16777216 + cell(x, 0) * 65536 + cell(y, 1) * 256 + cell(z, 2);
      let id = ids.get(key);
      if (id === undefined) { id = acc.length / 7; ids.set(key, id); acc.push(0, 0, 0, 0, 0, 0, 0); }
      cl[i / 3] = id;
      const q = id * 7;
      acc[q] += x; acc[q + 1] += y; acc[q + 2] += z; acc[q + 3] += nrm.getX(a); acc[q + 4] += nrm.getY(a); acc[q + 5] += nrm.getZ(a); acc[q + 6]++;
    }
    const got = new Uint16Array((acc.length / 7) * 2);
    // Crowded pieces within half a metre share one lookup.
    const shared = new Map<number, number>();
    for (let id = 0; id < acc.length / 7; id++) {
      const q = id * 7, c = acc[q + 6], l = Math.hypot(acc[q + 3], acc[q + 4], acc[q + 5]) || 1;
      const x = acc[q] / c, y = acc[q + 1] / c, z = acc[q + 2] / c, nx = acc[q + 3] / l, ny = acc[q + 4] / l, nz = acc[q + 5] / l;
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      const face = Math.max(ax, ay, az) < 0.6 ? 0 : ax > ay && ax > az ? (nx > 0 ? 1 : 2) : ay > az ? (ny > 0 ? 3 : 4) : nz > 0 ? 5 : 6;
      const k = cellKey(Math.floor(x * 2), Math.floor(y * 2), Math.floor(z * 2)) * 7 + face, o = shared.get(k);
      if (o !== undefined) { got[id * 2] = got[o * 2]; got[id * 2 + 1] = got[o * 2 + 1]; continue; }
      shared.set(k, id);
      if (s.sample(x, y, z, nx, ny, nz, uv)) {
        got[id * 2] = Math.max(1, Math.round(uv[0] * 65535)); got[id * 2 + 1] = Math.round(uv[1] * 65535);
      }
    }
    const extra: number[] = [], extraCl: number[] = [], dup = new Map<number, number>();
    for (let i = 0; i < I.length; i++) {
      const v = I[i], id = cl[(i / 3) | 0];
      if (!take[v]) continue;
      if (owner[v] < 0) owner[v] = id;
      if (owner[v] === id) continue;
      const k = v * 1048576 + id;
      let w = dup.get(k);
      if (w === undefined) { w = n + extra.length; dup.set(k, w); extra.push(v); extraCl.push(id); }
      I[i] = w;
    }
    const kept = prev ? Uint16Array.from(prev.array as Uint16Array) : null;
    if (extra.length) {
      const e = Uint32Array.from(extra);
      for (const k of Object.keys(g.attributes)) g.setAttribute(k, grow(g.attributes[k], e));
      g.index!.needsUpdate = true;
      g.dispose();
    }
    const out = new Uint16Array((n + extra.length) * 2);
    if (kept) out.set(kept);
    for (let i = 0; i < n + extra.length; i++) {
      const id = i < n ? owner[i] : extraCl[i - n];
      if (id < 0) continue;
      out[i * 2] = got[id * 2]; out[i * 2 + 1] = got[id * 2 + 1];
      if (out[i * 2]) lit++;
    }
    g.setAttribute('lmBake', new THREE.BufferAttribute(out, 2, true));
  }
  return lit;
}

const inherits = (i: number) => { const b = surfaceAt(i)?.spec.bake; return !!b && !!b.inherit; };
/** Whether any vertex of the geometry asks to borrow light. */
export function wantsInherit(g: THREE.BufferGeometry): boolean {
  const a = g.attributes.lmInfo?.array;
  if (!a) return false;
  let last = -1;
  for (let i = 0; i < a.length; i += 3) if (a[i] !== last) { last = a[i]; if (inherits(last)) return true; }
  return false;
}
/** Borrow light for vertices whose surface sets `bake.inherit`, or with `all` for every vertex left without a chart. */
export function inheritMembers(sources: readonly THREE.Mesh[], meshes: readonly THREE.Mesh[], all = false): number {
  if (all) return inheritBake(sources, meshes, (i, g) => surfaceAt(g.attributes.lmInfo.getX(i))?.spec.bake !== false);
  return inheritBake(sources, meshes.filter((m) => wantsInherit(m.geometry)), (i, g) => inherits(g.attributes.lmInfo.getX(i)));
}

/** One borrowed sample per instance. */
export function inheritInstances(sources: readonly THREE.Mesh[], meshes: readonly THREE.InstancedMesh[]): number {
  if (!meshes.length) return 0;
  const s = new BakeSampler(sources);
  if (!s.count) return 0;
  const uv: [number, number] = [0, 0], M = new THREE.Matrix4(), c = new THREE.Vector3(), mid = new THREE.Vector3();
  let lit = 0;
  for (const m of meshes) {
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox!.getCenter(mid);
    m.updateMatrix();
    const out = new Uint16Array(m.instanceMatrix.count * 2);
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M);
      c.copy(mid).applyMatrix4(M).applyMatrix4(m.matrix);
      if (!s.sample(c.x, c.y, c.z, 0, 0, 0, uv)) continue;
      out[i * 2] = Math.max(1, Math.round(uv[0] * 65535)); out[i * 2 + 1] = Math.round(uv[1] * 65535); lit++;
    }
    g.setAttribute('lmBake', new THREE.InstancedBufferAttribute(out, 2, true));
  }
  return lit;
}
