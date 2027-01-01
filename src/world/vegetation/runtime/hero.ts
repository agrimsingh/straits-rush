/** LOD distances, budgets and shading controls for authored hero planting. Pure. */
import { SPECIES, SPECIES_IDS, isSpecies, type PlantKind, type SpeciesId } from '../core/catalog';
import type { AtlasManifest } from '../core/model';

export const isHero = (id: string) => isSpecies(id) && SPECIES[id].family === 'hero';
export const isHeroAtlas = (id: string) => id.startsWith('hero');

/** Vertex code for hero parts: 32 + (4 for understory) + level. */
export const HERO_CODE = 32;
/** Fade-state value of the fourth mesh level; 3 stays the impostor. */
export const LOD3 = 4;
export const stateOf = (l: number) => (l === 3 ? LOD3 : l);
export const levelOf = (s: number) => (s === LOD3 ? 3 : s);

/** Low, medium, high, ultra, cinematic; mirrors `lodReach` in src/perf/budgets.json. */
export const TIER_SCALE = [0.7, 1, 1.4, 1.8, 2.4];

/** End of each mesh level in metres from the camera to the crown surface. */
export function heroRanges(kind: PlantKind, levels: number, tier: number, size = 0): number[] {
  const four = levels >= 4;
  const r = kind === 'tree' ? (four ? [30, 55, 110, 220] : [30, 55, 160])
    : kind === 'palm' ? (four ? [30, 55, 100, 200] : [30, 55, 150])
    : kind === 'groundcover' ? (four ? [12, 25, 40, 60] : [12, 25, 50])
    : (four ? [20, 45, 80, 120] : [20, 45, 90]);
  // `size` (metres) is given for rebuilt city plants: smaller ones change level sooner.
  const tall = kind === 'tree' || kind === 'palm';
  const k = !size || kind === 'groundcover' ? 1 : tall ? Math.min(1, Math.max(0.7, 0.45 + size / 30)) : Math.min(1, Math.max(0.75, 0.6 + size / 4));
  return r.map((d, i) => d * TIER_SCALE[tier] * (tall && i === r.length - 1 ? Math.max(k, 0.85) : k));
}

/** One pool shared by old and rebuilt plants. `total` includes grass and impostors. */
export interface HeroBudget { lod0: number; total: number; nearest: number; fineCasters: number; shadowTris: number; draws?: number }
export const HERO_BUDGET: HeroBudget[] = [
  { lod0: 0, total: 375e3, nearest: 0, fineCasters: 0, shadowTris: 0 },
  { lod0: 450e3, total: 750e3, nearest: 4, fineCasters: 3, shadowTris: 70e3 },
  { lod0: 788e3, total: 1313e3, nearest: 8, fineCasters: 8, shadowTris: 160e3 },
  { lod0: 1125e3, total: 1875e3, nearest: 10, fineCasters: 12, shadowTris: 240e3 },
  { lod0: 1575e3, total: 2625e3, nearest: 14, fineCasters: 20, shadowTris: 360e3 },
];

/**
 * What the renderer spends on ultra. Its richer models already cost more per plant, and
 * stacking the full reach on top overruns the GPU allowance. Other tiers are untouched.
 * `reach` is the share of the extra reach (TIER_SCALE - 1) kept per level; `pool` scales the triangles.
 */
const WORK: Record<number, { tall: number[]; low: number[]; pool: number; nearest: number }> = {
  3: { tall: [0.4, 0.6, 0.6, 0.75], low: [0.3, 0.45, 0.55, 0.7], pool: 0.85, nearest: 8 },
};

export const WORK_BUDGET: HeroBudget[] = HERO_BUDGET.map((b, t) => {
  const w = WORK[t];
  return w ? { ...b, lod0: Math.round(b.lod0 * w.pool), total: Math.round(b.total * w.pool), nearest: w.nearest } : b;
});

