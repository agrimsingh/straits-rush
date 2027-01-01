import type { KartMove } from '../race/kart';
import { forkRng } from '../race/rng';
import type { Race, RacerInput } from '../race/types';
import { BEHAVIORS, stepEntity } from './behaviors';
import { stepGuard } from './behaviors/guard';
import { observeContact, rushScale, stepInvincible } from './behaviors/invincible';
import { dropTether, steerTether } from './behaviors/tether';
import { absent, boosting, setInvincible } from './kart-link';
import { ITEMS, itemDef } from './catalog';
import { DT, carried, emit, endEffect, inPlay, type Ctx, type Ent, type RS } from './ctx';
import { calibrateHits, stepStun } from './hit';
import { consume, fillSlot, freeSlot, stepSlots, syncHeld } from './inventory';
import { Roller } from './odds';
import { Pickups } from './pickups';
import { stepThreats } from './threats';
import { ODDS, makeItemTuning } from './tuning';
import type { EffectKind, ItemDef, ItemEvent, ItemId, ItemRules, ItemSystem } from './types';

export function resolveRules(r: Partial<ItemRules>): ItemRules {
  const d = makeItemTuning(r.tuning).rules;
  const extras = r.extras ?? d.extras;
  return {
    ...d, ...r, extras,
    allow: r.allow ? r.allow.filter((id) => itemDef(id)) : ITEMS.filter((i) => extras || i.set === 'core').map((i) => i.id),
  };
}

function makeState(c: Ctx, id: number, rows: number): RS {
  const r = c.race.racers[id], p = r.kart.pos;
  return {
    id, r, pub: { racer: id, slots: [{ id: null, charges: 0, roll: 0, rollTotal: 0 }, { id: null, charges: 0, roll: 0, rollTotal: 0 }], effects: [], held: null, heldCount: 0, threats: [] },
    prevUse: false, useCd: 0, moveWait: 0, coins: r.kart.coins, ox: p.x, oy: p.y, oz: p.z,
    lastRow: -1, lastRowAt: -1e9, rowLap: new Array(rows).fill(NaN), rowCount: new Array(rows).fill(0),
    weakStreak: 0, picked: 0, camp: new Float32Array(10), campAt: 0, campBin: 0, campSum: 0,
    stun: 0, soft: false, buffered: false, protect: 0, fx: {}, boostAt: -1e9,
    rehit: new Float64Array(c.race.racers.length).fill(-1e9),
    threatKeys: [], nextKeys: [], threatPool: [],
    filtered: { throttle: 0, brake: 0, steer: 0, pitch: 0, drift: false, useItem: false, recover: false },
    tether: null,
  };
}

function aimOf(c: Ctx, s: RS, d: ItemDef, inp: RacerInput): 1 | -1 {
  const role = d.role;
  if (role !== 'straight_projectile' && role !== 'homing_projectile' && role !== 'trap' && role !== 'area_blast') return d.aim;
  if (inp.itemAim) return inp.itemAim > 0 ? 1 : -1;
  if (c.T.body.aimWithPitch && s.r.kart.mode !== 'glide' && s.r.kart.mode !== 'air') {
    if (inp.pitch > c.T.body.pitchDead) return 1;
    if (inp.pitch < -c.T.body.pitchDead) return -1;
  }
  return d.aim;
}

const front = (s: RS): ItemDef | null => {
  const f = s.pub.slots[0];
  return f.id && f.roll <= 0 ? itemDef(f.id) : null;
};

function canUse(c: Ctx, s: RS): boolean {
  const d = front(s);
  if (!d || s.stun > 0 || s.useCd > 0 || !inPlay(s) || absent(s.r.kart) || carried(s.r)) return false;
  const b = BEHAVIORS[d.role];
  return !b.canUse || b.canUse(c, s);
}

function use(c: Ctx, s: RS, d: ItemDef, aim: 1 | -1): void {
  const b = BEHAVIORS[d.role];
  if ((d.role === 'straight_projectile' || d.role === 'homing_projectile') && liveShots(c) >= c.T.caps.projectiles) return;
  const target = b.target?.(c, s, aim) ?? -1;
  const ev = emit(c, 'used', s.id, d.id, s.r.kart.pos, aim, target);
  const e = b.use(c, s, aim);
  // Nowhere to put a trap or blast down: keep it.
  if (!e && (d.role === 'trap' || d.role === 'area_blast')) { c.events.splice(c.events.indexOf(ev), 1); return; }
  ev.entity = e?.id ?? -1;
  s.useCd = c.T.pickup.useCooldown;
  c.onSpent(d.id);
  consume(c, s);
}
function liveShots(c: Ctx): number {
  let n = 0;
  for (const e of c.ents) if (!e.x.dead && (e.kind === 'shot' || e.kind === 'seeker')) n++;
  return n;
}

