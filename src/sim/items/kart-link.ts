// The only place item code affects a kart. Everything goes through the adapter in race/kart.ts.
import { createFallbackController } from '../fallback/controller';
import { buildCourse, type Course } from '../race/course';
import { controllerFactory } from '../race/engine/discover';
import {
  addCoins, applyBoost, contactsByController, endBoost, flatWorld, knockKart, neutralInput, placeKart,
  type KartEvent, type KartState, type KnockKind, type Tuning,
} from '../race/kart';
import { coreOf, createRace, stepRace } from '../race/race';
import { makeGrid } from '../race/roster';
import type { Race } from '../race/types';

export interface Bridge { kt: Tuning; kev: KartEvent[] }

/** `mult` is the multiplier before class compensation, which the adapter applies. */
export const boost = (b: Bridge, k: KartState, seconds: number, mult: number): void => applyBoost(k, seconds, 'item', b.kev, 0, b.kt, mult);
export const stopBoost = (b: Bridge, k: KartState): void => endBoost(k, b.kev);
/** Keep a sustained speed-up running whenever no other boost is active. */
export function rush(b: Bridge, k: KartState, seconds: number, mult: number): void {
  if (seconds > 0.05 && (k.boostTime <= 0 || k.boostSource === 'coin')) boost(b, k, seconds, mult);
}
export function endRush(b: Bridge, k: KartState): void {
  if (k.boostTime > 0 && k.boostSource === 'item') endBoost(k, b.kev);
}

export const strike = (b: Bridge, k: KartState, seconds: number, speedFrac: number, coinsLost: number, kind: KnockKind, source: string, by: number): boolean =>
  knockKart(k, seconds, b.kev, b.kt, { speedFrac, coinsLost, kind, source, by });

/** Cost and public event of a hit that deliberately skips knockKart. */
export function softStrike(b: Bridge, race: Race, k: KartState, coins: number, kind: KnockKind, source: string, by: number): void {
  endBoost(k, b.kev);
  if (coins > 0 && k.coins > 0) addCoins(k, -Math.min(coins, k.coins), b.kev, b.kt);
  race.sim.emit('hit', { kart: k.id, kind, source, blocked: false, ...(by >= 0 ? { by } : {}) });
}

export const giveCoins = (b: Bridge, k: KartState, n: number): void => addCoins(k, n, b.kev, b.kt);
export function setInvincible(k: KartState, seconds: number): void { k.invulnTime = seconds; }
/** True when the controller knocks rivals that touch an invincible kart. */
export const controllerContacts = (k: KartState): boolean => contactsByController(k);

/** Attacker recorded by the controller for its own contact knock, -1 if unknown. */
export function knockerOf(race: Race, id: number): number {
  for (const f of race.racers[id].body.effects) if (f.source === 'invincible' && f.byKart !== undefined) return f.byKart;
  return -1;
}

/** Raise the kart's external push along (nx, nz) to at least `speed`. */
export function push(k: KartState, nx: number, nz: number, speed: number): void {
  const have = k.knock.x * nx + k.knock.z * nz;
  if (have < speed) { k.knock.x += nx * (speed - have); k.knock.z += nz * (speed - have); }
}

export const coinCap = (t: Tuning): number => t.coins.max;
export const boosting = (k: KartState) => k.boostTime > 0 && k.boostSource !== 'coin' && k.boostMult > 1.05;
export const grounded = (k: KartState) => k.mode === 'ground';
export const absent = (k: KartState) => k.mode === 'recover' || k.mode === 'countdown';
export const riding = (k: KartState) => k.mode === 'glide' || k.mode === 'rail';
/** On a rail or wall, where the kart cannot steer sideways. */
export const railed = (k: KartState) => k.mode === 'rail' || k.mode === 'wall';
export const bumpRadius = (t: Tuning): number => t.bump.radius;
/** speedScale that makes the cap `m` x top speed without stacking on a boost. */
export const scaleFor = (k: KartState, m: number): number => Math.max(1, m / (k.boostTime > 0 ? Math.max(1, k.boostMult) : 1));

// ---- bench

export const controllerKey = (race: Race): string => String(race.sim.controller.step) + String(race.sim.controller.applyHit);
export interface Bench { /** Seconds lost over the window after a knock from top speed. */ loss(stun: number, frac: number): number; dispose(): void }

let flat: Course | null = null;

/** A private one-kart race on the same controller, to measure what a knock costs. */
export function makeBench(race: Race, window: number): Bench | null {
  const sig = String(race.sim.controller.step);
  let controller = controllerFactory()({ speedClass: race.speedClass.id });
  if (String(controller.step) !== sig) {
    controller = createFallbackController();
    if (String(controller.step) !== sig) return null;
  }
  flat ??= buildCourse({ id: 'items_bench', name: 'Bench', closed: false, smooth: false, startP: 50, main: [{ x: 0, z: 100, halfWidth: 500 }, { x: 0, z: -2000, halfWidth: 500 }], pickups: [] }, flatWorld());
  const lab = createRace({
    course: flat, controller, classId: race.speedClass.id, countdown: 0, equalStats: true, items: { enabled: false }, timeLimit: Infinity, finishGrace: Infinity,
    entrants: makeGrid(1, [], 1).map((e) => ({ ...e, controller: 'human' as const })),
  });
  const r = lab.racers[0], k = r.kart, home = flat.poseAt(0, 100, 0);
  const inp = [{ ...neutralInput(), throttle: 1 }];
  const tick = () => { r.dist = 0; stepRace(lab, inp); };
  const dispose = () => coreOf(lab.sim)?.bridge.dispose();
  placeKart(k, home, 0);
  const N = 120 * 7;
  const sp = new Float64Array(N + 1), dist = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) { tick(); sp[i] = k.speed; dist[i] = dist[i - 1] + k.speed / 120; }
  const top = sp[N];
  if (!(top > 5)) { dispose(); return null; }
  const W = Math.round(window * 120);
  return {
    dispose,
    loss(stun, frac) {
      placeKart(k, home, top);
      if (!knockKart(k, stun, lab.session.events, lab.session.t, { speedFrac: frac, coinsLost: 0, kind: 'spinout' })) return NaN;
      const n = Math.min(W, Math.ceil(stun * 120) + 2);
      let d = 0;
      for (let i = 0; i < n; i++) { tick(); d += Math.max(0, k.speed) / 120; }
      let lo = 0, hi = N;
      while (lo < hi) { const m = (lo + hi) >> 1; if (sp[m] < k.speed) lo = m + 1; else hi = m; }
      const end = Math.min(N, lo + W - n);
      d += dist[end] - dist[lo] + ((W - n - (end - lo)) * top) / 120;
      return window - d / top;
    },
  };
}
