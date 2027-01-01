import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { Surf } from '../../kit/batch';
import type { Figure, Mat } from './figure';
import { P, S, type G } from './geo';
import { cone, ell, len, meshSdf, smin, ss, type F, type Mesh, type P3 } from './sdf';

export const sculptReady = () => MeshoptSimplifier.ready;

/** Drop vertices no longer referenced. */
function compact(m: Mesh, idx: Uint32Array): Mesh {
  const map = new Int32Array(m.pos.length / 3).fill(-1); let n = 0;
  const out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { let k = map[idx[i]]; if (k < 0) k = map[idx[i]] = n++; out[i] = k; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  for (let i = 0; i < map.length; i++) { const k = map[i]; if (k < 0) continue; for (let j = 0; j < 3; j++) { pos[k * 3 + j] = m.pos[i * 3 + j]; nor[k * 3 + j] = m.nor[i * 3 + j]; } }
  return { pos, nor, idx: out };
}

export function* carve(f: F, lo: P3, hi: P3, h: number, keep: number, err = 0.004): Generator<void, Mesh> {
  const m = yield* meshSdf(f, lo, hi, h);
  yield;
  if (keep >= 1 || !m.idx.length) return m;
  const [idx] = MeshoptSimplifier.simplify(m.idx, m.pos, 3, Math.floor((m.idx.length * keep) / 3) * 3, err);
  yield;
  return compact(m, idx);
}

const SKIN = S(0xe8c070, 0.3, P.skin, 0.85);
export const MATS: Record<Mat, Surf> = {
  skin: SKIN, face: S(0xe8c070, 0.34, P.face, 0.7), hair: S(0x1c2233, 0.55, P.plain), gold: S(0xe4b45c, 0.32, P.carve, 0.85),
  robe: S(0xb06a48, 0.38, P.brocade, 0.55), robe2: S(0xd8b064, 0.34, P.brocade, 0.85), trim: S(0xe0b058, 0.3, P.carve, 0.8),
};
interface Carved { m: Mesh; ao: Float32Array; mat: Mat; trim?: Float32Array }

/** Mesh every part of a figure with baked occlusion. */
export function* sculpt(fig: Figure, keep = 1): Generator<void, Carved[]> {
  const out: Carved[] = [];
  for (const p of fig.parts) {
    const m = yield* carve(p.f, p.lo, p.hi, p.h, Math.min(1, (p.keep ?? 0.3) * keep), p.mat === 'face' ? 0.001 : 0.003);
    const n = m.pos.length / 3, ao = new Float32Array(n), trim = p.trim && new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], a = m.nor[i * 3], b = m.nor[i * 3 + 1], c = m.nor[i * 3 + 2];
      let o = 0;
      for (const [r, w] of STEPS) { const d = Math.min(p.f(x + a * r, y + b * r, z + c * r), fig.occ(x + a * r, y + b * r, z + c * r)); o += w * Math.max(0, r - d) / r; }
      ao[i] = Math.max(p.mat === 'face' ? 0.55 : 0.2, 1 - o * (p.mat === 'face' ? 0.6 : 1.3));
      if (trim) trim[i] = p.trim!(x, y, z);
      if (i % 100 === 99) yield;
    }
    out.push({ m, ao, mat: p.mat, trim });
  }
  return out;
}
const STEPS = [[0.04, 0.4], [0.2, 0.6]];

export function emit(g: G, fig: Figure, parts: Carved[], mats = MATS) {
  const { c, s, tilt } = fig.head, ct = Math.cos(tilt), st = Math.sin(tilt);
  for (const { m, ao, mat, trim } of parts) {
    g.use(mats[mat]);
    const base = g.count, keep = g.light!;
    for (let i = 0; i < ao.length; i++) {
      const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2];
      let u = x + z * 0.5, v = y - z * 0.3, fr = trim ? trim[i] : 0;
      if (mat === 'face') { const Y = (y - c[1]) / s, Z = (z - c[2]) / s; u = (x - c[0]) / s; v = Y * ct - Z * st; fr = Math.max(0, Math.min(1, Y * st + Z * ct)); }
      g.light = [fr, ao[i] * keep[1], keep[2], keep[3]];
      g.vert(x, y, z, m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2], u, v);
    }
    g.light = keep;
    for (let i = 0; i < m.idx.length; i += 3) g.tri(base + m.idx[i], base + m.idx[i + 1], base + m.idx[i + 2]);
  }
  fig.adorn?.(g);
}

/** Small cross-legged figure for the wall niches, about 0.5 tall. */
export const smallSeated: F = (x, y, z) => {
  const ax = Math.abs(x);
  let d = ell(x, y - 0.06, z - 0.02, 0.17, 0.06, 0.11);
  d = smin(d, ell(x, y - 0.2, z, 0.095, 0.14, 0.07), 0.04);
  d = smin(d, cone(ax, y, z, 0.09, 0.28, 0, 0.12, 0.16, 0.03, 0.035, 0.03), 0.03);
  d = smin(d, cone(ax, y, z, 0.12, 0.16, 0.03, 0.02, 0.12, 0.09, 0.03, 0.025), 0.02);
  d = smin(d, cone(x, y, z, 0, 0.3, 0, 0, 0.36, 0, 0.03, 0.03), 0.02);
  d = smin(d, ell(x, y - 0.4, z - 0.01, 0.055, 0.065, 0.06), 0.015);
  d = smin(d, len(x, y - 0.47, z) - 0.026, 0.015);
  d = smin(d, ell(ax - 0.055, y - 0.385, z, 0.012, 0.035, 0.015), 0.01);
  d = smin(d, ell(x, y - 0.395, z - 0.07, 0.01, 0.018, 0.014), 0.01);
  d = smin(d, ell(ax - 0.07, y - 0.07, z - 0.09, 0.07, 0.035, 0.04), 0.02);
  d -= 0.004 * Math.sin((y + ax * 0.8) * 60) * ss(0.3, 0.26, y);
  return Math.max(d, -y);
};

export function emitPlain(g: G, m: Mesh, pick: (x: number, y: number, z: number) => Surf) {
  const base = g.count;
  for (let i = 0; i < m.pos.length; i += 3) {
    const x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2];
    g.use(pick(x, y, z)).shade(0.55 + 0.45 * ss(-0.05, 0.1, z));
    g.vert(x, y, z, m.nor[i], m.nor[i + 1], m.nor[i + 2], x, y);
  }
  g.shade(1);
  for (let i = 0; i < m.idx.length; i += 3) g.tri(base + m.idx[i], base + m.idx[i + 1], base + m.idx[i + 2]);
}

/** Coarse index list over the same vertices, for distant views and reflections. */
export function proxyIndex(g: G, tris: number) {
  return MeshoptSimplifier.simplifySloppy(g.idx.slice(0, g.ni), g.pos.out(), 3, null, tris * 3, 0.05)[0];
}
