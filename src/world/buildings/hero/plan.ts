// Chooses a LOD for every hero under shared triangle budgets.
import type { QualityTier } from '../../../core/quality';
import { lod0PoolK, lodAllowance } from '../../../perf/budgets';
import type { HeroEntry } from './format';

export const TIERS: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];
export type HeroKind = 'tower' | 'midrise' | 'lowrise';
export const kindOf = (e: HeroEntry): HeroKind => { const h = e.max[1] - e.ground; return h > 80 ? 'tower' : h >= 25 ? 'midrise' : 'lowrise'; };

/** Towers may hold LOD0 this much past their allowance while the pool has room. */
const STRETCH = 1.5;
/** Inside this radius LOD0 is granted even when the pool is spent, up to half again. */
const GUARANTEE = 30;
/** Metres at medium beyond which the procedural building stands in. */
const CULL: Record<HeroKind, number> = { tower: 2400, midrise: 1300, lowrise: 700 };
const REACH: Record<QualityTier, number> = { low: 0.7, medium: 1, high: 1.25, ultra: 1.6 };

export interface HeroBudget {
  tier: QualityTier;
  /** Triangles for LOD0, for LOD1, and for everything shown. */
  near: number; mid: number; total: number;
  /** Most heroes shown at once. More than this in range switches to the crowded allocation. */
  count: number;
  /** Most heroes at LOD0, which draw one by one. */
  nearCount: number;
  /** Crowded allocation: triangles and heroes for the coarsest LOD of everything in range. */
  far?: number; farCount?: number;
  /** Of those, most heroes whose coarsest LOD draws on its own. */
  soloCount?: number;
  /** Keep the single-pass allocation however many heroes are in range. */
  legacy?: boolean;
}
export function heroBudget(level = 1): HeroBudget {
  const tier = TIERS[level] ?? 'medium', near = lod0PoolK('buildings', tier) * 1000;
  // counted all around the camera, so somewhat above the in-view figures
  const k = near / 700000, c = Math.max(0.6, k);
  return { tier, near, mid: near * 0.3, total: near * 1.4, count: Math.round(96 * c), nearCount: Math.round(14 * c),
    far: near * 0.45, farCount: Math.round(320 * c), soloCount: Math.round(48 * Math.max(1, k)) };
}

export interface HeroReach {
  lim: [number, number]; cull: number; size: number;
  /** Side of a square with the building's silhouette area, and half its footprint width. */
  extent?: number; half?: number;
}
export function heroReach(e: HeroEntry, tier: QualityTier): HeroReach {
  const kind = kindOf(e), A = lodAllowance(kind, tier)!.dist;
  const size = Math.max(e.max[1] - e.ground, 0.5 * Math.max(e.max[0] - e.min[0], e.max[2] - e.min[2]));
  const h = Math.max(4, e.max[1] - e.ground), w = Math.max(4, 0.5 * (e.max[0] - e.min[0] + e.max[2] - e.min[2]));
  // broad low groups are mostly hidden behind their neighbours, so width counts only so far
  return { lim: [A[0] * (kind === 'tower' ? STRETCH : 1), A[1]], cull: (e.range ?? CULL[kind]) * REACH[tier], size, extent: Math.sqrt(h * Math.min(w, 2 * h + 30)), half: w / 2 };
}

/** Whether the coarsest LOD is expected to draw on its own instead of joining a merged cell. */
export const drawsAlone = (e: HeroEntry) => !!(e.atlas || e.baked || e.photoGlaze);

export interface Candidate {
  d: number; tris: number[]; reach: HeroReach;
  /** LOD chosen last time, -1 for none. */
  prev: number;
  /** Forced LOD. */
  force?: number;
  /** Radians between the view direction and the nearest edge of the building; absent when the view is unknown. */
  off?: number;
  /** The coarsest LOD draws on its own. */
  solo?: boolean;
}

/** Fill in where a hero lies relative to a horizontal view direction (fx, fz). */
export function placeCandidate(c: Candidate, e: HeroEntry, x: number, z: number, fx: number, fz: number) {
  const cx = (e.min[0] + e.max[0]) / 2 - x, cz = (e.min[2] + e.max[2]) / 2 - z, dc = Math.hypot(cx, cz);
  if (dc < 1) { c.off = 0; return c; }
  const r = 0.5 * Math.hypot(e.max[0] - e.min[0], e.max[2] - e.min[2]);
  c.off = Math.max(0, Math.acos(Math.max(-1, Math.min(1, (cx * fx + cz * fz) / dc))) - Math.asin(Math.min(1, r / dc)));
  return c;
}

/** Carried between plans so the allocation doesn't flip at the threshold. */
export interface PlanState { crowded: boolean }

/** LOD per candidate in input order; -1 leaves the procedural building. */
export function planLods(list: Candidate[], B: HeroBudget, state?: PlanState): number[] {
  const on = !B.legacy && B.far !== undefined && crowded(list, B, !!state?.crowded);
  if (state) state.crowded = on;
  return on ? planCrowded(list, B) : planLodsLegacy(list, B);
}

