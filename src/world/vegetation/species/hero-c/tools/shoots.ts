// Botanical recipes and the dense source shoots. Pure and deterministic: the texture baker and the
// model builder grow exactly the same shoots.
import { Rng, add, anyPerp, cross, madd, mix, mul, norm, rotate, sub, dot, type V3 } from '../../../core/build';

export interface Leaf { at: V3; d: V3; n: V3; L: number; kind: string; pick: number; col: V3; bend: number; cup: number; tr: number; wide: number; flower?: boolean; fine?: boolean }
export interface Twig { pts: V3[]; r0: number; r1: number; col: V3 }
export interface Shoot { leaves: Leaf[]; twigs: Twig[] }

export interface Recipe {
  kinds: string[]; L: number; wide: number; col: V3; young: V3; youngP: number; oldP: number;
  gap: number; opp: boolean; spread: number; twigs: number; len: number; twig: V3; tr: number; droop: number;
  flower?: { col: V3; size: number; n: number; rad: number; p: number };
  /** Share of the twig, from its tip, that carries bougainvillea bracts in place of leaves. */
  bracts?: number;
}
const BARK: V3 = [0.09, 0.07, 0.05];
export const RECIPES: Record<string, Recipe> = {
  // Murraya paniculata: glossy obovate leaflets, yellow-green flush.
  murraya: { kinds: ['clean', 'small'], L: 0.027, wide: 0.95, col: [0.04, 0.082, 0.03], young: [0.062, 0.112, 0.034], youngP: 0.1, oldP: 0.001, gap: 0.0078, opp: false, spread: 0.95, twigs: 16, len: 0.25, twig: [0.06, 0.06, 0.04], tr: 0.4, droop: 0.2 },
  // Duranta erecta: lighter ovate leaves with a yellow-green flush.
  duranta: { kinds: ['clean', 'broad'], L: 0.028, wide: 0.92, col: [0.05, 0.094, 0.03], young: [0.078, 0.128, 0.034], youngP: 0.15, oldP: 0.001, gap: 0.0115, opp: true, spread: 1.0, twigs: 13, len: 0.25, twig: [0.07, 0.065, 0.04], tr: 0.5, droop: 0.2 },
  // Phyllanthus myrtifolius: arching fronds of tiny two-ranked leaves on reddish stems.
  phyl: { kinds: ['small', 'clean'], L: 0.026, wide: 0.85, col: [0.04, 0.084, 0.03], young: [0.064, 0.114, 0.035], youngP: 0.12, oldP: 0.001, gap: 0.0075, opp: false, spread: 1.1, twigs: 16, len: 0.27, twig: [0.065, 0.05, 0.035], tr: 0.45, droop: 0.5 },
  // Ixora coccinea: stiff opposite lanceolate leaves and red-orange corymbs.
  ixora: { kinds: ['lance'], L: 0.062, wide: 0.8, col: [0.036, 0.074, 0.03], young: [0.058, 0.096, 0.033], youngP: 0.1, oldP: 0.003, gap: 0.022, opp: true, spread: 0.85, twigs: 10, len: 0.28, twig: BARK, tr: 0.45, droop: 0.15, flower: { col: [0.4, 0.085, 0.055], size: 0.02, n: 34, rad: 0.034, p: 0.22 } },
  // Bougainvillea: ovate leaves under papery crimson bracts.
  boug: { kinds: ['clean', 'small'], L: 0.048, wide: 1.15, col: [0.04, 0.082, 0.031], young: [0.062, 0.11, 0.034], youngP: 0.1, oldP: 0.003, gap: 0.016, opp: false, spread: 0.9, twigs: 12, len: 0.28, twig: BARK, tr: 0.55, droop: 0.3, flower: { col: [0.4, 0.06, 0.065], size: 0.034, n: 14, rad: 0.04, p: 0.45 } },
};

export const jit = (c: V3, r: Rng, v = 0.22, h = 0.05): V3 => { const k = 1 + r.gauss() * v, q = r.gauss() * h; return [c[0] * k * (1 + q), c[1] * k, c[2] * k * (1 - q)]; };
/** Stable 0..1 value from a position, for variation that leaves the random stream alone. */
const hash = (p: V3, k: number) => { const s = Math.sin(p[0] * 1271.1 + p[1] * 3117.7 + p[2] * 747.3 + k) * 43758.5453; return s - Math.floor(s); };
/** Occasional yellowing on older green leaves. */
export const aged = (c: V3, p: V3, k: number, chance = 0.012): V3 => (c[1] > c[0] * 1.6 && hash(p, k) < chance ? mix(c, [0.12, 0.12, 0.035], 0.35 + hash(p, k + 1) * 0.3) : c);
export const tilt = (n: V3, r: Rng, k: number) => norm(madd(n, r.dir(), k));
const Z: V3 = [0, 0, 1];

