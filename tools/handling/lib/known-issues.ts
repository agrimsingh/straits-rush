import { SPEED_CLASSES } from '../../../src/sim/kart/classes';
import { kartMoves } from '../../../src/sim/kart/session';
import { defaultTuning, type Tuning } from '../../../src/sim/kart/tuning';
import { ORIGIN, makeWorld } from './fixtures';
import { wrapAngle } from '../../../src/sim/kart/types';
import { GAS, Rig } from './rig';
import { SNAKE_PATTERNS, botHopsOnStraight, snakeRun } from './snake';
import { rideWallWorld } from './traversal-fixtures';

/**
 * Metrics known to be out of tolerance or unmeasurable. Their tests are skipped while listed.
 * Remove an entry once the runner shows it passing.
 */
export const knownMetricIssues: Record<string, string> = {};

export interface Probe {
  id: string;
  title: string;
  /** Present while this is an open sim bug; the test is skipped. */
  bug?: string;
  /** Returns null when the behaviour is correct, otherwise what went wrong. */
  check(t?: Tuning): string | null;
}

export const cornerWorld = () => makeWorld({ walls: [{ x: 0, z: -12, nx: 0, nz: 1 }, { x: 12, z: 0, nx: -1, nz: 0 }] });

export const probes: Probe[] = [
  {
    id: 'stuck-in-corner',
    title: 'a kart wedged in a corner with throttle held is eventually recovered',
    check(t = defaultTuning()) {
      const r = new Rig(cornerWorld(), { tuning: t, speed: t.speed.topSpeed, spawns: [{ ...ORIGIN, x: 6, z: -6, heading: -Math.PI / 4 }] });
      r.run(2);
      const p = { ...r.k.pos };
      r.run(t.recovery.stuckSeconds * 3);
      if (r.find('recoverStart') || Math.hypot(r.k.pos.x - p.x, r.k.pos.z - p.z) > 3) return null;
      return `pinned at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) reporting speed ${r.k.speed.toFixed(1)} m/s`;
    },
  },
  {
    id: 'head-on-bump',
    title: 'a head-on bump between karts neither accelerates nor flings karts backwards violently',
    check(t = defaultTuning()) {
      const v = t.speed.topSpeed;
      const r = new Rig(undefined, { tuning: t, speed: v, spawns: [{ ...ORIGIN }, { ...ORIGIN, x: 0.3, z: -15, heading: Math.PI }] });
      let min = 0;
      r.onStep = (q) => q.s.karts.forEach((k) => (min = Math.min(min, k.speed)));
      r.run(3, [GAS, GAS]);
      return min < -0.5 * v ? `two karts meeting head-on at ${v} m/s: one was sent backwards at ${(-min).toFixed(1)} m/s` : null;
    },
  },
  {
    id: 'wall-ride-end',
    title: 'riding past the free end of a wall segment leaves the wall',
    check(t = defaultTuning()) {
      const tv = (t as unknown as { traversal?: { enabled?: number } }).traversal;
      if (!tv?.enabled || !kartMoves.length) return null;
      const r = new Rig(rideWallWorld(30, 6, 30), { tuning: t, speed: t.speed.topSpeed });
      if (!r.untilEvent('wallRideStart', GAS, 3)) return null;
      // The fixture's wall runs 30 degrees to the left of the approach.
      const along = Math.PI / 6;
      const off = () => wrapAngle(r.k.heading - along);
      let worst = 0;
      // Turning past the line of the wall means the ride is wrapping round its end.
      const left = r.until(() => {
        worst = Math.max(worst, off());
        return r.k.mode !== 'wall';
      }, GAS, 15);
      const deg = (Math.max(worst, Math.abs(off())) * 180) / Math.PI;
      return left !== null && deg < 20 ? null : `heading ${deg.toFixed(0)} deg off the line of a straight wall when leaving its end`;
    },
  },
  {
    id: 'bot-straight',
    title: 'the test bot does not drift on a straight in any class',
    check(t = defaultTuning()) {
      for (const id of SPEED_CLASSES) for (const lane of [0, 0.6]) {
        const n = botHopsOnStraight(t, id, lane);
        if (n) return `the bot hopped ${n} times on a straight in ${id}`;
      }
      return null;
    },
  },
  {
    id: 'snaking',
    title: 'alternating drifts down a straight is no faster than holding throttle',
    bug: "accepted: wide, counter-steered tier-1 drifts are faster than driving straight. Tapering counter-steer charge closed this but cost ordinary drivers 13-19% of their drift boost and left a tighter snaking form open, so it was reverted",
    check(t = defaultTuning()) {
      // The slow-charging patterns that pay off, plus one fast one.
      let best = -Infinity;
      for (const p of SNAKE_PATTERNS) if (p.rest === 0 && (p.bias <= 0 || (p.tier === 1 && p.bias === 0.7))) best = Math.max(best, snakeRun(t, p, 'standard', 8).gain);
      return best <= 0.005 ? null : `zigzag drifting gains ${(best * 100).toFixed(1)}% on a 16 m walled straight`;
    },
  },
];
