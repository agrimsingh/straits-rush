import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector4 } from 'three';

/** Shore distance range stored in the field, metres. */
export const FIELD_MAX_DIST = 56;
const FIELD_MIN_DIST = -16;
const SCATTER_MAX = 0.2;
export const FLOW_MAX = 2;
const N = 384;

export interface Rect { minX: number; minZ: number; maxX: number; maxZ: number }
export interface FieldParams { scatter: readonly [number, number, number]; roughness: number; clarity: number; shoreFoam: number; flow: readonly [number, number] }
export interface FieldSurface extends FieldParams, Rect {
  /** World-space triangles, 6 floats (3 x xz) each. */
  tris: Float32Array;
  /** Optional per-location flow, used instead of `flow` (rivers derived from map data). */
  flowAt?: (x: number, z: number) => [number, number];
}

export function surfaceFromTris(tris: Float32Array, p: FieldParams): FieldSurface {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < tris.length; i += 2) {
    const x = tris[i]!, z = tris[i + 1]!;
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { ...p, tris, minX, minZ, maxX, maxZ };
}

/** Two-pass chamfer distance in texels to the nearest cell equal to `target`. Outside the grid is ignored. */
export function distanceTransform(mask: Uint8Array, n: number, target: 0 | 1): Float32Array {
  const g = distanceSteps(mask, n, target);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

function* distanceSteps(mask: Uint8Array, n: number, target: 0 | 1): Generator<void, Float32Array> {
  const d = new Float32Array(n * n);
  const D = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = mask[i] === target ? 0 : 1e6;
  for (let y = 0, i = 0; y < n; y++) { if (y % 48 === 47) yield; for (let x = 0; x < n; x++, i++) {
    let v = d[i]!;
    if (v === 0) continue;
    if (x > 0 && d[i - 1]! + 1 < v) v = d[i - 1]! + 1;
    if (y > 0) {
      if (d[i - n]! + 1 < v) v = d[i - n]! + 1;
      if (x > 0 && d[i - n - 1]! + D < v) v = d[i - n - 1]! + D;
      if (x < n - 1 && d[i - n + 1]! + D < v) v = d[i - n + 1]! + D;
    }
    d[i] = v;
  } }
  for (let y = n - 1, i = n * n - 1; y >= 0; y--) { if (y % 48 === 47) yield; for (let x = n - 1; x >= 0; x--, i--) {
    let v = d[i]!;
    if (v === 0) continue;
    if (x < n - 1 && d[i + 1]! + 1 < v) v = d[i + 1]! + 1;
    if (y < n - 1) {
      if (d[i + n]! + 1 < v) v = d[i + n]! + 1;
      if (x < n - 1 && d[i + n + 1]! + D < v) v = d[i + n + 1]! + D;
      if (x > 0 && d[i + n - 1]! + D < v) v = d[i + n - 1]! + D;
    }
    d[i] = v;
  } }
  return d;
}

function boxBlur(a: Float32Array, n: number, r: number): Float32Array {
  const tmp = new Float32Array(a.length), out = new Float32Array(a.length);
  const w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? tmp : a, dst = pass ? out : tmp;
    const step = pass ? n : 1, line = pass ? 1 : n;
    for (let l = 0; l < n; l++) {
      const o = l * line;
      let s = src[o]! * (r + 1);
      for (let k = 1; k <= r; k++) s += src[o + Math.min(k, n - 1) * step]!;
      for (let k = 0; k < n; k++) {
        dst[o + k * step] = s * w;
        s += src[o + Math.min(k + r + 1, n - 1) * step]! - src[o + Math.max(k - r, 0) * step]!;
      }
    }
  }
  return out;
}

