// Citywide rebuilds of ordinary understory species. Variant meanings follow the originals.
// npm run headless -- src/world/vegetation/species/hero-c/tools/cityModels.ts <assets/vegetation>
import { mkdirSync, writeFileSync } from 'node:fs';
import { Rng, add, boundsOf, clamp01, cross, len, madd, makeModel, mix, mul, norm, rotate, sub, triCount, type V3 } from '../../../core/build';
import { SPECIES, type SpeciesId } from '../../../core/catalog';
import type { AtlasCell, PlantLod } from '../../../core/model';
import { packHero } from '../../../runtime/heroEncode';
import { fitArea, leafRatio } from './coverage';
import { ATLAS, ATLAS2, Field, Mesher, RECIPES, TAU, UP, blank, cell, clipped, cluster, foliate, loadAtlases, noise, perp, thinnable, vary, weather, type Branch, type Plant } from './models';

const ONE: V3 = [1, 1, 1], GOLD = 2.39996, STALK: V3 = [0.24, 0.36, 0.13];
const az = (a: number, e = 0): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];

export interface Blade { name: string; at: V3; a: number; L: number; rise: number; fall: number; roll: number; twist: number; fold: number; wide: number; tint: V3; phase: number; segs: number; cols: number; i: number }
export interface Card { name: string; at: V3; d: V3; n: V3; s: number; tint: V3; phase: number; i: number; keep: [number, number, number]; grow: number }
/** A whole accent plant, replaced by one composite at LOD2. */
export interface Accent { far: string; at: V3; h: number; blades: Blade[]; stems: Branch[]; /** A low rosette in a bed. */ low?: boolean }
export interface City extends Plant {
  /** Top of the bed's shrub mass and the recipe growing there. */
  top?: (x: number, z: number) => [number, string, V3];
  calm?: boolean; plants?: number; grasses: { at: V3; h: number; name: string; tint: V3; a: number; low: boolean }[];
  accents: Accent[]; cards: Card[]; soil: { len: number; hw: number; h: number } | null; heads: { name: string; c: V3; up: V3; size: number }[];
  budget: [number, number, number]; maxCard: number; clear: number; open: boolean; nominal: number; sway: number;
}
const make = (H: number, wrap: number, o: Partial<City> & Pick<City, 'soil' | 'budget'>): City => ({ ...blank(H, wrap), occ: [], grasses: [], accents: [], cards: [], heads: [], maxCard: 1, clear: 0, open: false, nominal: H, sway: 0.03, ...o });

/** Visible extent of a cell in cell units. */
export function ext(name: string) {
  const c = cell(name), O = c.outline!;
  return { c, x0: Math.min(...O.map((q) => q[0])), x1: Math.max(...O.map((q) => q[0])), y0: O[0][1], y1: O[2][1] };
}
/** Scale that makes the visible content `h` metres tall. */
export const fitH = (name: string, h: number) => { const e = ext(name); return h / ((e.y1 - e.y0) * e.c.sizeM[1]); };

export function spine(b: Blade, t: number): [V3, V3, V3] {
  // Integrate the arching midrib; t runs from the attachment (may be negative for basal lobes).
  const N = 10; let p = b.at;
  const e = (u: number) => b.rise - b.fall * Math.pow(Math.max(0, u), 1.3);
  for (let i = 0; i < N; i++) p = madd(p, az(b.a, e(((i + 0.5) / N) * t)), (b.L * t) / N);
  const d = az(b.a, e(t));
  let side = cross(d, UP); side = len(side) < 1e-3 ? [1, 0, 0] : norm(side);
  side = rotate(side, d, b.roll + b.twist * t);
  return [p, side, cross(side, d)];
}

/** Narrow, shallowly keeled heliconia bract: two walls rise from a keel, each lit by its own outward normal. */
export function bract(b: Blade, c: AtlasCell, segs: number, k: number, vert: (p: V3, n: V3, s: number, t: number, tint: V3, reach: number) => number, quad: (a: number, b: number, c: number, d: number) => void) {
  const O = c.outline!, x0 = Math.min(...O.map((q) => q[0])), x1 = Math.max(...O.map((q) => q[0])), y0 = O[0][1], y1 = O[2][1], xm = (x0 + x1) / 2;
  const bb = { ...b, L: b.L * k }, D = bb.L * 0.13;
  for (const side of [-1, 1]) {
    let prev: number[] = [];
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, [p, s, n] = spine(bb, t), o = mul(s, side), y = y0 + (y1 - y0) * t;
      const out = norm(add(madd(o, n, -0.3), [0, 0.5, 0]));
      const keel = vert(p, norm(madd(out, n, -0.4)), xm, y, mul(b.tint, 0.85 + t * 0.2), t);
      const rim = vert(madd(madd(p, n, D), o, D * 0.8), norm(madd(out, n, 0.4)), side < 0 ? x0 : x1, y, mul(b.tint, 1.05 + t * 0.15), t);
      if (j) side > 0 ? quad(prev[0], keel, rim, prev[1]) : quad(prev[0], prev[1], rim, keel);
      prev = [keel, rim];
    }
  }
}
/** Heliconia flower parts stay on every near level. */
export const isFlower = (n: string) => /^(spathe|tube|bract)/.test(n);

