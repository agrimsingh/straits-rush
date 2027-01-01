// Turns a grown tree into meshes and bakes the light of its fixtures into the vertices, traced through the crown.
import { add, cross, dot, len, mix, mul, norm, sub, type V } from '../../../../tracks/supertree-loop/mesh';
import type { AtlasInfo, Card, Grown, Limb } from './grow';

/** A spot light in the tree's frame. `power` is the irradiance at `ref` metres. */
export interface Lamp { p: V; aim: V; cone: number; power: number; ref: number; range: number; c: V; bark: number; leaf: number; /** A wash on the trunk, which the wood it lights does not shadow. */ wash?: boolean }

export interface Geo { pos: number[]; nrm: number[]; uv: number[]; lit: number[]; amb: number[]; dir: number[]; face: number[]; idx: number[] }
export const geo = (): Geo => ({ pos: [], nrm: [], uv: [], lit: [], amb: [], dir: [], face: [], idx: [] });

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Foliage density on a coarse grid. */
class Density {
  o: V; n: [number, number, number]; d: Float32Array;
  constructor(g: Grown, cover: number, readonly c = 0.6) {
    const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9];
    for (const k of g.cards) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], k.o[i] - 3); hi[i] = Math.max(hi[i], k.o[i] + 3); }
    lo[1] = Math.min(lo[1], -1);
    this.o = lo; this.n = [0, 1, 2].map((i) => Math.max(1, Math.ceil((hi[i] - lo[i]) / c))) as [number, number, number];
    this.d = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
    for (const k of g.cards) {
      const w = (k.size * k.size * cover) / (c * c * c) / 9;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.put(add(add(k.o, k.dir, k.size * a * 0.25), k.side, k.size * b * 0.25), w);
    }
    // Wood stops light too.
    for (const l of g.limbs) if (l.order < 3) for (let i = 0; i + 1 < l.pts.length; i++) {
      const a = l.pts[i], b = l.pts[i + 1], L = len(sub(b, a)), r = l.r0 + (l.r1 - l.r0) * (i / l.pts.length), m = Math.max(1, Math.ceil(L / c));
      for (let j = 0; j < m; j++) this.put(mix(a, b, (j + 0.5) / m), ((2 * r * L) / m / (c * c * c)) * 1.5);
    }
  }
  private at(x: number, y: number, z: number) {
    const i = Math.floor((x - this.o[0]) / this.c), j = Math.floor((y - this.o[1]) / this.c), k = Math.floor((z - this.o[2]) / this.c);
    return i < 0 || j < 0 || k < 0 || i >= this.n[0] || j >= this.n[1] || k >= this.n[2] ? -1 : (k * this.n[1] + j) * this.n[0] + i;
  }
  private put(p: V, w: number) { const i = this.at(p[0], p[1], p[2]); if (i >= 0) this.d[i] += w; }
  /** Leaf area crossed between `p` and the point `dist` away along `d`. */
  depth(p: V, d: V, dist: number, skip = 0.5) {
    let s = 0;
    const st = this.c;
    for (let t = skip; t < dist; t += st) {
      const i = this.at(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t);
      if (i >= 0) s += this.d[i] * st;
      else if (p[1] + d[1] * t > this.o[1] + this.n[1] * st) break;
    }
    return s;
  }
}

const SKY: V[] = [[0, 1, 0], [0.8, 0.6, 0], [-0.8, 0.6, 0], [0, 0.6, 0.8], [0, 0.6, -0.8], [0.7, 0.15, 0.7], [-0.7, 0.15, -0.7], [0.7, 0.15, -0.7], [-0.7, 0.15, 0.7]].map((v) => norm(v as V));

export interface Look {
  absorb: number; sky: number; wrap: number; through: number;
  /** Irradiance the brightest tenth of the crown is brought to, and the same for wood. */
  level: number; wood: number;
  /** How much whole masses differ in the light they catch, and the contrast of the falloff. */
  vary: number; gamma: number;
  /** Share of light that bounces on between leaves. */
  bounce: number;
  /** Weight of the light on each lobe of the crown. */
  lobes: number[];
  /** Dim light that reaches every leaf, as a share of `level`. */
  rest: number;
}

