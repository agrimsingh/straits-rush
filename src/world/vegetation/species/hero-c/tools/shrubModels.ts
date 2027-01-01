// Citywide rebuilds of the smaller shrubs and groundcover. Variant meanings follow the originals.
// npm run headless -- src/world/vegetation/species/hero-c/tools/shrubModels.ts <assets/vegetation>
import { mkdirSync, writeFileSync } from 'node:fs';
import { Rng, add, boundsOf, clamp01, cross, len, madd, makeModel, mix, mul, norm, rotate, sub, triCount, type V3 } from '../../../core/build';
import { SPECIES, type SpeciesId } from '../../../core/catalog';
import type { PlantLod } from '../../../core/model';
import { packHero } from '../../../runtime/heroEncode';
import { fitArea, leafRatio } from './coverage';
import { ATLAS3, Field, Mesher, RECIPES, TAU, UP, blank, cell, cluster, curve, loadAtlas3, noise, perp, thinnable, vary, weather, type Branch, type Plant } from './models';

const ONE: V3 = [1, 1, 1], GOLD = 2.39996, WOOD: V3 = [0.36, 0.29, 0.22];
const az = (a: number, e = 0): V3 => [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];

/** Per-level survival: every `keep[l]`-th element is drawn, grown by `grow[l]`. */
interface Keep { i: number; keep: [number, number, number]; grow: [number, number, number] }
interface Blade extends Keep { name: string; at: V3; a: number; L: number; rise: number; fall: number; roll: number; twist: number; fold: number; wide: number; tint: V3; phase: number; segs: [number, number, number]; cols: number; late?: boolean }
interface Card extends Keep { name: string; at: V3; d: V3; n: V3; s: number; tint: V3; phase: number; k: number }
interface Model extends Plant {
  blades: Blade[]; cards: Card[]; heads: { name: string; c: V3; up: V3; size: number }[]; cap: [number, number, number]; sway: number; clear: number;
  /** Share of the baked crown normal; low for open plants. */
  open: boolean; floor: number; far: number; low: number; shade?: number; hang?: number; bloom?: V3;
}
const K = (i: number, keep: Keep['keep'], grow: Keep['grow'] = [1, 1.15, 1.4]): Keep => ({ i, keep, grow });
const make = (H: number, o: Partial<Model> = {}): Model => ({ ...blank(H), occ: [], blades: [], cards: [], heads: [], cap: [2250, 600, 112], sway: 0.03, clear: 0, open: true, floor: 0.5, far: 0.9, low: -0.08, ...o });

function ext(name: string) {
  const c = cell(name), O = c.outline!;
  return { c, x0: Math.min(...O.map((q) => q[0])), x1: Math.max(...O.map((q) => q[0])), y0: O[0][1], y1: O[2][1] };
}
const fitH = (name: string, h: number) => { const e = ext(name); return h / ((e.y1 - e.y0) * e.c.sizeM[1]); };
const fitW = (name: string, w: number) => { const e = ext(name); return w / ((e.x1 - e.x0) * e.c.sizeM[0]); };

function spine(b: Blade, t: number): [V3, V3, V3] {
  const N = 8; let p = b.at;
  const e = (u: number) => b.rise - b.fall * Math.pow(Math.max(0, u), b.late ? 3.2 : 1.3);
  for (let i = 0; i < N; i++) p = madd(p, az(b.a, e(((i + 0.5) / N) * t)), (b.L * t) / N);
  const d = az(b.a, e(t));
  let side = cross(d, UP); side = len(side) < 1e-3 ? [1, 0, 0] : norm(side);
  side = rotate(side, d, b.roll + b.twist * t);
  return [p, side, cross(side, d)];
}

function blade(P: Model, r: Rng, o: Partial<Blade> & Pick<Blade, 'name' | 'at' | 'a' | 'L'>, occ = 0.6) {
  const b: Blade = { rise: 0.8, fall: 1, roll: r.gauss() * 0.25, twist: r.gauss() * 0.25, fold: 0.25, wide: 1, tint: vary(r, ONE), phase: r.next(), segs: [4, 2, 2], cols: 2, ...K(P.blades.length, [1, 1, 4]), ...o };
  P.blades.push(b);
  const e = ext(b.name), W = (b.L / (e.y1 - e.y0)) * (e.c.sizeM[0] / e.c.sizeM[1]) * (e.x1 - e.x0) * b.wide;
  for (let i = 0; i < 6; i++) P.occ!.push([spine(b, (i + 0.5) / 6)[0], ((b.L * W) / 6) * occ / 0.0036]);
}
function card(P: Model, r: Rng, o: Partial<Card> & Pick<Card, 'name' | 'at' | 'd' | 'n' | 's'>) {
  P.cards.push({ tint: vary(r, ONE), phase: r.next(), k: 0.3, ...K(P.cards.length, [1, 1, 1]), ...o });
}
/** Crossed composites that stand in for a whole plant at LOD2. */
function farCards(P: Model, r: Rng, name: string, at: V3, s: number, n: number, tint: V3 = ONE, lean = 0.2) {
  const off = r.range(0, 3);
  for (let i = 0; i < n; i++) {
    const a = off + (i * Math.PI) / n, d = norm(add(UP, mul(az(a), lean)));
    card(P, r, { name, at, d, n: perp(d, az(a, 0.3)), s, tint, k: 0.15, ...K(0, [0, 0, 1], [1, 1, 1]) });
  }
}