function addBlade(P: City, A: Accent, r: Rng, name: string, at: V3, a: number, L: number, o: Partial<Blade> = {}) {
  const b: Blade = { name, at, a, L, rise: 0.8, fall: 1, roll: r.gauss() * 0.25, twist: r.gauss() * 0.25, fold: 0.22, wide: 1, tint: vary(r, ONE), phase: r.next(), segs: 5, cols: 2, i: A.blades.length, ...o };
  A.blades.push(b);
  const e = ext(name), W = (L / (e.y1 - e.y0)) * (e.c.sizeM[0] / e.c.sizeM[1]) * (e.x1 - e.x0) * b.wide;
  for (let i = 0; i < 8; i++) {
    const [p, s] = spine(b, (i + 0.5) / 8);
    for (const k of [-0.3, 0, 0.3]) if (!isFlower(name)) P.occ!.push([madd(p, s, k * W), ((L * W) / 24) * 0.8 / 0.0036]);
  }
}
const accent = (P: City, far: string, at: V3, h: number): Accent => { const A = { far, at, h, blades: [], stems: [] }; P.accents.push(A); return A; };

/** Aroids: large leaves on petioles arching out of one crown. */
function aroid(P: City, r: Rng, at: V3, h: number, rad: number, names: string[], n: number, leaf: number, o: { up?: number; droop?: number; segs?: number; cols?: number; far?: string } = {}) {
  const A = accent(P, 'lod-cluster.' + (o.far ?? names[0]), at, h), off = r.range(0, TAU);
  for (let i = 0; i < n; i++) {
    const age = i / (n - 1), a = off + i * GOLD + r.gauss() * 0.2, L = leaf * r.range(0.85, 1.1) * (0.85 + 0.2 * age);
    const out = Math.max(0.06, (rad - L * 0.6) * (0.3 + 0.8 * age) * r.range(0.85, 1.1));
    const hy = (h - L * 0.4) * (1 - 0.68 * Math.pow(age, 1.2)) * r.range(0.9, 1.05);
    const foot = add(at, add(mul(az(a), 0.03 + rad * 0.05), [0, -0.05, 0])), tip = add(at, add(mul(az(a), out), [0, hy, 0]));
    const ctl = add(at, add(mul(az(a), out * 0.3), [0, hy * (1.05 + 0.35 * age), 0]));
    A.stems.push({ pts: [0, 0.4, 0.7, 1].map((t) => mix(mix(foot, ctl, t), mix(ctl, tip, t), t)), r0: L * 0.022 + 0.004, r1: L * 0.013 + 0.003, order: 0, col: STALK });
    addBlade(P, A, r, names[i % names.length], tip, a + r.gauss() * 0.2, L, { rise: (o.up ?? 0.6) + 0.45 * (1 - age) - 0.25 + r.gauss() * 0.15, fall: (o.droop ?? 1.3) * (0.8 + 0.8 * age), segs: o.segs ?? 6, cols: o.cols ?? 4, tint: vary(r, age > 0.8 && i % 4 === 1 ? [1.15, 1.0, 0.75] : mul(ONE, 1.15 - 0.3 * age)) });
  }
  return A;
}

function heliconia(P: City, r: Rng, at: V3, h: number, rad: number, n: number, v: number, L0 = 0.52, sz = 1, segs = 4, every = 0) {
  const A = accent(P, 'lod-cluster.heli' + v, at, h);
  for (let i = 0; i < n; i++) {
    const a = i * GOLD, d = rad * 0.68 * Math.sqrt((i + 0.5) / n);
    const foot = add(at, [Math.cos(a) * d, -0.06, Math.sin(a) * d * sz]);
    const hh = (h - L0 * 0.8) * r.range(0.5, 1.05);
    const top = add(foot, add(mul(az(a), hh * r.range(0.04, 0.14)), [0, hh, 0]));
    A.stems.push({ pts: [foot, mix(foot, top, 0.5), top], r0: 0.011, r1: 0.007, order: 0, col: STALK });
    const ax = r.range(0, TAU);
    // Upright paddles, none far from vertical.
    for (let j = 0; j < 5; j++) {
      const u = j / 5;
      addBlade(P, A, r, 'paddle' + ((i + j) % 2), mix(foot, top, 0.92 - u * 0.7), ax + j * Math.PI + r.gauss() * 0.5, L0 * r.range(0.9, 1.2), { rise: 1.28 - u * 0.3 + r.gauss() * 0.12, fall: 0.4 + u * 0.4, roll: r.gauss() * 0.5, fold: 0.3, segs, cols: 2, i: i * 5 + j, ...(j === 4 && i % 3 === 0 ? { tint: [1.2, 1.02, 0.75] as V3 } : {}) });
    }
    if (every ? i % every === 0 : i % 5 < 2) {
      // Heliconia psittacorum: two narrow bracts open from the stem tip around a fan of slim florets.
      const base = add(top, add(mul(az(a), 0.06), [0, r.range(0.18, 0.28), 0])), k = r.range(1.15, 1.35);
      A.stems.push({ pts: [top, base], r0: 0.006, r1: 0.005, order: 1, col: [0.55, 0.6, 0.2] });
      for (let j = 0; j < 2; j++) addBlade(P, A, r, 'spathe' + v, add(base, [0, j * 0.025, 0]), ax + j * Math.PI, (0.17 - j * 0.03) * k, { rise: 0.6 + j * 0.3, fall: 0.35, roll: r.gauss() * 0.1, twist: 0, fold: 1, wide: 1, tint: vary(r, ONE), segs: 2, cols: 2, i: j });
      for (let j = 0; j < 7; j++) addBlade(P, A, r, 'tube' + v, add(base, [0, 0.02, 0]), ax + (j % 2) * Math.PI + r.gauss() * 0.7, 0.12 * k * r.range(0.85, 1.1), { rise: 0.65 + (j >> 1) * 0.25, fall: 0.3, roll: r.gauss() * 0.8, twist: 0, fold: 0.5, wide: 1.1, tint: vary(r, [1.1, 1.1, 1.1]), segs: 1, cols: 2, i: j });
    }
  }
  return A;
}