interface Hit { e: number; L: V; c: V; l: Lamp }
interface Lit { hits: Hit[]; L: V; sky: number; vary: number }

export class Lighter {
  D: Density; cards: Lit[]; ref = 1; kw = 1; kl = 1; lo = 0; hi = 1;
  constructor(readonly g: Grown, readonly lamps: Lamp[], readonly look: Look, cover: number) {
    this.D = new Density(g, cover);
    const sums: number[] = [], skies: number[] = [];
    this.cards = g.cards.map((c) => {
      const hsh = Math.sin(c.group * 12.9898 + g.girth * 78.2) * 43758.5453, rnd = hsh - Math.floor(hsh);
      const vary = (1 + look.vary * (rnd * 2 - 1)) * (look.lobes[c.lobe] ?? 1);
      const hits = this.gather(c.o, true).map((q) => ({ ...q, e: q.e * vary }));
      sums.push(hits.reduce((s, q) => s + q.e, 0));
      const sky = this.sky(c.o); skies.push(sky);
      return { hits, L: main(hits), sky, vary };
    });
    const q = (a: number[], f: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * f)] ?? 0; };
    this.ref = Math.max(1e-4, q(sums, 0.9));
    const s0 = q(skies, 0.1), s1 = q(skies, 0.9), ys = g.cards.map((c) => c.o[1]);
    this.lo = q(ys, 0.05); this.hi = Math.max(this.lo + 1, q(ys, 0.95));
    for (const c of this.cards) c.sky = clamp((c.sky - s0) / Math.max(1e-3, s1 - s0), 0, 1);
    const wood: number[] = [];
    for (const l of g.limbs) if (l.order < 1) for (const p of l.pts) if (p[1] > 0.8) wood.push(this.gather(p, false).reduce((s, h) => s + h.e, 0));
    const wr = q(wood, 0.6);
    if (wr > 1e-4) this.kw = look.wood / wr;
  }
  /** Unshadowed light of one lamp at p, and the direction to it. */
  reach(l: Lamp, p: V): { e: number; L: V; d: number } | null {
    const v = sub(l.p, p), d = len(v) + 1e-3;
    if (d > l.range) return null;
    const L = mul(v, 1 / d), c = -dot(L, l.aim);
    // A soft beam: brightest on its axis and fading out without an edge.
    const a = Math.acos(clamp(c, -1, 1)) / l.cone;
    if (a > 2.2) return null;
    const beam = Math.exp(-1.6 * a * a);
    const fall = Math.min(2.5, Math.pow((l.ref * l.ref + 1) / (d * d + 1), 0.8)) * (1 - ss(l.range * 0.6, l.range, d));
    return { e: l.power * beam * fall, L, d };
  }
  gather(p: V, leaf: boolean): Hit[] {
    const out: Hit[] = [];
    for (const l of this.lamps) {
      const q = this.reach(l, p);
      if (!q || q.e < 1e-3) continue;
      const T = l.wash && !leaf ? 1 : Math.exp(-this.D.depth(p, q.L, q.d - 0.3, leaf ? 0.6 : 1.2) * this.look.absorb), b = this.look.bounce;
      const e = q.e * (T * (1 - b) + b) * (leaf ? l.leaf : l.bark);
      if (e > 1e-3) out.push({ e, L: q.L, c: l.c, l });
    }
    return out;
  }
  /** Light of one lamp on leaves at p, in the calibrated units of this tree. */
  leaf(l: Lamp, p: V, vary: number): Hit | null {
    const q = this.reach(l, p);
    if (!q || q.e < 1e-3) return null;
    const T = Math.exp(-this.D.depth(p, q.L, q.d - 0.3, 0.4) * this.look.absorb), b = this.look.bounce;
    const e = (q.e * (T * (1 - b) + b) * l.leaf * vary) / this.ref;
    return { e: this.look.level * Math.pow(Math.min(2.2, e), this.look.gamma), L: q.L, c: l.c, l };
  }
  sky(p: V) { let s = 0; for (const d of SKY) s += Math.exp(-this.D.depth(p, d, 14, 0.6) * this.look.sky); return s / SKY.length; }
}

