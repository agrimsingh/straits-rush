// Generators for the compact potted plants. Every level is drawn from the same seed, so they agree.
import { Rng, add, clamp01, madd, mix, mul, norm, rotate, type V3 } from '../../core/build';
import type { SpeciesId } from '../../core/catalog';
import { CANE, CITY, GOLD, SHRUBS, STALK, TAU, UP, WOOD, az, curve, monstera, perp, strap, times, vary, type Kit } from './kit';

export interface PlantDef { atlases: string[]; sway: number; clear: number; grow(K: Kit, v: number): void }

const cos = (x: number) => Math.max(0, Math.cos(x));
const OLD: V3 = [1.45, 1.1, 0.75];
const PALE = { src: 'lime', range: [0.46, 0.8] as [number, number] };

// --- Dracaena fragrans ---------------------------------------------------------
const lance = (t: number) => Math.max(0.04, t < 0.35 ? 0.35 + 0.65 * Math.sin((t / 0.35) * 1.5708) : Math.pow(cos(((t - 0.35) / 0.65) * 1.5708), 0.7));

function dracaena(K: Kit, v: number) {
  const r = new Rng('dracaena' + v), off = r.range(0, TAU), lod = K.lod, striped = v === 1;
  K.centre = [0, 0.55, 0]; K.round = 0.3;
  // Cut canes of staggered heights, each sprouting one crown. Variant 1 is the striped 'Massangeana'.
  const canes = v ? [[0.84, 0.03], [0.5, 0.1]] : [[0.84, 0.04], [0.54, 0.09], [0.32, 0.1]];
  canes.forEach(([h, d], i) => {
    const a = off + i * 2.7, foot = add(mul(az(a), d * 0.6), [0, -0.04, 0]), top = add(mul(az(a), d), [0, h, 0]);
    K.stem(curve(foot, top, mul(az(a + 1), 0.02), 2), 0.028, 0.024, CANE, 6, 0.8);
    const n = v ? 22 : 20, L0 = [0.44, 0.4, 0.34][i];
    for (let j = 0; j < n; j++) {
      const u = j / (n - 1), q = r.fork(i * 100 + j);
      const tint = vary(q, u > 0.8 && q.chance(0.25) ? OLD : mix([1.2, 1.12, 0.95], [0.9, 0.98, 1], clamp01(u * 1.6)));
      const L = L0 * q.range(0.86, 1.1) * (0.65 + 0.35 * Math.min(1, u * 3));
      const rise = 1.4 - u * 0.65 + q.gauss() * 0.08, fall = 0.9 + u * 1.4 + q.gauss() * 0.15;
      if (j % [1, 1, v ? 2 : 3][lod]) continue;
      const hard = striped && lod === 0, soft = striped && lod > 0 ? times(tint, [1.4, 1.15, 0.95]) : tint;
      strap(K, {
        src: j % 2 ? 'paddle1' : 'paddle0', at: madd(top, UP, -u * 0.2), a: a + j * GOLD + q.gauss() * 0.15, L, rise, fall, roll: q.gauss() * 0.2, twist: q.gauss() * 0.35,
        W: 0.11 * [1, 1.1, v ? 1.45 : 1.9][lod], shape: lance, fold: 0.3, rows: hard ? 5 : [6, 3, 2][lod], alt: hard ? { ...PALE, bands: [1] } : undefined,
        cols: hard ? [-1, -0.42, -0.42, 0.42, 0.42, 1] : lod ? [-1, 1] : [-1, 0, 1],
        tint: (_x, t, band) => (hard && band === 1 ? times(tint, [1.25, 1.1, 1.0]) : mul(soft, 0.9 + 0.15 * t)),
        ao: (t) => 0.55 + 0.45 * clamp01(t * 1.6), phase: q.next(),
      });
    }
  });
}

