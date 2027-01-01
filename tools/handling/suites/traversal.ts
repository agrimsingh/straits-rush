// Stage B: gliding, charge jump, rails and wall riding.
// Observes only KartState, events and the public k.ext keys, and imports nothing from the moves
// themselves, so these suites switch off cleanly when the moves are absent.
import { kartMoves } from '../../../src/sim/kart/session';
import type { Tuning } from '../../../src/sim/kart/tuning';
import { SIM_DT, type BoostSource, type KartMode } from '../../../src/sim/kart/types';
import { ORIGIN, makeWorld, type SegmentSpec, type WallSpec } from '../lib/fixtures';
import { GAS, RAD2DEG, pinned, type Input, type Rig } from '../lib/rig';
import type { Ctx, Pt, Suite } from '../lib/suite';
import { GLIDE_LIP, WALL_LIP, glideWorld, railWorld, rideWallWorld, straightRail } from '../lib/traversal-fixtures';
import { threshold } from './drive';

export function traversalOn(t: Tuning, name?: string): boolean {
  const tv = (t as unknown as { traversal?: Record<string, unknown> }).traversal;
  if (!tv?.enabled) return false;
  const sub = name ? (tv[name] as { enabled?: number } | undefined) : undefined;
  if (sub && sub.enabled === 0) return false;
  return kartMoves.some((m) => /traversal|glide|rail|wall|jump/i.test(m.name));
}

const HOLD: Input = { throttle: 1, drift: true };
const TAP = HOLD;
const level = (r: Rig) => r.k.ext.moveLevel ?? 0;

/** Drive into `mode`; null if it never starts. */
export function enter(r: Rig, mode: KartMode, timeout = 4): Rig | null {
  return r.until((q) => q.k.mode === mode, GAS, timeout) !== null ? r : null;
}

/** Seconds from `t0` to each charge tier reached while `going` holds. */
function tierTimes(r: Rig, t0: number, source: BoostSource, going: (r: Rig) => boolean, input: Input = GAS, n = 3, trace?: Pt[]): number[] {
  const from = r.events.length;
  r.until((q) => {
    trace?.push([q.time - t0, q.k.ext.moveCharge ?? 0]);
    return level(q) >= n || !going(q);
  }, input, 15);
  const ev = r.events.slice(from).filter((e) => e.type === 'chargeLevel' && e.source === source);
  return Array.from({ length: n }, (_, i) => {
    const e = ev.find((x) => x.level >= i + 1);
    return e ? e.time - t0 : NaN;
  });
}

/** Awarded boost length from the event that started it. */
function awarded(r: Rig, source: BoostSource, from: number): number {
  return r.events.slice(from).find((e) => e.type === 'boostStart' && e.source === source)?.value ?? 0;
}

const fail = (ctx: Ctx, keys: string[], why: string) => keys.forEach((k) => ctx.set(k, null, why));
/** Largest x in [lo, hi] where pred holds, assuming pred(lo) and a single cut-off. */
function upperLimit(lo: number, hi: number, pred: (x: number) => boolean, iters = 11): number | null {
  if (pred(hi)) return hi;
  const x = threshold(-hi, -lo, (v) => pred(-v), iters);
  return x === null ? null : -x;
}

function flight(r: Rig, seconds: number, input: Input) {
  const { x, y, z } = r.k.pos;
  r.run(seconds, input);
  const dist = Math.hypot(r.k.pos.x - x, r.k.pos.z - z);
  return { dist, drop: y - r.k.pos.y, speed: dist / seconds };
}

export const startGlide = (r: Rig) => enter(r, 'glide');
export const glideRig = (ctx: Ctx, h: number, coins = 0) => {
  const r = ctx.cruising(glideWorld(h), { spawns: [{ ...ORIGIN, y: h }] });
  r.k.coins = coins;
  return startGlide(r);
};

