/**
 * Normalised view of item state for visuals and effects. This is the only file that knows how
 * the gameplay code exposes items. Read it through `itemFeed(race)`.
 */
import type { Vec3 } from '../../core/math';
import type { RaceSession } from '../../core/world-types';
import type { TimedSimEvent } from '../../sim/events';
import type { SimEntity } from '../../sim/types';
import { itemFamily } from './catalog';

export type ItemEntityKind = 'shot' | 'seeker' | 'trap' | 'blast' | 'burst' | 'hunter' | 'tether';
export type ItemPhase = 'fly' | 'track' | 'chase' | 'lob' | 'rest' | 'windup' | 'strike' | 'fade';
export type ItemTier = 'light' | 'medium' | 'heavy' | 'severe';
export type ItemEffectKind = 'boost' | 'invincible' | 'guard' | 'stunned' | 'protected' | 'pulling' | 'hooked';
export type ItemEventType = 'pickup' | 'granted' | 'used' | 'spawned' | 'phase' | 'bounced' | 'hit' | 'blocked' | 'destroyed' | 'expired' | 'lost' | 'effectStart' | 'effectEnding' | 'effectEnd' | 'coins' | (string & {});

/** `pos` is the centre of the object. */
export interface ItemEnt {
  id: number; item: string; kind: ItemEntityKind; phase: ItemPhase; owner: number; target: number;
  pos: Vec3; vel: Vec3; heading: number; radius: number; age: number; life: number; phaseT: number;
  landing: Vec3 | null; anchor: Vec3 | null; bounces: number;
  /** Inner and outer radii of an area effect, when given. */ inner?: number; reach?: number;
}
export interface ItemEff { kind: ItemEffectKind; item: string | null; time: number; total: number; tier: ItemTier | null; count: number; other: number }
export interface ItemKart { held: string | null; heldCount: number; effects: ItemEff[] }
/** `racer` is the affected kart (victim on hit). `pos` is always filled in. */
export interface ItemEvt {
  type: ItemEventType; racer: number; target: number; item: string | null; entity: number; pos: Vec3; value: number;
  tier?: ItemTier; effect?: ItemEffectKind; phase?: ItemPhase; by?: string; reason?: string;
}
export interface ItemFeed {
  readonly entities: readonly ItemEnt[];
  /** Indexed by kart id. */
  readonly karts: readonly ItemKart[];
  on(fn: (e: ItemEvt) => void): () => void;
}

export const ITEM_KIND: Record<string, ItemEntityKind> = {
  takraw_ball: 'shot', homing_kite: 'seeker', durian_trap: 'trap', ice_kacang: 'blast', sky_toll: 'hunter', tow_line: 'tether',
};
const TIER_OF: Record<string, ItemTier> = { light: 'light', medium: 'medium', heavy: 'heavy', severe: 'severe', nudge: 'light', spin: 'medium', spinout: 'medium', crash: 'heavy', tumble: 'heavy', slam: 'severe' };
const EFF_OF: Record<string, ItemEffectKind> = { invincible: 'invincible', shield: 'guard', guard: 'guard', stunned: 'stunned', spinout: 'stunned', tumble: 'stunned', protected: 'protected', pulling: 'pulling', hooked: 'hooked' };

/** Plain mutable feed, also usable for scripted previews. */
export class BasicItemFeed implements ItemFeed {
  entities: ItemEnt[] = [];
  karts: ItemKart[] = [];
  private ls = new Set<(e: ItemEvt) => void>();
  constructor(n = 12) { for (let i = 0; i < n; i++) this.karts.push({ held: null, heldCount: 0, effects: [] }); }
  on(fn: (e: ItemEvt) => void) { this.ls.add(fn); return () => { this.ls.delete(fn); }; }
  emit(e: Partial<ItemEvt> & Pick<ItemEvt, 'type' | 'pos'>) {
    const full: ItemEvt = { racer: -1, target: -1, item: null, entity: -1, value: 0, ...e };
    if (full.item) full.item = itemFamily(full.item);
    for (const l of this.ls) l(full);
  }
}

function fromSimEntity(e: SimEntity, pos: Vec3, out?: ItemEnt): ItemEnt | null {
  const d = e.data ?? {};
  const item = itemFamily(d.item ?? e.type);
  const kind: ItemEntityKind | undefined = d.kind && ITEM_KIND[item] ? d.kind : ITEM_KIND[item];
  if (!kind) return null;
  return Object.assign(out ?? ({} as ItemEnt), {
    id: d.id ?? e.id, item, kind, phase: d.phase ?? (kind === 'trap' ? 'rest' : 'fly'), owner: e.owner, target: d.target ?? -1,
    pos, vel: e.vel, heading: e.heading, radius: e.radius, age: e.age, life: d.life ?? 10, phaseT: d.phaseT ?? 0,
    landing: d.landing ?? null, anchor: d.anchor ?? null, bounces: d.bounces ?? 0, inner: d.inner, reach: d.reach,
  });
}

