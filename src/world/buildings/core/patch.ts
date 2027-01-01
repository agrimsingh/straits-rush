// Self-contained pieces of the close tier, built apart from the base mesh they decorate.
import { FACADE_FLOATS } from './facade';
import { FM_GLASS, FM_GLASS_BARS } from './scans';
import { K_FACADE, K_TEXT, K_WEAR } from './sink';
import type { CloseChunk, MeshData } from './sink';

export const SHADOW = {
  /** smallest triangle area (m²) kept as a caster when a chunk replaces its base casters */
  swap: 0.012,
  /** smallest triangle area added as a caster on top of kept base casters */
  extra: 0.08,
};

export interface PatchChunk {
  box: CloseChunk['box'];
  /** close geometry in PatchData.idx */
  start: number; count: number;
  /** copy of the replaced base geometry in PatchData.idx */
  bstart: number; bcount: number;
  /** [start, count, ...] ranges of the base mesh hidden while shown */
  hide: number[];
  /** casters in PatchData.cast: used near the camera */
  cstart: number; ccount: number;
  /** true when the replaced base geometry stays the caster */
  keep: boolean;
  frontage?: string;
  reach?: number;
  /** first base index of the building this chunk belongs to */
  owner: number;
}

export interface PatchData {
  ox: number; oz: number;
  pos: Float32Array; nrm: Int8Array; uv: Float32Array; tint: Uint8Array; kind: Uint8Array; slot: Float32Array;
  facades: Float32Array;
  idx: Uint32Array; cast: Uint32Array;
  chunks: PatchChunk[];
}

const f32 = new Float32Array(1), i32 = new Int32Array(f32.buffer);
function triHash(P: Float32Array, I: ArrayLike<number>, i: number) {
  let h = 0x811c9dc5;
  for (let k = 0; k < 3; k++) {
    const v = I[i + k] * 3;
    for (let q = 0; q < 3; q++) { f32[0] = P[v + q]; h = Math.imul(h ^ i32[0], 0x01000193); h ^= h >>> 15; }
  }
  return h | 0;
}
/** Order-sensitive signature of a run of triangles. */
export function spanSig(P: Float32Array, I: ArrayLike<number>, from: number, to: number) {
  let h = to - from;
  for (let i = from; i < to; i += 3) h = Math.imul(h ^ triHash(P, I, i), 0x9e3779b1) ^ (h >>> 13);
  return h | 0;
}

/**
 * Map triangles of one build of a building onto another build of it.
 * Returns, for each triangle of `src`, the index offset in `dst`, or -1.
 */
export function matchTris(src: MeshData, dst: MeshData): Int32Array {
  const n = src.idx.length / 3, out = new Int32Array(n).fill(-1), map = new Map<number, number[]>();
  for (let i = dst.idx.length - 3; i >= 0; i -= 3) { const h = triHash(dst.pos, dst.idx, i), l = map.get(h); if (l) l.push(i); else map.set(h, [i]); }
  for (let t = 0; t < n; t++) { const l = map.get(triHash(src.pos, src.idx, t * 3)); if (l?.length) out[t] = l.pop()!; }
  return out;
}

function triArea(P: Float32Array, a: number, b: number, c: number) {
  a *= 3; b *= 3; c *= 3;
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  return 0.5 * Math.sqrt(x * x + y * y + z * z);
}

