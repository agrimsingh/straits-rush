/**
 * RaceSim: the fixed-step container for one race. Pure and deterministic.
 *
 * Tick order:
 *   1. track.update
 *   2. reset kart.mods
 *   3. hooks.input        (AI writes inputs)
 *   4. hooks.preStep      (modifiers, countdown gating, effects)
 *   5. controller.step    for each kart, then progress (s, lateral) refresh
 *   6. controller.postStepAll (kart-vs-kart)
 *   7. hooks.postStep     (items, race flow)
 *   8. expire effects, drop dead entities, store prevInput
 *   9. hooks.lateStep
 */
import { Rng } from '../core/rng';
import { cloneV, type Vec3 } from '../core/math';
import {
  SIM_DT, MAX_KARTS, MAX_COINS, createKartState, emptyInput, neutralModifiers,
  type BoostSource, type DriftLevel, type HitKind, type InputFrame, type KartState, type SimEntity, type KartStats,
} from './types';
import type { SimEventMap, SimEventOf, SimEventType, TimedSimEvent } from './events';
import type { Pose, TrackRuntime } from './trackTypes';

export type RaceMode = 'race' | 'gp' | 'timetrial' | 'freeroam' | 'versus' | 'battle' | 'knockout' | (string & {});
export type RacePhase = 'intro' | 'countdown' | 'racing' | 'finished';

export interface RacerSetup {
  name?: string; racerId?: string; kartId?: string;
  kind?: KartState['kind']; stats?: Partial<KartStats>; assist?: boolean;
}

export interface RaceConfig {
  mode?: RaceMode;
  seed?: number | string;
  /** Number of karts when `racers` is omitted. Default 12. */
  kartCount?: number;
  racers?: RacerSetup[];
  laps?: number;
  /** Speed class label, e.g. 'relaxed', 'casual', 'standard', 'expert'. Interpreted by controller/hooks. */
  speedClass?: string;
  items?: boolean;
  /** Keep every event in sim.eventLog (for batch analysis). */
  recordEvents?: boolean;
  /** Skip countdown (tests, free roam). */
  skipCountdown?: boolean;
  options?: Record<string, any>;
}

/** Shared race status written by the race hook. */
export interface RaceStatus {
  phase: RacePhase;
  /** Seconds since the green light. */
  clock: number;
  /** Seconds left in countdown. */
  countdown: number;
  laps: number;
  /** Kart ids in finishing / current order. */
  order: number[];
}

export interface BoostOpts { duration: number; power?: number; source: BoostSource; level?: DriftLevel }
export interface HitOpts { kind: HitKind; source: string; by?: number; duration?: number; dir?: Vec3; speedFrac?: number; coinsLost?: number }

/** Implemented by src/sim/kart. One instance per sim, shared by all karts; keep per-kart data on KartState. */
export interface KartController {
  init?(kart: KartState, sim: SimApi): void;
  step(kart: KartState, input: Readonly<InputFrame>, dt: number, sim: SimApi): void;
  /** Kart-vs-kart interaction after all karts moved. */
  postStepAll?(dt: number, sim: SimApi): void;
  applyBoost(kart: KartState, opts: BoostOpts, sim: SimApi): void;
  /** Returns true if the hit landed. */
  applyHit(kart: KartState, opts: HitOpts, sim: SimApi): boolean;
  respawn(kart: KartState, sim: SimApi, pose?: Pose): void;
  teleport(kart: KartState, pose: Pose, sim: SimApi): void;
  /** Restore any private controller state after sim.restore(). */
  onRestore?(sim: SimApi): void;
  /** Nominal top speed for AI and HUD. */
  topSpeed?(kart: KartState, sim: SimApi): number;
}

/** Implemented by AI, items, race flow and track gimmicks. Use sim.data[id] for per-sim state. */
export interface StepHooks {
  id: string;
  /** Lower runs first. Suggested: race 0, ai 10, items 20. */
  order?: number;
  /** Exclusive role. A non-stub hook replaces stub hooks with the same slot. */
  slot?: string;
  stub?: boolean;
  /** Return false to opt out of this race. */
  enabled?(config: ResolvedRaceConfig, track: TrackRuntime): boolean;
  init?(sim: SimApi): void;
  input?(sim: SimApi, dt: number): void;
  preStep?(sim: SimApi, dt: number): void;
  postStep?(sim: SimApi, dt: number): void;
  lateStep?(sim: SimApi, dt: number): void;
  onEvent?(sim: SimApi, e: TimedSimEvent): void;
  onRestore?(sim: SimApi): void;
}

export interface ResolvedRaceConfig extends RaceConfig {
  mode: RaceMode; seed: number | string; laps: number; speedClass: string; items: boolean; options: Record<string, any>;
}

