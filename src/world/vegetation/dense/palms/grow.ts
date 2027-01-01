/**
 * Palm and bamboo generator. Each model is planned once and emitted at three levels of detail, so
 * the levels share one silhouette. Trunks are grown upright; the shader bends them per plant.
 * After the palm growers of the trial bake and the Heritage Gardens. Pure, Y up.
 */
import { Rng, anyPerp, clamp01, cross, dot, madd, mix, mul, norm, rotate, sub, type V3 } from '../../core/build';

/** Atlas cell in texture coordinates: u0, v0 (base), u1, v1 (tip). */
export type Cell = readonly [number, number, number, number];
const cell = (x: number, y: number, w: number, h: number): Cell => [(x + 2) / 2048, 1 - (y + h - 2) / 2048, (x + w - 2) / 2048, 1 - (y + 2) / 2048];
const G = Array.from({ length: 8 }, (_, i) => cell(i * 256, 0, 256, 512));
/** Rectangles painted by tools/atlas.py. */
export const CELLS = {
  fine: G.slice(0, 3), paddle: G[3], fineMid: G.slice(4, 6), broad: [G[6]], broadMid: [G[7]],
  halfFine: [cell(0, 512, 1024, 256), cell(1024, 512, 1024, 256)], halfBroad: [cell(0, 768, 1024, 256)], halfBrush: [cell(1024, 768, 1024, 256)],
  fan: cell(0, 1024, 512, 512), fanDroop: cell(512, 1024, 512, 512), fanFar: cell(512, 1536, 512, 512),
  bamboo: [cell(1024, 1024, 512, 512), cell(1536, 1024, 512, 512)], bambooFar: cell(0, 1536, 512, 512),
};

/** Surface kinds. 0 leaf; 1..4 bark columns; 5 plain. */
export const LEAF = 0, COCO = 1, SMOOTH = 2, ROUGH = 3, CANE = 4, PLAIN = 5, STALK = 6;
/** Floats per vertex: pos3 nrm3 uv2 col3 vis kind phase sway crown. */
export const VF = 16;

export interface Skin { col: V3; kind: number; phase: number; crown: number }

export class Mesh {
  d = new Float32Array(VF * 4 * 1024);
  n = 0;
  skin: Skin = { col: [0.1, 0.1, 0.1], kind: PLAIN, phase: 0, crown: 1 };
  get tris() { return this.n / 2; }
  v(p: V3, n: V3, u: number, w: number, vis: number, sway: number, gain = 1) {
    if ((this.n + 1) * VF > this.d.length) { const e = new Float32Array(this.d.length * 2); e.set(this.d); this.d = e; }
    const d = this.d, o = this.n++ * VF, s = this.skin;
    d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = n[0]; d[o + 4] = n[1]; d[o + 5] = n[2]; d[o + 6] = u; d[o + 7] = w;
    d[o + 8] = s.col[0] * gain; d[o + 9] = s.col[1] * gain; d[o + 10] = s.col[2] * gain; d[o + 11] = vis;
    d[o + 12] = s.kind; d[o + 13] = s.phase; d[o + 14] = sway; d[o + 15] = s.crown;
  }
  data() { return this.d.slice(0, this.n * VF); }

  /** Tube through `pts`. `tile` is the metres one bark repeat covers along it. */
  tube(pts: V3[], rad: number[], sides: number, vis: (t: number) => number, crown: (t: number) => number = () => this.skin.crown, sway: (t: number) => number = () => 0, tile = 4) {
    const k = pts.length, rings: V3[][] = [], along = [0];
    let n = anyPerp(norm(sub(pts[1], pts[0])));
    for (let i = 0; i < k; i++) {
      const t = norm(sub(pts[Math.min(k - 1, i + 1)], pts[Math.max(0, i - 1)]));
      n = norm(madd(n, t, -dot(n, t)));
      const b = cross(t, n), ring: V3[] = [];
      for (let j = 0; j <= sides; j++) { const a = (j / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); ring.push([n[0] * c + b[0] * s, n[1] * c + b[1] * s, n[2] * c + b[2] * s]); }
      rings.push(ring);
      if (i) { const e = sub(pts[i], pts[i - 1]); along.push(along[i - 1] + Math.hypot(e[0], e[1], e[2]) / tile); }
    }
    const keep = this.skin.crown;
    const put = (i: number, j: number) => { const t = i / (k - 1); this.skin.crown = crown(t); this.v(madd(pts[i], rings[i][j], rad[i]), rings[i][j], j / sides, along[i], vis(t), sway(t)); };
    for (let i = 0; i < k - 1; i++) for (let j = 0; j < sides; j++) { put(i, j); put(i, j + 1); put(i + 1, j); put(i + 1, j + 1); }
    this.skin.crown = keep;
  }

  /**
   * Strip through centre points. `side[i]` is the half-width vector. The cell runs from base to tip
   * along the strip, or along its length when `across` (half fronds: left edge on the rachis).
   */
  strip(P: V3[], side: V3[], N: V3[], c: Cell, vis: number[], sway: number[], across = false, gain = 1) {
    const k = P.length - 1;
    const put = (i: number, s: number) => {
      const t = i / k, u = across ? c[0] + (c[2] - c[0]) * t : s ? c[2] : c[0], w = across ? (s ? c[3] : c[1]) : c[1] + (c[3] - c[1]) * t;
      this.v(madd(P[i], side[i], across ? s : s * 2 - 1), N[i], u, w, vis[i], sway[i], gain);
    };
    for (let i = 0; i < k; i++) { put(i, 0); put(i, 1); put(i + 1, 0); put(i + 1, 1); }
  }
}