function tiPlant(P: City, r: Rng, at: V3, h: number, n: number) {
  const A = accent(P, 'lod-cluster.ti', add(at, [0, h * 0.45, 0]), h * 0.55);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + r.next(), top = add(at, add(mul(az(a), 0.14), [0, (h - 0.2) * (i ? r.range(0.7, 0.85) : 1), 0]));
    for (let j = 0; j < n; j++) { const u = j / (n - 1); addBlade(P, A, r, 'ti', add(top, [0, -u * 0.4, 0]), a + j * GOLD, 0.28 * r.range(0.85, 1.1), { rise: 1.25 - u * 0.95, fall: 0.9 + u * 1.0, roll: r.gauss() * 0.3, twist: (j % 2 ? 1 : -1) * r.range(0.2, 0.5), fold: 0.3, segs: 3, cols: 1, wide: 1.2, i: j, tint: vary(r, mix([1.4, 1, 1.1], [0.8, 1.2, 1.1], clamp01(u * 2)), 0.6) }); }
  }
}

/** One drift of a bed: what grows in front, in the middle and at the back. */
type Drift = [front: string, mid: string, back: string];
interface BedSpec { drifts: Drift[]; tint?: V3; turf?: string; calm?: boolean }
const BEDS: BedSpec[] = [
  // 0 Bayfront Avenue: green drifts with one red ixora, a little burgundy and a cordyline.
  { drifts: [['grass', 'heart', 'broad'], ['fern', 'ixR', 'deep'], ['grass', 'purple', 'ti'], ['fern', 'broad', 'philo']] },
  // 1 Nicoll Highway: yellow-green Duranta, philodendron and one heliconia.
  { drifts: [['grass', 'gold', 'philo'], ['strap', 'broad', 'heli0'], ['fern', 'lime', 'deep'], ['grass', 'gold', 'broad']] },
  // 2 Waterfront promenade: alocasia with a little pink and orange ixora.
  { drifts: [['grass', 'ixP', 'alo'], ['fern', 'broad', 'deep'], ['strap', 'heart', 'heli1'], ['grass', 'ixO', 'broad']] },
  // 3 Sheares Avenue: deep green shade planting, mostly ferns.
  { drifts: [['fern', 'fern', 'philo'], ['fern', 'deep', 'alo'], ['grass', 'purple', 'deep'], ['fern', 'heart', 'heli0']], turf: 'turf1', tint: [0.92, 0.97, 1] },
  // 4 and 5: lower, calmer beds.
  { drifts: [['grass', 'fern', 'deep'], ['fern', 'deep', 'broad'], ['grass', 'deep', 'deep'], ['fern', 'heart', 'deep']], tint: [0.92, 0.96, 0.96], calm: true },
  { drifts: [['grass', 'purple', 'purple'], ['fern', 'purple', 'purple'], ['grass', 'purple', 'deep'], ['grass', 'purple', 'purple']], calm: true },
];
const AROIDS: Record<string, { names: string[]; leaf: number }> = {
  philo: { names: ['split0', 'split1'], leaf: 0.5 }, alo: { names: ['alo0', 'alo1'], leaf: 0.5 },
  heart: { names: ['heart0', 'heart1'], leaf: 0.36 }, lime: { names: ['lime', 'heart1', 'lime'], leaf: 0.28 },
};

/** Shorten a leaf that would reach past the bed's footprint, so the model keeps its proportions. */
const reach = (at: V3, a: number, L: number, flat: number) => {
  const dz = Math.sin(a) * flat, room = dz < 0 ? -0.92 - at[2] : 0.9 - at[2];
  return Math.abs(dz) < 0.05 ? L : Math.max(L * 0.45, Math.min(L, room / dz));
};

/** Rosette of arching fronds or straps from one crown. */
function rosette(P: City, r: Rng, at: V3, names: string[], n: number, L: number, o: { rise: number; fall: number; wide: number; tint: V3; segs: number }) {
  const A = accent(P, 'lod-cluster.' + names[0], at, L * 0.75), off = r.range(0, TAU), own = vary(r, o.tint, 1.2);
  A.low = true;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), a = off + i * GOLD + r.gauss() * 0.25, foot = add(at, add(mul(az(a), 0.03 + u * 0.06), [0, 0.02 + (1 - u) * 0.08, 0]));
    addBlade(P, A, r, names[i % names.length], foot, a, reach(foot, a, L * r.range(0.8, 1.15), 0.6 + u * 0.3), {
      rise: o.rise - u * 0.55 + r.gauss() * 0.1, fall: (o.fall + u * 0.5) * r.range(0.85, 1.15), roll: r.gauss() * 0.35, twist: r.gauss() * 0.3, segs: o.segs, cols: 1, wide: o.wide, tint: vary(r, mul(own, 1.12 - u * 0.25), 0.8),
    });
  }
}

/** A clump of grass. The high tier grows blades from it; the medium tier crosses cards. */
function grassClump(P: City, r: Rng, at: V3, name: string, h: number, tint: V3, low = false) {
  const a = low ? -1.57 + r.gauss() * 0.3 : r.range(0, TAU), i = P.grasses.length, own = vary(r, tint, 1.2);
  P.grasses.push({ at, h, name, tint: own, a, low });
  for (let k = 0; k < (low ? 2 : 3); k++) {
    const f = a + k * (low ? 0.9 : 1.05), d = norm(add(UP, mul(az(f), 0.3)));
    P.cards.push({ name, at: add(at, [0, -0.02, 0]), d, n: perp(d, add(az(f), [0, 0.5, 0])), s: fitH(name, h * r.range(0.9, 1.1)), tint: [own[0] * 0.72, own[1] * 0.85, own[2] * 0.62], phase: r.next(), i: i * 3 + k, keep: [1, 2, 7], grow: 1.25 });
  }
  P.occ!.push([add(at, [0, h * 0.4, 0]), 6]);
}

