// Contact tests and the order in which defences answer an attack.
import { itemDef } from './catalog';
import { emit, endEffect, kill, solid, type Ctx, type Ent, type HitResult, type RS } from './ctx';
import { applyHit } from './hit';
import { consume } from './inventory';
import { trailOffset } from './geometry';
import { sweep } from './motion';
import type { HitTier, ItemFamily } from './types';

export const tierOf = (f: ItemFamily): HitTier => itemDef(f).hitTier ?? 'nudge';
export const immune = (s: RS) => s.stun > 0 || s.protect > 0;

export function blocked(c: Ctx, s: RS, item: ItemFamily, from: number, by: ItemFamily | 'protected', entity = -1): 'blocked' {
  emit(c, 'blocked', s.id, item, s.r.kart.pos, 0, from, entity).by = by;
  return 'blocked';
}

export function absorbGuard(c: Ctx, s: RS, item: ItemFamily, from: number, entity: number, all = false): 'blocked' {
  const g = s.fx.guard!;
  g.count = all ? 0 : g.count - 1;
  blocked(c, s, item, from, 'chope_lane', entity);
  c.events[c.events.length - 1].value = g.count;
  if (g.count <= 0) endEffect(c, s, 'guard');
  return 'blocked';
}

export function absorbTrail(c: Ctx, s: RS, item: ItemFamily, from: number, entity: number): 'blocked' {
  const held = s.pub.held!;
  blocked(c, s, item, from, held, entity);
  consume(c, s, 1);
  return 'blocked';
}

/** Resolve an attack that has reached `s`. `rear` lets a trailed item answer it. */
export function attack(c: Ctx, s: RS, item: ItemFamily, tier: HitTier, from: number, entity = -1, rear = false, spendsGuard = true): HitResult {
  if (!solid(s)) return 'pass';
  if (s.fx.invincible || s.r.kart.invulnTime > 0) return blocked(c, s, item, from, 'showtime', entity);
  if (s.fx.guard) return spendsGuard ? absorbGuard(c, s, item, from, entity) : blocked(c, s, item, from, 'chope_lane', entity);
  if (rear && s.pub.held) return absorbTrail(c, s, item, from, entity);
  if (immune(s)) return blocked(c, s, item, from, 'protected', entity);
  return applyHit(c, s, tier, item, from, entity) ? 'hit' : 'pass';
}

/** Kart-frame coordinates of a world point. */
export const frame = { f: 0, l: 0 };
export function toFrame(s: RS, x: number, z: number) {
  const k = s.r.kart, dx = x - k.pos.x, dz = z - k.pos.z, sn = Math.sin(k.heading), cs = Math.cos(k.heading);
  frame.f = -sn * dx - cs * dz;
  frame.l = -cs * dx + sn * dz;
  return frame;
}

export function inLane(c: Ctx, s: RS, x: number, y: number, z: number, pad = 0): boolean {
  const G = c.T.guard;
  if (Math.abs(y - s.r.kart.pos.y) > G.height) return false;
  const { f, l } = toFrame(s, x, z);
  return Math.abs(l) <= G.halfWidth + pad && f <= G.ahead + pad && f >= -G.behind - pad;
}

const off = { forward: 0, left: 0, height: 0 };

/** Whether a projectile that swept from behind is coming into the rear of `s`. */
function fromRear(c: Ctx, s: RS, e: Ent): boolean {
  const k = s.r.kart;
  const vx = e.vel.x - k.vel.x, vz = e.vel.z - k.vel.z;
  const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
  const sp = Math.hypot(vx, vz) || 1;
  const { f } = toFrame(s, e.x.ox, e.x.oz);
  // Travelling the same way as the kart and arriving from behind its centre.
  return (vx * fx + vz * fz) / sp > -c.T.trail.rearDot && f < 1;
}