export type Species = 'coconut' | 'royal' | 'alexandra' | 'foxtail' | 'bismarck' | 'livistona' | 'macarthur' | 'cane' | 'wax' | 'oil' | 'cycad' | 'lady' | 'traveller' | 'bamboo';
export interface Model { species: Species; height: number; crown: number; clear: number; top: number; centre: V3; radius: V3; lods: Float32Array[] }

const UP: V3 = [0, 1, 0], GOLD = 2.39996;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hz = (a: number): V3 => [Math.cos(a), 0, Math.sin(a)];
const dir = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
const sc = (a: V3, b: V3): V3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const vary = (r: Rng, c: V3, k = 0.08): V3 => mul(c, 1 + r.gauss() * k);
const along = (P: V3[], t: number): V3 => { const f = clamp01(t) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)); return mix(P[i], P[i + 1], f - i); };

interface Feather {
  H: number; R: number; taper: number; flare: number; bulge: number; bark: V3; skin: number;
  sheath: number; sheathCol: V3; n: number; L: number; e0: [number, number]; e1: [number, number]; bend: number;
  span: number; petiole: number; planes: number[]; brush?: boolean; droop: number; grav: number; sweep: number;
  groups: number; col: V3; aged: V3; rachis: V3; broad?: boolean; nuts?: boolean; core: number; jit: number;
}
const base: Feather = {
  H: 8, R: 0.16, taper: 0.8, flare: 0.6, bulge: 0, bark: [0.15, 0.135, 0.118], skin: COCO, sheath: 0, sheathCol: [0.1, 0.085, 0.06],
  n: 26, L: 4.2, e0: [1.3, 0.0], e1: [0.15, -1.5], bend: 1.2, span: 0.27, petiole: 0.14, planes: [0.25, -0.05], droop: 0.5, grav: 0.45, sweep: 0.6,
  groups: 48, col: [0.075, 0.105, 0.04], aged: [1.18, 1.04, 0.9], rachis: [0.13, 0.13, 0.05], core: 0.7, jit: 0.12,
};
const FEATHER: Record<string, Feather> = {
  coconut: { ...base, nuts: true },
  royal: { ...base, H: 11.5, R: 0.3, taper: 0.72, flare: 0.3, bulge: 0.14, bark: [0.2, 0.19, 0.172], skin: SMOOTH, sheath: 1.8, sheathCol: [0.075, 0.105, 0.05],
    n: 18, L: 4.4, e0: [1.3, -0.35], e1: [0.3, -1.8], bend: 1.3, span: 0.24, petiole: 0.08, planes: [0.75, 0.1, 0.4, -0.2], droop: 0.6, grav: 0.4, groups: 62, col: [0.06, 0.095, 0.038], aged: [1.1, 1.02, 0.95], rachis: [0.09, 0.12, 0.045], core: 0.5, jit: 0.2 },
  alexandra: { ...base, H: 10, R: 0.14, taper: 0.75, flare: 0.7, bark: [0.17, 0.165, 0.15], skin: CANE, sheath: 1.1, sheathCol: [0.07, 0.115, 0.045],
    n: 13, L: 3.4, e0: [1.25, 0.15], e1: [0.0, -1.4], span: 0.24, petiole: 0.1, planes: [0.15, -0.1], droop: 0.8, grav: 0.65, groups: 64, col: [0.058, 0.092, 0.04], aged: [1.08, 1.02, 0.95], rachis: [0.09, 0.12, 0.045], core: 0.3, jit: 0.1 },
  foxtail: { ...base, H: 7, R: 0.15, taper: 0.8, flare: 0.25, bulge: 0.15, bark: [0.165, 0.16, 0.148], skin: SMOOTH, sheath: 0.9, sheathCol: [0.075, 0.115, 0.06],
    n: 10, L: 3.0, e0: [1.25, 0.5], e1: [0.1, -0.9], bend: 1.5, span: 0.2, petiole: 0.1, brush: true, droop: 0.2, grav: 0.25, sweep: 0.7, groups: 90, col: [0.06, 0.098, 0.038], aged: [1.1, 1.02, 0.95], rachis: [0.09, 0.12, 0.05], core: 0.3, jit: 0.3 },
  macarthur: { ...base, H: 5, R: 0.05, taper: 0.85, flare: 0.1, bark: [0.13, 0.13, 0.11], skin: CANE, sheath: 0.6, sheathCol: [0.07, 0.11, 0.05],
    n: 8, L: 2.1, e0: [1.2, 0.3], e1: [0.2, -0.9], span: 0.27, petiole: 0.12, planes: [0.3, 0.1], droop: 0.4, grav: 0.3, groups: 20, broad: true, col: [0.055, 0.09, 0.038], aged: [1.08, 1.02, 0.95], rachis: [0.08, 0.11, 0.045], core: 0.2, jit: 0.12 },
  cane: { ...base, H: 3.8, R: 0.035, taper: 0.85, flare: 0.1, bark: [0.17, 0.15, 0.06], skin: CANE, sheath: 0.5, sheathCol: [0.16, 0.15, 0.05],
    n: 7, L: 2.1, e0: [1.3, 0.5], e1: [-0.3, -1.3], bend: 1.1, span: 0.3, petiole: 0.15, planes: [0.7, 0.5], droop: 0.7, grav: 0.5, groups: 22, col: [0.085, 0.115, 0.04], aged: [1.15, 1.03, 0.9], rachis: [0.16, 0.15, 0.05], core: 0.2, jit: 0.12 },
  wax: { ...base, H: 4.5, R: 0.045, taper: 0.85, flare: 0.1, bark: [0.09, 0.1, 0.06], skin: CANE, sheath: 0.8, sheathCol: [0.3, 0.05, 0.025],
    n: 8, L: 1.9, e0: [1.35, 0.7], e1: [0.8, -0.3], span: 0.3, petiole: 0.12, planes: [0.6, 0.4], droop: 0.3, grav: 0.2, groups: 22, col: [0.055, 0.092, 0.04], aged: [1.06, 1.02, 0.95], rachis: [0.2, 0.07, 0.04], core: 0.2, jit: 0.1 },
  oil: { ...base, H: 5, R: 0.38, taper: 0.9, flare: 0.3, bark: [0.1, 0.085, 0.07], skin: ROUGH, n: 26, L: 4.6, e0: [1.35, 0.0], e1: [0.6, -0.9], span: 0.22, planes: [0.6, 0.1, 0.35], droop: 0.35, grav: 0.25, groups: 40, col: [0.058, 0.09, 0.036], jit: 0.2 },
  cycad: { ...base, H: 0.7, R: 0.16, taper: 0.95, flare: 0.1, bark: [0.09, 0.075, 0.06], skin: ROUGH, n: 28, L: 1.4, e0: [1.3, 0.1], e1: [0.8, -0.35], bend: 1.4, span: 0.2, petiole: 0.15, planes: [0.45, 0.35], droop: 0.1, grav: 0.05, groups: 18, col: [0.045, 0.08, 0.032], aged: [1.12, 1.04, 0.95], rachis: [0.08, 0.1, 0.04], core: 0.15, jit: 0.05 },
};

