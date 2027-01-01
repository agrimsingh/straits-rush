// Grows each hero tree, dresses it with tufts of small sprays, bakes sky visibility from that source
// and writes the game meshes. Usage: npm run headless -- <this file> <assetdir> [metrics.json]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { GeoBuilder, Rng, anyPerp, clamp01, cross, dot, len, madd, mix, mul, norm, rotate, sub, makeModel, triCount, type Surf, type V3 } from '../../../core/build';
import type { SpeciesId } from '../../../core/catalog';
import { modelPath, type AtlasManifest, type PlantLod, type PlantModel } from '../../../core/model';
import { packHero } from '../../../runtime/heroEncode';
import { BARK, FAR, LEAVES } from '../index';
import { FAR_MODULES, MODULES, buildModule, viewAxes, type Module } from './bough';
import { flat, grow, type Chain, type Habit, type Skeleton } from './grow';

const UP: V3 = [0, 1, 0];
interface Stats { cover: number; origin: [number, number]; lattice: number[]; leaves: number; fill: number; quad: number }
type Man = AtlasManifest & { cellStats: Record<string, Stats> };
interface Frame { o: V3; X: V3; Y: V3; Z: V3; s: number }
interface Inst extends Frame { m: Module; c: Chain; tone: number; vis: number; cl: number; twist: number }
interface Twig { a: V3; b: V3; c: Chain }
interface Spec {
  id: SpeciesId; habits: Habit[];
  /** Module prefix: k mahogany, h syzygium, t tembusu, a sea almond, y hopea. */
  kind: 'k' | 'h' | 't' | 'a' | 'y';
  /** Number of tufts, each three or four small sprays on one twig. */
  tufts: number;
  bare: number; scale: number; clear: number; tris: number[]; wood: number[]; minR: number[];
  tint: V3; bark: V3; sway: number; voxel: number;
  /** Leaf area of each distant level relative to LOD0. */
  cover: number[];
  /** Cap on opaque leaf area per level, as a multiple of the crown footprint. */
  lai: number[];
  /** How flat the sprays lie, and the strength of the root flare. */
  flat: number; flare: number;
  /** Measured tint gain that keeps each distant level as bright as LOD0. */
  gain: number[];
  /** Crown width in metres that every variant is fitted to. */
  width?: number;
  /** Per-variant crown widths, overriding `width`. */
  widths?: number[];
  /** Extra darkening of the crown's core. */
  depth?: number;
  /** Share of low sprays that hang below the crown rim. */
  hang?: number;
  /** Per-variant multipliers for a muted tint that keeps its warmth on exposed leaves only. */
  muted?: V3[];
}

// Fullerton street trees: deep, full crowns like the rows in the street photos.
const MAH: Habit = { H: 17.6, R: 5.0, fork: 3.8, base: 5.2, tr: 0.32, limbs: 4, lift: 1.1, waist: 0.45, lump: 0.14, lean: [0.3, 0.2], step: 0.36, attractors: 2400, leader: 0.3, clumps: 48, cr: 1.45, curve: 0.6, open: { lobes: 14, gap: 1.05, flat: 0.95, spread: 0.5, dome: 0.3, inner: 0.45 } };
// Sea apple: an oblong, dense crown.
const SML: Habit = { H: 10.2, R: 3.0, fork: 2.2, base: 2.9, tr: 0.17, limbs: 3, lift: 1.1, waist: 0.45, lump: 0.16, lean: [0.2, 0], step: 0.26, attractors: 1500, leader: 0.4, clumps: 36, cr: 0.95, curve: 0.6, open: { lobes: 12, gap: 1.05, flat: 1.0, spread: 0.5, dome: 0.25, inner: 0.45 } };
// Mature Khaya: a straight bole into a large, rounded, bushy crown of distinct tufts on ascending limbs.
const CM: Habit = { H: 18.4, R: 6.2, fork: 4.2, base: 5.0, tr: 0.42, limbs: 4, lift: 1.0, waist: 0.45, lump: 0.14, lean: [0.2, 0.1], step: 0.36, attractors: 2600, leader: 0.6, clumps: 60, cr: 1.2, curve: 0.7, heavy: 0.15, open: { lobes: 18, gap: 1.3, flat: 0.95, spread: 0.55, dome: 0.3, vary: 0.3 } };
const CM2: Habit = { ...CM, H: 18.8, R: 5.9, fork: 5.4, base: 6.6, limbs: 3, lean: [-0.2, 0.2], cr: 1.15 };
// Tembusu: an irregular, lofty crown on limbs that run out and then turn skyward.
const TB: Habit = { H: 16.6, R: 5.8, fork: 3.4, base: 4.3, tr: 0.33, limbs: 5, lift: 0.7, waist: 0.42, lump: 0.24, lean: [0.3, -0.2], step: 0.34, attractors: 2600, leader: 0.7, clumps: 64, cr: 1.15, curve: 1.0, elbow: 0.7, heavy: 0.15, open: { lobes: 16, gap: 1.3, flat: 0.85, spread: 0.6, dome: 0.25, vary: 0.35, inner: 0.4 } };
// Mature sea almond: loose whorls of spreading limbs that merge into a broad, airy crown.
const SA: Habit = { H: 13.4, R: 5.6, fork: 3.8, base: 4.6, tr: 0.27, limbs: 4, lift: 0.4, waist: 0.4, lump: 0.18, lean: [0.1, 0.1], step: 0.32, attractors: 2400, leader: 0.86, clumps: 0, cr: 1.15, curve: 0.6, heavy: 0.1, tiers: { n: 7, per: 5, rise: 0.22, irreg: 0.6, flat: 0.6, taper: 1.8, vary: 0.3, inner: 0.8 } };
// Young Hopea: a conical crown of drooping branches off one straight leader.
const YS: Habit = { H: 7.8, R: 1.85, fork: 2.4, base: 2.7, tr: 0.1, limbs: 4, lift: 0.6, waist: 0.35, lump: 0.12, lean: [0.1, 0.05], step: 0.2, attractors: 1100, leader: 0.9, clumps: 0, cr: 0.62, curve: 0.4, tiers: { n: 8, per: 4, rise: 0.12, irreg: 0.4, flat: 0.7, taper: 1.2, k: 0.45 } };
const LOD = { tris: [20000, 6500, 2400, 600], wood: [5600, 2000, 800, 240], minR: [0.016, 0.026, 0.036, 0.055], voxel: 0.45, cover: [1, 0.8, 0.75, 0.65], scale: 1.0, lai: [5.6, 3.8, 2.9, 2.7], gain: [1, 1.12, 1.04, 0.98], flare: 1.2 };
const TONES: V3[] = [[1, 1, 1], [1.05, 1.02, 0.96], [0.95, 0.96, 1.03]];

