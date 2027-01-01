// Publishes gameplay state and events through the engine's shared fields.
import type { SimEventMap, SimEventType } from '../../events';
import type { ItemSlot as ESlot, KartEffect, SimEntity } from '../../types';
import type { ItemEffect, ItemEvent, ItemSlot } from '../../items/types';
import type { RaceCore } from '../race';
import type { ModeId, RaceEvent, RaceResult } from '../types';
import type { Vec3 } from '../kart';

declare module '../../events' {
  interface SimEventMap {
    /** Every item event in full detail. `racer` is the acting or affected kart. */
    'item:event': { racer: number; target: number; item: string | null; entity: number; simEntity: number; pos: Vec3; value: number; kind: ItemEvent['type']; tier?: string; effect?: string; phase?: string; by?: string; reason?: string };
    'race:event': { kind: RaceEvent['type']; kart: number; value: number; target: number; pos: Vec3 };
    'race:results': { result: RaceResult };
  }
}

const MAP: Record<ModeId, string> = { open_heat: 'race', island_series: 'gp', clock_run: 'timetrial', lepak_cruise: 'freeroam', last_train: 'knockout' };
export const toEngineMode = (m: ModeId) => MAP[m];
export const fromEngineMode = (m: string): ModeId => (Object.keys(MAP) as ModeId[]).find((k) => k === m || MAP[k] === m) ?? (m === 'battle' ? 'last_train' : 'open_heat');

const OURS = new WeakSet<KartEffect>();
export const baseMirror = () => ({ sent: 0, pickups: [] as SimEntity[], coins: [] as SimEntity[], ents: new Map<number, SimEntity>(), ended: false });

const EFFECT: Record<string, string> = { guard: 'shield', boost: 'itemBoost', protected: 'protected', pulling: 'pulling', hooked: 'hooked' };

export function mirrorRace(c: RaceCore) {
  const { race, mirror: m } = c, sim = race.sim, st = sim.status;
  st.phase = race.phase === 'done' ? 'finished' : race.phase === 'countdown' ? 'countdown' : 'racing';
  st.countdown = Math.max(0, race.session.countdownTicks / 120);
  st.laps = race.segments;
  for (let i = 0; i < race.order.length; i++) st.order[i] = race.order[i];
  for (const r of race.racers) {
    const p = r.body.progress;
    if (r.entrant.skill !== undefined && r.body.ext.ai?.skill !== r.entrant.skill) (r.body.ext.ai ??= {}).skill = r.entrant.skill;
    p.lap = r.finished ? race.segments : r.lap - 1;
    p.distance = r.dist; p.place = r.place; p.finished = r.finished; p.finishTime = r.finished ? r.finishTime : null;
    p.wrongWay = r.wrongWay;
    if (p.lapTimes.length !== r.lapTimes.length) p.lapTimes = [...r.lapTimes];
    const cps = race.course.track?.checkpoints;
    if (cps?.length && (race.tick + r.id) % 6 === 0) {
      let lo = 0, hi = cps.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cps[mid].s <= r.loc.p) lo = mid + 1; else hi = mid; }
      const idx = lo ? cps[lo - 1].index : -1;
      if (idx !== p.checkpoint) { if (idx > p.checkpoint && race.time > 0) sim.emit('checkpoint', { kart: r.id, index: idx }); p.checkpoint = idx; }
    }
    const x = (r.body.ext.race ??= {});
    x.gap = r.gap; x.out = r.out && !race.config.hooks?.showOut?.(race, r); x.turn = r.wrongWayTurn; x.role = r.entrant.role ?? '';
    x.shown = r.shownPlace ?? r.place; x.missed = !!r.missed; if (r.entrant.member) x.member = r.entrant.member;
  }
  if (m.coins.length < race.session.coins.length && race.session.coins.length)
    for (const q of race.session.coins) m.coins.push(sim.spawnEntity({ type: 'coin', pos: { x: q.x, y: q.y, z: q.z }, radius: race.session.t.coins.radius, data: { gp: 1 } }));
  for (let i = 0; i < m.coins.length; i++) { const on = race.session.coins[i].respawn <= 0; if (m.coins[i].active !== on) m.coins[i].active = on; }
  for (; m.sent < race.events.length; m.sent++) {
    const e = race.events[m.sent], r = race.racers[e.racer], kart = e.racer;
    sim.emit('race:event', { kind: e.type, kart, value: e.value, target: e.target, pos: e.pos });
    switch (e.type) {
      case 'countdown': sim.emit('countdown', { count: e.value }); break;
      case 'go': sim.emit('raceStart', {}); break;
      case 'checkpoint': if (!race.course.track?.checkpoints.length) { r.body.progress.checkpoint = e.value; sim.emit('checkpoint', { kart, index: e.value }); } break;
      case 'lap': sim.emit('lap', { kart, lap: e.value - 1, time: st.clock, final: e.value === race.segments }); break;
      case 'overtake': sim.emit('overtake', { kart, place: e.value }); break;
      case 'finished': sim.emit('finish', { kart, place: r.place, time: r.finishTime }); break;
      case 'resultsReady': if (!m.ended) { m.ended = true; sim.emit('race:results', { result: race.result! }); sim.emit('raceEnd', { order: [...race.order] }); } break;
    }
  }
  if (race.result) sim.data.race = { result: race.result };
}

