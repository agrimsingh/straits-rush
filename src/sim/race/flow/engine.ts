// Binds RaceFlow to the engine's TrackRuntime and RaceSim. Not auto-discovered: pass
// flowHooks(loc) in `hooks`, or re-export it from a discovered hook file.
import type { RaceConfig, SimApi, StepHooks } from '../../sim';
import type { Pose, RouteSample, TrackDef, TrackRuntime, ZoneShape } from '../../trackTypes';
import type { KartState } from '../../types';
import { RaceFlow, type FlowCallbacks, type FlowEvent, type FlowOptions, type FlowState, type Observation, type ResultRow } from './flow';
import { autoCheckpoints, bakeRoute, Locator, type LocatorRoute, type LocatorSample } from './locator';
import tuning from './tuning.json';

declare module '../../events' {
  interface SimEventMap {
    'flow:settle': Record<string, never>;
    'flow:finalCue': { kart: number };
    'flow:gate': { kart: number; gate: number; arrival: number; at: number };
    'flow:missed': { kart: number };
    'flow:wrongWay': { kart: number; on: boolean };
    'flow:eliminate': { kart: number; place: number };
  }
}

const C = tuning.course;
const covers = (z: ZoneShape | undefined, s: number, route: string, main: string, m = 0) =>
  !!z && z.sStart !== undefined && z.sEnd !== undefined && (z.route ?? main) === route && s >= z.sStart - m && s <= z.sEnd + m;

