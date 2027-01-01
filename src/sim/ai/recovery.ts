// Getting back on track: wrong way, off the road, stuck against walls.
import type { KartState } from '../race/kart';
import { DT, modeOf, clamp, headingOf, isSlowSurface, stalled, wrapAngle, type DriveInput } from './handling';
import { idxOf, pointOn, type NavRoute } from './nav';
import { AI_TUNING } from './tuning';

export type RecoverState = 'none' | 'rejoin' | 'offroad' | 'turnaround' | 'reverse' | 'respawn';
const R = AI_TUNING.recover;

export interface Recovery {
  state: RecoverState;
  time: number;
  wrong: number;
  off: number;
  stuck: number;
  stuckMark: number;
  tries: number;
  dir: number;
  mark: number;
  markTime: number;
  px: number;
  pz: number;
  /** Net progress over a short window, which ignores a kart shaking in place. */
  wx: number;
  wz: number;
  wt: number;
  net: number;
  afterReverse: RecoverState;
  pt: { x: number; y: number; z: number };
}

export const createRecovery = (): Recovery => ({ state: 'none', time: 0, wrong: 0, off: 0, stuck: 0, stuckMark: 0, tries: 0, dir: 1, mark: NaN, markTime: 0, px: 0, pz: 0, wx: 0, wz: 0, wt: 0, net: Infinity, afterReverse: 'rejoin', pt: { x: 0, y: 0, z: 0 } });

function enter(rc: Recovery, s: RecoverState) { rc.state = s; rc.time = 0; rc.wrong = 0; rc.off = 0; rc.stuck = 0; }

export function resetRecovery(rc: Recovery, k: KartState, settle: boolean) {
  enter(rc, settle ? 'rejoin' : 'none');
  rc.tries = 0; rc.mark = NaN; rc.markTime = 0; rc.px = rc.wx = k.pos.x; rc.pz = rc.wz = k.pos.z; rc.wt = 0; rc.net = Infinity;
}

export const isRecovering = (rc: Recovery) => rc.state !== 'none' && rc.state !== 'rejoin';

function startReverse(rc: Recovery, out: DriveInput, after: RecoverState) {
  rc.tries++;
  rc.afterReverse = after;
  enter(rc, 'reverse');
  out.throttle = 0; out.brake = 1; out.steer = -rc.dir;
  return true;
}
function giveUp(rc: Recovery, out: DriveInput) { enter(rc, 'respawn'); out.recover = true; return true; }