/** Distances the renderer uses; `heroRanges` stays the authored reference. */
export function workRanges(kind: PlantKind, levels: number, tier: number, size = 0): number[] {
  const r = heroRanges(kind, levels, tier, size), w = WORK[tier];
  if (!w) return r;
  const k = kind === 'tree' || kind === 'palm' ? w.tall : w.low, s = TIER_SCALE[tier];
  const lo = workRanges(kind, levels, tier - 1, size);
  return r.map((d, i) => Math.min(d, Math.max(lo[i], (d / s) * (1 + (s - 1) * k[i === r.length - 1 ? 3 : i]))));
}

export interface HeroCandidate {
  dist: number; tris: number[]; ranges: number[]; tall: boolean; low?: boolean; cur: number;
  /** Model index, for counting draw calls. */
  key?: number;
}

/** Most of the LOD0 pool that hedges and shrubs may take. */
const LOW_SHARE = 0.3;
/** Share of the pool the coarsest levels may fill before their reach is pulled in. */
const FLOOR_SHARE = 0.35, LOW_FLOOR_SHARE = 0.14;
/** Share of the pool understory may take in total. */
const LOW_TOTAL = 0.4;
/** Lowest scales the fit may choose for [inner levels, outer reach]. */
const MIN_INNER = 0.45, MIN_OUTER_TALL = 0.5, MIN_OUTER_LOW = 0.4;

/** Scales on the hero ranges: inner and outer for trees, then for understory. */
export type HeroFit = [number, number, number, number];

function wantLevel(x: HeroCandidate, b: HeroBudget, inner: number, outer: number) {
  const n = x.tris.length, cur = x.cur;
  let l = 0;
  while (l < n && x.dist > x.ranges[l] * (l === n - 1 ? outer : Math.min(inner, outer)) * (cur < 0 ? 1 : cur > l ? 0.95 : 1.05)) l++;
  return l === 0 && b.lod0 <= 0 ? 1 : l;
}

/**
 * In dense views, pull the ranges in evenly so detail thins with distance instead of stopping at a
 * hard edge. Views that fit keep full ranges.
 */
export function fitHero(c: HeroCandidate[], b: HeroBudget, out: HeroFit = [1, 1, 1, 1]): HeroFit {
  out[0] = out[1] = out[2] = out[3] = 1;
  const cost = (low: boolean, inner: number, outer: number, floor: boolean) => {
    let t = 0;
    for (let i = 0; i < c.length; i++) {
      const x = c[i];
      if (!!x.low !== low) continue;
      const n = x.tris.length;
      if (floor) { if (x.dist <= x.ranges[n - 1] * outer) t += x.tris[n - 1]; continue; }
      const l = wantLevel(x, b, inner, outer);
      if (l < n) t += x.tris[l];
    }
    return t;
  };
  const search = (lo: number, ok: (v: number) => boolean) => {
    if (ok(1)) return 1;
    let hi = 1;
    for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
    return lo;
  };
  const wantT = cost(false, 1, 1, false), wantL = cost(true, 1, 1, false);
  if (wantT + wantL <= b.total) return out;
  const shareL = Math.min(wantL, Math.max(b.total * LOW_TOTAL, b.total - wantT));
  out[3] = search(MIN_OUTER_LOW, (v) => cost(true, 1, v, true) <= Math.max(b.total * LOW_FLOOR_SHARE, (b.total - wantT) * FLOOR_SHARE));
  out[2] = search(MIN_INNER, (v) => cost(true, v, out[3], false) <= shareL);
  const shareT = b.total - cost(true, out[2], out[3], false);
  out[1] = search(MIN_OUTER_TALL, (v) => cost(false, 1, v, true) <= b.total * FLOOR_SHARE);
  out[0] = search(MIN_INNER, (v) => cost(false, v, out[1], false) <= shareT);
  return out;
}

const FULL_FIT: HeroFit = [1, 1, 1, 1];
const seenKeys = new Set<number>();

/**
 * Choose a level per candidate, given nearest first. Returns the level index, or `tris.length` for rest.
 * Candidates that don't fit drop one level at a time.
 */
