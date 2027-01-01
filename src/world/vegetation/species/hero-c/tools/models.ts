// Grows dense source plants (skeleton + instanced source shoots), bakes sky visibility and bent
// normals from every source leaf, and writes the game meshes.
// npm run headless -- src/world/vegetation/species/hero-c/tools/models.ts <assets/vegetation>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { GeoBuilder, Rng, add, boundsOf, clamp01, cross, dot, len, madd, makeModel, mix, mul, norm, rotate, sub, triCount, type Surf, type V3 } from '../../../core/build';
import { SPECIES, type SpeciesId } from '../../../core/catalog';
import type { AtlasCell, AtlasManifest, PlantLod } from '../../../core/model';
import { packHero } from '../../../runtime/heroEncode';
import { grow as growFirst, RECIPES as FIRST } from './shoots';
import { CITY, CITY_CELLS, growCity } from './city';
import { SHRUBS, SHRUB_CELLS, growShrub } from './shrubs';
import { fitArea, leafRatio } from './coverage';

export const ATLAS = 'hero-c/leaves', ATLAS2 = 'hero-c/city', UP: V3 = [0, 1, 0], TAU = Math.PI * 2;
export const ATLAS3 = 'hero-c/shrubs';
export const RECIPES = { ...FIRST, ...CITY, ...SHRUBS };
/** Foliage cards that may be thinned; cores, stems, flowers and large leaves stay. */
export const thinnable = (n: string) => { const t = n.replace(/^(twig|lod-cluster)\./, ''); return Object.hasOwn(RECIPES, t) || Object.hasOwn(RECIPES, t.replace(/(\.s)?\d$/, '')); };
const third = new Set(SHRUB_CELLS.map((c) => c.name));
let man3: AtlasManifest;
export function loadAtlas3(root: string) { man3 = JSON.parse(readFileSync(`${root}/atlas/${ATLAS3}.json`, 'utf8')); }
const second = new Set(CITY_CELLS.map((c) => c.name));
const grow = (n: string) => (third.has(n) ? growShrub(n) : second.has(n) ? growCity(n) : growFirst(n));
let man: AtlasManifest, man2: AtlasManifest;
export const cell = (n: string): AtlasCell => { const c = (third.has(n) ? man3 : second.has(n) ? man2 : man).cells[n]; if (!c) throw new Error('no cell ' + n); return c; };
export const atlasIndex = (n: string) => (second.has(n) ? 1 : 0);
export function loadAtlases(root: string) {
  man = JSON.parse(readFileSync(`${root}/atlas/${ATLAS}.json`, 'utf8'));
  man2 = JSON.parse(readFileSync(`${root}/atlas/${ATLAS2}.json`, 'utf8'));
}

export interface Inst { name: string; type: string; at: V3; d: V3; n: V3; s: number; tint: V3; phase: number; clump: number; outer: boolean }
export interface Branch { pts: V3[]; r0: number; r1: number; order: number; col?: V3 }
export interface Clump { c: V3; r: number; n: V3; type: string; tint: V3 }
export interface Plant { shoots: Inst[]; twigs: Inst[]; branches: Branch[]; clumps: Clump[]; core: Core | null; H: number; wrap: number; occ?: [V3, number][];
  /** Outer surface of a clipped hedge: point and normal at `t` around the profile. */
  skin?: (t: number, x: number, sink: number) => [V3, V3] }
interface Core { type: string; at: (u: number, v: number) => V3; nu: number; nv: number; closed?: boolean }

// --- noise -------------------------------------------------------------------
const h3 = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export function noise(p: V3, f: number, o = 0) {
  const x = p[0] * f + o, y = p[1] * f + o * 0.7, z = p[2] * f;
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), sm = (t: number) => t * t * (3 - 2 * t);
  const u = sm(x - i), v = sm(y - j), w = sm(z - k), l = (a: number, b: number, t: number) => a + (b - a) * t;
  const q = (c: number) => l(l(h3(i, j, k + c), h3(i + 1, j, k + c), u), l(h3(i, j + 1, k + c), h3(i + 1, j + 1, k + c), u), v);
  return l(q(0), q(1), w) * 2 - 1;
}
export const vary = (r: Rng, b: V3, k = 1): V3 => { const v = 1 + r.gauss() * 0.08 * k, h = r.gauss() * 0.06 * k; return [b[0] * v * (1 + h), b[1] * v, b[2] * v * (1 - h)]; };
/**
 * Finishing pass shared by every level of a model: broad drifts of warmer and cooler foliage, a slight
 * cast of its own per variant, and soft contact shade where the plant meets the ground.
 */
export function weather(m: { lods: PlantLod[]; height: number }, key: string, grounded = true) {
  const r = new Rng('weather/' + key), o = r.range(0, 50), own = r.range(-0.03, 0.03), reach = Math.min(0.4, Math.max(0.15, m.height * 0.35));
  for (const l of m.lods) for (const { geometry: g } of l.parts) for (let i = 0; i < g.vertexCount; i++) {
    const p: V3 = [g.position[i * 3], g.position[i * 3 + 1], g.position[i * 3 + 2]];
    const w = own + noise(p, 1.6, o) * 0.1, v = 1 + noise(p, 2.3, o + 11) * 0.1;
    const f = grounded ? clamp01(p[1] / reach) : 1, c = f * f * (3 - 2 * f), s = m.height < 0.5 ? 0.4 : 1, k = v * (1 - 0.16 * s * (1 - c));
    const q = [k * (1 + w), k, k * (1 - w * 0.6), 1 - 0.2 * s * (1 - c)];
    for (let j = 0; j < 4; j++) g.tint[i * 4 + j] = Math.min(255, Math.round(g.tint[i * 4 + j] * q[j]));
  }
}
export const perp = (d: V3, n: V3): V3 => { const q = madd(n, d, -dot(n, d)); return len(q) < 1e-3 ? norm(cross(d, [0.3, 0.1, 0.9])) : norm(q); };

// --- growth ------------------------------------------------------------------
export interface GrowO { per: number; lift: number; spread: number; scale: number; twigs: number; alt?: number; maxTwigs: number }

export function curve(a: V3, b: V3, bow: V3, n = 3): V3[] {
  const c = add(mix(a, b, 0.5), bow), out: V3[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push(mix(mix(a, c, t), mix(c, b, t), t)); }
  return out;
}