/** What controllers and hooks see. */
export interface SimApi {
  readonly config: ResolvedRaceConfig;
  readonly track: TrackRuntime;
  readonly controller: KartController;
  readonly karts: KartState[];
  readonly inputs: InputFrame[];
  readonly entities: SimEntity[];
  readonly status: RaceStatus;
  readonly rng: Rng;
  /** Per-system RNG streams, stable per name. */
  rngFor(name: string): Rng;
  readonly tick: number;
  /** Seconds since sim creation. */
  readonly time: number;
  /** Per-hook state bag keyed by hook id. Serializable values only. */
  readonly data: Record<string, any>;
  /** Non-serialized cross-hook services, e.g. sim.services.items. */
  readonly services: Record<string, any>;
  emit<T extends SimEventType>(type: T, payload: SimEventMap[T]): void;
  spawnEntity(init: Partial<SimEntity> & { type: string; pos: Vec3 }): SimEntity;
  destroyEntity(e: SimEntity): void;
  addCoins(kart: KartState, delta: number): void;
  kartsNear(pos: Vec3, radius: number): KartState[];
  setInput(id: number, input: Partial<InputFrame>): void;
  teleport(id: number, pose: Pose): void;
}

export class RaceSim implements SimApi {
  readonly config: ResolvedRaceConfig;
  readonly karts: KartState[] = [];
  readonly inputs: InputFrame[] = [];
  readonly entities: SimEntity[] = [];
  readonly status: RaceStatus;
  readonly rng: Rng;
  readonly data: Record<string, any> = {};
  readonly services: Record<string, any> = {};
  readonly hooks: StepHooks[];
  readonly forced = new Map<number, Partial<InputFrame>>();
  tick = 0;
  time = 0;
  /** Full history when config.recordEvents. */
  readonly eventLog: TimedSimEvent[] = [];
  private pending: TimedSimEvent[] = [];
  private listeners = new Set<(e: TimedSimEvent) => void>();
  private streams = new Map<string, Rng>();
  private nextEntity = 1;

  constructor(readonly track: TrackRuntime, readonly controller: KartController, hooks: StepHooks[] = [], config: RaceConfig = {}) {
    const mode = config.mode ?? 'race';
    this.config = {
      ...config, mode, seed: config.seed ?? 1,
      laps: config.laps ?? track.def.laps,
      speedClass: config.speedClass ?? 'standard',
      items: config.items ?? (mode !== 'timetrial' && mode !== 'freeroam'),
      options: config.options ?? {},
    };
    this.rng = new Rng(this.config.seed);
    this.status = { phase: 'racing', clock: 0, countdown: 0, laps: this.config.laps, order: [] };
    this.hooks = resolveHooks(hooks).filter((h) => !h.enabled || h.enabled(this.config, track));

    const solo = mode === 'timetrial' || mode === 'freeroam';
    const count = Math.min(MAX_KARTS, config.racers?.length ?? config.kartCount ?? (solo ? 1 : MAX_KARTS));
    for (let i = 0; i < count; i++) {
      const r = config.racers?.[i] ?? {};
      const pose = track.spawnPose(i);
      const k = createKartState(i, { kind: r.kind ?? (i === 0 ? 'player' : 'ai'), assist: r.assist ?? false });
      if (r.name) k.name = r.name;
      if (r.racerId) k.racerId = r.racerId;
      if (r.kartId) k.kartId = r.kartId;
      Object.assign(k.stats, r.stats);
      k.pos = cloneV(pose.pos);
      k.heading = pose.heading;
      this.refreshProgress(k, false);
      k.groundY = track.groundAt(k.pos)?.y ?? k.pos.y;
      this.karts.push(k);
      this.inputs.push(emptyInput());
      this.status.order.push(i);
      controller.init?.(k, this);
    }
    for (const h of this.hooks) h.init?.(this);
  }

  rngFor(name: string): Rng {
    let r = this.streams.get(name);
    if (!r) this.streams.set(name, (r = new Rng(`${this.config.seed}:${name}`)));
    return r;
  }