// --- species -----------------------------------------------------------------
function tiPlant(v: number): Model {
  // A loose clump of canes standing apart, bare below, with pink young leaves on top and darker old ones beneath.
  const r = new Rng('r3/ti' + v), P = make(1.5, { sway: 0.035, clear: 0.35 }), off = r.range(0, TAU), n = 7, L0 = 0.33;
  const young: V3 = v === 2 ? [1.2, 1.15, 1] : [1.6, 1.0, 1.15], old: V3 = v === 2 ? [0.9, 0.95, 0.95] : [0.72, 1.25, 1.1];
  for (let i = 0; i < n; i++) {
    const a = off + i * GOLD, h = i === 0 ? 1.3 : r.range(0.85, 1.25) - (i > 4 ? 0.25 : 0), sp = i ? r.range(0.22, 0.3) : 0.03;
    const foot = add(mul(az(a), sp * 0.8), [0, -0.06, 0]), top = add(mul(az(a), sp * 1.25), [0, h, 0]);
    P.branches.push({ pts: curve(foot, top, [0, 0.05, 0], 2), r0: 0.016, r1: 0.012, order: 0, col: [0.95, 0.8, 0.55] });
    const per = 18;
    for (let j = 0; j < per; j++) {
      const u = j / (per - 1);
      blade(P, r, { name: `ti${v}${j % 2 ? 'b' : 'a'}`, at: mix(top, foot, (u * Math.min(0.58, h * 0.55)) / h), a: off + i + j * GOLD, L: L0 * r.range(0.85, 1.08) * (0.75 + 0.3 * Math.min(1, u * 2)),
        rise: 1.2 - u * 1.05, fall: 0.8 + u * 1.0, roll: r.gauss() * 0.25, twist: (j % 2 ? 1 : -1) * r.range(0.15, 0.45), fold: 0.3, wide: 1.3, tint: vary(r, mix(young, old, clamp01(u * 2)), 0.6), segs: [4, 3, 1], ...K(j, [1, 2, 0], [1, 1.3, 1]) });
    }
    const name = 'lod-cluster.ti' + v, d = norm(sub(top, [foot[0], 0, foot[2]]));
    for (const t of [0, 1.6]) card(P, r, { name, at: [foot[0], 0, foot[2]], d, n: perp(d, az(a + t)), s: fitH(name, h + 0.22), k: 0.15, ...K(0, [0, 0, 1], [1, 1, 1]) });
  }
  return P;
}

function fern(v: number): Model {
  // Several crowns merged into one dense mass, as Nephrolepis spreads.
  const r = new Rng('r3/fern' + v), P = make(0.7, { sway: 0.035, floor: 0.45, shade: 0.4 }), off = r.range(0, TAU), n = 84;
  const base: V3 = v ? [0.98, 1.02, 0.98] : [1.06, 1.04, 0.94];
  for (let i = 0; i < n; i++) {
    const c = i % 5, u = (i + r.next()) / n, a = off + i * GOLD + r.gauss() * 0.3, crown = mul(az(off + c * 1.6), c ? 0.2 : 0);
    blade(P, r, { name: i % 2 ? 'frondB' : 'frondA', at: add(add(crown, mul(az(a + 2), r.range(0.02, 0.12))), [0, 0.02 + (1 - u) * r.range(0.05, 0.2), 0]), a: a + r.gauss() * 0.35, L: 0.6 * r.range(0.75, 1.1) * (1.05 - u * 0.1),
      rise: (v ? 1.35 : 1.25) + 0.1 - u * 0.55 + r.gauss() * 0.15, fall: (v ? 1.2 : 1.4) * (0.65 + 0.7 * u) * r.range(0.8, 1.2), roll: r.gauss() * 0.4, twist: r.gauss() * 0.3, wide: 1.1,
      tint: vary(r, mul(base, 1.15 - u * 0.3), 1.3), segs: [4, 2, 2], ...K(i, [1, 1, 6], [1, 1.1, 1.8]) }, 0.4);
  }
  farCards(P, r, 'lod-cluster.frond', [0, 0, 0], fitW('lod-cluster.frond', 1.0), 3, base, 0.3);
  return P;
}

function grass(v: number): Model {
  const r = new Rng('r3/grass' + v), P = make(0.9, { sway: 0.06, floor: 0.6 }), off = r.range(0, TAU), n = 54;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, a = off + i * GOLD + r.gauss() * 0.2;
    blade(P, r, { name: 'grass' + v, at: add(mul(az(a), 0.03 + u * 0.07), [0, -0.03, 0]), a, L: r.range(0.85, 1.0) * (1 - u * 0.35),
      rise: 1.55 - u * 0.3, fall: (v ? 0.5 : 0.7) + u * 0.9, roll: r.gauss() * 0.7, twist: r.gauss() * 0.4, fold: 0.35, wide: 0.8,
      segs: [5, 3, 2], ...K(i, [1, 2, 9], [1, 1.35, 1.6]) }, 0.25);
  }
  const m = v ? 10 : 16;
  for (let i = 0; i < m; i++) {
    const a = off + 1 + i * GOLD;
    blade(P, r, { name: 'plume' + v, at: add(mul(az(a), 0.05), [0, -0.03, 0]), a, L: r.range(0.95, 1.12), rise: r.range(1.3, 1.55), fall: r.range(1.0, 1.6), late: true, roll: r.range(0, 3), wide: v ? 1.1 : 0.6, tint: v ? ONE : [0.7, 0.68, 0.7], cols: 1, segs: [5, 3, 1], ...K(i, [1, 2, 0], [1, 1.3, 1]) }, 0.1);
  }
  // Short blades spread around the foot.
  for (let i = 0; i < 14; i++) { const a = off + 2 + i * GOLD; blade(P, r, { name: 'grass' + v, at: add(mul(az(a), 0.06), [0, -0.04, 0]), a, L: r.range(0.3, 0.45), rise: 1.0, fall: 1.3, roll: r.gauss() * 0.5, wide: 1.3, cols: 1, segs: [3, 2, 1], ...K(i, [1, 2, 0], [1, 1.3, 1]) }, 0.25); }
  farCards(P, r, 'lod-cluster.grass' + v, [0, -0.02, 0], fitH('lod-cluster.grass' + v, 0.95), 4);
  return P;
}

