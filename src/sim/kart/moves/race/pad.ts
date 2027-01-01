import { DEG, applyBoost, clamp, type KartMove } from '../../kart';
import type { Tuning } from '../../tuning';
import { makeGroundHit, wrapAngle, type KartEvent, type KartState, type KartWorld } from '../../types';

export const raceOn = (t: Tuning) => t.race.enabled !== 0;

const buf = makeGroundHit();
const onPad = (k: KartState) => k.mode === 'ground' && k.surface === 'boostPad';

const quiet: KartEvent[] = [];
/** Tops up the running boost without another `boostStart`. */
function refresh(k: KartState, t: Tuning): void {
  const dur = t.boost.padDuration;
  if (k.boostTime > 0 && (k.boostTime < dur || k.boostSource !== 'pad')) {
    applyBoost(k, dur, 'pad', quiet, 0, t, t.boost.padMult);
    quiet.length = 0;
  }
}

/** True when the kart faces back against the pad's direction, or the road's where the pad has none. */
export function wrongWayOnPad(k: KartState, heading: number | undefined, world: KartWorld, t: Tuning): boolean {
  const max = t.race.pad.maxCrossDeg * DEG;
  if (max >= Math.PI) return false;
  if (heading === undefined || !Number.isFinite(heading)) {
    const at = world.probe?.(k.pos.x, k.pos.y, k.pos.z);
    if (!at || Math.abs(at.offset) > at.halfWidth + 3) return false;
    heading = at.heading;
  }
  return Math.abs(wrapAngle(heading - k.heading)) > max;
}

export const padMove: KartMove = {
  name: 'race.pad',
  step(k, input, { t, world, dt }) {
    const p = t.race.pad;
    if (k.ext.padHold === undefined || !raceOn(t) || !p.enabled || p.alignDegPerSec <= 0) return false;
    if (!onPad(k) || k.boostTime <= 0 || k.driftDir !== 0 || k.hopping || k.wallTime > 0) return false;
    if (Math.abs(input.steer) >= p.alignStickCutoff) return false;
    buf.heading = undefined;
    const g = world.ground(k.pos.x, k.pos.y - k.hopHeight, k.pos.z, 0.8, buf);
    if (!g || g.surface !== 'boostPad' || g.heading === undefined || !Number.isFinite(g.heading)) return false;
    const err = wrapAngle(g.heading - k.heading);
    if (Math.abs(err) > p.alignMaxDeg * DEG) return false;
    const lim = p.alignDegPerSec * DEG * dt;
    k.heading = wrapAngle(k.heading + clamp(err, -lim, lim));
    return false;
  },
  after(k, _input, { t, world, events, dt }) {
    const p = t.race.pad;
    const hold = k.ext.padHold;
    if (!raceOn(t) || !p.enabled || t.boost.padDuration <= 0) {
      if (hold !== undefined) delete k.ext.padHold;
      return;
    }
    let forward = onPad(k) && k.speed >= p.minSpeed;
    if (forward) {
      buf.heading = undefined;
      forward = !wrongWayOnPad(k, world.ground(k.pos.x, k.pos.y - k.hopHeight, k.pos.z, 0.8, buf)?.heading, world, t);
    }
    if (forward) {
      if (hold === undefined) applyBoost(k, t.boost.padDuration, 'pad', events, 0, t, t.boost.padMult);
      else if (k.boostSource === 'coin' && k.boostTime > 0) applyBoost(k, t.boost.padDuration, 'pad', events, 0, t, t.boost.padMult);
      else refresh(k, t);
      k.ext.padHold = Math.max(dt, p.rearm);
    } else if (hold !== undefined) {
      if (hold - dt <= 1e-9) delete k.ext.padHold;
      else k.ext.padHold = hold - dt;
    }
  },
};