/** Mark cells whose centre lies inside any triangle. */
export function rasterize(tris: Float32Array, id: number, ids: Uint16Array, n: number, ox: number, oz: number, texel: number, rows = n): void {
  const inv = 1 / texel;
  for (let t = 0; t < tris.length; t += 6) {
    const ax = (tris[t]! - ox) * inv, az = (tris[t + 1]! - oz) * inv;
    const bx = (tris[t + 2]! - ox) * inv, bz = (tris[t + 3]! - oz) * inv;
    const cx = (tris[t + 4]! - ox) * inv, cz = (tris[t + 5]! - oz) * inv;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx)));
    const z0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), z1 = Math.min(rows - 1, Math.ceil(Math.max(az, bz, cz)));
    if (x0 > x1 || z0 > z1) continue;
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const s = area > 0 ? 1 : -1;
    // Expand by a fraction of a texel so cracks between neighbouring meshes close up.
    const e = -0.15;
    const ta = e * Math.hypot(bx - ax, bz - az), tb = e * Math.hypot(cx - bx, cz - bz), tc = e * Math.hypot(ax - cx, az - cz);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, pz = z + 0.5;
      if (s * ((bx - ax) * (pz - az) - (bz - az) * (px - ax)) < ta) continue;
      if (s * ((cx - bx) * (pz - bz) - (cz - bz) * (px - bx)) < tb) continue;
      if (s * ((ax - cx) * (pz - cz) - (az - cz) * (px - cx)) < tc) continue;
      ids[z * n + x] = id;
    }
  }
}

const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);

/**
 * Top-down field shared by every body on one level. Shore distance and blended surface
 * parameters live in one world-space grid, which is what keeps adjacent meshes seamless.
 * Three N x N tiles stacked vertically.
 */
export class WaterField {
  readonly data = new Uint8Array(N * N * 3 * 4);
  private back = new Uint8Array(N * N * 3 * 4);
  readonly texture = new DataTexture(this.data, N, N * 3, RGBAFormat, UnsignedByteType);
  /** origin xz, 1/span, unused */
  readonly rect = new Vector4(0, 0, 1, 0);
  span = 1536;
  hasFlow = false;
  built = false;
  private tight = false;
  private job: Generator<void, void> | null = null;

  constructor() {
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.name = 'water-field';
  }

  get busy(): boolean { return this.job !== null; }

  covers(x: number, z: number): boolean {
    if (!this.built) return false;
    if (this.tight) return true;
    return Math.abs(x - this.rect.x - this.span / 2) < this.span * 0.2 && Math.abs(z - this.rect.y - this.span / 2) < this.span * 0.2;
  }

  /** Queue a rebuild. `known` is the mapped extent; cells beyond it repeat the nearest edge. */
  start(surfaces: FieldSurface[], cx: number, cz: number, known?: Rect): void {
    this.job = surfaces.length ? this.run(surfaces, cx, cz, known) : null;
  }

  /** Advance the queued rebuild for up to `ms` milliseconds. */
  step(ms: number): void {
    if (!this.job) return;
    const end = performance.now() + ms;
    do { if (this.job.next().done) { this.job = null; return; } } while (performance.now() < end);
  }

  build(surfaces: FieldSurface[], cx: number, cz: number, known?: Rect): void {
    this.start(surfaces, cx, cz, known);
    this.step(Infinity);
  }

  /** Shore distance in metres at a world point (for tests and queries). */
  shoreAt(x: number, z: number): number {
    const i = Math.floor((x - this.rect.x) * this.rect.z * N), j = Math.floor((z - this.rect.y) * this.rect.z * N);
    if (i < 0 || j < 0 || i >= N || j >= N) return FIELD_MAX_DIST;
    return FIELD_MIN_DIST + (this.data[(j * N + i) * 4]! / 255) * (FIELD_MAX_DIST - FIELD_MIN_DIST);
  }

  private *run(surfaces: FieldSurface[], cx: number, cz: number, known?: Rect): Generator<void, void> {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const s of surfaces) { minX = Math.min(minX, s.minX); minZ = Math.min(minZ, s.minZ); maxX = Math.max(maxX, s.maxX); maxZ = Math.max(maxZ, s.maxZ); }
    const ext = Math.max(maxX - minX, maxZ - minZ);
    // Small isolated ponds get a tight grid for finer shorelines.
    const tight = !known && ext < 1000;
    const span = tight ? Math.max(96, ext * 1.4) : 1536;
    const texel = span / N, snap = texel * 16;
    const ox = Math.round(((tight ? (minX + maxX) / 2 : cx) - span / 2) / snap) * snap;
    const oz = Math.round(((tight ? (minZ + maxZ) / 2 : cz) - span / 2) / snap) * snap;