const gl: string[] = ['glide.speed', 'glide.ratio', 'glide.yawRate', 'glide.pitchSpeedRange'];
const glMore = ['glide.descentRate', 'glide.descentPitchFactors', 'glide.pitchTradeoff', 'glide.deployTime', 'glide.entrySpeedFloor', 'glide.trickDisplacement', 'glide.trickBoost', 'glide.exitGrace'];
export const glide: Suite = {
  id: 'glide',
  stage: 'B',
  keys: [...gl, ...glMore],
  enabled: (t) => traversalOn(t, 'glide'),
  measure(ctx) {
    const top = ctx.topSpeed();
    const H = 400;
    const r = glideRig(ctx, H);
    if (!r) return fail(ctx, gl, 'driving off a ledge after a glidePad did not open the glider');
    const deploy = r.until((q) => (q.k.ext.glideDeploy ?? 0) >= 1, GAS, 2);
    ctx.set('glide.deployTime', deploy === null ? null : deploy + SIM_DT);
    r.run(3);
    const f = flight(r, 2, GAS);
    ctx.set('glide.speed', f.speed / top);
    ctx.set('glide.ratio', f.dist / f.drop, 'steady glide, neutral stick');
    ctx.set('glide.descentRate', f.drop / 2, 'steady glide, neutral stick');
    const steer = { throttle: 1, steer: 1 };
    r.run(2, steer);
    ctx.set('glide.yawRate', r.measureTurn(1, steer).yawRate * RAD2DEG);

    const sinks: number[] = [];
    // Extremes while each direction is held, since a held climb may sag over time.
    const range = [-1, 1].map((pitch) => {
      const q = glideRig(ctx, H)!.run(1.5);
      let ext = f.speed;
      q.onStep = (w) => (ext = pitch < 0 ? Math.min(ext, w.k.speed) : Math.max(ext, w.k.speed));
      q.run(6, { throttle: 1, pitch });
      q.onStep = undefined;
      const s = flight(q, 1, { throttle: 1, pitch });
      const name = pitch < 0 ? 'climb' : 'dive';
      ctx.info[`${name}SpeedSettled`] = s.speed / top;
      ctx.info[`${name}RatioSettled`] = s.dist / s.drop;
      sinks.push(s.drop / (f.drop / 2));
      return ext / top;
    });
    ctx.set('glide.descentPitchFactors', sinks, '[nose up, nose down] / neutral');
    ctx.set('glide.pitchTradeoff', (range[1] - range[0]) / 2);

    const slow = ctx.rig(glideWorld(H), { spawns: [{ ...ORIGIN, y: H }], speed: 0.6 * top });
    const entry = slow.untilEvent('glideStart', (q) => q.hold(0.6 * top), 3);
    ctx.set('glide.entrySpeedFloor', entry ? entry.value / top : null, 'entering at 0.6 x top speed');

    const sh = glideRig(ctx, 6)!.run(0.5);
    const from = sh.events.length;
    sh.step({ ...TAP, steer: 1 }).run(0.8);
    ctx.set('glide.trickDisplacement', -sh.k.pos.x, 'sideways shift from a mid-glide trick');
    sh.until((q) => q.k.mode === 'ground', GAS, 10);
    sh.run(0.1);
    ctx.set('glide.trickBoost', sh.events.slice(from).find((e) => e.type === 'boostStart')?.value ?? 0);
    const gr = glideRig(ctx, 3)!;
    gr.until((q) => q.k.pos.y <= 1e-6 || q.k.mode !== 'glide', GAS, 5);
    ctx.set('glide.exitGrace', gr.until((q) => q.k.mode !== 'glide', GAS, 2), 'time between touchdown and closing');
    const want = ctx.list('glide.pitchSpeedRange', [0, 1]);
    ctx.set('glide.pitchSpeedRange', want[0] > want[1] ? range.reverse() : range, 'slowest climbing and fastest diving, fraction of top speed');

    const c = glideRig(ctx, H, ctx.tuning.coins.max)!.run(4);
    ctx.info.coinBonus = c.k.speed / f.speed - 1;

    for (const [name, pitch] of [['climb', -1], ['neutral', 0], ['dive', 1]] as const) {
      const q = glideRig(ctx, 25)!;
      const pts: Pt[] = [[0, 25]];
      q.onStep = (w) => pts.push([-w.k.pos.z - GLIDE_LIP, w.k.pos.y]);
      q.until((w) => w.k.mode === 'ground', { throttle: 1, pitch }, 40);
      ctx.info[`distance25m.${name}`] = -q.k.pos.z - GLIDE_LIP;
      ctx.plot(`glide.${name}`, pts, 8);
    }
  },
};

