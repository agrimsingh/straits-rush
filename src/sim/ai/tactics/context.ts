// Per-race shared state: baked spots, the attack budget and route occupancy.
import { itemDef } from '../../items/catalog';
import type { EffectKind, EntityKind, ItemDef, ItemEffect, ItemEntity, ItemId, ItemRole, ItemSystem, RacerItems } from '../../items/types';
import type { Course, CourseFeature, PickupSpot, Route } from '../../race/course';
import type { Race, Racer } from '../../race/types';
import type { AiNav } from '../types';
import type { HazardSource, TacticsHazard } from './hazards';
import { TACTICS_TUNING as T } from './tuning';

export interface TacticsOptions {
  hazards?: HazardSource;
  /**
   * Frame of TacticalPlan.offset. 'line' (default): the offset at the kart's current s, for a driver
   * that carries its shift from the baked line forward. 'absolute': the offset at the spot aimed for.
   */
  offsetFrame?: 'line' | 'absolute';
  /** Override the item catalogue lookup (tests, previews). */
  defOf?: (id: ItemId) => ItemDef;
}

export type UseReason =
  | 'none' | 'straight' | 'recover' | 'shortcut' | 'attack' | 'zone' | 'counter' | 'dodge' | 'wide'
  | 'timed' | 'crowd' | 'coins' | 'dump' | 'end' | 'timeout';

export interface UseRecord { time: number; racer: number; item: ItemId; role: ItemRole; aim: -1 | 0 | 1; target: number; reason: UseReason }
export interface RouteRecord { time: number; racer: number; split: number; route: number; lead: number; abort: boolean }

/** Event log for tools and tests. Filled only when `ctx.log` is turned on. */
export interface TacticsLog { uses: UseRecord[]; routes: RouteRecord[] }

export interface CoinLoc { i: number; s: number; offset: number }

export interface TacticsCtx {
  race: Race;
  nav: AiNav;
  course: Course;
  defOf: (id: ItemId) => ItemDef;
  offsetFrame: 'line' | 'absolute';
  hazards: HazardSource | null;
  hazardList: readonly TacticsHazard[];
  pickups: PickupSpot[][];
  /** One representative spot per (route,row). */
  rows: PickupSpot[][];
  features: CourseFeature[][];
  coins: CoinLoc[][];
  /** Engine hazard ids to their behaviour class. */
  trackHazards: Map<string, 'moving' | 'slow' | 'hit'>;
  hasMovers: boolean;
  branches: Route[];
  /** Trigger point for the boost on each branch. */
  boostAt: Float64Array;

  // attack budget, per target racer
  lastHit: Float64Array;
  prevHit: Float64Array;
  booked: Float64Array;
  stunned: Uint8Array;
  lastLeader: number;
  /** Recent deliberate attacks: when and at what race distance. */
  recentT: Float64Array;
  recentD: Float64Array;
  recentI: number;

  // route bookkeeping, per racer
  /** Branch this racer has chosen or is driving, 0 = none. */
  claims: Int32Array;
  /** Offer key and outcome of each racer's latest decision. */
  offerOf: Int32Array;
  offerChoice: Int32Array;
  taken: Int32Array;
  passed: Int32Array;

  busy: Uint8Array;
  seenTick: Int32Array;
  log: TacticsLog | null;
}

/** Centre the boost over a branch's slow ground, no earlier than its authored trigger. */
function triggerOf(r: Route, V: number): number {
  const at = r.info.boostAt ?? 0, need = r.info.boosts ?? 0;
  if (need <= 0) return at;
  let a = -1, b = -1;
  for (const q of r.samples) if (q.mode === 'road' && (q.surface === 'grass' || q.surface === 'dirt' || q.surface === 'sand')) { if (a < 0) a = q.s; b = q.s; }
  if (a < 0) return at;
  const cover = V * 1.2 * T.routes.boostCover * need;
  return Math.max(at, Math.min(a + Math.max(0, (b - a - cover) / 2), r.length - cover));
}

/** Fallbacks [range, value, duration] for catalogue entries that leave a field at 0. */
export const ROLE_DEFAULTS: Record<ItemRole, readonly [number, number, number]> = {
  boost: [0, 0.5, 1.5], straight_projectile: [70, 0.5, 6], homing_projectile: [150, 1, 10], trap: [30, 0.3, 45], leader_attack: [9999, 2.5, 20],
  invincibility: [0, 1.5, 7], defense: [6, 0.8, 4], economy: [0, 0.3, 0], area_blast: [35, 0.8, 2], tether: [60, 1, 2.5],
};
export const defDuration = (d: ItemDef) => (d.duration > 0 ? d.duration : (ROLE_DEFAULTS[d.role]?.[2] ?? 1));
/** Value of the charges still held. */
export const defValue = (d: ItemDef, left = 1) => (d.value > 0 ? (d.value * left) / Math.max(1, d.charges) : (ROLE_DEFAULTS[d.role]?.[1] ?? 0.5) * left);