function main(hits: Hit[]): V { let best: V = [0, -1, 0], bw = 0; for (const q of hits) if (q.e > bw) { bw = q.e; best = q.L; } return best; }

type Put = (p: V, n: V, u: number, v: number, E: V, amb: number, L: V, kind: number, f?: V) => number;

/** Writes one tree at `at` into `G`. `lod` 0 is the near mesh, 1 the far one. */
export function mesh(g: Grown, Lt: Lighter, atlas: AtlasInfo, at: V, lod: number, G: Geo) {
  const put: Put = (p, n, u, v, E, amb, L, kind, f = [0, 0, 0]) => {
    G.face.push(f[0], f[1], f[2]);
    G.pos.push(p[0] + at[0], p[1] + at[1], p[2] + at[2]); G.nrm.push(n[0], n[1], n[2]); G.uv.push(u, v);
    G.lit.push(E[0], E[1], E[2]); G.amb.push(amb, kind); G.dir.push(L[0], L[1], L[2]);
    return G.pos.length / 3 - 1;
  };
  for (const l of g.limbs) {
    if (lod > 0 && l.order > 2) continue;
    tube(l, lod, g.habit.bark, Lt, put, G);
  }
  const row = atlas.rows[g.habit.fam];
  const keep = lod > 0 ? 0.4 : 1, grow = lod > 0 ? 1.45 : 1;
  const n = Math.floor(g.cards.length * keep), first = G.pos.length / 3;
  for (let i = 0; i < n; i++) card(g.cards[i], Lt.cards[i], g, row, Lt, lod, grow, put, G);
  // Bring every crown to the same peak, so none floods and none goes dark.
  const from = first * 3;
  if (lod === 0) {
    const e: number[] = [];
    for (let i = from + 1; i < G.lit.length; i += 3) e.push(G.lit[i]);
    e.sort((x, y) => x - y);
    Lt.kl = clamp((Lt.look.level * 0.8) / Math.max(1e-3, e[Math.floor(e.length * 0.9)] ?? 1), 0.6, 1.8);
  }
  for (let i = from; i < G.lit.length; i++) G.lit[i] *= Lt.kl;
}

function tube(l: Limb, lod: number, bark: number, Lt: Lighter, put: Put, G: Geo) {
  const sides = lod > 0 ? [6, 5, 3, 3][l.order] : [14, 9, 5, 3][l.order];
  const step = lod > 0 ? 2 : 1;
  const pts = l.pts.filter((_, i) => i % step === 0 || i === l.pts.length - 1);
  const n = pts.length;
  let d = norm(sub(pts[1], pts[0]));
  let x = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const around = Math.max(1, Math.round((2 * Math.PI * l.r0) / 1.4));
  const tile = (2 * Math.PI * Math.max(l.r0, 0.08)) / around;
  let run = 0, base = -1;
  const seed = l.pts[0][0] * 3.1 + l.pts[0][2] * 1.7 + l.r0 * 40;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), p = pts[i];
    if (i) run += len(sub(p, pts[i - 1]));
    d = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    x = norm(add(x, d, -dot(x, d)));
    const y = cross(d, x);
    let r = l.r0 + (l.r1 - l.r0) * Math.pow(t, l.order === 0 ? 2.5 : l.order === 1 ? 0.8 : 1);
    const hgt = Math.max(0, p[1]);
    const fl = l.flare ? l.flare * Math.exp(-hgt / 0.6) : 0;
    // Limbs swell where they leave the trunk.
    if (l.order === 1) r *= 1 + 0.3 * Math.exp(-t * 9);
    const lit = Lt.gather(p, false), L = main(lit), sky = 0.4 + 0.6 * Lt.sky(p);
    // Weathered bark: darker toward the ground and uneven along the trunk.
    const mot = (1 + 0.2 * Math.sin(p[1] * 1.9 + seed + p[0] * 2.1) * Math.sin(p[1] * 0.8 + p[2] * 2.7)) * (0.65 + 0.35 * ss(0, 1.6, hgt)) * (l.order > 1 ? 0.8 : 1);
    // Light climbing from the foot: strongest low on the trunk and fading out along the limbs.
    const fade = (0.45 + 0.75 * Math.exp(-Math.max(0, hgt - 1.5) / 5)) * (l.order > 1 ? 0.8 : 1) * (Lt.g.habit.stems > 1 ? 0.7 : 1);
    const first = G.pos.length / 3;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2, N = add(mul(x, Math.cos(a)), y, Math.sin(a));
      // Buttresses at the foot and a slightly irregular section.
      const lobe = l.order === 0 ? 1 + 0.09 * Math.sin(3 * a + seed + hgt * 1.7) * Math.sin(hgt * 2.3 + seed * 2) + fl * (0.5 + 0.5 * Math.sin(4 * a + seed) ** 2) : 1 + 0.05 * Math.sin(2 * a + seed);
      const E: V = [0, 0, 0];
      for (const q of lit) { const f = Math.max(0, dot(N, q.L) * 0.85 + 0.3) * Math.min(2, q.e * Lt.kw / Math.max(Lt.look.wood, 1e-4)) * Lt.look.wood * mot * fade; E[0] += q.c[0] * f; E[1] += q.c[1] * f; E[2] += q.c[2] * f; }
      put(add(p, N, r * lobe), N, (s / sides) * around, run / Math.max(tile, 0.6), E, sky * (0.75 + 0.25 * N[1]) * mot, L, 1 + bark);
    }
    if (base >= 0) for (let s = 0; s < sides; s++) { const a = base + s, b = first + s; G.idx.push(a, a + 1, b, a + 1, b + 1, b); }
    base = first;
  }
}