/** Rig on flat ground at the moment charge-jump tier `n` is reached. */
export function chargedJump(r: Rig, n = 1): Rig | null {
  r.until((q) => level(q) >= n || q.k.driftDir !== 0, HOLD, 12);
  return level(r) >= n ? r : null;
}

export function releaseJump(r: Rig, steer = 0) {
  const from = r.events.length;
  const t0 = r.time;
  const p0 = { ...r.k.pos };
  const pts: Pt[] = [[0, 0]];
  let height = 0;
  // Steer only on the release tick, so air steering adds nothing to the sideways shift.
  r.step({ throttle: 1, steer });
  if (r.k.mode !== 'air') return null;
  r.onStep = (q) => {
    height = Math.max(height, q.k.pos.y - p0.y);
    pts.push([p0.z - q.k.pos.z, q.k.pos.y - p0.y]);
  };
  r.onStep(r);
  r.until((q) => q.k.mode !== 'air', GAS, 6);
  r.onStep = undefined;
  const airtime = r.time - t0;
  const boost = awarded(r, 'trick', from);
  return { height, airtime, boost, pts, left: p0.x - r.k.pos.x, length: p0.z - r.k.pos.z };
}

/** Fractional progress lost by chaining `n` charge jumps on a straight, each released at `tier`. */
export function chainLoss(ctx: Ctx, tier = 1, n = 6, wait = 0): number | null {
  const r = ctx.cruising();
  for (let i = 0; i < n; i++) {
    if (!chargedJump(r, tier)) return null;
    r.until((q) => q.k.mode !== 'air', GAS, 6);
    if (wait) r.run(wait);
  }
  // Settle so the ledger of the last jump is paid.
  const before = r.time;
  r.until((q) => q.time - before > 4 && q.k.boostTime <= 0 && Math.abs(q.k.speed - ctx.topSpeed()) < 0.1, GAS, 10);
  return 1 - -r.k.pos.z / (ctx.topSpeed() * r.time);
}

