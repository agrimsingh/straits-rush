// Measures an engine KartController on flat ground so AI and items adapt to any handling model.
import { RaceSim, type KartController, type RaceConfig, type SimApi } from '../../sim';
import type { InputFrame, KartStats as CoreStats } from '../../types';
import { createFallbackController } from '../../fallback/controller';
import { boostMultFor, defaultTuning, type BoostSource, type KartStats as ViewStats, type Tuning } from '../kart';
import { controllerFactory, type ControllerFactory } from './discover';
import { flatTrack } from './track';

/** Shape published by the handling controller on `sim.services.handling`. Consumed by duck typing. */
export interface NativeHandling {
  state(id: number): any;
  tuning: any;
  onEvent?(fn: (e: any) => void): () => void;
  statsFor?(racerId: string, kartId: string): Partial<CoreStats> & { boostDuration?: number; mass?: number; traction?: number; charge?: number };
  classSpec?(id: string): { id?: string; speedScale: number; topSpeed?: number; mods?: Record<string, number> };
}

/** Handling's own class for this race, when the controller applies classes itself. */
export function nativeClass(sim: SimApi, id: string, fallbackScale: number): { scale: number; topSpeed: number; mods: Record<string, number> } | null {
  const n = nativeOf(sim);
  if (!n || n.tuning.classes?.enabled === false) return null;
  const k = n.state(0);
  const spec = typeof n.classSpec === 'function' ? n.classSpec(id) : null;
  if (spec && spec.speedScale > 0) return { scale: spec.speedScale, topSpeed: spec.topSpeed ?? n.tuning.speed.topSpeed * spec.speedScale, mods: { ...(spec.mods ?? k.cls) } };
  const scale: number = k.speedScale ?? 1;
  return scale !== 1 || fallbackScale === 1 ? { scale, topSpeed: (n.tuning.speed?.topSpeed ?? 28) * scale, mods: { ...k.cls } } : null;
}

/** Handling's stats for a combination, in both shapes. */
export function nativeStats(sim: SimApi, racer: string, kart: string): { view: ViewStats; core: Partial<CoreStats> } | null {
  const s = nativeOf(sim)?.statsFor?.(racer, kart);
  if (!s) return null;
  return { core: s, view: { topSpeed: s.topSpeed ?? 1, accel: s.accel ?? 1, handling: s.handling ?? 1, mass: s.weight ?? s.mass ?? 1, traction: s.grip ?? s.traction ?? 1, charge: s.drift ?? s.charge ?? 1, ...(s.boostDuration !== undefined && { boostDuration: s.boostDuration }) } };
}
export function nativeOf(sim: SimApi): NativeHandling | undefined {
  const n = sim.services.handling;
  return n && typeof n.state === 'function' && n.tuning?.boost && n.state(0) && 'driftDir' in n.state(0) ? n : undefined;
}

export interface Handling {
  t: Tuning;
  /** True when the controller scales speed by class itself. */
  ownClass: boolean;
  /** True when the controller applies coin bonuses and hits as specified. */
  exactHits: boolean;
  native: boolean;
  toPower(mult: number, src: BoostSource): number | undefined;
  fromPower(power: number): number;
}

const cache = new Map<string, Handling>();

const made: ControllerFactory[] = [];
export function makeController(cfg: RaceConfig): KartController {
  const f = controllerFactory();
  if (!made.includes(f)) made.push(f);
  return f(cfg);
}

function factoryFor(c: KartController): ControllerFactory | null {
  const sig = String(c.step);
  for (const f of [controllerFactory(), ...made, createFallbackController as ControllerFactory]) if (String(f({}).step) === sig) return f;
  return null;
}

function merge(dst: any, src: any) {
  if (!src || typeof src !== 'object') return;
  for (const k of Object.keys(dst)) {
    if (src[k] === undefined) continue;
    if (Array.isArray(dst[k])) dst[k] = [...src[k]];
    else if (typeof dst[k] === 'object') merge(dst[k], src[k]);
    else dst[k] = src[k];
  }
}

