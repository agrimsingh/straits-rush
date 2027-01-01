/** Loft-built figure with one shared topology per LOD. Runs in a worker. */
import { ANKLE_Y, B, B_BAG, B_PHONE, B_UMBRELLA, BALL_F, BIND, FORE, HIP_X, HIP_Y, KNEE_Y, SHO_X, SHO_Y, SHO_Z, UPPER, add, cross, dot, mul, norm, sub, type V3 } from './rig';
import { groupOf, P, R, STRIDE } from './parts';

type Skin = [number, number, number];
interface Vtx { p: V3; s: Skin; r: number; a?: number; c?: number; ao?: number; part?: number; m?: [number, number, number, number] }

const TAU = Math.PI * 2;
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const g = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));

/** Catmull-Rom lookup in a table keyed by ascending column 0. */
function prof(tab: number[][], x: number): number[] {
  const n = tab.length;
  let i = 0;
  while (i < n - 2 && tab[i + 1]![0]! < x) i++;
  const A = tab[Math.max(0, i - 1)]!, Bq = tab[i]!, Cq = tab[i + 1]!, D = tab[Math.min(n - 1, i + 2)]!;
  const h = Cq[0]! - Bq[0]!, t = clamp((x - Bq[0]!) / h), t2 = t * t, t3 = t2 * t;
  const o: number[] = [];
  for (let k = 1; k < Bq.length; k++) {
    const m0 = ((Cq[k]! - A[k]!) / (Cq[0]! - A[0]!)) * h, m1 = ((D[k]! - Bq[k]!) / (D[0]! - Bq[0]!)) * h;
    o.push((2 * t3 - 3 * t2 + 1) * Bq[k]! + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * Cq[k]! + (t3 - t2) * m1);
  }
  return o;
}

class Mesh {
  v: Vtx[] = [];
  n: number[] = [];
  idx: number[] = [];
  /** Grid surface. cols wrap when closed. Winding fixed outward from `inside`. */
  grid(rows: number, cols: number, fn: (i: number, j: number, u: number, w: number) => Vtx, inside: (p: V3) => V3, o: { closed?: boolean; capA?: boolean; capB?: boolean; skip?: (i: number, j: number) => boolean; voteRows?: number } = {}) {
    const closed = o.closed ?? true;
    const nc = closed ? cols : cols + 1;
    const base = this.v.length;
    for (let i = 0; i <= rows; i++) for (let j = 0; j < nc; j++) this.v.push(fn(i, j, i / rows, j / cols));
    const local: number[] = [];
    const id = (i: number, j: number) => base + i * nc + (closed ? j % nc : j);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      if (o.skip?.(i, j)) continue;
      const a = id(i, j), b = id(i, j + 1), c = id(i + 1, j), d = id(i + 1, j + 1);
      local.push(a, c, b, b, c, d);
    }
    const cap = (i: number, flip: boolean) => {
      const src = this.v[id(i, 0)]!;
      let m: V3 = [0, 0, 0];
      for (let j = 0; j < nc; j++) m = add(m, this.v[id(i, j)]!.p);
      const ci = this.v.length;
      this.v.push({ ...src, p: mul(m, 1 / nc), c: 0 });
      for (let j = 0; j < cols; j++) flip ? local.push(ci, id(i, j + 1), id(i, j)) : local.push(ci, id(i, j), id(i, j + 1));
    };
    if (o.capA) cap(0, false);
    if (o.capB) cap(rows, true);
    // Orientation vote.
    let vote = 0;
    const nq = o.voteRows ? o.voteRows * cols * 6 : local.length;
    for (let k = 0; k < nq; k += 6) {
      const A = this.v[local[k]!]!.p, Bv = this.v[local[k + 1]!]!.p, C = this.v[local[k + 2]!]!.p;
      const nn = cross(sub(Bv, A), sub(C, A));
      vote += dot(nn, sub(A, inside(A)));
    }
    if (vote < 0) for (let k = 0; k < local.length; k += 3) { const t = local[k + 1]!; local[k + 1] = local[k + 2]!; local[k + 2] = t; }
    const acc = new Float64Array((this.v.length - base) * 3);
    for (let k = 0; k < local.length; k += 3) {
      const ia = local[k]!, ib = local[k + 1]!, ic = local[k + 2]!;
      const nn = cross(sub(this.v[ib]!.p, this.v[ia]!.p), sub(this.v[ic]!.p, this.v[ia]!.p));
      for (const q of [ia, ib, ic]) { acc[(q - base) * 3] += nn[0]; acc[(q - base) * 3 + 1] += nn[1]; acc[(q - base) * 3 + 2] += nn[2]; }
    }
    for (let q = 0; q < acc.length; q += 3) { const nn = norm([acc[q]!, acc[q + 1]!, acc[q + 2]!]); this.n.push(nn[0], nn[1], nn[2]); }
    for (const q of local) this.idx.push(q);
    return base;
  }
  /** Rounded box / ellipsoid along Y. */
  blob(c: V3, r: V3, rows: number, cols: number, proto: Omit<Vtx, 'p'>, boxy = 1, warp?: (p: V3) => V3) {
    const e = (x: number) => Math.sign(x) * Math.abs(x) ** boxy;
    this.grid(rows, cols, (_i, _j, u, w) => {
      const ph = Math.PI * (0.04 + 0.92 * u), th = w * TAU;
      let p: V3 = [c[0] + r[0] * e(Math.sin(ph)) * e(Math.sin(th)), c[1] + r[1] * e(Math.cos(ph)), c[2] - r[2] * e(Math.sin(ph)) * e(Math.cos(th))];
      if (warp) p = warp(p);
      return { ...proto, p, a: proto.a ?? u, c: w };
    }, () => c, { capA: true, capB: true });
  }
}

// ------------------------------------------------------------------ anatomy

// y, half width, front depth, back depth, z centre
const TORSO = [
  [0.8, 0.06, 0.04, 0.04, 0.01],
  [0.835, 0.125, 0.072, 0.08, 0.01],
  [0.89, 0.152, 0.092, 0.098, 0.01],
  [0.96, 0.155, 0.101, 0.1, 0.006],
  [1.05, 0.152, 0.105, 0.097, 0.002],
  [1.13, 0.153, 0.11, 0.1, 0.005],
  [1.22, 0.158, 0.117, 0.106, 0.008],
  [1.3, 0.165, 0.115, 0.112, 0.012],
  [1.355, 0.178, 0.1, 0.108, 0.016],
  [1.395, 0.172, 0.08, 0.094, 0.02],
  [1.422, 0.14, 0.068, 0.08, 0.022],
  [1.448, 0.088, 0.059, 0.065, 0.023],
  [1.475, 0.06, 0.056, 0.059, 0.02],
  [1.52, 0.056, 0.054, 0.056, 0.012],
  [1.56, 0.052, 0.05, 0.054, 0.008],
];