const cj = ['chargeJump.chargeTime', 'chargeJump.speedWhileCharging', 'chargeJump.steerScale', 'chargeJump.height', 'chargeJump.lateralReach'];
export const chargeJump: Suite = {
  id: 'chargeJump',
  stage: 'B',
  keys: [...cj, 'chargeJump.airtime', 'chargeJump.duration', 'chargeJump.minSpeed'],
  enabled: (t) => traversalOn(t, 'jump'),
  measure(ctx) {
    const top = ctx.topSpeed();
    const n = ctx.list('chargeJump.chargeTime', [1, 2, 3]).length;
    const r = ctx.cruising();
    const trace: Pt[] = [];
    const times = tierTimes(r, 0, 'none', (q) => q.k.mode === 'ground' && q.k.driftDir === 0, HOLD, n, trace);
    if (!Number.isFinite(times[0])) return fail(ctx, cj, 'holding drift without steering never charged a jump');
    ctx.set('chargeJump.chargeTime', times, 'from the button press');
    ctx.plot('moveCharge.jump', [[0, 0], ...times.map((t, i): Pt => [t, i + 1])]);
    const early = trace.find((p) => p[1] > 0);
    if (early) ctx.info.commitTime = early[0];

    ctx.set('chargeJump.speedWhileCharging', r.run(1.5, HOLD).k.speed / top);
    const v = r.k.speed;
    const steer = { throttle: 1, steer: 1, drift: true };
    r.run(0.6, steer);
    const yaw = r.measureTurn(0.5, steer).yawRate;
    // Reference: ordinary steering at the same speed.
    const ref = ctx.rig(undefined, { speed: v });
    const keep = (q: Rig): Input => q.hold(v, { steer: 1 });
    ref.run(0.6, keep);
    ctx.set('chargeJump.steerScale', yaw / ref.measureTurn(0.5, keep).yawRate, 'full stick against ordinary steering at the same speed');

    const boosts: number[] = [];
    for (let l = 1; l <= n; l++) {
      const q = chargedJump(ctx.cruising(), l);
      const j = q && releaseJump(q);
      boosts.push(j ? j.boost : NaN);
      if (!j) continue;
      ctx.plot(`jump.tier${l}`, j.pts, 4);
      ctx.info[`height${l}`] = j.height;
      ctx.info[`boost${l}`] = j.boost;
      if (l === 1) {
        ctx.set('chargeJump.height', j.height, 'tier 1');
        ctx.set('chargeJump.airtime', j.airtime);
      }
    }
    ctx.set('chargeJump.duration', boosts);
    optional(ctx, ['chargeJump.boostDuration', 'chargeJump.boost'], boosts);
    const lowest = threshold(0.2, 1, (f) => ctx.rig(undefined, { speed: f * top }).until((q) => level(q) >= 1, (q) => q.hold(f * top, { drift: true }), 2.5) !== null, 9);
    ctx.set('chargeJump.minSpeed', lowest);
    const side = releaseJump(chargedJump(ctx.cruising())!, 1);
    ctx.set('chargeJump.lateralReach', side ? side.left : null, 'tier 1, full stick on release only');

    // Payoff of one tier-1 jump on a straight, against simply holding throttle.
    const a = ctx.cruising();
    const done = releaseJump(chargedJump(a)!);
    if (done) {
      a.until((q) => q.k.boostTime <= 0 && q.k.speed <= top + 0.05, GAS, 10);
      ctx.info.straightGain1 = -a.k.pos.z - top * a.time;
      ctx.setDerived('chargeJump.chainLoss', { value: 0.02, unit: 'fraction', tol: 0.01, confidence: 'medium' }, chainLoss(ctx), 'six tier-1 jumps back to back on a straight');
      ctx.info.chainLoss2 = chainLoss(ctx, 2, 4) ?? NaN;
      ctx.info.chainLoss3 = chainLoss(ctx, 3, 3) ?? NaN;
    }
  },
};

/** Report an extra reading under whichever of these keys the target file defines. */
function optional(ctx: Ctx, keys: string[], value: number | number[] | null, note?: string): void {
  for (const k of keys) {
    const t = ctx.target(k)?.value;
    if (t === undefined) continue;
    if (value === null || typeof t === typeof value) ctx.set(k, value, note);
  }
}

const longRail = (length = 600, extra: ReturnType<typeof straightRail>[] = []) => railWorld([straightRail(1, 0, 0.3, 5, length), ...extra]);

/** Drop off a ledge alongside a rail that lies `off` metres to the side. */
export function catchesRail(r: Rig): boolean {
  r.until((q) => q.k.mode === 'rail' || (q.k.mode === 'ground' && q.k.pos.y < 1), GAS, 3);
  return !!r.find('railStart');
}
export const RAIL_DROP = { ...ORIGIN, y: 6 };
export const railDropWorld = (off: number) => railWorld([straightRail(1, off, 3, -50, 400)], { ground: (_x, z, g) => void (g.y = z > -3 ? RAIL_DROP.y : 0) });