type Emit = (m: Mesh, lod: number) => void;
const skin = (m: Mesh, col: V3, kind: number, phase = 0, crown = 1) => { m.skin = { col, kind, phase, crown } as Skin; };
const pick = <T>(lod: number, a: T, b: T, c: T) => (lod === 0 ? a : lod === 1 ? b : c);

interface Frond { P: V3[]; T: V3[]; S: V3[]; N: V3[]; L: number; age: number; seed: number; phase: number; col: V3; out: V3; centre: V3; fold: number; sag: number }

function spine(o: V3, az: number, e0: number, e1: number, L: number, k: number, yaw: number, roll: number) {
  const P: V3[] = [], T: V3[] = [], S: V3[] = [], N: V3[] = [];
  let p = o;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, a = az + yaw * t, d = dir(a, lerp(e0, e1, Math.pow(t, k))), s = rotate(hz(a + Math.PI / 2), d, roll * (0.5 + t));
    P.push(p); T.push(d); S.push(s); N.push(cross(s, d)); p = madd(p, d, L / 12);
  }
  return { P, T, S, N, L };
}

function crown(F: Feather, top: V3, r: Rng, n: number, L: number, col: V3, centre: V3, lean?: number): Frond[] {
  const out: Frond[] = [], a0 = r.range(0, 6.28);
  for (let i = 0; i < n; i++) {
    const age = i / Math.max(1, n - 1);
    let az = a0 + i * GOLD + r.gauss() * 0.18;
    // Stems in a clump carry their fronds outward.
    if (lean !== undefined) { const off = Math.atan2(Math.sin(az - lean), Math.cos(az - lean)); az = lean + off * 0.75; }
    const e0 = lerp(F.e0[0], F.e0[1], age) + r.gauss() * 0.08, e1 = Math.max(-1.8, lerp(F.e1[0], F.e1[1], age) + r.gauss() * 0.15);
    const len = L * r.range(0.9, 1.08) * lerp(0.82, 1, clamp01(age * 4));
    const o = madd([top[0], top[1] - age * F.core, top[2]], hz(az), F.R * 0.6);
    const tone = sc(mix([1.08, 1.08, 0.95], [1, 1, 1], clamp01(age * 3)), mix([1, 1, 1], F.aged, clamp01(age * 2 - 1)));
    out.push({ ...spine(o, az, e0, e1, len, F.bend * r.range(0.85, 1.2), r.gauss() * 0.15, r.gauss() * 0.25), age, seed: r.int(1e9), phase: r.next(),
      col: vary(r, sc(col, tone), 0.07), out: hz(az), centre, fold: (1 - clamp01(age * 5)) * 0.4, sag: lerp(0.75, 1.25, age) * r.range(0.85, 1.15) });
  }
  return out;
}

