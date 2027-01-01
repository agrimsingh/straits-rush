/** Pose-based playback: drives the contract fields of a RaceSim without running physics. */
import { copyV, wrapAngle } from '../../../core/math';
import type { TimedSimEvent } from '../../../sim/events';
import type { KartController, RacePhase, RaceSim } from '../../../sim/sim';
import type { BoostSource, DriftLevel, ItemSlot, KartState } from '../../../sim/types';
import { inputAtTick } from './inputs';
import { emptyPose, F_AIR, F_BOOST, F_DRIFT, locate, samplePose, sampleTime, type PoseTrack } from './pose';
import type { Replay, ReplayChange } from './replay';

interface Status { phase: RacePhase; laps: number; clock: number; countdown: number }
const PHASES = ['intro', 'countdown', 'racing', 'finished'];
const index = (list: { tick: number }[], tick: number) => {
  // number of entries with entry.tick <= tick
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].tick <= tick) lo = m + 1; else hi = m; }
  return lo;
};

/** Random access to everything recorded about a race at a point in time. */
export class ReplayTimeline {
  private byKart: ReplayChange[][];
  private status: { tick: number; s: Status }[];
  /** Tick at which the race clock started. */
  readonly goTick: number;
  constructor(readonly replay: Replay) {
    this.byKart = replay.karts.map(() => []);
    this.status = [];
    for (const c of replay.changes) {
      if (c.kart >= 0) this.byKart[c.kart]?.push(c);
      else if (c.key === 'status' && c.value && PHASES.includes(c.value.phase)) this.status.push({ tick: c.tick, s: c.value });
    }
    const go = this.status.find((q) => q.s.phase === 'racing');
    this.goTick = go ? Math.max(0, go.tick - Math.round((+go.s.clock || 0) * replay.hz)) : this.status.length ? replay.ticks : 0;
  }

  raceStatus(tick: number): Status {
    const i = index(this.status, tick) - 1;
    if (i < 0) return { phase: 'racing', laps: +this.replay.config.laps || 1, clock: tick / this.replay.hz, countdown: 0 };
    const { tick: t0, s } = this.status[i], dt = (tick - t0) / this.replay.hz;
    const running = s.phase === 'racing' || s.phase === 'finished';
    return { phase: s.phase, laps: +s.laps || 1, clock: (+s.clock || 0) + (running ? dt : 0), countdown: Math.max(0, (+s.countdown || 0) - dt) };
  }
  /** Events emitted while advancing over (from, to]. An event stamped T happened during the step ending at T+1. */
  eventsBetween(from: number, to: number): TimedSimEvent[] {
    const e = this.replay.events;
    return e.slice(index(e, Math.floor(from) - 1), index(e, Math.floor(to) - 1));
  }
  changes(kart: number) { return this.byKart[kart]; }
}

const item = (v: any): ItemSlot | null => {
  if (!v || typeof v !== 'string') return null;
  const [id, n] = v.split('|'); return { id, count: +n || 1, rolling: 0 };
};

function applyChange(k: KartState, { key, value: v }: ReplayChange) {
  const p = k.progress;
  switch (key) {
    case 'coins': k.coins = +v || 0; break;
    case 'lap': p.lap = +v || 0; break;
    case 'place': p.place = +v || k.id + 1; break;
    case 'finish': p.finished = v !== null; p.finishTime = v === null ? null : +v; break;
    case 'surface': k.surface = String(v); break;
    case 'route': k.route = String(v); break;
    case 'offroad': k.offroad = +v || 0; break;
    case 'item0': k.items[0] = item(v); break;
    case 'item1': k.items[1] = item(v); break;
    case 'held': k.heldItem = v ? String(v) : null; break;
    case 'boost': {
      const [src, pow, lvl] = String(v || 'other|1|0').split('|');
      k.boost.source = src as BoostSource; k.boost.power = +pow || 1; k.boost.level = (+lvl || 0) as DriftLevel; break;
    }
    case 'effects': k.effects = v ? String(v).split('|').map((kind) => ({ kind, time: 1 })) : []; break;
  }
}

/** Seconds the sampled flag has held and will keep holding around `time`. */
function span(t: PoseTrack, time: number, bit: number): [number, number] {
  const f = t.flags, { i, u } = locate(t, time);
  const at = u >= 1 - 1e-9 && i + 1 < t.n ? i + 1 : i;
  let a = at, b = at + 1;
  while (a > 0 && f[a - 1] & bit) a--;
  while (b < t.n && f[b] & bit) b++;
  return [time - sampleTime(t, a), Math.max(0, (b < t.n ? sampleTime(t, b) : t.duration) - time)];
}

/**
 * Takes over `sim` as a puppet driven by recorded poses, so presentation systems built against
 * RaceSession keep working. The sim's hook list and controller are replaced to keep stale physics out.
 */
export class PosePlayback {
  readonly timeline: ReplayTimeline;
  tick = 0;
  private applied: number[];
  private appliedAt = -1;
  private pose = emptyPose();
  private queue: ((e: TimedSimEvent) => void) | null;