const rl = ['rail.snapRadius', 'rail.speed', 'rail.chargeTime'];
export const rail: Suite = {
  id: 'rail',
  stage: 'B',
  keys: [...rl, 'rail.trickAirtime', 'rail.boostDuration', 'rail.sideSwitchReach', 'rail.trickCooldown', 'rail.exitBoost', 'rail.attachMaxAngle', 'rail.attachMinSpeed', 'rail.reattachDelay'],
  enabled: (t) => traversalOn(t, 'rail'),
  measure(ctx) {
    const top = ctx.topSpeed();
    const r = enter(ctx.cruising(longRail()), 'rail');
    if (!r) return fail(ctx, rl, 'driving onto the start of a rail did not attach');
    const n = ctx.list('rail.chargeTime', [1, 2, 3]).length;
    const rt = tierTimes(r, r.time - SIM_DT, 'rail', (q) => q.k.mode === 'rail', GAS, n);
    ctx.set('rail.chargeTime', rt);
    ctx.plot('moveCharge.rail', [[0, 0], ...rt.map((t, i): Pt => [t, i + 1])]);
    ctx.set('rail.speed', flight(r.run(1), 1, GAS).speed / top);
    ctx.set('rail.snapRadius', upperLimit(0, 8, (o) => catchesRail(ctx.cruising(railDropWorld(o), { spawns: [RAIL_DROP] }))), 'sideways reach when dropping alongside a rail');

    ctx.set('rail.attachMinSpeed', threshold(0.05, 1, (f) =>
      !!ctx.rig(longRail(), { speed: f * top }).untilEvent('railStart', pinned(f * top, GAS), 3), 9));
    // Fall from a ledge onto a short rail that crosses right where the kart passes through rail height.
    const faller = (d: number, a: number) => {
      const at = (s: number) => ({ x: -Math.sin(a) * s, y: 3, z: -d - Math.cos(a) * s });
      return ctx.cruising(railWorld([{ id: 1, points: [at(-60), at(100)] }], { ground: (_x, z, g) => void (g.y = z > -3 ? RAIL_DROP.y : 0) }), { spawns: [RAIL_DROP] });
    };
    const fall = faller(2000, 0);
    fall.until((q) => q.k.pos.y < 3.4, GAS, 3);
    ctx.set('rail.attachMaxAngle', upperLimit(10, 90, (deg) => catchesRail(faller(-fall.k.pos.z, deg / RAD2DEG)), 9), 'dropping across a rail from above');

    // Time until the same rail may catch a kart held just above it after a hop.
    const relock = (steer: number) => {
      const w = longRail();
      const q = enter(ctx.cruising(w), 'rail')!.run(0.5).step({ ...TAP, steer });
      const free = (r2: Rig) => {
        Object.assign(r2.k.pos, { x: 0, y: 0.4 });
        r2.k.vel.y = 0;
        return GAS;
      };
      // Withdrawing the rail for one tick turns a guided hop into free flight.
      const at = w.railAt;
      w.railAt = () => null;
      q.stepAll(free);
      w.railAt = at;
      const s = q.until((x) => x.k.mode === 'rail', free, 3);
      return s === null ? null : s + 2 * SIM_DT;
    };
    ctx.set('rail.reattachDelay', relock(0), 'after a hop along the rail, with the kart held in reach');
    ctx.info.reattachAfterSideHop = relock(1) ?? NaN;

    const boosts: number[] = [];
    for (let l = 1; l <= n; l++) {
      const q = enter(ctx.cruising(longRail()), 'rail')!;
      q.until((w) => level(w) >= l, GAS, 10);
      const from = q.events.length;
      q.step(TAP);
      const air = q.until((w) => w.k.mode !== 'air', GAS, 3);
      const b = awarded(q, 'rail', from);
      boosts.push(b);
      ctx.info[`boost${l}`] = b;
      if (l === 1 && air !== null) {
        ctx.info.hopAirtime = air + SIM_DT;
        ctx.set('rail.trickAirtime', air + SIM_DT);
      }
    }
    ctx.set('rail.boostDuration', boosts, 'hopping at each tier');

    // Shortest spacing between two hops that pays both.
    const paidTwice = (gap: number) => {
      const q = enter(ctx.cruising(longRail()), 'rail')!.run(0.2);
      const from = q.events.length;
      q.step(TAP).run(gap - SIM_DT).step(TAP).run(1);
      return q.events.slice(from).filter((e) => e.type === 'boostStart' && e.source === 'rail').length >= 2;
    };
    ctx.set('rail.trickCooldown', threshold(0.6, 3, paidTwice, 8), 'shortest spacing between two paid hops');
    const end = enter(ctx.cruising(longRail(40)), 'rail')!;
    end.until((q) => -q.k.pos.z > 45 - 0.15 * top, GAS, 5);
    const e0 = end.events.length;
    end.step(TAP);
    end.until((q) => q.k.mode === 'ground', GAS, 4);
    ctx.set('rail.exitBoost', awarded(end, 'rail', e0), 'hop 0.15 s before the end of a 40 m rail');
    const plain = enter(ctx.cruising(longRail(80)), 'rail')!.run(1.4).step(TAP);
    const left = plain.until((q) => q.k.mode === 'ground', GAS, 6);
    if (left !== null) {
      plain.run(3);
      ctx.info.saving80m = (-plain.k.pos.z - top * plain.time) / top;
    }

    const gapOk = (gap: number) => {
      const q = enter(ctx.cruising(longRail(600, [straightRail(2, -gap, 0.3, 5, 600)])), 'rail')!.run(0.5);
      q.step({ ...TAP, steer: 1 }).run(1.5);
      return q.k.mode === 'rail' && Math.abs(q.k.pos.x + gap) < 0.3;
    };
    const reach = upperLimit(4, 20, (g) => gapOk(g), 8);
    if (reach !== null) {
      ctx.info.maxSwitchGap = reach;
      ctx.set('rail.sideSwitchReach', reach, 'widest gap hopped to a parallel rail');
    }
    const off = enter(ctx.cruising(longRail()), 'rail')!.run(0.5).step({ ...TAP, steer: 1 }).run(1.5);
    ctx.info.sideExitShift = -off.k.pos.x;
  },
};