const inRange = (c: Candidate) => c.d <= c.reach.cull * (c.prev >= 0 ? 1.1 : 1);
function idealLod(c: Candidate) {
  const last = c.tris.length - 1, lim = c.reach.lim;
  let w = 0; while (w < last && c.d > lim[w] * (c.prev >= 0 && c.prev <= w ? 1.1 : 1)) w++;
  return w;
}

function crowded(list: Candidate[], B: HeroBudget, was: boolean) {
  let n = 0, mid = 0;
  for (const c of list) {
    if (c.force !== undefined || !inRange(c)) continue;
    n++; if (c.tris.length > 2 && idealLod(c) === 1) mid += c.tris[1];
  }
  const k = was ? 0.85 : 1;
  return n > B.count * k || mid > B.mid * 1.6 * k;
}

/** Single pass, nearest and largest first. */
export function planLodsLegacy(list: Candidate[], B: HeroBudget): number[] {
  const out = list.map(() => -1);
  // nearest and largest first; what is already shown gets a head start so neighbours don't trade places
  const rank = (c: Candidate) => (c.force !== undefined ? -1e9 + c.d : (c.d / (0.6 + Math.min(1, c.reach.size / 100))) * (c.prev === 0 ? 0.85 : c.prev > 0 ? 0.93 : 1));
  const order = list.map((c, i) => ({ c, i, r: rank(c) })).sort((a, b) => a.r - b.r);
  let near = 0, mid = 0, total = 0, count = 0, n0 = 0;
  for (const { c, i } of order) {
    const n = c.tris.length, last = n - 1, { lim, cull } = c.reach;
    if (c.force !== undefined) { const w = Math.min(last, Math.max(0, c.force)); out[i] = w; total += c.tris[w]; count++; if (w === 0) near += c.tris[0]; continue; }
    if (c.d > cull * (c.prev >= 0 ? 1.1 : 1) || count >= B.count) continue;
    let w = 0; while (w < last && c.d > lim[w] * (c.prev >= 0 && c.prev <= w ? 1.1 : 1)) w++;
    if (w === 0 && last > 0) {
      const t = c.tris[0], cap = c.d < GUARANTEE ? B.near * 1.5 : B.near;
      if (B.tier === 'low' || (near > 0 && near + t > cap) || n0 >= B.nearCount * (c.d < GUARANTEE ? 1.5 : 1)) w = 1;
    }
    if (w === 1 && last > 1 && mid > 0 && mid + c.tris[1] > B.mid) w = 2;
    if (total > 0 && total + c.tris[w] > B.total) {
      if (w < last && total + c.tris[last] <= B.total) w = last; else continue;
    }
    const t = c.tris[w];
    if (w === 0) { near += t; n0++; } else if (w === 1 && last > 1) mid += t;
    total += t; count++; out[i] = w;
  }
  return out;
}

const RAD = Math.PI / 180;
/** Full priority reaches well past the edge of the frame, so a hero is upgraded before it turns into view. */
const AHEAD = 65 * RAD, BEHIND = 115 * RAD, FRAME = 55 * RAD;
/** Priority left for heroes straight behind. */
const BACK = 0.4;
/** Coarsest LODs heavier than this compete in the main pool. */
const FAR_MAX = 12000;
/** Far triangles beyond `FREE` (a share of `near`) are paid for by giving up these shares of them from LOD1 and LOD0. */
const FREE = 0.12, PAY_MID = 0.2, PAY_NEAR = 0.5;
/** Share of the LOD1 pool that LOD0 leaves free. */
const KEEP_MID = 0.5;

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How much a hero's direction counts: 1 ahead and close by, down to `back` behind. */
export function viewWeight(c: Candidate, back = BACK) {
  if (c.off === undefined) return 1;
  return 1 - (1 - back) * smooth(AHEAD, BEHIND, c.off) * smooth(60, 160, c.d);
}

/** Projected size on screen, as an angle in radians. */
export function screenSize(c: Candidate) {
  const ext = c.reach.extent ?? c.reach.size;
  return ext / (c.d + (c.reach.half ?? ext / 3) + 20);
}

interface Slot { c: Candidate; i: number; w: number; last: number; base: number; s: number }

/**
 * For more heroes than the single pass can hold. Every hero in range first gets its coarsest LOD from a pool of its own,
 * whatever the view direction, so turning never adds or removes a building. Finer LODs then go to what is largest on screen.
 */