const NONE: ItemEff[] = [];
const feeds = new WeakMap<RaceSession, ItemFeed>();

/** Find a directly exposed item system, if the gameplay hook publishes one. */
function native(r: RaceSession): any {
  const s: any = r.sim;
  for (const c of [s.services?.items, s.services?.race?.items, s.data?.items, s.data?.race?.items]) if (c && Array.isArray(c.entities) && Array.isArray(c.racers)) return c;
  return null;
}

export function itemFeed(r: RaceSession): ItemFeed {
  let f = feeds.get(r);
  if (f) return f;
  const base = new BasicItemFeed(r.sim.karts.length);
  const cache = new Map<number, ItemEnt>();
  let stamp = '';
  const totals = new Map<string, number>();
  const refresh = () => {
    const key = `${r.sim.tick}`;
    if (key === stamp) return;
    stamp = key;
    const sys = native(r);
    base.entities.length = 0;
    if (sys) {
      for (const e of sys.entities) base.entities.push(e);
      sys.racers.forEach((k: any, i: number) => {
        const o = base.karts[k.racer ?? i];
        if (!o) return;
        o.held = k.held; o.heldCount = k.heldCount;
        o.effects = k.effects.length ? k.effects.map((x: ItemEff) => (x.tier ? { ...x, tier: TIER_OF[x.tier] ?? 'medium' } : x)) : NONE;
      });
      return;
    }
    for (const e of r.sim.entities) {
      if (!e.alive) continue;
      const x = fromSimEntity(e, e.pos, cache.get(e.id));
      if (x) { cache.set(e.id, x); base.entities.push(x); }
    }
    if (cache.size > 200) cache.clear();
    r.sim.karts.forEach((k, i) => {
      const o = base.karts[i];
      o.held = k.heldItem ? itemFamily(k.heldItem) : null;
      o.heldCount = o.held ? k.ext.items?.heldCount ?? k.items[0]?.count ?? 1 : 0;
      o.effects = [];
      for (const e of k.effects) {
        const kind = EFF_OF[e.kind];
        if (!kind) continue;
        const tk = `${i}${kind}`, total = Math.max(totals.get(tk) ?? 0, e.time);
        totals.set(tk, total);
        o.effects.push({ kind, item: e.source ? itemFamily(e.source) : null, time: e.time, total, tier: TIER_OF[e.kind] ?? null, count: e.strength ?? 1, other: e.byKart ?? -1 });
      }
      if (o.effects.length === 0) for (const tk of totals.keys()) if (tk.startsWith(`${i}`) && !/\d/.test(tk[String(i).length])) totals.delete(tk);
    });
  };
  const P = (i: number) => ({ ...(r.sim.karts[i]?.pos ?? { x: 0, y: 0, z: 0 }) });
  let nativeEvents = !!native(r);
  r.on((ev: TimedSimEvent) => {
    const raw = ev as any;
    if (raw.type === 'item:event') {
      nativeEvents = true;
      const racer = raw.racer ?? -1, pickup = raw.kind === 'pickup' || raw.kind === 'rollStart' || raw.kind === 'granted';
      base.emit({
        type: raw.kind, racer, target: raw.target ?? -1, item: raw.item ?? null,
        entity: pickup ? raw.simEntity ?? raw.entity : raw.entity ?? -1, pos: raw.pos ? { ...raw.pos } : P(racer), value: raw.value ?? 0,
        tier: raw.tier ? TIER_OF[raw.tier] ?? 'medium' : undefined, effect: raw.effect, phase: raw.phase, by: raw.by, reason: raw.reason,
      });
      return;
    }
    if (nativeEvents) return;
    switch (ev.type) {
      case 'itemBox': { const b = r.sim.entities.find((e) => e.id === ev.box); base.emit({ type: 'pickup', racer: ev.kart, entity: ev.box, pos: b ? { ...b.pos } : P(ev.kart), value: 1 }); break; }
      case 'itemUse': base.emit({ type: 'used', racer: ev.kart, item: ev.item, pos: P(ev.kart), value: ev.backward ? -1 : 1 }); break;
      case 'hit': base.emit({ type: ev.blocked ? 'blocked' : 'hit', racer: ev.kart, target: ev.by ?? -1, item: ev.source, pos: P(ev.kart), tier: TIER_OF[ev.kind] ?? 'medium', by: ev.blocked ? 'protected' : undefined }); break;
      default: break;
    }
  });
  f = {
    get entities() { refresh(); return base.entities; },
    get karts() { refresh(); return base.karts; },
    on: (fn) => base.on(fn),
  };
  feeds.set(r, f);
  return f;
}