export function pickHeroLods(c: HeroCandidate[], b: HeroBudget, out: Int8Array | number[] = [], fit: HeroFit = FULL_FIT) {
  let used0 = 0, used = 0, kept = 0, low0 = 0;
  seenKeys.clear();
  const maxDraws = b.draws ?? Infinity;
  // Reserve the cheapest level for everything so near detail can't push far plants out.
  let floor = 0;
  const want = c.map((x) => {
    const n = x.tris.length, l = x.low ? wantLevel(x, b, fit[2], fit[3]) : wantLevel(x, b, fit[0], fit[1]);
    if (l < n) floor += x.tris[n - 1];
    return l;
  });
  for (let i = 0; i < c.length; i++) {
    const x = c[i], n = x.tris.length;
    let l = want[i];
    if (l >= n) { out[i] = n; continue; }
    floor -= x.tris[n - 1];
    const keep = l === 0 && x.tall && kept < b.nearest;
    if (keep) kept++;
    else {
      // Plants already at full detail hold on a little longer, so the cut doesn't flicker.
      const slack = x.cur === 0 ? 1.06 : 1;
      if (l === 0 && (used0 + x.tris[0] > b.lod0 * slack || (x.low && low0 + x.tris[0] > b.lod0 * LOW_SHARE * slack)
        || (x.key !== undefined && seenKeys.size >= maxDraws && !seenKeys.has(x.key)))) l = 1;
      while (l < n - 1 && used + x.tris[l] + floor > b.total * (x.cur >= 0 && x.cur <= l ? 1.04 : 1)) l++;
      if (l === n - 1 && used + x.tris[l] > b.total * 1.04) { out[i] = n; continue; }
    }
    if (l === 0) { used0 += x.tris[0]; if (x.low) low0 += x.tris[0]; if (x.key !== undefined) seenKeys.add(x.key); }
    used += x.tris[l];
    out[i] = l;
  }
  return out;
}

/** Split the shared pool: old plants get what they ask for up to `cap`, and never crowd out rebuilt ones. */
export function shareBudget(total: number, oldWant: number, heroWant: number, cap: number) {
  const old = Math.min(oldWant, cap);
  if (old + heroWant <= total) return old;
  return Math.min(old, Math.max(total * 0.25, (total * old) / (old + heroWant)));
}

export interface HeroLook { fill?: number; translucency?: number; normal?: number; specular?: number; wrap?: number; roughVary?: number }
/** [fill, translucency, normal, specular, wrap] multipliers from a manifest's optional `hero` block, then `roughVary` when set. */
export function heroLook(m: AtlasManifest | undefined): number[] {
  const h = ((m as (AtlasManifest & { hero?: HeroLook }) | undefined)?.hero) ?? {};
  const ok = (v: unknown): v is number => typeof v === 'number' && isFinite(v);
  const k = [h.fill, h.translucency, h.normal, h.specular, h.wrap].map((v) => (ok(v) ? Math.min(3, Math.max(0, v)) : 1));
  if (ok(h.roughVary) && h.roughVary > 0) k.push(Math.min(2, h.roughVary));
  return k;
}

/** Fullerton Road test stretch [x0, z0, x1, z1]. */
export const STRETCH = [-130, -480, 180, -160];

/** Stand-in hero species for an ordinary plant, for previews before placement exists. */
export function heroStandIn(id: SpeciesId, have: SpeciesId[], seed: number): SpeciesId | null {
  const s = SPECIES[id];
  if (s.family === 'hero' || s.family === 'palms') return null;
  const same = have.filter((h) => SPECIES[h].kind === s.kind);
  if (!same.length) return null;
  const direct = same.find((h) => SPECIES[h].fallback === id);
  if (direct && s.kind !== 'tree') return direct;
  const cost = (h: SpeciesId) => Math.abs(Math.log(SPECIES[h].height / s.height)) + Math.abs(Math.log(SPECIES[h].crown / s.crown)) + ((seed * 7 + SPECIES_IDS.indexOf(h) * 13) % 10) / 40;
  return same.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}