export function path(at: V3, d: V3, L: number, pull: V3, r: Rng, n = 6): V3[] {
  const pts = [at]; let p = at, v = d;
  for (let i = 0; i < n; i++) { v = norm(madd(madd(v, pull, 1 / n), r.dir(), 0.08)); p = madd(p, v, L / n); pts.push(p); }
  return pts;
}
export function along(pts: V3[], t: number): [V3, V3] {
  const f = Math.min(pts.length - 1.0001, t * (pts.length - 1)), i = Math.floor(f);
  return [mix(pts[i], pts[i + 1], f - i), norm(sub(pts[i + 1], pts[i]))];
}
const plen = (pts: V3[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(...sub(p, pts[i])), 0);

/** A domed head of florets. */
export function bloom(S: Shoot, R: Recipe, at: V3, d: V3, r: Rng, k: number) {
  const F = R.flower!, c = madd(at, d, F.rad * 0.5);
  for (let i = 0; i < F.n; i++) {
    const o = norm(madd(r.dir(), d, 0.9)), out = r.range(0.7, 1.05);
    S.leaves.push({ at: madd(c, o, F.rad * k * out), d: anyPerp(o), n: tilt(o, r, 0.4), L: F.size * k * r.range(0.85, 1.15), kind: 'flower', pick: r.next(), col: mul(jit(F.col, r, 0.15, 0.06), 0.6 + out * 0.4), bend: 0, cup: 0.3, tr: 0.3, wide: 1, flower: true });
  }
}

/** One leafy twig. `face` is the side leaves turn toward. */
export function twig(S: Shoot, R: Recipe, at: V3, d: V3, face: V3, L: number, r: Rng, k = 1, flowers = 1) {
  const pts = path(at, d, L, [0, -R.droop * 0.6, 0], r);
  S.twigs.push({ pts, r0: 0.0022, r1: 0.0008, col: R.twig });
  const len = plen(pts), n = Math.max(3, Math.round(len / (R.gap * k)));
  const flush = r.chance(R.youngP * 2) ? R.youngP * 1.6 : 0.02;
  let side = norm(cross(d, face));
  for (let i = 0; i < n; i++) {
    const t = 0.08 + (0.92 * i) / n, [p, dir] = along(pts, t);
    side = norm(madd(side, dir, -dot(side, dir)));
    const up = cross(side, dir);
    const young = t > 1 - flush;
    if (R.bracts && R.flower && flowers > 0 && t > 1 - R.bracts * Math.min(1, flowers) && i % 3 !== 1) {
      // Bougainvillea in bloom: trios of thin, pointed papery bracts near the ends of the twigs.
      for (let q = 0; q < 3; q++) {
        const o = norm(madd(madd(r.dir(), face, 0.9), dir, 0.4));
        S.leaves.push({ at: madd(madd(p, o, 0.014 * k), face, 0.01), d: rotate(anyPerp(o), o, q * 2.1), n: tilt(o, r, 0.5), L: R.flower.size * k * r.range(0.9, 1.15), kind: 'small', pick: r.next(), col: mul(jit(R.flower.col, r, 0.12, 0.05), 0.9 + t * 0.2), bend: 0, cup: 0.5, tr: 0.45, wide: 1.3, flower: true });
      }
      continue;
    }
    for (const s of R.opp ? [-1, 1] : [i % 2 ? 1 : -1]) {
      const roll = R.opp ? (i % 2) * 1.1 - 0.55 + r.gauss() * 0.3 : r.gauss() * (R.droop > 0.4 ? 0.25 : 0.6);
      const sd = rotate(mul(side, s), dir, roll);
      const a = R.spread * (1.1 - t * 0.5) + r.gauss() * 0.15;
      const ld = norm(madd(add(mul(dir, Math.cos(a)), mul(sd, Math.sin(a))), up, r.gauss() * 0.25 + 0.1));
      const old = !young && r.chance(R.oldP);
      let col = old ? jit([0.2, 0.15, 0.03], r) : jit(young ? mix(R.col, R.young, r.range(0.5, 1)) : R.col, r);
      // Each twig leans a little warmer or cooler, and a few lower leaves are yellowing.
      const lean = (hash(at, 3) - 0.5) * 0.18 + (hash(p, s) - 0.5) * 0.08;
      col = [col[0] * (1 + lean), col[1], col[2] * (1 - lean * 0.8)];
      if (!young && t < 0.6) col = aged(col, p, s * 7);
      S.leaves.push({ at: p, d: ld, n: tilt(norm(add(up, mul(face, 0.5))), r, 0.55), L: R.L * k * r.range(0.85, 1.12) * (young ? 0.8 : 1) * (t > 0.85 ? 0.8 : 1), kind: old ? 'old' : r.pick(R.kinds), pick: r.next(), col, bend: r.range(0.1, 0.35), cup: r.range(0.2, 0.5), tr: R.tr * (young ? 1.3 : 0.7 + hash(p, 5) * 0.6), wide: R.wide });
    }
  }
  if (R.flower && !R.bracts && r.chance(R.flower.p * flowers)) bloom(S, R, pts[pts.length - 1], norm(add(along(pts, 1)[1], face)), r, k);
  return pts;
}

/** A branched shoot growing along +Y from the origin, facing +Z. */
export function shoot(S: Shoot, R: Recipe, at: V3, d: V3, face: V3, L: number, r: Rng, o: { k?: number; twigs?: number; flowers?: number; fan?: number } = {}) {
  const k = o.k ?? 1, n = o.twigs ?? R.twigs, fan = o.fan ?? 1;
  const main = twig(S, R, at, d, face, L, r, k, o.flowers);
  S.twigs[S.twigs.length - 1].r0 = 0.003;
  const side = norm(cross(d, face));
  for (let i = 0; i < n; i++) {
    const t = 0.12 + (0.75 * (i + r.next())) / n, [p, dir] = along(main, t);
    const s = i % 2 ? 1 : -1, a = r.range(0.45, 0.95) * fan;
    const sd = rotate(mul(side, s), dir, r.gauss() * 0.45);
    const td = norm(add(mul(dir, Math.cos(a)), mul(sd, Math.sin(a))));
    const sub_ = twig(S, R, p, td, tilt(face, r, 0.35), L * r.range(0.4, 0.62) * (1.15 - t * 0.6), r, k, o.flowers);
    if (i % (R.droop > 0.4 ? 2 : 3) === 0) {
      const [q, qd] = along(sub_, 0.45);
      twig(S, R, q, norm(rotate(qd, face, -s * 0.6)), face, L * 0.28, r, k, 0);
    }
  }
}

export interface Cell { name: string; kind: string; type: string; rect: [number, number, number, number]; v: number; box?: number; pivot?: [number, number]; sheet?: number; match?: string }
export const TYPES = Object.keys(RECIPES);

/** Bougainvillea recipe in full bloom. */
export const blooming = (base: Recipe, col: V3, bracts = 0.62): Recipe => ({ ...base, bracts, gap: 0.019, flower: { ...base.flower!, col, size: 0.034 } });

/** Half-width of the square frame around an ixora head texture. */
export const HEAD_BOX = 0.062;

/** Flower texture seen face-on: an ixora head, or a loose group of bougainvillea bracts. */
export function head(S: Shoot, R: Recipe, r: Rng, cluster = false) {
  const F = R.flower!;
  if (cluster) {
    // Seven trios of 3-4 cm bracts, unevenly spaced.
    for (let g = 0; g < 7; g++) {
      const a = g * 2.4 + r.gauss() * 0.4, e = g ? r.range(0.028, 0.055) : 0.005, c: V3 = [Math.cos(a) * e, Math.sin(a) * e, (1 - e * 10) * 0.03];
      const o = tilt(Z, r, 0.5), spin = r.range(0, 6), col = jit(F.col, r, 0.1, 0.05);
      for (let i = 0; i < 3; i++) {
        const d = rotate(anyPerp(o), o, spin + i * 2.09), L = r.range(0.04, 0.046);
        S.leaves.push({ at: madd(c, d, L * 0.42), d, n: tilt(norm(madd(o, d, -0.3)), r, 0.2), L, kind: 'papery', pick: 0, col: mul(col, r.range(0.92, 1.08)), bend: 0, cup: 0.4, tr: 0.45, wide: 1.1, flower: true });
      }
    }
    return;
  }
  // 20 separate florets on one shallow dome, with gaps between them.
  const n = 20, rad = 0.04;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r.gauss() * 0.1, e = Math.sqrt((i + 0.3) / n) * r.range(0.95, 1.03), o = norm([Math.cos(a) * e, Math.sin(a) * e, 2.2 - e * 0.6]);
    const d = norm(cross(o, anyPerp(o)));
    S.leaves.push({ at: [Math.cos(a) * e * rad, Math.sin(a) * e * rad, (1 - e * e) * rad * 0.5 + r.range(0, 0.01)], d: rotate(d, o, r.range(0, 6)), n: tilt(o, r, 0.25), L: 0.025 * r.range(0.92, 1.08), kind: 'star', pick: r.next(), col: mul(jit(F.col, r, 0.12, 0.03), 1.05 - e * 0.1), bend: 0, cup: 0.2, tr: 0.2, wide: 1, flower: true });
  }
}