function groundcover(v: number): Model {
  const r = new Rng('r3/gc' + v), P = make(0.35, { cap: [750, 225, 45], sway: 0.02, floor: 0.6, low: -0.06 }), ph = r.range(0, 6);
  // An uneven, lobed footprint so neighbouring patches merge without a round edge.
  const edge = (a: number) => 0.62 * (1 + 0.1 * Math.sin(a * 2 + ph) + 0.05 * Math.sin(a * 3 + ph * 2));
  const n = 80;
  for (let i = 0; i < n; i++) {
    const e = Math.sqrt((i + 0.5) / n), a = i * GOLD + r.gauss() * 0.2, d0 = edge(a) * e;
    const at: V3 = [Math.cos(a) * d0, -0.03, Math.sin(a) * d0];
    const name = v === 1 && i % 3 === 0 ? 'gc0' : 'gc' + v;
    const swell = noise(at, 2.5, v * 3);
    const h = (0.27 - e * e * 0.09) * (1 + swell * 0.35) * r.range(0.78, 1.22);
    const tint = vary(r, mul([1 + swell * 0.15, 1, 1 - swell * 0.15], 1 + swell * 0.2));
    const b0 = r.range(0, TAU);
    P.occ!.push([[at[0], 0.12, at[2]], 4]);
    for (const f of [0, 1.6]) {
      const b = b0 + f, d = norm(add(add(UP, mul(az(b), 0.2)), mul(az(a), e * 0.25)));
      card(P, r, { name, at, d, n: perp(d, az(b + 0.4, 0.5)), s: fitH(name, h), tint, k: 0.2, ...K(i * 2 + (f ? 1 : 0), [1, 2, 11], [1, 1.2, 1.7]) });
    }
  }
  // Low mats under the tufts.
  for (let i = 0; i < 9; i++) {
    const a = i * GOLD, d0 = i ? 0.36 : 0, at: V3 = [Math.cos(a) * d0, 0.07, Math.sin(a) * d0], nn = norm(add(UP, mul(az(a), 0.25)));
    card(P, r, { name: 'gcTop', at, d: perp(nn, az(a)), n: nn, s: fitW('gcTop', 0.58), tint: v === 2 ? [1.4, 1.25, 1.3] : ONE, k: 0.1, ...K(i, [1, 2, 4], [1, 1.2, 1.6]) });
  }
  return P;
}

type Lobe = [x: number, z: number, h: number, rad: number];
interface BushO { lobes: Lobe[]; bloom: string; leaf: string; p: number; heads: number; size: number; count: number; scale: number; lift: number; up: number; jit: number; base: number; canes?: number }

/** A lobed shrub on woody limbs. Flowers gather in drifts on the sunny outside. */
function bush(P: Model, r: Rng, o: BushO) {
  const seed = r.range(0, 20);
  for (const [x, z, h, rad] of o.lobes) {
    const n = Math.round(10 + rad * h * 40), off = r.range(0, TAU);
    // Limbs stay low and inside the foliage.
    for (let l = 0; l < 3; l++) {
      const a = off + l * 2.1;
      P.branches.push({ pts: curve([x * 0.4 + Math.cos(a) * 0.04, -0.06, z * 0.4 + Math.sin(a) * 0.04], [x + Math.cos(a) * rad * 0.2, h * 0.35, z + Math.sin(a) * rad * 0.2], [0, 0.05, 0], 2), r0: 0.014, r1: 0.006, order: 0, col: WOOD });
    }
    for (let i = 0; i < n; i++) {
      const y = 1 - ((i + 0.5) / n) * 1.5, q = Math.sqrt(Math.max(0, 1 - y * y)), a = off + i * GOLD;
      const dir: V3 = [Math.cos(a) * q, y, Math.sin(a) * q];
      const k = 1 + noise(dir, 1.8, seed + x * 5) * o.jit, R = (rad - 0.14) * k;
      const c: V3 = [x + dir[0] * R, Math.max(o.base, h * 0.45 + y * (h * 0.55 - 0.14) * k * (y < 0 ? 1.4 : 1)), z + dir[2] * R];
      if (o.lobes.some(([X, Z, H, Q]) => (X !== x || Z !== z) && Math.hypot(c[0] - X, c[2] - Z) < Q * 0.6 && c[1] < H * 0.75)) continue;
      const drift = o.p + noise(c, 3.2, seed) * 1.2 + y * 0.15;
      P.clumps.push({ c, r: 0.15, n: norm([dir[0], y + 0.25, dir[2]]), type: r.chance(drift) ? o.bloom : o.leaf, tint: vary(r, ONE, 0.6) });
    }
  }
  const put = (ci: number, c: V3, n: V3, type: string, inner: boolean, s = o.scale) => {
    const C = P.clumps[ci], rad = norm(madd(r.dir(), n, 0.8));
    let d = norm(add(add(mul(perp(n, rad), 0.8), mul(n, o.lift * r.range(0.6, 1.3))), [0, o.up, 0]));
    if (c[1] < 0.3) d = norm([d[0], Math.abs(d[1]) + 0.3, d[2]]);
    const face = rotate(perp(d, norm(madd(n, r.dir(), 0.4))), d, r.gauss() * 0.5), sc = s * r.range(0.9, 1.1) * (inner ? 1.15 : 1);
    // Heads sit at the tips of the outer shoots.
    const bg = !!RECIPES[type].bracts;
    if (type === o.bloom && !inner && r.chance(o.heads)) P.heads.push({ name: 'head.' + type, c: madd(madd(c, d, RECIPES[type].len * sc * 0.3), n, 0.08), up: norm(add(add(mul(n, 1.3), mul(UP, 0.7)), mul(r.dir(), 0.25))), size: o.size * (bg ? r.range(0.7, 1.3) : r.range(0.85, 1.15)) });
    const own = RECIPES[type].bracts && !inner; P.shoots.push({ name: own ? `${type}.s0` : `${o.leaf}.s${r.int(2)}`, type, at: madd(c, d, -RECIPES[type].len * sc * 0.6), d, n: face, s: sc, tint: vary(r, C.tint), phase: (ci * 0.618) % 1, clump: ci, outer: !inner });
  };
  const per = Math.round(o.count / P.clumps.length);
  P.clumps.forEach((C, ci) => {
    for (let i = 0; i < per; i++) {
      const inner = i >= per * 0.75, rad = norm(madd(r.dir(), C.n, 0.7));
      put(ci, madd(C.c, rad, C.r * r.range(0.4, 1.1) - (inner ? 0.15 : 0)), C.n, inner ? o.leaf : r.chance(0.15) ? (C.type === o.leaf ? o.bloom : o.leaf) : C.type, inner);
    }
  });
  // Long arching canes that leave the crown.
  for (let i = 0; i < (o.canes ?? 0); i++) {
    const [x, z, h, rad] = o.lobes[i % o.lobes.length], a = (i / o.canes!) * TAU + r.range(0, 0.8), reach = rad + 0.25;
    const on = (t: number): V3 => [x * 0.6 + Math.cos(a + t * 0.3) * reach * t, h * 0.6 + 0.5 * Math.sin(t * 2.3) - 0.55 * t * t, z * 0.6 + Math.sin(a + t * 0.3) * reach * t];
    const ci = P.clumps.length;
    P.clumps.push({ c: on(0.8), r: 0.2, n: norm(az(a, 0.5)), type: o.bloom, tint: ONE });
    for (let j = 0; j < 9; j++) put(ci, on(0.6 + (j / 8) * 0.4), norm(az(a + r.gauss() * 0.5, 0.4)), j % 3 ? o.bloom : o.leaf, false, o.scale * (1 - j * 0.03));
  }
}