export function handlingOf(sim: SimApi): Handling {
  const n = nativeOf(sim);
  if (n) {
    const t = defaultTuning();
    merge(t, n.tuning);
    const k = n.state(0), classes = n.tuning.classes?.enabled !== false;
    const ownClass = classes && (typeof n.classSpec === 'function' || (k.speedScale ?? 1) !== 1 || (k.cls?.boostGain ?? 1) !== 1);
    return { t, native: true, ownClass, exactHits: true,
      toPower: (m, src) => (m - 1) / Math.max(0.01, boostMultFor(src === 'none' ? 'glide' : src, t) - 1),
      fromPower: (p) => 1 + (t.boost.otherMult - 1) * p };
  }
  const c = sim.controller;
  const key = String(c.step) + String(c.applyBoost);
  let h = cache.get(key);
  if (!h) {
    const t = defaultTuning(), f = factoryFor(c);
    h = f ? measure(f, t) : { t, native: false, ownClass: true, exactHits: false, toPower: () => undefined, fromPower: (p) => (p > 1.01 ? p : t.boost.otherMult) };
    cache.set(key, h);
  }
  return h;
}

function measure(f: ControllerFactory, t: Tuning): Handling {
  const track = flatTrack();
  const sim = (speedClass = 'standard') => new RaceSim(track, f({ speedClass, mode: 'freeroam' }), [], { speedClass, mode: 'freeroam', skipCountdown: true, kartCount: 1 });
  const run = (s: RaceSim, sec: number, inp: Partial<InputFrame>) => {
    s.setInput(0, { throttle: 1, brake: 0, steer: 0, drift: false, pitch: 0, ...inp });
    s.stepSeconds(sec);
    return s.karts[0];
  };
  const topOf = (s: RaceSim) => s.controller.topSpeed?.(s.karts[0], s) ?? run(s, 12, {}).speed;
  const s0 = sim();
  const k = s0.karts[0];
  const top = topOf(s0);
  t.speed.topSpeed = top;
  const ownClass = Math.abs(topOf(sim('relaxed')) / top - 1) > 0.05;
  s0.addCoins(k, 5);
  const perCoin = (s0.controller.topSpeed?.(k, s0) ?? top) / top - 1;
  s0.addCoins(k, -5);
  if (perCoin > 0) t.coins.speedPerCoin = perCoin / 5;

  run(s0, 8, {});
  const base = k.speed > top * 0.5 ? k.speed : top;
  const snap = s0.snapshot();
  const reset = () => s0.restore(snap);
  const deg = (r: number) => (Math.abs(r) * 180) / Math.PI;

  run(s0, 1, { steer: 1 });
  if (Math.abs(k.yawRate) > 0.1) t.steer.yawRateDeg = deg(k.yawRate);

  const drift = (bias: number, sec: number) => {
    reset();
    run(s0, 0.7, { steer: 0.8, drift: true });
    if (!k.drift.active) return null;
    const times: number[] = [];
    const n = Math.round(sec * 120);
    s0.setInput(0, { steer: bias });
    for (let i = 0; i < n && k.drift.active; i++) {
      s0.step();
      while (k.drift.level > times.length) times.push((i + 1) / 120);
    }
    return { yaw: deg(k.yawRate), times };
  };
  const tight = drift(1, 6);
  if (tight) {
    t.drift.yawTightDeg = tight.yaw;
    if (tight.times.length === 3) t.drift.chargeThresholds = tight.times.map((v) => v + 0.4);
    const wide = drift(-1, 1.2), mid = drift(0, 3);
    if (wide) t.drift.yawWideDeg = wide.yaw;
    if (mid) {
      t.drift.yawNeutralDeg = mid.yaw;
      if (mid.times[0]) t.drift.chargeSlowRate = Math.min(1, Math.max(0.2, ((tight.times[0] ?? 1) + 0.4) / (mid.times[0] + 0.4)));
    }
  } else {
    t.drift.yawTightDeg = t.steer.yawRateDeg; t.drift.yawNeutralDeg = t.steer.yawRateDeg * 0.7; t.drift.yawWideDeg = t.steer.yawRateDeg * 0.4;
  }

  const boosted = (power?: number) => {
    reset();
    s0.controller.applyBoost(k, { duration: 3, source: 'item', ...(power === undefined ? {} : { power }) }, s0);
    return { m: run(s0, 1.5, {}).speed / base, p: k.boost.power };
  };
  const d = boosted(), a = boosted(1), b = boosted(1.5);
  t.boost.itemMult = d.m;
  const slope = (b.m - a.m) / 0.5;
  const ok = slope > 0.05 && slope < 5;
  return {
    t, native: false, ownClass, exactHits: false,
    // Kept close to the probed range; unknown mappings use the controller default.
    toPower: (m) => (ok ? Math.max(0.05, 1 + (m - a.m) / slope) : undefined),
    fromPower: (p) => (ok ? Math.min(2, Math.max(1, a.m + (p - 1) * slope)) : d.m),
  };
}