/** Test a moving projectile against guards and karts, earliest contact first. True when used up. */
export function projectileContacts(c: Ctx, e: Ent): boolean {
  const B = c.T.body, tier = tierOf(e.item);
  let best: RS | null = null, bt = 2, rear = false;
  const mvx = e.pos.x - e.x.ox, mvz = e.pos.z - e.x.oz;
  const reach = 12 + Math.abs(mvx) + Math.abs(mvz);
  for (const s of c.st) {
    const k = s.r.kart;
    const ax = e.x.ox - s.ox, az = e.x.oz - s.oz;
    if (Math.abs(ax) > reach || Math.abs(az) > reach || !solid(s)) continue;
    if (s.id === e.owner && (e.age < e.x.grace || e.kind === 'seeker')) continue;
    // A homing kite only strikes the racer it warned.
    if (e.kind === 'seeker' && s.id !== e.target) continue;
    if (Math.abs(e.pos.y - e.x.lift - k.pos.y) > B.hitHeight && Math.abs(e.x.oy - e.x.lift - s.oy) > B.hitHeight) continue;
    if (s.fx.guard && (inLane(c, s, e.pos.x, e.pos.y, e.pos.z, e.radius) || inLane(c, s, (e.pos.x + e.x.ox) / 2, e.pos.y, (e.pos.z + e.x.oz) / 2, e.radius))) {
      absorbGuard(c, s, e.item, e.owner, e.id);
      kill(c, e, 'absorbed', 'destroyed', s.id);
      return true;
    }
    const dx = mvx - (k.pos.x - s.ox), dz = mvz - (k.pos.z - s.oz);
    let t = sweep(ax, az, dx, dz, e.radius + B.kartRadius - e.x.forgive), r = false;
    if (s.pub.held && s.id !== e.owner && fromRear(c, s, e)) {
      const o = trailOffset(s.pub.held, 0, 1, off);
      const sn = Math.sin(k.heading), cs = Math.cos(k.heading);
      const tt = sweep(ax + sn * o.forward, az + cs * o.forward, dx, dz, e.radius + B.kartRadius + c.T.trail.reach);
      if (tt >= 0 && (t < 0 || tt <= t)) t = tt;
      if (t >= 0) r = true;
    }
    if (t >= 0 && t < bt) { bt = t; best = s; rear = r; }
  }
  if (!best) return false;
  if (immune(best) && !rear && best.id !== e.target && !best.fx.invincible) return false;
  e.pos.x = e.x.ox + mvx * bt; e.pos.z = e.x.oz + mvz * bt; e.pos.y = e.x.oy + (e.pos.y - e.x.oy) * bt;
  const res = attack(c, best, e.item, tier, e.owner, e.id, rear);
  kill(c, e, res === 'hit' ? 'arrived' : 'absorbed', res === 'hit' ? 'expired' : 'destroyed', best.id);
  return true;
}

/** First kart touching a resting object this tick. */
export function restContact(c: Ctx, e: Ent, skipImmune = true): RS | null {
  const B = c.T.body, r = e.radius + B.kartRadius - e.x.forgive;
  for (const s of c.st) {
    const k = s.r.kart;
    const ax = e.pos.x - k.pos.x, az = e.pos.z - k.pos.z;
    if (ax > r + 2 || ax < -r - 2 || az > r + 2 || az < -r - 2) continue;
    if (!solid(s) || (s.id === e.owner && e.age < e.x.grace)) continue;
    if (Math.abs(e.pos.y - e.x.lift - k.pos.y) > B.hitHeight) continue;
    if (skipImmune && immune(s) && !s.fx.invincible) continue;
    if (sweep(e.pos.x - s.ox, e.pos.z - s.oz, s.ox - k.pos.x, s.oz - k.pos.z, r) >= 0) return s;
  }
  return null;
}

/** Guards clear resting hazards from their lane. */
export function clearedByGuard(c: Ctx, e: Ent): boolean {
  for (const s of c.guards) {
    if (!s.fx.guard || s.id === e.owner) continue;
    if (inLane(c, s, e.pos.x, e.pos.y, e.pos.z, e.radius)) {
      blocked(c, s, e.item, e.owner, 'chope_lane', e.id);
      kill(c, e, 'absorbed', 'destroyed', s.id);
      return true;
    }
  }
  return false;
}

/** Projectiles against other projectiles, traps and primed blasts. Returns a blast that was struck. */
export function clashes(c: Ctx, e: Ent): Ent | null {
  const mvx = e.pos.x - e.x.ox, mvz = e.pos.z - e.x.oz;
  for (const o of c.ents) {
    if (o === e || o.x.dead) continue;
    const still = o.phase === 'rest' || (o.kind === 'blast' && o.phase === 'windup');
    const moving = o.kind === 'shot' || o.kind === 'seeker';
    if (!still && !moving) continue;
    if (moving && o.owner === e.owner && (o.age < 1 || e.age < 1 || (o.kind === 'seeker' && e.kind === 'seeker'))) continue;
    const ax = e.x.ox - o.x.ox, az = e.x.oz - o.x.oz, r = e.radius + o.radius;
    if (Math.abs(ax) > r + 6 || Math.abs(az) > r + 6 || Math.abs(e.pos.y - o.pos.y) > c.T.body.hitHeight) continue;
    if (sweep(ax, az, mvx - (o.pos.x - o.x.ox), mvz - (o.pos.z - o.x.oz), r) < 0) continue;
    if (still && o.owner === e.owner && o.age < o.x.grace) continue;
    kill(c, e, 'clash', 'destroyed', o.owner);
    if (o.kind === 'blast') return o;
    kill(c, o, 'clash', 'destroyed', e.owner);
    return null;
  }
  return null;
}
