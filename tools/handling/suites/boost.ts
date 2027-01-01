// Stage A: drift charge, boosts, launch.
import { SIM_DT, SIM_HZ, type DriftLevel } from '../../../src/sim/kart/types';
import { surfaceWorld } from '../lib/fixtures';
import { GAS, type Driver, type Input, type Rig } from '../lib/rig';
import type { Ctx, Pt, Suite } from '../lib/suite';
import { chargeGain, driftInput, fastChargeStick, threshold } from './drive';

function chargeTimes(ctx: Ctx, bias: number, name?: string): number[] {
  const r = ctx.cruising();
  if (!r.startDrift()) return [NaN, NaN, NaN];
  const t0 = r.time - SIM_DT;
  const pts: Pt[] = [[0, 0]];
  r.onStep = (q) => pts.push([q.time - t0, q.k.charge]);
  r.until((q) => q.k.driftLevel >= 3 || q.k.driftDir === 0, driftInput(bias), 20);
  if (name) ctx.plot(`charge.${name}`, pts, 6);
  const ev = r.all('chargeLevel');
  const times = [1, 2, 3].map((l) => {
    const e = ev.find((x) => x.level >= l);
    return e ? e.time - t0 : NaN;
  });
  if (name && times.every(Number.isFinite)) ctx.plot(`chargeMarks.${name}`, times.map((t, i) => [t, i + 1]));
  return times;
}

/**
 * Follow a boost. Call right after the tick on which it started.
 * Duration counts every tick during which the boost applied.
 */
export function trackBoost(ctx: Ctx, r: Rig, name?: string, before?: number, input: Driver | Driver[] = GAS) {
  const top = ctx.topSpeed();
  const v0 = before ?? r.k.speed;
  const t0 = r.time - SIM_DT;
  const nominal = r.k.boostMult;
  const pts: Pt[] = [[0, v0 / top], [SIM_DT, r.k.speed / top]];
  const atCap = () => r.k.speed >= top * nominal - 0.05;
  let peak = r.k.speed;
  let n = 1;
  let ramp: number | null = atCap() ? SIM_DT : null;
  r.onStep = (q) => pts.push([q.time - t0, q.k.speed / top]);
  while (r.k.boostTime > 0 && n < 20 * SIM_HZ) {
    r.stepAll(input);
    if (r.k.boostTime > 0) n++;
    peak = Math.max(peak, r.k.speed);
    if (ramp === null && atCap()) ramp = r.time - t0;
  }
  const decay = r.k.speed <= top + 0.02 ? 0 : r.until((q) => q.k.speed <= top + 0.02, input, 15);
  const elapsed = r.time - t0;
  if (name) {
    r.run(0.4, input);
    ctx.plot(`boost.${name}`, pts, 3);
  }
  r.onStep = undefined;
  return {
    duration: n * SIM_DT,
    // A boost too short to reach its cap reports the cap it was chasing.
    mult: ramp === null ? nominal : peak / top,
    peak: peak / top,
    elapsed: name ? elapsed + 0.4 : elapsed,
    ramp,
    decay,
  };
}

export function chargeTo(r: Rig, level: DriftLevel): boolean {
  return r.startDrift() && r.until((q) => q.k.driftLevel >= level || q.k.driftDir === 0, driftInput(1), 15) !== null && r.k.driftLevel >= level;
}

