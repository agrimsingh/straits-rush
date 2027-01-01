import {
  addCoins,
  applyBoost,
  collideKarts,
  setKnockObservers,
  createKart,
  holdForCountdown,
  stepKart,
  releaseFromCountdown,
  type KartMove,
} from './kart';
import { applyClass, type SpeedClassId } from './classes';
import { setAssist } from './moves/assist';
import { registeredFieldMoves, registeredMoves } from './moves';
import { tuning as liveTuning, type Tuning } from './tuning';
import { SIM_DT, SIM_HZ, type CoinState, type KartEvent, type KartInput, type KartState, type KartStats, type KartWorld, type Pose } from './types';

/** Per-tick hook over the whole field (slipstream etc.). */
export interface FieldMove {
  name: string;
  step(s: KartSession): void;
}

/** Ordered registry, filled by `src/sim/kart/moves/index.ts`. */
export const kartMoves: KartMove[] = registeredMoves;
export const fieldMoves: FieldMove[] = registeredFieldMoves;
setKnockObservers(kartMoves);

export interface SessionOptions {
  /** Seconds of countdown; 0 starts immediately. */
  countdown?: number;
  stats?: (KartStats | undefined)[];
  /** Greybox convenience: pressing useItem grants an item boost. */
  freeBoost?: boolean;
  tuning?: Tuning;
  /** false: collected coins never return (time trials). */
  coinRespawn?: boolean;
  /** Speed class for every kart; omitted leaves the stock multipliers. */
  speedClass?: SpeedClassId;
  /** Steering assist for all karts or per kart. Default off. */
  assist?: boolean | (boolean | undefined)[];
}

/** Minimal deterministic world of karts. The real race layer may call the lower-level functions instead. */
export interface KartSession {
  world: KartWorld;
  t: Tuning;
  tick: number;
  /** Ticks left before GO. */
  countdownTicks: number;
  karts: KartState[];
  coins: CoinState[];
  /** Events produced by the latest tick only. */
  events: KartEvent[];
  prevItem: boolean[];
  freeBoost: boolean;
  coinRespawn: boolean;
}

export function createSession(world: KartWorld, spawns: Pose[], o: SessionOptions = {}): KartSession {
  const t = o.tuning ?? liveTuning;
  const cd = o.countdown ?? 0;
  const karts = spawns.map((p, i) => createKart(i, p, o.stats?.[i]));
  for (const k of karts) {
    if (o.speedClass) applyClass(k, o.speedClass, t);
    if (Array.isArray(o.assist) ? o.assist[k.id] : o.assist) setAssist(k, true);
  }
  if (cd > 0) for (const k of karts) holdForCountdown(k, cd);
  return {
    world,
    t,
    tick: 0,
    countdownTicks: Math.round(cd * SIM_HZ),
    karts,
    coins: (world.coins ?? []).map((c) => ({ ...c, respawn: 0 })),
    events: [],
    prevItem: karts.map(() => false),
    freeBoost: o.freeBoost ?? false,
    coinRespawn: o.coinRespawn ?? true,
  };
}

/** `respawn` value of a coin that will not return. */
export const COIN_GONE = 1e9;

export function stepCoins(coins: CoinState[], karts: KartState[], events: KartEvent[], t: Tuning = liveTuning, respawn = true): void {
  const r2 = t.coins.radius * t.coins.radius;
  for (const c of coins) {
    if (c.respawn > 0) {
      if (c.respawn >= COIN_GONE) continue;
      c.respawn = Math.max(0, c.respawn - SIM_DT);
      continue;
    }
    for (const k of karts) {
      if (k.mode === 'recover' || k.mode === 'knocked') continue;
      const dx = k.pos.x - c.x;
      const dy = k.pos.y + 0.6 - c.y;
      const dz = k.pos.z - c.z;
      if (dx * dx + dy * dy + dz * dz <= r2) {
        c.respawn = respawn ? Math.max(SIM_DT, t.coins.respawn) : COIN_GONE;
        addCoins(k, 1, events, t);
        break;
      }
    }
  }
}

export function stepSession(s: KartSession, inputs: readonly KartInput[]): void {
  s.events.length = 0;
  s.tick++;
  if (s.countdownTicks > 0) {
    s.countdownTicks--;
    for (let i = 0; i < s.karts.length; i++) {
      const k = s.karts[i];
      k.timeToGo = s.countdownTicks / SIM_HZ;
      if (s.countdownTicks === 0) {
        if (inputs[i].throttle > 0.5 && k.launchCharge < 0) k.launchCharge = 0;
        releaseFromCountdown(k, s.events, s.t);
      }
    }
  }
  if (s.countdownTicks === 0) for (const f of fieldMoves) f.step(s);
  for (let i = 0; i < s.karts.length; i++) {
    const k = s.karts[i];
    const inp = inputs[i];
    if (s.freeBoost && inp.useItem && !s.prevItem[i] && k.mode !== 'countdown' && k.mode !== 'recover') {
      applyBoost(k, s.t.boost.itemDuration, 'item', s.events, 0, s.t);
    }
    s.prevItem[i] = inp.useItem;
    stepKart(k, inp, s.world, s.events, s.t, kartMoves);
  }
  collideKarts(s.karts, s.events, s.t);
  if (s.coins.length) stepCoins(s.coins, s.karts, s.events, s.t, s.coinRespawn);
}