/**
 * A bed graded back from its front (-Z): drifts of grasses and ferns in front, broadleaf shrubs behind,
 * few flowers, and a low leafy layer that hides the ground. `density` 1 is the full planting of the high tier.
 */
export function bed(v: number, density = 0.5): City {
  const B = BEDS[v], calm = !!B.calm, full = density >= 1, lay = new Rng('r5/bed' + v), r = new Rng('r5/bed-fill' + v);
  const P = make(calm ? 0.72 : 1.3, 4, { soil: null, budget: [3600, 900, 200], maxCard: 1.0, calm });
  const base = B.tint ?? ONE, turf = B.turf ?? 'turf0', K = calm ? 0.55 : 1, grow = full ? 1 : 1.15;
  // Rows from front to back: depth, height, plants at full density, and which part of the drift they take.
  const rows: [number, number, number, number][] = [[-0.56, 0.36, 12, 0], [-0.34, 0.52, 10, 0], [0.02, 0.74, 8, 1], [0.36, 1.0, 8, 2]];
  const bushes: { x: number; z: number; h: number; rad: number; type: string; tint: V3 }[] = [];
  const used = new Set<string>(), lean = lay.range(-0.5, 0.5), shift = lay.range(0, 1);
  rows.forEach(([z0, h0, n, part], j) => {
    for (let i = 0; i < n; i++) {
      const q = new Rng(`r5/bed${v}/${j}/${i}`), x = -2 + ((i + 0.5 + (j % 2) * 0.4) / n) * 4 + q.gauss() * 0.06, z = z0 + q.gauss() * 0.05;
      // Drifts run about a metre along the bed and slant across its depth.
      const di = Math.floor((((x + 2 + z * lean) / 4 + shift) * B.drifts.length + 8)) % B.drifts.length, D = B.drifts[di];
      let kind = D[part];
      if (j === 1) kind = q.chance(calm ? 0.4 : 0.7) ? (D[0] === 'grass' ? 'fern' : D[0] === 'fern' ? 'strap' : 'grass') : D[1].startsWith('ix') || D[1] === 'purple' ? (calm ? D[1] : 'heart') : D[1];
      else if (q.chance(0.15) && part < 2) kind = q.pick(part ? ['broad', 'heart', 'fern'] : ['grass', 'fern']);
      if (calm && (kind === 'strap' || kind === 'heart') && v === 5) kind = 'purple';
      // One of each accent per bed.
      if (kind === 'ti' || kind.startsWith('heli') || kind.startsWith('ix')) {
        if (used.has(kind)) kind = part === 2 ? 'broad' : 'deep';
        else used.add(kind);
      }
      const accentKind = kind === 'ti' || kind.startsWith('heli') || kind.startsWith('ix');
      // Half density keeps every other plant, and always the accents.
      if (!full && (i + j) % 2 && !accentKind) continue;
      P.plants = (P.plants ?? 0) + 1;
      const at: V3 = [x, 0, z], h = h0 * K * q.range(0.85, 1.15) * (full ? 1 : 1.05);
      if (kind === 'grass') grassClump(P, q, at, turf, h * (calm ? 1.5 : 1.25) * grow, [base[0] * 1.1, base[1] * 1.12, base[2]]);
      else if (kind === 'fern') rosette(P, q, at, ['fern', 'fern1'], full ? 13 : 11, h * (calm ? 1.6 : 1.4) * grow, { rise: 1.4, fall: 1.15, wide: full ? 1.15 : 1.35, tint: [base[0] * 1.02, base[1] * 1.05, base[2]], segs: full ? 4 : 3 });
      else if (kind === 'strap') rosette(P, q, at, ['strap'], full ? 14 : 11, h * 1.5 * grow, { rise: 1.4, fall: 1.2, wide: 1.3, tint: base, segs: full ? 4 : 3 });
      else if (AROIDS[kind]) {
        const S = AROIDS[kind], L = S.leaf * (calm ? 0.75 : j === 3 ? 1.1 : 0.85) * grow;
        const A = aroid(P, q, at, (j === 3 ? 1.18 : h * 1.15), L * 1.1, S.names, full ? 11 : 9, L, { segs: full ? 4 : 3, cols: 2, up: 0.65, droop: 1.1 });
        for (const b of A.blades) { b.L = reach(b.at, b.a, b.L, 0.8); b.tint = [b.tint[0] * base[0] * 1.1, b.tint[1] * base[1] * 1.12, b.tint[2] * base[2] * 1.1]; }
      } else if (kind.startsWith('heli')) heliconia(P, q, add(at, [0, 0, -0.15]), 1.25, 0.45, 5, +kind[4], 0.46, 0.6, 3, 5);
      else if (kind === 'ti') tiPlant(P, q, add(at, [0, 0, -0.12]), 1.3, full ? 14 : 11);
      else bushes.push({ x, z, h: h * (kind === 'purple' && !calm ? 0.85 : 1), rad: (0.28 + h0 * 0.2) * (full ? 1 : 1.3), type: kind, tint: vary(q, base, 1.1) });
    }
  });
  // A low fringe of grass along the front edge breaks up the foot of the bed.
  const fringe = full ? 14 : 9;
  for (let i = 0; i < fringe; i++) grassClump(P, r, [-2 + ((i + r.next()) / fringe) * 4, 0, -0.68 + noise([i, 0, 0], 0.5, v) * 0.06], turf, r.range(0.2, 0.3) * (full ? 1 : 1.1), base, true);
  const fill = v === 5 ? 'purple' : 'deep';
  // Height of the leafy underlayer that fills between plants.
  const under = (x: number, z: number) => (0.14 + 0.4 * K * clamp01((z + 0.4) / 0.8)) * (1 + 0.2 * noise([x, 0, z], 2.2, v));
  const top = (x: number, z: number): [number, string, V3] => {
    let best = Math.abs(z) < 0.75 ? under(x, z) : 0, type = fill, tint = base;
    for (const b of bushes) for (const o of [-4, 0, 4]) {
      const d = Math.hypot(x - b.x - o, (z - b.z) * 1.25) / b.rad;
      const y = d >= 1 ? 0 : b.h * Math.pow(1 - d * d, 0.4);
      if (y > best) { best = y; type = b.type; tint = b.tint; }
    }
    return [best, type, tint];
  };
  P.top = top;
  // Each shrub is its own rounded crown.
  for (const b of bushes) {
    const m = Math.round(8 + b.h * 10);
    for (let i = 0; i < m; i++) {
      const y = 1 - (i / m) * 1.15, a = i * GOLD + b.x, s = Math.sqrt(Math.max(0, 1 - y * y)), n: V3 = [Math.cos(a) * s, Math.max(0.1, y), Math.sin(a) * s];
      const c: V3 = [b.x + n[0] * b.rad * 0.75, Math.max(0.12, b.h * 0.45 + y * b.h * 0.5), b.z + n[2] * b.rad * 0.6];
      P.clumps.push({ c: madd(c, n, -0.06), r: 0.16, n: norm(n), type: b.type, tint: vary(r, b.tint, 0.6) });
    }
  }
  // Low filler under and between the plants.
  for (let x = -1.9; x < 2; x += 0.42) for (const z of [-0.4, -0.1, 0.22, 0.52]) {
    const px = x + r.range(-0.12, 0.12), y = under(px, z);
    P.clumps.push({ c: [px, Math.max(0.08, y - 0.08), z], r: 0.18, n: norm([0, 1, z * 1.2]), type: fill, tint: vary(r, mul(base, 0.85), 0.6) });
  }
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const z = -0.3 + ((i / 2) | 0) * 0.4; P.clumps.push({ c: [s * 1.95, Math.min(under(s * 1.9, z), 0.14 + (i % 2) * 0.22), z], r: 0.18, n: norm([s, 0.3, 0]), type: fill, tint: base }); }
  P.core = { type: v === 5 ? 'purple' : 'murraya', nu: 10, nv: 8, at: (u, w) => {
    const x = (u * 2 - 1) * 2.08, front = -0.56 + 0.12 * noise([x, 0, 3], 2.5, v), z = front + w * (0.72 - front), edge = clamp01(Math.min(w, 1 - w) / 0.2);
    return [x, Math.max(-0.04, (top(x, z * 0.95)[0] - 0.14) * Math.sqrt(edge)), z];
  } };
  foliate(P, r, { per: (full ? 1100 : 800) / P.clumps.length, lift: 0.55, spread: 0.45, scale: full ? 1.05 : 1.15, twigs: 0.5, maxTwigs: 0 });
  // A few flower heads on the one or two flowering shrubs.
  for (const s of P.shoots) {
    if (s.type.startsWith('ix')) {
      const C = P.clumps[s.clump];
      if (s.outer && C.n[2] < 0.5 && r.chance(0.6)) P.heads.push({ name: 'head.' + s.type, c: madd(madd(s.at, s.d, RECIPES[s.type].len * s.s * 0.9), C.n, 0.08), up: norm(add(add(mul(C.n, 1.4), mul(UP, 0.8)), mul(r.dir(), 0.25))), size: r.range(0.09, 0.115) });
      s.name = 'deep0';
    } else if (s.type === 'purple' && s.outer) {
      // Keep red shoots tucked into the mass so none stands out as a bare card.
      const C = P.clumps[s.clump];
      s.d = norm(add(add(mul(perp(C.n, s.d), 1), mul(C.n, 0.3)), [0, 0.2, 0]));
      s.n = rotate(perp(s.d, C.n), s.d, r.gauss() * 0.35);
      s.s *= 0.9; s.at = madd(madd(madd(C.c, C.n, 0.08), s.d, -RECIPES.purple.len * s.s * 0.6), perp(C.n, r.dir()), C.r * 0.7);
    }
  }
  if (P.heads.length) {
    const F = new Field(P), out: City['heads'] = [];
    for (const [, h] of P.heads.map((h, i) => [F.sample(madd(h.c, h.up, 0.08))[0] + ((i * 0.618) % 1) * 0.3, h] as const).sort((a, b) => b[0] - a[0])) {
      if (out.length < (v === 2 ? 18 : 14) && out.every((q) => len(sub(q.c, h.c)) > 0.14)) out.push(h);
    }
    P.heads = out;
  }
  return P;
}

