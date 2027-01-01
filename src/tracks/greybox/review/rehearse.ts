import type { GreyboxTrack } from '../layout/types';
import { createSession, InputRecorder, placeKart, SIM_DT, SIM_HZ, stepSession, type KartEvent, type KartSession, type Pose, type Replay, type ReplaySegment } from '../../../sim/kart';
import type { Course, Driver } from './course';

export interface Plan {
  /** Feature id or description of where this runs. */
  where: string;
  duration: number;
  countdown?: number;
  /** Player first. */
  karts: { pose: Pose; speed: number; drive: Driver }[];
}

export interface LogEvent {
  t: number;
  type: string;
  value: number;
  level: number;
  source: string;
}

export interface Observation {
  events: LogEvent[];
  /** Distance covered and seconds spent off-road by the player. */
  distance: number;
  offroadTime: number;
  maxOffroadRun: number;
  minSpeed: number;
  endMode: string;
  karts: number;
  /** Seconds spent in each kart mode, plus 'water'. */
  modeTime: Record<string, number>;
}

export class Observer {  readonly o: Observation = { events: [], distance: 0, offroadTime: 0, maxOffroadRun: 0, minSpeed: Infinity, endMode: '', karts: 0, modeTime: {} };
  private run = 0;
  private last = '';
  private drift = 0;
  
  event(e: KartEvent) {
    if (e.kart !== 0) return;
    this.o.events.push({ t: +((e.tick * SIM_DT).toFixed(3)), type: e.type, value: +e.value.toFixed(2), level: e.level, source: e.source });
  }
  /** `dt` is the time since the previous sample. */
  sample(s: KartSession, dt: number) {
    const k = s.karts[0];
    const o = this.o;
    o.karts = s.karts.length;
    o.endMode = k.mode;
    o.modeTime[k.mode] = (o.modeTime[k.mode] ?? 0) + dt;
    if (k.onWater && k.mode === 'ground') o.modeTime.water = (o.modeTime.water ?? 0) + dt;
    if (k.mode !== 'recover') o.distance += Math.max(0, k.speed) * dt;
    if (k.mode === 'ground') o.minSpeed = Math.min(o.minSpeed, k.speed);
    if (k.driftDir !== 0 && this.drift === 0) o.events.push({ t: +(s.tick * SIM_DT).toFixed(3), type: k.driftDir > 0 ? 'driftLeft' : 'driftRight', value: +k.speed.toFixed(2), level: 0, source: 'none' });
    this.drift = k.driftDir;
    const off = k.onOffroad && k.mode === 'ground';
    if (off) {
      o.offroadTime += dt;
      this.run += dt;
      o.maxOffroadRun = Math.max(o.maxOffroadRun, this.run);
      if (this.last !== 'off') o.events.push({ t: +(s.tick * SIM_DT).toFixed(3), type: 'offroadEnter', value: +k.speed.toFixed(2), level: 0, source: 'none' });
    } else {
      if (this.last === 'off' && k.mode === 'ground') o.events.push({ t: +(s.tick * SIM_DT).toFixed(3), type: 'offroadLeave', value: +k.speed.toFixed(2), level: 0, source: 'none' });
      if (k.mode === 'ground') this.run = 0;
    }
    if (k.mode === 'ground') this.last = off ? 'off' : 'on';
  }
}

/** Mirrors how the stage starts a replay. */
export function sessionFor(c: Course | GreyboxTrack, r: Replay): KartSession {
  const s = createSession(c.world, r.spawns, { countdown: r.countdown ?? 0, freeBoost: r.freeBoost ?? false });
  s.karts.forEach((k, i) => {
    const v = r.startSpeed?.[i] ?? 0;
    if (v && s.countdownTicks === 0) placeKart(k, r.spawns[i], v);
  });
  return s;
}

/** Ticks between state samples. */
export const SAMPLE_EVERY = 4;

/** Drive a plan offline and freeze the inputs of every kart into a replay. */
export function rehearse(name: string, c: Course, plan: Plan, every = SAMPLE_EVERY): { replay: Replay; obs: Observation } {
  const replay: Replay = {
    name,
    world: 'greybox',
    spawns: plan.karts.map((k) => ({ ...k.pose })),
    countdown: plan.countdown ?? 0,
    startSpeed: plan.karts.map((k) => k.speed),
    freeBoost: false,
    karts: [] as ReplaySegment[][],
  };
  const s = sessionFor(c, replay);
  const rec = plan.karts.map(() => new InputRecorder());
  const ob = new Observer();
  const n = Math.round(plan.duration * SIM_HZ);
  for (let i = 0; i < n; i++) {
    if (s.tick % every === 0) ob.sample(s, every * SIM_DT);
    const inputs = plan.karts.map((k, j) => rec[j].record(k.drive(s.karts[j], i * SIM_DT, s.karts)));
    stepSession(s, inputs);
    for (const e of s.events) ob.event(e);
  }
  replay.karts = rec.map((r) => r.segments);
  return { replay, obs: ob.o };
}
