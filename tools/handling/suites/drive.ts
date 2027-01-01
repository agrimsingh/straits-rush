// Stage A: speed, acceleration, braking, steering, hop, drift.
import { SIM_DT } from '../../../src/sim/kart/types';
import { GAS, pinned, RAD2DEG, ticks, toLocal, sampleAt, type Driver, type Input, type Rig } from '../lib/rig';
import type { Ctx, Pt, Suite } from '../lib/suite';

function crossing(pts: Pt[], y: number): number {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (y1 >= y && y0 < y) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  }
  return NaN;
}

export const speed: Suite = {
  id: 'speed',
  stage: 'A',
  keys: ['speed.top', 'accel.rate', 'accel.maxRate', 'accel.maxAccel', 'accel.t50', 'accel.t90', 'accel.t98', 'accel.timeLost', 'accel.exponent', 'accel.floorRate', 'accel.curve',
    'brake.coastTimeToStop', 'brake.brakeTimeToStop', 'brake.coastDecel', 'brake.brakeDecel', 'brake.reverseTop'],
  measure(ctx) {
    const rig = ctx.rig();
    const v: number[] = [0];
    rig.onStep = (r) => v.push(r.k.speed);
    rig.run(12);
    rig.onStep = undefined;
    const top = ctx.settle(rig);
    ctx.set('speed.top', top);
    const f: Pt[] = v.map((s, i) => [i * SIM_DT, s / top]);
    ctx.set('accel.t50', crossing(f, 0.5));
    ctx.set('accel.t90', crossing(f, 0.9));
    ctx.set('accel.t98', crossing(f, 0.98));
    ctx.set('accel.timeLost', f.slice(1).reduce((a, p) => a + (1 - Math.min(1, p[1])) * SIM_DT, 0));
    ctx.plot('accel', f.slice(0, ticks(8)), 6);

    // Acceleration over 0.05 s windows.
    const w = 6;
    let peak = 0;
    const obs: Pt[] = [];
    for (let i = 0; i + w < v.length; i += w) {
      const a = (v[i + w] - v[i]) / (w * SIM_DT);
      peak = Math.max(peak, a);
      const mid = (v[i] + v[i + w]) / 2 / top;
      if (mid > 0.3 && v[i + w] < top) obs.push([1 - mid, a / top]);
    }
    ctx.set('accel.maxAccel', peak);
    ctx.set('accel.maxRate', peak / top);
    const keep = obs.filter(([, a]) => a < (0.97 * peak) / top);
    // df/dt = rate*(1-f)^e + floor, least squares for each candidate exponent.
    const fit = (ex: number, floor?: number) => {
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      const n = keep.length;
      for (const [l, a] of keep) {
        const x = Math.pow(l, ex);
        const y = a - (floor ?? 0);
        sx += x; sy += y; sxx += x * x; sxy += x * y;
      }
      const c = floor === undefined ? (n * sxy - sx * sy) / (n * sxx - sx * sx) : sxy / sxx;
      const b = floor ?? (sy - c * sx) / n;
      const bb = floor === undefined ? b : 0;
      const err = keep.reduce((s, [l, a]) => s + (c * Math.pow(l, ex) + bb + (floor ?? 0) - a) ** 2, 0);
      return { c, b, err, ex };
    };
    const ex0 = ctx.num('accel.exponent', 1);
    const fl0 = ctx.num('accel.floorRate', 0);
    ctx.set('accel.rate', fit(ex0, fl0).c, 'fit of rate*(1-f)^exponent + floor, others held at target');
    if (ctx.target('accel.exponent')) {
      let best = fit(0.5);
      for (let x = 0.52; x <= 2.5; x += 0.02) {
        const q = fit(x);
        if (q.err < best.err) best = q;
      }
      ctx.set('accel.exponent', best.ex, 'joint least-squares fit');
    }
    // The floor is the rate right at top speed.
    const last = f.findIndex((p) => p[1] >= 0.999);
    if (last > 12) {
      const l = 1 - f[last - 6][1];
      ctx.set('accel.floorRate', (f[last - 2][1] - f[last - 10][1]) / (8 * SIM_DT) - ctx.num('accel.rate', 0.78) * Math.pow(l, ex0));
    }

    const curve = ctx.target('accel.curve')?.value;
    if (Array.isArray(curve)) ctx.set('accel.curve', (curve as Pt[]).map(([t]) => [t, sampleAt(f, t)] as Pt));

    const stop = (input: Input, name: 'coast' | 'brake') => {
      const r = ctx.cruising();
      const v0 = r.k.speed;
      const pts: Pt[] = [[0, v0]];
      r.onStep = (q) => pts.push([q.time, q.k.speed]);
      const t = r.until((q) => q.k.speed <= 1e-6, input, 30);
      ctx.plot(name, pts, 6);
      ctx.set(`brake.${name}TimeToStop`, t);
      ctx.set(`brake.${name}Decel`, t ? v0 / t : null);
      return r;
    };
    stop({}, 'coast');
    const rev = stop({ brake: 1 }, 'brake').run(6, { brake: 1 });
    ctx.set('brake.reverseTop', -rev.k.speed / top);
  },
};

