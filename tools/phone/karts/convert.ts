import { SIZE, type Atlas } from './atlas';
/** Turns captured samples into per-vertex surface values. */
import { samples } from './capture';
import { Mesh, clone, type Vert } from './mesh';

export const NF = 11; // r g b rough metal ao coat emit share e2 e3
export interface Field { n: number; S: number; d: Float32Array; cov: Float32Array }

export const field = (tris: number, N: number): Field => { const S = samples(N).length; return { n: N, S, d: new Float32Array(tris * S * NF), cov: new Float32Array(tris * S) }; };

/** Average of the covered samples of triangle t. */
export function triMean(F: Field, t: number, out = new Float32Array(NF)): number {
  out.fill(0); let k = 0;
  for (let s = 0; s < F.S; s++) { const i = t * F.S + s; if (!F.cov[i]) continue; k++; for (let c = 0; c < NF; c++) out[c] += F.d[i * NF + c]; }
  if (k) for (let c = 0; c < NF; c++) out[c] /= k;
  return k / F.S;
}

export function apply(v: Vert, f: ArrayLike<number>, o = 0, colour = true) {
  if (colour) { v.c = [f[o], f[o + 1], f[o + 2]]; v.ao = f[o + 5]; }
  v.r = f[o + 3]; v.m = f[o + 4]; v.coat = f[o + 6]; v.e = f[o + 7]; v.share = f[o + 8];
}

/**
 * Spread samples onto vertices. `code(t)` gives each triangle's code. Triangles whose colour strays
 * from their shared vertices get their own corners, so hard colour edges survive.
 */
export function toVerts(verts: Vert[], idx: ArrayLike<number>, F: Field, o: { code?: (t: number) => number; colour?: boolean; minCov?: number; split?: number; post?: (v: Vert, f: Float32Array, t: number) => void } = {}): Mesh {
  const T = idx.length / 3, S = samples(F.n), colour = o.colour ?? true, split = o.split ?? 0.12;
  const mean = new Float32Array(T * NF), keep = new Uint8Array(T), tmp = new Float32Array(NF);
  const acc = new Float32Array(verts.length * NF), wsum = new Float32Array(verts.length);
  const codes = new Int32Array(T), vcode = new Int32Array(verts.length).fill(-1);
  for (let t = 0; t < T; t++) {
    const cov = triMean(F, t, tmp);
    if (cov < (o.minCov ?? 0.01) || cov === 0) continue;
    keep[t] = 1; mean.set(tmp, t * NF);
    codes[t] = o.code?.(t) ?? 0;
    for (let k = 0; k < 3; k++) if (vcode[idx[t * 3 + k]] < 0) vcode[idx[t * 3 + k]] = codes[t];
    for (let s = 0; s < F.S; s++) {
      const i = t * F.S + s; if (!F.cov[i]) continue;
      const b = S[s][2], c = S[s][3], w = [1 - b - c, b, c];
      for (let k = 0; k < 3; k++) {
        const vi = idx[t * 3 + k], ww = w[k] ** 3 + 1e-3;
        wsum[vi] += ww;
        for (let q = 0; q < NF; q++) acc[vi * NF + q] += F.d[i * NF + q] * ww;
      }
    }
  }
  for (let i = 0; i < verts.length; i++) if (wsum[i]) for (let q = 0; q < NF; q++) acc[i * NF + q] /= wsum[i];
  const m = new Mesh(), map = new Int32Array(verts.length).fill(-1), f = new Float32Array(NF);
  for (let t = 0; t < T; t++) {
    if (!keep[t]) continue;
    let own = false;
    for (let k = 0; k < 3 && !own; k++) {
      const vi = idx[t * 3 + k];
      if (vcode[vi] !== codes[t]) own = true;
      else if (colour) for (let q = 0; q < 3; q++) if (Math.abs(Math.sqrt(acc[vi * NF + q]) - Math.sqrt(mean[t * NF + q])) > split) { own = true; break; }
      if (!own && Math.abs(acc[vi * NF + 8] - mean[t * NF + 8]) > 0.4) own = true;
    }
    for (let k = 0; k < 3; k++) {
      const vi = idx[t * 3 + k];
      if (!own && map[vi] >= 0) { m.i.push(map[vi]); continue; }
      const v = clone(verts[vi]);
      for (let q = 0; q < NF; q++) f[q] = own ? mean[t * NF + q] : acc[vi * NF + q];
      apply(v, f, 0, colour);
      v.code = codes[t];
      o.post?.(v, f, t);
      const j = m.add(v);
      if (!own) map[vi] = j;
      m.i.push(j);
    }
  }
  return m;
}

/**
 * Give each listed triangle its own texels in the atlas. `shade(i)` returns the colour of sample i.
 * Patches hold a right triangle inset by one texel; the rest is bled.
 */
export function chart(atlas: Atlas, verts: Vert[], idx: ArrayLike<number>, F: Field, n: number, code: (t: number) => number, post?: (v: Vert, f: Float32Array, t: number) => void): Mesh {
  const m = new Mesh(), mean = new Float32Array(NF), img = new Float32Array(n * n * 4);
  const inset = 1, span = n - 2 * inset;
  for (let t = 0; t < idx.length / 3; t++) {
    if (!triMean(F, t, mean)) continue;
    const c = atlas.patch(n);
    img.fill(0);
    // Each patch texel takes the nearest covered sample, clamped into the triangle.
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let b = (x + 0.5 - inset) / span, d = (y + 0.5 - inset) / span;
      b = Math.max(0, b); d = Math.max(0, d);
      if (b + d > 1) { const e = (b + d - 1) / 2; b = Math.max(0, b - e); d = Math.max(0, d - e); }
      const sx = Math.min(F.n - 2, Math.floor(b * F.n)), sy = Math.min(F.n - 2 - sx, Math.floor(d * F.n));
      const s = lut(F.n)[sy * F.n + sx], i = t * F.S + s;
      const src = F.cov[i] ? F.d.subarray(i * NF, i * NF + 3) : mean;
      img.set([src[0], src[1], src[2], 1], (y * n + x) * 4);
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; atlas.set(c.x + x, c.y + y, img[o], img[o + 1], img[o + 2]); }
    const cs = [[0, 0], [1, 0], [0, 1]];
    for (let k = 0; k < 3; k++) {
      const v = clone(verts[idx[t * 3 + k]]);
      apply(v, mean, 0, false);
      v.c = [1, 1, 1]; v.ao = mean[5]; v.code = code(t);
      v.uv = [(c.x + inset + cs[k][0] * span) / SIZE, (c.y + inset + cs[k][1] * span) / SIZE];
      post?.(v, mean, t);
      m.i.push(m.add(v));
    }
  }
  return m;
}
const luts = new Map<number, Int32Array>();
function lut(n: number) {
  let l = luts.get(n);
  if (!l) { l = new Int32Array(n * n); samples(n).forEach((s, i) => { l![s[1] * n + s[0]] = i; }); luts.set(n, l); }
  return l;
}
