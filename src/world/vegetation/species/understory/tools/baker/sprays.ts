// Botanical recipes for each atlas cell. Camera looks down -Z; +Y is the growth direction.
import { Rng, add, anyPerp, cross, madd, mix, mul, norm, rotate, type V3 } from '../../../../core/build';
import type { CellPlan } from './cells';
import { Mesh3, along, jitter, leaf, path, tilt, twig, type LeafShape } from './leaves';

const Z: V3 = [0, 0, 1], Y: V3 = [0, 1, 0];
const ang = (a: number, z = 0): V3 => norm([Math.sin(a), Math.cos(a), z]);
interface C { m: Mesh3; r: Rng; px: number }

const shape = (len: number, wid: number, peak: number, tip: number, base: number, veins: number, o: Partial<LeafShape> = {}): LeafShape => ({ len, wid, peak, tip, base, veins, ...o });
const petal = (wid: number, peak: number, tip: number, o: Partial<LeafShape> = {}) => shape(0.02, wid, peak, tip, 0.8, 0, { mode: 2, bend: -0.15, cup: 0.3, trans: 0.6, ...o });
const G1: V3 = [0.05, 0.095, 0.026], G2: V3 = [0.04, 0.08, 0.028], YOUNG: V3 = [0.12, 0.18, 0.035], OLD: V3 = [0.16, 0.13, 0.03], DRY: V3 = [0.1, 0.065, 0.03];
const BARK: V3 = [0.09, 0.065, 0.045], STALK: V3 = [0.06, 0.1, 0.03];

function blossom(c: C, at: V3, face: V3, size: number, col: V3, n: number, sh: LeafShape, open = 0.35, eye?: V3) {
  const a = anyPerp(face), b = cross(face, a), o = c.r.range(0, 6.3);
  for (let i = 0; i < n; i++) {
    const t = o + (i / n) * 6.283;
    const rad = add(mul(a, Math.cos(t)), mul(b, Math.sin(t)));
    leaf(c.m, madd(at, rad, size * 0.05), norm(madd(rad, face, open)), face, size * c.r.range(0.9, 1.1), sh, jitter(col, c.r, 0.08, 0.04), c.r, c.px);
  }
  if (eye) leaf(c.m, add(madd(at, face, size * 0.4), mul(a, -size * 0.15)), a, face, size * 0.3, petal(0.9, 0.5, 0.6), eye, c.r, c.px);
}

interface Recipe {
  sh: LeafShape; col: V3; young: V3; old?: V3;
  opp?: boolean; gap: number; spread: number; flare: number;
  twigs: number; depths?: number; stem?: V3; bloom?: number; bare?: number;
  flower?: (c: C, at: V3, d: V3, col: V3) => void; fcol?: V3; up?: number; base?: number; lodK?: number; lodF?: number;
}

function shoot(c: C, R: Recipe, at: V3, d: V3, L: number, scale = 1): [V3, V3] {
  const { m, r, px } = c;
  const pts = path(at, d, L, [0, R.up ?? 0.1, 0.1], r, 5, 0.1);
  const rr = Math.max(0.0018, L * 0.008);
  twig(m, pts, rr, rr * 0.4, mix(R.stem ?? BARK, STALK, 0.4), 0.7 / px);
  const n = Math.max(2, Math.round(L / (R.gap * R.sh.len / (R.base ?? R.sh.len) * 0.85)));
  const own = jitter(R.col, r, 0.1, 0.07);
  for (let i = 0; i <= n; i++) {
    const t = (R.bare ?? 0.12) + (1 - (R.bare ?? 0.12)) * (i / n);
    const [p, td] = along(pts, t);
    const sides = R.opp ? [-1, 1] : [i % 2 ? 1 : -1];
    for (const s of sides) {
      let dir = rotate(td, Z, s * R.spread * (1.15 - 0.6 * t) * r.range(0.8, 1.2));
      if (R.opp && i % 2) dir = rotate(dir, td, 0.9);
      dir = tilt(norm(add(dir, [0, 0, r.range(-0.2, 0.5)])), r, 0.2);
      const face = tilt(norm([0, 0.4, 1]), r, 0.6);
      const yk = Math.max(0, (t - 0.6) / 0.4);
      let col = jitter(mix(own, R.young, yk * yk * r.range(0.4, 1)), r, 0.14, 0.08);
      if (r.chance(0.025)) col = mix(col, R.old ?? (r.chance(0.6) ? OLD : DRY), 0.75);
      const len = R.sh.len * scale * r.range(0.8, 1.2) * (1 - 0.45 * yk);
      leaf(m, p, dir, face, len, R.sh, col, r, px);
    }
  }
  const [e, ed] = along(pts, 1);
  leaf(m, e, ed, tilt(Z, r, 0.5), R.sh.len * scale * 0.55, R.sh, jitter(R.young, r), r, px);
  return [e, ed];
}