// --- species -----------------------------------------------------------------
function broadleaf(v: number): City {
  const r = new Rng('city/broad' + v), P = make(1.3, 0, { soil: null, budget: [3000, 800, 150], clear: 0.2, open: true });
  if (v === 0) aroid(P, r, [0, 0, 0], 1.25, 0.85, ['split0', 'split1'], 36, 0.8, { up: 0.55, droop: 1.2 });
  if (v === 1) aroid(P, r, [0, 0, 0], 1.28, 0.88, ['alo0', 'alo1'], 32, 0.85, { up: 0.75, droop: 1.3 });
  if (v === 2) {
    aroid(P, r, [0, 0, 0], 1.3, 0.8, ['heart0', 'heart1'], 22, 0.64, { segs: 5 });
    aroid(P, r, [0.15, 0, 0.1], 0.8, 0.85, ['lime'], 16, 0.42, { segs: 4, cols: 2 });
  }
  return P;
}

function heli(v: number): City {
  const r = new Rng('city/heli' + v), P = make(1.4, 0, { soil: null, budget: [3000, 800, 150], clear: 0.25, open: true, sway: 0.05 });
  heliconia(P, r, [0, 0, 0], 1.4, 0.62, 28, v, 0.6, 1, 3);
  return P;
}

export function hedge(v: number): City {
  const r = new Rng('city/hedge' + v);
  const P = make(0.8, 3, { soil: { len: 3.05, hw: 0.2, h: 0.01 }, budget: [4000, 1000, 200], maxCard: 0.85, sway: 0.008 });
  clipped(P, r, { H: 0.64, D: 0.28, seed: v + 2, type: () => (r.chance(v ? 0.35 : 0.08) ? 'murrayaW' : 'murraya'), core: 'murraya', tint: v ? [1.36, 1.16, 0.8] : [1.28, 1.12, 0.82], shoots: 1600, twigs: 80, nu: 7, nv: 9, stems: 0.03, trim: 1 });
  // A low inner layer closes gaps at the foot.
  for (let i = 0; i < 80; i++) {
    const s = i % 2 ? 1 : -1, x = -1.55 + (3.1 * (i + r.next())) / 80, d = norm([r.gauss() * 0.5, 1, s * 0.3]);
    P.cards.push({ name: 'murraya1', at: [x, -0.02, s * r.range(0.08, 0.16)], d, n: perp(d, [r.gauss() * 0.5, 0.2, s]), s: r.range(0.7, 0.85), tint: [1.05, 0.95, 0.7], phase: 0, i, keep: [1, 4, 0], grow: 1.5 });
  }
  return P;
}