function stepEffects(c: Ctx, s: RS): void {
  const a = s.pub.effects;
  for (let i = a.length - 1; i >= 0; i--) {
    const f = a[i];
    const before = f.time;
    f.time = Math.max(0, f.time - DT);
    const warn = f.kind === 'invincible' ? c.T.invincible.warn : f.kind === 'guard' ? c.T.guard.warn : 0;
    if (warn && before > warn && f.time <= warn) emit(c, 'effectEnding', s.id, f.item, s.r.kart.pos, warn).effect = f.kind;
    switch (f.kind) {
      case 'boost':
        if (f.time <= 1e-9 || s.r.kart.boostTime <= 0) endEffect(c, s, 'boost');
        break;
      case 'invincible':
        if (f.time <= 1e-9) { endEffect(c, s, 'invincible'); setInvincible(s.r.kart, 0); }
        break;
      case 'guard':
        if (f.time <= 1e-9) endEffect(c, s, f.kind);
        break;
      case 'stunned': case 'protected': case 'pulling': case 'hooked':
        break; // owned by the hit and tether logic
      default: {
        const never: never = f.kind;
        return never;
      }
    }
  }
}

function clearState(c: Ctx, s: RS): void {
  for (const q of s.pub.slots) { if (q.id) c.onSpent(q.id); fillSlot(q, null); }
  for (const e of c.ents) if (!e.x.dead && e.kind === 'tether' && (e.owner === s.id || e.target === s.id)) dropTether(c, e);
  if (s.fx.invincible) setInvincible(s.r.kart, 0);
  for (const f of [...s.pub.effects]) endEffect(c, s, f.kind);
  s.stun = s.protect = s.moveWait = 0;
  s.soft = s.buffered = false;
  s.pub.threats.length = 0;
  syncHeld(s);
}