/** Whether close geometry sits behind the large faces it replaces, so those faces can't keep casting. */
function recesses(d: MeshData, c: CloseChunk): boolean {
  const P = d.pos, C = d.close!.idx;
  for (let i = c.start; i < c.start + c.count; i += 3) {
    const v = C[i] * 4, t = d.nrm[v + 3];
    if (d.kind[v] === K_FACADE && (t === FM_GLASS || t === FM_GLASS_BARS)) return true;
  }
  // the few largest replaced faces
  const big: [number, number][] = [];
  for (let q = 0; q < c.hide.length; q += 2) for (let i = c.hide[q]; i < c.hide[q] + c.hide[q + 1]; i += 3) {
    const ar = triArea(P, d.idx[i], d.idx[i + 1], d.idx[i + 2]);
    if (ar > 1) big.push([ar, i]);
  }
  if (!big.length) return false;
  big.sort((a, b) => b[0] - a[0]);
  const step = 3 * Math.max(1, Math.floor(c.count / 3 / 200));
  for (const [ar, i] of big.slice(0, 4)) {
    const a = d.idx[i] * 3, b = d.idx[i + 1] * 3, e = d.idx[i + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[e] - P[a], vy = P[e + 1] - P[a + 1], vz = P[e + 2] - P[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = 2 * ar; nx /= l; ny /= l; nz /= l;
    const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz, uv = ux * vx + uy * vy + uz * vz, den = 1 / (uu * vv - uv * uv);
    let behind = 0;
    for (let k = c.start; k < c.start + c.count; k += step) {
      const p = C[k] * 3, r = C[k + 1] * 3, s = C[k + 2] * 3;
      // only faces turned the same way matter
      const n = C[k] * 4; if ((d.nrm[n] * nx + d.nrm[n + 1] * ny + d.nrm[n + 2] * nz) / 127 < 0.8) continue;
      const wx = (P[p] + P[r] + P[s]) / 3 - P[a], wy = (P[p + 1] + P[r + 1] + P[s + 1]) / 3 - P[a + 1], wz = (P[p + 2] + P[r + 2] + P[s + 2]) / 3 - P[a + 2];
      const dist = wx * nx + wy * ny + wz * nz;
      if (dist > -0.08 || dist < -2.5) continue;
      const wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz;
      const s1 = (vv * wu - uv * wv) * den, t1 = (uu * wv - uv * wu) * den;
      if (s1 > 0 && t1 > 0 && s1 + t1 < 1) behind += triArea(P, C[k], C[k + 1], C[k + 2]) * (step / 3);
    }
    if (behind > ar * 0.25) return true;
  }
  return false;
}

/** Collects close chunks from one or more builds into a compact patch. */
export class PatchBuilder {
  private parts: { d: MeshData; map: Int32Array; f0: number }[] = [];
  private idx: number[] = []; private cast: number[] = [];
  private chunks: PatchChunk[] = [];
  private nv = 0; private nf = 0;
  constructor(private ox: number, private oz: number) {}

  /** Add every chunk of `d`. `remap` turns an index offset in d.idx into one in the base mesh (-1 if absent). */
  add(d: MeshData, remap: (i: number) => number, owner = 0) {
    if (!d.close) return;
    const map = new Int32Array(d.slot.length).fill(-1), C = d.close.idx, P = d.pos;
    const use = (v: number) => (map[v] >= 0 ? map[v] : (map[v] = this.nv++));
    for (const c of d.close.chunks) {
      const hide: number[] = [], src: number[] = [];
      let ok = true;
      for (let q = 0; q < c.hide.length && ok; q += 2) for (let i = c.hide[q]; i < c.hide[q] + c.hide[q + 1]; i += 3) {
        const o = remap(i);
        if (o < 0 || d.kind[d.idx[i] * 4] === K_TEXT) { ok = false; break; }
        const n = hide.length;
        if (n && hide[n - 2] + hide[n - 1] === o) hide[n - 1] += 3; else hide.push(o, 3);
        src.push(d.idx[i], d.idx[i + 1], d.idx[i + 2]);
      }
      if (!ok) continue;
      const mode = c.shadow ?? 'auto';
      const keep = !src.length || mode === 'keep' || mode === 'none' || (mode === 'auto' && !recesses(d, c));
      const start = this.idx.length, cstart = this.cast.length, min = keep ? SHADOW.extra : SHADOW.swap;
      for (let i = c.start; i < c.start + c.count; i += 3) {
        const a = use(C[i]), b = use(C[i + 1]), e = use(C[i + 2]);
        this.idx.push(a, b, e);
        if (mode !== 'none' && d.kind[C[i] * 4] < K_WEAR && triArea(P, C[i], C[i + 1], C[i + 2]) >= min) this.cast.push(a, b, e);
      }
      const bstart = this.idx.length;
      for (const v of src) this.idx.push(use(v));
      this.chunks.push({ box: c.box, start, count: c.count, bstart, bcount: src.length, hide, cstart, ccount: this.cast.length - cstart, keep, owner, ...(c.frontage ? { frontage: c.frontage } : {}), ...(c.reach ? { reach: c.reach } : {}) });
    }
    this.parts.push({ d, map, f0: this.nf });
    this.nf += d.facades.length / FACADE_FLOATS;
  }

  build(): PatchData | null {
    if (!this.chunks.length) return null;
    const n = this.nv;
    const out: PatchData = {
      ox: this.ox, oz: this.oz, pos: new Float32Array(n * 3), nrm: new Int8Array(n * 4), uv: new Float32Array(n * 2), tint: new Uint8Array(n * 4),
      kind: new Uint8Array(n * 4), slot: new Float32Array(n), facades: new Float32Array(this.nf * FACADE_FLOATS),
      idx: Uint32Array.from(this.idx), cast: Uint32Array.from(this.cast), chunks: this.chunks,
    };
    for (const { d, map, f0 } of this.parts) {
      out.facades.set(d.facades, f0 * FACADE_FLOATS);
      for (let v = 0; v < map.length; v++) {
        const w = map[v]; if (w < 0) continue;
        out.pos[w * 3] = d.pos[v * 3]; out.pos[w * 3 + 1] = d.pos[v * 3 + 1]; out.pos[w * 3 + 2] = d.pos[v * 3 + 2];
        out.uv[w * 2] = d.uv[v * 2]; out.uv[w * 2 + 1] = d.uv[v * 2 + 1];
        for (let k = 0; k < 4; k++) { out.nrm[w * 4 + k] = d.nrm[v * 4 + k]; out.tint[w * 4 + k] = d.tint[v * 4 + k]; out.kind[w * 4 + k] = d.kind[v * 4 + k]; }
        out.slot[w] = d.slot[v] + f0;
      }
    }
    return out;
  }
}
