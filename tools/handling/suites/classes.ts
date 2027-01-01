// Stage B: speed classes and stat ranges.
import { SPEED_CLASSES, STAT_KEYS, applyClass, classSpec, isSpeedClass, kartIds, racerIds, statsFor, statsFromPoints, type SpeedClassId, type StatKey, type StatPoints } from '../../../src/sim/kart/classes';
import { defaultStats, type KartStats } from '../../../src/sim/kart/types';
import { rampWorld, type RampSpec } from '../lib/fixtures';
import { GAS, pinned, type Rig } from '../lib/rig';
import type { Ctx, Suite } from '../lib/suite';
import { driftInput, threshold } from './drive';

/** Ramps with different drops below the lip; one launches off its slope alone. */
const CARRY_RAMPS: Record<string, RampSpec> = {
  flat: { at: 10, length: 10, height: 1, launch: 10, landing: 0.6 },
  low: { at: 10, length: 10, height: 1, launch: 10, landing: -1.5 },
  slope: { at: 10, length: 12, height: 3, landing: 0 },
  drop: { at: 10, length: 10, height: 1, launch: 8, landing: -5 },
};

function classRig(ctx: Ctx, id: SpeedClassId, speed = 1, world?: ReturnType<typeof rampWorld>): Rig {
  const r = ctx.rig(world, { speed: classSpec(id, ctx.tuning).topSpeed * speed });
  applyClass(r.k, id, ctx.tuning);
  return r;
}

/** Horizontal metres from take-off to landing at class top speed. */
function jumpCarry(ctx: Ctx, id: SpeedClassId, spec: RampSpec): number {
  const r = classRig(ctx, id, 1, rampWorld(spec));
  const a = r.untilEvent('takeoff');
  const b = a && r.untilEvent('land');
  return a && b ? a.pos.z - b.pos.z : NaN;
}

function rampGravity(ctx: Ctx, id: SpeedClassId, spec: RampSpec): number {
  const r = classRig(ctx, id, 1, rampWorld(spec));
  r.until((q) => q.k.mode === 'air');
  const v0 = r.k.vel.y;
  r.run(0.2);
  return (v0 - r.k.vel.y) / 0.2;
}

const neutralYaw = (r: Rig) => {
  r.startDrift();
  const d = pinned(r.k.speed, driftInput(0));
  return r.run(1, d).measureTurn(0.5, d).yawRate;
};

function itemGain(r: Rig, top: number): number {
  r.step({ throttle: 1, useItem: true });
  return r.run(0.6).k.speed / top - 1;
}

const settledTop = (ctx: Ctx, id: SpeedClassId) => classRig(ctx, id).run(2).k.speed;

export const classSuite: Suite = {
  id: 'classes',
  stage: 'B',
  keys: ['speed.classMultiplier', 'speed.classTop', 'speed.expertBoostGainScale', 'speed.expertGravityScale',
    'drift.expertEntryMinSpeed', 'drift.expertHoldMinSpeed', 'drift.classYawExponent'],
  enabled: (t) => !!t.classes.enabled && 'speed' in t.classes,
  measure(ctx) {
    const top = ctx.topSpeed();
    const tops = Object.fromEntries(SPEED_CLASSES.map((id) => [id, settledTop(ctx, id)])) as Record<SpeedClassId, number>;
    const each = (key: string, f: (v: number) => number) => {
      const v = ctx.target(key)?.value;
      if (v && typeof v === 'object' && !Array.isArray(v)) ctx.set(key, Object.keys(v).map((id) => (isSpeedClass(id) ? f(tops[id]) : NaN)));
    };
    each('speed.classMultiplier', (v) => v / top);
    each('speed.classTop', (v) => v);

    const ex = tops.expert;
    const rig = () => classRig(ctx, 'expert');
    ctx.set('speed.expertBoostGainScale', itemGain(rig(), ex) / itemGain(ctx.cruising(), top));
    const spec = CARRY_RAMPS.flat;
    ctx.set('speed.expertGravityScale', rampGravity(ctx, 'expert', spec) / rampGravity(ctx, 'standard', spec));
    ctx.set('drift.classYawExponent', Math.log(neutralYaw(rig()) / neutralYaw(ctx.cruising())) / Math.log(ex / top));
    ctx.set('drift.expertEntryMinSpeed', threshold(0.1, 0.95, (f) =>
      classRig(ctx, 'expert', f).until((q) => q.k.driftDir !== 0, (q) => q.hold(f * ex, { steer: 1, drift: true }), 0.9) !== null, 10));
    const h = rig();
    h.startDrift();
    h.until((q) => q.k.driftDir === 0, { brake: 1, drift: true }, 10);
    ctx.set('drift.expertHoldMinSpeed', h.k.speed / ex);

    const c = rig();
    c.startDrift();
    ctx.info.expertTier1 = c.until((q) => q.k.driftLevel >= 1, driftInput(1)) ?? -1;
    for (const [name, s] of Object.entries(CARRY_RAMPS)) {
      const base = jumpCarry(ctx, 'standard', s);
      ctx.info[`carry.${name}`] = base;
      for (const id of SPEED_CLASSES) if (id !== 'standard') ctx.info[`carry.${name}.${id}`] = jumpCarry(ctx, id, s) - base;
    }
  },
};

