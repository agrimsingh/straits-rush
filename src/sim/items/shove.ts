// A small sideways shove on item hits, toward the side the contact pushes.
import type { HitContact } from '../contact';
import { makeLoc, type CourseFeature } from '../race/course';
import { isOffroad, makeGroundHit, makeWallHits } from '../race/kart';
import { clamp, type Ctx, type RS } from './ctx';
import { push } from './kart-link';
import type { HitTier, ItemFamily } from './types';

const g = makeGroundHit();
const walls = makeWallHits(6);
const at = makeLoc();
const probe = { x: 0, y: 0, z: 0 };

/** Features a shove must not carry a kart onto or off. */
const RISKY = new Set<CourseFeature['kind']>(['ramp', 'glidePad', 'gap', 'hazard', 'rail', 'wallRide']);

/** Metres a knocked kart rolls before control returns. */
function slide(c: Ctx, speed: number, floor: number, seconds: number): number {
  const decel = Math.max(1, c.kt.speed.brakeDecel * 0.8);
  const t = Math.min(seconds, Math.max(0, speed - floor) / decel);
  return speed * t - 0.5 * decel * t * t + floor * (seconds - t);
}

function featureAhead(c: Ctx, route: number, s: number, reach: number, offset: number): boolean {
  const C = c.course, r = C.routes[route], S = c.T.shove;
  for (const f of C.features) {
    if (f.route !== route || !RISKY.has(f.kind)) continue;
    if (Math.abs(f.offset - offset) > f.halfWidth + S.featurePad) continue;
    // Ramp features mark only the lip, so allow for the slope leading up to it.
    const lead = f.kind === 'ramp' || f.kind === 'glidePad' ? S.rampLead : 2;
    let d = f.s0 - s;
    if (r.closed) d = C.delta(s, f.s0);
    if (d - lead <= reach && d + (f.s1 - f.s0) >= -2) return true;
  }
  return false;
}

/**
 * Shove a kart that an item has just knocked. Only the sideways part is applied, so the time a
 * hit costs stays the same. Returns the sideways speed given (m/s), 0 when skipped.
 * Call after the knock landed and only when the kart was on the ground before it.
 */
export function shoveHit(c: Ctx, s: RS, tier: HitTier, item: ItemFamily, hit: HitContact, seconds: number): number {
  const S = c.T.shove, k = s.r.kart, C = c.course;
  // Showtime shoves its victims itself.
  if (hit.soft || item === 'showtime' || k.mode !== 'knocked') return 0;
  if (k.onOffroad || k.wallTime > 0 || k.rampLaunch >= 0 || k.surface === 'glidePad' || k.speed < 0) return 0;
  const side = hit.left < 0 ? -1 : 1;
  // Most attacks arrive from behind, so a modest sideways lean already earns the full shove.
  let v = S.speed[tier] * clamp(Math.abs(hit.left) / Math.max(0.01, S.fullAt), 0, 1);
  if (v < S.least) return 0;

  const sn = Math.sin(k.heading), cs = Math.cos(k.heading);
  const fx = -sn, fz = -cs, nx = -cs * side, nz = sn * side;
  const decay = Math.max(0.5, c.kt.bump.decay);
  const loc = s.r.loc, route = C.routes[loc.route];
  if (route.kind === 'rail' || route.kind === 'wall' || route.kind === 'glide' || route.kind === 'hidden') return 0;
  const reach = Math.min(S.maxReach, slide(c, k.speed, k.knockFloor, seconds) + S.recoverReach);
  if (featureAhead(c, loc.route, loc.s, reach, loc.offset)) return 0;

  // Walk the path the kart will slide and find the room left on the shove side.
  const steps = clamp(Math.ceil(reach / 4), 2, 14), stride = reach / steps;
  let y = k.pos.y - k.hopHeight, near = loc.s, room = Infinity;
  const want = v / decay;
  for (let i = 0; i <= steps; i++) {
    const d = (reach * i) / steps;
    const x = k.pos.x + fx * d, z = k.pos.z + fz * d;
    C.locateOn(loc.route, x, y, z, near, at);
    near = at.s;
    const q = C.sampleAt(loc.route, at.s);
    if (q.mode !== 'road' && q.mode !== 'water') return 0;
    if (route.index && at.s >= route.length - 1) return 0;
    const toward = nx * q.left.x + nz * q.left.z;
    const left = toward >= 0;
    const margin = (left ? q.edgeL : q.edgeR) === 'drop' ? S.dropMargin : S.margin;
    room = Math.min(room, at.halfWidth - (left ? at.offset : -at.offset) - margin);
    if (room * decay < S.least) return 0;

    const out = Math.min(want, room) + S.clearance;
    const here = C.world.ground(x, y, z, 1.5, g);
    if (!here || Math.abs(here.y - y) > S.maxStep + stride * 0.3 || here.ramp || isOffroad(here.surface) || here.surface === 'glidePad') return 0;
    y = here.y;
    const wet = here.surface === 'water';
    const there = C.world.ground(x + nx * out, y, z + nz * out, 1, g);
    if (!there || Math.abs(there.y - y) > S.maxStep || there.ramp || isOffroad(there.surface) || there.surface === 'glidePad' || (there.surface === 'water') !== wet) return 0;
    if (C.world.walls(x + nx * out, y, z + nz * out, c.kt.wall.radius, walls) > 0) return 0;
    if (C.track?.rampAt) {
      probe.x = x; probe.y = y; probe.z = z;
      if (C.track.rampAt(probe)) return 0;
    }
  }
  v = Math.min(v, room * decay);
  push(k, nx, nz, v);
  return v;
}
