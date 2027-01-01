import { makeLoc, type CourseLoc } from '../../race/course';
import type { KartState } from '../../race/kart';
import { boost, railed } from '../kart-link';
import { announce, clamp, gain, kill, setEffect, spawn, tickPhase, wrap, type Ctx, type Ent, type RS } from '../ctx';
import { groundAt, spot, startLob, wallAt } from '../motion';
import type { EntityKind, ItemFamily } from '../types';

export function itemBoost(c: Ctx, s: RS, item: ItemFamily, seconds: number, mult: number): void {
  const m = gain(c, mult);
  boost(c, s.r.kart, seconds, mult);
  s.boostAt = c.now;
  const cur = s.fx.boost;
  setEffect(c, s, 'boost', item, Math.max(seconds, cur?.time ?? 0), { mult: Math.max(m, cur?.mult ?? 1) });
}

export const fwdX = (k: { heading: number }) => -Math.sin(k.heading);
export const fwdZ = (k: { heading: number }) => -Math.cos(k.heading);

export function place(e: Ent, k: KartState, ahead: number, lift: number): void {
  e.x.lift = lift;
  e.pos.x = k.pos.x + fwdX(k) * ahead;
  e.pos.z = k.pos.z + fwdZ(k) * ahead;
  e.pos.y = k.pos.y + lift;
  e.x.lastY = k.pos.y;
}

const spotLoc: CourseLoc = makeLoc();

/** Resting spot on the ground near (x, y, z), kept inside walls. Result in spot/spotLoc; NaN over a void. */
function settle(c: Ctx, x: number, y: number, z: number, near: CourseLoc, r: number): number {
  wallAt(c, x, y, z, r);
  c.course.locate(spot.x, y, spot.z, near, spotLoc);
  let g = groundAt(c, spot.x, y, spot.z, 3);
  if (Number.isNaN(g) || g < y - 8) {
    // Rails have no ground ribbon; whatever is dropped there stays on the line.
    if (c.course.sampleAt(spotLoc.route, spotLoc.s).mode !== 'rail') return NaN;
    const q = c.course.poseAt(spotLoc.route, spotLoc.s, 0);
    spot.x = q.x; spot.z = q.z; spotLoc.offset = 0; g = q.y;
  }
  return g;
}

/** Spot `dist` metres along the driver's path, following bends. */
function lobSpot(c: Ctx, s: RS, dist: number, r: number): number {
  const k = s.r.kart, l = s.r.loc, C = c.course;
  const err = railed(k) ? 0 : wrap(k.heading - l.heading);
  if (Math.abs(err) > 1.2) return settle(c, k.pos.x + fwdX(k) * dist, k.pos.y, k.pos.z + fwdZ(k) * dist, l, r);
  let route = l.route, at = l.s + dist;
  const lim = (rt: number, d: number) => Math.max(0, C.sampleAt(rt, d).halfWidth - r - (railed(k) ? 1.5 : 0));
  if (route && at > C.routes[route].length) { route = 0; at = l.p + dist; }
  const w = lim(route, at);
  const q = C.poseAt(route, at, clamp(l.offset + clamp(Math.sin(err) * dist * 0.5, -4, 4), -w, w));
  return settle(c, q.x, q.y, q.z, { ...l, route, s: at, p: C.progressOf(route, at) }, r);
}

export interface Throw { behind: number; dropTime: number; lobSpeed: number; lobTime: number; lobApex: number; radius: number; height: number; ownerGrace: number; lobGrace: number; scatter?: number }

function dropSpot(c: Ctx, s: RS, T: Throw): number {
  const k = s.r.kart, side = T.scatter ? c.rng.range(-T.scatter, T.scatter) : 0;
  if (railed(k)) return lobSpot(c, s, -T.behind, T.radius);
  // Left = (fwdZ, -fwdX).
  return settle(c, k.pos.x - fwdX(k) * T.behind + fwdZ(k) * side, k.pos.y, k.pos.z - fwdZ(k) * T.behind - fwdX(k) * side, s.r.loc, T.radius);
}

/** Drop behind or lob ahead. Returns null when there is nowhere to land. */
export function throwItem(c: Ctx, s: RS, aim: 1 | -1, item: ItemFamily, kind: EntityKind, life: number, T: Throw): Ent | null {
  const k = s.r.kart;
  const g = aim > 0
    ? lobSpot(c, s, (Math.max(0, k.speed) + T.lobSpeed * c.V) * T.lobTime, T.radius)
    : dropSpot(c, s, T);
  if (Number.isNaN(g)) return null;
  const e = spawn(c, item, kind, 'lob', s, life, T.radius);
  place(e, k, aim > 0 ? 0.5 : -1.2, T.height);
  e.pos.y += 0.6;
  e.route = spotLoc.route; e.s = spotLoc.s; e.p = spotLoc.p; e.offset = spotLoc.offset;
  e.x.grace = aim > 0 ? T.lobGrace : T.ownerGrace;
  e.x.dir = aim;
  startLob(e, spot.x, g, spot.z, aim > 0 ? T.lobTime : T.dropTime, aim > 0 ? T.lobApex : 0.3);
  return e;
}

export function burst(c: Ctx, from: Ent, x: number, y: number, z: number, radius: number, inner: number, life: number): Ent {
  const e = spawn(c, from.item, 'burst', 'strike', c.st[from.owner], life, radius);
  e.pos.x = x; e.pos.y = y; e.pos.z = z;
  e.route = from.route; e.s = from.s; e.p = from.p; e.offset = from.offset;
  e.heading = from.heading; e.target = from.target;
  e.inner = inner;
  return announce(c, e);
}
export function stepBurst(c: Ctx, e: Ent): void {
  if (tickPhase(e)) kill(c, e, 'time');
}