function frond(m: Mesh, F: Feather, f: Frond, lod: number, share: number) {
  const r = new Rng(f.seed + lod * 7919), t0 = F.petiole;
  const frame = (t: number) => ({ p: along(f.P, t), T: norm(along(f.T, t)), S: norm(along(f.S, t)), N: norm(along(f.N, t)) });
  const env = (u: number) => (u < 0.35 ? lerp(0.6, 1, Math.sin((u / 0.35) * 1.5708)) : lerp(1, 0.3, ((u - 0.35) / 0.65) ** 1.5));
  const shade = lerp(1, 0.72, f.age);
  const vis = (t: number, a: number) => clamp01((0.35 + 0.5 * clamp01((t - t0) / 0.5) + 0.2 * a) * shade);
  const sway = (t: number, a: number) => clamp01(t * t * 0.8 + t * 0.15 + a * 0.1);
  // Shading normals follow the crown, with some of each frond's own facing.
  const nrm = (p: V3, own: V3): V3 => { const o = norm(sub(p, f.centre)); const q = own[1] < 0 ? mul(own, -1) : own; return norm([o[0] + q[0] * 0.6, o[1] * 0.8 + 0.45 + q[1] * 0.4, o[2] + q[2] * 0.6]); };
  const blade = (fr: ReturnType<typeof frame>, side: number, dih: number, L: number, sweep: number, segs: number) => {
    const P = [fr.p], cs = Math.cos(sweep), ss = Math.sin(sweep);
    for (let i = 0; i < segs; i++) {
      const a = (i + 0.5) / segs, d = F.brush ? dih : dih - F.droop * f.sag * (0.3 * a + 1.4 * a * a) * (1 - f.fold);
      const v = norm(madd(madd(mul(fr.S, side * Math.cos(d) * cs), fr.N, Math.sin(d) * cs), fr.T, ss));
      const g = Math.min(1, F.grav * f.sag * (0.2 + a * 1.3)) * (1 - f.fold);
      P.push(madd(P[i], norm([v[0] * (1 - g * 0.4), v[1] * (1 - g * 0.6) - g, v[2] * (1 - g * 0.4)]), L / segs));
    }
    return P;
  };

  if (lod < 2) {
    const segs = f.L < 2.5 ? pick(lod, 2, 1, 0) : pick(lod, 5, 2, 0), end = pick(lod, 0.8, 0.4, 0), P: V3[] = [], R: number[] = [];
    for (let i = 0; i <= segs; i++) { const t = (i / segs) * end; P.push(along(f.P, t)); R.push(f.L * 0.008 * (1 - t * 0.9) * (i ? 1 : 1.6)); }
    skin(m, mix(F.rachis, f.col, 0.3), STALK, f.phase);
    m.tube(P, R, 3, (q) => vis(q * end, 0.3), () => 1, (q) => sway(q * end, 0));
  }
  skin(m, f.col, LEAF, f.phase);

  if (lod === 0 || (lod === 1 && F.brush)) {
    const count = Math.max(6, Math.round(F.groups * share * (lod ? 0.4 : 1))), segs = F.grav < 0.1 ? 1 : 2;
    const cells: readonly Cell[] = F.broad ? CELLS.broad : lod ? CELLS.fineMid : CELLS.fine;
    const pitch = (f.L * (1 - t0)) / (F.brush ? count / 3 : count / (F.planes.length > 2 ? 3 : 2));
    const w0 = r.range(0, 6);
    for (let i = 0; i < count; i++) {
      const u = (i + r.next() * 0.7) / count, t = lerp(t0, 0.985, u), fr = frame(t), side = F.brush || i % 2 ? 1 : -1;
      const dih = F.brush ? i * GOLD + r.gauss() * 0.3 : lerp(F.planes[Math.floor(i / 2) % F.planes.length] + 0.2 * (1 - u) + (Math.sin(u * 9 + w0 + side) + r.gauss() * 0.6) * F.jit, 1.1, f.fold);
      const L = f.L * F.span * env(u) * r.range(0.9, 1.1) * 1.08;
      const P = blade(fr, side, dih, L, F.sweep + 0.35 * u * u + f.fold * 0.5 + r.gauss() * 0.05, segs);
      const W = Math.max(L * 0.16, Math.min(L * 0.55, pitch * 1.05)) * lerp(1, 0.7, u) * (lod ? 1.3 : 1);
      const roll = r.gauss() * (F.brush ? 0.8 : 0.2);
      const S = P.map((_, k) => { const d = norm(sub(P[Math.min(segs, k + 1)], P[Math.max(0, k - 1)])); let s = norm(madd(fr.T, d, -dot(fr.T, d))); s = rotate(s, d, roll); return mul(s, W * (k ? 1 : 0.8)); });
      const own = norm(cross(S[1], sub(P[segs], P[0])));
      let c = vary(r, f.col, 0.07);
      if (r.chance(0.01 + f.age * 0.04)) c = sc(c, [1.25, 1.08, 0.85]);
      m.skin.col = c;
      m.strip(P, S, P.map((p) => nrm(p, own)), r.pick(cells), P.map((_, k) => vis(t, k / segs)), P.map((_, k) => sway(t, k / segs)));
    }
    return;
  }

  // Further off each side of the frond is one curved sheet carrying the same leaflets.
  const c = r.pick(F.broad ? CELLS.halfBroad : F.brush || F.planes.length > 2 ? CELLS.halfBrush : CELLS.halfFine);
  const small = f.L < 2.5, segs = pick(lod, 6, small ? 3 : 5, small ? 2 : 3), rows = pick(lod, 2, small ? 1 : 2, 1);
  const planes = F.brush ? (lod === 2 ? [0.5, 2.6, -1.57] : [0.5]) : lod === 1 && F.planes.length > 2 ? [0.7, -0.1] : [F.planes[0] * 0.7];
  for (const pl of planes) for (const side of F.brush ? [1] : [1, -1]) {
    const grid: V3[][] = [], ts: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs, t = lerp(t0, 1, u), fr = frame(t);
      // The painted leaflets already taper, so the sheet keeps most of its width.
      const L = f.L * F.span * (0.75 + 0.35 * env(u)) * (lod === 2 ? 1.15 : 1.05) * (planes.length > 1 && !F.brush ? 0.9 : 1);
      grid.push(blade(fr, side, lerp(pl, 1.1, f.fold), L, 0.15, rows)); ts.push(t);
    }
    for (let j = 0; j < rows; j++) {
      const sub_: Cell = [c[0], lerp(c[1], c[3], j / rows), c[2], lerp(c[1], c[3], (j + 1) / rows)];
      const P = grid.map((g) => g[j]), S = grid.map((g) => sub(g[j + 1], g[j]));
      m.strip(P, S, P.map((p, i) => nrm(p, norm(cross(S[i], sub(P[Math.min(segs, i + 1)], P[Math.max(0, i - 1)]))))), sub_, ts.map((t) => vis(t, (j + 0.5) / rows)), ts.map((t) => sway(t, 0.5)), true);
    }
  }
}

