// Stage A: air, tricks, coins, off-road, walls, bumps, hits and recovery.
import { knockKart } from '../../../src/sim/kart/kart';
import { SIM_DT, SIM_HZ, type SurfaceKind } from '../../../src/sim/kart/types';
import { ORIGIN, STANDARD_RAMP, coinLine, ledgeWorld, rampWorld, surfaceWorld, wallAhead, type RampSpec } from '../lib/fixtures';
import { GAS, RAD2DEG, type Input, type Rig } from '../lib/rig';
import type { Ctx, Pt, Suite } from '../lib/suite';
import { trackBoost } from './boost';

function jump(ctx: Ctx, spec: RampSpec): number {
  const r = ctx.cruising(rampWorld(spec));
  if (!r.untilEvent('takeoff', GAS, 5)) return NaN;
  return r.until((q) => q.k.mode === 'ground', GAS, 10) ?? NaN;
}

/** Drive at the standard ramp and tap drift `offset` ticks from the take-off tick. */
export function trickRun(ctx: Ctx, takeoffTick: number, offset: number): Rig {
  const r = ctx.cruising(rampWorld(STANDARD_RAMP));
  const press = takeoffTick + offset;
  const d = (q: Rig): Input => ({ throttle: 1, drift: q.s.tick + 1 >= press && q.s.tick + 1 < press + 4 });
  r.until((q) => q.s.tick > Math.max(press, takeoffTick) + 1 || q.k.trickActive, d, 6);
  return r;
}

export function takeoffTick(r: Rig): number {
  r.until((q) => q.k.mode === 'air', GAS, 6);
  return r.s.tick;
}

export const air: Suite = {
  id: 'air',
  stage: 'A',
  keys: ['trick.window', 'trick.windowSplit', 'trick.duration', 'trick.multiplier', 'air.gravity', 'air.yawRate', 'air.typicalRampAirtime'],
  measure(ctx) {
    const t0 = takeoffTick(ctx.cruising(rampWorld(STANDARD_RAMP)));
    const ok = (o: number) => trickRun(ctx, t0, o).find('trick')?.level === 0;
    // Find both edges of the accepted window around a press just after take-off.
    const seed = [2, 1, 0, 4, 8, -2].find(ok);
    if (seed !== undefined) {
      const edge = (dir: number) => {
        let good = seed;
        let bad = seed + dir * 8;
        while (ok(bad) && Math.abs(bad) < 3 * SIM_HZ) {
          good = bad;
          bad += dir * 16;
        }
        while (Math.abs(bad - good) > 1) {
          const mid = Math.trunc((good + bad) / 2);
          if (ok(mid)) good = mid;
          else bad = mid;
        }
        return good;
      };
      const lo = edge(-1);
      const hi = edge(1);
      ctx.set('trick.window', (hi - lo + 1) * SIM_DT, 'whole window, before and after take-off');
      ctx.set('trick.windowSplit', [Math.max(0, -lo) * SIM_DT, Math.max(0, hi) * SIM_DT]);
      const r = trickRun(ctx, t0, seed);
      if (r.until((q) => q.k.boostTime > 0, GAS, 6) !== null) {
        const b = trackBoost(ctx, r, 'trick');
        ctx.set('trick.duration', b.duration);
        ctx.set('trick.multiplier', b.mult);
      }
    } else ctx.set('trick.window', 0, 'no trick possible off the test ramp');

    const h = 25;
    const r = ctx.cruising(ledgeWorld(h, 10), { spawns: [{ ...ORIGIN, y: h }] });
    r.until((q) => q.k.mode === 'air', GAS, 5);
    r.run(0.1);
    const vy0 = r.k.vel.y;
    r.run(0.4);
    ctx.set('air.gravity', (vy0 - r.k.vel.y) / 0.4);
    const steer = { throttle: 1, steer: 1 };
    r.run(0.5, steer);
    ctx.set('air.yawRate', r.k.mode === 'air' ? r.measureTurn(0.2, steer).yawRate * RAD2DEG : null);

    ctx.setWithin('air.typicalRampAirtime', [
      jump(ctx, { at: 10, length: 8, height: 1.4 }),
      jump(ctx, { at: 10, length: 12, height: 3, landing: -6 }),
    ], 'small and large ballistic test ramps must land inside the span');
  },
};