export const startRide = (ctx: Ctx, angle = 30, length = 600) => enter(ctx.cruising(rideWallWorld(angle, 6, length)), 'wall', 3);

/** The ride wall of `rideWallWorld`, but curving in toward the kart on the given radius. */
export function concaveWallWorld(radius = 100) {
  const w = rideWallWorld(30);
  const segments: SegmentSpec[] = [];
  let a = (30 * Math.PI) / 180;
  let x = Math.sin(a) * 10, z = -(WALL_LIP + 6) + Math.cos(a) * 10;
  for (let d = -10; d < 400; d += 2) {
    const nx = x - Math.sin(a) * 2, nz = z - Math.cos(a) * 2;
    segments.push({ x0: x, z0: z, x1: nx, z1: nz, rideable: true });
    x = nx; z = nz;
    if (d > 0) a += 2 / radius;
  }
  const ground = makeWorld({ segments });
  return { ...ground, ground: w.ground };
}
/** Two facing walls `gap` apart after the ramp of `rideWallWorld`. */
export function facingWallsWorld(gap: number) {
  const w = makeWorld({ segments: [-1, 1].map((m): SegmentSpec => ({ x0: m * gap / 2, z0: -WALL_LIP, x1: m * gap / 2, z1: -900, rideable: true })) });
  w.ground = rideWallWorld(30).ground;
  return w;
}

const wl = ['wall.maxDuration', 'wall.maxEntryAngle', 'wall.exitBoostDuration'];
const wlMore = ['wall.duration', 'wall.chargeTime', 'wall.speed', 'wall.boostDuration', 'wall.maxClimbAngle', 'wall.steerAuthority', 'wall.chainGap',
  'wall.approachAngleLimits', 'wall.approachAngleHigh', 'wall.minSpeed', 'wall.attachWindowAfterTrick', 'wall.exitSideSpeed'];