// Optional extensions the item implementation may offer.
export const innerRadius = (e: ItemEntity) => (e as ItemEntity & { inner?: number }).inner || 0;
/** Ask the item system whom a press would target; undefined when it can't say. */
export function systemTarget(items: ItemSystem, racer: number, aim: 1 | -1): number | undefined {
  const f = (items as ItemSystem & { targetFor?(r: number, a?: 1 | -1): number }).targetFor;
  return f ? f.call(items, racer, aim) : undefined;
}

const NO_HAZARDS: readonly TacticsHazard[] = [];

export function createCtx(race: Race, nav: AiNav, opts: TacticsOptions = {}): TacticsCtx {
  const course = nav.course ?? race.course;
  const n = race.racers.length;
  const per = <X>(): X[][] => course.routes.map(() => []);
  const pickups = per<PickupSpot>(), rows = per<PickupSpot>(), features = per<CourseFeature>(), coins = per<CoinLoc>();
  for (const q of course.pickups) pickups[q.route]?.push(q);
  for (let r = 0; r < pickups.length; r++) {
    pickups[r].sort((a, b) => a.s - b.s);
    const seen = new Set<number>();
    for (const q of pickups[r]) if (!seen.has(q.row)) { seen.add(q.row); rows[r].push(q); }
  }
  for (const f of course.features) features[f.route]?.push(f);

  const cs = race.session.coins;
  for (let i = 0; i < cs.length; i++) {
    const l = course.locate(cs[i].x, cs[i].y, cs[i].z);
    if (Math.abs(l.offset) <= l.halfWidth + 1) coins[l.route].push({ i, s: l.s, offset: l.offset });
  }
  for (const c of coins) c.sort((a, b) => a.s - b.s);

  const trackHazards = new Map<string, 'moving' | 'slow' | 'hit'>();
  let hasMovers = false;
  for (const z of course.track?.def.hazards ?? []) {
    if (z.path && z.path.length > 1 && course.track!.hazardsAt) { trackHazards.set(z.id, 'moving'); hasMovers = true; }
    else trackHazards.set(z.id, z.effect === 'slow' ? 'slow' : 'hit');
  }

  return {
    race, nav, course, trackHazards, hasMovers, defOf: opts.defOf ?? itemDef, offsetFrame: opts.offsetFrame ?? 'line',
    hazards: opts.hazards ?? nav.hazards ?? null, hazardList: NO_HAZARDS,
    pickups, rows, features, coins,
    boostAt: Float64Array.from(course.routes, (r) => triggerOf(r, race.topSpeed)),
    branches: course.routes.filter((r) => r.index > 0 && r.parent === 0 && r.kind !== 'main'),
    lastHit: new Float64Array(n).fill(-1e9), prevHit: new Float64Array(n).fill(-1e9), booked: new Float64Array(n).fill(-1e9),
    stunned: new Uint8Array(n), lastLeader: -1e9,
    recentT: new Float64Array(8).fill(-1e9), recentD: new Float64Array(8), recentI: 0,
    claims: new Int32Array(n), offerOf: new Int32Array(n).fill(-1), offerChoice: new Int32Array(n),
    taken: new Int32Array(course.routes.length), passed: new Int32Array(course.routes.length),
    busy: new Uint8Array(n), seenTick: new Int32Array(n).fill(-1e9), log: null,
  };
}

export function effectOf(it: RacerItems | undefined, kind: EffectKind): ItemEffect | undefined {
  if (!it) return undefined;
  const e = it.effects;
  for (let i = 0; i < e.length; i++) if (e[i].kind === kind) return e[i];
  return undefined;
}

export function isInvincible(race: Race, r: Racer): boolean {
  return r.kart.invulnTime > 0 || (race.items.enabled && !!effectOf(race.items.racers[r.id], 'invincible'));
}

export const isStunned = (race: Race, r: Racer) => r.kart.mode === 'knocked' || (race.items.enabled && !!effectOf(race.items.racers[r.id], 'stunned'));

/** Signed distance b - a along one route. */
export function ds(route: Route, a: number, b: number): number {
  const d = b - a;
  if (!route.closed) return d;
  const L = route.length;
  return d > L / 2 ? d - L : d < -L / 2 ? d + L : d;
}

/** Forward distance to b, in [0, L) on loops. */
export function ahead(route: Route, a: number, b: number): number {
  const d = b - a;
  return route.closed && d < 0 ? d + route.length : d;
}

/** Index of the first element with s >= from in a sorted list. */
export function lowerBound(list: readonly { s: number }[], from: number): number {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (list[m].s < from) lo = m + 1; else hi = m;
  }
  return lo;
}

