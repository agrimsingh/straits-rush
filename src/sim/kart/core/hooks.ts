import { clamp, setClass } from '../kart';
import type { KartStats as HandlingStats, KartState as HandlingState } from '../types';
import type { ResolvedRaceConfig, SimApi } from '../../sim';
import type { KartState as CoreKart, KartStats as CoreStats } from '../../types';

export interface SetupContext {
  config: ResolvedRaceConfig;
  kart: CoreKart;
  state: HandlingState;
  sim: SimApi;
}
/** Adjust `ctx.state` (class, stats) after the default mapping. Runs on init and whenever kart.stats change. */
export type SetupHook = (ctx: SetupContext) => void;

const hooks: SetupHook[] = [];

/** Plug in class or roster application. `src/sim/kart/classes.ts` is imported by the controller, so a call there is enough. */
export function registerSetupHook(fn: SetupHook): () => void {
  hooks.push(fn);
  return () => {
    const i = hooks.indexOf(fn);
    if (i >= 0) hooks.splice(i, 1);
  };
}

export function mapStats(s: CoreStats, into: HandlingStats): HandlingStats {
  into.topSpeed = s.topSpeed ?? 1;
  into.accel = s.accel ?? 1;
  into.handling = s.handling ?? 1;
  into.mass = Math.max(0.1, s.weight ?? 1);
  into.charge = s.drift ?? 1;
  into.traction = clamp((s.grip ?? 1) * (s.offroad ?? 1), 0.1, 4);
  const bd = (s as CoreComboStats).boostDuration;
  if (bd !== undefined || into.boostDuration !== undefined) into.boostDuration = bd ?? 1;
  return into;
}

/** Core stats plus the drift boost length scale, which core stats have no slot for. */
export type CoreComboStats = CoreStats & { boostDuration?: number };

export function toCoreStats(s: HandlingStats): CoreComboStats {
  return { topSpeed: s.topSpeed, accel: s.accel, handling: s.handling, grip: s.traction, weight: s.mass, drift: s.charge, offroad: 1, water: 1, air: 1, boostDuration: s.boostDuration ?? 1 };
}

export function runSetup(ctx: SetupContext, classes: object): void {
  mapStats(ctx.kart.stats, ctx.state.stats);
  if (hooks.length) {
    for (const h of hooks) h(ctx);
    return;
  }
  // Picks up applyClass from classes.ts even without explicit registration.
  const auto = (classes as { applyClass?: (k: HandlingState, id: string) => unknown }).applyClass;
  if (typeof auto === 'function') auto(ctx.state, ctx.config.speedClass);
  else setClass(ctx.state, 1);
}