/** th = 0 front, increasing toward +X. */
function torsoPoint(y: number, th: number, grow = 0): V3 {
  const [hw, fr, bk, zc] = prof(TORSO, y) as [number, number, number, number];
  const s = Math.sin(th), c = Math.cos(th);
  const sq = (x: number) => Math.sign(x) * Math.abs(x) ** 0.85;
  const x = (hw + grow) * sq(s);
  let z = zc - ((c > 0 ? fr : bk) + grow) * sq(c);
  const ax = Math.abs(x);
  if (c > 0) z -= 0.008 * g(ax, 0.075, 0.05) * g(y, 1.29, 0.05); // pectoral
  else { z += 0.008 * g(ax, 0.08, 0.05) * g(y, 1.31, 0.06); z -= 0.01 * g(ax, 0, 0.025) * g(y, 0.88, 0.05); z -= 0.006 * g(ax, 0, 0.03) * g(y, 1.2, 0.12); }
  return [x, y, z];
}
function torsoSkin(y: number): Skin {
  if (y < 1.12) return [B.pelvis, B.spine, sm(0.97, 1.1, y)];
  if (y < 1.42) return [B.spine, B.chest, sm(1.12, 1.26, y)];
  if (y < 1.5) return [B.chest, B.neck, sm(1.43, 1.5, y)];
  return [B.neck, B.head, sm(1.5, 1.56, y)];
}
function torsoMorph(p: V3, c: number): [number, number, number, number] {
  const y = p[1], ax = Math.abs(p[0]);
  const girth = (0.6 * sm(1.47, 1.42, y) + 0.2) * (0.4 + 0.6 * sm(0.8, 0.9, y));
  // + expands for feminine build: bust and hips; - narrows waist and shoulders.
  const fem = (c > 0 ? 1.0 * g(ax, 0.08, 0.055) * g(y, 1.27, 0.055) * sm(0, 0.5, c) : 0.15 * g(y, 0.9, 0.06)) + 0.2 * g(y, 0.91, 0.09) - 0.15 * g(y, 1.08, 0.08) - 0.12 * g(y, 1.37, 0.05);
  const belly = g(y, 1.08, 0.12) * (c > 0 ? 0.2 + 1.0 * c : 0.2);
  const gar = sm(1.465, 1.44, y) * sm(0.8, 0.88, y);
  return [girth, fem, belly, gar];
}

// Head: y, half width, front, back, zc. Chin 1.475, crown 1.70 (0.225 tall => 7.5 heads)
const HEAD = [
  [1.478, 0.016, 0.01, 0.014, -0.054],
  [1.486, 0.031, 0.024, 0.038, -0.046],
  [1.5, 0.046, 0.047, 0.062, -0.03],
  [1.525, 0.056, 0.07, 0.076, -0.014],
  [1.555, 0.064, 0.086, 0.088, -0.002],
  [1.585, 0.072, 0.092, 0.1, 0.004],
  [1.62, 0.076, 0.094, 0.104, 0.008],
  [1.655, 0.071, 0.085, 0.097, 0.01],
  [1.685, 0.052, 0.06, 0.07, 0.01],
  [1.702, 0.018, 0.02, 0.024, 0.01],
];
const HC: V3 = [0, 1.6, 0.008];

function headPoint(y: number, th: number, grow = 0, feat = true): V3 {
  const [hw, fr, bk, zc] = prof(HEAD, y) as [number, number, number, number];
  const s = Math.sin(th), c = Math.cos(th);
  const x = (Math.max(0.005, hw) + grow) * Math.sign(s) * Math.abs(s) ** 0.9;
  // Rounder toward the jaw so the cheeks don't square off.
  const ex = mix(0.88, 1.05, sm(1.59, 1.52, y));
  let z = zc - (Math.max(0.005, c > 0 ? fr : bk) + grow) * Math.sign(c) * Math.abs(c) ** ex;
  if (feat) {
    const ax = Math.abs(x);
    if (c > 0) {
      const f = sm(0.15, 0.6, c);
      let d = 0;
      const noseW = 0.008 + 0.006 * sm(1.6, 1.553, y);
      d += 0.018 * g(ax, 0, noseW * 1.15) * (0.25 + 0.75 * sm(1.6, 1.556, y)) * sm(1.612, 1.595, y) * sm(1.54, 1.552, y); // nose
      d += 0.009 * g(ax, 0.014, 0.007) * g(y, 1.552, 0.007); // alae
      d -= 0.006 * g(ax, 0.03, 0.02) * g(y, 1.589, 0.012); // sockets
      d += 0.006 * g(ax, 0.028, 0.026) * g(y, 1.607, 0.01); // brow
      d += 0.003 * g(ax, 0.042, 0.022) * g(y, 1.568, 0.016); // cheekbone
      d -= 0.004 * g(ax, 0.042, 0.02) * g(y, 1.535, 0.02); // cheek hollow
      d += 0.003 * g(ax, 0, 0.026) * g(y, 1.525, 0.02); // muzzle
      d += 0.003 * g(ax, 0, 0.02) * g(y, 1.529, 0.006) - 0.002 * g(ax, 0, 0.022) * g(y, 1.523, 0.003);
      d += 0.003 * g(ax, 0, 0.018) * g(y, 1.518, 0.005) - 0.002 * g(ax, 0, 0.02) * g(y, 1.508, 0.006);
      d += 0.003 * g(ax, 0, 0.02) * g(y, 1.493, 0.01);
      z -= d * f;
    }
  }
  return [x, y, z];
}

/** Neutral hair shell; c and style in the shader move it. */
function capBase(ab: number, th: number, capU: number, tail: number, lift = 0): V3 {
  const line = 1.652 + 0.006 * g(ab, 0.55, 0.3) - 0.045 * sm(0.55, 1.4, ab) - 0.1 * sm(1.7, 2.6, ab);
  const y = mix(1.702, line, capU ** 0.85) - tail * 0.003;
  const vol = (0.0065 + 0.003 * Math.sin(capU * Math.PI)) * (1 - 0.75 * sm(0.5, 1, capU)) - 0.006 * sm(0.85, 1, capU) * sm(1.4, 2.2, ab);
  const p = headPoint(y, th, vol + lift - tail * 0.002, false);
  return [p[0], y + 0.008 * (1 - sm(0, 0.7, capU)), p[2]];
}

// along (0 shoulder .. 1 wrist), x radius, z radius, z shift
const ARMLEN = UPPER + FORE;
const ARM = [[-0.06, 0.012, 0.02, 0], [-0.035, 0.026, 0.037, 0], [0.01, 0.039, 0.047, 0], [0.09, 0.041, 0.048, 0], [0.18, 0.039, 0.045, 0.002], [0.3, 0.039, 0.044, -0.001], [0.45, 0.036, 0.039, 0.003],
  [0.533, 0.036, 0.039, 0.004], [0.64, 0.035, 0.039, 0.0], [0.8, 0.029, 0.033, 0], [0.95, 0.022, 0.029, 0], [1.0, 0.021, 0.028, 0]];
const LEGLEN = HIP_Y - ANKLE_Y;
const LEG = [[-0.06, 0.068, 0.084, 0.008, -0.012], [0.02, 0.078, 0.092, 0.008, -0.01], [0.12, 0.078, 0.088, 0.0, -0.009], [0.28, 0.071, 0.078, -0.005, -0.007], [0.42, 0.061, 0.065, -0.004, -0.006],
  [0.5, 0.057, 0.061, -0.006, -0.006], [0.57, 0.055, 0.059, 0.004, -0.006], [0.66, 0.056, 0.061, 0.011, -0.007], [0.8, 0.045, 0.049, 0.009, -0.005], [0.93, 0.036, 0.041, 0.005, -0.003], [1.0, 0.036, 0.042, 0.004, -0.002]];
// f (forward), half width, top
const SHOE = [[-0.072, 0.016, 0.06], [-0.064, 0.03, 0.082], [-0.035, 0.038, 0.095], [0.01, 0.041, 0.1], [0.06, 0.045, 0.082], [0.12, 0.051, 0.062], [0.17, 0.048, 0.052], [0.198, 0.037, 0.044], [0.21, 0.02, 0.034]];

export interface MeshData { data: Float32Array; index: Uint16Array; tris: number; groups: { index: Uint16Array; tris: number }[] }


/**
 * Far form: camera-facing ribbons along each limb, about 26 triangles.
 * Each vertex stores its centre; `c` is the signed half width the shader spreads sideways.
 */