  constructor(readonly sim: RaceSim, readonly replay: Replay, fallbackEmit?: (e: TimedSimEvent) => void) {
    this.timeline = new ReplayTimeline(replay);
    this.applied = sim.karts.map(() => 0);
    sim.drainEvents();
    const tops = sim.karts.map((k) => { try { return sim.controller.topSpeed?.(k, sim); } catch { return undefined; } });
    const inert: KartController = {
      step() {}, applyBoost() {}, applyHit: () => false, respawn() {}, teleport() {},
      ...(sim.controller.topSpeed ? { topSpeed: (k: KartState) => tops[k.id] ?? 28 } : {}),
    };
    (sim as { controller: KartController }).controller = inert;
    // Hooks must not react to replayed events. Presentation uses listeners and the event queue.
    const inner = sim as unknown as { listeners?: Set<(e: TimedSimEvent) => void>; pending?: TimedSimEvent[] };
    if (inner.listeners instanceof Set && Array.isArray(inner.pending)) this.queue = (e) => { inner.pending!.push(e); for (const fn of inner.listeners!) { try { fn(e); } catch { /* event shape from another build */ } } };
    else this.queue = fallbackEmit ?? null;
    for (const k of sim.karts) {
      const rk = replay.karts[k.id]; if (!rk) continue;
      k.name = rk.name; k.racerId = rk.racerId; k.kartId = rk.kartId; k.assist = !!rk.assist;
      // Presentation falls back to the contract fields once controller-private state is gone.
      delete k.ext.handling;
    }
    this.seek(0);
  }

  get time() { return this.tick / this.replay.hz; }

  /** Jump without emitting events. Accepts fractional ticks. */
  seek(tick: number) {
    this.tick = Math.max(0, Math.min(this.replay.ticks, Number.isFinite(tick) ? tick : 0));
    if (this.tick < this.appliedAt) this.applied.fill(0);
    this.appliedAt = this.tick;
    const sim = this.sim, hz = this.replay.hz;
    sim.tick = Math.floor(this.tick); sim.time = this.time;
    const st = this.timeline.raceStatus(this.tick);
    Object.assign(sim.status, st);
    for (const k of sim.karts) {
      const tr = this.replay.poses[k.id]; if (!tr) continue;
      const list = this.timeline.changes(k.id), upto = index(list, this.tick);
      for (let i = this.applied[k.id]; i < upto; i++) applyChange(k, list[i]);
      this.applied[k.id] = upto;
      const t = this.time, before = samplePose(tr, t - 0.05, this.pose).heading;
      const v = samplePose(tr, t, this.pose);
      k.yawRate = t > 0.05 ? wrapAngle(v.heading - before) / 0.05 : 0;
      copyV(k.pos, v.pos); copyV(k.vel, v.vel); copyV(k.up, v.up);
      k.heading = v.heading; k.speed = v.speed; k.steer = v.steer; k.mode = v.mode; k.airborne = !v.grounded; k.trick = v.trick;
      k.progress.distance = v.progress;
      Object.assign(k.drift, { active: v.drifting, hopping: v.hopping, dir: v.driftDir, level: v.driftLevel, angle: v.driftAngle, charge: v.drifting ? span(tr, t, F_DRIFT)[0] : 0 });
      if (v.boosting) { const [a, b] = span(tr, t, F_BOOST); k.boost.time = Math.max(b, 1 / hz); k.boost.duration = a + b; }
      else { k.boost.time = 0; k.boost.duration = 0; }
      k.airTime = v.grounded ? 0 : span(tr, t, F_AIR)[0];
      k.respawnTime = v.mode === 'respawn' ? 0.5 : 0;
      k.mods.canDrive = st.phase !== 'countdown' && st.phase !== 'intro';
      const stream = this.replay.inputs.find((s) => s.kart === k.id);
      const inp = stream && inputAtTick(stream, sim.tick)?.input;
      if (inp) Object.assign(k.prevInput, inp);
      else Object.assign(k.prevInput, { throttle: k.mods.canDrive && v.speed > 1 ? 1 : 0, brake: 0, steer: v.steer, drift: v.drifting });
      try {
        const g = sim.track.groundAt(k.pos, 1);
        k.groundY = g ? g.y : v.grounded ? k.pos.y : k.pos.y - 50;
        copyV(k.groundNormal, g?.normal ?? k.up);
        const m = sim.track.project(k.pos, k.s, k.route);
        k.s = m.s; k.lateral = m.lateral;
      } catch { k.groundY = k.pos.y; }
    }
    sim.status.order = [...sim.karts].sort((a, b) => a.progress.place - b.progress.place).map((k) => k.id);
  }

  /** Move forward, emitting the recorded events crossed. */
  advance(ticks: number) {
    const from = this.tick;
    this.seek(from + ticks);
    if (this.queue && this.tick > from) for (const e of this.timeline.eventsBetween(from, this.tick)) this.queue({ ...e });
  }
}