const SPECS: Spec[] = [
  // Tall narrow crowns carry more side surface per square metre of footprint, so their caps sit a little higher.
  { ...LOD, id: 'hero-street-tree', kind: 'k', habits: [MAH, { ...MAH, H: 19.0, R: 4.6, fork: 4.2, base: 5.7, lean: [-0.5, 0.3], limbs: 3 }, { ...MAH, H: 16.4, R: 5.3, fork: 3.5, base: 4.8, limbs: 5, lean: [0.2, -0.5], waist: 0.42 }],
    widths: [10.8, 10.2, 11.6], tufts: 1300, bare: -0.9, scale: 1.2, clear: 4.2, tris: [24000, 7000, 2500, 600], wood: [6000, 2200, 900, 260], minR: [0.018, 0.03, 0.042, 0.065],
    tint: [1.16, 1.16, 1.36], bark: [1.3, 1.27, 1.25], sway: 0.22, voxel: 0.42, flat: 0.1, flare: 1.2, hang: 0.12, cover: [1, 0.85, 0.8, 0.8], lai: [8.6, 6.2, 4.9, 4.6], gain: [1, 1.2, 0.95, 0.9], muted: TONES, depth: 0.3 },
  { ...LOD, id: 'hero-small-tree', kind: 'h', habits: [SML, { ...SML, H: 9.6, R: 3.1, fork: 2.0, base: 2.7, lean: [-0.4, 0.3], limbs: 4, waist: 0.4 }],
    width: 6.4, tufts: 900, bare: -0.9, clear: 2.3, tris: [16000, 4500, 1800, 500], wood: [4000, 1400, 550, 200], minR: [0.013, 0.024, 0.034, 0.05],
    tint: [1.0, 1.12, 1.28], bark: [1.35, 1.33, 1.3], sway: 0.25, voxel: 0.3, flat: 0.1, hang: 0.12, cover: [1, 0.85, 0.8, 0.75], lai: [7.6, 5.4, 4.0, 3.2], gain: [1, 0.95, 0.95, 1.0], muted: TONES, depth: 0.3 },
  { ...LOD, id: 'mahogany', kind: 'k', habits: [CM, CM2], tris: [22000, 7000, 2500, 600], wood: [7000, 2400, 900, 260], minR: [0.02, 0.034, 0.048, 0.075],
    widths: [13.0, 12.2], tufts: 1200, bare: -0.15, scale: 1.3, clear: 4.3, tint: [0.98, 1.02, 1.1], bark: [1.3, 1.27, 1.24], sway: 0.22, flat: 0.15, flare: 1.5, hang: 0.12, lai: [6.2, 4.1, 3.1, 3.0], gain: [1, 1.06, 0.95, 0.8], muted: TONES, depth: 0.2 },
  { ...LOD, id: 'tembusu', kind: 't', habits: [TB, { ...TB, H: 17.0, R: 5.5, base: 5.4, fork: 4.4, lean: [-0.3, 0.2], limbs: 4 }], wood: [6500, 2200, 850, 240],
    widths: [12.0, 11.2], tufts: 1250, bare: -0.5, cover: [1, 0.9, 0.9, 0.9], lai: [5.5, 3.8, 2.95, 2.95], clear: 3.8, tint: [1.24, 1.22, 1.28], bark: [1.0, 0.95, 0.9], sway: 0.25, flat: 0.25, flare: 1.5, muted: [[1, 1, 1], [0.94, 0.96, 0.98]], gain: [1, 1.12, 1.06, 1.06], depth: 0.25 },
  { ...LOD, id: 'sea-almond', kind: 'a', habits: [SA, { ...SA, H: 13.8, R: 5.4, base: 5.0, fork: 4.2, tiers: { ...SA.tiers!, n: 6, irreg: 0.5 } }],
    widths: [12.2, 11.4], tufts: 1000, bare: -0.4, lai: [5.0, 3.6, 2.8, 2.7], clear: 4.0, tint: [1.2, 1.15, 1.14], bark: [1.35, 1.33, 1.32], sway: 0.25, flat: 0.5, flare: 1.5, gain: [1, 1.22, 1.0, 0.87], muted: TONES, depth: 0.2 },
  { ...LOD, id: 'young-street-tree', kind: 'y', habits: [YS, { ...YS, H: 7.7, base: 3.0, fork: 2.6, lean: [-0.15, 0.1], tiers: { ...YS.tiers!, n: 7, irreg: 0.5 } }],
    tris: [10000, 3000, 1200, 400], wood: [3000, 1100, 450, 160], minR: [0.008, 0.014, 0.022, 0.035], voxel: 0.25, cover: [1, 0.75, 1, 1], lai: [5.3, 3.9, 3.4, 3.2],
    tufts: 420, bare: -0.5, clear: 2.3, tint: [1.42, 1.37, 1.32], bark: [1.2, 1.17, 1.15], sway: 0.3, flat: 0.3, flare: 0.6, gain: [1, 0.96, 0.9, 0.8] },
];
const ALL = [...MODULES, ...FAR_MODULES];
const mod = (n: string) => ALL.find((m) => m.name === n)!;
const world = (f: Frame, v: V3): V3 => [f.o[0] + (f.X[0] * v[0] + f.Y[0] * v[1] + f.Z[0] * v[2]) * f.s, f.o[1] + (f.X[1] * v[0] + f.Y[1] * v[1] + f.Z[1] * v[2]) * f.s, f.o[2] + (f.X[2] * v[0] + f.Y[2] * v[1] + f.Z[2] * v[2]) * f.s];
function frame(o: V3, Y: V3, roll: number, s: number): Frame {
  const X = rotate(flat(Y), Y, roll);
  return { o, X, Y, Z: cross(X, Y), s };
}