function trunk(m: Mesh, F: Feather, at: (t: number) => V3, H: number, lod: number, single: boolean, bark: V3) {
  const n = single ? pick(lod, 10, 5, 2) : pick(lod, 4, 2, 1), sides = single ? pick(lod, 10, 6, 4) : pick(lod, 5, 3, 3);
  const P: V3[] = [], R: number[] = [], top = H - F.sheath;
  for (let i = 0; i <= n; i++) {
    const t = single && lod === 0 ? (i / n) ** 1.4 : i / n, y = lerp(-0.4, top, t);
    P.push(at(y));
    R.push(F.R * lerp(1, F.taper, t) * (1 + F.bulge * Math.exp(-(((t - 0.45) / 0.2) ** 2))) * (1 + F.flare * Math.exp(-Math.max(0, y) / 0.45)) * (lod === 2 && !single ? 1.5 : 1));
  }
  const cr = (q: number) => (single ? 0 : q);
  skin(m, bark, F.skin, 0, 0);
  m.tube(P, R, sides, (q) => lerp(0.75, 0.5, q ** 3) + 0.15 * Math.sin(q * 3.14), cr, () => 0, single ? 4 : 2.5);
  const r0 = R[n];
  skin(m, F.sheathCol, PLAIN, 0, 0);
  if (F.sheath) {
    const k = pick(lod, 3, 1, 1), Q: V3[] = [], W: number[] = [];
    for (let i = 0; i <= k; i++) { const t = i / k; Q.push(at(top - 0.05 + (F.sheath + 0.1) * t)); W.push(r0 * (1.08 + 0.18 * Math.sin(t * 3.14) - 0.3 * t)); }
    m.tube(Q, W, sides, (q) => 0.6 - 0.2 * q, () => (single ? 0 : 1));
  } else if (lod < 2) {
    m.tube([at(H - F.L * 0.21), at(H - F.L * 0.07), at(H + F.L * 0.08)], [r0, r0 * 1.9, r0 * 0.7], pick(lod, 8, 5, 4), () => 0.35, () => 0);
  }
}

function single(sp: Species, r: Rng) {
  const F0 = FEATHER[sp], F: Feather = { ...F0 };
  F.R *= r.range(0.9, 1.12); F.grav *= r.range(0.8, 1.25); F.droop *= r.range(0.8, 1.25);
  F.e1 = [F.e1[0] + r.range(-0.15, 0.15), F.e1[1] + r.range(-0.15, 0.2)];
  F.e0 = [F.e0[0], F.e0[1] + r.range(-0.2, 0.25)];
  const H = F.H, top: V3 = [0, H, 0], n = Math.round(F.n * r.range(0.85, 1.12)), L = F.L * r.range(0.92, 1.08);
  const col = vary(r, sc(F.col, [r.range(0.93, 1.1), 1, r.range(0.92, 1.08)]), 0.06), bark = vary(r, F.bark, 0.08);
  const fr = crown(F, top, r, n, L, col, [0, H - L * 0.25, 0]);
  const nuts = F.nuts && r.chance(0.5) ? Array.from({ length: 7 }, (_, i): V3 => madd([0, H - r.range(0.55, 0.95), 0], hz(i * 2.4), 0.36)) : [];
  const share = Math.min(1.15, F.n / n);
  const emit: Emit = (m, lod) => {
    trunk(m, F, (y) => [0, y, 0], H, lod, true, bark);
    if (lod === 0) { skin(m, [0.11, 0.12, 0.04], PLAIN); for (const c of nuts) m.tube([madd(c, UP, -0.14), c, madd(c, UP, 0.14)], [0.04, 0.14, 0.04], 5, () => 0.45); }
    fr.forEach((f, i) => { if (lod < 2 || n < 16 || i % 4 !== 3) frond(m, F, f, lod, share); });
  };
  return { emit, top: H };
}

