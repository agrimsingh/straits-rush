// Measurement helpers for the driving AI. Used by tests and `measure.ts`, never by the game.
import type { Course } from '../../race/course';
import { createBot } from '../../race/kart';
import { createRace, hashRace, stepRace } from '../../race/race';
import { makeGrid } from '../../race/roster';
import type { Race, RaceConfig, Racer, RacerInput } from '../../race/types';
import type { Driver, DriverStats } from '../driver';
import { makeAiFactory, type DriveOptions } from '../index';
import type { AiFactory, DriveView, Persona, SkillProfile, TacticalPlan, TacticsTeam } from '../types';

export const newPlan = (): TacticalPlan => ({ offset: 0, urgency: 0, maxSpeed: Infinity, route: 0, useItem: false, itemAim: 0 });
export const flatPersona = (bias = 0): Persona => ({ aggression: 0.5, risk: 0.5, flair: 0.5, greed: 0.5, patience: 0.5, bias });

type Decide = (race: Race, me: Racer, view: DriveView, skill: SkillProfile, plan: TacticalPlan) => void;
export function stubTactics(decide: Decide = () => {}, adjust: (id: number) => number = () => 0): () => TacticsTeam {
  return () => ({
    update() {},
    paceAdjust: adjust,
    create() {
      const plan = newPlan();
      return { decide(race, me, view, skill) { plan.offset = view.preferred; decide(race, me, view, skill, plan); return plan; } };
    },
  });
}

export const botFactory: AiFactory = () => ({
  driver(_race, me) {
    const bot = createBot({ lane: me.id === 0 ? 0 : ((me.id % 5) - 2) * 0.2 });
    return { drive: (race, m) => bot.drive(m.kart, race.course.world) as RacerInput };
  },
});

function collect(f: AiFactory, seen: Driver[]): AiFactory {
  return (race) => {
    const team = f(race);
    return { update: (r) => team.update?.(r), driver(r, me) { return (seen[me.id] = team.driver(r, me) as Driver); } };
  };
}

export interface RunStats {
  finished: number; total: number; times: number[]; median: number; best: number; worst: number; bestLap: number;
  respawns: number; respawnAt: { p: number; x: number; z: number }[];
  walls: number; offroadShare: number; drifts: number; driftBoosts: number; eligible: number; levels: number[];
  branches: number; branchExits: number; wallMs: number; ticks: number; hash: string;
}

export const median = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

export function run(cfg: RaceConfig, onTick?: (race: Race, seen: Driver[]) => void, now: () => number = () => 0): RunStats {
  const seen: Driver[] = [];
  const f = cfg.ai ?? makeAiFactory();
  const ai = f === botFactory ? f : collect(f, seen);
  const race = createRace({ countdown: 2.2, timeLimit: 240, items: { enabled: false }, ...cfg, ai });
  const st: RunStats = { finished: 0, total: race.racers.length, times: [], median: 0, best: 0, worst: 0, bestLap: 0, respawns: 0, respawnAt: [], walls: 0, offroadShare: 0, drifts: 0, driftBoosts: 0, eligible: 0, levels: [0, 0, 0], branches: 0, branchExits: 0, wallMs: 0, ticks: 0, hash: '' };
  const recovering = race.racers.map(() => false);
  let off = 0, n = 0;
  const t0 = now();
  while (race.phase !== 'done') {
    stepRace(race);
    st.ticks++;
    for (const e of race.session.events) {
      const r = race.racers[e.kart];
      if (!r || r.finished) continue;
      if (e.type === 'wall') st.walls++;
      else if (e.type === 'recoverStart' || (e.type === 'respawn' && !recovering[r.id])) {
        recovering[r.id] = e.type === 'recoverStart';
        st.respawns++; st.respawnAt.push({ p: Math.round(r.loc.p), x: e.pos.x, z: e.pos.z });
      } else if (e.type === 'respawn') recovering[r.id] = false;
    }
    if (race.time > 0) for (const r of race.racers) if (!r.finished) { n++; if (r.kart.onOffroad) off++; }
    onTick?.(race, seen);
  }
  st.wallMs = now() - t0;
  st.times = race.racers.filter((r) => r.finished).map((r) => r.finishTime);
  st.finished = st.times.length;
  st.median = median(st.times); st.best = Math.min(...st.times); st.worst = Math.max(...st.times);
  st.bestLap = Math.min(...race.racers.flatMap((r) => r.lapTimes));
  st.offroadShare = n ? off / n : 0;
  for (const d of seen) {
    const s: DriverStats | undefined = d?.stats;
    if (!s) continue;
    st.drifts += s.drifts; st.driftBoosts += s.driftBoosts; st.eligible += s.eligible; st.branches += s.branchEntries; st.branchExits += s.branchExits;
    s.levels.forEach((v, i) => (st.levels[i] += v));
  }
  st.hash = hashRace(race);
  return st;
}

export function solo(course: Course, skill: number | 'bot', o: Partial<RaceConfig> = {}, d: DriveOptions = {}, onTick?: (race: Race, seen: Driver[]) => void): RunStats {
  const e = makeGrid(o.seed ?? 1, [], 1);
  e[0].coins = 0;
  if (skill !== 'bot') { e[0].skill = skill; e[0].role = 'midfield'; }
  const ai = skill === 'bot' ? botFactory : makeAiFactory({ persona: () => flatPersona(), spread: 0, ...d });
  return run({ course, laps: 1, equalStats: true, pacing: false, entrants: e, ai, ...o }, onTick);
}