/** Roll a frame about its axis so the module's first baked view faces `want`. */
function facing(f: Frame, m: Module, want: V3): Frame {
  const F = viewAxes(m.views[0]).F, X = rotate(f.X, f.Y, Math.atan2(dot(want, f.X), dot(want, f.Z)) - Math.atan2(F[0], F[2]));
  return { ...f, X, Z: cross(X, f.Y) };
}

/** Leaf-density voxels of the dense source, with ray-marched visibility. */
class Volume {
  lo: V3; n: number[]; d: Float32Array; dirs: V3[] = [];
  constructor(pts: V3[], public cell: number, weight: number) {
    const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
    for (const p of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    this.lo = [lo[0] - 1, lo[1] - 1, lo[2] - 1];
    this.n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k] + 2) / cell) + 1);
    this.d = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
    for (const p of pts) this.d[this.ix(p)] += weight / (cell * cell * cell);
    for (let i = 0; i < 40; i++) { const y = 1 - (1.6 * (i + 0.5)) / 40, q = Math.sqrt(1 - y * y); this.dirs.push([Math.cos(i * 2.4) * q, y, Math.sin(i * 2.4) * q]); }
  }
  ix(p: V3) {
    const [x, y, z] = [0, 1, 2].map((k) => Math.floor((p[k] - this.lo[k]) / this.cell));
    return x < 0 || y < 0 || z < 0 || x >= this.n[0] || y >= this.n[1] || z >= this.n[2] ? -1 : (x * this.n[1] + y) * this.n[2] + z;
  }
  /** Sky visibility and the bent normal (mean unoccluded direction). */
  probe(p: V3, k: number): { vis: number; bent: V3; open: number } {
    let vis = 0, tot = 0, open = 0; const b: V3 = [0, 0, 0];
    for (const d of this.dirs) {
      let tau = 0;
      for (let s = this.cell; s < 30; s += this.cell) {
        const i = this.ix([p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s]);
        if (i < 0) break;
        tau += this.d[i] * this.cell * k;
        if (tau > 5) break;
      }
      const t = Math.exp(-tau), w = 0.25 + Math.max(0, d[1]);
      vis += t * w; tot += w; open += t;
      b[0] += d[0] * t; b[1] += d[1] * t; b[2] += d[2] * t;
    }
    return { vis: vis / tot, bent: norm(b), open: open / this.dirs.length };
  }
}

function cardArea(man: Man, m: Module, views = m.views.length) {
  let a = 0;
  for (let i = 0; i < views; i++) { const k = `${m.name}_${i}`, s = man.cellStats[k]; a += s.fill * s.quad * man.cells[k].sizeM[0] ** 2; }
  return a;
}

const near0 = (S: Spec) => mod(`${S.kind}0`).recipe.len * S.scale;

