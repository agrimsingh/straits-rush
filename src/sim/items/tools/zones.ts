// Exercises every item family in each traversal zone of a track.
// Usage: npm run headless -- src/sim/items/tools/zones.ts [course] [races] [out.json] [seed]
import { writeFileSync } from 'node:fs';
import { makeJobs } from '../../race/batch/batch';
import { jobConfig } from '../../race/batch/simrace';
import type { Race, Racer, RacerInput } from '../../race/types';
import { createRace, createTrackRuntime, tracks } from '../../registry';
import type { TrackRuntime } from '../../trackTypes';
import { loadWorld, world } from '../../world';
import { ITEMS } from '../catalog';
import { carried } from '../ctx';
import type { ItemEntity, ItemId } from '../types';

const FAMILIES = [...new Set(ITEMS.map((d) => d.family))] as ItemId[];
/** Every family in its usual direction, plus the reverse for those that can be thrown either way. */
const USES = FAMILIES.flatMap((id) => {
  const d = ITEMS.find((q) => q.id === id)!;
  const both = d.role === 'trap' || d.role === 'straight_projectile' || d.role === 'area_blast';
  return (both ? [d.aim, -d.aim] : [d.aim]).map((aim) => ({ id, aim: aim as 1 | -1 }));
});
type Tally = Record<string, number>;

export function zoneOf(race: Race, r: Racer): string {
  const k = r.kart;
  if (carried(r)) return 'scripted';
  if (k.mode === 'rail' || k.mode === 'wall' || k.mode === 'glide') return k.mode;
  if (k.mode !== 'ground') return '';
  if (r.loc.route) return 'branch';
  return k.onWater ? 'water' : '';
}

export async function trackOf(id: string): Promise<TrackRuntime> {
  const def = tracks.get(id);
  if (!def) throw new Error(`Unknown track ${id}`);
  if (def.inCity) await loadWorld();
  return createTrackRuntime(def, def.inCity ? [...world.colliders] : []);
}

/** One race in which racers entering a zone are handed an item and made to use it. */
export function probeZones(track: TrackRuntime, course: string, seed: number, out: Record<string, Tally>, seconds = 0, cls = 'expert'): void {
  const job = makeJobs({ course, class: cls, races: '1', seed: String(seed), scenario: 'spread' })[0];
  const cfg = jobConfig(job);
  cfg.options = { ...cfg.options, rules: { pickups: false, rollTime: 0 } };
  const sim = createRace({ track, config: cfg });
  const race: Race = sim.services.race;
  // Reach every zone of a long point-to-point course.
  seconds ||= Math.max(90, race.course.length / race.topSpeed);
  const items = race.items, step = items.step.bind(items);
  const inc = (key: string, f: string) => { const t = (out[key] ??= {}); t[f] = (t[f] ?? 0) + 1; };
  const next = new Map<string, number>();
  const ready = race.racers.map(() => 0);
  const press: (0 | 1 | -1)[] = race.racers.map(() => 0);
  const owner = new Map<number, string>();
  const last = new Map<number, { x: number; y: number; z: number }>();
  const watch: { id: number; key: string; until: number }[] = [];
  const copy: RacerInput[] = race.racers.map(() => ({}) as RacerInput);
  const pick = (zone: string) => { const i = next.get(zone) ?? seed * 5; next.set(zone, i + 1); return i; };

  items.step = (rc, inputs, kev) => {
    for (const r of race.racers) {
      Object.assign(copy[r.id], inputs[r.id]);
      if (press[r.id] || race.time < ready[r.id]) Object.assign(copy[r.id], { useItem: press[r.id] !== 0, itemAim: press[r.id] });
      press[r.id] = 0;
    }
    step(rc, copy, kev);
  };
  const pending = new Map<number, string>();
  const arm = (id: number, item: ItemId, key: string, aim: 1 | -1) => {
    items.clear(id);
    items.give(id, item);
    if (!items.canUse(id)) { inc(key, 'refused'); items.clear(id); return; }
    press[id] = aim; pending.set(id, key); ready[id] = race.time + 2.5;
  };

  while (race.phase !== 'done' && race.time < seconds) {
    sim.step(); sim.drainEvents();
    for (const e of items.events) {
      if (e.type === 'used') {
        const key = pending.get(e.racer);
        if (!key) continue;
        pending.delete(e.racer); inc(key, 'used');
        if (e.entity >= 0) owner.set(e.entity, key);
        watch.push({ id: e.racer, key, until: race.time + 4 });
      } else if (e.type === 'hit' || e.type === 'blocked') {
        const key = owner.get(e.entity);
        if (key) { inc(key, e.type); if (e.type === 'hit') watch.push({ id: e.racer, key, until: race.time + 4 }); }
      } else if (e.type === 'expired' || e.type === 'destroyed') {
        const key = owner.get(e.entity);
        if (key) { inc(key, `end.${e.reason}`); if (e.reason === 'wall' && e.value < 0.5) inc(key, 'earlyWall'); }
      }
    }
    for (const [id, key] of pending) if (!press[id]) { inc(key, 'kept'); items.clear(id); pending.delete(id); }
    for (const e of items.entities as ItemEntity[]) {
      const key = owner.get(e.id), p = last.get(e.id);
      if (key) {
        if (!Number.isFinite(e.pos.x + e.pos.y + e.pos.z)) inc(key, 'nan');
        else if (p && e.kind !== 'hunter' && e.kind !== 'tether' && Math.abs(e.pos.y - p.y) > 1.5 && race.course.sampleAt(e.route, e.s).mode !== 'scripted') inc(key, 'pop');
        last.set(e.id, { ...e.pos });
      }
    }
    for (const e of race.session.events) if (e.type === 'recoverStart') for (const w of watch) if (w.id === e.kart && race.time < w.until) inc(w.key, 'respawn');
    if (race.tick % 6) continue;
    for (const r of race.racers) {
      const z = zoneOf(race, r);
      if (race.time < ready[r.id] || r.finished) continue;
      if (!z) {
        // Hand out a boost before a branch so that racers take it.
        if (race.course.routes.some((b) => b.index > 0 && race.course.delta(r.loc.p, b.p0) > 60 && race.course.delta(r.loc.p, b.p0) < 200) && !items.racers[r.id].slots[0].id) items.give(r.id, 'kopi_boost');
        continue;
      }
      const i = pick(z), { id: item, aim } = USES[i % USES.length];
      ready[r.id] = race.time + 3;
      arm(r.id, item, `${z}/use/${item}${aim < 0 ? '<' : ''}`, aim);
      // Also aim at the racer in the zone.
      const behind = race.racers[race.order[r.place]];
      if (behind && !carried(behind) && race.time >= ready[behind.id] && behind.dist > r.dist - 80) {
        const a: ItemId | null = i % 3 === 0 ? 'tow_line' : i % 3 === 1 ? 'homing_kite' : null;
        if (a) arm(behind.id, a, `${z}/at/${a}`, 1);
      }
    }
  }
}

export default async function main([course = 'marina-night', races = '4', file, seed = '1']: string[]) {
  const track = await trackOf(course), out: Record<string, Tally> = {};
  for (let i = 0; i < +races; i++) probeZones(track, course, +seed + i, out);
  const json = JSON.stringify(Object.fromEntries(Object.entries(out).sort()), null, 1);
  if (file) writeFileSync(file, json); else console.log(json);
}