function clump(sp: Species, r: Rng) {
  const F = FEATHER[sp], k = r.int(3) + 5, a0 = r.range(0, 6.28), col = vary(r, F.col, 0.06), centre: V3 = [0, F.H * 0.55, 0];
  const stems = Array.from({ length: k }, (_, i) => {
    // Evenly spaced bearings and outward splay keep the stems apart.
    const az = a0 + ((i + r.range(-0.2, 0.2)) / k) * 6.283, o = hz(az), inner = i === 0;
    const H = F.H * (inner ? 1.05 : r.range(0.55, 1.0)), foot = inner ? 0.05 : r.range(0.25, 0.4), splay = inner ? 0.1 : r.range(0.6, 1.2) * (1.3 - H / F.H * 0.5);
    const at = (y: number): V3 => { const t = clamp01(y / H); return madd([0, y, 0], o, foot + splay * (1 - (1 - t) ** 1.8)); };
    return { at, H, bark: vary(r, F.bark), fr: crown(F, at(H), r, F.n + r.int(3) - 1, F.L * r.range(0.85, 1.1) * (0.7 + 0.3 * H / F.H), col, centre, inner ? undefined : az) };
  });
  const emit: Emit = (m, lod) => stems.forEach((s, i) => {
    if (lod === 2 && i % 2) return;
    trunk(m, F, s.at, s.H, lod, false, s.bark);
    s.fr.forEach((f, j) => { if (lod === 0 || (lod === 1 ? j % 4 !== 3 : j % 2 === 0)) frond(m, F, f, lod, 40 / (k * F.n)); });
  });
  return { emit, top: F.H };
}

function fanPalm(sp: Species, r: Rng) {
  const silver = sp === 'bismarck';
  const H = silver ? 6.2 : 6.5, R = (silver ? 0.27 : 0.15) * r.range(0.9, 1.1), n = Math.round((silver ? 30 : 28) * r.range(0.88, 1.1));
  const col: V3 = vary(r, silver ? [0.075, 0.098, 0.095] : [0.06, 0.098, 0.04], 0.06), bark: V3 = vary(r, silver ? [0.13, 0.115, 0.1] : [0.12, 0.115, 0.105]);
  const stalk: V3 = silver ? [0.09, 0.1, 0.085] : [0.1, 0.12, 0.05];
  const c: V3 = [0, H - 0.4, 0], a0 = r.range(0, 6.28), size = (silver ? 3.0 : 2.3) * r.range(0.92, 1.08), reach = silver ? 1.15 : 1.2;
  const fans = Array.from({ length: n }, (_, i) => {
    const age = i / (n - 1), az = a0 + i * GOLD + r.gauss() * 0.15, el = lerp(1.35, silver ? -0.75 : -0.6, age) + r.gauss() * 0.08;
    const d = dir(az, el), o: V3 = madd([0, H - age * 0.8, 0], hz(az), R * 0.6), at = madd(o, d, reach * r.range(0.85, 1.15));
    const grow = norm(madd(d, UP, 0.25));
    let face = norm(madd(madd(d, UP, 0.7), hz(az + 1.57), r.gauss() * 0.45));
    if (Math.abs(dot(face, grow)) > 0.93) face = hz(az + 1.57);
    const side = norm(cross(grow, face)); face = cross(side, grow);
    return { o, at, grow, side, face, age, s: size * r.range(0.88, 1.1), phase: r.next(), col: vary(r, sc(col, mix([1, 1, 1], [1.12, 1.03, 0.92], age)), 0.07), cup: r.range(0.3, 0.5) };
  });
  const emit: Emit = (m, lod) => {
    const k = pick(lod, 8, 4, 2), P: V3[] = [], W: number[] = [];
    for (let i = 0; i <= k; i++) { const t = i / k; P.push([0, lerp(-0.4, H - 0.3, t), 0]); W.push(R * (1.08 - 0.15 * t + 0.35 * Math.exp(-t * 10))); }
    skin(m, bark, silver ? ROUGH : CANE, 0, 0);
    m.tube(P, W, pick(lod, 10, 6, 4), (q) => 0.85 - 0.35 * q ** 3);
    if (lod < 2) { skin(m, mul(bark, 0.8), ROUGH, 0, 0); m.tube([[0, H - 1.3, 0], [0, H - 0.6, 0], [0, H + 0.1, 0]], [R * 0.93, R * 1.25, R * 0.5], pick(lod, 8, 5, 4), () => 0.35); }
    fans.forEach((f, i) => {
      if (lod === 2 && i % 3 === 2) return;
      if (lod < 2) { skin(m, mix(stalk, f.col, 0.4), STALK, f.phase); m.tube([f.o, f.at], [silver ? 0.04 : 0.028, 0.02], 3, (q) => 0.4 + 0.3 * q, () => 1, (q) => q * 0.3); }
      skin(m, f.col, LEAF, f.phase);
      const s = f.s * (lod === 2 ? 1.2 : 1), cl = lod === 2 ? CELLS.fanFar : silver ? CELLS.fan : CELLS.fanDroop;
      const nx = pick(lod, 4, 2, 1), ny = pick(lod, 3, 2, 1), droop = silver ? 0.22 : 0.35;
      const pt = (a: number, b: number): V3 => {
        const x = (a - 0.5) * s, y = (b - 0.4) * s, rr = Math.hypot(x, y) / s;
        const p = madd(madd(madd(f.at, f.side, x), f.grow, y), f.face, f.cup * s * (a - 0.5) ** 2 * 2);
        return madd(p, UP, -droop * s * rr * rr * 2.5);
      };
      const put = (i2: number, j: number) => {
        const a = i2 / nx, b = j / ny, p = pt(a, b), o = norm(sub(p, c)), q = f.face[1] < 0 ? mul(f.face, -1) : f.face;
        const e = clamp01(Math.hypot(a - 0.5, b - 0.4) * 2);
        m.v(p, norm([o[0] + q[0] * 0.9 + f.side[0] * (a - 0.5), o[1] * 0.8 + 0.4 + q[1] * 0.5, o[2] + q[2] * 0.9 + f.side[2] * (a - 0.5)]), lerp(cl[0], cl[2], a), lerp(cl[1], cl[3], b), clamp01((0.4 + 0.6 * e) * lerp(1, 0.7, f.age)), 0.3 + 0.4 * e);
      };
      for (let j = 0; j < ny; j++) for (let i2 = 0; i2 < nx; i2++) { put(i2, j); put(i2 + 1, j); put(i2, j + 1); put(i2 + 1, j + 1); }
    });
  };
  return { emit, top: H };
}