function polyLen(pts: readonly { x: number; y: number; z: number }[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
  return l;
}

/** Start and finish of a track. Authors may set def.params.startS and def.params.finishS. */
export function trackEnds(t: TrackRuntime): { startS: number; finishS: number } {
  const startS = t.def.params?.startS ?? 0;
  return { startS, finishS: t.loop ? startS + t.length : (t.def.params?.finishS ?? t.length - Math.min(tuning.sprintRunout, t.length * 0.05)) };
}

const cache = new WeakMap<TrackRuntime, Locator>();

export function locatorFor(t: TrackRuntime): Locator {
  const hit = cache.get(t);
  if (hit) return hit;
  const def: TrackDef = t.def, main = def.main.id, L = t.length;
  const conv = (m: RouteSample, route: string, ri: number): LocatorSample => {
    const s = m.s;
    const mv = m.traversal ?? 'road';
    const ext = (side: 'left' | 'right') => {
      const e = m[side];
      return e ? (e.halfWidth || m.halfWidth) + (e.runoff ?? 0) : m.halfWidth + C.defaultRunoff;
    };
    const glide = (def.glideZones ?? []).some((z) => covers(z.shape, s, route, main));
    let ground = true;
    if (ri === 0 && mv === 'road') ground = !!t.groundAt({ x: m.center.x, y: m.center.y + 0.5, z: m.center.z });
    const loose = mv === 'air' || mv === 'glide' || mv === 'scripted' || glide;
    const hazard = (def.hazards ?? []).some((h) => covers(h.shape, s, route, main));
    const ramp = (def.ramps ?? []).some((h) => covers(h.shape, s, route, main, 2));
    return {
      x: m.center.x, y: m.center.y, z: m.center.z, heading: m.heading, halfWidth: m.halfWidth,
      extL: ext('left'), extR: ext('right'), loose, free: mv === 'scripted' || mv === 'rail',
      safe: (mv === 'road' || mv === 'water') && ground && !glide && !hazard && !ramp,
    };
  };
  const routes: LocatorRoute[] = [bakeRoute(main, t.loop, 0, L, L, (s) => conv(t.sampleAt(t.loop && s >= L ? 0 : s, main), main, 0))];
  if (t.loop) routes[0].samples[routes[0].samples.length - 1] = routes[0].samples[0];
  for (const b of def.shortcuts ?? []) {
    const s1 = t.loop && b.sEnd < b.sStart ? b.sEnd + L : b.sEnd;
    if (s1 - b.sStart < 2) continue;
    const len = b.points.length > 1 ? polyLen(b.points) : s1 - b.sStart;
    const r = bakeRoute(b.id, false, b.sStart, s1, len, (s) => conv(t.sampleAt(t.loop && s > L ? s - L : Math.min(s, s1 - 1e-6), b.id), b.id, 1));
    if (b.requires === 'glide') for (const q of r.samples) q.loose = true;
    routes.push(r);
  }
  const cps: number[] = Array.isArray(def.checkpoints) ? [...def.checkpoints] : [];
  const loc = new Locator(routes, cps);
  if (!Array.isArray(def.checkpoints)) {
    const { startS, finishS } = trackEnds(t);
    cps.push(...autoCheckpoints(loc, startS, finishS, def.checkpoints).map((s) => loc.wrap(s)));
  }
  cache.set(t, loc);
  return loc;
}

export function respawnPoseFor(t: TrackRuntime, spot: { s: number; lateral: number }): Pose {
  const pose = t.respawnPose(spot.s);
  if (!spot.lateral) return pose;
  const m = t.sampleAt(spot.s, t.def.main.id);
  // Only slide sideways when the runtime kept the main centreline and there is ground there.
  if (Math.hypot(m.center.x - pose.pos.x, m.center.z - pose.pos.z) > 0.5) return pose;
  const pos = t.pointAt(spot.s, spot.lateral, t.def.main.id);
  return t.groundAt({ x: pos.x, y: pos.y + 0.5, z: pos.z }) ? { pos, heading: m.heading } : pose;
}

const STUN = new Set(['spinout', 'tumble', 'squashed', 'noControl']);

export interface FlowBinding {
  options?: FlowOptions;
  /** Build per-sim callbacks for a mode. */
  callbacks?(sim: SimApi): FlowCallbacks;
}

interface Bag { flow: FlowState; pending: boolean[] }
const live = new WeakMap<object, { flow: RaceFlow; obs: Observation[] }>();

/** The RaceFlow driving this sim. */
export function flowOf(sim: SimApi): RaceFlow | undefined {
  return live.get(sim)?.flow;
}
export const resultsOf = (sim: SimApi): ResultRow[] | null => (sim.data.flow as Bag | undefined)?.flow.result ?? null;

function isHuman(sim: SimApi, k: KartState) {
  return k.kind === 'player' || k.kind === 'replay' || !!k.ext.autoplay || !!sim.config.options.field?.[k.id]?.proxy;
}

function observe(k: KartState, o: Observation): Observation {
  o.pos = k.pos; o.heading = k.heading; o.speed = k.speed;
  o.recovering = k.mode === 'respawn' || k.respawnTime > 0;
  o.grounded = k.mode === 'ground' || k.mode === 'water';
  o.loose = k.mode === 'glide' || k.mode === 'rail' || k.mode === 'wall';
  o.stunned = false;
  for (let i = 0; i < k.effects.length; i++) if (STUN.has(k.effects[i].kind)) o.stunned = true;
  return o;
}

function mirror(sim: SimApi, f: RaceFlow) {
  const st = f.st, s = sim.status;
  s.phase = st.phase === 'settle' ? 'intro' : st.phase === 'countdown' ? 'countdown' : st.phase === 'done' ? 'finished' : 'racing';
  s.countdown = f.secondsToGo;
  s.laps = st.segments;
  for (let i = 0; i < st.order.length; i++) s.order[i] = st.order[i];
  s.order.length = st.order.length;
  for (const r of st.racers) {
    const k = sim.karts[r.id], p = k.progress;
    p.lap = st.loop || !r.finished ? r.seg : st.segments;
    p.checkpoint = r.passed ? (r.passed - 1) % st.cps.length : -1;
    p.distance = r.dist; p.place = r.place; p.finished = r.finished;
    p.finishTime = r.finished ? r.finishTime : null; p.wrongWay = r.wrongWay;
    if (p.lapTimes.length !== r.segTimes.length) p.lapTimes = [...r.segTimes];
    const x = k.ext.flow ?? (k.ext.flow = {});
    x.shown = r.shown; x.gap = r.gap; x.wrongTurn = r.wrongTurn; x.missed = r.missed > 0; x.out = r.out;
    k.s = r.fix.s; k.lateral = r.fix.lateral; k.route = f.loc.routes[r.fix.route].id;
  }
}

function doRespawn(sim: SimApi, f: RaceFlow, id: number, already: boolean) {
  const spot = f.planRespawn(id);
  if (!spot) {
    if (!already) sim.controller.respawn(sim.karts[id], sim);
    return;
  }
  sim.controller.respawn(sim.karts[id], sim, respawnPoseFor(sim.track, spot));
}

function forward(sim: SimApi, f: RaceFlow, e: FlowEvent) {
  const kart = e.racer;
  switch (e.type) {
    case 'settle': sim.emit('flow:settle', {}); break;
    case 'countdown': sim.emit('countdown', { count: e.value }); break;
    case 'go': sim.emit('raceStart', {}); break;
    case 'checkpoint': sim.emit('checkpoint', { kart, index: e.value }); break;
    case 'missed': sim.emit('flow:missed', { kart }); break;
    case 'segment': {
      const t = f.st.racers[kart].segTimes;
      sim.emit('lap', { kart, lap: e.value, time: t[t.length - 1], final: e.value === f.st.segments - 1 });
      break;
    }
    case 'finalCue': sim.emit('flow:finalCue', { kart }); break;
    case 'gate': sim.emit('flow:gate', { kart, gate: e.value, arrival: e.other, at: e.time }); break;
    case 'overtake': sim.emit('overtake', { kart, place: e.value }); break;
    case 'wrongWay': case 'wrongWayEnd': sim.emit('flow:wrongWay', { kart, on: e.type === 'wrongWay' }); break;
    case 'recover': doRespawn(sim, f, kart, false); break;
    case 'finish': sim.emit('finish', { kart, place: e.value, time: e.time }); break;
    case 'eliminate': sim.emit('flow:eliminate', { kart, place: e.value }); break;
    case 'done': sim.emit('raceEnd', { order: [...f.st.order] }); break;
    case 'finalSegment': case 'routeEnter': case 'routeExit': break;
    default: { const never: never = e.type; void never; }
  }
}

function attach(sim: SimApi, st: FlowState, b: FlowBinding) {
  const v = { flow: new RaceFlow(locatorFor(sim.track), st, b.callbacks?.(sim)), obs: sim.karts.map((k) => observe(k, {} as Observation)) };
  live.set(sim, v);
  sim.services.flow = v.flow;
  return v;
}

/**
 * Step hooks that run RaceFlow in slot 'race'. Override per race with config.options.flow (FlowOptions).
 * config.options.field[i].coins sets starting coins.
 */
export function flowHooks(b: FlowBinding = {}): StepHooks {
  return {
    id: 'flow', slot: 'race', order: 30,
    init(sim) {
      const cfg = sim.config, t = sim.track;
      const open = cfg.mode === 'freeroam' || t.def.layout === 'open';
      const base: FlowOptions = {
        laps: cfg.laps, ...trackEnds(t), sectors: t.def.sectors, 
        rules: open ? { progress: false, ranking: false, wrongWay: false, autoEnd: false, gatedRespawn: false } : undefined,
        topSpeed: (sim.karts[0] && sim.controller.topSpeed?.(sim.karts[0], sim)) || 28,
      };
      const over: FlowOptions = cfg.options.flow ?? {};
      const o: FlowOptions = { ...base, ...b.options, ...over, rules: { ...base.rules, ...b.options?.rules, ...over.rules } };
      if (open && o.timeLimit === undefined) o.timeLimit = null;
      if (cfg.skipCountdown) { o.countdown = 0; o.settle = 0; }
      const f = RaceFlow.create(locatorFor(t), sim.karts.map((k) => ({ human: isHuman(sim, k), pos: k.pos, ranked: k.kind !== 'ghost' })), o);
      sim.karts.forEach((k) => { const c = cfg.options.field?.[k.id]?.coins; if (c) k.coins = c; });
      sim.data.flow = { flow: f.st, pending: sim.karts.map(() => false) } satisfies Bag;
      mirror(sim, attach(sim, f.st, b).flow);
    },
    onRestore(sim) { attach(sim, (sim.data.flow as Bag).flow, b); },
    onEvent(sim, e) {
      if (e.type === 'respawn' && sim.data.flow) (sim.data.flow as Bag).pending[e.kart] = true;
    },
    preStep(sim) {
      const v = live.get(sim)!;
      v.flow.beginTick();
      for (const k of sim.karts) if (v.flow.frozen || v.flow.st.racers[k.id].out) k.mods.canDrive = false;
      for (const e of v.flow.drain()) forward(sim, v.flow, e);
      if (!v.flow.held && sim.status.phase !== 'finished') { sim.status.phase = 'racing'; sim.status.countdown = 0; }
    },
    postStep(sim) {
      const { flow, obs } = live.get(sim)!, bag = sim.data.flow as Bag;
      for (const k of sim.karts) {
        const r = flow.st.racers[k.id];
        const carrying = k.mode === 'respawn' || k.respawnTime > 0;
        if (r.respawnAt === null && (bag.pending[k.id] || carrying)) {
          // The controller chose its own spot. Redirect it to one that cannot gain progress.
          const spot = flow.planRespawn(k.id);
          if (spot) {
            const pose = respawnPoseFor(sim.track, spot);
            if (carrying) sim.controller.respawn(k, sim, pose);
            else { sim.controller.teleport(k, pose, sim); k.pos.x = pose.pos.x; k.pos.y = pose.pos.y; k.pos.z = pose.pos.z; }
          }
        }
        bag.pending[k.id] = false;
        observe(k, obs[k.id]);
      }
      flow.endTick(obs);
      mirror(sim, flow);
      for (const e of flow.drain()) forward(sim, flow, e);
      bag.pending.fill(false);
    },
  };
}

export const withFlow = (config: RaceConfig, flow: FlowOptions): RaceConfig => ({ ...config, options: { ...config.options, flow } });