function build(S: Spec, v: number, nearMan: Man, farMan: Man) {
  const man = { ...nearMan, cells: { ...nearMan.cells, ...farMan.cells }, cellStats: { ...nearMan.cellStats, ...farMan.cellStats } };
  const h = S.habits[v], r = new Rng(`hero:${S.id}:${v}`), sk: Skeleton = grow(h, `${S.id}${v}`), N = sk.nodes;
  const C = sk.centre, clear = S.clear;
  const width = S.widths?.[v] ?? S.width;
  if (width) {
    const span = (k: number) => Math.max(...N.map((n) => n.p[k])) - Math.min(...N.map((n) => n.p[k]));
    const f = (width - near0(S) * 3.6) / ((span(0) + span(2)) / 2);
    for (const p of [...N.map((n) => n.p), ...sk.clumps.map((q) => q.c), C]) { p[0] *= f; p[2] *= f; }
  }
  const outward = (p: V3): V3 => norm([p[0] - C[0], (p[1] - C[1]) * 0.8, p[2] - C[2]]);

  // Dress every clump's fine branches with tufts of small sprays, each tuft on its own twig.
  const set = (sfx: string) => ALL.filter((m) => m.name.slice(0, -1) === S.kind + sfx);
  const near = set(''), edge = mod(`${S.kind}e`), far = [[], set('a'), set('b'), set('d')];
  // Narrow crowns reuse the smaller clusters on their coarse levels.
  if (S.kind === 'y' || h.R < 5) { far[2] = [...far[1], ...far[2]]; far[3] = [...set('b'), ...far[3]]; }
  const insts: Inst[] = [], twigs: Twig[] = [];
  const sites: { p: V3; d: V3; c: Chain; tip: boolean }[][] = sk.clumps.map(() => []);
  for (const c of sk.chains) for (let i = 1; i < c.nodes.length; i++) {
    const n = N[c.nodes[i]];
    if (n.clump >= 0 && !n.fixed) sites[n.clump].push({ p: n.p, d: norm(sub(n.p, N[c.nodes[i - 1]].p)), c, tip: i === c.nodes.length - 1 });
  }
  const surf = (cl: { rx: number; ry: number }) => 4 * Math.PI * cl.rx * (cl.rx + cl.ry) * 0.5;
  const perM2 = S.tufts / sk.clumps.reduce((a, cl) => a + surf(cl), 0);
  const L0 = near[0].recipe.len * S.scale;
  sk.clumps.forEach((cl, ci) => {
    // Leave the inner underside of each clump bare so the limbs feeding it show.
    const list = sites[ci].filter((q) => {
      const d = sub(q.p, cl.c), o = norm([cl.c[0] - C[0], 0, cl.c[2] - C[2]]);
      return (d[0] * o[0] + d[2] * o[2]) / cl.rx + (d[1] / cl.ry) * 0.8 > S.bare;
    });
    if (!list.length) return;
    const want = Math.round(surf(cl) * perM2);
    for (let k = 0; k < want; k++) {
      const q = k < list.length ? list[k] : r.pick(list);
      const rel: V3 = [(q.p[0] - cl.c[0]) / cl.rx, (q.p[1] - cl.c[1]) / cl.ry, (q.p[2] - cl.c[2]) / cl.rx];
      const out = norm(rel), shell = norm(madd(out, outward(q.p), 0.5));
      const axis = norm(madd(madd(madd(q.d, out, 0.7), UP, -0.1), r.dir(), k < list.length ? 0.3 : 0.6));
      const tone = cl.tone * 0.7 + r.gauss() * 0.5, s = S.scale * r.range(0.92, 1.1);
      const upper = cl.c[1] > C[1], low = cl.c[1] < h.base + (h.H - h.base) * 0.3;
      const put = (o: V3, Y: V3, m: Module, roll: number) => {
        Y = norm([Y[0], Y[1] * (1 - S.flat * 0.6), Y[2]]);
        let want = rotate(norm(madd(madd(shell, UP, 0.4 + S.flat * 0.6), r.dir(), 0.4)), Y, roll * (1 - S.flat * 0.4));
        const hz = Math.hypot(Y[0], Y[2]) || 1;
        if (low && S.hang && r.chance(S.hang)) {
          // A few sprays hang below the rim and break up the bare underside.
          Y = norm([(Y[0] / hz) * 0.6, -0.8, (Y[2] / hz) * 0.6]);
          want = rotate(norm(madd(outward(o), UP, 0.5)), Y, roll * 0.6);
        } else if (upper && r.chance(0.36)) {
          // About a third of the upper sprays lie within 30 degrees of horizontal.
          Y = norm([Y[0] / hz, r.range(0.1, 0.4), Y[2] / hz]);
          want = rotate(UP, Y, (r.chance(0.5) ? 1 : -1) * r.range(0.2, 0.4));
        } else if (upper && Y[1] > 0.8) Y = norm([Y[0] / hz + 0.01, r.range(0.5, 1.1), Y[2] / hz]);
        insts.push({ ...facing(frame(o, Y, 0, s), m, want), m, c: q.c, cl: ci, tone: tone + r.gauss() * 0.4, vis: 1, twist: r.range(-1, 1) });
      };
      // Every tuft is three or four separate sprays fanned in different directions.
      const tip = madd(q.p, axis, L0 * r.range(0.3, 0.7));
      if (q.tip || r.chance(0.4)) twigs.push({ a: q.p, b: tip, c: q.c });
      const n = 3 + r.int(2), a0 = r.range(0, 6.28), P = anyPerp(axis);
      for (let j = 0; j < n; j++) {
        const rad = rotate(P, axis, a0 + (j / n) * 6.283 + r.gauss() * 0.3);
        let Y = norm(madd(axis, rad, j === 0 ? 0.25 : r.range(0.8, 1.4)));
        Y = norm(madd(Y, shell, -dot(Y, shell) * 0.2));
        const stray = j === 0 && r.chance(0.4);
        put(mix(q.p, tip, j === 0 ? 1 : r.range(0.3, 0.9)), Y, stray ? edge : r.pick(near), (j % 2 ? 1 : -1) * r.range(0.4, 1.4));
      }
    }
  });
  const src = new Map([...near, edge].map((m) => [m.name, buildModule(m)]));

  // Dense source: every leaflet of every placed bough.
  const pts: V3[] = []; let leaves = 0;
  const STRIDE = 8;
  for (const I of insts) {
    const L = src.get(I.m.name)!.leaves; leaves += L.length;
    for (let i = 0; i < L.length; i += STRIDE) pts.push(world(I, L[i].p));
  }
  const leafA = near[0].recipe.leaf ** 2 * (near[0].recipe.form ? near[0].recipe.width * 0.85 : 0.4);
  const vol = new Volume(pts, S.voxel, leafA * STRIDE);
  const K = 0.8;
  const cache = new Map<number, ReturnType<Volume['probe']>>();
  const probe = (p: V3) => { const i = vol.ix(p); if (i < 0) return vol.probe(p, K); let q = cache.get(i); if (!q) cache.set(i, (q = vol.probe(p, K))); return q; };
  const off = (m: Module) => man.cellStats[`${m.name}_0`].origin[1] + man.cells[`${m.name}_0`].sizeM[1] * 0.5;
  const mid = (I: Frame & { m: Module }) => madd(I.o, I.Y, off(I.m) * I.s);
  for (const I of insts) I.vis = probe(mid(I)).open;
  // Deeply buried boughs add overdraw and little else.
  const sorted = [...insts].sort((a, b) => b.vis - a.vis);
  // Drop the hidden fifth, then hold opaque area under the cap by thinning the inner shell.
  const lo = [1e9, 1e9], hi = [-1e9, -1e9];
  for (const I of insts) { const p = mid(I); [p[0], p[2]].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); }
  const foot = Math.PI * ((hi[0] - lo[0] + hi[1] - lo[1]) / 4 + L0 * 0.6) ** 2;
  const vis = sorted.slice(0, Math.floor(sorted.length * 0.8)), areaOf = (I: Inst) => cardArea(man, I.m) * I.s * I.s;
  const total = vis.reduce((s, I) => s + areaOf(I), 0), cap = Math.floor((S.tris[0] - S.wood[0] - 800) / 4);
  const share = Math.min(1, (S.lai[0] * foot) / total, cap / vis.length);
  let acc = 0;
  const kept = vis.filter((_, i) => { acc += Math.min(1, share * (1.25 - (0.5 * i) / vis.length)); if (acc >= 1 || share === 1) { acc -= 1; return true; } return false; }).slice(0, cap);
  const visHi = sorted[Math.floor(sorted.length * 0.1)].vis;

  const bend = (p: V3) => clamp01(p[1] / h.H) * 0.9;
  const osc = (p: V3) => clamp01(Math.hypot(p[0] - C[0] * 0.5, p[2] - C[2] * 0.5) / h.R) * clamp01((p[1] - h.fork) / 3);

  let raw: number[] = [];
  const shade = (p: V3, I: Inst, face: V3, reach: number, gain: number): [V3, Surf] => {
    const q = probe(p), e = clamp01(q.open / visHi), cl = sk.clumps[I.cl];
    raw.push(q.open);
    const g = outward(p), l: V3 = [(p[0] - cl.c[0]) / cl.rx, (p[1] - cl.c[1]) / cl.ry, (p[2] - cl.c[2]) / cl.rx];
    const n = norm([q.bent[0] * 0.5 + g[0] * 0.5 + l[0] * 0.6 + face[0] * 0.45, q.bent[1] * 0.5 + g[1] * 0.5 + l[1] * 0.6 + 0.6 + face[1] * 0.45, q.bent[2] * 0.5 + g[2] * 0.5 + l[2] * 0.6 + face[2] * 0.45]);
    const D = S.depth ?? 0, val = gain * (0.86 - D * 0.7 + (0.24 + D * 0.8) * e) * (0.94 + 0.12 * clamp01(0.5 + l[1] * 0.6)) * (1 + I.tone * 0.07), hue = I.tone * 0.04;
    const mu = S.muted?.[v];
    const tint: V3 = mu ? [S.tint[0] * mu[0] * val * (1 + hue * 2 + 0.06 * e), S.tint[1] * mu[1] * val, S.tint[2] * mu[2] * val * (1 - hue * 2 + 0.08 * (1 - e) - 0.08 * e)]
      : [S.tint[0] * val * (1 + hue + 0.06 * (1 - e)), S.tint[1] * val, S.tint[2] * val * (1 - hue + 0.12 * (1 - e) - 0.06 * e)];
    return [n, { tint, ao: 1,
      bend: bend(p), phase: sk.chains[I.c.limb].phase, flutter: 0.15 + 0.7 * reach, osc: Math.min(1, osc(p) + 0.1 * reach) }];
  };

  /** A card in the module's own frame, its surface following the baked depth lattice. */
  const card = (g: GeoBuilder, I: Inst, rows: number, cols: number, gain: number) => {
    const key = `${I.m.name}_0`, cell = man.cells[key], st = man.cellStats[key], W = cell.sizeM[0];
    const { X, F } = viewAxes(I.m.views[0]);
    const [br, mr, tr, tl, ml, bl] = cell.outline!;
    const edge = (t: number, a: number[], b: number[], c: number[]) => (t < b[1] ? a[0] + ((b[0] - a[0]) * (t - a[1])) / (b[1] - a[1]) : b[0] + ((c[0] - b[0]) * (t - b[1])) / (c[1] - b[1]));
    const lat = (s: number, t: number) => {
      const x = Math.min(1.999, clamp01(s) * 2), y = Math.min(1.999, clamp01(t) * 2), i = Math.floor(x), j = Math.floor(y), L = st.lattice;
      const f = (jj: number) => L[jj * 3 + i] + (L[jj * 3 + i + 1] - L[jj * 3 + i]) * (x - i);
      return f(j) + (f(j + 1) - f(j)) * (y - j);
    };
    const face = sub(world(I, F), I.o), fN = norm(face[1] < 0 ? mul(face, -1) : face);
    const [u0, v0, u1, v1] = cell.rect, base = g.count;
    // Large far cards are shaded from nearer their centre, where the sprays they replace sat.
    const anchor = mid(I), pull = I.m.limb ? 0.4 : 0, bow = I.m.limb ? 0.6 : 1;
    const ts = rows === 1 ? [br[1], tr[1]] : [br[1], mr[1], tr[1]];
    ts.forEach((t, row) => {
      let R = edge(t, br, mr, tr), L = edge(t, bl, ml, tl);
      if (rows === 1) { R = Math.min(1, Math.max(R, (R + mr[0]) / 2 + 0.03)); L = Math.max(0, Math.min(L, (L + ml[0]) / 2 - 0.03)); }
      for (let c = 0; c <= cols; c++) {
        const s = L + ((R - L) * c) / cols, u = (c / cols) * 2 - 1;
        let z = lat(s, t) * 0.6;
        if (rows === 2) {
          // Bend along the length and twist the tip, so no spray is one flat plane.
          z += W * bow * ((row === 1 ? 0.1 : row === 2 ? -0.16 : -0.04) + u * I.twist * 0.09 * row + (cols === 2 ? (c === 1 ? 0.08 : -0.1) : 0));
        }
        const x = st.origin[0] + s * W, y = st.origin[1] + t * W - (rows === 2 && row === 2 ? 0.05 * W * bow : 0);
        const p = world(I, [X[0] * x + F[0] * z, y, X[2] * x + F[2] * z]);
        if (p[1] < clear - 0.3) p[1] = clear - 0.3;
        const [n, sf] = shade(pull ? mix(p, anchor, pull) : p, I, fN, clamp01(t), gain);
        g.vert(p, n, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, sf);
      }
    });
    for (let i = 0; i < ts.length - 1; i++) for (let c = 0; c < cols; c++) { const a = base + i * (cols + 1) + c; g.quad(a, a + 1, a + cols + 2, a + cols + 1); }
  };

  const wood = (lod: number) => {
    const g = new GeoBuilder();
    const order = [...sk.chains].sort((a, b) => N[b.nodes[Math.min(1, b.nodes.length - 1)]].r - N[a.nodes[Math.min(1, a.nodes.length - 1)]].r);
    const ph = r.range(0, 6);
    for (const c of order) {
      let ids = c.nodes.filter((i, j) => j < 2 || N[i].r >= S.minR[lod] || c.level === 0 && N[i].r > S.minR[lod] * 0.7);
      if (ids.length < 2) continue;
      const r0 = N[ids[1]].r;
      if (c.level > 0 && r0 < S.minR[lod]) continue;
      const rel = r0 / h.tr;
      const sides = lod === 0 ? (c.level === 0 ? 16 : rel > 0.4 ? 10 : rel > 0.2 ? 7 : rel > 0.1 ? 5 : 3) : lod === 1 ? (c.level === 0 ? 10 : rel > 0.3 ? 6 : rel > 0.15 ? 4 : 3) : lod === 2 ? (c.level === 0 ? 7 : rel > 0.3 ? 4 : 3) : c.level === 0 ? 5 : 3;
      const stride = (lod === 0 ? (rel > 0.3 ? 1 : rel > 0.12 ? 2 : 3) : lod === 1 ? (rel > 0.3 ? 2 : 3) : lod === 2 ? 4 : 6) * (c.level === 0 && lod === 0 ? 2 : 1);
      const last = ids.length - 1;
      ids = ids.filter((i, j) => j === last || j % stride === 0 || (c.level === 0 && lod === 0 && N[i].p[1] < 1.3) || (j === 1 && lod === 0 && rel > 0.15));
      if (g.idx.length / 3 + (ids.length - 1) * sides * 2 > S.wood[lod]) continue;
      const P = ids.map((i) => N[i].p), par = c.level ? N[ids[0]] : null;
      const parT = par && par.parent >= 0 ? norm(sub(par.p, N[par.parent].p)) : UP;
      let nrm = c.level === 0 ? ([1, 0, 0] as V3) : anyPerp(norm(sub(P[1], P[0])));
      const reps = Math.max(1, Math.round((2 * Math.PI * r0) / 1.3)), us = 2 * Math.PI * r0 < 1.3 ? Math.max(0.15, (2 * Math.PI * r0) / 1.3) : reps;
      const start = g.count;
      let dist = c.phase * 3;
      P.forEach((p, i) => {
        const t = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
        nrm = norm(madd(nrm, t, -dot(nrm, t)));
        const b = cross(t, nrm);
        if (i) dist += len(sub(p, P[i - 1]));
        let rad = N[ids[c.level && i === 0 ? 1 : i]].r;
        // Ease the step in thickness where a limb leaves.
        if (i > (c.level ? 1 : 0) && i < P.length - 1) rad = (rad + N[ids[i - 1]].r) * 0.5;
        // Collar: the child swells where it leaves its parent.
        const collar = par ? Math.exp(-len(sub(p, P[0])) / (r0 * 2.2 + 0.05)) : 0;
        rad *= 1 + 0.35 * collar;
        if (i === P.length - 1) rad *= 0.5;
        if (lod >= 2) rad *= 1.12;
        const q = p[1] > h.fork - 1 ? clamp01(probe(p).open / visHi) : 0.8;
        const val = (0.85 + 0.25 * q) * (0.85 + 0.15 * clamp01(p[1] / 1.2));
        const sf: Surf = { tint: mul(S.bark, val), ao: 0.55 + 0.45 * q, bend: bend(p), phase: sk.chains[c.limb].phase, flutter: 0, osc: c.level ? osc(p) : 0 };
        for (let k = 0; k <= sides; k++) {
          const a = (k / sides) * 2 * Math.PI, d = madd(mul(nrm, Math.cos(a)), b, Math.sin(a));
          let rr = rad;
          if (c.level === 0) { const e = Math.exp(-Math.max(0, p[1]) / (h.tr * 1.1 * Math.max(1, S.flare))); rr *= 1 + e * (0.25 + 0.45 * Math.pow(0.5 + 0.5 * Math.cos(a * 5 + ph), 1.5)) * S.flare; }
          // Blend the collar's normals into the parent's surface so the union reads smooth.
          let n = d;
          if (collar > 0.05) { const pn = norm(madd(d, parT, -dot(d, parT))); n = norm(mix(d, pn, collar * 0.6)); }
          g.vert(madd(p, d, rr), n, (k / sides) * us, dist / 1.3, sf);
        }
        if (i) for (let k = 0; k < sides; k++) { const a = start + (i - 1) * (sides + 1) + k; g.quad(a, a + 1, a + sides + 2, a + sides + 1); }
      });
    }
    // Fine twigs under the outer tufts, two triangles each.
    if (lod === 0) for (const t of twigs) {
      if (g.idx.length / 3 + 2 > S.wood[0] + 800) break;
      const d = norm(sub(t.b, t.a)), a = anyPerp(d), b = cross(d, a), w = 0.012;
      const q = clamp01(probe(t.a).open / visHi);
      const sf: Surf = { tint: mul(S.bark, 0.8 + 0.25 * q), ao: 0.55 + 0.45 * q, bend: bend(t.a), phase: sk.chains[t.c.limb].phase, flutter: 0, osc: osc(t.a) };
      const i0 = g.vert(madd(t.a, a, w), a, 0, 0, sf), i1 = g.vert(madd(t.a, b, w), b, 0.05, 0, sf), i2 = g.vert(madd(madd(t.a, a, -w), b, -w), norm(madd(mul(a, -1), b, -1)), 0.1, 0, sf);
      const i3 = g.vert(madd(t.b, d, 0.08), d, 0.05, 0.3, sf);
      g.tri(i0, i1, i3); g.tri(i1, i2, i3);
    }
    return g;
  };

  // Merge neighbouring sprays into branchlet clusters for the distant LODs.
  const M0 = kept.map(mid);
  const group = (lod: number, target: number, maxC: number) => {
    const mods = far[lod], avg = mods.reduce((a, m) => a + cardArea(man, m), 0) / mods.length;
    let scale = S.scale, want = Math.max(4, Math.round(target / (avg * scale * scale)));
    if (want > maxC) { scale *= Math.sqrt(want / maxC); want = maxC; }
    want = Math.min(want, kept.length);
    const seeds = [0], dmin = M0.map((p) => len(sub(p, M0[0])));
    while (seeds.length < want) {
      let bi = 0; for (let i = 1; i < dmin.length; i++) if (dmin[i] > dmin[bi]) bi = i;
      seeds.push(bi); for (let i = 0; i < dmin.length; i++) dmin[i] = Math.min(dmin[i], len(sub(M0[i], M0[bi])));
    }
    const acc = seeds.map(() => ({ p: [0, 0, 0] as V3, d: [0, 0, 0] as V3, n: 0 }));
    kept.forEach((I, j) => {
      let bi = 0, bd = 1e9;
      for (let i = 0; i < seeds.length; i++) { const d = len(sub(M0[seeds[i]], M0[j])); if (d < bd) { bd = d; bi = i; } }
      acc[bi].p = madd(acc[bi].p, M0[j], 1); acc[bi].d = madd(acc[bi].d, I.Y, 1); acc[bi].n++;
    });
    return seeds.map((si, i) => {
      const I = kept[si], cl = sk.clumps[I.cl], c = mul(acc[i].p, 1 / acc[i].n), m = mods[i % mods.length];
      const o = norm(madd(outward(c), norm(sub(c, cl.c)), 0.8)), d0 = norm(madd(norm(acc[i].d), o, 0.3)), Y0 = norm(madd(d0, o, -dot(d0, o) * 0.5));
      return { ...I, ...facing(frame(madd(c, Y0, -off(m) * scale), Y0, 0, scale), m, rotate(norm(madd(o, UP, 0.35)), Y0, r.gauss() * (S.depth ? 0.85 : 0.6))), m };
    });
  };

  const lods: PlantLod[] = [], info: Record<string, number>[] = [];
  let area0 = 0;
  for (let lod = 0; lod < S.tris.length; lod++) {
    const w = wood(lod), g = new GeoBuilder(), budget = S.tris[lod] - w.idx.length / 3;
    let area = 0, cards = 0;
    const target = Math.min(area0 * S.cover[lod], S.lai[lod] * foot);
    const per = lod === 1 ? 4 : 2;
    const list = lod === 0 ? kept : group(lod, target, Math.floor(budget / per));
    let spare = budget - list.length * 4;
    for (const I of list) {
      // Every near spray is bent, and some are also cupped across their width.
      const cup = lod === 0 && spare >= 4 && cards % 6 === 0;
      if (cup) spare -= 4;
      card(g, I, lod < 2 ? 2 : 1, cup ? 2 : 1, S.gain[lod]);
      cards++; area += areaOf(I);
    }
    if (lod === 0) area0 = area;
    // Spread sky visibility over the range the hero shader expects, alike on every LOD.
    const qs = [...raw].sort((a, b) => a - b), lo = qs[Math.floor(qs.length * 0.05)], hi = qs[Math.floor(qs.length * 0.95)];
    raw.forEach((x, i) => { g.tint[i * 4 + 3] = Math.round((0.4 + 0.6 * Math.sqrt(clamp01((x - lo) / Math.max(1e-3, hi - lo)))) * 255); });
    raw = [];
    lods.push({ parts: [{ atlas: BARK, geometry: w.finish() }, { atlas: lod ? FAR : LEAVES, geometry: g.finish() }] });
    info.push({ wood: w.idx.length / 3, cards, leafArea: Math.round(area) });
  }
  const model = makeModel(S.id, v, lods as unknown as PlantModel['lods'], { sway: S.sway, branchSway: 0.08, clearHeight: clear });
  info.forEach((l) => { l.lai = +(l.leafArea / (Math.PI * (model.crown / 2) ** 2)).toFixed(2); });
  return { model, stats: { variant: v, tris: model.lods.map(triCount), lods: info, height: +model.height.toFixed(2), crown: +model.crown.toFixed(2), sourceLeaves: leaves, boughs: insts.length, branches: sk.chains.length, orders: Math.max(...sk.chains.map((c) => c.level)) + 1 } };
}

