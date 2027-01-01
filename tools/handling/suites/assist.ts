// Stage B: steering assist on a straight road, observed through the kart's motion.
import { kartMoves } from '../../../src/sim/kart/session';
import { SIM_DT, type KartWorld } from '../../../src/sim/kart/types';
import { GAS, RAD2DEG, type Rig } from '../lib/rig';
import { straightRoad } from '../lib/road';
import type { Ctx, Suite } from '../lib/suite';
import { threshold } from './drive';

const HW = 14;

/** Assisted kart cruising `inset` metres inside the left edge. */
function onRoad(ctx: Ctx, w: KartWorld, inset: number, heading = 0): Rig {
  const r = ctx.cruising(w, { spawns: [{ x: inset - HW, y: 0, z: 0, heading }] });
  r.k.assist = true;
  return r;
}

const corrects = (r: Rig) => r.run(0.5).k.heading < -1e-4;

export const assistSuite: Suite = {
  id: 'assist',
  stage: 'B',
  keys: ['assist.edgeBand', 'assist.dropBand', 'assist.lookahead', 'assist.fadeIn'],
  enabled: (t) => !!t.assist?.enabled && kartMoves.some((m) => /assist/i.test(m.name)),
  measure(ctx) {
    const verge = straightRoad(HW);
    const ledge = straightRoad(HW, 'drop');
    const band = (w: KartWorld) => {
      const x = threshold(0, HW, (d) => corrects(onRoad(ctx, w, HW - d)), 10);
      return x === null ? null : HW - x;
    };
    const edge = band(verge);
    ctx.set('assist.edgeBand', edge, 'distance from the edge where correction starts');
    ctx.set('assist.dropBand', band(ledge), 'same beside an open drop');

    if (edge !== null) {
      // Driving toward the edge at a shallow angle, correction starts this much earlier in time.
      const a = 0.15;
      const v = ctx.topSpeed();
      const q = onRoad(ctx, verge, edge + 5, a);
      q.until((x) => x.k.yawRate < -1e-5, GAS, 4);
      ctx.set('assist.lookahead', (HW + q.k.pos.x - edge) / (v * Math.sin(a)), 'lead time when closing on the band');
    }

    // Held still deep in the band while the pull builds.
    const f = onRoad(ctx, ledge, 0.5, 0.3);
    const hold = (q: Rig) => {
      q.k.pos.x = 0.5 - HW;
      q.k.heading = 0.3;
      return GAS;
    };
    const trace: number[] = [];
    f.onStep = (q) => trace.push(q.k.ext.assistPull ?? -q.k.steer);
    f.run(3, hold);
    const end = trace[trace.length - 1];
    const full = trace.findIndex((p) => p >= 0.95 * end);
    ctx.set('assist.fadeIn', end > 0 ? (full + 1) * SIM_DT : null, 'time to 95% of the pull');

    // Largest yaw the assist adds over neutral steering.
    for (const [w, name] of [[verge, 'verge'], [ledge, 'drop']] as const) {
      let most = 0;
      for (const a of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const r = onRoad(ctx, w, 0.5, a);
        r.onStep = (q) => (most = Math.max(most, -q.k.yawRate));
        r.run(1);
      }
      ctx.info[`maxYaw.${name}`] = most * RAD2DEG;
    }
  },
};