function branchlet(c: C, R: Recipe, at: V3, d: V3, L: number, density = 1, flowers = 1, lod = false) {
  const { m, r, px } = c;
  const pts = path(at, d, L * 0.82, [0, 0.15, 0], r, 6, 0.07);
  twig(m, pts.slice(1), Math.max(0.0025, L * 0.008), 0.0012, R.stem ?? BARK, 0.7 / px);
  const ends: [V3, V3][] = [];
  const n = Math.round(R.twigs * density);
  for (let i = 0; i < n; i++) {
    const t = 0.15 + 0.75 * ((i + r.next() * 0.7) / n);
    const [p, td] = along(pts, t);
    const s = i % 2 ? 1 : -1;
    let dir = rotate(td, Z, s * r.range(0.6, 1.5) * (1.25 - 0.6 * t));
    dir = norm(add(dir, [0, 0, r.range(-1, 1) * (R.depths ?? 0.45)]));
    const len = L * R.flare * (0.6 + 0.5 * Math.sin(Math.PI * (0.2 + 0.8 * t))) * r.range(0.75, 1.2);
    if (lod) {
      // Distant composite: each side twig is itself a small fan.
      const sub = path(p, dir, len, [0, 0.2, 0], r, 4, 0.1);
      twig(m, sub, 0.004, 0.002, R.stem ?? BARK, 0.8 / px);
      const k = Math.max(3, Math.round((len / (0.07 * Math.max(0.8, R.sh.len / 0.065))) * (R.lodK ?? 1)));
      for (let j = 0; j < k; j++) {
        const [q, qd] = along(sub, 0.15 + (0.85 * j) / k);
        ends.push(shoot(c, R, q, norm(add(rotate(qd, Z, (j % 2 ? 1 : -1) * 0.7), [0, 0, r.range(-0.6, 0.6)])), r.range(0.12, 0.2) * Math.max(0.8, R.sh.len / 0.065)));
      }
    } else ends.push(shoot(c, R, p, dir, len));
  }
  ends.push(shoot(c, R, along(pts, 0.8)[0], along(pts, 0.8)[1], L * 0.2));
  if (!lod) shoot(c, R, along(pts, 0.1)[0], d, L * 0.75, 0.9);
  if (R.flower) {
    let made = 0;
    const k = (R.bloom ?? 0.5) * flowers * (lod ? (R.lodF ?? 1.2) : 1);
    for (const [e, ed] of ends) if ((r.chance(k) || (made < 1 && !lod && k > 0.2)) && ++made) R.flower(c, add(e, [0, 0, L * 0.12]), ed, jitter(R.fcol!, r, 0.1, 0.05));
  }
}

// --- flowers -----------------------------------------------------------------
function bracts(c: C, at: V3, d: V3, col: V3) {
  const sh = petal(0.85, 0.4, 0.9, { base: 0.45, cup: 0.45, wave: 0.08 });
  const n = 8 + c.r.int(5);
  for (let i = 0; i < n; i++) {
    const o = norm(add(c.r.dir(), mul(d, 0.5)));
    const p = madd(madd(at, d, -c.r.range(0, 0.08)), o, c.r.range(0.01, 0.05));
    const f = norm(add(o, [0, 0.3, 0.9]));
    blossom(c, p, f, c.r.range(0.03, 0.038), jitter(col, c.r, 0.12, 0.06), 3, sh, 0.8, c.r.chance(0.4) ? [0.6, 0.56, 0.42] : undefined);
  }
}
function umbel(c: C, at: V3, d: V3, col: V3, rad = 0.042, n = 36, size = 0.011, petals = 4) {
  const ax = norm(add(mul(d, 0.4), [0, 0.1, 1.5]));
  const sh = petal(0.7, 0.55, 1.0);
  const base = madd(at, d, -rad * 0.3);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, a = i * 2.4, q = Math.sqrt(u) * 1.45;
    const A = anyPerp(ax), B = cross(ax, A);
    const o = norm(add(mul(ax, Math.cos(q)), add(mul(A, Math.sin(q) * Math.cos(a)), mul(B, Math.sin(q) * Math.sin(a)))));
    blossom(c, madd(base, o, rad), o, size, mul(jitter(col, c.r, 0.12, 0.05), 1.1 - 0.35 * u), petals, sh, 0.3, mix(col, [0.6, 0.4, 0.08], 0.5));
  }
}
function few(size: number, n: number, petals: number, sh: LeafShape, eye?: V3, open = 0.3) {
  return (c: C, at: V3, d: V3, col: V3) => {
    for (let i = 0; i < n; i++) blossom(c, madd(at, c.r.dir(), n > 1 ? size * 1.3 : 0), norm(add(tilt(d, c.r, 0.6), [0, 0.3, 1.3])), size, col, petals, sh, open, eye);
  };
}

