import { grounded, railed } from '../kart-link';
import { projectileContacts, clashes } from '../combat';
import { RAD, announce, emit, headingTo, kill, solid, spawn, tickPhase, wrap, type Behavior, type Ctx, type Ent, type RS } from '../ctx';
import { contact, liftTo, maybeLocate, moveFree, pose, refreshLoc, setMotion } from '../motion';
import type { ItemFamily } from '../types';
import { detonate } from './blast';
import { place } from './shared';

/** Bend the heading slightly onto a rival inside the assist cone, leading them. */
function assist(c: Ctx, s: RS, h: number, speed: number): number {
  const S = c.T.shot, k = s.r.kart;
  const range = S.assistRange * c.race.speedClass.scale;
  let best = S.assistDeg * RAD, out = h;
  for (const o of c.st) {
    if (o === s || !solid(o)) continue;
    const q = o.r.kart;
    const dx = q.pos.x - k.pos.x, dz = q.pos.z - k.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > range || d < 1 || Math.abs(q.pos.y - k.pos.y) > 6) continue;
    if (Math.abs(wrap(headingTo(dx, dz) - h)) > S.assistDeg * RAD * 1.5) continue;
    let t = d / speed;
    for (let i = 0; i < 3; i++) t = Math.hypot(dx + q.vel.x * t, dz + q.vel.z * t) / speed;
    const aim = headingTo(dx + q.vel.x * t, dz + q.vel.z * t);
    const err = Math.abs(wrap(aim - h));
    if (err < best) { best = err; out = aim; }
  }
  // A kicked ball strays a little from the intended line.
  return out + c.rng.range(-1, 1) * S.scatterDeg * RAD;
}

export function fireStraight(c: Ctx, s: RS, item: ItemFamily, aim: 1 | -1, o: { radius: number; lift: number; life: number; bounces: number; assisted: boolean }): Ent {
  const S = c.T.shot, k = s.r.kart;
  const e = spawn(c, item, 'shot', 'fly', s, o.life, o.radius);
  place(e, k, aim * S.offset, o.lift);
  const speed = aim > 0 ? Math.max(S.forward * c.V, k.speed + 0.4 * c.V) : S.back * c.V;
  let base = k.heading;
  if (railed(k)) {
    // Off a rail or wall, launch along the road and clear of its edge.
    const l = s.r.loc, w = Math.max(0, l.halfWidth - 2);
    const q = c.course.poseAt(l.route, l.s + aim * S.offset, Math.max(-w, Math.min(w, l.offset)));
    e.pos.x = q.x; e.pos.z = q.z; e.pos.y = q.y + o.lift; e.x.lastY = q.y;
    base = q.heading;
  }
  let h = aim > 0 ? base : wrap(base + Math.PI);
  if (o.assisted) h = assist(c, s, h, speed);
  setMotion(e, h, speed);
  e.x.grace = S.ownerGrace;
  if (o.assisted) e.x.forgive = S.forgive;
  e.x.maxBounce = o.bounces;
  e.x.dir = aim;
  if (!grounded(k) && !railed(k)) { e.x.air = true; e.x.fallback = true; }
  refreshLoc(c, e);
  // Fired in a glide, descend with the flight path.
  if (k.mode === 'glide') { e.x.locked = true; e.x.ay = e.pos.y - e.x.lift - c.course.poseAt(e.route, e.s, 0, pose).y; }
  return announce(c, e);
}

export const shotItem: Behavior = {
  use: (c, s, aim) => fireStraight(c, s, 'takraw_ball', aim, { radius: c.T.shot.radius, lift: c.T.shot.height, life: aim > 0 ? c.T.shot.life : c.T.shot.backLife, bounces: c.T.shot.maxBounces, assisted: true }),
};

export function moveAndClash(c: Ctx, e: Ent): boolean {
  const b = clashes(c, e);
  if (b) detonate(c, b);
  return e.x.dead || projectileContacts(c, e);
}

export function stepShot(c: Ctx, e: Ent): void {
  if (tickPhase(e)) return kill(c, e, 'time');
  if (e.x.locked) {
    if (c.course.sampleAt(e.route, e.s).mode === 'glide') {
      e.x.air = e.x.fallback = true;
      liftTo(e, c.course.poseAt(e.route, e.s, 0, pose).y + e.x.ay + e.x.lift, e.x.speed * 0.6);
      e.x.lastY = e.pos.y - e.x.lift;
    } else { e.x.locked = e.x.fallback = false; }
  }
  const r = moveFree(c, e, true);
  if (r === 'void') return kill(c, e, 'void');
  if (r === 'wall') {
    if (e.bounces >= e.x.maxBounce) return kill(c, e, 'wall');
    const dot = e.vel.x * contact.nx + e.vel.z * contact.nz;
    setMotion(e, headingTo(e.vel.x - 2 * dot * contact.nx, e.vel.z - 2 * dot * contact.nz), e.x.speed);
    e.bounces++;
    emit(c, 'bounced', e.owner, e.item, e.pos, e.bounces, -1, e.id);
  }
  maybeLocate(c, e);
  moveAndClash(c, e);
}