// --- meshing -----------------------------------------------------------------
const tris = (M: Mesher) => (M.gs[0].idx.length + M.gs[1].idx.length) / 3;

function drawBlade(M: Mesher, b: Blade, segs: number, cols: number, k = 1, wide = 1) {
  const e = ext(b.name), [u0, v0, u1, v1] = e.c.rect, [px, py] = e.c.pivot;
  if (b.name.startsWith('spathe')) {
    M.use(b.name);
    bract(b, e.c, segs, k, (p, n, s, t, tint, q) => M.vert(p, n, 0.85, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, tint, b.phase, q), (i0, i1, i2, i3) => M.g.quad(i0, i1, i2, i3));
    return;
  }
  const full = (b.L * k) / (e.y1 - e.y0), W = full * (e.c.sizeM[0] / e.c.sizeM[1]) * b.wide * wide;
  M.use(b.name);
  const bb = { ...b, L: b.L * k }, base = M.g.count;
  for (let j = 0; j <= segs; j++) {
    const y = e.y0 + ((e.y1 - e.y0) * j) / segs, t = ((y - py) / (e.y1 - e.y0));
    const [p, s, n] = spine(bb, t);
    for (let i = 0; i <= cols; i++) {
      const x = e.x0 + ((e.x1 - e.x0) * i) / cols, o = (x - px) * W;
      const lift = cols > 1 ? Math.abs(o) * b.fold - (cols > 2 ? (o * o) / (W * 0.5) * b.fold * 0.8 : 0) : 0;
      const own = norm(add(madd(n, s, -Math.sign(o) * (Math.abs(o) > 1e-3 ? b.fold : 0)), [0, 0.6, 0]));
      M.vert(madd(madd(p, s, o), n, lift), own, 0.5, u0 + (u1 - u0) * x, v0 + (v1 - v0) * y, b.tint, b.phase, clamp01(t));
    }
    if (j) for (let i = 0; i < cols; i++) { const q = base + (j - 1) * (cols + 1) + i; M.g.quad(q, q + 1, q + cols + 2, q + cols + 1); }
  }
}

/** Low mound of mulch with a ragged rim that dips under the ground. */
function soil(M: Mesher, P: City, lod: number) {
  const [u0, v0, u1, v1] = M.use('mulch').rect, S = P.soil!, m = 0.05;
  const V = (p: V3, a: number, b: number) => { M.raw.push(-2); return M.g.vert(p, UP, u0 + (u1 - u0) * (m + (1 - 2 * m) * a), v0 + (v1 - v0) * (m + (1 - 2 * m) * b), { tint: ONE, ao: 0.7, bend: 0, phase: 0, flutter: 0, osc: 0 }); };
  const nx = lod === 2 ? 2 : lod ? 6 : 20, zs = lod === 2 ? [-1, 0, 1] : [-1, -0.7, 0.7, 1];
  const rim = (x: number, s: number) => (lod === 2 ? 0.85 : 0.84 + 0.12 * Math.sin(x * 3.1 + s * 2) + 0.1 * Math.sin(x * 7.9 + s) + 0.08 * Math.sin(x * 17 + s * 3));
  for (let i = 0; i < nx; i++) for (let j = 0; j < zs.length - 1; j++) {
    const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
      const x = ((i + a) / nx - 0.5) * S.len, z = zs[j + b], end = Math.abs(x) > S.len / 2 - 0.01;
      const y = Math.abs(z) > 0.99 ? -0.04 : S.h * (end ? 0.5 : 1);
      return V([x, y, z * S.hw * rim(x, Math.sign(z))], (i % 2 ? 1 - a : a), (z + 1) / 2);
    });
    M.g.quad(q[0], q[3], q[2], q[1]);
  }
}