const BOUG: V3[] = [[0.42, 0.03, 0.19], [0.55, 0.16, 0.04], [0.6, 0.57, 0.54]];
const IXORA: V3[] = [[0.5, 0.05, 0.03], [0.62, 0.24, 0.03], [0.6, 0.22, 0.26]];
const BLOOM: V3[] = [[0.5, 0.1, 0.25], [0.6, 0.58, 0.6], [0.62, 0.36, 0.03]];

function recipe(kind: string, v: number): Recipe {
  switch (kind) {
    case 'murraya': return { sh: shape(0.042, 0.52, 0.6, 0.7, 0.9, 0, { trans: 0.55, cup: 0.2 }), col: [0.05, 0.095, 0.024], young: [0.11, 0.17, 0.03], gap: 0.013, spread: 0.95, flare: 0.42, twigs: 13, up: 0.2,
      bloom: v ? 0.12 : 0.02, fcol: [0.62, 0.6, 0.55], flower: few(0.011, 4, 5, petal(0.55, 0.55, 0.8)) };
    case 'syzygium': return { sh: shape(0.062, 0.36, 0.4, 1.2, 0.8, 6, { trans: 0.6 }), col: [0.045, 0.09, 0.026], young: v ? [0.1, 0.15, 0.03] : [0.32, 0.09, 0.03], opp: true, gap: 0.024, spread: 0.8, flare: 0.42, twigs: 13, stem: [0.09, 0.06, 0.04] };
    case 'boug': return { sh: shape(0.065, 0.66, 0.4, 0.95, 0.6, 6, { wave: 0.05 }), col: [0.052, 0.1, 0.03], young: [0.09, 0.14, 0.035], gap: v === 3 ? 0.017 : 0.03, spread: 1.0, flare: 0.5, twigs: 12, lodK: 0.6, up: -0.15, bloom: 0.7, lodF: 0.8, fcol: BOUG[v % 3], flower: v === 3 ? undefined : bracts };
    case 'ixora': return { sh: shape(0.075, 0.45, 0.5, 0.9, 0.7, 7, { trans: 0.6 }), col: [0.036, 0.075, 0.026], young: [0.08, 0.11, 0.03], opp: true, gap: 0.03, spread: 0.95, flare: 0.4, twigs: 9, up: 0.3, bloom: 0.3, fcol: IXORA[v], flower: (c, a, d, k) => umbel(c, a, d, k) };
    case 'duranta': return { sh: shape(0.048, 0.58, 0.42, 1.0, 0.7, 5, { trans: 0.85 }), col: [0.16, 0.21, 0.035], young: [0.28, 0.29, 0.04], gap: 0.02, spread: 0.95, flare: 0.42, twigs: 12, opp: true, old: G1 };
    case 'purple': return { sh: shape(0.085, 0.52, 0.45, 1.0, 0.7, 8, { trans: 0.7 }), col: [0.075, 0.03, 0.032], young: [0.16, 0.045, 0.045], opp: true, gap: 0.032, spread: 0.95, flare: 0.4, twigs: 10, old: [0.08, 0.06, 0.03], stem: [0.08, 0.035, 0.03] };
    case 'hibiscus': return { sh: shape(0.08, 0.65, 0.4, 1.05, 0.6, 6), col: G2, young: [0.07, 0.12, 0.03], gap: 0.032, spread: 1.0, flare: 0.42, twigs: 10, up: 0.3, bloom: 0.3, fcol: v ? [0.65, 0.45, 0.06] : [0.5, 0.03, 0.03], flower: few(0.06, 1, 5, petal(1.0, 0.6, 0.5, { wave: 0.06 }), [0.2, 0.01, 0.02], 0.45) };
    case 'bloom': return { sh: shape(0.055, 0.45, 0.55, 0.8, 0.8, 6), col: [0.045, 0.1, 0.03], young: YOUNG, opp: true, gap: 0.02, spread: 1.0, flare: 0.5, twigs: 10, stem: STALK, bloom: v === 2 ? 0.35 : 0.9, fcol: BLOOM[v],
      flower: v === 2 ? (c, a, d, k) => umbel(c, a, d, k, 0.035, 14, 0.012, 6) : few(0.024, 2, 5, petal(0.95, 0.65, 0.55), v ? [0.35, 0.03, 0.12] : [0.2, 0.02, 0.08], 0.15) };
    case 'scrub': return { sh: shape(0.085, 0.45, 0.45, 1.0, 0.7, 8), col: [0.055, 0.1, 0.03], young: YOUNG, gap: 0.03, spread: 1.0, flare: 0.5, twigs: 13, stem: [0.1, 0.08, 0.05] };
    default: throw new Error(kind);
  }
}