/** Stems rise from the roots, fork into limbs, and each limb feeds a few clumps. */
export function skeleton(P: Plant, r: Rng) {
  const groups = new Map<string, number[]>();
  P.clumps.forEach((c, i) => { const k = `${Math.floor(c.c[0] / 0.7)},${Math.floor(c.c[2] / 0.7)}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(i); });
  for (const g of groups.values()) {
    const m = mul(g.reduce((s, i) => add(s, P.clumps[i].c), [0, 0, 0] as V3), 1 / g.length);
    const foot: V3 = [m[0] * 0.85 + r.gauss() * 0.05, -0.08, m[2] * 0.4];
    const fork: V3 = [m[0] * 0.9, Math.max(0.12, m[1] * 0.45), m[2] * 0.5];
    P.branches.push({ pts: curve(foot, fork, [0, 0, 0], 1), r0: 0.016, r1: 0.011, order: 0 });
    for (const i of g) {
      const c = P.clumps[i].c, end = madd(c, P.clumps[i].n, -0.1);
      P.branches.push({ pts: curve(fork, end, [0, 0.08, 0], 2), r0: 0.008, r1: 0.004, order: 1 });
    }
  }
}

export function foliate(P: Plant, r: Rng, o: GrowO) {
  P.clumps.forEach((C, ci) => {
    const phase = r.next(), R = RECIPES[C.type];
    const n = Math.round(o.per * r.range(0.8, 1.2));
    for (let i = 0; i < n; i++) {
      const inner = i >= n * 0.75;
      const rad = norm(madd(r.dir(), C.n, 0.75));
      const tip = madd(C.c, rad, C.r * (inner ? 0.6 : r.range(0.6, 1.1)));
      // Growth leans along the surface and upward.
      let d = norm(add(add(mul(perp(C.n, rad), 0.9), mul(C.n, o.lift * r.range(0.5, 1.4))), [0, o.spread, 0]));
      d = norm(madd(d, r.dir(), 0.3));
      // Low shoots grow upward out of the soil.
      if (tip[1] < 0.3) d = norm([d[0] * 0.8, Math.abs(d[1]) * 0.6 + 0.35, d[2] * 0.8]);
      const face = rotate(perp(d, norm(madd(add(C.n, mul(rad, 0.5)), r.dir(), 0.35))), d, r.gauss() * (inner ? 0.3 : 0.6));
      const s = o.scale * r.range(0.9, 1.1) * (inner ? 1.15 : 1);
      const name = C.type + (r.chance(o.alt ?? 0.5) && !CITY[C.type] ? 1 : 0);
      let at = madd(tip, d, -R.len * s * 0.6);
      if (inner) at = madd(at, C.n, -0.08);
      if (at[1] < -0.04) at = [at[0], -0.04, at[2]];
      P.shoots.push({ name, type: C.type, at, d, n: face, s, tint: vary(r, C.tint), phase, clump: ci, outer: !inner });
    }
  });
  for (let i = 0; i < o.maxTwigs; i++) {
    const S = P.shoots[r.int(P.shoots.length)];
    if (!S.outer) { i--; continue; }
    const C = P.clumps[S.clump];
    let d = norm(madd(add(mul(S.d, 0.7), mul(C.n, o.twigs)), r.dir(), 0.4));
    if (C.c[1] < 0.35) d = norm([d[0], Math.abs(d[1]) + 0.3, d[2]]);
    const at = madd(madd(S.at, S.d, RECIPES[S.type].len * S.s * r.range(0.3, 0.7)), r.dir(), 0.05);
    P.twigs.push({ ...S, name: `twig.${S.type}${r.chance(o.alt ?? 0.5) ? 1 : 0}`, at, d, n: perp(d, r.dir()), s: o.scale * r.range(0.9, 1.1), tint: vary(r, S.tint, 0.7) });
  }
}

export const blank = (H: number, wrap = 0): Plant => ({ shoots: [], twigs: [], branches: [], clumps: [], core: null, H, wrap });

export interface HedgeO { H: number; D: number; seed: number; stems?: number; /** 0 loose … 1 evenly clipped with a flat top. */ trim?: number; type: () => string; core: string; tint: V3; shoots: number; twigs: number; nu: number; nv: number }

/**
 * Clipped hedge: a rounded box with a tucked, uneven foot. Cards are placed whole and stand off the
 * surface at varied angles, so a view along the run sees leaf faces and not stretched sheets.
 */
export function clipped(P: Plant, r: Rng, o: HedgeO) {
  const L = 3, { H, D, seed } = o, trim = o.trim ?? 0, loose = 1 - trim * 0.6, rr = 0.21 - trim * 0.1, circ = D - rr, cy = H - rr, arc = rr * 1.5708;
  // Height of the lowest foliage along each side: dips reach the ground, rises show stems.
  const lift0 = o.stems ?? 0, foot = (x: number, s: number) => 0.03 + lift0 + 0.1 * clamp01(0.45 + noise([x, 0.3, s * 2], 2.2, seed * 7 + 3) * 1.8);
  // Slow swells in height and width along the run.
  const swellH = (x: number) => 1 + loose * (0.045 * Math.sin(x * 2.1 + seed * 1.7) + 0.015 * Math.sin(x * 5.3 + seed));
  const swellW = (x: number, s: number) => 1 + loose * (0.06 * Math.sin(x * 2.6 + seed + s) + 0.02 * Math.sin(x * 6.1 + s * 2));
  const half = cy + arc + circ;
  const prof = (t: number, x: number, sink: number): [V3, V3] => {
    const [p, n] = prof0(t, x, sink);
    return [[x, p[1] * swellH(x), p[2] * swellW(x, Math.sign(p[2]))], n];
  };
  const prof0 = (t: number, x: number, sink: number): [V3, V3] => {
    const s = t < 0.5 ? 1 : -1, f = foot(x, s), a = f + (t < 0.5 ? t : 1 - t) * 2 * (half - f), q = rr - sink;
    const bulge = loose * (noise([x, a, s], 2.4, seed * 9) * 0.04 + noise([x, a, s], 6, seed * 5) * 0.015);
    if (a < cy) {
      // Round the lower corner inward.
      const k = clamp01(1 - (a - f) / 0.28), tuck = 0.15 * loose * k * k;
      return [[x, a, s * (D - sink - tuck + bulge)], norm([0, -k * 0.6 + 0.1, s])];
    }
    if (a < cy + arc) { const e = (a - cy) / rr; return [[x, cy + Math.sin(e) * (q + bulge), s * (circ + Math.cos(e) * (q + bulge))], [0, Math.sin(e), s * Math.cos(e)]]; }
    return [[x, cy + q + bulge, s * Math.max(0, half - a)], UP];
  };
  P.skin = prof;
  const nx = 12, nt = 10;
  for (let j = 0; j < nt; j++) for (let i = 0; i < nx; i++) {
    const x = -L / 2 + ((i + (j % 2) * 0.5 + r.range(0.1, 0.6)) / nx) * L;
    const [p, n] = prof(((j + 0.5) / nt), x, 0.1);
    P.clumps.push({ c: p, r: 0.13, n, type: o.type(), tint: vary(r, o.tint, 0.5) });
  }
  const side = P.clumps.length;
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++)
    P.clumps.push({ c: [s * (L / 2 - 0.16), 0.14 + (i % 3) * 0.2, ((i / 3 | 0) - 1) * D * 0.5], r: 0.13, n: norm([s, 0.1, ((i / 3 | 0) - 1) * 0.4]), type: o.type(), tint: o.tint });
  P.core = { type: o.core, nu: o.nu, nv: o.nv, at: (u, w) => {
    const x = (u * 2 - 1) * (L / 2 + 0.04 + trim * 0.06), e = Math.max(0, (Math.abs(u * 2 - 1) - 0.85) / 0.15) * (1 - trim * 0.6);
    const [p] = prof(w, x, 0.11);
    const low = clamp01(1 - Math.min(w, 1 - w) * 6);
    return [x, Math.max(-0.05, p[1] * (1 - e * 0.15) - 0.04 * low), p[2] * (1 - e * 0.25) * (1 - 0.3 * low)];
  } };
  skeleton(P, r);
  // A few bare stems under the raised parts of the foot.
  for (const s of [-1, 1]) for (let x = -1.45; x < 1.4; x += lift0 ? 0.3 : 0.4) {
    const px = x + r.range(0, 0.2);
    if (foot(px, s) < 0.09) continue;
    const z = s * (D - 0.2);
    P.branches.push({ pts: [[px, -0.05, z - s * 0.03], [px + r.gauss() * 0.08, 0.3 + lift0, z + s * 0.06]], r0: 0.009, r1: 0.005, order: 2 });
  }
  const put = (ci: number, c: V3, n: V3, inner: boolean, list: Inst[], twig = false) => {
    const C = P.clumps[ci], R = RECIPES[C.type];
    // Lean outward from the surface, mostly upward.
    const along = perp(n, norm(add(r.dir(), [0, 0.9, 0])));
    const d = norm(madd(along, n, twig ? r.range(0.5, 1.0) * (1 - trim * 0.4) : inner ? 0.25 : r.range(0.35, 0.9) * (1 - trim * 0.4)));
    // Roll the card about its axis so neighbours face different ways.
    const face = rotate(perp(d, n), d, (r.chance(0.5) ? 1 : -1) * (inner ? r.range(0, 0.5) : r.range(0.2, 1.0)));
    const s = r.range(0.9, 1.1) * (inner ? 1.2 : 1) * (1 - trim * 0.2);
    const name = twig ? `twig.${CITY[C.type] ? o.core : C.type}${r.int(2)}` : C.type + (CITY[C.type] ? 0 : r.int(2));
    let at = madd(c, d, -R.len * s * (twig ? 0.2 : 0.55));
    if (at[1] < -0.03) at = [at[0], -0.03, at[2]];
    // Fresher, lighter growth along the top.
    const top = clamp01((c[1] - (H * swellH(c[0]) - 0.22)) / 0.15), T = C.tint;
    list.push({ name, type: C.type, at, d, n: face, s, tint: vary(r, [T[0] * (1 + 0.25 * top), T[1] * (1 + 0.2 * top), T[2] * (1 - 0.03 * top)], 1), phase: (ci * 0.618) % 1, clump: ci, outer: !inner });
  };
  const near = (c: V3) => { let b = 0, bd = 1e9; for (let i = 0; i < side; i++) { const q = P.clumps[i].c, d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const N = o.shoots, cols = Math.round(Math.sqrt((N * L) / (2 * half))), rows = Math.ceil(N / cols);
  // Outer layer first, then a recessed layer that fills between them.
  for (const inner of [false, true]) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (((i + j) % 3 === 0) !== inner) continue;
    const x = -L / 2 + ((i + r.next()) / cols) * L * (0.97 + trim * 0.06) + 0.045 - trim * 0.09, t = (j + r.next()) / rows;
    const [p, n] = prof(t, x, inner ? 0.1 : r.range(0.03, 0.08 - trim * 0.02));
    put(near(p), p, n, inner, P.shoots);
  }
  for (let i = side; i < P.clumps.length; i++) for (let k = 0; k < 5; k++) put(i, madd(P.clumps[i].c, r.dir(), 0.1), P.clumps[i].n, false, P.shoots);
  for (let i = 0; i < o.twigs; i++) {
    const x = r.range(-1.5, 1.5), low = i % 3 === 0, t = low ? (r.chance(0.5) ? 0.01 : 0.99) : r.next();
    const [p, n] = prof(t, x, 0.06);
    put(near(p), p, n, false, P.twigs, true);
  }
}

/** Clipped hedge: Murraya or Duranta. */
function hedge(v: number): Plant {
  const r = new Rng('hedge' + v), P = blank(0.8, 3), type = v ? 'duranta' : 'murraya';
  clipped(P, r, { H: 0.66, D: 0.38, seed: v, type: () => type, core: type, tint: [1, 1, 1], shoots: 1800, twigs: 240, nu: 8, nv: 10 });
  return P;
}

/** A free-growing bush made of lobes on separate limbs. */
function bush(P: Plant, r: Rng, at: V3, h: number, rad: number, type: string, tint: V3, n: number, cr: number, jit = 0.1) {
  const off = r.range(0, TAU), foot: V3 = [at[0], -0.08, at[2]];
  const limbs = Math.max(3, Math.round(n / 4)), tips: V3[] = [];
  for (let l = 0; l < limbs; l++) {
    const a = off + l * 2.4, e = l === 0 ? 0.1 : r.range(0.5, 1);
    const t: V3 = [at[0] + Math.cos(a) * rad * 0.5 * e, h * (l === 0 ? 0.65 : r.range(0.35, 0.55)), at[2] + Math.sin(a) * rad * 0.5 * e];
    tips.push(t);
    P.branches.push({ pts: curve(add(foot, [Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05]), t, [0, 0.1, 0], 2), r0: 0.014, r1: 0.007, order: 0 });
  }
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 1.45, q = Math.sqrt(Math.max(0, 1 - y * y)), a = off + i * 2.4 + r.gauss() * 0.2;
    const k = 1 + r.range(-jit, jit) + noise([Math.cos(a), y, Math.sin(a)], 2.2, off) * jit;
    const c: V3 = [at[0] + Math.cos(a) * q * (rad - 0.14) * k, Math.max(0.12, h * 0.4 + y * (h * 0.58 - 0.14) * k * (y < 0 ? 1.5 : 1)), at[2] + Math.sin(a) * q * (rad - 0.14) * k];
    const nn = norm([Math.cos(a) * q, y + 0.25, Math.sin(a) * q]);
    const from = tips.reduce((b, t) => (len(sub(t, c)) < len(sub(b, c)) ? t : b));
    P.branches.push({ pts: curve(from, c, [0, 0.05, 0], 1), r0: 0.006, r1: 0.003, order: 1 });
    P.clumps.push({ c, r: cr, n: nn, type, tint: vary(r, tint, 0.7) });
  }
}

/** Several overlapping lobes, so a free-growing shrub has notches in its outline. */
function lobes(P: Plant, r: Rng, type: string, tint: V3, L: [number, number, number, number][], n: number) {
  for (const [x, z, h, rad] of L) {
    const from = P.clumps.length, b0 = P.branches.length;
    bush(P, r, [x, 0, z], h, rad, type, vary(r, tint, 0.8), n, 0.17, 0.1);
    for (let i = b0; i < P.branches.length; i++) if (P.branches[i].order === 0) { const p = P.branches[i].pts; P.branches[i].pts = curve([p[0][0] * 0.3, -0.08, p[0][2] * 0.3], p[p.length - 1], [0, 0.12, 0], 3); P.branches[i].r0 = 0.018; }
    for (let i = P.clumps.length - 1; i >= from; i--) {
      const c = P.clumps[i].c;
      // Drop clumps buried in a neighbouring lobe, and open the base around the stems.
      const buried = L.some(([X, Z, H, R]) => (X !== x || Z !== z) && Math.hypot(c[0] - X, c[2] - Z) < R * 0.55 && c[1] < H * 0.75);
      if (buried || c[1] < 0.2) P.clumps.splice(i, 1);
    }
  }
}

function shrub(v: number): Plant {
  const r = new Rng('shrub' + v), P = blank(1.0);
  if (v === 0) {
    bush(P, r, [0, 0, 0], 0.9, 0.6, 'murraya', [1.05, 1.03, 1], 44, 0.17, 0.05);
    foliate(P, r, { per: 24, lift: 0.5, spread: 0.4, scale: 1, twigs: 0.5, maxTwigs: 200 });
  } else if (v === 1) {
    lobes(P, r, 'phyl', [1, 1, 1], [[0.05, 0.05, 0.98, 0.42], [-0.3, -0.12, 0.72, 0.36], [0.3, -0.15, 0.8, 0.36], [0.05, 0.3, 0.75, 0.36]], 18);
    foliate(P, r, { per: 1000 / P.clumps.length, lift: 0.6, spread: 0.3, scale: 1.05, twigs: 0.6, maxTwigs: 220 });
  } else {
    lobes(P, r, 'ixora', [1, 1, 1], [[-0.08, 0.05, 1.0, 0.42], [0.28, -0.1, 0.82, 0.38], [-0.3, -0.15, 0.7, 0.36], [0.1, 0.3, 0.78, 0.36]], 18);
    foliate(P, r, { per: 960 / P.clumps.length, lift: 0.5, spread: 0.7, scale: 1, twigs: 0.5, alt: 0.4, maxTwigs: 180 });
  }
  const type = P.clumps[0].type, k = v ? 0.34 : 0.42;
  P.core = { type, nu: 10, nv: 5, at: (u, w) => { const a = u * TAU, e = -0.9 + w * 2.47, q = Math.cos(e) * k; return [Math.cos(a) * q, Math.max(v ? 0.22 : 0.05, (v ? 0.42 : 0.36) + Math.sin(e) * (v ? 0.26 : 0.32)), Math.sin(a) * q]; } };
  return P;
}

/** Continuous bed: overlapping bushes merge into one lumpy mass, lower at the front. */
function bed(v: number): Plant {
  const r = new Rng('bed' + v), P = blank(0.9, 4);
  const main = ['phyl', 'murraya', 'phyl'][v];
  const bushes: { x: number; z: number; h: number; rad: number; type: string; tint: V3 }[] = [];
  ([[-0.42, 6, 0.56], [0.4, 6, 0.74]] as [number, number, number][]).forEach(([z, n, h], j) => {
    for (let i = 0; i < n; i++) {
      let type = main, tint: V3 = [1, 1, 1];
      if (v === 0) tint = r.pick<V3>([[1, 1, 1], [1.08, 1.06, 0.98], [0.93, 0.97, 1.02]]);
      if (v === 1 && j === 0 && i >= 1 && i <= 3) type = 'duranta';
      if (v === 1 && j === 1 && i === 4) type = 'boug';
      if (v === 2 && j === 1) type = i === 2 ? 'ixora' : 'murraya';
      bushes.push({ x: -2 + ((i + (j ? 0.25 : 0.75)) / n) * 4 + r.gauss() * 0.06, z: z + r.gauss() * 0.07, h: h * r.range(0.85, 1.1), rad: 0.66, type, tint });
    }
  });
  const top = (x: number, z: number): [number, typeof bushes[0]] => {
    let best = 0, who = bushes[0];
    for (const b of bushes) for (const o of [-4, 0, 4]) {
      const d = Math.hypot(x - b.x - o, (z - b.z) * 1.25) / b.rad;
      const y = d < 1 ? b.h * Math.sqrt(1 - d * d) : 0;
      if (y > best) { best = y; who = b; }
    }
    return [best, who];
  };
  for (const b of bushes) {
    const foot: V3 = [b.x, -0.08, b.z * 0.8];
    for (let l = 0; l < 2; l++) P.branches.push({ pts: curve(foot, [b.x + r.gauss() * 0.2, b.h * 0.6, b.z + r.gauss() * 0.2], [0, 0.08, 0], 2), r0: 0.014, r1: 0.006, order: 0 });
  }
  const sp = 0.27;
  for (let x = -2; x < 2; x += sp) for (let z = -1.1; z <= 1.1; z += sp) {
    const px = x + r.range(0, sp), pz = z + r.range(-0.1, 0.1), [y, b] = top(px, pz);
    if (y < 0.26) continue;
    const e = 0.1, n = norm([top(px - e, pz)[0] - top(px + e, pz)[0], 2 * e, top(px, pz - e)[0] - top(px, pz + e)[0]]);
    const c = madd([px, y, pz], n, -0.13);
    P.clumps.push({ c, r: 0.17, n, type: b.type, tint: vary(r, b.tint, 0.6) });
    if (r.chance(0.3)) P.branches.push({ pts: curve([b.x, b.h * 0.4, b.z], c, [0, 0.05, 0], 1), r0: 0.006, r1: 0.003, order: 1 });
  }
  // Skirt down to the soil on both long sides.
  for (const s of [-1, 1]) for (let x = -2; x < 2; x += 0.22) {
    const px = x + r.range(0, 0.22); let z = 1.3;
    while (Math.abs(z) > 0.2 && top(px, s * z)[0] < 0.3) z -= 0.03;
    const b = top(px, s * z)[1], lift = clamp01(0.5 + noise([px, 0, s * 3], 2.5, v * 4) * 1.5);
    P.clumps.push({ c: [px, 0.08 + lift * 0.1, s * (z - 0.06 - lift * 0.14)], r: 0.15, n: norm([r.gauss() * 0.3, 0.3, s]), type: b.type, tint: vary(r, b.tint, 0.6) });
    if (lift > 0.8) P.branches.push({ pts: [[px, -0.05, s * (z - 0.28)], [px + r.gauss() * 0.08, 0.3, s * (z - 0.2)]], r0: 0.009, r1: 0.005, order: 2 });
  }
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) P.clumps.push({ c: [s * 1.95, 0.14 + (i % 3) * 0.17, -0.6 + ((i / 3) | 0) * 0.4], r: 0.17, n: norm([s, 0.2, 0]), type: main, tint: [1, 1, 1] });
  P.core = { type: main, nu: 14, nv: 8, at: (u, w) => {
    const x = (u * 2 - 1) * 2.12, z = (w * 2 - 1) * 0.74, e = clamp01((2.12 - Math.abs(x)) / 0.3);
    const edge = clamp01((0.74 - Math.abs(z)) / 0.2);
    return [x, Math.max(-0.04, (Math.max(0.42, top(x, z)[0]) - 0.14) * edge * (0.6 + 0.4 * e)), z];
  } };
  const per = Math.max(4, 1600 / P.clumps.length);
  foliate(P, r, { per, lift: v === 0 ? 0.55 : 0.5, spread: 0.4, scale: 1.05, twigs: 0.6, alt: 0.5, maxTwigs: 260 });
  return P;
}

// --- baked visibility --------------------------------------------------------
export class Field {
  o: V3; n: [number, number, number]; c = 0.06; g: Float32Array; vis: Float32Array; bn: Float32Array;
  constructor(P: Plant) {
    const pad = P.wrap ? 0.8 : 0.3, lo: V3 = [1e9, -0.06, 1e9], hi: V3 = [-1e9, 0, -1e9];
    for (const at of [...P.shoots.map((s) => s.at), ...(P.occ ?? []).map((o) => o[0])]) for (const a of [0, 1, 2]) { lo[a] = Math.min(lo[a], at[a] - (a === 1 ? 0 : a === 0 ? pad + 0.3 : 0.5)); hi[a] = Math.max(hi[a], at[a] + (a === 0 ? pad + 0.3 : 0.5)); }
    this.o = lo; this.n = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / this.c)) as [number, number, number];
    const N = this.n[0] * this.n[1] * this.n[2];
    this.g = new Float32Array(N); this.vis = new Float32Array(N).fill(-1); this.bn = new Float32Array(N * 3);
    for (const [p, a] of P.occ ?? []) this.splat(p, a);
    for (const s of [...P.shoots, ...P.twigs]) {
      const rt = cross(s.d, s.n);
      for (const l of grow(s.name).leaves) {
        const q = madd(l.at, l.d, l.L * 0.5);
        const p = madd(madd(madd(s.at, rt, q[0] * s.s), s.d, q[1] * s.s), s.n, q[2] * s.s);
        const a = (l.L * s.s) ** 2 * 0.45 / (this.c * this.c);
        this.splat(p, a);
        // Neighbouring segments continue the run.
        if (P.wrap && Math.abs(p[0]) > P.wrap / 2 - 1) this.splat([p[0] - Math.sign(p[0]) * P.wrap, p[1], p[2]], a);
      }
    }
  }
  idx(i: number, j: number, k: number) { return i + this.n[0] * (j + this.n[1] * k); }
  splat(p: V3, a: number) {
    const i = Math.floor((p[0] - this.o[0]) / this.c), j = Math.floor((p[1] - this.o[1]) / this.c), k = Math.floor((p[2] - this.o[2]) / this.c);
    if (i >= 0 && j >= 0 && k >= 0 && i < this.n[0] && j < this.n[1] && k < this.n[2]) this.g[this.idx(i, j, k)] += a;
  }
  static dirs: V3[] = Array.from({ length: 40 }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / 40, q = Math.sqrt(1 - y * y); return [Math.cos(i * 2.4) * q, y, Math.sin(i * 2.4) * q] as V3; });
  cellAt(i: number, j: number, k: number) {
    const key = this.idx(i, j, k);
    if (this.vis[key] >= 0) return key;
    let sum = 0, ws = 0; const b: V3 = [0, 0, 0];
    for (const d of Field.dirs) {
      let acc = this.g[key] * 0.3;
      for (let s = 1; s < 16; s++) {
        const x = Math.floor(i + 0.5 + d[0] * s), y = Math.floor(j + 0.5 + d[1] * s), z = Math.floor(k + 0.5 + d[2] * s);
        if (y < 0) { acc += 3; break; }
        if (x < 0 || z < 0 || x >= this.n[0] || y >= this.n[1] || z >= this.n[2]) break;
        acc += this.g[this.idx(x, y, z)];
        if (acc > 8) break;
      }
      const t = Math.exp(-acc * 0.3), w = d[1] > 0 ? 0.6 + d[1] : 0.25;
      sum += t * w; ws += w;
      b[0] += d[0] * t; b[1] += d[1] * t; b[2] += d[2] * t;
    }
    this.vis[key] = sum / ws;
    const nb = norm(b); this.bn.set(nb, key * 3);
    return key;
  }
  sample(p: V3): [number, V3] {
    const f = [0, 1, 2].map((a) => Math.max(0, Math.min(this.n[a] - 1.001, (p[a] - this.o[a]) / this.c - 0.5)));
    const [i, j, k] = f.map(Math.floor), [x, y, z] = [f[0] - i, f[1] - j, f[2] - k];
    let v = 0; const n: V3 = [0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = (c >> 1) & 1, d = c >> 2, w = (a ? x : 1 - x) * (b ? y : 1 - y) * (d ? z : 1 - z);
      const key = this.cellAt(i + a, j + b, k + d);
      v += this.vis[key] * w;
      for (let e = 0; e < 3; e++) n[e] += this.bn[key * 3 + e] * w;
    }
    return [v, norm(n)];
  }
}

// --- meshing -----------------------------------------------------------------
/**
 * Geometry of a flower head, shared by both tiers. Ixora: a shallow dome `size` across with `pieces` sides.
 * `loose`: `pieces` separate groups of bougainvillea bracts, of varied size and with gaps between them.
 */
export function flowerHead(q: AtlasCell, c: V3, up: V3, size: number, pieces: number, spin: number, loose: boolean, vert: (p: V3, n: V3, s: number, t: number) => number, tri: (a: number, b: number, c: number) => void) {
  const a0 = rotate(perp(up, [0.8, 0.1, 0.5]), up, spin), jit = (i: number) => Math.sin(spin * 12.9898 + i * 78.233);
  if (!loose) {
    // Two rings keep the dome round. The florets fill the inner 0.42 of the cell.
    const R = (size / 2) * (0.49 / 0.42), A = a0, B = cross(up, A), k = 0.49;
    const top = vert(madd(c, up, R * 0.3), up, 0.5, 0.5), mid: number[] = [], rim: number[] = [];
    for (let i = 0; i < pieces; i++) {
      const a = (i / pieces) * TAU, ca = Math.cos(a), sa = Math.sin(a), o = add(mul(A, ca), mul(B, sa));
      if (pieces > 5) mid.push(vert(madd(madd(c, o, R * 0.5), up, R * 0.2), norm(madd(up, o, 0.35)), 0.5 + ca * k * 0.5, 0.5 + sa * k * 0.5));
      rim.push(vert(madd(madd(c, o, R), up, -R * 0.2), norm(madd(up, o, 0.8)), 0.5 + ca * k, 0.5 + sa * k));
    }
    for (let i = 0; i < pieces; i++) {
      const j = (i + 1) % pieces;
      if (!mid.length) { tri(top, rim[i], rim[j]); continue; }
      tri(top, mid[i], mid[j]); tri(mid[i], rim[i], rim[j]); tri(mid[i], rim[j], mid[j]);
    }
    return;
  }
  const O = q.outline!, x0 = Math.min(...O.map((p) => p[0])), x1 = Math.max(...O.map((p) => p[0])), y0 = O[0][1], y1 = O[2][1];
  for (let i = 0; i < pieces; i++) {
    const ring = rotate(a0, up, (i / pieces) * TAU + jit(i) * 0.6);
    const n = norm(madd(up, ring, 0.55 + jit(i + 9) * 0.3));
    const at = madd(madd(c, ring, pieces > 1 ? size * (0.36 + jit(i + 3) * 0.12) : 0), up, size * jit(i + 11) * 0.08);
    const w = size * 0.4 * (1 + jit(i + 5) * 0.3);
    const A = rotate(perp(n, ring), n, spin + i), B = cross(n, A), h = w * (((y1 - y0) * q.sizeM[1]) / ((x1 - x0) * q.sizeM[0]));
    const V = (s: number, t: number, z: number) => vert(madd(madd(madd(at, A, s * w), B, t * h), n, z * w), norm(madd(madd(madd(n, A, s * 0.5), B, t * 0.5), up, 0.5)), s > 0 ? x1 : x0, t > 0 ? y1 : y0);
    // A quad folded along its diagonal.
    const id = [V(-1, -1, 0.1), V(1, -1, -0.25), V(1, 1, 0.1), V(-1, 1, -0.25)];
    tri(id[0], id[1], id[2]); tri(id[0], id[2], id[3]);
  }
}

export class Mesher {
  gs = [new GeoBuilder(), new GeoBuilder()];
  raws: number[][] = [[], []];
  g = this.gs[0];
  raw = this.raws[0];
  use(n: string) { const i = second.has(n) ? 1 : 0; this.g = this.gs[i]; this.raw = this.raws[i]; return cell(n); }
  constructor(public P: Plant, public F: Field) {}
  vert(p: V3, own: V3, k: number, u: number, v: number, tint: V3, phase: number, reach: number, lift: V3 = p) {
    const [vis, bn] = this.F.sample(lift);
    const n = norm(add(mix(bn, own, k), [0, 0.15, 0]));
    const ao = 1; this.raw.push(vis);
    const s: Surf = { tint, ao, bend: clamp01(p[1] / this.P.H), phase, flutter: reach * 0.5, osc: reach * 0.8 };
    return this.g.vert(p, n, u, v, s);
  }
  /** Card in the source shoot's frame. mode 0: domed 6-gon, 1: folded quad, 2: flat quad. */
  card(name: string, at: V3, d: V3, n: V3, s: number, tint: V3, phase: number, mode: number, o: { dome?: number; arch?: number; mirror?: boolean; k?: number; probe?: V3 } = {}) {
    const c = this.use(name), O = c.outline!, [u0, v0, u1, v1] = c.rect, w = c.sizeM[0] * s, h = c.sizeM[1] * s;
    const rt = cross(d, n), m = o.mirror ? -1 : 1, dome = (o.dome ?? 0.12) * w, arch = (o.arch ?? 0.1) * h;
    const t0 = O[0][1], t1 = O[2][1], tm = O[1][1];
    // Lift a card whole when it sinks too deep; clamping corners would smear its leaves.
    const low = Math.min(...O.map(([a, b]) => at[1] + rt[1] * (a - c.pivot[0]) * w * m + d[1] * (b - c.pivot[1]) * h));
    if (low < -0.25) at = [at[0], at[1] - 0.25 - low, at[2]];
    const V = (a: number, b: number, up = 0) => {
      const x = (a - c.pivot[0]) * w * m, y = (b - c.pivot[1]) * h, f = (b - t0) / (t1 - t0);
      const p = madd(madd(madd(at, rt, x), d, y), n, up - arch * (f - 0.4) ** 2 * 2);
      const own = norm(madd(madd(n, rt, ((a - 0.5) * m) * 1.2), d, (f - 0.5) * 0.8));
      return this.vert(p, own, o.k ?? 0.45, u0 + (u1 - u0) * a, v0 + (v1 - v0) * b, tint, phase, clamp01(f), o.probe ? mix(p, o.probe, 0.5) : p);
    };
    const tri = (a: number, b: number, c2: number) => (m > 0 ? this.g.tri(a, b, c2) : this.g.tri(a, c2, b));
    if (mode === 0) {
      const ids = O.map(([a, b]) => V(a, b)), mid = V((O[1][0] + O[4][0]) / 2, tm, dome);
      for (let i = 0; i < 6; i++) tri(mid, ids[i], ids[(i + 1) % 6]);
      return;
    }
    const R = Math.max(O[0][0], O[1][0], O[2][0]), L = Math.min(O[3][0], O[4][0], O[5][0]);
    if (mode === 1) {
      const M = (L + R) / 2, q = [V(L, t0), V(M, t0, dome), V(R, t0), V(L, t1), V(M, t1, dome), V(R, t1)];
      tri(q[0], q[1], q[4]); tri(q[0], q[4], q[3]); tri(q[1], q[2], q[5]); tri(q[1], q[5], q[4]);
    } else {
      const q = [V(L, t0), V(R, t0), V(R, t1), V(L, t1)];
      tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]);
    }
  }
  /** Flower head at the tip of a shoot. Ixora: one shallow dome of florets. `loose`: separate groups of bracts. */
  head(name: string, c: V3, up: V3, size: number, tint: V3, phase: number, pieces = 5, spin = 0, loose = false) {
    const q = this.use(name), [u0, v0, u1, v1] = q.rect;
    // Walk out to the surface of the foliage and seat the head just inside it.
    const far = this.F.sample(madd(c, up, 0.3))[0];
    let out = 0;
    while (out < 0.12 && this.F.sample(madd(c, up, out))[0] < far * 0.7) out += 0.03;
    c = madd(c, up, out - (loose ? 0.01 : 0.04));
    const probe = madd(c, up, 0.06);
    flowerHead(q, c, up, size, pieces, spin, loose, (p, n, s, t) => this.vert(p, n, 0.5, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, tint, phase, 0.8, probe), (a, b, d) => this.g.tri(a, b, d));
  }
  branch(b: Branch) {
    const [u0, v0, u1, v1] = this.use('stem').rect, base = this.g.count, sides = 3;
    b.pts.forEach((p, i) => {
      const f = i / (b.pts.length - 1), t = norm(sub(b.pts[Math.min(i + 1, b.pts.length - 1)], b.pts[Math.max(i - 1, 0)]));
      const a = norm(cross(t, [0.31, 0.2, 0.93])), c = cross(t, a), r = b.r0 + (b.r1 - b.r0) * f;
      const ao = 0.35 + 0.6 * clamp01(this.F.sample(p)[0] * 2);
      for (let k = 0; k <= sides; k++) {
        const d = add(mul(a, Math.cos((k / sides) * TAU)), mul(c, Math.sin((k / sides) * TAU)));
        this.raw.push(-1);
        this.g.vert(madd(p, d, r), d, u0 + (u1 - u0) * (k / sides), v0 + (v1 - v0) * f, { tint: b.col ?? [0.36, 0.29, 0.22], ao, bend: clamp01(p[1] / this.P.H), phase: 0, flutter: 0, osc: 0 });
      }
      if (i) for (let k = 0; k < sides; k++) { const q = base + (i - 1) * 4 + k; this.g.quad(q, q + 1, q + 5, q + 4); }
    });
  }
  core(step: number, tint: V3) {
    const C = this.P.core!, cc = this.use('core.' + C.type), [u0, v0, u1, v1] = cc.rect, e = 0.06;
    const nu = Math.ceil(C.nu / step), nv = Math.ceil(C.nv / step);
    // Each quad takes a window of the core patch at true leaf scale.
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const p0 = C.at(i / nu, j / nv);
      const su = Math.min(1, len(sub(C.at((i + 1) / nu, j / nv), p0)) / cc.sizeM[0]), sv = Math.min(1, len(sub(C.at(i / nu, (j + 1) / nv), p0)) / cc.sizeM[1]);
      const ox = (((i * 7 + j * 3) % 5) / 4) * (1 - su), oy = (((i * 3 + j * 5) % 5) / 4) * (1 - sv);
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
        const p = C.at((i + a) / nu, (j + b) / nv);
        const s = e + (1 - 2 * e) * (ox + a * su), t = e + (1 - 2 * e) * (oy + b * sv);
        return this.vert(p, UP, 0, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, tint, 0, 0);
      });
      this.g.quad(q[0], q[1], q[2], q[3]);
    }
  }
}

/** Greedy grouping of shoots into clusters for coarser levels. */
export function cluster(S: Inst[], k: number): Inst[][] {
  const ctr = (s: Inst) => madd(s.at, s.d, RECIPES[s.type].len * s.s * 0.55);
  const pts = S.map(ctr), seeds: number[] = [0], dist = pts.map((p) => len(sub(p, pts[0])));
  while (seeds.length < Math.min(k, S.length)) {
    let b = 0; for (let i = 1; i < pts.length; i++) if (dist[i] > dist[b]) b = i;
    seeds.push(b); for (let i = 0; i < pts.length; i++) dist[i] = Math.min(dist[i], len(sub(pts[i], pts[b])));
  }
  const G: Inst[][] = seeds.map(() => []);
  pts.forEach((p, i) => { let b = 0, bd = 1e9; seeds.forEach((s, j) => { const d = len(sub(p, pts[s])) + (S[s].type === S[i].type ? 0 : 0.3); if (d < bd) { bd = d; b = j; } }); G[b].push(S[i]); });
  return G.filter((g) => g.length);
}

function mesh(P: Plant, F: Field, lod: number, budget: [number, number]): PlantLod {
  const M = new Mesher(P, F), r = new Rng('mesh' + lod);
  const coreT: V3 = [0.9, 0.9, 0.9];
  if (lod === 0) {
    M.core(1, coreT);
    P.branches.forEach((b, i) => { if (b.order === 2 || b.order === 0 || (!P.wrap && i % 3 === 0)) M.branch(b); });
    // Many small cards at varied angles; a third of the outer ones are folded.
    P.shoots.forEach((s, i) => {
      M.card(s.name, s.at, s.d, s.n, s.s, s.tint, s.phase, s.outer && i % 3 === 0 ? 1 : 2, { mirror: r.chance(0.5), dome: 0.14, arch: 0.1, k: 0.35 });
    });
    for (const s of P.twigs) M.card(s.name, s.at, s.d, s.n, s.s, s.tint, s.phase, 2, { mirror: r.chance(0.5), arch: 0, k: 0.25 });
  } else {
    M.core(lod === 1 ? 1.5 : 2.5, mul(P.clumps[0].tint, 0.9));
    const groups = cluster(P.shoots, budget[lod - 1]);
    for (const G of groups) {
      const type = G[0].type, name = `lod-cluster.${type}0`;
      let c: V3 = [0, 0, 0], n: V3 = [0, 0, 0], t: V3 = [0, 0, 0];
      const cs = G.map((s) => madd(s.at, s.d, RECIPES[s.type].len * s.s * 0.55));
      G.forEach((s, i) => { c = add(c, cs[i]); n = add(n, P.clumps[s.clump].n); t = add(t, s.tint); });
      c = mul(c, 1 / G.length); t = mul(t, 1 / G.length); n = norm(n);
      const ext = Math.sqrt(cs.reduce((a, p) => a + len(sub(p, c)) ** 2, 0) / G.length);
      const size = Math.min(lod === 1 ? 0.85 : 1.15, (lod === 1 ? 0.5 : 0.65) + ext * 2.4);
      const sc = size / cell(name).sizeM[0];
      const face = norm(madd(n, r.dir(), 0.35));
      const d = perp(face, add(UP, mul(r.dir(), 0.8)));
      const probe = madd(c, n, 0.12);
      M.card(name, c, d, face, sc, t, G[0].phase, lod === 1 ? 1 : 2, { mirror: r.chance(0.5), dome: 0.12, arch: 0.1, probe, k: 0.2 });
      // A second, steeper card keeps depth at grazing angles.
      const f2 = norm(rotate(face, d, r.chance(0.5) ? 1.0 : -1.0));
      M.card(name, madd(c, n, -0.03), d, f2, sc * 0.85, t, G[0].phase, 2, { mirror: r.chance(0.5), arch: 0, probe, k: 0.2 });
    }
  }
  const g = M.g.finish();
  // Spread each model's visibility so outer leaves sit near 0.9 and the interior near 0.3.
  const sorted = M.raw.filter((v) => v >= 0).sort((a, b) => a - b), q = (f: number) => sorted[Math.floor(f * (sorted.length - 1))];
  const lo = q(0.1), hi = q(0.85);
  M.raw.forEach((v, i) => {
    if (v < 0) return;
    const t = clamp01((v - lo) / Math.max(1e-3, hi - lo)), ao = 0.55 + 0.45 * Math.pow(t, 0.8);
    g.tint[i * 4 + 3] = Math.round(ao * 255);
    // Low planting casts no shadow at medium, so part of the occlusion also darkens the albedo.
    const k = 0.8 + 0.32 * t;
    for (let c = 0; c < 3; c++) g.tint[i * 4 + c] = Math.min(255, Math.round(g.tint[i * 4 + c] * k));
  });
  return { parts: [{ atlas: ATLAS, geometry: g }] };
}

export const meanAo = (l: PlantLod) => { const t = l.parts[0].geometry.tint; let s = 0; for (let i = 3; i < t.length; i += 4) s += t[i]; return s / (t.length / 4); };

const DEFS: [SpeciesId, (v: number) => Plant, [number, number], number][] = [
  ['hero-hedge', hedge, [200, 80], 0.008], ['hero-bed', bed, [230, 100], 0.02], ['hero-shrub', shrub, [100, 40], 0.02],
];

export default async function main([root = 'public/__cursor/assets/vegetation']: string[]) {
  man = JSON.parse(readFileSync(`${root}/atlas/${ATLAS}.json`, 'utf8'));
  mkdirSync(`${root}/models`, { recursive: true });
  const report: Record<string, unknown[]> = {};
  for (const [id, make, budget, sway] of DEFS) {
    const info = SPECIES[id]; report[id] = [];
    for (let v = 0; v < info.variants; v++) {
      const t = performance.now(), P = make(v), F = new Field(P);
      let lods = [0, 1, 2].map((l) => mesh(P, F, l, budget)) as [PlantLod, PlantLod, PlantLod];
      const b = boundsOf(lods[0]), lin = info.length > 0;
      const cl = (x: number, n: number) => Math.max(n * 0.92, Math.min(n * 1.1, x)) / x;
      const ex = b.max[0] - b.min[0], ez = b.max[2] - b.min[2];
      const ky = cl(b.max[1], info.height), kx = lin ? 1 : cl((ex + ez) / 2, info.crown), kz = lin ? cl(ez, info.crown) : kx;
      const a0 = meanAo(lods[0]);
      lods.forEach((l, i) => {
        const g = l.parts[0].geometry, k = i ? a0 / meanAo(l) : 1;
        for (let q = 0; q < g.position.length; q += 3) { g.position[q] *= kx; g.position[q + 1] *= ky; g.position[q + 2] *= kz; }
        if (i) for (let q = 3; q < g.tint.length; q += 4) g.tint[q] = Math.min(255, Math.round(g.tint[q] * k));
      });
      const fit = fitArea(root, lods, thinnable, lin); lods = fit.lods;
      const m = makeModel(id, v, lods, { sway, branchSway: sway * 0.7, clearHeight: 0 });
      if (lin) m.crown = m.max[2] - m.min[2];
      weather(m, id + v);
      const bin = await packHero(m);
      writeFileSync(`${root}/models/${id}-${v}.bin`, bin);
      const leaves = [...P.shoots, ...P.twigs].reduce((a, s) => a + grow(s.name).leaves.length, 0);
      const row = { variant: v, tris: lods.map(triCount), leafArea: leafRatio(root, lods, m.min, m.max), dropped: fit.dropped, sourceLeaves: leaves, sourceShoots: P.shoots.length, branches: P.branches.length, bakeMs: Math.round(performance.now() - t), bytes: bin.length, height: +m.height.toFixed(2), crown: +m.crown.toFixed(2) };
      report[id].push(row);
      console.log(id, JSON.stringify(row), 'raw', b.max[1].toFixed(2), ex.toFixed(2), ez.toFixed(2), 'ao', (a0 / 255).toFixed(2));
    }
  }
  writeFileSync('.cache/hero/models.json', JSON.stringify(report));
}