const withStat = (ctx: Ctx, stat: StatKey, level: number): KartStats => {
  const c = ctx.tuning.classes.stats;
  const p = Object.fromEntries(STAT_KEYS.map((k) => [k, (c.min + c.max) / 2])) as StatPoints;
  p[stat] = level;
  return statsFromPoints(p, ctx.tuning);
};

/** Observed ratio of each stat's effect at one end of the scale. */
function observe(ctx: Ctx, level: number) {
  const top = ctx.topSpeed();
  const speed = ctx.settle(ctx.cruising(undefined, { stats: [withStat(ctx, 'speed', level)] })) / top;

  const gain = (stats: KartStats) => ctx.rig(undefined, { stats: [stats], speed: top * 0.6 }).run(0.2).k.speed - top * 0.6;
  const grip = (stats: KartStats) =>
    ctx.cruising(undefined, { stats: [stats] }).run(0.6, pinned(top, { throttle: 1, steer: 1 })).k.yawRate;
  const drift = (stats: KartStats) => {
    const r = ctx.cruising(undefined, { stats: [stats] });
    r.startDrift();
    const c0 = r.k.charge;
    r.run(0.5, driftInput(1));
    const rate = r.k.charge - c0;
    r.until((q) => q.k.driftLevel >= 2, driftInput(1));
    r.step(GAS);
    return { rate, boost: r.find('boostStart')?.value ?? NaN };
  };
  const base = defaultStats();
  const d0 = drift(base);
  const d1 = drift(withStat(ctx, 'driftCharge', level));

  // Mass ratio from a side contact with a mid-stat kart.
  const touch = ctx.cruising(undefined, {
    stats: [base, withStat(ctx, 'weight', level)],
    spawns: [{ x: -(ctx.tuning.bump.radius * 2 - 0.001), y: 0, z: 0, heading: 0 }, { x: 0, y: 0, z: 0, heading: 0 }],
  }).step(GAS, GAS);
  return {
    speed,
    accel: gain(withStat(ctx, 'acceleration', level)) / gain(base),
    handling: grip(withStat(ctx, 'handling', level)) / grip(base),
    mass: Math.abs(touch.s.karts[0].knock.x / touch.s.karts[1].knock.x),
    charge: d0.rate / d1.rate,
    boost: d1.boost / d0.boost,
  };
}

export const statSuite: Suite = {
  id: 'stats',
  stage: 'B',
  keys: ['stats.speedScale', 'stats.accelScale', 'stats.massKg', 'stats.handlingScale', 'stats.chargeTimeScale', 'stats.boostDurationScale',
    'stats.speedSpread', 'stats.accelSpread', 'stats.handlingSpread', 'stats.boostDurationSpread', 'stats.massRatio'],
  enabled: (t) => !!t.classes.enabled && 'stats' in t.classes,
  measure(ctx) {
    const c = ctx.tuning.classes.stats;
    const lo = observe(ctx, c.min);
    const hi = observe(ctx, c.max);
    const both = (k: keyof typeof lo, f = 1) => [lo[k] * f, hi[k] * f];
    const kg = ctx.list('stats.massKg', [140, 280]);
    ctx.set('stats.speedScale', both('speed'));
    ctx.set('stats.accelScale', both('accel'));
    ctx.set('stats.handlingScale', both('handling'), 'grip yaw');
    ctx.set('stats.massKg', both('mass', (kg[0] + kg[kg.length - 1]) / 2), 'from bump shares, against the target midpoint');
    ctx.set('stats.chargeTimeScale', both('charge'));
    ctx.set('stats.boostDurationScale', both('boost'));
    ctx.set('stats.speedSpread', hi.speed - lo.speed);
    ctx.set('stats.accelSpread', hi.accel - lo.accel);
    ctx.set('stats.handlingSpread', hi.handling - lo.handling);
    ctx.set('stats.boostDurationSpread', hi.boost - lo.boost);
    ctx.set('stats.massRatio', hi.mass / lo.mass);
    ctx.skip('stats.balanceTarget', 'needs batch laps; see tools/handling/playtest');
    const roster = racerIds(ctx.tuning).flatMap((r) => kartIds(ctx.tuning).map((k) => statsFor(r, k, ctx.tuning).topSpeed));
    if (roster.length) ctx.info.rosterSpeedSpread = Math.max(...roster) - Math.min(...roster);
  },
};