export function createItemSystem(race: Race, partial: Partial<ItemRules> = {}): ItemSystem {
  const enabled = race.config.items?.enabled ?? true;
  const rules = resolveRules(partial);
  const T = makeItemTuning(rules.tuning);
  const ents: Ent[] = [];
  const events: ItemEvent[] = [];
  const c: Ctx = {
    race, course: race.course, T, kt: race.session.t, rules, rng: forkRng(race.seed, 'items'), V: race.topSpeed, now: race.time,
    st: [], ents, events, kev: race.session.events, nextId: 1, guards: [], rushing: [],
    hits: calibrateHits(T, race, rules.hitScale, enabled),
    onSpent: (id) => roller.spent(id, c.now),
  };
  const pick = new Pickups(c, enabled && rules.pickups);
  for (const r of race.racers) c.st.push(makeState(c, r.id, pick.rowCount));

  const live = (id: ItemId): number => {
    let n = 0;
    const fam = itemDef(id).family;
    for (const s of c.st) {
      for (let i = 0; i < 2; i++) if (s.pub.slots[i].id === id) n++;
      if (id === 'showtime' && s.fx.invincible) n++;
      if (id === 'chope_lane' && s.fx.guard) n++;
    }
    if (id === fam) for (const e of ents) if (!e.x.dead && e.item === fam && e.kind !== 'burst' && e.phase !== 'fade') n++;
    return n;
  };
  const roller = new Roller(T, rules, live, c.st.length);

  const move: KartMove = {
    name: 'items',
    filter(k, input) {
      const s = c.st[k.id];
      return s?.fx.pulling && s.tether ? steerTether(c, s, input) : input;
    },
    speedScale(k) {
      const s = c.st[k.id];
      if (!s || !s.pub.effects.length) return 1;
      if (s.soft) return T.hits.softCap;
      return s.fx.invincible ? rushScale(s) : 1;
    },
    offroadScale: (k) => (c.st[k.id]?.fx.invincible ? 0 : 1),
  };

  // Events raised between ticks by give() or clear() survive into the next tick.
  const carried: ItemEvent[] = [];

  const outside = (fn: () => void) => {
    const n = events.length;
    fn();
    for (let i = n; i < events.length; i++) carried.push(events[i]);
  };

  function step(_race: Race, inputs: readonly RacerInput[], kev: Ctx['kev']): void {
    events.length = 0;
    if (carried.length) { for (const e of carried) events.push(e); carried.length = 0; }
    if (!enabled) return;
    c.now = race.time;
    c.kev = kev;
    for (let i = 0; i < kev.length; i++) {
      const e = kev[i];
      const s = c.st[e.kart];
      if (!s) continue;
      if (e.type === 'boostStart' && e.source !== 'coin' && boosting(s.r.kart)) s.boostAt = c.now;
      else if (e.type === 'knocked') observeContact(c, s, e.value);
    }
    pick.respawn();
    c.guards.length = 0; c.rushing.length = 0;

    for (const s of c.st) {
      stepEffects(c, s);
      const woke = stepStun(c, s);
      if (s.useCd > 0) s.useCd -= DT;
      if (s.fx.guard) c.guards.push(s);
      if (Math.abs(s.ox - s.r.kart.pos.x) + Math.abs(s.oz - s.r.kart.pos.z) > 10) { s.ox = s.r.kart.pos.x; s.oy = s.r.kart.pos.y; s.oz = s.r.kart.pos.z; }
      const inp = inputs[s.id];
      const down = !!inp?.useItem;
      let pressed = down && !s.prevUse;
      s.prevUse = down;
      if (!inPlay(s)) { if (s.pub.held) syncHeld(s); continue; }
      if (pick.rowCount) { pick.watch(s); pick.collect(s, roller, ODDS.weak); }
      stepSlots(c, s, DT);
      if (woke && s.buffered) { s.buffered = false; pressed = pressed || front(s)?.role === 'boost'; }
      if (pressed) {
        const d = front(s);
        if (d && s.stun > 0 && d.role === 'boost') s.buffered = true;
        else if (d && canUse(c, s)) use(c, s, d, aimOf(c, s, d, inp));
      }
      if (s.fx.invincible) c.rushing.push(s);
    }
    for (const s of c.rushing) stepInvincible(c, s);
    for (const s of c.guards) if (s.fx.guard) stepGuard(c, s);

    if (ents.length) {
      for (const e of ents) { e.x.ox = e.pos.x; e.x.oy = e.pos.y; e.x.oz = e.pos.z; }
      for (let i = 0; i < ents.length; i++) {
        const e = ents[i];
        if (e.x.dead) continue;
        e.age += DT;
        stepEntity(c, e);
      }
      let j = 0;
      for (let i = 0; i < ents.length; i++) if (!ents[i].x.dead) ents[j++] = ents[i];
      ents.length = j;
    }
    stepThreats(c);
    for (const s of c.st) { const p = s.r.kart.pos; s.ox = p.x; s.oy = p.y; s.oz = p.z; s.coins = s.r.kart.coins; }
  }

  return {
    enabled, pickups: pick.list, entities: ents, racers: c.st.map((s) => s.pub), events, moves: enabled ? [move] : [], rules,
    odds: (col) => roller.column(col),
    oddsFor: (id) => roller.oddsFor(pick.query(c.st[id])),
    columnOf: (id) => pick.column(c.st[id]),
    targetFor: (id, aim) => { const s = c.st[id], d = front(s); return d ? (BEHAVIORS[d.role].target?.(c, s, aim ?? d.aim) ?? -1) : -1; },
    step,
    give(id: number, item: ItemId) {
      const s = c.st[id];
      if (!enabled || !s || !itemDef(item)) return false;
      const i = freeSlot(s);
      if (i < 0) return false;
      fillSlot(s.pub.slots[i], item);
      if (i === 0) s.moveWait = 0;
      syncHeld(s);
      if (race.tick > 0) outside(() => emit(c, 'granted', id, item, s.r.kart.pos, i));
      return true;
    },
    clear(id) { if (c.st[id]) outside(() => clearState(c, c.st[id])); },
    effect: (id: number, kind: EffectKind) => c.st[id]?.fx[kind],
    canUse: (id) => enabled && !!c.st[id] && canUse(c, c.st[id]),
  };
}
