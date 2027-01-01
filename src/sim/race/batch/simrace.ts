// Batch view of an engine RaceSim.
import { Rng } from '../../../core/rng';
import type { TimedSimEvent } from '../../events';
import { createFallbackController } from '../../fallback/controller';
import { greybox } from '../../fallback/greybox';
import { fallbackAi, fallbackItems } from '../../fallback/hooks';
import { createFallbackTrack } from '../../fallback/track';
import { RaceSim, resolveHooks, type KartController, type RaceConfig, type StepHooks } from '../../sim';
import { trackOutline, type TrackRuntime } from '../../trackTypes';
import type { KartState } from '../../types';
import { applyClassMods } from '../classes';
import { CHARACTERS } from '../roster';
import { flowHooks, flowOf, resultsOf, trackEnds } from '../flow';
import { FIXTURE_TRACKS, fixtureTrack } from '../flow/fixtures';
import { hashSim } from '../replay';
import { planField } from './scenarios';
import type { BatchEvent, BatchJob, BatchRace, Outline, RaceFactory, RacerView } from './runner';

const STUN = new Set(['spinout', 'tumble', 'squashed', 'noControl']);

export function jobConfig(job: BatchJob, base: Partial<RaceConfig> = {}): RaceConfig {
  const n = job.karts ?? 12, plan = planField(job);
  const member = Array.from({ length: n }, (_, i) => (i + (job.scenario === 'proxy' ? 0 : job.index % n)) % n);
  return {
    mode: 'race', seed: job.seed, speedClass: job.classId, items: job.items, skipCountdown: true,
    ...(job.laps ? { laps: job.laps } : {}),
    racers: member.map((m) => { const f = CHARACTERS[m % CHARACTERS.length]; return { name: f.name, racerId: f.id, kartId: 'quayside', kind: 'ai' as const }; }),
    ...base,
    options: { field: plan.slots, timeLimit: job.timeLimit, finishGrace: null, stragglerLimit: 1e9, equalStats: plan.equalStats, ...(job.pacing !== undefined && { pacing: job.pacing }), ...job.options },
  };
}

/** Stand-in driver for fallback runs: maps skill to pace and tries branches, so the harness has signal. */
const standIn: StepHooks = {
  id: 'batch-standin', order: 15,
  init(sim) {
    const rng = new Rng(`${sim.config.seed}:standin`);
    for (const k of sim.karts) {
      const skill = sim.config.options.field?.[k.id]?.skill as number | undefined;
      if (skill !== undefined) k.ext.ai.skill = 0.92 + skill * 0.0008;
      k.ext.standin = { cut: rng.chance(0.5) };
    }
  },
  input(sim) {
    for (const k of sim.karts) {
      for (const b of sim.track.def.shortcuts ?? []) {
        if (!k.ext.standin.cut || k.s < b.sStart - 15 || k.s > b.sEnd - 10) continue;
        const p = sim.track.pointAt(Math.max(b.sStart, k.s + 10 + k.speed * 0.3), 0, b.id);
        let e = Math.atan2(-(p.x - k.pos.x), -(p.z - k.pos.z)) - k.heading;
        e = Math.atan2(Math.sin(e), Math.cos(e));
        sim.inputs[k.id].steer = Math.max(-1, Math.min(1, e * 3));
      }
    }
  },
  preStep(sim) { for (const k of sim.karts) applyClassMods(k.mods, sim.config.speedClass); },
};

function skillOf(sim: RaceSim, k: KartState): number | null {
  const f = sim.config.options.field?.[k.id];
  const v = k.ext.ai?.skill ?? f?.skill;
  return typeof v === 'number' ? v : null;
}