    const ids = new Uint16Array(N * N);
    surfaces.forEach((s, i) => {
      if (s.maxX < ox || s.maxZ < oz || s.minX > ox + span || s.minZ > oz + span) return;
      rasterize(s.tris, i + 1, ids, N, ox, oz, texel);
    });
    if (known) {
      const clampI = (lo: number, hi: number, o: number): [number, number] => [Math.ceil((lo - o) / texel) + 1, Math.floor((hi - o) / texel) - 2];
      const [x0, x1] = clampI(known.minX, known.maxX, ox), [z0, z1] = clampI(known.minZ, known.maxZ, oz);
      if (x1 >= 0 && z1 >= 0 && x0 < N && z0 < N) {
        const ax = Math.max(0, x0), bx = Math.min(N - 1, x1), az = Math.max(0, z0), bz = Math.min(N - 1, z1);
        for (let z = 0; z < N; z++) {
          const sz = Math.min(bz, Math.max(az, z));
          for (let x = 0; x < N; x++) {
            if (z === sz && x >= ax && x <= bx) { x = bx; continue; }
            ids[z * N + x] = ids[sz * N + Math.min(bx, Math.max(ax, x))]!;
          }
        }
      }
    }
    yield;
    const mask = new Uint8Array(N * N);
    const seen = new Set<number>();
    for (let i = 0; i < mask.length; i++) { const id = ids[i]!; if (id) { mask[i] = 1; if (id !== ids[i - 1]) seen.add(id); } }
    const dIn = yield* distanceSteps(mask, N, 0);
    yield;
    const dOut = yield* distanceSteps(mask, N, 1);
    yield;
    for (let i = 0; i < dIn.length; i++) dIn[i] = Math.max(FIELD_MIN_DIST - 4, Math.min(FIELD_MAX_DIST + 16, (mask[i] ? dIn[i]! - 0.5 : 0.5 - dOut[i]!) * texel));
    const soft = boxBlur(dIn, N, 1);
    yield;

    const enc = (s: FieldParams, flow = s.flow) => [s.roughness / 2, s.clarity, s.shoreFoam, s.scatter[0] / SCATTER_MAX, s.scatter[1] / SCATTER_MAX, s.scatter[2] / SCATTER_MAX, (flow[0] / FLOW_MAX) * 0.5 + 0.5, (flow[1] / FLOW_MAX) * 0.5 + 0.5];
    const groupOf = new Int16Array(surfaces.length + 1).fill(-1);
    const groups = new Map<string, number>();
    const reps: FieldSurface[] = [];
    for (const id of seen) {
      const s = surfaces[id - 1]!, k = enc(s).map(byte).join() + (s.flowAt ? `@${id}` : '');
      let g = groups.get(k);
      if (g === undefined) { g = reps.length; groups.set(k, g); reps.push(s); }
      groupOf[id] = g;
    }
    if (!reps.length) reps.push(surfaces[0]!);
    const hasFlow = reps.some((r) => r.flowAt || Math.hypot(r.flow[0], r.flow[1]) > 0.02);
    const C = 8, M = N / 4;