function drawCard(M: Mesher, c: Card, lod: number, r: Rng) {
  const keep = c.keep[lod];
  if (!keep || c.i % keep) return;
  M.card(c.name, c.at, c.d, c.n, c.s * Math.pow(c.grow, lod), c.tint, c.phase, 2, { mirror: r.chance(0.5), arch: 0, k: 0.3 });
}

function mesh(P: City, F: Field, lod: number): PlantLod {
  const M = new Mesher(P, F), r = new Rng('citymesh' + lod), cap = P.budget[lod];
  if (P.soil) soil(M, P, lod);
  if (lod < 2) P.heads.forEach((h, i) => { if (!lod || i % 2 === 0) M.head(h.name, h.c, h.up, h.size * (lod ? 1.3 : 1), ONE, (i * 0.37) % 1, lod ? 4 : 6, i + 0.5); });
  P.accents.forEach((A, ai) => {
    if (lod === 2) {
      if (A.low && ai % 2) return;
      const n = P.open ? (P.accents.length > 1 ? 2 : 4) : A.low ? 1 : 2;
      for (let i = 0; i < n; i++) {
        const a = i * 1.7 + r.next(), d = norm(add(UP, mul(az(a), 0.25)));
        if (A.low) { const f = az(-1.57 + r.gauss() * 0.5), dd = norm(add(UP, mul(f, 0.3))); M.card(A.far, A.at, dd, perp(dd, f), fitH(A.far, A.h * 1.2), A.blades[0].tint, r.next(), 2, { arch: 0, k: 0.2 }); continue; }
        M.card(A.far, add(A.at, mul(az(a + 2), A.h * 0.12)), d, perp(d, az(a, 0.3)), fitH(A.far, A.h * (P.open ? 0.85 : 0.95)), ONE, r.next(), 2, { mirror: i % 2 === 1, arch: 0, k: 0.2 });
      }
      if (P.open) { const L = A.blades.filter((b) => !isFlower(b.name)), st = Math.ceil(L.length / (P.accents.length > 1 ? 16 : 34)); L.forEach((b, i) => { if (i % st === 0) drawBlade(M, b, 2, 1, 1.2, 1.25); }); }
      return;
    }
    if (A.low) {
      // Crossed cards fill the crown; real fronds break up its outline.
      for (let i = 0; i < 2; i++) {
        const f = ai + i * 1.57, d = norm(add(UP, mul(az(f), 0.25)));
        M.card(A.far, A.at, d, perp(d, az(f)), fitH(A.far, A.h * (lod ? 1.1 : 0.85)), A.blades[0].tint, r.next(), 2, { mirror: i === 1, arch: 0, k: 0.25 });
      }
      A.blades.forEach((b, i) => { if (!lod) drawBlade(M, b, b.segs, 1); else if (i % 3 === 0) drawBlade(M, b, 2, 1, 1.05, 1.2); });
      return;
    }
    A.stems.forEach((s, i) => { if (!P.open) return; if (!lod) M.branch(s); else if (i % 2 === 0 && !s.order) M.branch({ ...s, pts: [s.pts[0], s.pts[s.pts.length - 1]] }); });
    A.blades.forEach((b, i) => {
      if (!lod) drawBlade(M, b, b.segs, b.cols);
      else if (isFlower(b.name)) { if (b.name.startsWith('spathe') && b.i % 2 === 0) drawBlade(M, { ...b, name: 'bract' + b.name.slice(6), rise: 1.5, fall: 0, roll: 0, fold: 0, wide: 1 }, 1, 1, 1.6); }
      else if (P.open ? !(A.blades.length > 100 && i % 6 === 5) : i % 2 === 0) drawBlade(M, b, P.open && b.cols > 2 ? 3 : 2, P.open && b.cols > 2 ? 2 : 1, 1.1, 1.15);
    });
  });
  for (const c of P.cards) drawCard(M, c, lod, r);
  if (P.core) {
    M.core(lod === 2 ? 3 : lod ? 2 : 1, mul(P.clumps[0].tint, P.top ? 0.8 : 0.9));
    const left = () => cap - tris(M);
    if (lod === 0) {
      for (const s of P.twigs) M.card(s.name, s.at, s.d, s.n, s.s, s.tint, s.phase, 2, { mirror: r.chance(0.5), arch: 0, k: 0.25 });
      // Spend what is left on small cards at varied angles, a quarter of them folded.
      const order = P.shoots;
      const n = Math.min(order.length, Math.floor(left() / 2.5)), step = order.length / n, grow = Math.min(1.15, Math.sqrt(step) * 0.95 + 0.05);
      for (let i = 0; i < n; i++) {
        const s = order[Math.floor(i * step)];
        M.card(s.name, s.at, s.d, s.n, s.s * grow, s.tint, s.phase, i % 4 ? 2 : 1, { mirror: r.chance(0.5), dome: 0.14, arch: 0.1, k: 0.35 });
      }
    } else {
      const per = lod === 1 ? 6 : 2, k = Math.floor(left() / per);
      for (const G of cluster(P.shoots, k)) {
        const name = `lod-cluster.${G[0].type}0`;
        let c: V3 = [0, 0, 0], n: V3 = [0, 0, 0], t: V3 = [0, 0, 0];
        const cs = G.map((s) => madd(s.at, s.d, RECIPES[s.type].len * s.s * 0.55));
        G.forEach((s, i) => { c = add(c, cs[i]); n = add(n, P.clumps[s.clump].n); t = add(t, s.tint); });
        c = mul(c, 1 / G.length); t = mul(t, 1 / G.length); n = norm(n);
        const e = Math.sqrt(cs.reduce((a, p) => a + len(sub(p, c)) ** 2, 0) / G.length);
        const size = Math.min(P.maxCard * (lod === 1 ? 1 : 1.25), (lod === 1 ? 0.5 : 0.75) + e * (lod === 1 ? 2.6 : 3.2)), sc = size / cell(name).sizeM[0];
        const face = norm(madd(n, r.dir(), 0.35)), d = perp(face, add(UP, mul(r.dir(), 0.8))), probe = madd(c, n, 0.12);
        if (lod === 2 && face[1] < 0.6) c = [c[0], Math.max(c[1], size * 0.3), c[2]];
        M.card(name, c, d, face, sc, t, G[0].phase, lod === 1 ? 1 : 2, { mirror: r.chance(0.5), dome: 0.12, arch: 0.1, probe, k: 0.2 });
        if (lod === 1) M.card(name, madd(c, n, -0.03), d, norm(rotate(face, d, r.chance(0.5) ? 1 : -1)), sc * 0.85, t, G[0].phase, 2, { mirror: r.chance(0.5), arch: 0, probe, k: 0.2 });
      }
    }
  }
  const all = [...M.raws[0], ...M.raws[1]].filter((v) => v >= 0).sort((a, b) => a - b), q = (f: number) => all[Math.floor(f * (all.length - 1))];
  const lo = q(0.1), hi = q(0.85);
  return { parts: M.gs.map((g, gi) => {
    const geo = g.finish();
    M.raws[gi].forEach((v, i) => {
      if (v < 0) return;
      const t = clamp01((v - lo) / Math.max(1e-3, hi - lo));
      geo.tint[i * 4 + 3] = Math.round((P.open ? 0.5 + 0.5 * Math.pow(t, 0.8) : 0.55 + 0.45 * Math.pow(t, 0.8)) * 255);
      const k = P.open ? 0.9 + 0.3 * t : 0.8 + 0.32 * t;
      for (let c = 0; c < 3; c++) geo.tint[i * 4 + c] = Math.min(255, Math.round(geo.tint[i * 4 + c] * k));
    });
    return { atlas: gi ? ATLAS2 : ATLAS, geometry: geo };
  }).filter((p) => p.geometry.index.length) };
}