/** Two more shoots fanning out behind the first, so each card is a full clump. */
export function tuft(S: Shoot, R: Recipe, r: Rng, s: number, fl: number) {
  shoot(S, R, [0, 0.02, -0.04], norm([-0.42 * s, 1, 0]), Z, R.len * 0.8, r, { twigs: Math.round(R.twigs * 0.7), flowers: fl * 0.5 });
  shoot(S, R, [0, 0.01, -0.08], norm([0.45 * s, 1, 0]), Z, R.len * 0.72, r, { twigs: Math.round(R.twigs * 0.7), flowers: fl * 0.3 });
}

/** Atlas layout: per type two shoots, one twig, one LOD cluster and one core patch. */
export const CELLS: Cell[] = (() => {
  const out: Cell[] = [];
  const row = (y: number, h: number, items: [string, string, string, number, number][]) => {
    let x = 0;
    for (const [name, kind, type, v, w] of items) { out.push({ name, kind, type, v, rect: [x, y, w, h] }); x += w; }
    if (x > 2048) throw new Error('row overflow');
  };
  const T = TYPES;
  // 5 types. Most texels go to the near shoots.
  row(0, 512, T.map((t) => [`${t}0`, 'shoot', t, 0, 408]));
  row(512, 512, T.map((t) => [`${t}1`, 'shoot', t, 1, 408]));
  row(1024, 448, T.map((t) => [`lod-cluster.${t}0`, 'lod', t, 0, 408]));
  row(1472, 320, T.map((t) => [`core.${t}`, 'core', t, 0, 408]));
  row(1792, 256, [...T.flatMap((t) => [0, 1].map((v) => [`twig.${t}${v}`, 'twig', t, v, 192] as [string, string, string, number, number])), ['stem', 'stem', '', 0, 128]]);
  return out;
})();