function planCrowded(list: Candidate[], B: HeroBudget): number[] {
  const out = list.map(() => -1);
  let near = 0, mid = 0, total = 0, n0 = 0, count = 0;
  const slots: Slot[] = [], heavy: Slot[] = [];
  list.forEach((c, i) => {
    const last = c.tris.length - 1;
    if (c.force !== undefined) { const w = Math.min(last, Math.max(0, c.force)); out[i] = w; total += c.tris[w]; count++; if (w === 0) near += c.tris[0]; return; }
    if (!inRange(c)) return;
    const q: Slot = { c, i, w: idealLod(c), last, base: c.tris[last], s: screenSize(c) };
    (last >= 2 && q.base <= FAR_MAX ? slots : heavy).push(q);
  });

  // presence
  const farCap = B.far!, farCount = B.farCount ?? B.count, soloCap = B.soloCount ?? B.count;
  let far = 0, nf = 0, solo = 0;
  const keep = (q: Slot) => q.s * (q.c.prev >= 0 ? 1.35 : 1) * (q.c.d < 150 ? 4 : 1) / Math.max(0.5, Math.min(3, q.base / 1500)) ** 0.25;
  const kept: Slot[] = [];
  for (const { q } of slots.map((q) => ({ q, r: keep(q) })).sort((a, b) => b.r - a.r)) {
    if (nf >= farCount) break;
    if (q.c.solo && solo >= soloCap) continue;
    if (far > 0 && far + q.base > farCap) continue;
    far += q.base; nf++; if (q.c.solo) solo++;
    out[q.i] = q.last; kept.push(q);
  }
  total += far;

  // the far heroes beyond what the single pass used to show are paid for out of the finer pools
  const owed = Math.max(0, far - B.near * FREE);
  const nearCap = B.near - owed * PAY_NEAR, midCap = Math.max(B.mid * 0.6, B.mid - owed * PAY_MID);

  // heroes without a cheap coarsest LOD take their place as before
  const old = (c: Candidate) => (c.d / (0.6 + Math.min(1, c.reach.size / 100))) * (c.prev === 0 ? 0.85 : c.prev > 0 ? 0.93 : 1);
  for (const q of heavy.sort((a, b) => old(a.c) - old(b.c))) {
    if (count >= B.count || (total > 0 && total + q.base > B.total)) continue;
    out[q.i] = q.last; total += q.base; count++;
    if (q.last === 0) { near += q.base; n0++; }
    kept.push(q);
  }

  // LOD0
  const first = kept.filter((q) => q.w === 0 && q.last > 0).map((q) => ({ q, r: old(q.c) / viewWeight(q.c, 0.75) })).sort((a, b) => a.r - b.r);
  for (const { q } of first) {
    const c = q.c, t = c.tris[0], close = c.d < GUARANTEE;
    if (B.tier === 'low' || (near > 0 && near + t > (close ? B.near * 1.5 : nearCap)) || n0 >= B.nearCount * (close ? 1.5 : 1)) continue;
    if (!close && total + t - q.base > B.total - KEEP_MID * midCap) continue;
    near += t; n0++; total += t - q.base; out[q.i] = 0;
  }

  // LOD1
  const second = kept.filter((q) => out[q.i] === q.last && q.w <= 1 && q.last > 0).map((q) => {
    const c = q.c, held = c.prev === 0 || c.prev === 1, seen = held && c.off !== undefined && c.off < FRAME;
    const cost = Math.sqrt(Math.max(0.4, Math.min(4, (c.tris[1] - (q.last > 1 ? q.base : 0)) / 6000)));
    // what is on screen holds on hardest, so swaps happen mostly out of view
    return { q, seen, r: (q.s * viewWeight(c) * (seen ? 1.8 : held ? 1.4 : 1)) / cost };
  }).sort((a, b) => b.r - a.r);
  for (const { q, seen } of second) {
    const t = q.c.tris[1], add = t - q.base;
    if (q.last > 1 && mid > 0 && mid + t > midCap * (seen ? 1.1 : 1)) continue;
    if (total + add > B.total) continue;
    if (q.last > 1) mid += t;
    total += add; out[q.i] = 1;
  }
  return out;
}

/** Follows the view direction slowly and says when the plan should be redone. */
export class ViewTrack {
  x = 0; z = 0; on = false;
  private px = 0; private pz = 0;
  /** `snap` jumps straight to the new direction. `dt` in seconds. */
  follow(fx: number, fz: number, dt: number, snap = false) {
    const l = Math.hypot(fx, fz);
    if (l < 0.2) return; // looking straight down
    fx /= l; fz /= l;
    if (snap || !this.on) { this.x = fx; this.z = fz; this.on = true; return; }
    const a = Math.atan2(this.x * fz - this.z * fx, this.x * fx + this.z * fz);
    const step = a * (1 - Math.exp(-Math.max(0, dt) / 0.6)), cs = Math.cos(step), sn = Math.sin(step);
    const x = this.x * cs - this.z * sn; this.z = this.x * sn + this.z * cs; this.x = x;
  }
  clear() { this.on = false; }
  /** Whether the view has turned far enough since `mark`. */
  turned() { return this.on ? this.x * this.px + this.z * this.pz < Math.cos(12 * RAD) : this.px !== 0 || this.pz !== 0; }
  mark() { this.px = this.on ? this.x : 0; this.pz = this.on ? this.z : 0; }
}