  emit<T extends SimEventType>(type: T, payload: SimEventMap[T]): void {
    const e = { ...payload, type, tick: this.tick, time: this.time } as unknown as TimedSimEvent;
    this.pending.push(e);
    if (this.config.recordEvents) this.eventLog.push(e);
    for (const h of this.hooks) h.onEvent?.(this, e);
    for (const fn of this.listeners) fn(e);
  }
  on(fn: (e: TimedSimEvent) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  onType<T extends SimEventType>(type: T, fn: (e: SimEventOf<T>) => void): () => void {
    return this.on((e) => { if (e.type === type) fn(e as unknown as SimEventOf<T>); });
  }
  /** Take and clear events emitted since the last drain. */
  drainEvents(): TimedSimEvent[] { const out = this.pending; this.pending = []; return out; }

  spawnEntity(init: Partial<SimEntity> & { type: string; pos: Vec3 }): SimEntity {
    const e: SimEntity = { id: this.nextEntity++, vel: { x: 0, y: 0, z: 0 }, heading: 0, radius: 1, owner: -1, alive: true, active: true, age: 0, ...init, pos: cloneV(init.pos), data: init.data ?? {} };
    e.id = this.nextEntity - 1;
    this.entities.push(e);
    this.emit('entitySpawn', { entity: e.id, entityType: e.type });
    return e;
  }
  destroyEntity(e: SimEntity): void {
    if (!e.alive) return;
    e.alive = false;
    this.emit('entityDestroy', { entity: e.id, entityType: e.type, pos: cloneV(e.pos) });
  }
  addCoins(kart: KartState, delta: number): void {
    const next = Math.max(0, Math.min(MAX_COINS, kart.coins + delta));
    const d = next - kart.coins;
    kart.coins = next;
    if (delta !== 0) this.emit('coin', { kart: kart.id, total: next, delta: d });
  }
  kartsNear(pos: Vec3, radius: number): KartState[] {
    const r2 = radius * radius;
    return this.karts.filter((k) => {
      const dx = k.pos.x - pos.x, dy = k.pos.y - pos.y, dz = k.pos.z - pos.z;
      return dx * dx + dy * dy + dz * dz <= r2;
    });
  }

  setInput(id: number, input: Partial<InputFrame>): void { if (this.inputs[id]) Object.assign(this.inputs[id], input); }
  teleport(id: number, pose: Pose): void {
    const k = this.karts[id];
    if (!k) return;
    this.controller.teleport(k, pose, this);
    this.refreshProgress(k, false);
  }

  private refreshProgress(k: KartState, hinted: boolean) {
    const p = hinted ? this.track.project(k.pos, k.s, k.route) : this.track.project(k.pos);
    const isBranch = (r: string) => r !== 'main' && r !== this.track.def.main.id;
    if (hinted && p.route !== k.route) {
      if (isBranch(k.route)) this.emit('shortcutExit', { kart: k.id, shortcut: k.route });
      if (isBranch(p.route)) this.emit('shortcut', { kart: k.id, shortcut: p.route });
    }
    k.s = p.s; k.lateral = p.lateral; k.route = p.route;
  }

  step(n = 1): void {
    for (let i = 0; i < n; i++) this.stepOnce();
  }
  stepSeconds(sec: number): void { this.step(Math.round(sec / SIM_DT)); }

  private stepOnce(): void {
    const dt = SIM_DT;
    this.track.update?.(dt, this.time);
    const neutral = neutralModifiers();
    for (const k of this.karts) Object.assign(k.mods, neutral);
    for (const h of this.hooks) h.input?.(this, dt);
    // Inputs forced through this map (replays, tests) override hooks.
    for (const [i, o] of this.forced) this.setInput(i, o);
    for (const h of this.hooks) h.preStep?.(this, dt);
    for (const k of this.karts) {
      this.controller.step(k, this.inputs[k.id], dt, this);
      this.refreshProgress(k, true);
    }
    this.controller.postStepAll?.(dt, this);
    for (const h of this.hooks) h.postStep?.(this, dt);
    if (this.status.phase === 'racing' || this.status.phase === 'finished') this.status.clock += dt;

    for (const k of this.karts) {
      if (k.effects.length) {
        for (const e of k.effects) e.time -= dt;
        k.effects = k.effects.filter((e) => e.time > 0);
      }
      Object.assign(k.prevInput, this.inputs[k.id]);
    }
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      if (!e.alive) this.entities.splice(i, 1); else e.age += dt;
    }
    for (const h of this.hooks) h.lateStep?.(this, dt);
    this.tick++;
    this.time = this.tick * dt;
  }

  /** Deep, serializable snapshot. */
  snapshot(): SimSnapshot {
    const streams: Record<string, number[]> = {};
    for (const [k, r] of this.streams) streams[k] = r.getState();
    return JSON.parse(JSON.stringify({
      tick: this.tick, status: this.status, karts: this.karts, inputs: this.inputs, entities: this.entities,
      data: this.data, rng: this.rng.getState(), streams, nextEntity: this.nextEntity,
    }));
  }
  /** Restore in place, keeping KartState object identities. */
  restore(src: SimSnapshot): void {
    const s: SimSnapshot = JSON.parse(JSON.stringify(src));
    this.tick = s.tick; this.time = s.tick * SIM_DT;
    Object.assign(this.status, s.status);
    s.karts.forEach((k, i) => this.karts[i] && Object.assign(this.karts[i], k));
    s.inputs.forEach((inp, i) => this.inputs[i] && Object.assign(this.inputs[i], inp));
    this.entities.splice(0, this.entities.length, ...s.entities);
    for (const k of Object.keys(this.data)) delete this.data[k];
    Object.assign(this.data, s.data);
    this.rng.setState(s.rng);
    for (const [k, st] of Object.entries(s.streams)) this.rngFor(k).setState(st as any);
    this.nextEntity = s.nextEntity;
    this.pending = [];
    this.controller.onRestore?.(this);
    for (const h of this.hooks) h.onRestore?.(this);
  }
}

export interface SimSnapshot {
  tick: number; status: RaceStatus; karts: KartState[]; inputs: InputFrame[]; entities: SimEntity[];
  data: Record<string, any>; rng: [number, number, number, number]; streams: Record<string, number[]>; nextEntity: number;
}

export function resolveHooks(hooks: StepHooks[]): StepHooks[] {
  const taken = new Set(hooks.filter((h) => h.slot && !h.stub).map((h) => h.slot));
  return hooks
    .filter((h) => !(h.stub && h.slot && taken.has(h.slot)))
    .sort((a, b) => (a.order ?? 50) - (b.order ?? 50) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
