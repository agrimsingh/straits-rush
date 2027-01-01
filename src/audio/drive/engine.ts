import type { KFrame } from './frame';

/** Upper speed (fraction of top) of each virtual gear. */
const GEARS = [0.28, 0.46, 0.64, 0.82, 1];
/** Cruise leaves headroom so a boost can lift the revs clearly. */
export const CRUISE_RPM = 0.62;

export interface EngineState {
  rpm: number; load: number; gear: number; shift: number; lift: number; prevS: number; acc: number; th: number; seeded: boolean;
  /** Smoothed 0..1 boost intensity and an onset surge. */
  boost: number; kick: number;
}
export const engineState = (): EngineState => ({ rpm: 0.05, load: 0, gear: 0, shift: 0, lift: 1, prevS: 0, acc: 0, th: 0, seeded: false, boost: 0, kick: 0 });

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const toward = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

function gearRpm(frac: number, g: number) {
  const lo = g ? GEARS[g - 1] : 0, hi = GEARS[g];
  const a = g ? 0.36 + g * 0.03 : 0.18, b = g === 4 ? CRUISE_RPM : 0.68 + g * 0.02;
  return a + (b - a) * clamp((frac - lo) / (hi - lo), -0.3, 1.3);
}
/** While boosting the revs climb past cruise without shift drops, in step with the extra speed. */
const boostRpm = (frac: number) => (frac <= 1 ? clamp(0.48 + frac * 0.24, 0.6, 0.72) : 0.72 + 0.28 * (1 - Math.exp(-(frac - 1) * 3.6)));

/**
 * Virtual gearbox. Mutates `e`; returns 'shift' on an upshift, 'overrun' on lifting off at high revs.
 * `revBias` 0..1 adds grid revs for karts without input.
 */
export function stepEngine(e: EngineState, k: KFrame, dt: number, revBias = 0): '' | 'shift' | 'overrun' {
  const frac = Math.abs(k.s) / Math.max(5, k.top);
  let ev: '' | 'shift' | 'overrun' = '';
  if (!e.seeded) { e.seeded = true; e.prevS = k.s; while (e.gear < 4 && frac > GEARS[e.gear]) e.gear++; e.rpm = frac < 0.02 ? 0.04 : gearRpm(frac, e.gear); }
  if (dt > 0) { e.acc = toward(e.acc, clamp((k.s - e.prevS) / dt, -40, 40), 6, dt); e.prevS = k.s; }
  // Karts that expose no throttle infer it from acceleration.
  let th = k.th >= 0 ? k.th : k.grid ? revBias : k.m === 'air' ? e.th : e.acc > 0.8 || (frac > 0.9 && e.acc > -1.5) || (k.s < -1 && e.acc < 0) ? 1 : 0;
  if (k.grid && revBias) th = Math.max(th, revBias);
  const boosting = k.bo > 0 && k.m !== 'recover' && !k.spin;
  if (boosting) th = 1;
  e.shift = Math.max(0, e.shift - dt);
  e.boost = toward(e.boost, boosting ? 1 : 0, boosting ? 14 : 2.5, dt);
  e.kick = toward(e.kick, 0, 5, dt);

  let target: number, rate = 9, load = th;
  const free = k.grid || (k.m === 'air' && (k.air > 0.25 || !k.hop) && k.air > 0.12) || k.m === 'glide' || k.m === 'recover';
  if (k.m === 'recover') { target = 0.08; load = 0; rate = 3; }
  else if (free) {
    target = k.m === 'glide' ? 0.25 + th * 0.2 : 0.06 + th * (k.grid ? 0.62 : 0.8);
    rate = target > e.rpm ? (k.grid ? 5 : 4) : 2.5;
    load = th * (k.m === 'glide' ? 0.3 : 0.7);
  } else {
    if (k.s < -0.5) { e.gear = 0; th = k.br > 0 ? k.br : th; load = th; }
    if (e.gear < 4 && frac > GEARS[e.gear] && e.shift <= 0) { e.gear++; if (!boosting) { e.shift = 0.14; if (load > 0.3) ev = 'shift'; } }
    else if (e.gear > 0 && frac < GEARS[e.gear - 1] - 0.1) e.gear--;
    target = gearRpm(frac, e.gear);
    if (e.gear === 0 && frac < 0.12) target = 0.04 + (target - 0.04) * (frac / 0.12) * 0.6 + th * 0.22; // clutch slip off the line
    if (k.dr >= 0) target += 0.05;
    if (k.spin) { target = 0.3; load = 0.2; }
    if (e.shift > 0) { rate = 18; load *= 0.25; }
  }
  if (e.boost > 0.001 && k.m !== 'recover') {
    const up = boostRpm(frac) - (k.m === 'glide' ? 0.25 : 0);
    target += (Math.max(target, up) - target) * e.boost;
    if (boosting) { rate = 12; load = 1; }
  }
  target = clamp(target, 0, 1);
  if (e.th > 0.5 && th < 0.2 && e.rpm > 0.5 && !free && !ev) ev = 'overrun';
  e.th = th;
  e.rpm = toward(e.rpm, target, rate, dt);
  e.load = toward(e.load, clamp(load, 0, 1), 14, dt);
  // Slight extra stretch on top of the rev climb, with a surge at onset.
  e.lift = 1 + 0.04 * e.boost + 0.04 * e.kick;
  return ev;
}