export const wallRide: Suite = {
  id: 'wallRide',
  stage: 'B',
  keys: [...wl, ...wlMore],
  enabled: (t) => traversalOn(t, 'wall'),
  measure(ctx) {
    const top = ctx.topSpeed();
    const r = startRide(ctx);
    if (!r) return fail(ctx, wl, 'flying off a ramp into a rideable wall at 30 deg did not start a ride');
    const t0 = r.time - SIM_DT;
    const p0 = { ...r.k.pos };
    const pts: Pt[] = [[0, p0.y]];
    let peak = 0;
    r.onStep = (q) => {
      const s = Math.hypot(q.k.pos.x - p0.x, q.k.pos.z - p0.z);
      pts.push([s, q.k.pos.y]);
      if (q.k.mode === 'wall') peak = Math.max(peak, q.k.speed);
    };
    const dur = r.until((q) => q.k.mode !== 'wall', GAS, 15);
    ctx.set('wall.maxDuration', dur === null ? null : dur + SIM_DT, 'flat wall, neutral stick');
    ctx.info.speed = peak / top;
    ctx.set('wall.speed', peak / top);
    // Tier times on a concave wall, which lasts long enough for every tier.
    const cw = enter(ctx.cruising(concaveWallWorld()), 'wall', 3);
    const c0 = cw ? cw.time - SIM_DT : 0;
    const nT = ctx.list('wall.chargeTime', [1, 2, 3]).length;
    const tiers = cw ? tierTimes(cw, c0, 'wall', (q) => q.k.mode === 'wall', GAS, nT) : [];
    if (cw) ctx.set('wall.chargeTime', tiers, 'on a concave wall');
    const cd = cw ? cw.until((q) => q.k.mode !== 'wall', GAS, 15) : null;
    ctx.set('wall.duration', cw && cd !== null && dur !== null ? [dur + SIM_DT, cw.time - c0] : null, '[flat, concave at 100 m radius]');
    const steep = startRide(ctx, 45);
    if (steep) ctx.set('wall.maxClimbAngle', Math.atan2(steep.k.vel.y, steep.k.speed) * RAD2DEG, 'initial climb after a 45 deg entry');
    const climbAt = (steer: number) => {
      const q = startRide(ctx)!.run(0.6, { throttle: 1, steer });
      return Math.atan2(q.k.vel.y, q.k.speed) * RAD2DEG;
    };
    // The wall is on the right, so steering right climbs. Half a second stays inside any cap.
    ctx.set('wall.steerAuthority', (climbAt(-0.8) - climbAt(0)) / 0.48, 'rate of change of climb angle at full stick');
    ctx.set('wall.chainGap', chainReach(ctx), 'widest gap between facing walls crossed by one jump');
    ctx.info.timeoutBoost = awarded(r, 'wall', 0);
    const ev = r.all('chargeLevel').filter((e) => e.source === 'wall');
    ctx.plot('moveCharge.wall', [[0, 0], ...ev.map((e): Pt => [e.time - t0, e.level])]);
    ev.forEach((e) => (ctx.info[`charge${e.level}`] = e.time - t0));
    const rise = Math.max(...pts.map((p) => p[1])) - p0.y;
    r.run(1);
    ctx.plot('wallRide.side', pts, 4);
    ctx.info.rise = rise;

    const steepest = upperLimit(20, 89, (a) => !!startRide(ctx, a));
    ctx.set('wall.maxEntryAngle', steepest, 'airborne off a ramp');
    const shallowest = threshold(0, 30, (a) => !!rideBeside(ctx, a), 8);
    ctx.set('wall.approachAngleLimits', shallowest === null || steepest === null ? null : [shallowest, steepest], 'angle between approach and wall');
    // Smallest entry angle that gives (nearly) the full climb.
    const climb = (a: number) => startRide(ctx, a)?.k.vel.y ?? NaN;
    const full = steepest === null ? NaN : climb(steepest - 3);
    ctx.set('wall.approachAngleHigh', Number.isFinite(full) ? threshold(15, steepest! - 3, (a) => climb(a) >= 0.97 * full, 7) : null, 'entry angle that reaches 97% of the full climb');
    ctx.set('wall.minSpeed', threshold(0.3, 1, (f) =>
      ctx.rig(rideWallWorld(30), { speed: f * top }).until((q) => q.k.mode === 'wall', pinned(f * top, GAS), 4) !== null, 9));
    ctx.set('wall.attachWindowAfterTrick', upperLimit(0.1, 5, (s) => !!rideBeside(ctx, 30, s, true), 9), 'latest wall contact after a trick off a ramp, holding the kart aloft');
    const off = startRide(ctx)!.run(0.8);
    const { x, z } = off.k.pos;
    // Tangent of the fixture's wall and the normal toward its free side.
    const along = 30 / RAD2DEG;
    off.step(TAP).run(0.75 - SIM_DT);
    ctx.set('wall.exitSideSpeed', (-(off.k.pos.x - x) * Math.cos(along) + (off.k.pos.z - z) * Math.sin(along)) / 0.75, 'mean sideways speed over the first 0.75 s after jumping off');

    const boosts = Array.from({ length: tiers.length || ev.length }, (_, i) => {
      const q = (i < ev.length ? startRide(ctx) : enter(ctx.cruising(concaveWallWorld()), 'wall', 3))!;
      q.until((w) => level(w) >= i + 1 || w.k.mode !== 'wall', GAS, 10);
      const from = q.events.length;
      q.step(TAP);
      q.until((w) => w.k.mode === 'ground', GAS, 5);
      const b = awarded(q, 'wall', from);
      return b;
    });
    const want = ctx.target('wall.exitBoostDuration')?.value;
    ctx.set('wall.exitBoostDuration', Array.isArray(want) ? boosts : (boosts[1] ?? boosts[0] ?? 0), Array.isArray(want) ? 'jumping off' : 'jumping off at tier 2');
    ctx.set('wall.boostDuration', boosts, 'jumping off');
    optional(ctx, ['wall.exitBoost'], boosts, 'jumping off');
  },
};