export function recordArc(ctx: Ctx, name: string, rig: Rig, seconds: number, input: Driver): void {
  if (!ctx.record) return;
  const pose = { ...rig.k.pos, heading: rig.k.heading };
  const pts: Pt[] = [[0, 0]];
  rig.onStep = (r) => pts.push(toLocal(pose, r.k.pos.x, r.k.pos.z));
  rig.run(seconds, input);
  rig.onStep = undefined;
  ctx.plot(`arc.${name}`, pts, 6);
}

export const turn: Suite = {
  id: 'turn',
  stage: 'A',
  keys: ['turn.gripYawRate', 'turn.gripRadius', 'turn.speedLossAtFullStick', 'turn.minRadius', 'turn.steerResponseTime', 'turn.gripYawBySpeed', 'turn.speedLossRate'],
  measure(ctx) {
    const top = ctx.topSpeed();
    const full = { throttle: 1, steer: 1 };
    const rig = ctx.cruising();
    const resp: Pt[] = [[0, 0]];
    rig.onStep = (r) => resp.push([r.time, r.k.yawRate]);
    rig.run(4, full);
    rig.onStep = undefined;
    const steady = rig.k.yawRate;
    ctx.set('turn.steerResponseTime', crossing(resp, steady * (1 - Math.exp(-1))), 'time to 63% of steady yaw rate');
    const m = rig.measureTurn(1, full);
    ctx.set('turn.gripYawRate', m.yawRate * RAD2DEG);
    ctx.set('turn.gripRadius', m.radius);
    ctx.set('turn.speedLossAtFullStick', 1 - rig.k.speed / top);

    const bleed = ctx.cruising().run(0.5, pinned(top, full));
    ctx.set('turn.speedLossRate', (top - bleed.run(0.15, full).k.speed) / 0.15 / top);
    const bySpeed = ctx.curve('turn.gripYawBySpeed');
    const held = (v: number) => {
      const d = pinned(v, full);
      return ctx.rig(undefined, { speed: v }).run(0.6, d).measureTurn(0.5, d);
    };
    if (bySpeed.length) {
      ctx.set('turn.gripYawBySpeed', bySpeed.map(([x]): Pt => [x, held(x * top).yawRate * RAD2DEG]));
      ctx.skip('turn.minRadius', 'the low end of turn.gripYawBySpeed is wider than this limit');
    } else ctx.set('turn.minRadius', held(1.5).radius, 'at 1.5 m/s');
    recordArc(ctx, 'grip', ctx.cruising(), ARC_SECONDS, full);
  },
};

export const ARC_SECONDS = 4;
export const driftInput = (bias: number, dir = 1): Input => ({ throttle: 1, steer: bias * dir, drift: true });