/** Keep at most `n` heads, at least `gap` apart, preferring those on the outside of the foliage. */
function limit(P: Model, n: number, gap = 0) {
  const F = new Field(P), out: Model['heads'] = [];
  for (const [, h] of P.heads.map((h, i) => [F.sample(madd(h.c, h.up, 0.08))[0] + ((i * 0.618) % 1) * 0.3, h] as const).sort((a, b) => b[0] - a[0])) {
    if (out.length < n && out.every((q) => len(sub(q.c, h.c)) >= gap)) out.push(h);
  }
  P.heads = out;
}

function ixora(v: number): Model {
  const r = new Rng('r3/ix' + v), P = make(1, { open: false, floor: 0.55, sway: 0.02, far: 0.75 });
  const L: Lobe[][] = [
    [[-0.12, 0.05, 1.05, 0.42], [0.3, 0.14, 0.72, 0.36], [-0.25, -0.25, 0.62, 0.34]],
    [[0.2, 0, 1.08, 0.4], [-0.3, 0.1, 0.68, 0.38], [0.05, -0.3, 0.8, 0.32]],
    [[-0.15, 0.08, 1.0, 0.44], [0.32, -0.08, 0.82, 0.36], [-0.32, -0.18, 0.6, 0.34]],
  ];
  bush(P, r, { lobes: L[v].map(([x, z, h, q]) => [x * 0.8, z * 0.8, h * 0.9, q * 1.0]), bloom: 'ix' + v, leaf: 'ixL', p: 0.65, heads: 0.5, size: 0.1, count: 760, scale: 1, lift: 0.45, up: v === 2 ? 0.6 : 0.9, jit: 0.32, base: 0.14 });
  limit(P, 45, 0.12);
  // A few shoots reach past the outline.
  for (let i = 0; i < 14; i++) {
    const ci = r.int(P.clumps.length), C = P.clumps[ci], d = norm(add(madd(C.n, r.dir(), 0.4), [0, 0.4, 0]));
    P.shoots.push({ name: `ixL.s${i % 2}`, type: 'ixL', at: madd(C.c, d, 0.08), d, n: perp(d, r.dir()), s: 0.75, tint: C.tint, phase: r.next(), clump: ci, outer: true });
  }
  return P;
}

function boug(v: number): Model {
  const r = new Rng('r3/bg' + v), P = make(1.6, { open: false, floor: 0.55, sway: 0.04, clear: 0.2, far: 1.05 });
  const L: Lobe[][] = [
    [[-0.15, 0, 1.42, 0.72], [0.5, 0.2, 1.0, 0.58], [-0.48, -0.28, 0.9, 0.56]],
    [[0.22, 0.05, 1.65, 0.68], [-0.45, 0.2, 1.0, 0.58], [-0.05, -0.4, 1.15, 0.52]],
    [[0.38, -0.1, 1.62, 0.66], [-0.46, 0.22, 1.15, 0.63], [0, -0.36, 0.92, 0.52]],
  ];
  bush(P, r, { lobes: L[v], bloom: 'bg' + v, leaf: 'bgL', p: v ? 0.7 : 0.8, heads: 0.4, size: 0.21, count: 700, scale: 1.15, lift: 0.55, up: v === 1 ? 0.5 : 0.25, jit: 0.38, base: 0.25, canes: 6 });
  limit(P, v ? 44 : 60, 0.14);
  return P;
}

// Drapes are grown this far above the ground and lowered afterwards, so the lip ends at y = 0.
const LIFT = 2.6;
/** Shallow swells along one 2.5 m segment: centre, half-width and drop. The renderer carves the longer spills in world space. */
const SPILLS: [number, number, number][][] = [
  [[-0.75, 0.7, 1.45], [0.55, 0.65, 1.75]],
  [[-0.45, 0.75, 1.75], [0.9, 0.55, 1.4]],
];
/** Flower patches: centre along the run, depth below the lip and radius. */
const PATCHES: [number, number, number][][] = [
  [[-0.9, 0.15, 0.45], [-0.4, 0.6, 0.35], [0.75, 0.3, 0.45]],
  [[-0.6, 0.55, 0.45], [0.2, 0.0, 0.4], [1.0, 0.5, 0.4]],
];
/** Dusty pink, dimmer and redder than the baked bracts. */
const DRAPE_BLOOM: V3 = [0.44, 0.4, 0.31];