// --- single leaves -----------------------------------------------------------
const flat: Partial<LeafShape> = { bend: 0.05, jit: 0.15, cup: 0.15, segs: 24, cols: 8, wave: 0.02 };
const TI: [V3, V3][] = [[[0.04, 0.014, 0.02], [0.36, 0.07, 0.13]], [[0.06, 0.05, 0.032], [0.38, 0.1, 0.15]], [[0.06, 0.12, 0.03], [0.26, 0.28, 0.07]]];

function tiLeaf(c: C, v: number, at: V3, d: V3, f: V3, L: number, single: boolean) {
  const [a, b] = TI[v];
  const ph = c.r.range(0, 6);
  leaf(c.m, at, d, f, L, shape(L, 0.34, 0.5, 1.0, 0.85, -30, { ...(single ? { ...flat, cols: 16 } : { bend: 0.2, cols: 6 }), mode: 1, trans: 0.55,
    tint: (t, s) => {
      const e = Math.abs(s);
      const edge = Math.min(1, Math.max(0, (e - (v ? 0.75 : 0.84)) * 7)) + Math.exp(-Math.abs(s) * 14) * (v ? 0.5 : 0.15);
      const streak = Math.max(0, Math.sin(s * 17 + t * 3 + ph)) ** 6 * (v ? 0.4 : 0.05);
      return mix(a, b, Math.min(1, v === 0 ? edge + streak : (edge + streak + t * 0.1) * 0.8));
    }, wave: 0.04 }), a, c.r, c.px);
}
function heliLeaf(c: C, at: V3, d: V3, f: V3, L: number, col: V3, single: boolean) {
  leaf(c.m, at, d, f, L, shape(L, 0.32, 0.4, 0.95, 0.55, -40, { ...(single ? flat : { bend: 0.15 }), trans: 0.8, asym: 0.08 }), col, c.r, c.px);
}
const HELI: [V3, V3][] = [[[0.62, 0.2, 0.025], [0.6, 0.45, 0.05]], [[0.5, 0.05, 0.1], [0.62, 0.4, 0.06]]];
function heliFlower(c: C, v: number, at: V3, d: V3, L: number) {
  const [a, b] = HELI[v], { m, r } = c;
  twig(m, [at, madd(at, d, L * 0.6)], L * 0.018, L * 0.012, a, 0.8 / c.px);
  for (let i = 0; i < 4; i++) {
    const p = madd(at, d, L * (0.4 + i * 0.08)), s = i % 2 ? 1 : -1;
    const dir = rotate(d, Z, s * (0.6 - i * 0.15));
    leaf(m, p, dir, Z, L * (0.52 - i * 0.06), shape(1, 0.2, 0.3, 1.2, 0.5, 0, { mode: 2, bend: -0.05, cup: 0.5, jit: 0.2, trans: 0.6, tint: (t) => mix(a, b, t * 0.8) }), a, r, c.px);
    for (let k = 0; k < 3; k++) leaf(m, madd(p, dir, L * 0.1), rotate(dir, Z, -s * (0.25 + k * 0.2)), Z, L * 0.3, shape(1, 0.09, 0.5, 1, 0.3, 0, { mode: 2, bend: 0, jit: 0.2, tint: (t, q) => (t > 0.85 ? [0.04, 0.08, 0.03] : mul(b, 1 - q * 0.1)) }), b, r, c.px);
  }
}
function bigLeaf(c: C, kind: number, at: V3, d: V3, f: V3, L: number, single: boolean) {
  const o: Partial<LeafShape> = single ? flat : { bend: 0.2, jit: 0.4, segs: 14, cols: 6, cup: 0.1 };
  if (kind === 0) {
    // Deeply lobed philodendron: a core ribbon plus pinnate lobes.
    const col: V3 = [0.036, 0.082, 0.026], { m, r, px } = c;
    const side = norm(cross(d, f)), fn = cross(side, d);
    const W = (t: number) => L * 0.46 * Math.sin(Math.PI * Math.min(1, 0.28 + t * 0.72)) ** 0.7;
    leaf(m, at, d, f, L, shape(L, 0.17, 0.25, 0.8, 0.4, 12, { ...o, bend: 0.0, jit: 0 }), col, r, px);
    const n = 8;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = 0.04 + (i / n) * 0.82, p = madd(at, d, L * t);
      const a = -0.35 + t * 1.25;
      const dir = norm(add(mul(side, s * Math.cos(a)), mul(d, Math.sin(a))));
      const len = Math.max(L * 0.15, W(t) * 1.08);
      const k = single ? 0 : r.range(-0.1, 0.2);
      const sub = (u: number) => Math.min(1, 0.4 + u * 2.5) * Math.max(0, 1 - Math.max(0, u - 0.65) * 2.85) * (0.72 + 0.28 * Math.cos(u * 4 * 6.283 + 1));
      leaf(m, madd(p, side, -s * L * 0.02), dir, fn, len, shape(len, 0.22, 0.4, 1, 0.5, 10, { ...o, cup: 0.35, wave: 0.06, bend: k, jit: 0, prof: sub, cols: 4, segs: single ? 30 : 8 }), jitter(col, r, 0.06, 0.04), r, px);
    }
  } else if (kind === 1) {
    // Arrow-shaped Alocasia with gentle undulation.
    leaf(c.m, at, d, f, L, shape(L, 0.78, 0.2, 0.85, 0.5, 10, { ...o, lobe: 0.3, cols: 12, wave: 0.06, trans: 0.7, cup: 0.3, prof: (t) => (t < 0.12 ? 0.75 + t * 2 : Math.pow(Math.max(0, 1 - (t - 0.12) / 0.88), 0.75)) }), [0.055, 0.115, 0.03], c.r, c.px);
  } else {
    const col: V3 = kind === 2 ? [0.04, 0.085, 0.028] : [0.15, 0.23, 0.035];
    leaf(c.m, at, d, f, L, shape(L, 0.75, 0.2, 1, 0.5, 10, { ...o, lobe: 0.25, cols: 10, trans: 0.6, cup: 0.3, wave: 0.05, prof: (t) => (t < 0.15 ? 0.7 + t * 2 : Math.pow(Math.max(0, Math.cos(((t - 0.15) / 0.85) * 1.5708)), 1.15) * (1 - 0.25 * t)) }), col, c.r, c.px);
  }
}
function frond(c: C, at: V3, d: V3, f: V3, L: number, single: boolean) {
  const { m, r, px } = c, side = norm(cross(d, f)), fn = cross(side, d);
  const P = (t: number): V3 => (single ? madd(at, d, L * t) : madd(madd(at, d, L * t), Y, -L * 0.45 * t * t));
  twig(m, [0, 0.25, 0.5, 0.75, 1].map(P), L * 0.006, L * 0.002, [0.08, 0.09, 0.035], 0.8 / px);
  const n = 34;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const t = 0.06 + (i / n) * 0.93;
    const len = L * 0.14 * (0.55 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.1))) * (t > 0.7 ? 1 - (t - 0.7) * 2.6 : 1);
    const dir = norm(add(add(mul(side, s), mul(d, 0.3 + t * 0.3)), mul(fn, single ? 0.05 : r.range(-0.2, 0.3))));
    leaf(m, P(t), dir, fn, len * r.range(0.95, 1.03), shape(len, 0.17, 0.1, 0.6, 0.3, 8, { bend: 0.05, jit: single ? 0.1 : 0.5, trans: 0.85, cup: 0.1, prof: (u) => Math.min(1, 0.8 + u * 2) * Math.pow(1 - u * 0.98, 0.45) }), mix(G1, [0.1, 0.18, 0.035], t * 0.7 + r.next() * 0.2), r, px);
  }
}
function blade(c: C, at: V3, a: number, L: number, w: number, droop: number, c0: V3, c1: V3, stripe?: V3) {
  const { m, r } = c, n = 8, z = r.range(-0.4, 0.4), b0 = m.n, s = Math.sign(a) || 1;
  let p = at; const misc = [0.8, 3, 0.2, r.next(), 0.05];
  const roll = r.range(-1, 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n, A = a + s * droop * t * t;
    const d = ang(A, z), sd = norm(rotate(cross(d, Z), d, roll));
    const ww = (w / 2) * (t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4);
    const col = mix(c0, c1, t);
    for (const k of [-1, -0.35, 0.35, 1]) m.push(madd(p, sd, k * Math.max(ww, 0.4 / c.px)), norm(madd(cross(sd, d), sd, k * 0.4)), k, t, stripe && Math.abs(k) > 0.9 ? stripe : col, misc);
    if (i) for (let k = 0; k < 3; k++) { const q = b0 + (i - 1) * 4 + k; m.quad(q, q + 1, q + 5, q + 4); }
    p = madd(p, d, L / n);
  }
}

