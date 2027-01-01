/** Scripted driving through the engine contract only: sim.forced in, KartState and events out. */
import { wrapAngle } from '../../../src/core/math';
import { createArena, createController, createRace, discoverHooks } from '../../../src/sim/registry';
import type { BoostOpts, HitOpts, KartController, RaceConfig, RaceSim, RacerSetup, StepHooks } from '../../../src/sim/sim';
import { SIM_DT, emptyInput, type InputFrame, type KartState } from '../../../src/sim/types';
import { along, createBench, type Bench, type BenchSpec } from './bench';

export const DT = SIM_DT;
export const DEG = 180 / Math.PI;
export const GAS: Partial<InputFrame> = { throttle: 1 };
export const ticks = (s: number) => Math.round(s / DT);
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface RigConfig {
  speedClass: string;
  racerId?: string;
  kartId?: string;
  assist?: boolean;
  stats?: RacerSetup['stats'];
  seed?: number;
  controller?: (c: RaceConfig) => KartController;
  /** Hooks for isolated runs. */
  hooks?: StepHooks[];
  /** Hooks that can run a countdown. */
  raceHooks?: StepHooks[];
}

/** Handling-related hooks only by default, so traffic or track gimmicks can't disturb the bench. */
export function defaultHooks(mode = 'handling'): StepHooks[] {
  if (!['none', 'all', 'handling'].includes(mode)) throw new Error('--hooks must be none, handling or all');
  if (mode === 'none') return [];
  const all = discoverHooks();
  return mode === 'all' ? all : all.filter((h) => !h.stub && /^(handling|kart)/.test(h.slot ?? h.id));
}

export interface Ev { type: string; t: number; [k: string]: any }
export interface Sample { t: number; speed: number; x: number; y: number; z: number; d: number; heading: number; air: boolean; drift: boolean; level: number; boost: boolean; mode: string }

type Driver = Partial<InputFrame> | ((r: Rig) => Partial<InputFrame>);

export class Rig {
  readonly sim: RaceSim;
  readonly bench: Bench;
  readonly events: Ev[] = [];
  private input = emptyInput();
  private useVel = false;

  constructor(cfg: RigConfig, spec: BenchSpec = {}, o: { countdown?: StepHooks[] } = {}) {
    this.bench = createBench(spec);
    const n = Math.max(1, spec.spawns?.length ?? 1);
    const setup: RacerSetup = { kind: 'player', racerId: cfg.racerId, kartId: cfg.kartId, assist: cfg.assist ?? false, stats: cfg.stats };
    const config: RaceConfig = {
      mode: 'race', speedClass: cfg.speedClass, seed: cfg.seed ?? 1, items: false, laps: 1,
      skipCountdown: !o.countdown, recordEvents: false, racers: Array.from({ length: n }, () => ({ ...setup })),
    };
    const controller = (cfg.controller ?? createController)(config);
    const opts = { track: this.bench, controller, config, hooks: o.countdown ?? cfg.hooks ?? [] };
    this.sim = o.countdown ? createRace(opts) : createArena(opts);
    this.sim.on((e: any) => { if (e.kart === undefined || e.kart === 0) this.events.push({ ...e, type: String(e.type), t: e.time }); });
    for (let i = 0; i < n; i++) this.sim.forced.set(i, emptyInput());
  }

  get k(): KartState { return this.sim.karts[0]; }
  get t() { return this.sim.time; }
  get d() { return along(this.k.pos); }
  get v() { const k = this.k; return this.useVel ? Math.hypot(k.vel.x, k.vel.z) : k.speed || 0; }
  get air() { const k = this.k; return !!k.airborne || k.mode === 'air' || k.mode === 'glide'; }
  get boosting() { return (this.k.boost?.time ?? 0) > 1e-6; }
  get drifting() { return !!this.k.drift?.active; }
  /** Height of the kart above the bench. */
  get clearance() { const g = this.bench.groundAt(this.k.pos, 5); return g ? this.k.pos.y - g.y : Infinity; }

  /** Controllers that leave `speed` empty are measured from `vel`. */
  calibrate() { const k = this.k; if (!k.speed && Math.hypot(k.vel.x, k.vel.z) > 1) this.useVel = true; }

