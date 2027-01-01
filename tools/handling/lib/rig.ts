// Scripted driving harness around a KartSession.
import { placeKart } from '../../../src/sim/kart/kart';
import { expandReplay, type Replay } from '../../../src/sim/kart/replay';
import { createSession, stepSession, type KartSession } from '../../../src/sim/kart/session';
import { defaultTuning, type Tuning } from '../../../src/sim/kart/tuning';
import {
  SIM_DT,
  SIM_HZ,
  forwardOf,
  neutralInput,
  wrapAngle,
  type KartEvent,
  type KartEventType,
  type KartInput,
  type KartState,
  type KartStats,
  type KartWorld,
  type Pose,
} from '../../../src/sim/kart/types';
import { ORIGIN, fixtures } from './fixtures';
import { traversalFixtures } from './traversal-fixtures';

export type Input = Partial<KartInput>;
export type Driver = Input | ((rig: Rig, i: number) => Input);
export const GAS: Input = { throttle: 1 };
export const RAD2DEG = 180 / Math.PI;
export const ticks = (s: number) => Math.round(s * SIM_HZ);

export interface LoggedEvent extends KartEvent {
  /** Session time in seconds at the end of the tick that produced the event. */
  time: number;
}

export interface RigOptions {
  tuning?: Tuning;
  spawns?: Pose[];
  speed?: number | number[];
  countdown?: number;
  stats?: (KartStats | undefined)[];
  freeBoost?: boolean;
}

export class Rig {
  readonly s: KartSession;
  readonly events: LoggedEvent[] = [];
  /** Unwrapped heading change accumulated per kart, radians. */
  readonly turned: number[];
  onStep?: (rig: Rig) => void;

  constructor(world: KartWorld = fixtures.flat(), o: RigOptions = {}) {
    const spawns = o.spawns ?? [ORIGIN];
    this.s = createSession(world, spawns, {
      tuning: o.tuning ?? defaultTuning(),
      countdown: o.countdown ?? 0,
      stats: o.stats,
      freeBoost: o.freeBoost ?? true,
    });
    this.turned = spawns.map(() => 0);
    spawns.forEach((p, i) => {
      const v = Array.isArray(o.speed) ? (o.speed[i] ?? 0) : (o.speed ?? 0);
      if (v !== 0) placeKart(this.s.karts[i], p, v);
    });
  }

  get k(): KartState {
    return this.s.karts[0];
  }
  get t(): Tuning {
    return this.s.t;
  }
  get time(): number {
    return this.s.tick * SIM_DT;
  }

  step(...inputs: Input[]): this {
    const full = this.s.karts.map((_, i) => ({ ...neutralInput(), ...inputs[i] }));
    const before = this.s.karts.map((k) => k.heading);
    stepSession(this.s, full);
    this.s.karts.forEach((k, i) => (this.turned[i] += wrapAngle(k.heading - before[i])));
    for (const e of this.s.events) this.events.push({ ...e, time: this.time });
    this.onStep?.(this);
    return this;
  }

  stepAll(d: Driver | Driver[]): this {
    if (Array.isArray(d)) return this.step(...d.map((x, i) => (typeof x === 'function' ? x(this, i) : x)));
    return this.step(typeof d === 'function' ? d(this, 0) : d);
  }

  /** Drive for `seconds`. */
  run(seconds: number, d: Driver | Driver[] = GAS): this {
    for (let n = ticks(seconds); n > 0; n--) this.stepAll(d);
    return this;
  }

  /** Drive until `done` (checked after each tick). Returns elapsed seconds, or null on timeout. */
  until(done: (rig: Rig) => boolean, d: Driver | Driver[] = GAS, timeout = 15): number | null {
    const start = this.s.tick;
    while ((this.s.tick - start) * SIM_DT < timeout) {
      this.stepAll(d);
      if (done(this)) return (this.s.tick - start) * SIM_DT;
    }
    return null;
  }

  untilEvent(type: KartEventType, d: Driver | Driver[] = GAS, timeout = 15): LoggedEvent | null {
    const from = this.events.length;
    let hit: LoggedEvent | null = null;
    this.until(() => (hit = this.events.slice(from).find((e) => e.type === type && e.kart === 0) ?? null) !== null, d, timeout);
    return hit;
  }

  find(type: KartEventType, kart = 0): LoggedEvent | undefined {
    return this.events.find((e) => e.type === type && e.kart === kart);
  }
  all(type: KartEventType, kart = 0): LoggedEvent[] {
    return this.events.filter((e) => e.type === type && e.kart === kart);
  }

  /** Hop into a drift. Returns false if no drift started. */
  startDrift(dir: 1 | -1 = 1): boolean {
    return this.until((r) => r.k.driftDir !== 0, { throttle: 1, drift: true, steer: dir }, 2) !== null;
  }

  /** Mean yaw rate (rad/s) and path radius over `seconds`, from observed heading and position. */
  measureTurn(seconds: number, d: Driver): { yawRate: number; radius: number; speed: number } {
    const a0 = this.turned[0];
    let path = 0;
    const n = ticks(seconds);
    for (let i = 0; i < n; i++) {
      const { x, z } = this.k.pos;
      this.stepAll(d);
      path += Math.hypot(this.k.pos.x - x, this.k.pos.z - z);
    }
    const da = this.turned[0] - a0;
    return { yawRate: da / (n * SIM_DT), radius: Math.abs(da) > 1e-9 ? path / Math.abs(da) : NaN, speed: path / (n * SIM_DT) };
  }

  /** Throttle that holds about `v` m/s. */
  hold(v: number, extra: Input = {}, i = 0): Input {
    return { throttle: this.s.karts[i].speed < v ? 1 : 0, ...extra };
  }
}

export function rigForReplay(r: Replay, tuning?: Tuning): { rig: Rig; inputs: KartInput[][]; length: number } {
  const make = fixtures[r.world] ?? traversalFixtures[r.world];
  if (!make) throw new Error(`unknown replay world '${r.world}'`);
  const rig = new Rig(make(), { tuning, spawns: r.spawns, countdown: r.countdown, speed: r.startSpeed, freeBoost: r.freeBoost ?? false });
  const inputs = r.karts.map(expandReplay);
  return { rig, inputs, length: Math.max(0, ...inputs.map((i) => i.length)) };
}

export function playReplay(r: Replay, tuning?: Tuning, onStep?: (rig: Rig) => void): Rig {
  const { rig, inputs, length } = rigForReplay(r, tuning);
  rig.onStep = onStep;
  for (let n = 0; n < length; n++) rig.step(...rig.s.karts.map((_, i) => inputs[i]?.[n] ?? {}));
  return rig;
}

/** Position of (x, z) in the frame of `pose`: [left, forward]. */
export function toLocal(pose: Pose, x: number, z: number): [number, number] {
  const f = forwardOf(pose.heading);
  const dx = x - pose.x;
  const dz = z - pose.z;
  // left = (f.z, -f.x)
  return [dx * f.z - dz * f.x, dx * f.x + dz * f.z];
}

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Linear interpolation in a polyline sorted by x. */
export function sampleAt(pts: readonly (readonly [number, number])[], x: number): number {
  if (!pts.length) return NaN;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] >= x) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}

/** Driver that pins speed at `v`, to isolate how steering depends on speed. */
export const pinned = (v: number, input: Input) => (r: Rig): Input => {
  r.k.speed = v;
  return input;
};