// --- Monstera deliciosa --------------------------------------------------------
function monsteraPlant(K: Kit, v: number) {
  const r = new Rng('monstera' + v), off = r.range(0, TAU), lod = K.lod;
  K.centre = [0, 0.35, 0]; K.round = 0.2;
  const n = 9, stemAt = (y: number): V3 => add(mul(az(off), 0.03 * Math.sin(y * 9)), [0, y, 0]);
  K.stem([stemAt(-0.03), stemAt(0.15), stemAt(0.3), stemAt(0.42)], 0.02, 0.013, STALK, 5);
  for (let i = 0; i < n; i++) {
    const q = r.fork(i), u = i / (n - 1), a = off + i * GOLD + q.gauss() * 0.3;
    // The tallest leaves are the newest; older ones lean out and hang their blades outward.
    const h = (v ? 0.84 : 0.8) - u * 0.5 + q.gauss() * 0.04, reach = 0.08 + u * 0.06 + q.range(0, 0.03);
    const foot = stemAt(0.4 * (1 - u) - 0.02), tip = add(mul(az(a), reach), [0, h, 0]);
    const whole = i === n - 1 || (v === 1 && i === n - 3);
    const L = (whole ? 0.24 : 0.35 + 0.03 * Math.sin(u * 3)) * q.range(0.92, 1.06);
    const tint = vary(q, mix([1.2, 1.15, 1.05], [0.9, 1.0, 1.15], clamp01(u * 2.5)));
    const rise = -0.05 - u * 0.4 + q.gauss() * 0.15, fall = 0.6 + q.gauss() * 0.15;
    if (lod === 2 && i === n - 1) continue;
    if (lod < 2 || i % 4 === 0) K.stem(curve(foot, tip, add(mul(az(a), -0.03), [0, 0.12, 0]), 3), 0.011, 0.007, STALK, 4);
    const grow = lod === 2 ? 1.15 : 1;
    monstera(K, {
      at: tip, a: a + q.gauss() * 0.3, L: L * grow, W: L * 0.92 * grow, rise, fall, roll: q.gauss() * 0.3, whole,
      tint, phase: q.next(), ao: 0.9 - u * 0.25, lobes: lod === 0 ? (whole ? 4 : 7) : 4, holes: v ? 0.2 : 0.45, seed: v * 50 + i,
    });
  }
}

// --- Clipped Ficus microcarpa --------------------------------------------------
function ficus(K: Kit, v: number) {
  const r = new Rng('ficus' + v), off = r.range(0, TAU), lod = K.lod;
  K.round = 0.2;
  // 0: one clipped ball on a clear stem. 1: a taller clipped egg on several stems.
  const c: V3 = v ? [0, 0.64, 0] : [0, 0.78, 0], R: V3 = v ? [0.22, 0.38, 0.22] : [0.23, 0.23, 0.23];
  const base: V3 = [1.15, 1.25, 1.2];
  if (v) for (let i = 0; i < (lod === 2 ? 1 : 3); i++) {
    const a = off + i * 2.1;
    K.stem(curve(add(mul(az(a), 0.03), [0, -0.04, 0]), add(mul(az(a), 0.1), [0, 0.5, 0]), mul(az(a), 0.03), 2), 0.022, 0.014, WOOD, 5);
  } else {
    K.stem(curve([0, -0.04, 0], [0.01, 0.7, 0], [0.03, 0, 0.01], 3), 0.03, 0.022, WOOD, 7, 0.85);
    if (!lod) for (let i = 0; i < 3; i++) K.stem([[0.01, 0.5, 0], add(mul(az(off + i * 2.1), 0.1), [0, 0.68, 0])], 0.014, 0.008, WOOD, 4);
  }
  K.centre = c;
  const depth = (p: V3) => Math.hypot((p[0] - c[0]) / R[0], (p[1] - c[1]) / R[1], (p[2] - c[2]) / R[2]);
  const ao = (p: V3) => 0.5 + 0.5 * clamp01((depth(p) - 0.65) / 0.35);
  const dirAt = (i: number, n: number): V3 => { const y = 1 - ((i + 0.5) / n) * 1.9, s = Math.sqrt(1 - y * y), a = off + i * GOLD; return [Math.cos(a) * s, y, Math.sin(a) * s]; };
  // Hand clipping leaves a slightly uneven surface.
  const on = (d: V3, k: number): V3 => { const w = k * (1 + 0.05 * Math.sin(d[0] * 4 + d[1] * 3 + v) + 0.04 * Math.sin(d[2] * 5 + 1)); return [c[0] + d[0] * R[0] * w, c[1] + d[1] * R[1] * w, c[2] + d[2] * R[2] * w]; };
  // Closed inner shell.
  const core = K.use('core.syL'), nu = [12, 8, 6][lod], nv = [6, 4, 3][lod], b0 = K.g.count;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const d = az((i / nu) * TAU, 1.5708 - (j / nv) * 3.0);
    K.vert(core, on(d, 0.74), d, 0.05 + 0.9 * Math.abs(((i / nu) * 4) % 2 - 1), 0.05 + 0.9 * (1 - j / nv), mul(base, 0.65), 0.4);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = b0 + j * (nu + 1) + i; K.g.quad(q, q + 1, q + nu + 2, q + nu + 1); }
  const n = Math.round([240, 140, 38][lod] * (v ? 1.15 : 1)) - (lod === 2 && v ? 6 : 0);
  for (let i = 0; i < n; i++) {
    const q = r.fork(1000 + i), d = norm(madd(dirAt(i, n), q.dir(), 0.1));
    const stray = !lod && q.chance(0.04), fresh = q.chance(0.12);
    const p = on(d, lod ? 0.88 : stray ? 1.0 : q.range(0.84, 0.93));
    const up = norm(add(add(mul(perp(d, q.dir()), 0.8), mul(d, stray ? 1 : 0.5)), [0, 0.4, 0]));
    const face = rotate(perp(up, d), up, q.gauss() * 0.65);
    const name = lod === 2 ? 'lod-cluster.ixL' : `ixL.s${i % 2}`;
    const size = (lod === 0 ? (stray ? 0.16 : 0.27) : lod === 1 ? 0.25 : 0.36) * q.range(0.85, 1.15);
    const tint = vary(q, stray || fresh ? [1.45, 1.38, 1.1] : base, 1.3);
    K.card(name, p, up, face, size, tint, lod ? () => 0.85 : ao, { mirror: q.chance(0.5), phase: q.next(), centred: true, n: norm(madd(d, face, 0.35)) });
  }
}