  step(drive: Driver = {}) {
    const i = typeof drive === 'function' ? drive(this) : drive;
    Object.assign(this.input, EMPTY, i);
    this.sim.forced.set(0, this.input);
    this.sim.step();
    const k = this.k;
    if (!Number.isFinite(k.pos.x + k.pos.y + k.pos.z + k.heading)) throw new Error(`controller produced a non-finite pose at t=${this.t.toFixed(2)}s`);
  }
  drive(id: number, i: Partial<InputFrame>) { this.sim.forced.set(id, { ...EMPTY, ...i }); }

  run(sec: number, drive: Driver = {}, each?: () => void) {
    for (let n = ticks(sec); n > 0; n--) { this.step(drive); each?.(); }
  }
  /** Seconds until `done`, or null on timeout. */
  until(done: () => boolean, max: number, drive: Driver = {}, each?: () => void): number | null {
    const t0 = this.sim.tick;
    for (let n = ticks(max); n > 0; n--) {
      this.step(drive); each?.();
      if (done()) return (this.sim.tick - t0) * DT;
    }
    return null;
  }

  sample(t0 = 0): Sample {
    const k = this.k;
    return { t: this.t - t0, speed: this.v, x: k.pos.x, y: k.pos.y, z: k.pos.z, d: this.d, heading: k.heading, air: this.air, drift: this.drifting, level: k.drift?.level ?? 0, boost: this.boosting, mode: k.mode };
  }
  /** Records every tick from now on. */
  recorder(t0 = this.t) {
    const s: Sample[] = [this.sample(t0)];
    return Object.assign(() => { s.push(this.sample(t0)); }, { s });
  }

  since(t0: number, ...types: string[]) { return this.events.filter((e) => e.t >= t0 - 1e-9 && types.includes(e.type)); }
  boost(o: BoostOpts) { this.sim.controller.applyBoost(this.k, o, this.sim); }
  hit(o: HitOpts) { return this.sim.controller.applyHit(this.k, o, this.sim); }
}

const EMPTY = emptyInput();

/** Input-only cruise control. Releasing throttle and coasting works whether or not partial throttle caps speed. */
export function holdSpeed(v: number, extra: Partial<InputFrame> = {}, brake = false): (r: Rig) => Partial<InputFrame> {
  return (r) => (r.v < v ? { ...extra, throttle: 1 } : { ...extra, throttle: 0, brake: brake && r.v > v + 1 ? 1 : 0 });
}

/** Mean yaw rate (rad/s, +left) and path radius over a steady stretch of samples. */
export function turnOf(s: Sample[]) {
  let ang = 0, len = 0;
  for (let i = 1; i < s.length; i++) {
    ang += wrapAngle(s[i].heading - s[i - 1].heading);
    len += Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z);
  }
  const dt = s.length > 1 ? s[s.length - 1].t - s[0].t : 0;
  const yaw = dt > 0 ? ang / dt : 0;
  return { yaw, deg: yaw * DEG, speed: dt > 0 ? len / dt : 0, radius: Math.abs(ang) > 1e-4 ? len / Math.abs(ang) : Infinity };
}

/** Path in the frame of the first sample: [right, forward], so plots read as seen from above. */
export function localPath(s: Sample[]): [number, number][] {
  const o = s[0], fx = -Math.sin(o.heading), fz = -Math.cos(o.heading), lx = -Math.cos(o.heading), lz = Math.sin(o.heading);
  return thin(s.map((p) => { const dx = p.x - o.x, dz = p.z - o.z; return [-(dx * lx + dz * lz), dx * fx + dz * fz] as [number, number]; }));
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
export function thin(p: [number, number][], max = 160): [number, number][] {
  const q = p.filter((a) => Number.isFinite(a[0]) && Number.isFinite(a[1]));
  const step = Math.max(1, Math.ceil(q.length / max));
  const out = q.filter((_, i) => i % step === 0 || i === q.length - 1);
  return out.map(([x, y]) => [r4(x), r4(y)]);
}
export const curve = (s: Sample[], x: (s: Sample) => number, y: (s: Sample) => number) => thin(s.map((p) => [x(p), y(p)] as [number, number]));

export function interp(p: [number, number][], x: number) {
  if (x <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (x <= p[i][0]) { const [a, b] = p[i - 1], [c, d] = p[i]; return c === a ? d : b + ((d - b) * (x - a)) / (c - a); }
  return p[p.length - 1][1];
}
