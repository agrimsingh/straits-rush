// Internal state shared by the item modules. Nothing here is part of the public contract.
import type { KartEvent, KartInput, Tuning, Vec3 } from '../race/kart';
import type { Course } from '../race/course';
import type { Race, Racer } from '../race/types';
import type { Rng } from '../race/rng';
import type { HitTable } from './hit';
import type { ItemTuning } from './tuning';
import type {
  EffectKind, EntityKind, EntityPhase, HitTier, ItemEffect, ItemEntity, ItemEvent, ItemEventType,
  ItemFamily, ItemId, ItemRole, ItemRules, ItemSlot, RacerItems, Threat,
} from './types';

export const DT = 1 / 120;

export type Reason = NonNullable<ItemEvent['reason']>;

/** Scratch state of one live entity. */
export interface EntX {
  dead: boolean;
  /** Position at the start of the tick. */
  ox: number; oy: number; oz: number;
  t: number;
  len: number;
  speed: number;
  /** Height of pos above the supporting surface. */
  lift: number;
  grace: number;
  air: boolean;
  /** Travel direction along the route, or generic flag. */
  dir: 1 | -1;
  maxBounce: number;
  /** Metres shaved off contact with karts. */
  forgive: number;
  /** Lob start and apex, or generic anchor points. */
  ax: number; ay: number; az: number; apex: number;
  lastY: number;
  locked: boolean;
  startGap: number;
  /** Per-racer bitmask of who has been affected. */
  mask: number;
  fallback: boolean;
}

export type Ent = ItemEntity & { x: EntX };

export interface RS {
  id: number;
  r: Racer;
  pub: RacerItems;
  prevUse: boolean;
  useCd: number;
  moveWait: number;
  coins: number;
  ox: number; oy: number; oz: number;
  lastRow: number;
  lastRowAt: number;
  rowLap: number[];
  rowCount: number[];
  weakStreak: number;
  picked: number;
  camp: Float32Array;
  campAt: number;
  campBin: number;
  campSum: number;
  stun: number;
  soft: boolean;
  buffered: boolean;
  /** Protection remaining, counted down after the stun. */
  protect: number;
  fx: Partial<Record<EffectKind, ItemEffect>>;
  /** Time the latest real boost started. */
  boostAt: number;
  rehit: Float64Array;
  threatKeys: number[];
  nextKeys: number[];
  threatPool: Threat[];
  filtered: KartInput;
  tether: Ent | null;
}

export type HitResult = 'hit' | 'blocked' | 'pass';

export interface Behavior {
  canUse?(c: Ctx, me: RS): boolean;
  target?(c: Ctx, me: RS, aim: 1 | -1): number;
  /** Returns the spawned entity, if any. */
  use(c: Ctx, me: RS, aim: 1 | -1): Ent | null;
}

export interface Ctx {
  race: Race;
  course: Course;
  T: ItemTuning;
  kt: Tuning;
  rules: ItemRules;
  rng: Rng;
  /** Class top speed. */
  V: number;
  now: number;
  st: RS[];
  ents: Ent[];
  events: ItemEvent[];
  kev: KartEvent[];
  nextId: number;
  hits: HitTable;
  /** Racers with an active guard this tick. */
  guards: RS[];
  rushing: RS[];
  onSpent(id: ItemId): void;
}

export function emit(c: Ctx, type: ItemEventType, racer: number, item: ItemId | null, pos: Vec3, value = 0, target = -1, entity = -1): ItemEvent {
  const e: ItemEvent = { type, tick: c.race.tick, racer, target, item, entity, pos: { x: pos.x, y: pos.y, z: pos.z }, value };
  c.events.push(e);
  return e;
}

/** Effective multiplier after the class boost gain. Pass raw values to applyBoost, which applies this itself. */
export const gain = (c: Ctx, mult: number) => 1 + (mult - 1) * c.race.speedClass.boostGain;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const approach = (a: number, b: number, d: number) => (a < b ? Math.min(b, a + d) : Math.max(b, a - d));
export function wrap(a: number): number {
  if (a > Math.PI) a -= 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));
  else if (a < -Math.PI) a += 2 * Math.PI * Math.ceil((-a - Math.PI) / (2 * Math.PI));
  return a;
}
export const headingTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const RAD = Math.PI / 180;

