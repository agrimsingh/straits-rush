// Batch view of a gameplay Race, standalone or inside an engine sim.
import type { RaceSim } from '../../sim';
import { ITEM_BY_ID } from '../../items/catalog';
import type { ItemId } from '../../items/types';
import type { Course } from '../course';
import { FIXTURE_IDS, fixtureCourse } from '../fixtures';
import { coreOf, createRace, setAutopilot, finishRace, hashRace, stepRace } from '../race';
import type { Entrant, Race, RaceConfig, SpeedClassId } from '../types';
import { jobConfig, wrapSim } from './simrace';
import type { BatchEvent, BatchJob, BatchRace, Outline, RaceFactory, RacerView } from './runner';
import { planField } from './scenarios';

export const familyOf = (id: string): string => ITEM_BY_ID[id as ItemId]?.family ?? id;
const xz = (p: { x: number; z: number }): [number, number] => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10];

export function courseOutline(c: Course): Outline[] {
  return c.routes.map((r) => {
    const n = Math.max(2, Math.ceil(r.length / 8)), o: Outline = { route: r.id, center: [], left: [], right: [] };
    if (r.index) { o.s0 = r.p0; o.s1 = r.p1; }
    for (let i = 0; i <= n; i++) {
      const s = (r.length * i) / n, hw = c.sampleAt(r.index, s).halfWidth;
      o.center.push(xz(c.poseAt(r.index, s))); o.left.push(xz(c.poseAt(r.index, s, hw))); o.right.push(xz(c.poseAt(r.index, s, -hw)));
    }
    return o;
  });
}

/** Drives the delayed racer: holds still until it has lost the planned ground. */
function delayer(race: Race, job: BatchJob, subject: number): () => void {
  const c = coreOf(race.sim)!
  let state = 0, t0 = 0;
  return () => {
    if (state === 0 && race.time >= (job.delayAt ?? 40)) { state = 1; t0 = race.time; setAutopilot(race, subject, false); }
    if (state === 1) {
      Object.assign(race.sim.inputs[subject], { throttle: 0, brake: 0, steer: 0, drift: false, item: false });
      c.inputs[subject].paceCap = undefined;
      if (race.time - t0 >= (job.delay ?? 6)) { state = 2; setAutopilot(race, subject, true); }
    }
  };
}

