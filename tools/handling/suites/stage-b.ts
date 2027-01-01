// Stage B suites (slipstream, glide, rails, wall ride, water, classes, stats).
//
// To add one, append a Suite here (or in its own file listed in ./index.ts):
//
// export const glide: Suite = {
//   id: 'glide',
//   stage: 'B',
//   keys: ['glide.speed', 'glide.ratio'],
//   tuning: { traversal: { enabled: 1 } },         // applied for this suite only
//   enabled: (t) => t.traversal.enabled > 0,       // false keeps the keys 'pending'
//   measure(ctx) {
//     const rig = ctx.cruising(surfaceWorld('glidePad', 10, 20));
//     rig.until((r) => r.k.mode === 'glide');
//     ctx.set('glide.speed', rig.k.speed / ctx.topSpeed());
//     ctx.plot('glide.height', [[0, 0], [1, 2]]);  // saved to series.json
//   },
// };
//
// Target keys claimed here automatically leave the 'pending' list and join the tolerance tests.
import type { Tuning } from '../../../src/sim/kart/tuning';
import { headingOf, wrapAngle } from '../../../src/sim/kart/types';
import { fieldMoves, kartMoves } from '../../../src/sim/kart/session';
import { ORIGIN, makeWorld, surfaceWorld } from '../lib/fixtures';
import { GAS } from '../lib/rig';
import type { Ctx, Suite } from '../lib/suite';
import { trackBoost } from './boost';
import { threshold } from './drive';
import { traversalSuites } from './traversal';

const moveNames = () => [...kartMoves, ...fieldMoves].map((m) => m.name.toLowerCase());
function raceMoveOn(t: Tuning, name: string, re: RegExp): boolean {
  const sub = (t.race as unknown as Record<string, { enabled?: number } | undefined>)[name];
  return t.race.enabled !== 0 && sub?.enabled !== 0 && moveNames().some((n) => re.test(n));
}

// These switch on once moves with matching names are registered in src/sim/kart/moves.
const pair = (ctx: Ctx, gap: number, side = 0) => ctx.cruising(undefined, { spawns: [{ ...ORIGIN, x: side, z: gap }, { ...ORIGIN }] });

const slipstream: Suite = {
  id: 'slipstream',
  stage: 'B',
  keys: ['slipstream.chargeTime', 'slipstream.duration', 'slipstream.multiplier', 'slipstream.range', 'slipstream.width', 'slipstream.graceTime', 'slipstream.minSpeed', 'slipstream.steerScale'],
  enabled: (t) => raceMoveOn(t, 'draft', /draft|slipstream/),
  measure(ctx) {
    const gap = Math.max(4, ctx.num('slipstream.range', 12) * 0.4);
    const r = pair(ctx, gap);
    ctx.set('slipstream.chargeTime', r.until((q) => q.k.boostSource === 'draft', [GAS, GAS], 10), `${gap.toFixed(1)} m behind`);
    if (r.k.boostSource === 'draft') {
      // Move the leader aside so the follower can boost freely.
      r.s.karts[1].pos.x += 50;
      const b = trackBoost(ctx, r, 'draft', undefined, [GAS, {}]);
      ctx.set('slipstream.duration', b.duration);
      ctx.set('slipstream.multiplier', b.mult);
    }
    const out = pair(ctx, gap).run(0.5, [GAS, GAS]);
    out.s.karts[1].pos.x += 50;
    ctx.set('slipstream.graceTime', out.until((q) => !q.k.drafting, [GAS, GAS], 3));
    const top = ctx.topSpeed();
    ctx.set('slipstream.minSpeed', threshold(0.3, 1, (f) => {
      const q = ctx.rig(undefined, { spawns: [{ ...ORIGIN, z: gap }, { ...ORIGIN }], speed: f * top });
      q.run(0.03, [(w) => w.hold(f * top), (w) => w.hold(f * top, {}, 1)]);
      return q.k.drafting;
    }));
    // Steering during the burst against the same speed while boosting from another source.
    const yawWith = (src: 'draft' | 'drift') => {
      const q = ctx.cruising();
      ctx.boost(q, 3, src);
      const inp = { throttle: 1, steer: 0.6 };
      return q.run(1, inp).measureTurn(0.5, inp).yawRate;
    };
    ctx.set('slipstream.steerScale', yawWith('draft') / yawWith('drift'));
    const wakes = (g: number, side = 0) => {
      const q = pair(ctx, g, side).run(0.05, [GAS, GAS]);
      return q.k.drafting || q.k.draftCharge > 0;
    };
    const range = threshold(0, 60, (x) => wakes(gap + 60 - x), 12);
    ctx.set('slipstream.range', range === null ? null : gap + 60 - range);
    const half = threshold(0, 10, (x) => wakes(gap, 10 - x), 12);
    ctx.set('slipstream.width', half === null ? null : 2 * (10 - half), `full width ${gap.toFixed(1)} m behind`);
  },
};