function bamboo(r: Rng) {
  const H = 10, k = 16 + r.int(6), a0 = r.range(0, 6.28), golden = r.chance(0.5), col = vary(r, [0.07, 0.105, 0.038], 0.06);
  const culms = Array.from({ length: k }, (_, i) => {
    const az = a0 + (i / k) * 6.283 + r.range(-0.1, 0.1), o = hz(az), ring = (i % 3) / 2;
    const h = H * lerp(1.05, 0.8, ring) * r.range(0.9, 1.05), foot = 0.3 + ring * 0.6, splay = lerp(1.0, 2.8, ring) * r.range(0.8, 1.2);
    const at = (t: number): V3 => madd([0, lerp(-0.3, h, t) - splay * 0.25 * t ** 4, 0], o, foot + splay * t ** 2.4);
    const sprays = Array.from({ length: 22 }, (_, j) => {
      const t = 0.34 + 0.66 * ((j + r.next()) / 22), b = az + r.gauss() * 0.9;
      const d = norm([Math.cos(b), r.range(-0.9, 0.1), Math.sin(b)]), face = norm(madd(UP, r.dir(), 1.1));
      return { p: at(t), t, d, side: norm(cross(d, face)), s: r.range(1.1, 1.6), col: vary(r, col, 0.1), cell: r.pick(CELLS.bamboo) };
    });
    return { at, sprays, phase: r.next(), col: vary(r, golden && r.chance(0.75) ? [0.26, 0.21, 0.07] : [0.1, 0.13, 0.05], 0.12) };
  });
  const emit: Emit = (m, lod) => culms.forEach((c, i) => {
    const n = pick(lod, 6, 3, 2), P = Array.from({ length: n + 1 }, (_, j) => c.at((0.85 * j) / n));
    if (lod === 0 || i % (lod + 1) === 0) { skin(m, c.col, CANE, c.phase, 0); m.tube(P, P.map((_, j) => lerp(0.06, 0.02, j / n) * (1 + lod * 0.5)), pick(lod, 4, 3, 3), (q) => 0.5 + 0.3 * q, (q) => q, (q) => q * q * 0.6, 3); }
    c.sprays.forEach((s, j) => {
      if (j % [1, 2, 4][lod]) return;
      skin(m, s.col, LEAF, c.phase, s.t);
      const L = s.s * pick(lod, 1, 1.35, 1.9), rows = lod ? 1 : 2, Q: V3[] = [], S: V3[] = [], N: V3[] = [], V: number[] = [], W: number[] = [];
      for (let q = 0; q <= rows; q++) {
        const a = q / rows, p = madd(madd(s.p, s.d, L * a - 0.2), UP, -0.35 * L * a * a), o = norm([p[0], (p[1] - 5) * 0.6 + 1, p[2]]);
        Q.push(p); S.push(mul(s.side, L / 2)); N.push(o); V.push(clamp01(0.35 + 0.45 * a + 0.3 * (s.t - 0.4))); W.push(s.t * 0.6 + a * 0.3);
      }
      m.strip(Q, S, N, lod === 2 ? CELLS.bambooFar : s.cell, V, W);
    });
  });
  return { emit, top: H };
}