/** Bougainvillea on a parapet: one uneven mass rising over the lip, with a few spills of different lengths. */
function drape(v: number): Model {
  const r = new Rng('r6/drape' + v), P = make(3, { open: false, floor: 0.5, sway: 0.05, far: 0.8, cap: [2600, 640, 128], hang: LIFT, wrap: 2.5, bloom: DRAPE_BLOOM });
  const bloom = 'bgD', OUT: V3 = [0, 0, -1], tint: V3 = [0.54, 0.58, 0.6];
  const patch = (c: V3) => Math.max(0, ...PATCHES[v].map(([x, y, q]) => 1 - Math.hypot(c[0] - x, (LIFT - c[1] - y) * 1.2) / q));
  const put = (ci: number, c: V3, d: V3, n: V3, s: number) => {
    const C = P.clumps[ci], sc = s * r.range(0.9, 1.1), face = rotate(perp(d, norm(madd(n, r.dir(), 0.4))), d, r.gauss() * 0.5);
    const on = r.chance(0.03 + patch(c) * 1.8 + noise(c, 5, v * 7 + 3) * 0.3);
    if (on && r.chance(0.5)) P.heads.push({ name: 'head.' + bloom, c: madd(madd(c, d, 0.1), n, 0.12), up: norm(add(madd(n, r.dir(), 0.3), [0, 0.2, 0])), size: r.range(0.18, 0.26) });
    // Flowering shoots keep their leaves near the foliage tone, so their bracts are dimmed less.
    const t = on ? [0.54, 0.54, 0.48] as V3 : vary(r, C.tint);
    P.shoots.push({ name: on ? `${bloom}.s0` : `bgL.s${r.int(2)}`, type: on ? bloom : 'bgL', at: madd(c, d, -RECIPES.bgL.len * sc * 0.55), d, n: face, s: sc, tint: t, phase: (ci * 0.618) % 1, clump: ci, outer: true });
  };
  const clump = (c: V3, n: V3) => P.clumps.push({ c, r: 0.2, n, type: bloom, tint: vary(r, tint, 0.6) }) - 1;
  // Depth of the hanging mass and height of the growth above the lip.
  const dropAt = (x: number) => {
    let y = 1.15;
    for (const [cx, w, drop] of SPILLS[v]) { const e = Math.abs(x - cx) / (w * 1.25); if (e < 1) y = Math.max(y, drop * Math.pow(1 - e * e, 0.6)); }
    return Math.max(0.9, Math.min(1.8, y * (1 + noise([x, 0, v * 5], 3.5, 4) * 0.4)));
  };
  const riseAt = (x: number) => 0.4 + 0.08 * Math.sin((x / 2.5) * TAU + v * 2.5) + 0.1 * noise([x, 1, v], 3, 2);
  for (let i = 0, ci = -1; i < 560; i++) {
    const x = r.range(-1.25, 1.25), drop = dropAt(x), t = r.next() ** 1.2;
    if (r.next() > 0.3 + drop / 1.8) { i--; continue; }
    const y = 0.2 - (drop + 0.2) * t, bulge = 0.3 + 0.12 * noise([x, y, 1], 2, v) + Math.min(0.12, drop * 0.06);
    const p: V3 = [x, LIFT + y, 0.12 - (bulge + 0.12) * Math.min(1, 0.4 + t * 3) * (1 - 0.35 * t) + r.gauss() * 0.07];
    const nn = norm([0, 0.7 - t * 1.1, -1]);
    if (i % 8 === 0) ci = clump(p, nn);
    put(ci, p, norm([r.gauss() * 0.8, 0.4 - t * 1.8, -0.4 + t * 0.3]), nn, 1.1 - t * 0.25);
  }
  for (let i = 0, ci = -1; i < 200; i++) {
    const x = -1.25 + (2.5 * (i + r.next())) / 200, h = riseAt(x), u = r.next();
    const p: V3 = [x, LIFT + 0.05 + u * h, r.range(-0.3, 0.2) * (1 - u * 0.5)], nn = norm([0, 0.6 + u, -0.8]);
    if (ci < 0 || i % 10 === 0) ci = clump(p, nn);
    put(ci, p, norm([r.gauss() * 0.6, r.range(0.2, 1), OUT[2] * 0.5 + r.gauss() * 0.4]), nn, 1.1);
  }
  // The parapet behind the foliage.
  for (let x = -1.3; x <= 1.3; x += 0.1) for (let y = -2; y < 0; y += 0.1) P.occ!.push([[x, LIFT + y, 0.15], 4]);
  limit(P, 40, 0.13);
  return P;
}

/**
 * Coarser levels of a drape. Smaller cards follow the hanging shoots, so the outline stays leafy, and the
 * flower groups of the near level are kept in the same places.
 */
function drapeFar(M: Mesher, P: Model, r: Rng, lod: number) {
  P.heads.forEach((h, i) => {
    if (lod === 1 ? i % 3 === 2 : i % 3) return;
    M.head(h.name, madd(h.c, h.up, 0.08), h.up, h.size * (lod === 1 ? 1.35 : 1.9), P.bloom!, (i * 0.37) % 1, lod === 1 ? 2 : 1, i + 0.5, true);
  });
  const k = Math.floor((P.cap[lod] - tris(M)) / 2);
  for (const G of cluster(P.shoots, k)) {
    const s = G[0], flowers = G.filter((q) => q.type === 'bgD').length / G.length;
    let c: V3 = [0, 0, 0], n: V3 = [0, 0, 0], t: V3 = [0, 0, 0];
    G.forEach((q) => { c = add(c, madd(q.at, q.d, RECIPES[q.type].len * q.s * 0.55)); n = add(n, P.clumps[q.clump].n); t = add(t, q.tint); });
    c = mul(c, 1 / G.length); t = mul(t, 1 / G.length); n = norm(n);
    const face = norm(madd(n, r.dir(), 0.35)), d = perp(face, add(s.d, mul(r.dir(), 0.4))), probe = madd(c, n, 0.12);
    const on = flowers > 0.4;
    if (lod === 1 && r.chance(0.4)) {
      // Near shoots, enlarged, keep separate leaves on the outline.
      const name = on ? 'bgD.s0' : `bgL.s${r.int(2)}`, sc = s.s * 1.75;
      tight(M, name, madd(c, d, -RECIPES.bgL.len * sc * 0.55), d, face, sc, t, s.phase, 1, 0.3, r.chance(0.5), probe);
    } else {
      const name = on ? 'lod-cluster.bgD' : 'lod-cluster.bgL';
      tight(M, name, c, d, face, fitW(name, (lod === 1 ? 0.66 : 0.95) * r.range(0.8, 1.2)), t, s.phase, 1, 0.25, r.chance(0.5), probe);
    }
  }
}