    // Parameters vary slowly, so blend them on a quarter-resolution grid.
    let low: Float32Array | null = null;
    const single = enc(reps[0]!);
    if (reps.length > 1 || reps[0]!.flowAt) {
      low = new Float32Array(M * M * C);
      const total = new Float32Array(M * M);
      const r = Math.max(1, Math.round(20 / (texel * 4)));
      const weights: Float32Array[] = [];
      for (let g = 0; g < reps.length; g++) {
        let w: Float32Array = new Float32Array(M * M);
        for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
          const id = ids[z * N + x]!;
          if (id && groupOf[id] === g) w[(z >> 2) * M + (x >> 2)]! += 1 / 16;
        }
        w = boxBlur(boxBlur(boxBlur(w, M, r), M, r), M, r + 1);
        for (let i = 0; i < w.length; i++) total[i]! += w[i]!;
        weights.push(w);
        yield;
      }
      // Beyond the blend radius, so where visible water disagrees with the map, carry on the majority kind.
      let major = 0, most = -1;
      weights.forEach((w, g) => { let s = 0; for (let i = 0; i < w.length; i++) s += w[i]!; if (s > most) { most = s; major = g; } });
      // Coarse flow samples every 8 low cells.
      const F = M / 8 + 1;
      reps.forEach((rep, g) => {
        const p = enc(rep), w = weights[g]!;
        const fl = rep.flowAt ? Array.from({ length: F * F }, (_, i) => rep.flowAt!(ox + (i % F) * 32 * texel, oz + Math.floor(i / F) * 32 * texel)) : null;
        for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) {
          const i = z * M + x, t = total[i]!;
          const mixIn = Math.min(1, t * 20);
          const k = (t > 1e-5 ? (w[i]! / t) * mixIn : 0) + (g === major ? (t > 1e-5 ? 1 - mixIn : 1) : 0);
          if (k <= 0) continue;
          if (fl) {
            const f = fl[Math.round(z / 8) * F + Math.round(x / 8)]!;
            p[6] = (f[0] / FLOW_MAX) * 0.5 + 0.5; p[7] = (f[1] / FLOW_MAX) * 0.5 + 0.5;
          }
          for (let c = 0; c < C; c++) low![i * C + c]! += p[c]! * k;
        }
      });
      yield;
    }

    const out = this.back;
    const range = FIELD_MAX_DIST - FIELD_MIN_DIST;
    for (let z = 0; z < N; z++) {
      if (z % 96 === 95) yield;
      const fz = Math.min(M - 1.001, Math.max(0, (z + 0.5) / 4 - 0.5)), z0 = Math.floor(fz), tz = fz - z0;
      for (let x = 0; x < N; x++) {
        const i = z * N + x;
        let v = single;
        if (low) {
          const fx = Math.min(M - 1.001, Math.max(0, (x + 0.5) / 4 - 0.5)), x0 = Math.floor(fx), tx = fx - x0;
          const a = (z0 * M + x0) * C, b = a + C, c2 = a + M * C, d = c2 + C;
          v = tmpParams;
          for (let c = 0; c < C; c++) v[c] = (low[a + c]! * (1 - tx) + low[b + c]! * tx) * (1 - tz) + (low[c2 + c]! * (1 - tx) + low[d + c]! * tx) * tz;
        }
        let o = i * 4;
        out[o] = byte((soft[i]! - FIELD_MIN_DIST) / range); out[o + 1] = byte(v[0]!); out[o + 2] = byte(v[1]!); out[o + 3] = byte(v[2]!);
        o += N * N * 4;
        out[o] = byte(v[3]!); out[o + 1] = byte(v[4]!); out[o + 2] = byte(v[5]!); out[o + 3] = 255;
        o += N * N * 4;
        out[o] = byte(v[6]!); out[o + 1] = byte(v[7]!); out[o + 2] = 0; out[o + 3] = 255;
      }
    }
    this.data.set(out);
    this.texture.needsUpdate = true;
    this.span = span; this.tight = tight; this.hasFlow = hasFlow; this.built = true;
    this.rect.set(ox, oz, 1 / span, 0);
  }

  dispose(): void { this.job = null; this.texture.dispose(); }
}

const tmpParams = new Array<number>(8).fill(0);

export const FIELD_GLSL = /* glsl */ `
#define WF_MIN_DIST ${FIELD_MIN_DIST.toFixed(1)}
#define WF_MAX_DIST ${FIELD_MAX_DIST.toFixed(1)}
#define WF_SCATTER ${SCATTER_MAX.toFixed(3)}
#define WF_FLOW ${FLOW_MAX.toFixed(2)}
#define WF_N ${N.toFixed(1)}
`;