export const boost: Suite = {
  id: 'boost',
  stage: 'A',
  keys: ['boost.chargeTime', 'boost.slowChargeScale', 'boost.fastChargeStickThreshold', 'boost.duration', 'boost.multiplier',
    'boost.rampUpTime', 'boost.decayTime', 'boost.itemDuration', 'boost.itemMultiplier', 'boost.padDuration', 'boost.padMultiplier',
    'boost.fastChargeHysteresis', 'boost.timeSaved', 'assist.maxTier', 'assist.maxTierStandard'],
  measure(ctx) {
    const fast = chargeTimes(ctx, 1, 'fast');
    const slow = chargeTimes(ctx, 0, 'slow');
    ctx.set('boost.chargeTime', fast);
    ctx.set('boost.slowChargeScale', fast[2] / slow[2]);
    const ct = ctx.target('boost.chargeTime');
    const sc = ctx.num('boost.slowChargeScale', NaN);
    if (ct && Array.isArray(ct.value) && sc > 0) {
      ctx.setDerived('boost.slowChargeTime', { ...ct, value: (ct.value as number[]).map((v) => +(v / sc).toFixed(3)), tol: ct.tol / sc }, slow,
        'neutral stick; chargeTime / slowChargeScale');
    }
    const th = fastChargeStick(ctx);
    ctx.set('boost.fastChargeStickThreshold', th);
    if (th !== null) {
      const g1 = chargeGain(ctx, 1);
      const off = threshold(Math.max(-1, th - 0.3), th, (b) => chargeGain(ctx, b, 1) > g1 * 0.9995, 12);
      ctx.set('boost.fastChargeHysteresis', off === null ? null : th - off);
    }

    const n = ctx.list('boost.duration', [1, 2, 3]).length;
    const dur: number[] = [];
    const mult: number[] = [];
    const saved: number[] = [];
    for (let l = 1; l <= Math.min(3, n); l++) {
      const r = ctx.cruising();
      if (!chargeTo(r, l as DriftLevel)) {
        dur.push(NaN);
        mult.push(NaN);
        continue;
      }
      // Every tier starts from top speed, so ramp, decay and time saved are comparable.
      r.k.speed = ctx.topSpeed();
      const z0 = r.k.pos.z;
      const x0 = r.k.pos.x;
      const v0 = r.k.speed;
      r.step(GAS);
      const b = trackBoost(ctx, r, `tier${l}`, v0);
      dur.push(b.duration);
      mult.push(b.mult);
      saved.push((Math.hypot(r.k.pos.x - x0, r.k.pos.z - z0)) / ctx.topSpeed() - b.elapsed);
      if (l === 3) {
        ctx.set('boost.rampUpTime', b.ramp, `tier ${l}, release to full boost speed`);
        const slowStart = ctx.rig(undefined, { speed: ctx.topSpeed() * 0.3 });
        ctx.boost(slowStart, 2, 'drift', 3);
        slowStart.step(GAS);
        ctx.info.rampUpFrom30pct = trackBoost(ctx, slowStart).ramp ?? -1;
        ctx.set('boost.decayTime', b.decay, `tier ${l}, boost end to top speed`);
      }
    }
    ctx.set('boost.duration', dur);
    ctx.set('boost.multiplier', mult);
    ctx.set('boost.timeSaved', saved);

    const item = ctx.cruising();
    const v0 = item.k.speed;
    const press: Input = { throttle: 1, useItem: true };
    item.step(press);
    if (item.k.boostTime > 0) {
      const b = trackBoost(ctx, item, 'item', v0);
      ctx.set('boost.itemDuration', b.duration);
      ctx.set('boost.itemMultiplier', b.mult);
    }

    const pad = ctx.cruising(surfaceWorld('boostPad', 5, 11));
    const started = pad.until((r) => r.k.boostTime > 0, GAS, 1.5);
    if (started === null) {
      ctx.set('boost.padDuration', null, 'driving over a boostPad surface gave no boost');
      ctx.set('boost.padMultiplier', null, 'driving over a boostPad surface gave no boost');
    } else {
      // Pads may refresh while driven over, so count from leaving the pad.
      const v = pad.k.speed;
      pad.until((r) => -r.k.pos.z >= 11, GAS, 3);
      const b = trackBoost(ctx, pad, 'pad', v);
      ctx.set('boost.padDuration', b.duration, 'from leaving a 6 m pad');
      ctx.set('boost.padMultiplier', b.mult);
    }

    const a = ctx.cruising();
    a.k.assist = true;
    a.startDrift();
    a.run((Number.isFinite(fast[2]) ? fast[2] : 3) + 1.5, driftInput(1));
    ctx.set('assist.maxTier', a.k.driftLevel);
    if (ctx.target('assist.maxTierStandard')) ctx.set('assist.maxTierStandard', a.k.driftLevel);
  },
};

/** Press throttle `lead` seconds before GO and hold it. */
export function launchRig(rig: Rig, lead: number): Rig {
  rig.until((r) => r.k.mode !== 'countdown', (r) => ({ throttle: r.s.countdownTicks - 1 <= Math.round(lead * SIM_HZ) ? 1 : 0 }), 10);
  return rig;
}