/** Returns true when recovery wrote this tick's input. `holding`: tactics keeps us slow on purpose. */
export function stepRecovery(rc: Recovery, k: KartState, r: NavRoute, s: number, off: number, roadHeading: number, dist: number, top: number, holding: boolean, out: DriveInput): boolean {
  const mx = k.pos.x - rc.px, mz = k.pos.z - rc.pz, moved = Math.sqrt(mx * mx + mz * mz) / DT;
  rc.px = k.pos.x; rc.pz = k.pos.z;
  if (modeOf(k) !== 'ground') { rc.mark = NaN; rc.wx = k.pos.x; rc.wz = k.pos.z; rc.wt = 0; rc.net = Infinity; return false; }
  if ((rc.wt += DT) >= R.netWindow) {
    const nx = k.pos.x - rc.wx, nz = k.pos.z - rc.wz;
    rc.net = Math.sqrt(nx * nx + nz * nz) / rc.wt; rc.wx = k.pos.x; rc.wz = k.pos.z; rc.wt = 0;
  }
  rc.time += DT;

  if (Number.isNaN(rc.mark) || holding || dist > rc.mark + 4 || dist < rc.mark - 40) { rc.mark = dist; rc.markTime = 0; }
  else rc.markTime += DT;
  if (rc.tries > 0 && dist > rc.stuckMark + R.retryReset) rc.tries = 0;

  if (rc.state === 'respawn') {
    if (rc.time > R.respawnWait) { resetRecovery(rc, k, true); return false; }
    out.recover = !(Math.floor(rc.time * 10) & 1);
    return true;
  }
  if (rc.markTime > R.noProgress) return giveUp(rc, out);

  const i = idxOf(r, s);
  const q = r.route.samples[i];
  const err = wrapAngle(roadHeading - k.heading);
  const aerr = Math.abs(err);
  const outside = Math.abs(off) - q.halfWidth;
  const offRoad = outside > 3 || (outside > -0.5 && !!k.onOffroad && !isSlowSurface(q.surface));
  const roomL = q.halfWidth + q.runoffL - 1 - off, roomR = q.halfWidth + q.runoffR - 1 + off;
  const pickDir = () => {
    if (aerr > 2.4 && Math.min(roomL, roomR) < R.uTurnRoom) return roomL > roomR ? 1 : -1;
    if (aerr < 0.2) return (off > 0 ? -1 : 1) * (rc.tries & 1 ? -1 : 1);
    return err >= 0 ? 1 : -1;
  };

  if (rc.state === 'reverse') {
    if (rc.time < R.reverseTime && !(rc.time > 0.45 && rc.afterReverse === 'turnaround' && aerr < 0.9)) {
      out.brake = 1; out.steer = -rc.dir;
      return true;
    }
    enter(rc, aerr > R.wrongClear ? 'turnaround' : 'rejoin');
  }

  // Real displacement, so a kart pinned against a wall counts even if its speed reads high.
  const slow = !holding && !stalled(k) && Math.min(moved, rc.net) < top * R.stuckFrac;
  rc.stuck = slow ? rc.stuck + DT : Math.max(0, rc.stuck - DT * 2);
  if (rc.stuck > R.stuckTime) {
    if (rc.tries >= R.retries) return giveUp(rc, out);
    rc.dir = pickDir();
    if (rc.tries === 0) rc.stuckMark = dist;
    return startReverse(rc, out, 'rejoin');
  }

  if (rc.state !== 'turnaround') {
    rc.wrong = aerr > R.wrongAngle ? rc.wrong + DT : 0;
    if (rc.wrong > R.wrongDelay) {
      rc.dir = pickDir();
      const lat = Math.sin(-err);
      if (Math.abs(lat) > 0.5 && (lat > 0 ? roomL : roomR) / Math.abs(lat) < 2.5 && rc.tries === 0 && k.speed < 5) { rc.stuckMark = dist; return startReverse(rc, out, 'turnaround'); }
      enter(rc, 'turnaround');
    } else {
      rc.off = offRoad && rc.state !== 'offroad' ? rc.off + DT : 0;
      if (rc.off > R.offroadDelay) enter(rc, 'offroad');
    }
  }

  switch (rc.state) {
    case 'turnaround': {
      if (aerr < R.wrongClear) { enter(rc, 'rejoin'); return false; }
      if (rc.time > R.turnTimeout) {
        if (rc.tries >= R.retries) return giveUp(rc, out);
        rc.stuckMark = dist;
        return startReverse(rc, out, 'turnaround');
      }
      if (aerr < 1.5) rc.dir = err > 0 ? 1 : -1;
      out.steer = rc.dir;
      if (k.speed > R.turnSpeed + 2) out.brake = 1;
      else if (k.speed < R.turnSpeed) out.throttle = 1;
      return true;
    }
    case 'offroad': {
      if (!offRoad && (outside < -1 || rc.time > 1.5)) { enter(rc, 'rejoin'); return false; }
      const goal = clamp(off, r.lo[i] + Math.min(2.5, (r.hi[i] - r.lo[i]) / 2), r.hi[i] - Math.min(2.5, (r.hi[i] - r.lo[i]) / 2));
      const gap = Math.abs(off - goal);
      pointOn(r, s + Math.max(8, 6 + Math.max(0, k.speed) * 0.6 + gap * 0.8), goal, rc.pt);
      const e = wrapAngle(headingOf(rc.pt.x - k.pos.x, rc.pt.z - k.pos.z) - k.heading);
      out.steer = clamp(e * 3, -1, 1);
      out.throttle = Math.abs(e) > 1.2 && k.speed > R.turnSpeed ? 0 : 1;
      return true;
    }
    case 'rejoin':
      if ((rc.time > R.rejoinTime && k.speed > top * 0.5) || rc.time > 3) enter(rc, 'none');
      return false;
    case 'none':
    case 'reverse':
      return false;
    default: { const never: never = rc.state; return never; }
  }
}