/** Tall clipped Syzygium hedge with a red-bronze flush over the top. */
function tallHedge(v: number): Model {
  const r = new Rng('r4/tall' + v), P = make(1.8, { open: false, floor: 0.55, sway: 0.02, far: 1.1, cap: [3200, 800, 192], wrap: 3 });
  const L = 3, H = 1.68, D = 0.4, rr = 0.32, foot = 0.08, cy = H - rr, arc = rr * 1.5708, half = cy + arc + (D - rr);
  const prof = (t: number, x: number, sink: number): [V3, V3] => {
    const s = t < 0.5 ? 1 : -1, a = foot + (t < 0.5 ? t : 1 - t) * 2 * (half - foot), q = rr - sink;
    // Periodic along the run so neighbouring segments meet.
    const u = (x / L) * TAU, b = 0.035 * Math.sin(u * 2 + v + a * 2) + 0.02 * Math.sin(u * 5 + a * 4 + s) + 0.01 * Math.sin(u * 9 - a * 7);
    if (a < cy) return [[x, a, s * (D - sink + b - 0.08 * clamp01(1 - a / 0.4))], norm([0, 0.15, s])];
    if (a < cy + arc) { const e = (a - cy) / rr; return [[x, cy + Math.sin(e) * (q + b), s * (D - rr + Math.cos(e) * (q + b))], [0, Math.sin(e), s * Math.cos(e)]]; }
    return [[x, cy + q + b, s * Math.max(0, half - a)], UP];
  };
  P.core = { type: 'syL', nu: 7, nv: 12, at: (u, w) => { const x = (u * 2 - 1) * (L / 2 + 0.04), e = clamp01((Math.abs(x) - 1.4) / 0.14), [p] = prof(w, x, 0.1); return [x, p[1] * (1 - e * 0.04), p[2] * (1 - e * 0.15)]; } };
  const put = (c: V3, n: V3) => {
    const k = clamp01((c[1] - H * 0.6) / (H * 0.3)), flush = r.chance((v ? 0.03 : 0.07) * k), type = flush ? 'syR' : 'syL';
    const ci = P.clumps.push({ c, r: 0.15, n, type, tint: ONE }) - 1;
    const d = norm(madd(perp(n, norm(add(r.dir(), [0, 1, 0]))), n, r.range(0.3, 0.8))), s = r.range(0.95, 1.15);
    P.shoots.push({ name: flush ? 'syR.s0' : `syL.s${r.int(2)}`, type, at: madd(c, d, -RECIPES[type].len * s * 0.55), d, n: rotate(perp(d, n), d, r.gauss() * 0.6), s, tint: vary(r, ONE), phase: r.next(), clump: ci, outer: true });
  };
  const cols = 34, rows = 40;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const [p, n] = prof((j + r.next()) / rows, -L / 2 + ((i + r.next()) / cols) * L, r.chance(0.06) ? -0.04 : r.range(0.02, 0.1)); put(p, n); }
  for (const s of [-1, 1]) for (let i = 0; i < 70; i++) put([s * 1.42, r.range(0.15, 1.55), r.range(-0.3, 0.3)], norm([s, 0.15, 0]));
  for (let i = 0; i < 8; i++) { const x = -1.4 + i * 0.4, s = i % 2 ? 1 : -1; P.branches.push({ pts: [[x, -0.05, s * 0.2], [x + 0.05, 0.3, s * 0.28]], r0: 0.012, r1: 0.008, order: 1, col: WOOD }); }
  return P;
}

// --- meshing -----------------------------------------------------------------
const tris = (M: Mesher) => M.g.idx.length / 3;

/** Tight card: the cell's 6-gon at LOD0 (4 triangles), otherwise a trapezoid that hugs it (2). */
function tight(M: Mesher, name: string, at: V3, d: V3, n: V3, s: number, tint: V3, phase: number, lod: number, k: number, mirror: boolean, probe?: V3) {
  const c = M.use(name), O = c.outline!, [u0, v0, u1, v1] = c.rect, w = c.sizeM[0] * s, h = c.sizeM[1] * s;
  const rt = cross(d, n), m = mirror ? -1 : 1, t0 = O[0][1], t1 = O[2][1], f = (O[1][1] - t0) / (t1 - t0);
  let Q = O;
  if (lod) {
    // Widen the ends just enough to contain the middle corners.
    const side = (a: number, mid: number, b: number, sg: number) => {
      const ex = Math.max(0, sg * (mid - (a + (b - a) * f)));
      return [a + sg * ex, b + sg * ex];
    };
    const [r0, r1] = side(O[0][0], O[1][0], O[2][0], 1), [l0, l1] = side(O[5][0], O[4][0], O[3][0], -1);
    Q = [[Math.min(1, r0), t0], [Math.min(1, r1), t1], [Math.max(0, l1), t1], [Math.max(0, l0), t0]];
  }
  const pts = Q.map(([a, b]) => madd(madd(at, rt, (a - c.pivot[0]) * w * m), d, (b - c.pivot[1]) * h));
  const low = (M.P as Model).low, dy = Math.max(0, low - Math.min(...pts.map((p) => p[1])));
  const ids = Q.map(([a, b], i) => {
    const p: V3 = [pts[i][0], pts[i][1] + dy, pts[i][2]], g = (b - t0) / (t1 - t0);
    const own = norm(madd(madd(n, rt, (a - 0.5) * m), d, (g - 0.5) * 0.6));
    return M.vert(p, own, k, u0 + (u1 - u0) * a, v0 + (v1 - v0) * b, tint, phase, g, probe ? mix(p, probe, 0.5) : p);
  });
  const T = (a: number, b: number, c2: number) => (m > 0 ? M.g.tri(ids[a], ids[b], ids[c2]) : M.g.tri(ids[a], ids[c2], ids[b]));
  if (lod) { T(0, 1, 2); T(0, 2, 3); } else { T(0, 1, 5); T(5, 1, 4); T(4, 1, 2); T(4, 2, 3); }
}