export const emptySlot = (): ItemSlot => ({ id: null, charges: 0, roll: 0, rollTotal: 0 });

/** Racer can take part in item play. */
export const inPlay = (s: RS) => !s.r.finished && !s.r.out;
/** Being carried through a scripted transfer, such as a launcher. */
export const carried = (r: Racer): boolean => (r.body?.ext?.track?.tr ?? -1) >= 0;
export function solid(s: RS): boolean {
  const k = s.r.kart;
  return !s.r.finished && !s.r.out && k.mode !== 'recover' && k.mode !== 'countdown' && k.ghostTime <= 0 && !carried(s.r);
}

export function spawn(c: Ctx, item: ItemFamily, kind: EntityKind, phase: EntityPhase, owner: RS, life: number, radius: number): Ent {
  const k = owner.r.kart, l = owner.r.loc;
  const e: Ent = {
    id: c.nextId++, item, kind, phase, owner: owner.id, target: -1,
    pos: { x: k.pos.x, y: k.pos.y, z: k.pos.z }, vel: { x: 0, y: 0, z: 0 }, heading: k.heading, radius,
    age: 0, life, phaseT: 0, route: l.route, s: l.s, p: l.p, offset: l.offset, landing: null, anchor: null, bounces: 0,
    x: {
      dead: false, ox: k.pos.x, oy: k.pos.y, oz: k.pos.z, t: 0, len: life, speed: 0, lift: 0, grace: 0, air: false, dir: 1,
      maxBounce: 0, forgive: 0, ax: 0, ay: 0, az: 0, apex: 0, lastY: k.pos.y, locked: false, startGap: 0, mask: 0, fallback: false,
    },
  };
  c.ents.push(e);
  return e;
}
export function announce(c: Ctx, e: Ent): Ent {
  e.x.ox = e.pos.x; e.x.oy = e.pos.y; e.x.oz = e.pos.z;
  emit(c, 'spawned', e.owner, e.item, e.pos, e.life, e.target, e.id).phase = e.phase;
  return e;
}
export function setPhase(c: Ctx, e: Ent, phase: EntityPhase, len: number): void {
  e.x.t = 0; e.x.len = len; e.phaseT = 0;
  if (e.phase === phase) return;
  e.phase = phase;
  emit(c, 'phase', e.owner, e.item, e.pos, len, e.target, e.id).phase = phase;
}
/** Advance a timed phase; true when it has run out. */
export function tickPhase(e: Ent): boolean {
  e.x.t += DT;
  e.phaseT = e.x.len > 0 ? Math.min(1, e.x.t / e.x.len) : 1;
  return e.x.t >= e.x.len - 1e-9;
}
export function kill(c: Ctx, e: Ent, reason: Reason, type: 'destroyed' | 'expired' = reason === 'time' || reason === 'arrived' || reason === 'targetGone' || reason === 'cap' ? 'expired' : 'destroyed', other = -1): void {
  if (e.x.dead) return;
  e.x.dead = true;
  emit(c, type, e.owner, e.item, e.pos, e.age, other, e.id).reason = reason;
}

export function setEffect(c: Ctx, s: RS, kind: EffectKind, item: ItemFamily | null, time: number, o: { tier?: HitTier; count?: number; other?: number; mult?: number } = {}): ItemEffect {
  const cur = s.fx[kind];
  if (cur) endEffect(c, s, kind);
  const f: ItemEffect = { kind, item, time, total: time, tier: o.tier ?? null, count: o.count ?? 0, other: o.other ?? -1, mult: o.mult ?? 1 };
  s.fx[kind] = f;
  s.pub.effects.push(f);
  const ev = emit(c, 'effectStart', s.id, item, s.r.kart.pos, time, f.other);
  ev.effect = kind;
  if (f.tier) ev.tier = f.tier;
  return f;
}
export function endEffect(c: Ctx, s: RS, kind: EffectKind): void {
  const f = s.fx[kind];
  if (!f) return;
  delete s.fx[kind];
  const a = s.pub.effects;
  const i = a.indexOf(f);
  if (i >= 0) a.splice(i, 1);
  emit(c, 'effectEnd', s.id, f.item, s.r.kart.pos, f.total, f.other).effect = kind;
}

export type Behaviors = Record<ItemRole, Behavior>;