function slot(cur: ESlot | null, s: ItemSlot): ESlot | null {
  if (!s.id) return null;
  const o = cur ?? { id: s.id, count: 0, rolling: 0 };
  o.id = s.id; o.count = s.charges; o.rolling = s.roll;
  return o;
}
const cp = (o: Vec3, v: Vec3) => { o.x = v.x; o.y = v.y; o.z = v.z; };

export function mirrorItems(c: RaceCore, first = false) {
  const { race, mirror: m } = c, sim = race.sim, it = race.items;
  if (first) for (const p of it.pickups) m.pickups.push(sim.spawnEntity({ type: 'itemBox', pos: p.pos, radius: 1.3, data: { gp: 1, kind: 'tingkat', pickup: p.id, row: p.row, double: p.double } }));
  for (let i = 0; i < m.pickups.length; i++) m.pickups[i].active = it.pickups[i].visible;
  for (const q of it.entities) {
    let e = m.ents.get(q.id);
    if (!e) { e = sim.spawnEntity({ type: q.item, pos: q.pos, owner: q.owner, radius: q.radius, vel: { ...q.vel }, data: { gp: 1, id: q.id, entity: q.id, item: q.item, kind: q.kind, phase: q.phase, phaseT: q.phaseT, target: q.target, life: q.life, bounces: q.bounces, landing: q.landing, anchor: q.anchor } }); m.ents.set(q.id, e); }
    cp(e.pos, q.pos); cp(e.vel, q.vel);
    e.heading = q.heading; e.radius = q.radius; e.active = q.phase !== 'fade';
    const d = e.data;
    d.kind = q.kind; d.phase = q.phase; d.phaseT = q.phaseT; d.target = q.target; d.life = q.life; d.bounces = q.bounces;
    d.landing = q.landing; d.anchor = q.anchor; d.inner = q.inner; d.reach = q.reach; d.seen = race.tick;
  }
  for (const ri of it.racers) {
    const k = sim.karts[ri.racer];
    k.items[0] = slot(k.items[0], ri.slots[0]);
    k.items[1] = slot(k.items[1], ri.slots[1]);
    k.heldItem = ri.held;
    const x = (k.ext.gpItems ??= { held: 0, effects: [], threats: [] });
    x.held = ri.heldCount; x.effects = ri.effects; x.threats = ri.threats;
    if (!k.effects.length && !ri.effects.length) continue;
    if (k.effects.length) {
      let w = 0;
      for (let i = 0; i < k.effects.length; i++) if (!OURS.has(k.effects[i])) k.effects[w++] = k.effects[i];
      k.effects.length = w;
    }
    for (const f of ri.effects as ItemEffect[]) {
      const kind = EFFECT[f.kind];
      if (kind) { const fx: KartEffect = { kind, time: f.time + 0.02, ...(f.item ? { source: f.item } : {}), ...(f.other >= 0 ? { byKart: f.other } : {}) }; OURS.add(fx); k.effects.push(fx); }
    }
  }
  if (!first) for (const e of it.events) {
    const kart = e.racer, item = e.item ?? '';
    const se = e.type === 'pickup' || e.type === 'rollStart' || e.type === 'granted' ? m.pickups[e.entity] : m.ents.get(e.entity);
    sim.emit('item:event', { kind: e.type, racer: e.racer, target: e.target, item: e.item, entity: e.entity, simEntity: se?.id ?? -1, pos: e.pos, value: e.value, tier: e.tier, effect: e.effect, phase: e.phase, by: e.by, reason: e.reason });
    const emit = <T extends SimEventType>(t: T, p: SimEventMap[T]) => sim.emit(t, p);
    switch (e.type) {
      case 'pickup': emit('itemBox', { kart, box: se?.id ?? e.entity }); break;
      case 'granted': emit('itemGet', { kart, item, slot: e.value }); break;
      case 'used': emit('itemUse', { kart, item, backward: e.value < 0 }); break;
      case 'blocked': emit('hit', { kart, kind: 'spinout', source: item, by: e.target >= 0 ? e.target : undefined, blocked: true }); break;
    }
  }
  for (const [id, e] of m.ents) if (e.data.seen !== race.tick) { sim.destroyEntity(e); m.ents.delete(id); }
}