function drawBlade(M: Mesher, b: Blade, lod: number) {
  const segs = b.segs[lod], cols = lod ? 1 : b.cols, wide = b.wide * b.grow[lod];
  const e = ext(b.name), O = e.c.outline!, [u0, v0, u1, v1] = e.c.rect, [px, py] = e.c.pivot;
  const W = (b.L / (e.y1 - e.y0)) * (e.c.sizeM[0] / e.c.sizeM[1]) * wide;
  M.use(b.name);
  const base = M.g.count;
  // Follow the tapered outline so little of each strip is empty.
  const span = (y: number): [number, number] => {
    const lo = y < O[1][1], A = lo ? [O[0], O[1], O[5], O[4]] : [O[1], O[2], O[4], O[3]], f = (y - A[0][1]) / (A[1][1] - A[0][1]);
    return [A[2][0] + (A[3][0] - A[2][0]) * f, A[0][0] + (A[1][0] - A[0][0]) * f];
  };
  for (let j = 0; j <= segs; j++) {
    const y = e.y0 + ((e.y1 - e.y0) * j) / segs, t = (y - py) / (e.y1 - e.y0), [p, s, n] = spine(b, t);
    const st = (e.y1 - e.y0) / segs, S = [span(Math.max(e.y0, y - st * 0.6)), span(y), span(Math.min(e.y1, y + st * 0.6))];
    if (y < O[1][1] && y + st > O[1][1] || y > O[1][1] && y - st < O[1][1]) S.push(span(O[1][1]));
    const xa = Math.min(...S.map((q) => q[0])), xb = Math.max(...S.map((q) => q[1]));
    for (let i = 0; i <= cols; i++) {
      const x = xa + ((xb - xa) * i) / cols, o = (x - px) * W;
      const own = norm(add(madd(n, s, -Math.sign(o) * (Math.abs(o) > 1e-3 ? b.fold : 0)), [0, 0.6, 0]));
      M.vert(madd(madd(p, s, o), n, cols > 1 ? Math.abs(o) * b.fold : 0), own, 0.5, u0 + (u1 - u0) * x, v0 + (v1 - v0) * y, b.tint, b.phase, clamp01(t));
    }
    if (j) for (let i = 0; i < cols; i++) { const q = base + (j - 1) * (cols + 1) + i; M.g.quad(q, q + 1, q + cols + 2, q + cols + 1); }
  }
}

function stem(M: Mesher, b: Branch, lod: number) {
  const [u0, v0, u1, v1] = M.use('bark3').rect, pts = lod ? [b.pts[0], b.pts[b.pts.length - 1]] : b.pts, base = M.g.count;
  pts.forEach((p, i) => {
    const f = i / (pts.length - 1), t = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
    const a = norm(cross(t, [0.31, 0.2, 0.93])), c = cross(t, a), r = b.r0 + (b.r1 - b.r0) * f;
    for (let k = 0; k <= 3; k++) {
      const d = add(mul(a, Math.cos((k / 3) * TAU)), mul(c, Math.sin((k / 3) * TAU)));
      M.raw.push(-1);
      M.g.vert(madd(p, d, r), d, u0 + (u1 - u0) * (k / 3), v0 + (v1 - v0) * f, { tint: b.col ?? WOOD, ao: 0.6, bend: clamp01(p[1] / M.P.H), phase: 0, flutter: 0, osc: 0 });
    }
    if (i) for (let k = 0; k < 3; k++) { const q = base + (i - 1) * 4 + k; M.g.quad(q, q + 1, q + 5, q + 4); }
  });
}

const alive = (e: Keep, l: number) => e.keep[l] > 0 && e.i % e.keep[l] === 0;

function mesh(P: Model, F: Field, lod: number): PlantLod {
  const M = new Mesher(P, F), r = new Rng('r3mesh' + lod), cap = P.cap[lod];
  if (P.core) M.core([1, 1.6, 2.6][lod], [0.9, 0.9, 0.9]);
  if (lod < 2) P.branches.forEach((b, i) => { if (!lod || (b.order === 0 && (P.open || i % 3 === 0))) stem(M, b, lod); });
  for (const b of P.blades) if (alive(b, lod)) drawBlade(M, b, lod);
  for (const c of P.cards) if (alive(c, lod)) tight(M, c.name, c.at, c.d, c.n, c.s * c.grow[lod], c.tint, c.phase, lod, c.k, r.chance(0.5));
  if (P.bloom && lod) drapeFar(M, P, r, lod);
  else if (lod < 2) P.heads.forEach((h, i) => { const bg = h.name.startsWith('head.bg'); if (!lod || (!bg && i % 3 === 0)) M.head(h.name, h.c, h.up, h.size * (lod ? 1.4 : 1), P.bloom ?? ONE, (i * 0.37) % 1, bg ? 2 + (i % 3) : lod ? 4 : 6, i + 0.5, bg); });
  if (P.shoots.length && !(P.bloom && lod)) {
    if (lod === 0) {
      // A third of the cards keep the tight 6-gon; the rest are trapezoids.
      const order = [...P.shoots.filter((s) => s.outer), ...P.shoots.filter((s) => !s.outer)];
      const n = Math.min(order.length, Math.floor((cap - tris(M)) / 2.67));
      for (let i = 0; i < n; i++) {
        const s = order[Math.floor((i * order.length) / n)];
        tight(M, s.name, s.at, s.d, s.n, s.s, s.tint, s.phase, i % 3 ? 1 : 0, 0.35, r.chance(0.5));
      }
    } else {
      const per = lod === 1 ? 4 : 2, k = Math.floor((cap - tris(M)) / per);
      for (const G of cluster(P.shoots, k)) {
        const name = `lod-cluster.${G[0].type}`;
        let c: V3 = [0, 0, 0], n: V3 = [0, 0, 0], t: V3 = [0, 0, 0];
        const cs = G.map((s) => madd(s.at, s.d, RECIPES[s.type].len * s.s * 0.55));
        G.forEach((s, i) => { c = add(c, cs[i]); n = add(n, P.clumps[s.clump].n); t = add(t, s.tint); });
        c = mul(c, 1 / G.length); t = mul(t, 1 / G.length); n = norm(n);
        const e = Math.sqrt(cs.reduce((a, p) => a + len(sub(p, c)) ** 2, 0) / G.length);
        const size = Math.min(P.far * (lod === 1 ? 0.75 : 1), (lod === 1 ? 0.42 : 0.55) * G[0].s + e * 2.4), sc = fitW(name, size);
        const face = norm(madd(n, r.dir(), 0.35)), d = perp(face, add(UP, mul(r.dir(), 0.7))), probe = madd(c, n, 0.12);
        tight(M, name, c, d, face, sc, t, G[0].phase, lod, 0.2, r.chance(0.5), probe);
        if (lod === 1) tight(M, name, madd(c, n, -0.03), d, norm(rotate(face, d, r.chance(0.5) ? 1 : -1)), sc * 0.85, t, G[0].phase, lod, 0.2, r.chance(0.5), probe);
      }
    }
  }
  const geo = M.g.finish(), all = M.raw.filter((v) => v >= 0).sort((a, b) => a - b), q = (f: number) => all[Math.floor(f * (all.length - 1))];
  const lo = q(0.1), hi = q(0.85);
  M.raw.forEach((v, i) => {
    if (v < 0) return;
    const t = clamp01((v - lo) / Math.max(1e-3, hi - lo));
    geo.tint[i * 4 + 3] = Math.round((P.floor + (1 - P.floor) * Math.pow(t, 0.8)) * 255);
    const k = P.shade ? 1.18 * (1 - P.shade * (1 - t)) : P.open ? 0.88 + 0.28 * t : 0.8 + 0.32 * t;
    for (let c = 0; c < 3; c++) geo.tint[i * 4 + c] = Math.min(255, Math.round(geo.tint[i * 4 + c] * k));
  });
  return { parts: [{ atlas: ATLAS3, geometry: geo }] };
}

