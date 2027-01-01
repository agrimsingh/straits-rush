// Kinematic test harness: a real Race object with karts moved along the course, a simple
// AiNav and a simple path follower standing in for the driving layer.
import type { ItemId } from '../../../items/types';
import { buildCourse, makeLoc, type Course, type CourseDesc, type RouteDesc, type RouteKind } from '../../../race/course';
import { cloneKart, defaultTuning, neutralInput, placeKart, SIM_DT, SIM_HZ, syncVel } from '../../../race/kart';
import { createRace } from '../../../race/race';
import { makeGrid } from '../../../race/roster';
import type { Race, RaceConfig, Racer, RacerInput } from '../../../race/types';
import type { AiNav, DriveView, Persona, SkillProfile, TacticalPlan, Tactics } from '../../types';
import { createTactics, personaFor, type RecordableTacticsTeam, type TacticsLog, type TacticsOptions } from '..';
import { createFakeItems, type FakeItems } from './fake-items';

export const SHARP_SKILL: SkillProfile = {
  skill: 80, lineBlend: 0.9, noise: 0.4, launch: 0.85, drift: 0.95, maxDrift: 3, jitter: 0.05, trick: 0.9,
  slipstream: 0, awareness: 1, reaction: 0.25, mistakes: 0.3, shortcut: 1, boostShortcut: 1, traversal: 1, minSuccess: 0.85,
  accuracy: 1, counter: 1, itemSense: 1, maxHold: 18, grace: 2.5, pace: 1,
};
export const SOFT_SKILL: SkillProfile = {
  ...SHARP_SKILL, skill: 30, lineBlend: 0.3, slipstream: 0.15, awareness: 0.65, reaction: 0.6, shortcut: 0.15, boostShortcut: 0.3,
  traversal: 0.15, minSuccess: 0.95, accuracy: 0.3, counter: 0.25, itemSense: 0.5, maxHold: 8, grace: 6, pace: 0.96,
};

export function createFakeNav(course: Course): AiNav {
  const straight = course.routes.map((r) => {
    const n = r.samples.length, out = new Float64Array(n);
    for (let i = n * 2 - 1; i >= 0; i--) {
      const j = i % n, nx = r.closed ? (j + 1) % n : j + 1;
      out[j] = Math.abs(r.samples[j].curvature) > 0.012 || nx >= n ? 0 : Math.min(300, out[nx] + r.spacing);
    }
    return out;
  });
  const apexes = course.routes.map((r) => {
    const res: { s: number; dir: 1 | -1; turn: number }[] = [];
    const S = r.samples, n = S.length;
    for (let i = 1; i < n - 1; i++) {
      const k = Math.abs(S[i].curvature);
      if (k > 0.015 && k >= Math.abs(S[i - 1].curvature) && k > Math.abs(S[i + 1].curvature) && (!res.length || S[i].s - res[res.length - 1].s > 30))
        res.push({ s: S[i].s, dir: S[i].curvature > 0 ? 1 : -1, turn: 1 });
    }
    return res;
  });
  const idx = (ri: number, s: number) => { const r = course.routes[ri]; return Math.round(course.sampleAt(ri, s).s / r.spacing) % r.samples.length; };
  return {
    course,
    lineOffset: () => 0,
    straightAhead: (ri, s) => straight[ri][idx(ri, s)],
    routeGain: (ri, boosts) => {
      const r = course.routes[ri];
      return ri === 0 || boosts < (r.info.boosts ?? 0) ? -Infinity : (r.info.gain ?? 0);
    },
    routeSuccess: (ri) => 1 - (course.routes[ri].info.risk ?? 0) * 0.3,
    nextApex: (ri, s, range) => {
      for (const a of apexes[ri]) { const d = course.delta(s, a.s); if (d >= 0 && d <= range) return a; }
      return null;
    },
  };
}

/** A long straight road, driven toward -Z. */
export function straightCourse(o: Partial<CourseDesc> = {}, halfWidth = 9): Course {
  return buildCourse({
    id: 'tactics_straight', name: 'Straight', closed: false, smooth: false, startP: 100, pickups: [],
    main: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: 0, z: -i * 500, halfWidth, edge: 'wall' as const, runoff: 0 })), ...o,
  });
}

export interface Car {
  r: Racer;
  tactics: Tactics | null;
  view: DriveView;
  skill: SkillProfile;
  plan: TacticalPlan | null;
  input: RacerInput;
  route: number;
  s: number;
  off: number;
  /** Cruise speed as a fraction of top speed. */
  pace: number;
  /** Mirror plan.route into view.committed like a real driver. */
  ack: boolean;
}