export function recordHit(ctx: TacticsCtx, id: number): void {
  if (id < 0 || id >= ctx.lastHit.length) return;
  const t = ctx.race.time;
  if (t - ctx.lastHit[id] < 1) return;
  ctx.prevHit[id] = ctx.lastHit[id];
  ctx.lastHit[id] = t;
}

const seeks = (k: EntityKind) => k === 'seeker' || k === 'hunter' || k === 'tether';

export function updateCtx(ctx: TacticsCtx): void {
  const race = ctx.race;
  const h = ctx.hazards;
  ctx.hazardList = !h ? NO_HAZARDS : typeof h === 'function' ? h(race) : h;
  const items = race.items;
  for (let i = 0; i < items.events.length; i++) {
    const e = items.events[i];
    if (e.type === 'hit' || (e.type === 'effectStart' && e.effect === 'stunned')) { recordHit(ctx, e.racer); ctx.stunned[e.racer] = 1; }
  }
  for (const e of race.session.events) if (e.type === 'knocked') { recordHit(ctx, e.kart); ctx.stunned[e.kart] = 1; }
  for (let i = 0; i < race.racers.length; i++) {
    const r = race.racers[i];
    const st = isStunned(race, r) ? 1 : 0;
    if (st && !ctx.stunned[i]) recordHit(ctx, i);
    ctx.stunned[i] = st;
    // Claims of racers whose driver stopped asking expire; occupancy of humans is still counted.
    if (r.out) { ctx.claims[i] = 0; continue; }
    if (race.tick - ctx.seenTick[i] > 60) { ctx.claims[i] = r.loc.route; ctx.busy[i] = 0; }
  }
}

/**
 * Whether fairness allows another deliberate attack on `target`. Identical for humans and AI:
 * this function never looks at who controls the kart.
 */
export function canAttack(ctx: TacticsCtx, target: Racer, grace: number, endgame = false): boolean {
  const race = ctx.race, id = target.id, t = race.time;
  if (target.finished || target.out || target.kart.mode === 'recover' || target.kart.ghostTime > 0) return false;
  if ((target.body?.ext?.track?.tr ?? -1) >= 0) return false;
  if (isInvincible(race, target)) return false;
  const it = race.items.racers[id];
  if (ctx.stunned[id] || effectOf(it, 'protected')) return false;
  if (t < ctx.booked[id]) return false;
  if (t - ctx.lastHit[id] < (endgame ? grace * T.items.endGrace : grace)) return false;
  if (t - ctx.prevHit[id] < T.items.chainWindow) return false;
  if (finishIn(race, target) < T.items.lateHold) return false;
  const ents = race.items.entities;
  for (let i = 0; i < ents.length; i++) {
    const e = ents[i];
    if (e.target === id && e.phase !== 'fade' && e.phase !== 'rest' && seeks(e.kind)) return false;
  }
  return true;
}

/** Whether a tight bend lies between `from` and `to` metres ahead of a spot. */
export function tightAhead(course: Course, route: number, s: number, from: number, to: number): boolean {
  for (let d = from; d <= to; d += 8) if (Math.abs(course.sampleAt(route, s + d).curvature) > T.items.tightCurv) return true;
  return false;
}

/** Whether another attack went off moments ago in the same pack. */
export function packBusy(ctx: TacticsCtx, target: Racer): boolean {
  const t = ctx.race.time, reach = ctx.race.topSpeed * T.items.packReach;
  for (let i = 0; i < ctx.recentT.length; i++)
    if (t - ctx.recentT[i] < T.items.packGap && Math.abs(ctx.recentD[i] - target.dist) < reach) return true;
  return false;
}

export function noteAttack(ctx: TacticsCtx, target: number): void {
  const i = (ctx.recentI = (ctx.recentI + 1) % ctx.recentT.length);
  ctx.recentT[i] = ctx.race.time;
  ctx.recentD[i] = ctx.race.racers[target]?.dist ?? 0;
}

export function bookAttack(ctx: TacticsCtx, target: number, seconds: number): void {
  if (target >= 0) ctx.booked[target] = Math.max(ctx.booked[target], ctx.race.time + seconds);
}

/** The nearest racer ahead in the standings who is still racing. */
export function racerAhead(race: Race, me: Racer): Racer | null {
  const id = race.order[me.place - 2];
  if (id === undefined) return null;
  const r = race.racers[id];
  return r.finished || r.out ? null : r;
}

/** Seconds to the finish at the pace held so far, which boosts can push past top speed. */
export const finishIn = (race: Race, me: Racer) => (race.totalDist - me.dist) / Math.max(race.topSpeed * 0.8, me.kart.speed, race.time > 20 ? me.dist / race.time : 0);
export const timeLeft = (race: Race, me: Racer) => Math.min((race.totalDist - me.dist) / Math.max(race.topSpeed * 0.8, me.kart.speed), race.deadline?.(me) ?? Infinity);