export function generate(cell: CellPlan, px: number): Mesh3 {
  const c: C = { m: new Mesh3(), r: new Rng('u/' + cell.name), px };
  const { m, r } = c, [W, H] = cell.size, O: V3 = [0, 0, 0], v = cell.v;
  switch (cell.kind) {
    case 'ti': tiLeaf(c, v, O, Y, Z, H, true); break;
    case 'heli': heliLeaf(c, O, Y, Z, H, [0.055, 0.115, 0.03], true); break;
    case 'helif': heliFlower(c, v, O, Y, H); break;
    case 'split': bigLeaf(c, 0, O, Y, Z, H, true); break;
    case 'alocasia': bigLeaf(c, 1, O, Y, Z, H, true); break;
    case 'heart': bigLeaf(c, 2 + v, O, Y, Z, H, true); break;
    case 'fern': frond(c, O, Y, Z, H, true); break;
    case 'stem': {
      for (let i = 0; i <= 8; i++) { const t = i / 8, k = 0.8 + r.next() * 0.3;
        for (const s of [-1, 0, 1]) m.push([s, t * 4, 0], [s * 0.5, 0, 1], s, t, mul([0.3, 0.3, 0.3], k), [0.05, 0, 0, 0, 0]);
        if (i) { const q = (i - 1) * 3; m.quad(q, q + 1, q + 4, q + 3); m.quad(q + 1, q + 2, q + 5, q + 4); } }
      break;
    }
    case 'turf':
      for (let i = 0; i < 170; i++) {
        const x = r.range(-1, 1) * W * 0.3, a = x * 0.8 + r.gauss() * 0.45;
        const base = jitter([0.035, 0.075, 0.026], r, 0.2), tip = jitter([0.075, 0.13, 0.04], r, 0.2);
        const dry = r.chance(0.06);
        blade(c, [x, 0, r.range(-0.05, 0.05)], a, H * r.range(0.55, 1.0), v === 2 ? 0.014 : 0.013, r.range(0.3, 1.1), base, dry ? DRY : tip, v === 2 ? [0.22, 0.23, 0.13] : undefined);
      }
      if (v === 1) for (let i = 0; i < 4; i++) {
        const x = r.gauss() * 0.1, top: V3 = [x + r.gauss() * 0.03, H * r.range(0.7, 1), 0.08];
        twig(m, [[x, 0, 0.08], top], 0.003, 0.002, STALK);
        for (let k = 0; k < 40; k++) blossom(c, [top[0] + r.gauss() * 0.008, top[1] - r.range(0, 0.14), 0.09], tilt(Z, r, 1), 0.007, [0.3, 0.2, 0.48], 4, petal(0.8, 0.6, 0.7));
      }
      break;
    case 'plumes': {
      const [a, b]: [V3, V3] = v ? [[0.05, 0.09, 0.03], [0.12, 0.17, 0.04]] : [[0.07, 0.025, 0.03], [0.14, 0.05, 0.06]];
      for (let i = 0; i < 170; i++) blade(c, [r.gauss() * 0.05, 0, r.range(-0.1, 0.1)], (r.gauss() * 0.28) || 0.1, H * r.range(0.6, 0.95), v ? 0.02 : 0.013, r.range(0.9, 2.0), jitter(a, r), jitter(b, r), v && r.chance(0.3) ? [0.22, 0.22, 0.07] : undefined);
      for (let i = 0; i < (v ? 5 : 12); i++) {
        const A = r.gauss() * 0.4, pts = path([0, 0, 0.05], ang(A * 0.7, 0.05), H * r.range(0.85, 1.05), [A * 0.4, -0.4, 0], r, 10, 0.02);
        twig(m, pts, 0.003, 0.002, a);
        for (let k = 0; k < (v ? 14 : 160); k++) {
          const u = r.next(), [p, d] = along(pts, 0.72 + u * 0.28);
          if (v) { leaf(m, madd(p, r.dir(), 0.012), tilt(d, r, 1), Z, 0.012, petal(0.9, 0.5, 0.6), [0.08, 0.08, 0.35], r, px); continue; }
          const o = norm(madd(r.dir(), d, 0.8)), l = 0.035 * Math.sin(Math.PI * (0.1 + u * 0.88)) + 0.006;
          twig(m, [p, madd(p, o, l)], 0.0022, 0.001, mix([0.13, 0.05, 0.065], [0.24, 0.12, 0.13], r.next()), 0.6 / px);
        }
      }
      break;
    }
    case 'creeper': {
      const sh = shape(0.04, 0.7, 0.4, 0.9, 0.5, 4, { trans: 0.3 });
      for (let i = 0; i < 16; i++) {
        const pts = path([r.gauss() * 0.08, r.range(0, 0.2), 0], ang(r.gauss() * 0.6), H * r.range(0.45, 0.9), [0, 0.2, 0], r, 10, 0.35);
        twig(m, pts, 0.003, 0.002, BARK);
        for (let k = 0; k < 70; k++) {
          const t = r.next(), [p, d] = along(pts, t);
          leaf(m, add(p, [r.gauss() * 0.05 * (1 - t * 0.8), r.gauss() * 0.02, r.range(0, 0.02)]), rotate(d, Z, r.gauss()), tilt(Z, r, 0.4), r.range(0.025, 0.045) * (1 - t * 0.4), sh, jitter(mix(G2, [0.08, 0.14, 0.035], t), r, 0.2), r, px);
        }
      }
      break;
    }
    case 'mass': {
      const N: V3 = [0.1, 0.16, 0.03];
      // [body, accent, accent share, flowers]
      const pal: [V3, V3, number, V3 | null][] = [
        [[0.055, 0.1, 0.028], [0.09, 0.14, 0.03], 0.25, null], [[0.045, 0.085, 0.026], [0.07, 0.12, 0.03], 0.2, null],
        [[0.045, 0.09, 0.028], [0.09, 0.03, 0.035], 0.3, [0.45, 0.06, 0.08]], [[0.05, 0.095, 0.03], [0.17, 0.21, 0.035], 0.4, null],
        [[0.05, 0.095, 0.03], [0.1, 0.16, 0.035], 0.3, [0.42, 0.04, 0.17]], [[0.042, 0.085, 0.028], [0.1, 0.032, 0.035], 0.2, null],
        [[0.04, 0.08, 0.026], [0.06, 0.11, 0.03], 0.2, null], [[0.075, 0.028, 0.03], [0.11, 0.04, 0.04], 0.3, null],
      ];
      const [body, acc, share, fl] = pal[v], p1 = r.range(0, 6), p2 = r.range(0, 6);
      const sh = shape(0.07, 0.5, 0.45, 1.0, 0.7, 0, { trans: 0.6 });
      const topAt = (x: number) => H * (v < 2 ? 0.86 + 0.03 * Math.sin(x * 9 + p1) + 0.03 * Math.sin(x * 23 + p2) : 0.78 + 0.1 * Math.sin(x * 9 + p1) + 0.06 * Math.sin(x * 23 + p2)) * Math.pow(Math.max(0, 1 - Math.abs(x / 0.5) ** (v < 2 ? 12 : 6)), 0.5);
      for (let i = 0; i < (v < 2 ? 3400 : 2800); i++) {
        const x = r.range(-0.49, 0.49), u = Math.pow(r.next(), 0.85), y = H * (0.06 + u * (topAt(x) / H));
        const drift = 0.5 + 0.5 * Math.sin(x * 7 + p2 + u * 2);
        const isAcc = (drift - 0.5) * 0.8 + share > r.next();
        const z = (r.next() + 0.6 * Math.sin(x * 20 + u * 9 + p1)) * 0.08 * (1 - x * x * 4);
        const base = isAcc ? (v === 1 && u < 0.6 ? body : acc) : mix(body, N, u * u * 0.35);
        const a = r.gauss() * 0.9 + x * 1.5;
        leaf(m, [x * W, y, z], ang(a, r.range(-0.2, 0.5)), tilt([x, 0.6, 1], r, 0.7), r.range(0.055, 0.085), sh, jitter(base, r, 0.16, 0.08), r, px);
        if (fl && u > 0.35 && r.chance(v === 2 ? 0.022 : 0.012)) for (let k = 0; k < 9; k++)
          leaf(m, [x * W + r.gauss() * 0.03, y + r.gauss() * 0.025, z + 0.14], ang(r.range(0, 6.3), 0.2), tilt(Z, r, 0.6), 0.035, petal(0.8, 0.5, 0.8), jitter(fl, r, 0.15, 0.05), r, px);
      }
      break;
    }
    case 'clump':
      for (let i = 0; i < 10; i++) {
        const a = -1.7 + (i / 9) * 3.4 + r.gauss() * 0.15, base = madd([0, 0.1, r.range(-0.2, 0.2)], ang(a), W * r.range(0.05, 0.2));
        twig(m, [[0, 0, base[2]], base], 0.012, 0.008, STALK);
        bigLeaf(c, v, base, ang(a * 1.15, 0.2), tilt([0, 0.3, 1], r, 0.5), W * r.range(0.3, 0.38), false);
      }
      break;
    case 'tihead':
      twig(m, [O, [0, H * 0.65, 0]], 0.015, 0.012, BARK, 1 / px);
      for (let i = 0; i < 22; i++) {
        const t = i / 21, s = i % 2 ? 1 : -1;
        tiLeaf(c, v, [0, H * (0.45 + t * 0.22), r.range(-0.1, 0.1)], ang(s * (2.0 - t * 1.9) + r.gauss() * 0.1, r.range(-0.3, 0.3)), tilt(Z, r, 0.5), H * 0.42 * r.range(0.8, 1.1), false);
      }
      break;
    case 'helistand':
      for (let i = 0; i < 8; i++) {
        const x = r.range(-0.3, 0.3) * W, top: V3 = [x * 1.1, H * r.range(0.4, 0.75), r.range(-0.2, 0.2)];
        twig(m, [[x * 0.6, 0, top[2]], top], 0.008, 0.006, STALK, 0.7 / px);
        for (let k = 0; k < 5; k++) heliLeaf(c, mix([x, 0, top[2]], top, 0.15 + k * 0.2), ang((k % 2 ? 1 : -1) * r.range(0.25, 0.9), 0.1), tilt(Z, r, 0.8), H * 0.3, jitter([0.055, 0.115, 0.03], r), false);
        if (i % 3 === 0) heliFlower(c, v, add(top, [0, 0, 0.25]), Y, H * 0.25);
      }
      break;
    case 'fernstand':
      for (let i = 0; i < 12; i++) frond(c, [r.gauss() * 0.05, 0, r.range(-0.2, 0.2)], ang(-1.0 + (i / 11) * 2.0 + r.gauss() * 0.1, 0.1), tilt(Z, r, 0.5), W * 0.6 * r.range(0.8, 1.1), false);
      break;
    default: {
      const R = recipe(cell.kind, v);
      const L = H * 0.95 - R.sh.len;
      if (cell.lod) {
        // Slightly enlarged leaves keep the composite legible inside a small cell.
        const sc = Math.min(1.5, Math.max(1.1, H / 0.7));
        branchlet(c, { ...R, sh: { ...R.sh, len: R.sh.len * sc }, base: R.sh.len, twigs: R.twigs }, O, Y, L * 0.85, 1, 1, true);
        if (!R.lodK) branchlet(c, { ...R, sh: { ...R.sh, len: R.sh.len * sc }, base: R.sh.len, twigs: 4 }, [0, L * 0.2, -0.1], ang(0.5), L * 0.55, 1, 1, true);
      } else branchlet(c, { ...R, gap: R.gap * 0.9 }, O, Y, L);
    }
  }
  return m;
}