export interface HarnessOpts extends Partial<RaceConfig> {
  n?: number;
  tactics?: TacticsOptions;
  nav?: (nav: AiNav) => AiNav;
}

export interface Harness {
  race: Race;
  items: FakeItems;
  team: RecordableTacticsTeam;
  nav: AiNav;
  log: TacticsLog;
  cars: Car[];
  put(i: number, s: number, off?: number, pace?: number, route?: number): Car;
  brain(i: number, skill?: Partial<SkillProfile>, persona?: Partial<Persona>): Car;
  give(i: number, ...ids: ItemId[]): void;
  run(seconds: number, each?: () => void): void;
  /** Run until stopped by `pred`; returns whether it held. */
  until(pred: () => boolean, max: number): boolean;
  step(): void;
}

const NEUTRAL: Persona = { aggression: 0.5, risk: 0.5, flair: 0.5, greed: 0.5, patience: 0.5, bias: 0 };

export function createHarness(o: HarnessOpts = {}): Harness {
  const { n = 4, tactics, nav: navPatch, ...cfg } = o;
  const course = cfg.course ?? straightCourse();
  const race = createRace({ seed: 1, countdown: 0, entrants: makeGrid(cfg.seed ?? 1, [], n), classId: 'standard', equalStats: true, ai: () => ({ driver: () => ({ drive: () => neutralInput() }) }), ...cfg, course });
  // Detach the karts from the physics backend; this harness moves them itself.
  race.phase = 'racing';
  race.session = { ...race.session, t: defaultTuning(), coins: (course.world.coins ?? []).map((c) => ({ ...c, respawn: 0 })), events: [] };
  race.racers.forEach((r, i) => {
    const k = cloneKart(r.kart);
    Object.assign(k, { mode: 'ground', boostTime: 0, boostMult: 1, boostSource: 'none', invulnTime: 0, ghostTime: 0, landImpact: 0, drafting: false, onWater: false, coins: 0, driftDir: 0, ext: {} });
    r.kart = race.session.karts[i] = k;
  });
  const items = createFakeItems(race, tactics?.defOf);
  race.items = items;
  let nav = createFakeNav(course);
  if (navPatch) nav = navPatch(nav);
  const team = createTactics(race, nav, tactics);
  const log = team.record();
  const cars: Car[] = race.racers.map((r) => ({
    r, tactics: null, view: { route: 0, preferred: 0, busy: false, boosting: false, committed: 0 }, skill: { ...SHARP_SKILL }, plan: null,
    input: { ...neutralInput(), itemAim: 0 }, route: 0, s: r.loc.s, off: r.loc.offset, pace: 1, ack: true,
  }));
  const inputs = cars.map((c) => c.input);
  const pose = { x: 0, y: 0, z: 0, heading: 0 };
  const loc = makeLoc();
  const write = (car: Car) => {
    const k = car.r.kart;
    course.poseAt(car.route, car.s, car.off, pose);
    k.pos.x = pose.x; k.pos.y = pose.y; k.pos.z = pose.z; k.heading = pose.heading;
    syncVel(k, 0);
    const q = course.sampleAt(car.route, car.s);
    Object.assign(loc, { route: car.route, s: car.s, p: course.progressOf(car.route, car.s), offset: car.off, halfWidth: q.halfWidth, heading: pose.heading, index: Math.min(course.routes[car.route].samples.length - 1, Math.floor(car.s / course.routes[car.route].spacing)) });
    Object.assign(car.r.loc, loc);
    car.view.route = car.route;
  };
  const rank = () => {
    race.order.sort((a, b) => race.racers[b].dist - race.racers[a].dist || a - b);
    race.order.forEach((id, i) => { race.racers[id].place = i + 1; race.racers[id].gap = (race.racers[race.order[0]].dist - race.racers[id].dist) / race.topSpeed; });
  };
  // Park everyone far apart and start past the opening seconds.
  race.time = 5;
  race.tick = 5 * SIM_HZ;

  const h: Harness = {
    race, items, team, nav, log, cars,
    put(i, s, off = 0, pace = 1, route = 0) {
      const car = cars[i];
      car.route = route; car.s = s; car.off = off; car.pace = pace; car.view.preferred = off;
      placeKart(car.r.kart, course.poseAt(route, s, off), pace * race.topSpeed);
      write(car);
      car.r.dist = course.routes[route].closed && car.r.lapsDone ? car.r.lapsDone * course.lapLength + car.r.loc.p : car.r.loc.p - course.startP;
      rank();
      return car;
    },
    brain(i, skill = {}, persona = {}) {
      const car = cars[i];
      car.skill = { ...SHARP_SKILL, ...skill };
      car.tactics = team.create(race, car.r, { ...NEUTRAL, ...persona });
      return car;
    },
    give(i, ...ids) { for (const id of ids) items.give(i, id); },
    step() {
      race.tick++;
      race.time = race.tick / SIM_HZ;
      race.session.events.length = 0;
      team.update(race);
      for (const car of cars) {
        const k = car.r.kart;
        car.view.boosting = k.boostTime > 0;
        if (car.ack) car.view.committed = car.route || (car.plan?.route ?? 0);
        if (car.tactics) {
          car.plan = car.tactics.decide(race, car.r, car.view, car.skill);
          car.input.useItem = car.plan.useItem;
          car.input.itemAim = car.plan.itemAim;
        }
        let target = race.topSpeed * car.pace;
        if (k.boostTime > 0) { target *= k.boostMult; k.boostTime = Math.max(0, k.boostTime - SIM_DT); if (!k.boostTime) { k.boostMult = 1; k.boostSource = 'none'; } }
        k.invulnTime = Math.max(0, k.invulnTime - SIM_DT);
        if (items.effect(car.r.id, 'stunned')) target *= 0.3;
        if (items.effect(car.r.id, 'invincible')) target *= 1.15;
        if (car.plan) target = Math.min(target, car.plan.maxSpeed);
        const dv = target - k.speed;
        k.speed += Math.max(-20 * SIM_DT, Math.min(14 * SIM_DT, dv));
        if (car.plan) {
          const goal = car.view.preferred + (car.plan.offset - car.view.preferred) * Math.min(1, car.plan.urgency * 1.3 + (car.plan.urgency > 0 ? 0.2 : 0));
          const rate = (car.plan.urgency >= 1 ? 5 : 4) * SIM_DT;
          car.off += Math.max(-rate, Math.min(rate, goal - car.off));
        }
        const p0 = car.r.loc.p;
        car.s += k.speed * SIM_DT;
        const rt = course.routes[car.route];
        if (car.route && car.s >= rt.length) { car.s = rt.p1 + (car.s - rt.length); car.route = 0; car.off = car.view.preferred; if (course.closed) car.s %= course.length; }
        else if (car.route === 0) {
          if (course.closed && car.s >= course.length) car.s -= course.length;
          const b = car.plan?.route ?? 0;
          if (b && course.delta(car.s, course.routes[b].p0) <= 0 && course.delta(car.s, course.routes[b].p0) > -10) { car.route = b; car.s = 0; car.off = 0; }
        }
        write(car);
        car.r.dist += course.delta(p0, car.r.loc.p);
      }
      rank();
      items.step(race, inputs, race.session.events);
    },
    run(sec, each) { for (let i = 0, m = Math.round(sec * SIM_HZ); i < m; i++) { h.step(); each?.(); } },
    until(pred, max) { for (let i = 0, m = Math.round(max * SIM_HZ); i < m; i++) { h.step(); if (pred()) return true; } return false; },
  };
  return h;
}