const water: Suite = {
  id: 'water',
  stage: 'B',
  keys: ['water.speed', 'water.yawScale', 'water.gripTime', 'water.bounceMinDrop', 'water.waveMinHeight', 'water.bobAmplitude'],
  enabled: (t) => raceMoveOn(t, 'water', /water/),
  measure(ctx) {
    ctx.set('water.speed', ctx.settle(ctx.cruising(surfaceWorld('water'))) / ctx.topSpeed());
    const steer = { throttle: 1, steer: 1 };
    const yaw = (s: 'water' | 'road') => ctx.cruising(surfaceWorld(s)).run(4, steer).measureTurn(1, steer).yawRate;
    ctx.set('water.yawScale', yaw('water') / yaw('road'), 'steady state, each at its own cruising speed');

    const sea = ctx.cruising(surfaceWorld('water'));
    const gentle = { throttle: 1, steer: 0.4 };
    const rate = sea.run(3, gentle).measureTurn(0.5, gentle).yawRate;
    ctx.set('water.gripTime', wrapAngle(sea.k.heading - headingOf(sea.k.vel.x, sea.k.vel.z)) / rate, 'steady lag angle / yaw rate');

    const rebounds = (h: number) => {
      const w = makeWorld({ ground: (_x, z, g) => { if (-z < 8) g.y = h; else g.surface = 'water'; } });
      return ctx.cruising(w, { spawns: [{ ...ORIGIN, y: h }] }).run(3).all('takeoff').length > 1;
    };
    ctx.set('water.bounceMinDrop', threshold(0.5, 6, rebounds, 8), 'lowest drop onto water that rebounds');

    const crests = (h: number) => {
      const w = makeWorld({ ground: (_x, z, g) => {
        const u = Math.max(-1, Math.min(1, (-z - 20) / 3));
        const s = (h * Math.PI * Math.cos((u * Math.PI) / 2)) / 6;
        const inv = 1 / Math.hypot(1, s);
        g.surface = 'water';
        g.y = h * Math.cos((u * Math.PI) / 2);
        g.normal.y = inv;
        g.normal.z = -(u < 0 ? 1 : -1) * s * inv;
      } });
      const q = ctx.cruising(w);
      q.until((r) => r.k.mode === 'air' || r.k.pos.z < -40, GAS, 3);
      return q.k.mode === 'air' && !!q.run(0.03).step({ throttle: 1, drift: true }).find('trick');
    };
    ctx.set('water.waveMinHeight', threshold(0.1, 1.5, crests, 9), 'lowest 6 m long wave that allows a trick');

    const still = ctx.rig(surfaceWorld('water')).run(3, {});
    let bob = 0;
    still.onStep = (q) => (bob = Math.max(bob, Math.abs(q.k.ext.waterBob ?? 0)));
    still.run(6, {});
    ctx.set('water.bobAmplitude', bob, 'peak visual heave at rest');
  },
};

export const stageBSuites: Suite[] = [slipstream, water, ...traversalSuites];