export const surface: Suite = {
  id: 'surface',
  stage: 'A',
  keys: ['coins.cap', 'coins.maxBonus', 'coins.lostOnHit', 'offroad.speed', 'offroad.decel'],
  measure(ctx) {
    const top = ctx.topSpeed();
    const cap = ctx.num('coins.cap', 10);
    const r = ctx.cruising(coinLine(Math.ceil(cap * 1.5) + 5));
    r.run(8);
    const end = ctx.settle(r);
    ctx.set('coins.cap', r.k.coins);
    ctx.set('coins.maxBonus', end / top - 1);
    const c0 = r.k.coins;
    knockKart(r.k, r.t.bump.knockDuration, r.s.events, r.t);
    ctx.set('coins.lostOnHit', c0 - r.k.coins, 'after a spin-out');

    const kinds: SurfaceKind[] = ['dirt', 'grass', 'sand'];
    const fr: number[] = [];
    for (const kind of kinds) {
      const o = ctx.cruising(surfaceWorld(kind, 10));
      o.until((q) => q.k.onOffroad || -q.k.pos.z > 12, GAS, 5);
      const t0 = o.time;
      const pts: Pt[] = [[0, o.k.speed / top]];
      o.onStep = (q) => pts.push([q.time - t0, q.k.speed / top]);
      const v0 = o.k.speed;
      o.run(0.25);
      if (kind === 'grass') ctx.set('offroad.decel', (v0 - o.k.speed) / 0.25, 'first 0.25 s on grass');
      o.run(3.25);
      fr.push(o.k.speed / top);
      ctx.plot(`offroad.${kind}`, pts, 4);
    }
    ctx.set('offroad.speed', fr, 'dirt, grass, sand');
    if (ctx.record) {
      const o = ctx.cruising(surfaceWorld('grass'));
      o.step({ throttle: 1, useItem: true });
      const pts: Pt[] = [[0, 1]];
      o.onStep = (q) => pts.push([q.time, q.k.speed / top]);
      o.run(3.5);
      ctx.plot('offroad.boost', pts, 4);
    }
  },
};

/** Fraction of speed lost on the tick a wall is first touched. */
export function wallLoss(r: Rig): number | null {
  let before = r.k.speed;
  let lost: number | null = null;
  r.until((q) => {
    if (q.k.wallTime > 0) lost = 1 - q.k.speed / before;
    before = q.k.speed;
    return lost !== null;
  }, GAS, 6);
  return lost;
}

/** Sideways shift of each of two equal karts after a side contact. */
export function sideBump(ctx: Ctx): { rig: Rig; push: number } {
  const d = ctx.tuning.bump.radius * 2 - 0.02;
  const rig = ctx.cruising(undefined, { spawns: [{ ...ORIGIN, x: -d }, { ...ORIGIN }] });
  rig.run(1.5, [GAS, GAS]);
  return { rig, push: rig.s.karts[1].pos.x - 0.01 };
}

export const contact: Suite = {
  id: 'contact',
  stage: 'A',
  keys: ['collision.wallGlancingLoss', 'collision.wallHeadOnLoss', 'collision.bumpPush', 'collision.spinOutDuration', 'collision.respawnTime'],
  measure(ctx) {
    ctx.set('collision.wallGlancingLoss', wallLoss(ctx.cruising(wallAhead(15, 15))), 'impact at 15 deg');
    ctx.set('collision.wallHeadOnLoss', wallLoss(ctx.cruising(wallAhead(90, 15))));
    if (ctx.record) {
      const pts: Pt[] = [];
      for (let a = 5; a <= 90; a += 5) pts.push([a, wallLoss(ctx.cruising(wallAhead(a, 15))) ?? 0]);
      ctx.plot('wallLoss', pts);
    }
    const b = sideBump(ctx);
    ctx.set('collision.bumpPush', b.rig.find('bump') ? b.push : null, 'per kart, equal masses');

    const k = ctx.cruising();
    knockKart(k.k, k.t.bump.knockDuration, k.s.events, k.t);
    ctx.set('collision.spinOutDuration', k.until((q) => q.k.mode !== 'knocked', GAS, 10));

    const r = ctx.cruising(ledgeWorld(0, 20, null));
    const off = r.untilEvent('takeoff', GAS, 5);
    const st = r.untilEvent('recoverStart', GAS, 15);
    const re = st && r.untilEvent('respawn', GAS, 15);
    ctx.set('collision.respawnTime', st && re ? re.time - st.time : null, 'recovery start to control regained');
    if (off && re) ctx.info.fallToRespawn = re.time - off.time;
  },
};