/** Lady palm: a dense clump of thin canes carrying small split fans. */
function lady(r: Rng) {
  const H = 1.9, k = 14 + r.int(5), col = vary(r, [0.05, 0.088, 0.036], 0.06), c: V3 = [0, 0.3, 0];
  const canes = Array.from({ length: k }, (_, i) => {
    const az = i * GOLD, o = hz(az), q = Math.sqrt((i + 0.5) / k), h = H * (1 - 0.45 * q) * r.range(0.8, 1.05);
    const foot = madd([0, -0.1, 0], o, 0.1 + q * 0.4), top = madd([0, h, 0], o, 0.15 + q * 0.75);
    const fans = Array.from({ length: 4 }, (_, j) => {
      const b = az + j * 2.1 + r.gauss() * 0.4, at = madd(mix(foot, top, 1 - j * 0.13), hz(b), 0.15), grow = dir(b, r.range(0.1, 0.8));
      const side = norm(cross(grow, norm(madd(UP, r.dir(), 0.6))));
      return { at, grow, side, s: r.range(0.6, 0.8), col: vary(r, col, 0.1), vis: clamp01(0.9 - j * 0.15 - (1 - h / H) * 0.4) };
    });
    return { foot, top, fans, phase: r.next() };
  });
  const emit: Emit = (m, lod) => canes.forEach((s, i) => {
    if (lod < 2 && (lod === 0 || i % 2)) { skin(m, [0.08, 0.07, 0.045], PLAIN, s.phase, 0); m.tube([s.foot, s.top], [0.015, 0.012], 3, () => 0.35, (q) => q); }
    s.fans.forEach((f, j) => {
      if (j % [1, 2, 4][lod] !== (lod ? i % [1, 2, 4][lod] : 0)) return;
      skin(m, f.col, LEAF, s.phase, 1);
      const L = f.s * pick(lod, 1, 1.3, 1.7), rows = lod ? 1 : 2, P: V3[] = [], S: V3[] = [], N: V3[] = [];
      for (let q = 0; q <= rows; q++) { const a = q / rows, p = madd(madd(f.at, f.grow, (a - 0.35) * L), UP, -0.25 * L * a * a); P.push(p); S.push(mul(f.side, L / 2)); N.push(norm(madd(sub(p, c), UP, 0.5))); }
      m.strip(P, S, N, lod === 2 ? CELLS.fanFar : CELLS.fanDroop, P.map(() => f.vis), P.map(() => 0.3));
    });
  });
  return { emit, top: H };
}

/** Traveller's palm: long-stalked paddle leaves in one upright fan. */
function traveller(r: Rng) {
  const H = 2.6, n = 16 + r.int(6), col = vary(r, [0.06, 0.1, 0.045], 0.06);
  const leaves = Array.from({ length: n }, (_, i) => {
    const f = (i / (n - 1)) * 2 - 1, a = f * 1.3 + r.gauss() * 0.04, o: V3 = [f * 0.12, H - Math.abs(f) * 0.9, (i % 2 ? 0.04 : -0.04)];
    const d = norm([Math.sin(a), Math.cos(a), r.gauss() * 0.07]), at = madd(o, d, r.range(1.5, 2.0));
    const g = norm([Math.sin(a * 1.08), Math.cos(a * 1.08) + 0.1, d[2]]), side = rotate(norm(cross(g, [0, 0, 1])), g, r.gauss() * 0.6);
    return { o, at, g, side, L: r.range(2.2, 2.8), col: vary(r, col, 0.08), phase: r.next(), face: i % 2 ? 1 : -1 };
  });
  const emit: Emit = (m, lod) => {
    skin(m, [0.12, 0.115, 0.1], CANE, 0, 0);
    m.tube([[0, -0.3, 0], [0, H - 0.6, 0], [0, H + 0.3, 0]], [0.24, 0.2, 0.12], pick(lod, 8, 5, 4), () => 0.7);
    leaves.forEach((l, i) => {
      if (lod === 2 && i % 2) return;
      skin(m, mul(l.col, 1.1), STALK, l.phase); m.tube([l.o, madd(l.at, l.g, 0.3)], [0.09, 0.03], 3, () => 0.55, () => 1, (q) => q * 0.2);
      skin(m, l.col, LEAF, l.phase);
      const rows = pick(lod, 3, 2, 1), P: V3[] = [], S: V3[] = [], N: V3[] = [];
      for (let q = 0; q <= rows; q++) { const a = q / rows, p = madd(madd(l.at, l.g, l.L * a), UP, -0.5 * a * a); P.push(p); S.push(mul(l.side, lod === 2 ? 0.6 : 0.45)); N.push(norm([p[0], 2.5, 1.5 * l.face])); }
      m.strip(P, S, N, CELLS.paddle, P.map((_, q) => 0.6 + 0.4 * (q / rows)), P.map((_, q) => 0.2 + 0.5 * (q / rows)));
    });
  };
  return { emit, top: H };
}

export function grow(species: Species, variant: number): Model {
  const r = new Rng(`${species}/${variant}`);
  const g = species === 'bamboo' ? bamboo(r) : species === 'lady' ? lady(r) : species === 'traveller' ? traveller(r) : species === 'bismarck' || species === 'livistona' ? fanPalm(species, r)
    : species === 'macarthur' || species === 'cane' || species === 'wax' ? clump(species, r) : single(species, r);
  const lods = [0, 1, 2].map((l) => { const m = new Mesh(); g.emit(m, l); return m.data(); });
  const d = lods[0], ys: number[] = [], rs: number[] = [];
  for (let o = 0; o < d.length; o += VF * 3) if (d[o + 12] === LEAF) { ys.push(d[o + 1]); rs.push(Math.hypot(d[o], d[o + 2])); }
  ys.sort((a, b) => a - b); rs.sort((a, b) => a - b);
  const q = (a: number[], f: number) => a[Math.floor(f * (a.length - 1))];
  const clear = q(ys, 0.04), height = q(ys, 0.99), rad = q(rs, 0.97);
  return { species, height, crown: rad * 2, clear, top: g.top, centre: [0, (clear + height) / 2, 0], radius: [rad, (height - clear) / 2, rad], lods };
}