function farFigure(M: Mesh) {
  const strip = (r: number, pts: [V3, number, number, number][]) => {
    const base = M.v.length;
    pts.forEach(([p, hw, bone, a], i) => {
      for (const sd of [-1, 1]) {
        M.v.push({ p, s: [bone, bone, 0], r, a, c: sd * hw, ao: 0.95, m: [0, 0, 0, 0] });
        const q = pts[Math.min(pts.length - 1, i + 1)]![0], o = pts[Math.max(0, i - 1)]![0];
        // The ribbon axis rides in the normal slot; the shader builds real normals.
        M.n.push(...norm(sub(o, q)));
      }
    });
    for (let i = 0; i < pts.length - 1; i++) { const k = base + i * 2; M.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  };
  strip(R.torso, [[[0, 1.47, 0.015], 0.07, B.chest, 1.45], [[0, 1.4, 0.015], 0.19, B.chest, 1.4], [[0, 1.1, 0.01], 0.158, B.spine, 1.1], [[0, 0.86, 0.01], 0.16, B.pelvis, 0.86]]);
  strip(R.head, [[[0, 1.71, 0.01], 0.055, B.head, 0], [[0, 1.63, 0.0], 0.088, B.head, 0], [[0, 1.48, -0.01], 0.055, B.head, 0]]);
  for (const sx of [-1, 1]) {
    const ar = sx < 0 ? B.armL : B.armR, lg = sx < 0 ? B.thighL : B.thighR;
    strip(R.arm, [[[sx * 0.165, 1.39, SHO_Z], 0.05, ar, 0], [[sx * SHO_X, SHO_Y - UPPER, SHO_Z], 0.042, ar, 0.53], [[sx * SHO_X, SHO_Y - ARMLEN - 0.1, SHO_Z], 0.03, ar + 1, 1.2]]);
    strip(R.leg, [[[sx * HIP_X, 0.9, 0], 0.085, lg, 0], [[sx * HIP_X, KNEE_Y, 0], 0.062, lg, 0.5], [[sx * HIP_X, 0.03, -0.02], 0.048, lg + 1, 1.05]]);
  }
}

export function buildMesh(lod: number): MeshData {
  const M = new Mesh();
  if (lod === 3) { farFigure(M); return pack(M); }
  const L = (...a: number[]) => a[lod]!;
  const one = (b: number): Skin => [b, b, 0];

  // ---- torso
  {
    const fixed = [
      [0.8, 0.835, 0.858, 0.866, 0.92, 0.98, 1.05, 1.12, 1.19, 1.25, 1.29, 1.33, 1.365, 1.395, 1.422, 1.445, 1.47, 1.55],
      [0.82, 0.87, 0.95, 1.08, 1.22, 1.33, 1.395, 1.435, 1.47, 1.53],
      [0.84, 0.95, 1.25, 1.39, 1.45, 1.52], [0.82, 1.38, 1.48]][lod]!;
    const n = fixed.length - 1, cnt = L(18, 8, 6, 4);
    M.grid(n, cnt, (i, _j, _u, w) => {
      const y = fixed[i]!;
      const th = w * TAU - Math.PI + (lod === 2 ? Math.PI / 6 : 0); // seam at the back
      const p = torsoPoint(y, th, lod === 2 ? 0.01 : lod === 1 ? 0.004 : 0);
      const c = Math.cos(th);
      let ao = 1 - 0.05 * sm(0.9, 0.79, y) - 0.25 * g(y, 1.3, 0.05) * (1 - Math.abs(c)) - 0.35 * sm(1.45, 1.5, y) * (c + 1) * 0.5 - 0.14 * (1 - Math.abs(c));
      ao = clamp(ao, 0.3);
      // Shoulders partly follow the arm so raised arms keep volume.
      let s = torsoSkin(y);
      if (lod < 3 && Math.abs(p[0]) > 0.12 && y > 1.3 && y < 1.43 && lod < 2) s = [B.chest, p[0] < 0 ? B.armL : B.armR, 0.3 * sm(0.12, 0.18, Math.abs(p[0]))];
      return { p, s, r: R.torso, a: y, c: 0, ao, m: torsoMorph(p, c) };
    }, (p) => [0, p[1], 0.01], { capA: lod < 2 });
  }

  for (const side of [0, 1]) {
    const sx = side ? 1 : -1;
    const ar = side ? B.armR : B.armL, th0 = side ? B.thighR : B.thighL;
    // ---- arm
    const knee = UPPER / ARMLEN;
    const AR = [[-0.06, -0.02, 0.05, 0.15, 0.308, 0.322, 0.45, 0.53, 0.6, 0.693, 0.707, 0.88, 1.0], [-0.04, 0.05, 0.18, 0.31, 0.34, 0.53, 0.72, 1.0], [-0.03, 0.08, 0.53, 1.22], [0, 1.15]][lod]!;
    M.grid(AR.length - 1, L(10, 6, 4, 3), (i, _j, _u, w) => {
      let a = AR[i]!;
      const th = w * TAU + (lod === 2 ? Math.PI / 4 : 0);
      let [rx, rz, zs] = prof(ARM, Math.min(a, 1)) as [number, number, number];
      const grow = lod === 2 ? (a > 1 ? 0.8 : 1.3) : lod === 1 ? 1.08 : 1; rx *= grow; rz *= grow;
      const inward = -0.036 * sm(0.14, -0.06, a) - 0.002;
      const ox = Math.cos(th), oz = -Math.sin(th);
      // The deltoid top slopes down and out with the shoulder line.
      const slope = 0.008 * Math.max(0, ox) * sm(0.12, -0.04, a);
      const p: V3 = [sx * (SHO_X + inward + rx * ox), SHO_Y - a * ARMLEN - slope, SHO_Z + zs + rz * oz];
      let s: Skin;
      if (lod === 2) s = a < 0.3 ? one(ar) : [ar, ar + 1, a < 0.8 ? 0.5 : 1];
      else if (a < 0.25) s = [B.chest, ar, sm(-0.06, 0.18, a) * 0.9 + 0.1];
      else if (a < 0.9) s = [ar, ar + 1, sm(knee - 0.1, knee + 0.1, a)];
      else s = [ar + 1, ar + 2, sm(0.93, 1.05, a) * 0.6];
      if (a > 1.01) a = 1.3;
      const ao = mix(0.62 + 0.38 * sm(-0.8, 0.6, ox), 0.97, sm(0.2, 0.0, a));
      return { p, s, r: R.arm, a, c: ox, ao: mix(ao, 0.95, sm(0.5, 1, a)), m: [0.8 * sm(-0.05, 0.2, a), -0.3 * sm(0, 0.2, a), 0.5 * sm(0.7, 0.1, a) * sm(-0.05, 0.1, a), sm(-0.05, 0.12, a)] };
    }, (p) => [sx * (SHO_X - 0.03 * sm(SHO_Y - 0.1, SHO_Y + 0.03, p[1])), Math.min(p[1], SHO_Y - 0.01), SHO_Z], { capA: lod < 2 });

    // ---- hand: palm faces inward
    if (lod < 2) {
      const wr = BIND[ar + 2]!;
      const H = (x: number, y: number, z: number): V3 => [wr[0] - sx * x, wr[1] - y, wr[2] + z]; // x toward body, y down, z back
      const sk: Skin = one(ar + 2);
      // palm, flattened with a thenar swell at the thumb base
      M.grid(L(4, 2), L(8, 4), (i, _j, u, w) => {
        const ext = lod === 0 ? 0.098 : 0.175;
        const k = lod === 0 ? [-0.015, 0.2, 0.5, 0.85, 1][i]! : u;
        const d = lod === 0 ? (i === 0 ? -0.012 : k * ext) : mix(-0.012, ext, u);
        const wd = lod === 0 ? [0.026, 0.035, 0.039, 0.039, 0.036][i]! : [0.026, 0.045, 0.024][i]!;
        const t = lod === 0 ? [0.017, 0.015, 0.0125, 0.0105, 0.008][i]! : 0.014 * (1 - 0.4 * u);
        const th = w * TAU, cx = Math.cos(th), cz = Math.sin(th);
        const curl = lod === 1 ? 0.04 * sm(0.5, 1, u) : 0.004 * cz * cz + 0.003 * u;
        const thenar = lod === 0 && cx > 0 && cz < 0 && i > 0 && i < 3 ? 0.008 * -cz : 0;
        return { p: H(curl + thenar + t * cx, d, wd * Math.sign(cz) * Math.abs(cz) ** 0.8), s: d < 0 ? [ar + 1, ar + 2, 0.6] : sk, r: R.hand, a: u, c: 0, ao: 0.92 };
      }, (p) => [wr[0] - sx * 0.004, p[1], wr[2]], { capB: true });
      if (lod === 0) {
        const digit = (path: (u: number) => V3, r0: number, n: number) => M.grid(n, 4, (_i, j, u, w) => {
          const q = path(u), q2 = path(Math.min(1, u + 0.05)), q1 = path(Math.max(0, u - 0.05)), d = norm(sub(q2, q1));
          const e1 = norm(cross(d, [0, 0, 1])), e2 = cross(e1, d), r = r0 * (1 - 0.28 * u) * (u > 0.99 ? 0.6 : 1), th = w * TAU + 0.3;
          const o = add(q, add(mul(e1, r * Math.cos(th)), mul(e2, r * Math.sin(th))));
          return { p: H(o[0], o[1], o[2]), s: sk, r: R.hand, a: 1 + u, c: j / 4, ao: 0.82 + 0.12 * u - (Math.cos(th) > 0.3 ? 0.06 : 0) };
        }, (p) => {
          // Nearest centreline point.
          const l: V3 = [(wr[0] - p[0]) * sx, wr[1] - p[1], p[2] - wr[2]];
          let best = path(0), bd = 1e9;
          for (let k = 0; k <= 20; k++) { const q = path(k / 20), dd = (q[0] - l[0]) ** 2 + (q[1] - l[1]) ** 2 + (q[2] - l[2]) ** 2; if (dd < bd) { bd = dd; best = q; } }
          return H(best[0], best[1], best[2]);
        }, { capB: true });
        const fl = [0.064, 0.071, 0.067, 0.055];
        for (let f = 0; f < 4; f++) {
          const z0 = -0.0265 + f * 0.0177, l = fl[f]!, bendR = 1 / (14 + f * 2), y0 = 0.09 - (f === 3 ? 0.008 : f === 0 ? 0.003 : 0);
          digit((u) => { const a = 0.1 + (l * u) / bendR; return [0.004 + bendR * (1 - Math.cos(a)), y0 + bendR * Math.sin(a), z0 * (1 - 0.06 * u)]; }, f === 3 ? 0.0088 : 0.0097, 3);
        }
        digit((u) => [0.008 + 0.026 * u, 0.025 + 0.07 * u - 0.006 * u * u, -0.028 - 0.016 * Math.sin(u * 1.9)], 0.0115, 3);
      } else M.grid(1, 3, (i, _j, _u, w) => {
        const r = i ? 0.006 : 0.013, th = w * TAU;
        return { p: H(0.012 + i * 0.015 + r * Math.cos(th), i ? 0.1 : 0.03, (i ? -0.058 : -0.035) + r * Math.sin(th)), s: sk, r: R.hand, a: 1, ao: 0.85 };
      }, (p) => H(0.02, wr[1] - p[1], -0.046));
    }

    // ---- leg
    const kn = (HIP_Y - KNEE_Y) / LEGLEN;
    const legIn = (a: number) => HIP_X + prof(LEG, a)[3]!;
    const LR = [[-0.04, 0.07, 0.16, 0.292, 0.306, 0.442, 0.456, 0.51, 0.58, 0.692, 0.706, 0.85, 1.02], [0, 0.15, 0.3, 0.45, 0.55, 0.7, 1.02], [0, 0.5, 1.03], [0, 0.5, 1.08]][lod]!;
    M.grid(LR.length - 1, L(10, 6, 4, 3), (i, _j, _u, w) => {
      const a = LR[i]!;
      const [rx0, rz0, zs, xs] = prof(LEG, Math.min(1, a)) as [number, number, number, number];
      const k = lod >= 2 ? 1.22 : lod === 1 ? 1.06 : 1;
      const th = w * TAU + (lod >= 2 ? 0.785 : 0);
      const ox = Math.cos(th), oz = -Math.sin(th);
      const kneeCap = oz < 0 ? -0.006 * g(a, 0.5, 0.05) : 0;
      const p: V3 = [sx * (HIP_X + xs + rx0 * k * ox), Math.max(0.01, HIP_Y - a * LEGLEN), zs + kneeCap + rz0 * k * oz];
      let s: Skin;
      if (lod === 2) s = a < 0.1 ? [th0, th0, 0] : [th0, th0 + 1, a < 0.6 ? 0.5 : 1];
      else if (a < 0.25) s = [B.pelvis, th0, 0.3 + 0.7 * sm(-0.06, 0.14, a)];
      else if (a < 0.85) s = [th0, th0 + 1, sm(kn - 0.1, kn + 0.1, a)];
      else s = [th0 + 1, th0 + 2, (lod >= 2 ? 0.8 : 0.5) * sm(0.9, 1.04, a)];
      const ao = mix(1 - 0.3 * sm(0.2, -1, ox) * sm(0.6, 0.0, a) - 0.1 * sm(1, 0.2, -ox), 0.95, sm(0.25, 0.08, a));
      return { p, s, r: R.leg, a: Math.min(1, a), c: ox, ao, m: [0.9 - 0.4 * a, 0.3 * sm(0.4, 0, a), 0.4 * sm(0.5, 0.05, a), 1] };
    }, (p) => [sx * legIn((HIP_Y - p[1]) / LEGLEN), p[1], 0.005], { });

    // ---- shoe: squared last with a separate sole band
    if (lod === 3) continue;
    const sec = lod >= 2 ? [[-1.1, 0], [1.1, 0], [0, 1.25]] : lod === 1 ? [[-1, 0], [1, 0], [1, 0.35], [0.55, 1], [-0.55, 1], [-1, 0.35]]
      : [[-0.95, 0], [0.95, 0], [1.03, 0.26], [0.94, 0.32], [0.8, 0.8], [0, 1], [-0.8, 0.8], [-0.94, 0.32], [-1.03, 0.26]];
    const fr = lod === 3 ? [-0.06, 0.2] : lod === 0 ? [-0.072, -0.058, -0.02, 0.05, 0.12, 0.185, 0.21] : lod === 1 ? [-0.07, -0.03, 0.08, 0.2] : [-0.065, 0.2];
    M.grid(fr.length - 1, sec.length, (i, j, u) => {
      const f = fr[i]!;
      const [hw, top] = prof(SHOE, f) as [number, number];
      const [cx, h] = sec[j]! as [number, number];
      // Sole is a fixed 2.2 cm; the upper takes the rest.
      const sole = Math.min(0.022, top * 0.5);
      const y = lod >= 2 ? h * top : h <= 0.26 ? (h / 0.26) * sole : sole + ((h - 0.26) / 0.74) * (top - sole);
      const spring = 0.012 * sm(0.15, 0.21, f);
      const p: V3 = [sx * (HIP_X - 0.002 + hw * cx + 0.005 * sm(0, 0.15, f)), y + spring, -f];
      const s: Skin = [th0 + 2, th0 + 3, sm(BALL_F - 0.03, BALL_F + 0.03, f)];
      return { p, s, r: R.foot, a: h, c: u, ao: 0.55 + 0.45 * sm(0, 0.5, h), m: [0, 0, 0, 0] };
    }, (p) => [sx * HIP_X, 0.03, p[2]], { capA: lod < 2, capB: lod < 2, skip: (_i, j) => j === 0 });
  }

  // ---- head. Extra density at the face.
  {
    const rows = [1.476, 1.485, 1.497, 1.508, 1.518, 1.523, 1.529, 1.541, 1.553, 1.566, 1.58, 1.59, 1.607, 1.63, 1.665, 1.702];
    const n = lod === 0 ? rows.length - 1 : L(0, 6, 3, 2), cnt = L(24, 8, 6, 4);
    M.grid(n, cnt, (i, _j, u, w) => {
      const y = lod === 0 ? rows[i]! : lod === 2 ? [1.485, 1.56, 1.65, 1.71][i]! : mix(1.476, 1.702, lod < 2 ? (u < 0.75 ? (u / 0.75) * 0.6 : 0.6 + ((u - 0.75) / 0.25) * 0.4) : lod === 3 ? 0.08 + u * 0.85 : u);
      let t = w * 2 - 1; // -1..1, 0 front
      if (lod < 2) t = Math.sign(t) * (0.5 * Math.abs(t) + 0.5 * Math.abs(t) ** 2.2);
      const th = t * Math.PI;
      const p = headPoint(y, th, lod === 2 ? 0.012 : lod === 1 ? 0.003 : 0, lod < 2);
      const ao = 1 - 0.3 * sm(1.52, 1.476, y) - (lod === 0 ? 0 : 0.15 * g(Math.abs(p[0]), 0.032, 0.016) * g(y, 1.588, 0.012) * (Math.cos(th) > 0.3 ? 1 : 0));
      return { p, s: one(B.head), r: R.head, a: y, c: t, ao, m: [0.2 * sm(1.6, 1.53, y), -0.3 * sm(1.58, 1.5, y), 0.2 * sm(1.57, 1.52, y), 0] };
    }, () => HC, { capA: lod < 2, capB: lod < 2 });
    // Ears: a cupped shell with a rim.
    if (lod === 0) for (const sx of [-1, 1]) M.grid(3, 8, (i, _j, _u, w) => {
      const a = w * TAU + Math.PI, ey = Math.cos(a), ez = Math.sin(a);
      const front = Math.max(0, -ez);
      const k = [0.8, 1, 0.62, 0.3][i]!, out = [-0.012, 0.006, 0.008, -0.002][i]!;
      const flare = (0.012 * (ez * 0.5 + 0.5) + 0.004 * ey) * (i === 0 ? 0 : k) * (1 - front);
      const Y = ey * 0.029 * k * (ey < 0 ? 1.05 : 1), Z = ez * (ez < 0 ? 0.012 : 0.018) * k * (ey < 0 ? 0.8 : 1) + ey * 0.004;
      return { p: [sx * (0.07 + out + flare), 1.578 + Y, 0.012 + Z], s: one(B.head), r: R.head, a: 0, c: 2 + i / 3, ao: [0.7, 1, 0.8, 0.5][i]! };
    }, (p) => [sx * 0.05, p[1], p[2]], { capB: true });
  }

  // ---- hair shell. A neutral cap plus tail rows; the vertex shader shapes each style.
  if (lod < 3) {
    const cnt = L(20, 10, 3), nc = L(5, 3, 0), nt = L(4, 2, 1), n = nc + nt;
    const hairV = (i: number, w: number, inner: boolean): Vtx => {
      // Seam at the front keeps the hanging curtain continuous behind the head.
      const th = lod === 2 ? 1.3 + w * (TAU - 2.6) - (w > 0.5 ? TAU : 0) : w * TAU - (w > 0.5 ? TAU : 0), ab = Math.abs(th);
      const capU = lod === 2 ? 0.8 : Math.min(1, i / nc), tail = lod === 2 ? i : clamp((i - nc) / nt);
      const p = capBase(ab, th, capU, lod === 2 ? 0 : tail, lod === 1 ? 0.004 : 0);
      return { p, s: one(B.head), r: R.hair, a: tail, c: inner ? 1 : 0, ao: inner ? 0.75 : 0.8 + 0.2 * (1 - i / n), part: P.hair, m: [capU, Math.cos(th), 0, th / Math.PI] };
    };
    M.grid(n, cnt, (i, _j, _u, w) => hairV(i, w, false), (p) => [0, Math.min(p[1], 1.6), 0.01], { capA: lod < 2, closed: lod < 2, voteRows: lod < 2 ? nc : undefined });
    // Inside of the curtain, seen past the neck.
    if (lod === 0) M.grid(2, cnt, (i, _j, _u, w) => hairV(nc + i * 2, w, true), (p) => [p[0] * 3, p[1], 0.01 + (p[2] - 0.01) * 3], { skip: (_i, j) => Math.abs(j + 0.5 - cnt / 2) > cnt * 0.36 });
    // Overlapping locks break up the silhouette and the surface of the shell.
    if (lod === 0) for (let k = 0; k < 12; k++) {
      const r1 = ((k * 0.618) % 1), r2 = ((k * 0.377 + 0.2) % 1);
      const c0 = -Math.PI + ((k + 0.5) / 12) * TAU, sweep = (r2 - 0.5) * 0.5;
      M.grid(3, 2, (i, j, u, w) => {
        const capU = mix(0.18 + 0.25 * r1, 1.0 + (Math.abs(c0) > 1.0 ? 0.06 : 0.02) * r2, u);
        const wid = (0.22 + 0.08 * r1) * (1 - 0.7 * u * u) * (0.5 + 0.5 * sm(0, 0.3, u));
        let th = c0 + sweep * u + (w * 2 - 1) * wid;
        th = Math.atan2(Math.sin(th), Math.cos(th));
        const ab = Math.abs(th), cu = Math.min(1, capU);
        const lift = (j === 1 ? 0.004 : -0.001) * (1 - 0.5 * u) + 0.0012;
        const p = capBase(ab, th, cu, 0, lift);
        p[1] -= Math.max(0, capU - 1) * 0.12;
        return { p, s: one(B.head), r: R.hair, a: 0, c: 0, ao: j === 1 ? 1 : 0.72, part: P.hair, m: [cu, Math.cos(th), Math.abs(c0) > 1.0 ? 2 : 1, th / Math.PI] };
      }, () => HC, { closed: false });
    }
    if (lod < 2) M.grid(L(6, 3), L(8, 5), (_i, _j, u, w) => {
      const th = w * TAU, p: V3 = [Math.sin(th), u, Math.cos(th)];
      return { p, s: one(B.head), r: R.hair2, part: P.hair2, a: u, c: w, ao: 0.7 + 0.3 * u };
    }, (p) => [0, p[1], 0]);
  }

  // ---- tudung: a framed opening, loose folds falling from the chin, a light drape on the shoulders.
  if (lod < 3) {
    const cnt = L(32, 12, 6), nh = L(12, 5, 2), nd = L(8, 4, 2);
    const n = nh + nd, pad = lod ? 0.008 : 0;
    // y, half width, front, back, z centre of the cloth envelope.
    const DRAPE = [[1.2, 0.172, 0.142, 0.13, 0.01], [1.28, 0.178, 0.142, 0.134, 0.01], [1.34, 0.19, 0.134, 0.134, 0.012], [1.38, 0.188, 0.12, 0.128, 0.014],
      [1.41, 0.168, 0.112, 0.12, 0.014], [1.44, 0.14, 0.108, 0.112, 0.012], [1.47, 0.116, 0.108, 0.106, 0.008], [1.5, 0.102, 0.108, 0.106, 0.004], [1.54, 0.093, 0.108, 0.114, 0.004], [1.6, 0.09, 0.106, 0.124, 0.008]];
    const env = (y: number, th: number): V3 => {
      const [hw, fr, bk, zc] = prof(DRAPE, y) as [number, number, number, number];
      const s = Math.sin(th), c = Math.cos(th), e = mix(1, 0.88, sm(1.47, 1.4, y)), sq = (x: number) => Math.sign(x) * Math.abs(x) ** e;
      return [(hw + pad) * sq(s), y, zc - ((c > 0 ? fr : bk) + pad) * sq(c)];
    };
    const ROWS = [[1.714, 1.698, 1.672, 1.648, 1.636, 1.624, 1.6, 1.572, 1.545, 1.522, 1.505, 1.492, 1.475], [1.714, 1.68, 1.645, 1.6, 1.53, 1.475]][lod];
    const b0 = M.grid(n, cnt, (i, j, _u, w) => {
      const side = w < 0.5 ? 1 : -1, edge = j === 0 || j === cnt, k = Math.min(j, cnt - j); // 0 front .. 1 back
      const f = k / (cnt / 2);
      const ph = w * TAU;
      const fold = lod < 2 ? Math.sin(ph * (lod ? 4 : 7) + 0.8 * Math.sin(ph * 3)) * 0.8 + Math.sin(ph * 4 + 2) * 0.3 : 0;
      if (i <= nh) {
        const v = i / nh, y = ROWS ? ROWS[i]! : mix(1.714, 1.475, v);
        const oy = (y - 1.568) / 0.072;
        const open = Math.abs(oy) < 0.98 && (lod === 0 || oy > -0.6);
        const rimA = open ? 0.8 * Math.pow(1 - oy * oy, 0.5) : 0;
        // Column 1 is the raised lip of the frame.
        const ff = lod === 0 && open ? (k <= 2 ? [0, 0.03, 0.06][k]! : 0.06 + ((k - 2) / (cnt / 2 - 2)) * 0.94) : f;
        const ab = mix(rimA, Math.PI, ff), th = side * ab, c = Math.cos(th);
        const hp = headPoint(clamp(y - 0.008, 1.5, 1.702), th, 0.013 + pad + 0.003 * (1 - sm(0.1, 0.5, v)), false);
        const low = sm(1.6, 1.51, y), q = env(y, th);
        const soft = 1 + 0.1 * fold * sm(1.57, 1.475, y);
        const p: V3 = [mix(hp[0], q[0], low) * soft, y, mix(hp[2], q[2], low) * soft + 0.012 * sm(0, -1, c) * g(y, 1.6, 0.05)];
        let ao = 0.96 - 0.1 * sm(1.56, 1.475, y) * (0.6 - 0.6 * fold), rim = 0;
        if (open) {
          const r = headPoint(clamp(y, 1.495, 1.7), th, 0.003, false);
          if (k === 0) { p[0] = r[0]; p[2] = r[2] + 0.004; ao = 0.6; rim = 1; }
          else if (k === 1 && lod === 0) { p[0] = mix(p[0], r[0], 0.6); p[2] = mix(p[2], r[2], 0.5) - 0.012; ao = 0.85; rim = 0.8; }
          else if (k === 2 && lod === 0) { p[0] = mix(p[0], r[0], 0.3); p[2] = mix(p[2], r[2], 0.3) - 0.012; ao = 1; rim = 0.45; }
          else if (k === 3 && lod === 0) ao = 0.8;
        } else if (edge) p[0] = -side * 0.002;
        return { p, s: [B.head, B.neck, sm(1.53, 1.47, y) * 0.7], r: R.scarf, a: v * 0.3, c: rim, ao: clamp(ao), part: P.scarf };
      }
      const v = (i - nh) / nd, ab = f * Math.PI, th = side * ab, c = Math.cos(th);
      // One front panel hangs a little longer, as when the end is thrown over a shoulder.
      const tri = 1 - Math.abs(f - 0.08) * 2, end = 1.37 - 0.175 * clamp(tri) ** 1.3 - 0.13 * clamp((f - 0.5) * 2) ** 1.2 - 0.03 * side * Math.max(0, c) * sm(0, 0.1, f) + 0.01 * fold;
      const y = mix(1.475, end, v), q = env(y, th);
      const amp = (0.1 - 0.03 * v) * (0.15 + 0.85 * Math.max(Math.abs(c), 1 - sm(0, 0.5, v)));
      const fz = (1 + amp * (fold + 0.3 * v)) * (i === n && lod < 2 ? 0.97 : 1);
      const p: V3 = [edge ? -side * 0.002 : q[0] * fz, y, 0.01 + (q[2] - 0.01) * fz];
      const s: Skin = v < 0.25 ? [B.neck, B.chest, 0.3 + 0.7 * sm(0, 0.25, v)] : [B.chest, p[0] < 0 ? B.armL : B.armR, 0.6 * sm(0.12, 0.2, Math.abs(p[0]))];
      const t = sm(0, 0.4, v);
      return { p, s, r: R.scarf, a: 0.3 + v * 0.7, c: 0, ao: clamp(0.84 + 0.08 * v + 0.2 * fold), part: P.scarf, m: [0.8 * t, c > 0 ? 0.8 * t * sm(1.36, 1.27, y) : 0, 0, 0] };
    }, (p) => [0, Math.min(p[1], 1.6), 0.01], { closed: false, capA: true });
    // Weld shading across the closed part of the front seam.
    for (let i = 0; i <= n; i++) {
      const a = b0 + i * (cnt + 1), b = a + cnt;
      if (Math.abs(M.v[a]!.p[0]) > 0.005) continue;
      const nn = norm([0, M.n[a * 3 + 1]! + M.n[b * 3 + 1]!, M.n[a * 3 + 2]! + M.n[b * 3 + 2]!]);
      for (const q of [a, b]) for (let k = 0; k < 3; k++) M.n[q * 3 + k] = nn[k]!;
    }
  }

  // ---- skirt / tunic hem. Authored from waist to ankle; the shader remaps y and skins it.
  if (lod < 3) {
    const cnt = L(20, 10, 6), n = L(7, 4, 2);
    M.grid(n, cnt, (i, _j, _u, w) => {
      const inner = i === n && lod < 2;
      const u = inner ? 1 : Math.min(1, i / (lod < 2 ? n - 1 : n));
      const th = w * TAU - Math.PI;
      const y = mix(1.03, 0.1, u);
      const folds = lod < 2 ? 1 + 0.035 * (Math.sin(th * (lod ? 5 : 7) + 1) + 0.6 * Math.sin(th * 3 + 2)) * sm(0.15, 0.9, u) : 1;
      return { p: [Math.sin(th) * folds, y, -Math.cos(th) * folds], s: one(B.pelvis), r: R.skirt, a: u, c: inner ? 1 : folds - 1, ao: inner ? 0.3 : Math.min(1, 0.88 + (folds - 1) * 4), part: P.skirt };
    }, (p) => [0, p[1], 0]);
  }

  // ---- collar
  if (lod < 1) M.grid(2, 12, (i, _j, u, w) => {
    const ab = mix(0.28, Math.PI, w < 0.5 ? 1 - w * 2 : (w - 0.5) * 2), th = w < 0.5 ? -ab : ab;
    const front = sm(1.2, 0.28, ab);
    const y = i === 0 ? 1.48 - 0.025 * front : i === 1 ? 1.49 - 0.035 * front : 1.462 - 0.05 * front;
    const rr = i === 0 ? 0.06 : i === 1 ? 0.066 : 0.082 + 0.006 * front;
    return { p: [Math.sin(th) * rr, y, 0.016 - Math.cos(th) * rr], s: [B.chest, B.neck, 0.3], r: R.collar, a: u, ao: i === 0 ? 0.6 : 0.95, part: P.collar, m: [0.4, 0, 0, 0] };
  }, (p) => [0, 1.4, 0.018], { closed: false });

  // ---- ribbon helper for straps
  const ribbon = (pts: V3[], wdt: number, part: number, r: number) => M.grid(pts.length - 1, 1, (i, j) => {
    const p = pts[i]!, q = pts[Math.min(pts.length - 1, i + 1)]!, o = pts[Math.max(0, i - 1)]!;
    // A constant lateral axis keeps winding consistent from chest over the shoulder.
    const d = norm(sub(q, o)); const sd = norm(sub([1, 0, 0], mul(d, d[0])));
    return { p: add(p, mul(sd, (j ? 0.5 : -0.5) * wdt)), s: torsoSkin(Math.min(1.41, p[1])), r, part, ao: 0.9, c: i / pts.length, m: torsoMorph(p, p[2] < 0 ? 1 : -1).map((v, k) => (k === 1 ? Math.max(0, v) * 1.3 * sm(1.36, 1.28, p[1]) : v)) as [number, number, number, number] };
  }, (p) => [p[0], 1.25, 0.01], { closed: false });
  const over = (x: number, ys: number[]) => ys.map((y) => {
    const [hw, , , zc] = prof(TORSO, y) as [number, number, number, number];
    const q = torsoPoint(y, Math.asin(Math.min(0.95, Math.abs(x) / hw) ** 1.18), 0.016);
    return [x, y, Math.min(q[2], zc - 0.03)] as V3;
  });

  // ---- backpack
  if (lod < 3) {
    M.blob([0, 1.2, 0.172], [0.135, 0.195, 0.07], L(7, 3, 2), L(12, 8, 4), { s: [B.spine, B.chest, 0.8], r: R.pack, part: P.pack, ao: 0.9 }, 0.55, (p) => [p[0], p[1], p[1] > 1.3 ? mix(p[2], 0.15, 0.3) : p[2]]);
    if (lod === 0) M.blob([0, 1.12, 0.24], [0.1, 0.09, 0.03], 4, 8, { s: [B.spine, B.chest, 0.8], r: R.pack, part: P.pack, ao: 0.85, a: 0.5 }, 0.5);
    if (lod === 0) for (const sx of [-1, 1]) {
      const pts = over(sx * 0.1, [1.12, 1.22, 1.29, 1.35, 1.395, 1.425]);
      ribbon([...pts, [sx * 0.108, 1.446, 0.02], [sx * 0.105, 1.432, 0.1], [sx * 0.1, 1.36, 0.16]], 0.038, P.pack, R.strap);
    }
  }
  // ---- shoulder tote on the right
  if (lod < 3) {
    M.blob([0.19, 0.98, 0.05], [0.042, 0.14, 0.15], L(6, 3, 2), L(10, 6, 4), { s: [B.pelvis, B.spine, 0.7], r: R.tote, part: P.tote, ao: 0.85 }, 0.45);
    if (lod < 2) for (const dz of [-1, 1]) ribbon([[0.19, 1.09, 0.05 + dz * 0.08], [0.172, 1.17, dz < 0 ? -0.09 : 0.11], [0.15, 1.24, dz < 0 ? -0.12 : 0.125], [0.14, 1.33, dz < 0 ? -0.115 : 0.135], [0.138, 1.395, 0.02 + dz * 0.075], [0.13, 1.44, 0.02 + dz * 0.02]], 0.028, P.tote, R.strap);
  }
  // ---- carried bag, hanging from the left grip (bone frame: origin at grip, -Y down)
  if (lod < 3) {
    // A structured shopper: flat panels, creased corners, gusseted ends. `c` = 1 marks the handles.
    const top = -0.13, bot = -0.43;
    const ring: [number, number][] = lod === 0 ? [[1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]] : [[1, -1], [1, 1], [-1, 1], [-1, -1]];
    const rows = lod === 0 ? [0, 0.02, 0.5, 0.98, 1] : [0, 1];
    const at = (u: number, [cx, cz]: [number, number]): V3 => {
      const hx = mix(0.045, 0.062, u) + 0.006 * Math.sin(u * Math.PI) * (cz === 0 ? 1 : 0), hz = mix(0.15, 0.16, u) - (cx === 0 ? 0.018 * (1 - u) : 0);
      return [cx * hx, mix(top, bot, u), cz * hz];
    };
    // Each panel gets its own vertices so corners stay crisp.
    const per = lod === 0 ? 2 : 1;
    for (let f = 0; f < 4; f++) M.grid(rows.length - 1, per, (i, j) => {
      const u = rows[i]!;
      return { p: at(u, ring[(f * per + j) % ring.length]!), s: one(B_BAG), r: R.bag, part: P.bag, a: u, c: 0, ao: (f % 2 ? 0.78 : 0.95) - 0.1 * u };
    }, (p) => [0, p[1], 0], { closed: false });
    if (lod < 2) for (const [u, dir] of [[0, 1], [1, -1]] as const) M.grid(1, 1, (i, j) => ({ p: at(u, [i ? 1 : -1, j ? 1 : -1]), s: one(B_BAG), r: R.bag, part: P.bag, a: u, c: 0, ao: dir > 0 ? 0.45 : 0.6 }), () => [0, -0.28, 0], { closed: false });
    // Two looped handles meet inside the fist.
    for (const sx of lod === 0 ? [-1, 1] : [0]) {
      const n = L(8, 4, 2);
      const path = (u: number): V3 => { const t = u * Math.PI, s = Math.sin(t); return [sx * 0.045 * (1 - s) ** 1.5, mix(top - 0.01, 0.005, s ** 0.7), -0.07 * Math.cos(t) * (1 - 0.3 * s)]; };
      M.grid(n, 3, (_i, _j, u, w) => {
        const q = path(u), d = norm(sub(path(Math.min(1, u + 0.02)), path(Math.max(0, u - 0.02)))), e = norm(cross(d, [1, 0, 0])), th = w * TAU;
        return { p: add(q, add([0.006 * Math.cos(th), 0, 0], mul(e, 0.008 * Math.sin(th)))), s: one(B_BAG), r: R.bag, part: P.bag, a: u, c: 1, ao: 0.85 };
      }, (p) => { let best = path(0), bd = 1e9; for (let k = 0; k <= 16; k++) { const q = path(k / 16), dd = Math.hypot(...sub(q, p)); if (dd < bd) { bd = dd; best = q; } } return best; });
    }
  }

  // ---- headwear
  if (lod < 3) {
    M.grid(L(5, 3, 2), L(16, 10, 6), (_i, _j, u, w) => {
      const th = w * TAU, y = mix(1.7, 1.625 - 0.012 * (1 - Math.cos(th)) * 0.5, u);
      const p = headPoint(y, th, 0.022, false);
      return { p: [p[0], y + 0.026 * (1 - u * u), p[2]], s: one(B.head), r: R.hat, part: P.crown, ao: 1, a: u };
    }, () => HC, { capA: true });
    for (const face of lod < 2 ? [1, -1] : [1]) {
      const flipIn = (p: V3): V3 => [p[0], p[1] - face, p[2]];
      if (lod < 3) M.grid(L(2, 1, 1), L(16, 10, 6), (_i, _j, u, w) => {
        const th = w * TAU, r0 = 0.085, r1 = 0.17;
        const rr = mix(r0, r1, u);
        return { p: [Math.sin(th) * rr * 0.95, 1.628 - 0.035 * u * u + face * 0.003, 0.01 - Math.cos(th) * rr * 1.08], s: one(B.head), r: R.hat, part: P.brim, ao: face > 0 ? 1 : 0.55 };
      }, flipIn);
      M.grid(L(3, 1, 1), L(8, 4, 3), (_i, _j, u, w) => {
        const th = (w * 2 - 1) * 1.2, base = headPoint(1.627, th, 0.02, false);
        return { p: [base[0] * (1 - 0.25 * u), 1.627 - 0.012 * u - 0.015 * Math.abs(th) * u * 0.6 + face * 0.003, base[2] - 0.075 * u * Math.cos(th) ** 1 ], s: one(B.head), r: R.hat, part: P.visor, ao: face > 0 ? 0.95 : 0.5 };
      }, flipIn, { closed: false });
    }
  }
  if (lod < 1) {
    // glasses: two rims and temples as a thin band; lenses only when dark (handled in shader via `a`).
    for (const sx of [-1, 1]) {
      const cx = sx * 0.032, cy = 1.588, cz = -0.098;
      const rim = (k: number, grow: number): V3 => { const a = k * TAU; const e = (v: number) => Math.sign(v) * Math.abs(v) ** 0.6; return [cx + (0.024 - grow) * e(Math.cos(a)), cy + (0.017 - grow) * e(Math.sin(a)), cz + 0.004 * Math.max(0, e(Math.cos(a)) * sx)]; };
      M.grid(1, 10, (i, _j, _u, w) => ({ p: rim(w, i * 0.0028), s: one(B.head), r: R.glasses, part: P.glasses, a: 0 }), (p) => [p[0], p[1], 0]);
      M.grid(1, 10, (i, _j, _u, w) => ({ p: rim(w, i * 0.0165), s: one(B.head), r: R.glasses, part: P.glasses, a: 1 }), (p) => [p[0], p[1], 0]);
      M.grid(1, 1, (i, j) => ({ p: i ? [sx * 0.08, 1.595 - j * 0.005, 0.01] : [sx * 0.056, 1.596 - j * 0.005, cz + 0.006], s: one(B.head), r: R.glasses, part: P.glasses, a: 0 }), () => [0, 1.59, 0], { closed: false });
    }
    M.grid(1, 1, (i, j) => ({ p: [i ? 0.012 : -0.012, 1.596 - j * 0.004, -0.1], s: one(B.head), r: R.glasses, part: P.glasses, a: 0 }), () => [0, 1.59, 0], { closed: false });
  }

  // ---- props in the right hand
  if (lod < 2) {
    const w = BIND[B.handR]!;
    // Phone frame: origin at the grip, +Z toward the viewer's face, long axis Y.
    {
      const hx = 0.042, hy = 0.085, hz = 0.006, b0 = M.v.length;
      const faces: [V3, V3, V3][] = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]];
      faces.forEach(([nn, u, v], f) => {
        for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const q = add(nn, add(mul(u, i), mul(v, j)));
          M.v.push({ p: [q[0] * hx, q[1] * hy + 0.05, q[2] * hz], s: one(B_PHONE), r: R.phone, part: P.phone, a: f === 0 ? 1 : 0 });
          M.n.push(...nn);
        }
        const k = b0 + f * 4; M.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      });
    }
    // Cup: axis across the palm along Z.
    M.grid(L(4, 1), L(10, 6), (_i, _j, u, ww) => {
      const th = ww * TAU, r = mix(0.03, 0.04, u);
      return { p: [w[0] - 0.045 + r * Math.cos(th), w[1] - 0.08 + r * Math.sin(th), w[2] + 0.06 - 0.12 * u], s: one(B.handR), r: R.cup, part: P.cup, a: u };
    }, (p) => [w[0] - 0.045, w[1] - 0.08, p[2]], { capA: true, capB: true });
  }

  // ---- umbrella (bone frame: origin at grip, +Y up the shaft)
  {
    const top = 0.95, rad = 0.52;
    const gores = lod === 3 ? 6 : 8, sub_ = L(2, 1, 1, 1), rings = L(4, 2, 1, 1);
    for (const face of lod < 2 ? [1, -1] : [1]) M.grid(rings, gores * sub_, (_i, j, u, w) => {
      const th = w * TAU, ph = (j % sub_) / sub_;
      const sag = sub_ > 1 ? Math.sin(ph * Math.PI) : 0;
      const t = Math.max(0.02, u);
      const r = rad * t * (1 - 0.05 * sag * t);
      const y = top - 0.24 * t ** 1.8 - 0.018 * sag * t - (face < 0 ? 0.006 : 0);
            return { p: [Math.sin(th) * r, y, Math.cos(th) * r], s: one(B_UMBRELLA), r: R.canopy, part: P.umbrella, a: t, c: sag, ao: face < 0 ? 0.55 : 1 };
    }, (p) => [p[0] * 0.5, p[1] - face, p[2] * 0.5], { capA: true });
    if (lod < 3) M.grid(1, L(5, 4, 3), (i, _j, _u, w) => ({ p: [0.007 * Math.cos(w * TAU), i ? top + 0.05 : -0.1, 0.007 * Math.sin(w * TAU)], s: one(B_UMBRELLA), r: R.shaft, part: P.umbrella }), (p) => [0, p[1], 0]);
    if (lod < 2) M.grid(1, 6, (i, _j, _u, w) => ({ p: [0.014 * Math.cos(w * TAU), i ? 0.06 : -0.1, 0.014 * Math.sin(w * TAU)], s: one(B_UMBRELLA), r: R.shaft, part: P.umbrella }), (p) => [0, p[1], 0], { capA: true, capB: true });
  }

  // Torso and thighs overlap at the hip; shared horizontal normals hide the join.
  if (lod < 2) M.v.forEach((v, i) => {
    if (v.r !== R.torso && v.r !== R.leg) return;
    const y = v.p[1], k = v.r === R.torso ? sm(0.95, 0.86, y) : sm(0.72, 0.84, y);
    if (k <= 0) return;
    const h = norm([v.p[0] / 0.16, -0.1, (v.p[2] - 0.01) / 0.1 * 1.6]);
    const nn = norm([mix(M.n[i * 3]!, h[0], k), mix(M.n[i * 3 + 1]!, h[1], k), mix(M.n[i * 3 + 2]!, h[2], k)]);
    for (let c = 0; c < 3; c++) M.n[i * 3 + c] = nn[c]!;
  });
  // Rigid skinning far away.
  if (lod === 2) for (const v of M.v) {
    // Joint rings bend between two bones; the rest rides one.
    if (v.s[2] < 0.25 || v.s[2] > 0.75 || v.r === R.foot) v.s = one(v.s[2] > 0.5 ? v.s[1] : v.s[0]);
  }
  return pack(M);
}

function pack(M: Mesh): MeshData {
  const data = new Float32Array(M.v.length * STRIDE);
  M.v.forEach((v, i) => {
    const m = v.m ?? [0, 0, 0, 0];
    data.set([v.p[0], v.p[1], v.p[2], M.n[i * 3]!, M.n[i * 3 + 1]!, M.n[i * 3 + 2]!, v.s[0], v.s[1], v.s[2], v.r, v.a ?? 0, v.c ?? 0, v.ao ?? 1, v.part ?? 0, m[0], m[1], m[2], m[3]], i * STRIDE);
  });
  if (M.v.length > 65535) throw new Error('too many vertices');
  const gs: number[][] = [[], [], [], []];
  for (let k = 0; k < M.idx.length; k += 3) gs[groupOf(M.v[M.idx[k]!]!.part ?? 0)]!.push(M.idx[k]!, M.idx[k + 1]!, M.idx[k + 2]!);
  const groups = gs.map((q) => {
    return { index: new Uint16Array(q), tris: q.length / 3 };
  });
  return { data, index: new Uint16Array(M.idx), tris: M.idx.length / 3, groups };
}