export function wrapSim(sim: RaceSim): BatchRace {
  const t = sim.track, flow = flowOf(sim), ends = trackEnds(t);
  const racers: RacerView[] = sim.karts.map((k) => ({
    id: k.id, name: k.racerId, skill: skillOf(sim, k), human: !!flow?.st.racers[k.id].human || k.kind === 'player',
    x: 0, y: 0, z: 0, speed: 0, dist: 0, s: 0, lateral: 0, place: 0, route: '', coins: 0, held: 0, finished: false, finishTime: 0, stunned: false, recovering: false, segTimes: [],
  }));
  const sync = () => {
    const res = resultsOf(sim);
    for (const k of sim.karts) {
      const v = racers[k.id], p = k.progress;
      v.x = k.pos.x; v.y = k.pos.y; v.z = k.pos.z; v.speed = k.speed; v.dist = p.distance; v.s = k.s; v.lateral = k.lateral;
      v.place = p.place; v.route = k.route; v.coins = k.coins; v.held = (k.items[0] ? 1 : 0) + (k.items[1] ? 1 : 0);
      v.finished = p.finished; v.finishTime = p.finishTime ?? res?.find((r) => r.racer === k.id)?.time ?? sim.status.clock;
      v.recovering = k.mode === 'respawn'; v.segTimes = p.lapTimes;
      v.stunned = false;
      for (let i = 0; i < k.effects.length; i++) if (STUN.has(k.effects[i].kind)) v.stunned = true;
    }
  };
  const map = (e: TimedSimEvent, out: BatchEvent[]) => {
    switch (e.type) {
      case 'respawn': { const v = racers[e.kart]; out.push({ type: 'respawn', racer: e.kart, at: { x: v.x, z: v.z, s: v.s } }); break; }
      case 'wallHit': out.push({ type: 'wall', racer: e.kart, impact: e.impact }); break;
      case 'boost': if (e.source === 'drift') out.push({ type: 'driftBoost', racer: e.kart, level: e.level ?? 1 }); break;
      case 'trick': out.push({ type: 'trick', racer: e.kart }); break;
      case 'overtake': out.push({ type: 'overtake', racer: e.kart }); break;
      case 'shortcut': out.push({ type: 'routeEnter', racer: e.kart, route: e.shortcut }); break;
      case 'shortcutExit': out.push({ type: 'routeExit', racer: e.kart, route: e.shortcut }); break;
      case 'itemGet': out.push({ type: 'itemGet', racer: e.kart, item: e.item }); break;
      case 'itemUse': out.push({ type: 'itemUse', racer: e.kart, item: e.item }); break;
      case 'hit': if (e.kind !== 'bump') out.push({ type: e.blocked ? 'block' : 'hit', racer: e.kart, item: e.source, by: e.by ?? -1 }); break;
    }
  };
  const xz = (a: { x: number; z: number }[]) => a.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10] as [number, number]);
  const outline: Outline[] = trackOutline(t, 8).map((o, i) => ({ route: o.route, center: xz(o.center), left: xz(o.left), right: xz(o.right), ...(i ? { s0: o.s[0], s1: o.s[o.s.length - 1] } : {}) }));
  const k0 = sim.karts[0];
  sync();
  return {
    course: t.def.id, mainRoute: t.def.main.id, length: t.length, outline, racers,
    total: flow?.st.total ?? (ends.finishS - ends.startS) * (t.loop ? sim.status.laps : 1),
    topSpeed: (k0 && sim.controller.topSpeed?.(k0, sim)) || 28,
    get time() { return flow ? Math.max(0, flow.st.time) : sim.status.clock; },
    get started() { return sim.status.phase === 'racing' || sim.status.phase === 'finished'; },
    get done() { return sim.status.phase === 'finished'; },
    step() {
      sim.step();
      const out: BatchEvent[] = [];
      for (const e of sim.drainEvents()) map(e, out);
      sync();
      return out;
    },
    hash: () => hashSim(sim),
  };
}

/** Build a factory over bare engine parts, without the gameplay core. Gated flow replaces stub race hooks. */
export function simFactory(parts: { track(id: string): TrackRuntime; controller(c: RaceConfig): KartController; hooks(id: string): StepHooks[] }): RaceFactory {
  return (job) => {
    const cfg = jobConfig(job);
    cfg.options = { ...cfg.options, gameplay: false, flow: { timeLimit: job.timeLimit, finishGrace: null } };
    const track = parts.track(job.course);
    const hooks = resolveHooks([flowHooks(), ...parts.hooks(track.def.id)]);
    if (hooks.includes(fallbackAi)) hooks.push(standIn);
    return wrapSim(new RaceSim(track, parts.controller(cfg), hooks, cfg));
  };
}

let grey: TrackRuntime | null = null;
export const fallbackFactory: RaceFactory = simFactory({
  track: (id) => {
    if (id === greybox.id) return (grey ??= createFallbackTrack(greybox));
    if (FIXTURE_TRACKS.includes(id)) return fixtureTrack(id);
    throw new Error(`Unknown fixture "${id}". Known: ${FIXTURE_TRACKS.join(', ')}, greybox.`);
  },
  controller: () => createFallbackController(),
  hooks: () => [fallbackAi, fallbackItems],
});