function card(k: Card, lit: Lit, g: Grown, row: number, Lt: Lighter, lod: number, grow: number, put: Put, G: Geo) {
  const size = k.size * grow, c = mix(k.o, g.mid, (grow - 1) * 0.2);
  const u0 = k.cell / 4, v0 = 1 - (row + 1) / 4;
  const grid = lod > 0 ? [-1, 1] : [-1, 0, 1];
  const first = G.pos.length / 3, { wrap: w, through } = Lt.look;
  for (const v of grid) for (const u of grid) {
    const bend = lod > 0 ? 0 : (0.12 - 0.1 * (u * u + v * v)) * size;
    const off = add(mul(k.side, u * size * 0.5), k.dir, v * size * 0.5);
    const p = add(add(c, off), k.face, bend);
    const N = norm(add(add(add(k.n, k.side, u * 0.3), k.dir, v * 0.3), [0, 1, 0], 0.05));
    const E: V = [0, 0, 0];
    const at = add(c, off, 0.6);
    // Spill from the garden around keeps the unlit side readable.
    const up = clamp((p[1] - g.clear) / (g.h - g.clear), 0, 1), rest = Lt.look.rest * (1 - 0.6 * up) * (0.6 + 0.6 * lit.sky);
    E[0] += rest * 1.05 * k.tone[0]; E[1] += rest * k.tone[1]; E[2] += rest * 0.85 * k.tone[2];
    for (const h of lit.hits) {
      const q = Lt.leaf(h.l, at, lit.vary);
      if (!q) continue;
      // Leaves facing the lamp take most; light also passes through from behind.
      const f = dot(N, q.L);
      const lam = Math.max(0, (f + w) / (1 + w)), back = Math.max(0, -f) * through;
      // Light thins toward the top of the crown and favours leaves turned down to the lamp.
      const e = q.e * (0.3 + 1.1 * lam + back) * (1 - 0.4 * ss(0.4, 1.1, (p[1] - Lt.lo) / (Lt.hi - Lt.lo)));
      E[0] += q.c[0] * e * k.tone[0]; E[1] += q.c[1] * e * k.tone[1]; E[2] += q.c[2] * e * k.tone[2];
    }
    const amb = (0.35 + 0.65 * lit.sky) * (0.8 + 0.25 * N[1]) * k.tone[1];
    const uu = (k.flip ? -u : u) * 0.5 + 0.5;
    put(p, N, u0 + uu / 4, v0 + (v * 0.5 + 0.5) / 4, E, amb, lit.L, 0, k.face);
  }
  const C = grid.length;
  for (let j = 0; j + 1 < C; j++) for (let i = 0; i + 1 < C; i++) { const a = first + j * C + i; G.idx.push(a, a + 1, a + C, a + 1, a + C + 1, a + C); }
}