export const launch: Suite = {
  id: 'launch',
  stage: 'A',
  keys: ['start.countdownStep', 'start.bestPressBeforeGo', 'start.stallBeforeGo', 'start.latestBoostBeforeGo',
    'start.maxBoostDuration', 'start.multiplier', 'start.stallDuration', 'start.perfectBand', 'start.releaseDecay', 'start.boostByHold'],
  measure(ctx) {
    ctx.skip('start.countdownStep', 'countdown beats belong to race flow and HUD');
    const cd = Math.max(3, ctx.tuning.launch.countdown || 3);
    const sweep: { lead: number; dur: number; mult: number; stalled: boolean }[] = [];
    const step = 3;
    for (let n = 0; n < cd * SIM_HZ; n += step) {
      const lead = n / SIM_HZ;
      const r = launchRig(ctx.rig(undefined, { countdown: cd }), lead);
      const e = r.find('boostStart');
      sweep.push({ lead, dur: e ? e.value : 0, mult: e ? r.k.boostMult : 1, stalled: !!r.find('stall') });
    }
    ctx.plot('launch', sweep.map((s) => [s.lead, s.stalled ? -0.4 : s.dur]));
    const stall = sweep.find((s) => s.stalled);
    // Report boundaries half a sweep step outside the first matching sample.
    const half = (step / SIM_HZ) / 2;
    ctx.set('start.stallBeforeGo', stall ? stall.lead - half : null);
    const boosted = sweep.filter((s) => s.dur > 0);
    if (boosted.length) {
      const max = Math.max(...boosted.map((s) => s.dur));
      const best = boosted.filter((s) => s.dur >= max - 1e-6);
      const mid = best[Math.floor(best.length / 2)].lead;
      const r = launchRig(ctx.rig(undefined, { countdown: cd }), mid);
      const b = trackBoost(ctx, r, 'launch', 0);
      ctx.set('start.bestPressBeforeGo', mid);
      ctx.set('start.latestBoostBeforeGo', Math.max(0, boosted[0].lead - half));
      ctx.set('start.maxBoostDuration', b.duration);
      ctx.set('start.perfectBand', [best[0].lead, best[best.length - 1].lead]);
      const byHold = ctx.curve('start.boostByHold');
      if (byHold.length) ctx.set('start.boostByHold', byHold.map(([x, y]): Pt => [x, holdBoost(ctx, cd, Math.round((y === 0 ? x - 2 / SIM_HZ : x + 1 / SIM_HZ) * SIM_HZ) / SIM_HZ)]));
      ctx.set('start.multiplier', b.mult);
      ctx.info.peakFraction = b.peak;
      ctx.info.distanceAt3s = -r.run(Math.max(0, 3 - b.elapsed)).k.pos.z;
      ctx.info.plainDistanceAt3s = -ctx.rig().run(3).k.pos.z;
    }
    if (stall) {
      const r = launchRig(ctx.rig(undefined, { countdown: cd }), Math.min(cd - 0.1, stall.lead + 0.3));
      ctx.set('start.stallDuration', r.k.speed > 0 ? 0 : r.until((q) => q.k.speed > 0, GAS, 10), 'GO until the kart moves');
    }
    ctx.set('start.releaseDecay', drainRate(ctx, cd, sweep), 'found by matching a press-release-press pattern to a single hold');
  },
};

function patternBoost(ctx: Ctx, cd: number, on: (left: number) => boolean): number {
  const r = ctx.rig(undefined, { countdown: cd });
  r.until((q) => q.k.mode !== 'countdown', (q) => ({ throttle: on((q.s.countdownTicks - 1) / SIM_HZ) ? 1 : 0 }), 10);
  return r.find('boostStart')?.value ?? 0;
}
const holdBoost = (ctx: Ctx, cd: number, h: number) => patternBoost(ctx, cd, (left) => left <= h + 1e-9);

/** Hold 0.6 s, let go for 0.2 s, then hold to GO, and read the effective hold off the rising part of the curve. */
function drainRate(ctx: Ctx, cd: number, sweep: { lead: number; dur: number }[]): number | null {
  const rise = sweep.filter((s) => s.dur > 0);
  for (const tail of [1.0, 1.1, 0.9, 1.2]) {
    const d = patternBoost(ctx, cd, (left) => left <= tail + 1e-9 || (left > tail + 0.2 + 1e-9 && left <= tail + 0.8 + 1e-9));
    const i = rise.findIndex((s) => s.dur >= d);
    if (d <= 0 || i <= 0) continue;
    const a = rise[i - 1];
    const b = rise[i];
    const eff = a.lead + ((b.lead - a.lead) * (d - a.dur)) / Math.max(1e-9, b.dur - a.dur);
    return (tail + 0.6 - eff) / 0.2;
  }
  return null;
}
