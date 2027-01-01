// Test and measurement helpers: a quiet course, scripted drivers and event capture.
import type { AiFactory } from '../../ai/types';
import { buildCourse, type Course, type CourseDesc, type CoursePoint } from '../../race/course';
import { baseTopSpeed, createBot, headingOf, neutralInput, placeKart, wrapAngle } from '../../race/kart';
import { createRace, stepRace } from '../../race/race';
import { forkRng } from '../../race/rng';
import { makeGrid } from '../../race/roster';
import type { Race, RaceConfig, RacerInput } from '../../race/types';
import { itemDef } from '../catalog';
import type { ItemEvent, ItemEventType, ItemId } from '../types';

const idle: AiFactory = () => ({ driver: () => ({ drive: () => neutralInput() }) });

let straightCache: Course | null = null;
/** 2.4 km straight heading north. */
export function straight(o: Partial<CoursePoint> = {}): Course {
  const make = () => buildCourse({ id: 'items_straight', name: 'Straight', closed: false, startP: 40, main: [{ x: 0, z: 0, halfWidth: 12, ...o }, { x: 0, z: -2400, halfWidth: 12, ...o }], pickups: [] });
  if (Object.keys(o).length) return make();
  return (straightCache ??= make());
}
export const course = (d: Partial<CourseDesc> & { main: CoursePoint[] }): Course => buildCourse({ id: 'items_test', name: 'Test', closed: false, startP: 20, pickups: [], ...d });

export class Lab {
  race: Race;
  inp: RacerInput[];
  follow: boolean[];
  lane: number[];
  log: ItemEvent[] = [];

  constructor(n = 2, cfg: Partial<RaceConfig> = {}) {
    const rules = { pickups: false, ...cfg.items?.rules };
    this.race = createRace({ course: straight(), countdown: 0, equalStats: true, ai: idle, finishGrace: Infinity, entrants: makeGrid(1, [], n).map((e) => ({ ...e, controller: 'human' as const })), ...cfg, items: { ...cfg.items, rules } });
    this.inp = this.race.racers.map(() => ({ ...neutralInput(), itemAim: 0 as const }));
    this.follow = this.race.racers.map(() => true);
    this.lane = this.race.racers.map(() => 0);
    for (let i = 0; i < n; i++) this.at(i, 100 + (n - i) * 8);
  }
  k(i: number) { return this.race.racers[i].kart; }
  it(i: number) { return this.race.items.racers[i]; }
  get sys() { return this.race.items; }

  /** Put racer i at route distance s, cruising. */
  at(i: number, s: number, off = 0, moving = true, route = 0, lift = 0, turn = 0): this {
    const r = this.race.racers[i], C = this.race.course, k = r.kart, q = C.poseAt(route, s, off);
    placeKart(k, { ...q, y: q.y + lift, heading: q.heading + turn }, moving ? baseTopSpeed(k, this.race.session.t) : 0);
    C.locateOn(route, k.pos.x, k.pos.y, k.pos.z, undefined, r.loc);
    r.dist = r.loc.p - C.startP;
    this.inp[i].throttle = moving ? 1 : 0;
    this.lane[i] = off;
    return this;
  }
  run(sec = 1 / 120, each?: () => void): this {
    const n = Math.max(1, Math.round(sec * 120));
    for (let t = 0; t < n; t++) {
      this.race.racers.forEach((r, i) => {
        if (!this.follow[i]) return;
        const q = this.race.course.poseAt(r.loc.route, r.loc.s + 20, this.lane[i]);
        this.inp[i].steer = Math.max(-1, Math.min(1, wrapAngle(headingOf(q.x - r.kart.pos.x, q.z - r.kart.pos.z) - r.kart.heading) * 3));
      });
      each?.();
      stepRace(this.race, this.inp);
      for (const e of this.sys.events) this.log.push(e);
    }
    return this;
  }
  until(fn: () => boolean, max = 10): boolean {
    for (let t = 0; t < max * 120; t++) { if (fn()) return true; this.run(); }
    return fn();
  }
  use(i: number, id?: ItemId, aim: -1 | 0 | 1 = 0): this {
    if (id) this.sys.give(i, id);
    this.inp[i].useItem = true; this.inp[i].itemAim = aim;
    this.run();
    this.inp[i].useItem = false; this.inp[i].itemAim = 0;
    return this.run();
  }
  ev(type: ItemEventType, racer?: number) { return this.log.filter((e) => e.type === type && (racer === undefined || e.racer === racer)); }
}

/** Naive scripted field: simple bots that press the item button now and then. */
export function naiveField(seed: number, opts: { defend?: boolean; rate?: number } = {}): AiFactory {
  return () => ({
    driver(_race, me) {
      const rng = forkRng(seed, 'naive', me.id);
      const bot = createBot({ lane: rng.range(-0.5, 0.5), pace: rng.range(0.95, 1), launchLead: 1.5 });
      let held = 0, prev = false, wait = 0;
      const dodge = rng.chance(0.3);
      return {
        drive(race, r) {
          const inp: RacerInput = bot.drive(r.kart, race.course.world);
          const st = race.items.racers[r.id];
          inp.itemAim = 0;
          if (prev) { prev = inp.useItem = false; return inp; }
          if (!race.items.canUse(r.id)) return inp;
          held += 1 / 120;
          if (wait <= 0) wait = rng.range(0.5, 4) / (opts.rate ?? 1);
          const d = itemDef(st.slots[0].id!);
          let fire = held > wait;
          const th = st.threats[0];
          let aim: -1 | 0 | 1 = 0;
          if (d.role === 'trap' || d.role === 'straight_projectile' || d.role === 'area_blast') aim = held > wait && rng.chance(0.2) ? (d.aim > 0 ? -1 : 1) : 0;
          if (opts.defend) {
            aim = 0;
            const V = race.topSpeed, i = r.place - 1;
            const f = race.racers[race.order[i - 1]], b = race.racers[race.order[i + 1]];
            const gf = f ? f.dist - r.dist : Infinity, gb = b ? r.dist - b.dist : Infinity;
            const late = held > 12;
            const go = held > wait;
            if (d.role === 'defense') fire = (!!th && th.eta < 1.2 && th.kind !== 'trap') || late;
            else if (d.role === 'homing_projectile') fire = go && (gf < 5 * V || late);
            else if (d.role === 'straight_projectile') {
              fire = (go && gf < 2.5 * V && Math.abs(f.loc.offset - r.loc.offset) < 3) || late;
              if (!fire && go && gb < V && Math.abs(b.loc.offset - r.loc.offset) < 2 && rng.chance(0.05)) { fire = true; aim = -1; }
            } else if (d.role === 'trap') fire = (go && gb < 2 * V) || late;
            else if (d.role === 'area_blast') {
              const reach = (r.kart.speed * 0.05 + 0.5 * V);
              fire = (go && (Math.abs(gf - reach) < 8 || gb < V)) || late;
              if (fire && gb < V && Math.abs(gf - reach) >= 8) aim = -1;
            } else if (d.role === 'tether') fire = (go && gf < 1.3 * V) || late;
            if (th?.kind === 'hunter' && th.eta < 3) {
              if (d.role === 'boost') fire = dodge ? th.eta < 0.2 : go && th.eta < 1;
              else if (d.role === 'defense' || d.role === 'invincibility') fire = true;
            }
          }
          if (fire) {
            held = 0; wait = 0; prev = inp.useItem = true; inp.itemAim = aim;
          }
          return inp;
        },
      };
    },
  });
}