export default async function main(args: string[]) {
  const dir = args[0] ?? 'public/__cursor/assets/vegetation';
  const load = (id: string) => JSON.parse(readFileSync(`${dir}/atlas/${id}.json`, 'utf8')) as Man;
  const man = load(LEAVES), farMan = load(FAR);
  const out: Record<string, unknown[]> = {};
  for (const S of SPECS) {
    if (args[2] && !args[2].split(',').includes(S.id)) continue;
    const list: unknown[] = (out[S.id] = []);
    mkdirSync(`${dir}/models`, { recursive: true });
    for (let v = 0; v < S.habits.length; v++) {
      const t0 = performance.now(), { model, stats } = build(S, v, man, farMan);
      // One non-finite vertex collapses the whole packed model.
      for (const l of model.lods) for (const p of l.parts) if (!p.geometry.position.every(Number.isFinite)) throw new Error(`${S.id}-${v}: non-finite position`);
      const bin = await packHero(model);
      writeFileSync(`${dir}/${modelPath(S.id, v)}`, bin);
      console.log(S.id, JSON.stringify(stats), (bin.length / 1e6).toFixed(2), 'MB');
      list.push({ ...stats, bytes: bin.length, offlineBuildMs: Math.round(performance.now() - t0) });
    }
  }
  if (args[1]) writeFileSync(args[1], JSON.stringify(out, null, 1));
}
