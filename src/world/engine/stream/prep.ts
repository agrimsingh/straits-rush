/** Geometry preparation that runs in the worker so the main thread only uploads. No three.js. */
import type { MeshData, TileBuildOutput } from '../../../core/world-types';

export interface PrepOpts { normals?: boolean; merge?: boolean }
type Arr = Float32Array | Uint8Array | Uint16Array;

export function meshArrays(m: MeshData): ArrayBufferView[] {
  const out: (ArrayBufferView | undefined)[] = [m.positions, m.normals, m.uvs, m.colors, m.indices, m.instances, m.instanceColors];
  if (m.attributes) for (const k in m.attributes) out.push(m.attributes[k].data);
  return out.filter((a): a is ArrayBufferView => !!a);
}

/** Same result as BufferGeometry.computeVertexNormals. */
export function computeNormals(p: Float32Array, idx?: Uint32Array | Uint16Array): Float32Array {
  const n = new Float32Array(p.length), count = idx ? idx.length : p.length / 3;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + 1] : i + 1) * 3, c = (idx ? idx[i + 2] : i + 2) * 3;
    const bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c] - bx, cy = p[c + 1] - by, cz = p[c + 2] - bz, ax = p[a] - bx, ay = p[a + 1] - by, az = p[a + 2] - bz;
    let x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    if (idx) { n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z; }
    else {
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      for (const o of [a, b, c]) { n[o] = x; n[o + 1] = y; n[o + 2] = z; }
    }
  }
  if (idx) for (let i = 0; i < n.length; i += 3) {
    const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

export function computeBounds(m: MeshData) {
  const p = m.positions;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, r2 = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i] - cx, dy = p[i + 1] - cy, dz = p[i + 2] - cz, d = dx * dx + dy * dy + dz * dz;
    if (d > r2) r2 = d;
  }
  let r = Math.sqrt(r2);
  const I = m.instances;
  if (I && I.length >= 16) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < I.length; i += 16) {
      const s = r * Math.sqrt(Math.max(I[i] ** 2 + I[i + 1] ** 2 + I[i + 2] ** 2, I[i + 4] ** 2 + I[i + 5] ** 2 + I[i + 6] ** 2, I[i + 8] ** 2 + I[i + 9] ** 2 + I[i + 10] ** 2));
      for (let k = 0; k < 3; k++) {
        const v = I[i + k] * cx + I[i + 4 + k] * cy + I[i + 8 + k] * cz + I[i + 12 + k];
        if (v - s < lo[k]) lo[k] = v - s;
        if (v + s > hi[k]) hi[k] = v + s;
      }
    }
    [x0, y0, z0] = lo; [x1, y1, z1] = hi;
    cx = (x0 + x1) / 2; cy = (y0 + y1) / 2; cz = (z0 + z1) / 2;
    r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
  }
  m.box = [x0, y0, z0, x1, y1, z1];
  m.bounds = [cx, cy, cz, r];
}

const colorSize = (m: MeshData) => (m.colors ? m.colors.length / (m.positions.length / 3) : 0);

function mergeKey(m: MeshData) {
  const attrs = Object.entries(m.attributes ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, a]) => `${k}:${a.itemSize}:${a.data.constructor.name}:${!!a.normalized}`);
  return [m.material, JSON.stringify(m.materialOpts ?? {}), !!m.normals, !!m.uvs, colorSize(m), m.castShadow, m.receiveShadow, m.maxDistance, attrs.join(',')].join('|');
}

function concat<T extends Arr>(parts: T[], Ctor: new (n: number) => T): T {
  const out = new Ctor(parts.reduce((s, a) => s + a.length, 0)) as any;
  let o = 0;
  for (const a of parts) { out.set(a, o); o += a.length; }
  return out;
}

/** Concatenate meshes that share material, layout and flags. Instanced meshes pass through. */
export function mergeMeshData(list: MeshData[]): MeshData[] {
  const groups = new Map<string, MeshData[]>(), out: MeshData[] = [];
  for (const m of list) {
    if (m.instances || !m.positions.length) { out.push(m); continue; }
    const k = mergeKey(m), g = groups.get(k);
    if (g) g.push(m); else groups.set(k, [m]);
  }
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]); continue; }
    const f = g[0], nv = g.reduce((s, m) => s + m.positions.length / 3, 0), ni = g.reduce((s, m) => s + (m.indices?.length ?? m.positions.length / 3), 0);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v = 0, o = 0;
    for (const m of g) {
      const c = m.positions.length / 3, n = m.indices?.length ?? c;
      for (let i = 0; i < n; i++) idx[o++] = (m.indices ? m.indices[i] : i) + v;
      v += c;
    }
    const r: MeshData = { ...f, positions: concat(g.map((m) => m.positions), Float32Array), indices: idx, bounds: undefined, box: undefined };
    if (f.normals) r.normals = concat(g.map((m) => m.normals!), Float32Array);
    if (f.uvs) r.uvs = concat(g.map((m) => m.uvs!), Float32Array);
    if (f.colors) r.colors = concat(g.map((m) => m.colors!), Float32Array);
    if (f.attributes) {
      r.attributes = {};
      for (const [k, a] of Object.entries(f.attributes)) r.attributes[k] = { ...a, data: concat(g.map((m) => m.attributes![k].data), a.data.constructor as any) };
    }
    out.push(r);
  }
  return out;
}

export function prepareOutput<T extends TileBuildOutput | null>(out: T, o: PrepOpts = {}): T {
  if (!out?.meshes) return out;
  if (o.merge) out.meshes = mergeMeshData(out.meshes);
  for (const m of out.meshes) {
    if (!m.positions?.length) continue;
    if (o.normals && !m.normals) m.normals = computeNormals(m.positions, m.indices);
    if (!m.bounds || !m.box) computeBounds(m);
  }
  return out;
}
