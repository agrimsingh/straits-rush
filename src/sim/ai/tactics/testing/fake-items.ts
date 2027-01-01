// Test double of the item system. Covers every role and entity kind in course space.
import { ITEMS, itemDef } from '../../../items/catalog';
import type { EffectKind, EntityKind, ItemDef, ItemEntity, ItemEvent, ItemEventType, ItemId, ItemSlot, ItemSystem, PickupState, RacerItems, Threat } from '../../../items/types';
import { applyBoost, headingOf, SIM_DT, wrapAngle, type KartEvent, type Vec3 } from '../../../race/kart';
import { forkRng } from '../../../race/rng';
import type { Race, Racer } from '../../../race/types';

const empty = (): ItemSlot => ({ id: null, charges: 0, roll: 0, rollTotal: 0 });

interface Mover { e: ItemEntity; vs: number; timer: number; landS: number }

export interface FakeItems extends ItemSystem {
  entities: ItemEntity[];
  spawn(kind: EntityKind, item: ItemId, owner: number, s: number, offset: number, o?: Partial<ItemEntity> & { vs?: number; timer?: number }): ItemEntity;
  addEffect(racer: number, kind: EffectKind, time: number, other?: number): void;
  hit(victim: number, by: number, def?: ItemDef): boolean;
  /** Threats pinned by a test. */
  pinned: Map<number, Threat[]>;
  presses: { racer: number; id: ItemId; aim: number; tick: number }[];
  autoRoll: boolean;
  pool: ItemId[];
  /** Keep entities frozen in place. */
  frozen: boolean;
}