const cache = new Map<string, Shoot>();
export function grow(name: string): Shoot {
  const hit = cache.get(name); if (hit) return hit;
  const c = CELLS.find((q) => q.name === name)!, R = RECIPES[c.type], r = new Rng('hero-c/' + name);
  const S: Shoot = { leaves: [], twigs: [] };
  const fl = c.v === 1 ? (c.type === 'ixora' ? 0 : 0.25) : 1;
  if (c.kind === 'shoot') {
    shoot(S, R, [0, 0, 0], norm([r.gauss() * 0.1, 1, 0]), Z, R.len, r, { flowers: fl });
    tuft(S, R, r, c.v ? 1 : -1, fl);
  } else if (c.kind === 'twig') {
    const m = twig(S, R, [0, 0, 0], [0, 1, 0], Z, R.len * 0.62, r, 1, c.v ? 0 : 1.5);
    for (const s of [-1, 1]) { const [p] = along(m, 0.3 + r.next() * 0.2); twig(S, R, p, norm([s * 0.6, 1, 0]), Z, R.len * 0.3, r, 1, 0); }
  } else if (c.kind === 'lod' || c.kind === 'core') {
    const core = c.kind === 'core', rad = core ? 0.34 : 0.3, n = core ? 44 : 30;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, e = Math.sqrt((i + 0.5) / n) * rad;
      const at: V3 = [Math.cos(a) * e, Math.sin(a) * e * 0.9 - 0.1, -e * 0.3 + r.range(-0.08, 0.08)];
      const d = norm([Math.cos(a) * 0.8 + r.gauss() * 0.4, 0.8 + Math.sin(a) * 0.5, r.gauss() * 0.2]);
      shoot(S, R, madd(at, d, -0.12), d, tilt(Z, r, 0.4), R.len * 1.05, r, { k: core ? 1.2 : R.L < 0.03 ? 1.6 : 1.3, twigs: Math.round(R.twigs * 0.7), flowers: core ? 0 : c.type === 'ixora' ? 0.35 : 0.6 });
    }
  }
  cache.set(name, S);
  return S;
}