/** Smallest x in [lo, hi] where pred holds. */
export function threshold(lo: number, hi: number, pred: (x: number) => boolean, iters = 10): number | null {
  if (!pred(hi)) return null;
  if (pred(lo)) return lo;
  for (let i = 0; i < iters; i++) {
    const mid = (lo + hi) / 2;
    if (pred(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Charge per second at `bias`, optionally after first holding `from`. */
export function chargeGain(ctx: Ctx, bias: number, from = 0): number {
  const r = ctx.cruising();
  r.startDrift();
  r.run(0.1, driftInput(from));
  const c0 = r.k.charge;
  r.run(0.4, driftInput(bias));
  return (r.k.charge - c0) / 0.4;
}

const chargeCache = new WeakMap<Ctx, number | null>();
/** Lowest stick toward the turn that reaches the full charge rate from below. */
export function fastChargeStick(ctx: Ctx): number | null {
  if (chargeCache.has(ctx)) return chargeCache.get(ctx)!;
  const g0 = chargeGain(ctx, -1);
  const g1 = chargeGain(ctx, 1);
  const th = g1 > g0 * 1.05 ? threshold(0, 1, (b) => chargeGain(ctx, b) > g1 * 0.9995, 14) : null;
  chargeCache.set(ctx, th);
  return th;
}

export const drift: Suite = {
  id: 'drift',
  stage: 'A',
  keys: ['hop.airtime', 'hop.height', 'drift.entryMinSpeed', 'drift.holdMinSpeed', 'drift.bodyAngle', 'drift.entryBlendTime',
    'drift.exitBlendTime', 'drift.innerYawRate', 'drift.innerRadius', 'drift.neutralYawRate', 'drift.neutralRadius',
    'drift.outerYawRate', 'drift.outerRadius', 'drift.secondsPer360Inner', 'drift.softYawRate', 'drift.softRadius',
    'drift.yawByStick', 'drift.entryStick', 'drift.responseTime', 'drift.yawSpeedExponent', 'drift.speedLossInner',
    'hop.yawRate', 'brake.driftBrakeDecel', 'brake.pivotYawRate'],
  measure(ctx) {
    const top = ctx.topSpeed();
    const hop = ctx.cruising();
    hop.step({ throttle: 1, drift: true });
    let h = hop.k.pos.y;
    hop.onStep = (r) => (h = Math.max(h, r.k.pos.y));
    const air = hop.until((r) => r.k.pos.y <= 1e-6 && !r.k.hopping, GAS, 3);
    ctx.set('hop.airtime', air === null ? null : air + SIM_DT);
    ctx.set('hop.height', h);
    const side = ctx.cruising();
    side.step(driftInput(1));
    ctx.set('hop.yawRate', side.measureTurn(0.15, driftInput(1)).yawRate * RAD2DEG, 'mean over the first part of a full-stick hop');
    ctx.set('drift.entryStick', threshold(0.01, 1, (b) => ctx.cruising().until((q) => q.k.driftDir !== 0, driftInput(b), 0.7) !== null));

    // Entry: hold a fixed speed through the hop and just after.
    const entry = threshold(0.05 * top, 0.98 * top, (v) =>
      ctx.rig(undefined, { speed: v }).until((q) => q.k.driftDir !== 0, (q) => q.hold(v, { steer: 1, drift: true }), 0.9) !== null, 11);
    ctx.set('drift.entryMinSpeed', entry === null ? null : entry / top);

    const hold = ctx.cruising();
    hold.startDrift();
    hold.run(0.5, driftInput(0));
    const braking = { throttle: 1, brake: 1, drift: true };
    const b0 = hold.k.speed;
    hold.run(0.5, braking);
    ctx.set('brake.driftBrakeDecel', (b0 - hold.k.speed) / 0.5);
    hold.until((r) => r.k.driftDir === 0, braking, 10);
    ctx.set('drift.holdMinSpeed', hold.k.speed / top);

    const piv = { throttle: 1, brake: 1, steer: 1 };
    ctx.set('brake.pivotYawRate', ctx.rig().run(0.5, piv).measureTurn(0.5, piv).yawRate * RAD2DEG);

    // Nominal yaw and radii are quoted at full top speed, so hold it there.
    const at = (bias: number, v = top) => pinned(v, driftInput(bias));
    const settled = (bias: number, v = top) => {
      const r = ctx.rig(undefined, { speed: v });
      r.startDrift();
      return r.run(1, at(bias, v));
    };
    const slip: number[] = [];
    for (const [name, bias] of [['outer', -1], ['neutral', 0], ['inner', 1]] as const) {
      const r = ctx.cruising();
      r.startDrift();
      r.run(1, at(bias));
      const m = r.measureTurn(1, at(bias));
      ctx.set(`drift.${name}YawRate`, m.yawRate * RAD2DEG);
      ctx.set(`drift.${name}Radius`, m.radius);
      slip.push(r.k.slipAngle * RAD2DEG);
      if (bias === 1) {
        const a0 = r.turned[0];
        const est = (2 * Math.PI) / m.yawRate;
        ctx.set('drift.secondsPer360Inner', Number.isFinite(est) && est < 30 ? r.until((q) => q.turned[0] - a0 >= 2 * Math.PI, at(1), 35) : null);
      }
      if (ctx.record) recordArc(ctx, name, settled(bias), ARC_SECONDS, driftInput(bias));
    }
    ctx.set('drift.bodyAngle', slip);
    const neutral = slip[1] / RAD2DEG;

    const e = ctx.cruising();
    e.startDrift();
    const start = e.time - SIM_DT;
    e.until((q) => q.k.slipAngle >= 0.9 * neutral, driftInput(0), 3);
    ctx.set('drift.entryBlendTime', e.time - start, 'drift start until 90% of the body angle');
    e.run(1, driftInput(0));
    ctx.set('drift.exitBlendTime', e.until((q) => q.k.slipAngle < 0.1 * neutral, GAS, 5), 'until the body angle has recovered 90%');

    const resp = settled(0);
    const y0 = resp.k.yawRate;
    const y1 = settled(1).k.yawRate;
    ctx.set('drift.responseTime', resp.until((q) => q.k.yawRate >= y0 + (1 - Math.exp(-1)) * (y1 - y0), at(1), 3), 'time constant for a step inside a drift');
    const lo = settled(0, top * 0.7).k.yawRate;
    ctx.set('drift.yawSpeedExponent', Math.log(lo / y0) / Math.log(0.7), 'from neutral drift at 70% speed');

    const free = ctx.cruising();
    free.startDrift();
    ctx.set('drift.speedLossInner', 1 - free.run(3, driftInput(1)).k.speed / top);

    const curve = ctx.curve('drift.yawByStick');
    if (curve.length) ctx.set('drift.yawByStick', curve.map(([x]): Pt => [x, settled(x).measureTurn(0.2, at(x)).yawRate * RAD2DEG]));

    const th = fastChargeStick(ctx);
    if (th === null) ctx.set('drift.softYawRate', null, 'no fast-charge zone found');
    else {
      const b = ctx.num('boost.fastChargeStickThreshold', th);
      const m = settled(b).measureTurn(0.5, at(b));
      ctx.set('drift.softYawRate', m.yawRate * RAD2DEG);
      ctx.set('drift.softRadius', m.radius);
      if (ctx.record) recordArc(ctx, 'soft', settled(b), ARC_SECONDS, driftInput(b));
    }
  },
};