export function wrapRace(race: Race, step: () => void = () => stepRace(race), job?: BatchJob): BatchRace {
  const c = race.course;
  const plan = job ? planField(job) : null;
  const delay = job && plan && race.racers[plan.subject] && job.delayAt !== undefined ? delayer(race, job, plan.subject) : null;
  if (delay) (race.sim as RaceSim).hooks.push({ id: 'batch-delay', input: delay });
  const racers: RacerView[] = race.racers.map((r) => ({
    id: r.id, name: r.entrant.character, skill: r.entrant.skill ?? null, human: r.entrant.controller === 'human' || !!r.entrant.proxyHuman,
    x: 0, y: 0, z: 0, speed: 0, dist: 0, s: 0, lateral: 0, place: 0, route: '', coins: 0, held: 0, finished: false, finishTime: 0, stunned: false, recovering: false, segTimes: [],
  }));
  const carried = racers.map(() => false);
  const sync = () => {
    for (const r of race.racers) {
      const v = racers[r.id], k = r.kart, it = race.items.racers[r.id];
      v.skill = r.entrant.skill ?? null;
      v.x = k.pos.x; v.y = k.pos.y; v.z = k.pos.z; v.speed = k.speed; v.dist = r.dist; v.s = r.loc.p; v.lateral = r.loc.offset;
      v.place = r.place; v.route = c.routes[r.loc.route].id; v.coins = k.coins; v.held = (it?.slots[0].id ? 1 : 0) + (it?.slots[1].id ? 1 : 0);
      v.finished = r.finished; v.finishTime = r.finished ? r.finishTime : (race.result?.rows.find((q) => q.racer === r.id)?.time ?? race.time);
      v.recovering = k.mode === 'recover'; v.segTimes = r.lapTimes;
      v.stunned = k.mode === 'knocked' || !!it?.effects.some((e) => e.kind === 'stunned');
    }
  };
  sync();
  return {
    subject: plan && plan.subject >= 0 ? plan.subject : undefined,
    course: c.id, mainRoute: c.routes[0].id, total: race.totalDist, length: c.length, topSpeed: race.topSpeed, outline: courseOutline(c), racers,
    get time() { return race.time; },
    get started() { return race.phase !== 'countdown'; },
    get done() { return race.phase === 'done'; },
    step() {
      step();
      const out: BatchEvent[] = [];
      for (const e of race.session.events) {
        const v = racers[e.kart];
        if (!v) continue;
        if (e.type === 'recoverStart') { carried[e.kart] = true; out.push({ type: 'respawn', racer: e.kart, at: { x: v.x, z: v.z, s: v.s } }); }
        else if (e.type === 'respawn') {
          if (!carried[e.kart]) out.push({ type: 'respawn', racer: e.kart, at: { x: v.x, z: v.z, s: v.s } });
          carried[e.kart] = false;
        } else if (e.type === 'wall') out.push({ type: 'wall', racer: e.kart, impact: e.value });
        else if (e.type === 'boostStart' && e.source === 'drift') out.push({ type: 'driftBoost', racer: e.kart, level: e.level });
        else if (e.type === 'trick') out.push({ type: 'trick', racer: e.kart });
      }
      for (const e of race.events) {
        if (e.type === 'overtake') out.push({ type: 'overtake', racer: e.racer });
        else if (e.type === 'routeEnter') out.push({ type: 'routeEnter', racer: e.racer, route: c.routes[e.value].id });
        else if (e.type === 'routeExit') out.push({ type: 'routeExit', racer: e.racer, route: c.routes[e.value].id });
      }
      for (const e of race.items.events) {
        const item = familyOf(e.item ?? 'unknown');
        // An instant grant may be reported only as a pickup.
        if (e.type === 'granted' || (e.type === 'pickup' && e.item && !race.items.events.some((q) => q.racer === e.racer && (q.type === 'granted' || q.type === 'rollStart')))) out.push({ type: 'itemGet', racer: e.racer, item });
        else if (e.type === 'used') out.push({ type: 'itemUse', racer: e.racer, item });
        else if (e.type === 'hit' || e.type === 'blocked') out.push({ type: e.type === 'hit' ? 'hit' : 'block', racer: e.racer, item, by: e.target, defender: e.by && e.by !== 'protected' ? e.by : undefined });
      }
      sync();
      return out;
    },
    hash: () => hashRace(race),
  };
}

export function raceJobConfig(job: BatchJob, course: Course): RaceConfig {
  const g = jobConfig(job);
  const field = g.options!.field as ReturnType<typeof planField>['slots'];
  const entrants: Entrant[] = g.racers!.map((r, i): Entrant => ({ character: r.racerId!, kart: r.kartId!, controller: 'ai', member: field[i].member, ...(field[i].skill !== undefined && { skill: field[i].skill }), ...(field[i].proxy && { proxyHuman: true }) }));
  return { course, pacing: job.pacing, seed: job.seed, classId: job.classId as SpeedClassId, laps: job.laps, entrants, countdown: 0, items: { enabled: job.items }, finishGrace: Infinity, timeLimit: job.timeLimit, equalStats: g.options!.equalStats, ...job.options };
}

export function raceFactory(course: (id: string) => Course, extra: Partial<RaceConfig> = {}): RaceFactory {
  return (job) => { const cfg = { ...raceJobConfig(job, course(job.course)), ...extra }; return wrapRace(createRace(cfg), undefined, job); };
}

export const fixtureFactory = raceFactory((id) => {
  if (!FIXTURE_IDS.includes(id)) throw new Error(`Unknown fixture "${id}"`);
  return fixtureCourse(id);
});

/** Wrap an engine sim built elsewhere. Forces results at the time limit when the sim has none. */
export function anySimRace(sim: RaceSim, limit: number, job?: BatchJob): BatchRace {
  const race: Race | undefined = sim.services.race;
  if (!race) return wrapSim(sim);
  return wrapRace(race, () => {
    sim.step();
    sim.drainEvents();
    if (race.phase !== 'done' && race.time >= limit) finishRace(race);
  }, job);
}