/**
 * Take off from a high ramp and, after `wait` seconds in the air, put a wall alongside the kart on
 * its right meeting it at `angle` degrees. Null if no ride follows.
 */
function rideBeside(ctx: Ctx, angle: number, wait = 0.05, trick = false): Rig | null {
  const base = rideWallWorld(30);
  const walls: WallSpec[] = [];
  const w = makeWorld({ walls, killY: -2000 });
  w.ground = (x, y, z, m, out) => {
    const g = base.ground(x, y, z, m, out);
    if (g && -z >= WALL_LIP) g.y = -1000;
    return g;
  };
  const r = ctx.cruising(w);
  r.until((q) => q.k.mode === 'air', GAS, 3);
  if (trick) r.run(0.03).step(TAP);
  // Hold height so a long wait does not end in a recovery.
  const y = r.k.pos.y;
  r.run(wait, (q) => {
    q.k.pos.y = y;
    q.k.vel.y = 0;
    return GAS;
  });
  const a = angle / RAD2DEG;
  const nx = -Math.cos(a), nz = Math.sin(a);
  walls.push({ x: r.k.pos.x - 1.4 * nx, z: r.k.pos.z - 1.4 * nz, nx, nz, rideable: true });
  return enter(r, 'wall', 0.6);
}

function chainReach(ctx: Ctx): number | null {
  const ok = (gap: number) => {
    const r = ctx.cruising(facingWallsWorld(gap), { spawns: [{ ...ORIGIN, x: -gap / 2 + 1.4 }] });
    if (!enter(r, 'wall', 3)) return false;
    r.run(0.6).step(TAP);
    return r.until((q) => q.all('wallRideStart').length > 1, { throttle: 1 }, 2) !== null;
  };
  return upperLimit(5, 24, ok, 8);
}

export const traversalSuites: Suite[] = [glide, chargeJump, rail, wallRide];