const DEFS: [SpeciesId, (v: number) => Model][] = [['ti-plant', tiPlant], ['ixora', ixora], ['groundcover', groundcover], ['fern-clump', fern], ['ornamental-grass', grass], ['bougainvillea', boug], ['bougainvillea-drape', drape], ['hedge-tall', tallHedge]];

export default async function main([root = 'public/__cursor/assets/vegetation', only]: string[]) {
  loadAtlas3(root);
  mkdirSync(`${root}/models`, { recursive: true });
  const report: Record<string, unknown[]> = {};
  for (const [id, gen] of DEFS) {
    if (only && !only.split(',').includes(id)) continue;
    const info = SPECIES[id]; report[id] = [];
    for (let v = 0; v < info.variants; v++) {
      const t = performance.now(), P = gen(v), F = new Field(P);
      let lods = [0, 1, 2].map((l) => mesh(P, F, l)) as [PlantLod, PlantLod, PlantLod];
      if (info.length > 0) {
        const hang = P.hang ?? 0, hgt = (q: { min: V3; max: V3 }) => (hang ? hang - q.min[1] : q.max[1]);
        const b = boundsOf(lods[0]), cl = (x: number, n: number) => Math.max(n * 0.95, Math.min(n * 1.06, x)) / x;
        const ky = cl(hgt(b), info.height), kz = cl(b.max[2] - b.min[2], info.crown);
        lods.forEach((l, i) => {
          const o = boundsOf(l), f = (a: number) => (i ? Math.max(0.85, Math.min(1.15, (b.max[a] - b.min[a]) / (o.max[a] - o.min[a]))) : 1);
          const fy = i ? Math.max(0.85, Math.min(1.15, hgt(b) / hgt(o))) : 1, g = l.parts[0].geometry;
          for (let q = 0; q < g.position.length; q += 3) {
            g.position[q] *= f(0); g.position[q + 1] = (g.position[q + 1] - hang) * ky * fy; g.position[q + 2] *= f(2) * kz;
            if (hang) g.wind[(q / 3) * 4] = Math.round(clamp01(-g.position[q + 1] / 2 + 0.1) * 255);
          }
        });
        const fit = fitArea(root, lods, thinnable, true); lods = fit.lods;
        const m = makeModel(id, v, lods, { sway: P.sway, branchSway: P.sway * 0.6, clearHeight: 0 });
        if (hang) m.height = -m.min[1];
        m.crown = m.max[2] - m.min[2];
        weather(m, id + v, !hang);
        const bin = await packHero(m);
        writeFileSync(`${root}/models/${id}-${v}.bin`, bin);
        const row = { variant: v, tris: lods.map(triCount), leafArea: leafRatio(root, lods, m.min, m.max), dropped: fit.dropped, bakeMs: Math.round(performance.now() - t), bytes: bin.length, height: +m.height.toFixed(2), crown: +m.crown.toFixed(2) };
        report[id].push(row); console.log(id, JSON.stringify(row));
        continue;
      }
      const b = boundsOf(lods[0]), ex = b.max[0] - b.min[0], ez = b.max[2] - b.min[2];
      const cl = (x: number, n: number) => Math.max(n * 0.93, Math.min(n * 1.07, x)) / x;
      const ky = cl(b.max[1], info.height), kx = cl((ex + ez) / 2, info.crown);
      // Recentre so the plant stays balanced over its root.
      const cx = (b.max[0] + b.min[0]) / 4, cz = (b.max[2] + b.min[2]) / 4;
      lods.forEach((l, i) => {
        const o = boundsOf(l), f = (a: number) => (i ? Math.max(0.8, Math.min(1.2, (b.max[a] - b.min[a]) / (o.max[a] - o.min[a]))) : 1);
        const fy = i ? Math.max(0.8, Math.min(1.2, b.max[1] / o.max[1])) : 1, fx = f(0) * kx, fz = f(2) * kx;
        const g = l.parts[0].geometry.position;
        for (let q = 0; q < g.length; q += 3) { g[q] = (g[q] - cx) * fx; g[q + 1] *= ky * fy; g[q + 2] = (g[q + 2] - cz) * fz; }
      });
      const fit = P.shoots.length ? fitArea(root, lods, thinnable, false) : { lods, dropped: [] }; lods = fit.lods;
      const m = makeModel(id, v, lods, { sway: P.sway, branchSway: P.sway * 0.7, clearHeight: P.clear });
      weather(m, id + v);
      const bin = await packHero(m);
      writeFileSync(`${root}/models/${id}-${v}.bin`, bin);
      const row = { variant: v, tris: lods.map(triCount), leafArea: leafRatio(root, lods, m.min, m.max), dropped: fit.dropped, bakeMs: Math.round(performance.now() - t), bytes: bin.length, height: +m.height.toFixed(2), crown: +m.crown.toFixed(2) };
      report[id].push(row);
      console.log(id, JSON.stringify(row), 'raw', b.max[1].toFixed(2), ((ex + ez) / 2).toFixed(2));
    }
  }
  writeFileSync('.cache/hero/shrub-models.json', JSON.stringify(report));
}