// --- Dracaena trifasciata ------------------------------------------------------
const sword = (t: number) => Math.max(0.04, t < 0.55 ? 0.6 + 0.4 * Math.sin((t / 0.55) * 1.5708) : Math.pow(cos(((t - 0.55) / 0.45) * 1.5708), 0.9));

function snake(K: Kit, v: number) {
  const r = new Rng('snake' + v), off = r.range(0, TAU), lod = K.lod;
  K.centre = [0, 0.2, 0]; K.round = 0.3;
  // Stiff upright swords. Variant 0 has the yellow margins of 'Laurentii'.
  const n = v ? 22 : 18;
  for (let i = 0; i < n; i++) {
    const q = r.fork(i), u = i / n, a = off + i * GOLD, d = 0.02 + Math.sqrt(u) * 0.08;
    const L = (0.72 - u * 0.28) * q.range(0.85, 1.05), tint = vary(q, [0.68, 0.82, 1.05]);
    const rise = 1.52 - u * 0.2 - q.range(0, 0.06), fall = q.range(0.05, 0.2), roll = q.gauss() * 0.8, twist = q.gauss() * 0.6;
    if (i % [1, 1, 2][lod]) continue;
    const edged = v === 0 && lod === 0, rows = [edged ? 9 : 12, 3, 2][lod];
    const body = v === 0 && lod ? times(tint, [1.5, 1.2, 1.0]) : tint;
    strap(K, {
      src: 'ti2a', at: add(mul(az(a), d), [0, -0.03, 0]), a, L, rise, fall, roll, twist, W: 0.09 * (lod === 2 ? 1.6 : 1), shape: sword, fold: 0.3,
      rows, cols: edged ? [-1, -0.66, -0.66, 0.66, 0.66, 1] : lod ? [-1, 1] : [-1, 0, 1], range: [0.25, 0.7], reach: 0.8, alt: edged ? { ...PALE, bands: [0, 2] } : undefined,
      tint: (_x, t, band) => {
        if (edged && band !== 1) return [1.5, 1.15, 1.2];
        // Cross bands.
        return mul(body, lod ? 1.1 : (Math.round(t * rows) + i) % 2 ? 1.4 : 0.85);
      },
      ao: (t) => 0.5 + 0.5 * clamp01(t * 1.5), phase: q.next(),
    });
  }
}

export const PLANTS: Partial<Record<SpeciesId, PlantDef>> = {
  'potted-dracaena': { atlases: [CITY, SHRUBS], sway: 0.02, clear: 0.2, grow: dracaena },
  'potted-monstera': { atlases: [CITY, SHRUBS], sway: 0.025, clear: 0, grow: monsteraPlant },
  'potted-ficus': { atlases: [SHRUBS], sway: 0.01, clear: 0.3, grow: ficus },
  'potted-snake-plant': { atlases: [SHRUBS, CITY], sway: 0.008, clear: 0, grow: snake },
};