/** Fill every slot with roster personas and spread pace, as in a full race. */
export function populate(h: Harness, skill: Partial<SkillProfile> = {}): void {
  h.cars.forEach((car, i) => {
    car.pace = 0.92 + ((i * 7) % 12) * 0.007;
    car.view.preferred = personaFor(h.race, i).bias * 4;
    h.brain(i, skill, personaFor(h.race, i));
  });
}

/** Straight road with side branches leaving at the given distances. Each is 200 m long. */
export function branchCourse(list: (Partial<RouteDesc> & { kind: RouteKind; at: number; side?: number })[]): Course {
  return straightCourse({
    branches: list.map(({ at, side = 1, ...b }, i) => ({
      id: `b${i}`, ...b, p0: at, p1: at + 200,
      points: [{ x: 0, z: -at }, { x: 25 * side, z: -(at + 40), halfWidth: 5 }, { x: 25 * side, z: -(at + 160), halfWidth: 5 }, { x: 0, z: -(at + 200) }],
    })),
  });
}

/** Jump the clock and positions, running only the team update, for pacing tests. */
export function idle(h: Harness, seconds: number, dist: number[]): void {
  h.cars.forEach((c, i) => { c.r.dist = dist[i]; c.r.kart.speed = h.race.topSpeed; });
  h.race.order.sort((a, b) => dist[b] - dist[a] || a - b);
  for (let i = 0; i < seconds * SIM_HZ; i++) { h.race.tick++; h.race.time = h.race.tick / SIM_HZ; h.team.update(h.race); }
}