export function createFakeItems(race: Race, defOf: (id: ItemId) => ItemDef = itemDef): FakeItems {
  const c = race.course, V = race.topSpeed;
  const rng = forkRng(race.seed, 'fake-items');
  const pickups: PickupState[] = c.pickups.map((q) => ({ id: q.id, row: q.row, pos: q.pos, double: q.double, visible: true, respawn: 0 }));
  const racers: RacerItems[] = race.racers.map((r) => ({ racer: r.id, slots: [empty(), empty()], effects: [], held: null, heldCount: 0, threats: [] }));
  const entities: ItemEntity[] = [];
  const movers: Mover[] = [];
  const events: ItemEvent[] = [];
  const prev = racers.map(() => false);
  let nextId = 1;
  let kev: KartEvent[] = race.session.events;
  const ev = (type: ItemEventType, racer: number, target = -1, item: ItemId | null = null, entity = -1, value = 0) =>
    events.push({ type, tick: race.tick, racer, target, item, entity, pos: { x: 0, y: 0, z: 0 }, value });

  const place = (e: ItemEntity) => {
    const q = c.poseAt(e.route, e.s, e.offset);
    e.pos.x = q.x; e.pos.y = q.y + 0.6; e.pos.z = q.z;
    e.heading = q.heading;
    e.p = c.progressOf(e.route, e.s);
    if (e.route === 0) e.s = e.p;
  };
  const sync = (i: number) => {
    const it = racers[i], f = it.slots[0];
    const d = f.id && f.roll <= 0 ? defOf(f.id) : null;
    it.held = d?.guards ? d.family : null;
    it.heldCount = it.held ? f.charges : 0;
  };
  const consume = (i: number) => {
    const it = racers[i];
    if (--it.slots[0].charges <= 0) it.slots = [it.slots[1], empty()];
    sync(i);
  };

  const sys: FakeItems = {
    enabled: true, pickups, entities, racers, events, moves: [],
    pinned: new Map(), presses: [], autoRoll: false, frozen: false, pool: ITEMS.map((d) => d.id),
    odds: () => ({}),
    give(racer, id) {
      const s = racers[racer].slots.find((q) => !q.id);
      if (!s) return false;
      Object.assign(s, { id, charges: defOf(id).charges, roll: 0, rollTotal: 0 });
      sync(racer);
      return true;
    },
    clear(racer) { racers[racer].slots = [empty(), empty()]; racers[racer].effects = []; sync(racer); },
    effect: (racer, kind) => racers[racer].effects.find((e) => e.kind === kind),
    canUse: (racer) => {
      const f = racers[racer].slots[0];
      const m = race.racers[racer].kart.mode;
      return !!f.id && f.roll <= 0 && !sys.effect(racer, 'stunned') && m !== 'knocked' && m !== 'recover';
    },
    addEffect(racer, kind, time, other = -1) {
      racers[racer].effects = racers[racer].effects.filter((e) => e.kind !== kind);
      racers[racer].effects.push({ kind, item: null, time, total: time, tier: null, count: 1, other });
    },
    hit(victim, by, def) {
      if (sys.effect(victim, 'invincible') || sys.effect(victim, 'protected')) return false;
      if (sys.effect(victim, 'guard')) { racers[victim].effects = racers[victim].effects.filter((e) => e.kind !== 'guard'); ev('blocked', victim, by); return false; }
      if (racers[victim].held) { consume(victim); ev('blocked', victim, by, def?.id ?? null); return false; }
      sys.addEffect(victim, 'stunned', 1, by);
      sys.addEffect(victim, 'protected', 2.5);
      race.racers[victim].kart.speed *= 0.3;
      ev('hit', victim, by, def?.id ?? null);
      return true;
    },
    spawn(kind, item, owner, s, offset, o = {}) {
      const { vs = 0, timer = 0, ...rest } = o;
      const e: ItemEntity = {
        id: nextId++, item: defOf(item).family, kind, phase: kind === 'trap' ? 'rest' : 'fly', owner, target: -1,
        pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, heading: 0, radius: 0.8, age: 0, life: 20, phaseT: 0,
        route: 0, s, p: s, offset, landing: null, anchor: null, bounces: 0, ...rest,
      };
      place(e);
      entities.push(e);
      movers.push({ e, vs, timer, landS: s });
      ev('spawned', owner, e.target, item, e.id);
      return e;
    },
    step(_race, inputs, kartEvents) {
      events.length = 0;
      kev = kartEvents;
      for (const p of pickups) if (!p.visible && (p.respawn -= SIM_DT) <= 0) p.visible = true;
      for (const r of race.racers) {
        const it = racers[r.id];
        for (const e of it.effects) e.time -= SIM_DT;
        if (it.effects.some((e) => e.time <= 0)) it.effects = it.effects.filter((e) => e.time > 0);
        for (const s of it.slots) if (s.roll > 0) s.roll = Math.max(0, s.roll - SIM_DT);
        if (sys.autoRoll && !it.slots[1].id) for (const p of pickups) {
          const q = c.pickups[p.id];
          if (p.visible && q.route === r.loc.route && Math.abs(c.delta(q.s, r.loc.s)) < 1.5 && Math.abs(q.offset - r.loc.offset) < 1.6) {
            p.visible = false; p.respawn = 2;
            const id = rng.pick(sys.pool);
            const slot = it.slots.find((s) => !s.id)!;
            sys.give(r.id, id);
            slot.roll = slot.rollTotal = 1;
            ev('pickup', r.id, -1, id, p.id, 1);
            break;
          }
        }
        const inp = inputs[r.id];
        if (inp?.useItem && !prev[r.id] && sys.canUse(r.id)) {
          const f = it.slots[0];
          const def = defOf(f.id!);
          const aim = inp.itemAim || def.aim;
          sys.presses.push({ racer: r.id, id: f.id!, aim, tick: race.tick });
          consume(r.id);
          use(r, def, aim);
        }
        prev[r.id] = !!inp?.useItem;
        sync(r.id);
      }
      if (!sys.frozen) move();
      for (const it of racers) { it.threats.length = 0; const pin = sys.pinned.get(it.racer); if (pin) it.threats.push(...pin); }
      threats();
    },
  };

  const sOf = (r: Racer) => r.loc.s;
  const rAhead = (r: Racer) => (r.place > 1 ? race.racers[race.order[r.place - 2]] : null);
  const ground = (route: number, s: number, off: number): Vec3 => { const q = c.poseAt(route, s, off); return { x: q.x, y: q.y, z: q.z }; };

  function use(r: Racer, def: ItemDef, aim: number): void {
    const at = (d: number, kind: EntityKind, o: Parameters<FakeItems['spawn']>[5] = {}) => sys.spawn(kind, def.id, r.id, sOf(r) + d, r.loc.offset, { route: r.loc.route, ...o });
    let target = -1;
    switch (def.role) {
      case 'boost': applyBoost(r.kart, def.duration || 1.5, 'item', kev, 0, race.session.t); sys.addEffect(r.id, 'boost', def.duration || 1.5); break;
      case 'invincibility': sys.addEffect(r.id, 'invincible', def.duration || 7); r.kart.invulnTime = def.duration || 7; break;
      case 'defense': sys.addEffect(r.id, 'guard', def.duration || 4); break;
      case 'economy': r.kart.coins = Math.min(race.session.t.coins.max, r.kart.coins + 2); ev('coins', r.id, -1, def.id, -1, 2); break;
      case 'straight_projectile': at(2.5 * aim, 'shot', { vs: aim > 0 ? V * 1.7 : -V * 0.8, life: 5 }); break;
      case 'homing_projectile': {
        const o = aim > 0 ? rAhead(r) : null;
        target = o?.id ?? -1;
        if (o) at(2.5, 'seeker', { vs: V * 1.7, phase: 'track', target, life: 10 });
        else at(2.5 * aim, 'shot', { vs: aim > 0 ? V * 1.7 : -V * 0.8, life: 4 });
        break;
      }
      case 'trap':
        if (aim < 0) at(-2.5, 'trap', { life: def.duration || 45 });
        else lob(r, def, 'trap');
        break;
      case 'area_blast':
        if (aim < 0) at(-3, 'blast', { phase: 'windup', timer: 1.5, radius: 1, landing: ground(r.loc.route, sOf(r) - 3, r.loc.offset) });
        else lob(r, def, 'blast');
        break;
      case 'leader_attack': target = race.order[0]; at(0, 'hunter', { vs: V * 3, phase: 'track', target }); break;
      case 'tether': {
        let best: Racer | null = null, bd = (def.range || 60) * race.speedClass.scale;
        for (const o of race.racers) { const d = c.delta(r.loc.p, o.loc.p); if (o !== r && d > 2 && d < bd) { bd = d; best = o; } }
        if (best) { target = best.id; at(2, 'tether', { vs: V * 3, phase: 'chase', target, anchor: r.kart.pos, life: 3 }); sys.addEffect(r.id, 'pulling', 2, target); sys.addEffect(target, 'hooked', 2, r.id); }
        else applyBoost(r.kart, 1, 'item', kev, 0, race.session.t);
        break;
      }
    }
    ev('used', r.id, target, def.id, -1, aim);
  }

  function lob(r: Racer, def: ItemDef, kind: EntityKind): void {
    const d = (def.range || 30) * race.speedClass.scale;
    sys.spawn(kind, def.id, r.id, sOf(r) + d, r.loc.offset, { route: r.loc.route, phase: 'lob', timer: 0.8, landing: ground(r.loc.route, sOf(r) + d, r.loc.offset), life: 30 });
  }

  function move(): void {
    for (let i = movers.length - 1; i >= 0; i--) {
      const m = movers[i], e = m.e;
      e.age += SIM_DT;
      m.timer -= SIM_DT;
      const tgt = e.target >= 0 ? race.racers[e.target] : null;
      let dead = e.age > e.life;
      if (e.route !== 0 && (e.s <= 0 || e.s >= c.routes[e.route].length) && m.vs) { e.s = c.progressOf(e.route, e.s); e.route = 0; e.offset = 0; }
      e.s += m.vs * SIM_DT;
      if (tgt && (e.kind === 'seeker' || e.kind === 'hunter' || e.kind === 'tether') && (e.phase === 'track' || e.phase === 'chase')) {
        if (tgt.loc.route !== e.route) { e.s = c.routeS(tgt.loc.route, e.p); e.route = tgt.loc.route; }
        e.offset += (tgt.loc.offset - e.offset) * 0.05;
        if (c.delta(e.p, tgt.loc.p) < 2) {
          if (e.kind === 'seeker') { sys.hit(tgt.id, e.owner); dead = true; }
          else if (e.kind === 'tether') { e.phase = 'track'; e.s = tgt.loc.s; }
          else { e.phase = 'windup'; m.timer = 2; m.vs = 0; }
        }
      } else if (e.kind === 'hunter' && tgt) {
        e.s = tgt.loc.s; e.offset = tgt.loc.offset; e.route = tgt.loc.route;
        if (m.timer <= 0) { sys.hit(tgt.id, e.owner); dead = true; }
      } else if (e.phase === 'lob' && m.timer <= 0) {
        if (e.kind === 'trap') { e.phase = 'rest'; e.landing = null; } else { e.phase = 'windup'; m.timer = 1; }
      } else if (e.kind === 'blast' && e.phase === 'windup' && m.timer <= 0) {
        for (const r of race.racers) if (Math.hypot(r.kart.pos.x - e.pos.x, r.kart.pos.z - e.pos.z) < 4) sys.hit(r.id, e.owner);
        e.kind = 'burst'; e.phase = 'strike'; e.radius = 4; e.life = e.age + 0.6; e.landing = null;
      }
      place(e);
      e.vel.x = -Math.sin(e.heading) * m.vs; e.vel.z = -Math.cos(e.heading) * m.vs;
      if (!dead && ((e.kind === 'shot') || (e.kind === 'trap' && e.phase === 'rest')))
        for (const r of race.racers) {
          if (r.out || (r.id === e.owner && e.age < 1)) continue;
          if (Math.abs(c.delta(e.p, r.loc.p)) < 2 && Math.hypot(r.kart.pos.x - e.pos.x, r.kart.pos.z - e.pos.z) < e.radius + 0.8) { sys.hit(r.id, e.owner); dead = true; break; }
        }
      if (dead) { movers.splice(i, 1); entities.splice(entities.indexOf(e), 1); ev('expired', e.owner, -1, null, e.id); }
    }
  }

  function threats(): void {
    for (const m of movers) {
      const e = m.e;
      if (e.target < 0 || e.kind === 'tether') continue;
      const r = race.racers[e.target];
      const d = Math.max(0, c.delta(e.p, r.loc.p));
      const eta = e.phase === 'windup' ? m.timer : d / Math.max(5, m.vs - r.kart.speed) + (e.kind === 'hunter' ? 2 : 0);
      if (eta > 4) continue;
      const bearing = wrapAngle(headingOf(e.pos.x - r.kart.pos.x, e.pos.z - r.kart.pos.z) - r.kart.heading);
      racers[r.id].threats.push({ entity: e.id, item: e.item, kind: e.kind, from: e.owner, eta, distance: d, bearing });
    }
  }

  return sys;
}