const DEFS: [SpeciesId, (v: number) => City, number][] = [['bed-layered', bed, 6], ['hedge-low', hedge, 2], ['broadleaf-cluster', broadleaf, 3], ['heliconia', heli, 2]];

export default async function main([root = 'public/__cursor/assets/vegetation']: string[]) {
  loadAtlases(root);
  mkdirSync(`${root}/models`, { recursive: true });
  const report: Record<string, unknown[]> = {};
  for (const [id, gen, count] of DEFS) {
    const info = SPECIES[id], lin = info.length > 0; report[id] = [];
    for (let v = 0; v < count; v++) {
      const t = performance.now(), P = gen(v), F = new Field(P);
      let lods = [0, 1, 2].map((l) => mesh(P, F, l)) as [PlantLod, PlantLod, PlantLod];
      const b = boundsOf(lods[0]), ex = b.max[0] - b.min[0], ez = b.max[2] - b.min[2];
      const cl = (x: number, n: number) => Math.max(n * 0.94, Math.min(n * 1.06, x)) / x;
      const ky = cl(b.max[1], P.nominal), kx = lin ? 1 : cl((ex + ez) / 2, info.crown), kz = lin ? cl(ez, info.crown) : kx;
      lods.forEach((l, i) => {
        // Keep coarser levels inside the LOD0 envelope.
        const o = boundsOf(l), f = (a: number) => (i ? Math.max(0.85, Math.min(1.15, (b.max[a] - b.min[a]) / (o.max[a] - o.min[a]))) : 1);
        const fy = i ? Math.max(0.85, Math.min(1.15, b.max[1] / o.max[1])) : 1, fx = f(0) * kx, fz = f(2) * kz;
        for (const { geometry: g } of l.parts) for (let q = 0; q < g.position.length; q += 3) { g.position[q] *= fx; g.position[q + 1] *= ky * fy; g.position[q + 2] *= fz; }
      });
      const fit = P.core ? fitArea(root, lods, thinnable, lin) : { lods, dropped: [] }; lods = fit.lods;
      const m = makeModel(id, v, lods, { sway: P.sway, branchSway: P.sway * 0.7, clearHeight: P.clear });
      if (lin) m.crown = m.max[2] - m.min[2];
      weather(m, id + v);
      const bin = await packHero(m);
      writeFileSync(`${root}/models/${id}-${v}.bin`, bin);
      const row = { variant: v, tris: lods.map(triCount), leafArea: leafRatio(root, lods, m.min, m.max), dropped: fit.dropped, sourceShoots: P.shoots.length, largeLeaves: P.accents.reduce((a, A) => a + A.blades.length, 0), ...(P.top ? { plants: P.plants, flowers: P.heads.length } : {}), bakeMs: Math.round(performance.now() - t), bytes: bin.length, height: +m.height.toFixed(2), crown: +m.crown.toFixed(2) };
      report[id].push(row);
      console.log(id, JSON.stringify(row), 'raw', b.max[1].toFixed(2), ex.toFixed(2), ez.toFixed(2));
    }
  }
  writeFileSync('.cache/hero/city-models.json', JSON.stringify(report));
}
