import type { KartInput } from '../../race/kart';
import { absent, endRush, railed, rush } from '../kart-link';
import { absorbGuard, absorbTrail, attack, blocked, inLane } from '../combat';
import { DT, announce, carried, inPlay, clamp, endEffect, gain, headingTo, setEffect, setPhase, kill, solid, spawn, tickPhase, wrap, type Behavior, type Ctx, type Ent, type Reason, type RS } from '../ctx';
import { wallAt } from '../motion';
import { itemBoost } from './shared';

function findTarget(c: Ctx, s: RS): number {
  if (s.r.kart.mode === 'glide' || railed(s.r.kart)) return -1;
  const range = c.T.tether.range * c.race.speedClass.scale, k = s.r.kart;
  let best = -1, bd = range;
  for (const o of c.st) {
    if (o === s || !solid(o) || o.fx.hooked || o.r.kart.mode === 'glide' || railed(o.r.kart) || o.r.loc.route !== s.r.loc.route) continue;
    const gap = c.course.delta(s.r.loc.p, o.r.loc.p);
    if (gap <= c.T.tether.arrive) continue;
    const q = o.r.kart.pos;
    const d = Math.hypot(q.x - k.pos.x, q.y - k.pos.y, q.z - k.pos.z);
    if (d <= bd && Math.abs(wrap(headingTo(q.x - k.pos.x, q.z - k.pos.z) - k.heading)) < 1.3) { bd = d; best = o.id; }
  }
  return best;
}

function setAnchor(c: Ctx, e: Ent, s: RS) {
  const p = s.r.kart.pos, a = e.anchor!;
  a.x = p.x; a.y = p.y + c.T.tether.height; a.z = p.z;
}

export const tetherItem: Behavior = {
  canUse: (_c, s) => !s.tether,
  target: (c, s) => findTarget(c, s),
  use(c, s) {
    const W = c.T.tether, t = findTarget(c, s);
    if (t < 0) { itemBoost(c, s, 'tow_line', W.plainBoost, c.T.boost.mult); return null; }
    const e = spawn(c, 'tow_line', 'tether', 'fly', s, W.duration + 1 + W.fade, W.radius);
    e.target = t;
    e.anchor = { x: 0, y: 0, z: 0 };
    e.pos.y += W.height;
    e.x.lift = W.height;
    e.x.speed = Math.max(0, s.r.kart.speed) + W.flySpeed * c.V;
    setAnchor(c, e, s);
    s.tether = e;
    return announce(c, e);
  },
};

function release(c: Ctx, e: Ent, reason: Reason): void {
  const s = c.st[e.owner];
  if (e.x.locked) {
    if (s.fx.pulling) endRush(c, s.r.kart);
    endEffect(c, s, 'pulling');
    const t = c.st[e.target];
    if (t.fx.hooked?.other === s.id) endEffect(c, t, 'hooked');
  }
  if (s.tether === e) s.tether = null;
  e.x.startGap = REASONS.indexOf(reason);
  setPhase(c, e, 'fade', c.T.tether.fade);
  e.vel.x = e.vel.y = e.vel.z = 0;
}
const REASONS: Reason[] = ['arrived', 'absorbed', 'wall', 'broken', 'targetGone', 'time'];

export function dropTether(c: Ctx, e: Ent): void {
  if (e.phase !== 'fade') { release(c, e, 'broken'); kill(c, e, 'broken'); }
}

/** A defence on the target snaps the line. */
function snapped(c: Ctx, e: Ent, t: RS): boolean {
  if (t.fx.invincible) blocked(c, t, e.item, e.owner, 'showtime', e.id);
  else if (t.fx.guard) absorbGuard(c, t, e.item, e.owner, e.id);
  else if (t.pub.held) absorbTrail(c, t, e.item, e.owner, e.id);
  else return false;
  release(c, e, 'absorbed');
  return true;
}

function wallBetween(c: Ctx, e: Ent): boolean {
  const a = e.anchor!, p = e.pos;
  const d = Math.hypot(p.x - a.x, p.z - a.z);
  const n = Math.min(12, Math.ceil(d / 4));
  for (let i = 1; i < n; i++) {
    const u = i / n;
    if (wallAt(c, a.x + (p.x - a.x) * u, a.y + (p.y - a.y) * u - e.x.lift, a.z + (p.z - a.z) * u, 0.2)) return true;
  }
  return false;
}

export function stepTether(c: Ctx, e: Ent): void {
  const W = c.T.tether, s = c.st[e.owner], t = c.st[e.target], k = s.r.kart, q = t.r.kart;
  if (!absent(k)) setAnchor(c, e, s);
  if (e.phase === 'fade') {
    if (tickPhase(e)) { const r = REASONS[e.x.startGap]; kill(c, e, r, r === 'wall' || r === 'broken' || r === 'absorbed' ? 'destroyed' : 'expired', e.target); }
    return;
  }
  const lifted = (carried(t.r) || carried(s.r)) && inPlay(t) && inPlay(s) && s.stun <= 0;
  if (!lifted && !solid(t)) return release(c, e, 'targetGone');
  if (!lifted && (!solid(s) || s.stun > 0)) return release(c, e, 'broken');
  if (lifted || k.mode === 'glide' || q.mode === 'glide' || railed(k) || railed(q) || s.r.loc.route !== t.r.loc.route) {
    // Parting ways is nobody's fault, so the line still pays out.
    const paid = e.x.locked ? W.release : W.plainBoost;
    release(c, e, 'broken');
    itemBoost(c, s, 'tow_line', paid, c.T.boost.mult);
    return;
  }
  const l = t.r.loc;
  e.route = l.route; e.s = l.s; e.p = l.p; e.offset = l.offset;
  const tx = q.pos.x, ty = q.pos.y + W.height, tz = q.pos.z;

  if (e.phase === 'fly') {
    e.x.t += DT;
    if (e.x.t > 1.2) return release(c, e, 'time');
    const dx = tx - e.pos.x, dy = ty - e.pos.y, dz = tz - e.pos.z, d = Math.hypot(dx, dy, dz);
    const a = e.anchor!;
    const flown = Math.hypot(e.pos.x - a.x, e.pos.z - a.z);
    e.phaseT = clamp(flown / (flown + d || 1), 0, 1);
    if (t.fx.guard && inLane(c, t, e.pos.x, e.pos.y, e.pos.z) && snapped(c, e, t)) return;
    const step = e.x.speed * DT;
    if (wallAt(c, e.pos.x, e.pos.y - e.x.lift, e.pos.z, 0.2)) return release(c, e, 'wall');
    if (d > step + 1) {
      e.vel.x = (dx / d) * e.x.speed; e.vel.y = (dy / d) * e.x.speed; e.vel.z = (dz / d) * e.x.speed;
      e.pos.x += e.vel.x * DT; e.pos.y += e.vel.y * DT; e.pos.z += e.vel.z * DT;
      e.heading = headingTo(dx, dz);
      return;
    }
    if (t.fx.hooked) return release(c, e, 'targetGone');
    if (snapped(c, e, t)) return;
    e.x.locked = true;
    setPhase(c, e, 'chase', W.duration);
    setEffect(c, s, 'pulling', e.item, W.duration, { other: t.id, mult: gain(c, W.mult) });
    setEffect(c, t, 'hooked', e.item, W.duration, { other: s.id });
  }
  e.pos.x = tx; e.pos.y = ty; e.pos.z = tz;
  e.vel.x = q.vel.x; e.vel.y = q.vel.y; e.vel.z = q.vel.z;
  rush(c, k, e.x.len - e.x.t, W.mult);
  const done = tickPhase(e);
  if (snapped(c, e, t)) return;
  if (k.wallTime > 0.1 || ((c.race.tick + e.id) % 8 === 0 && wallBetween(c, e))) return release(c, e, 'wall');
  const a = e.anchor!;
  e.heading = headingTo(tx - a.x, tz - a.z);
  const d = Math.hypot(tx - a.x, tz - a.z);
  if (d > W.range * W.maxStretch * c.race.speedClass.scale) return release(c, e, 'broken');
  if (d <= W.arrive || c.course.delta(s.r.loc.p, l.p) < 0.5) {
    release(c, e, 'arrived');
    itemBoost(c, s, 'tow_line', W.slingshot, c.T.boost.mult);
    attack(c, t, e.item, 'nudge', s.id, e.id);
    return;
  }
  if (done) { release(c, e, 'time'); itemBoost(c, s, 'tow_line', W.release, c.T.boost.mult); }
}

/** Bend the driver's steering toward the hooked racer. */
export function steerTether(c: Ctx, s: RS, input: KartInput): KartInput {
  const e = s.tether!, k = s.r.kart, W = c.T.tether;
  const want = clamp(wrap(headingTo(e.pos.x - k.pos.x, e.pos.z - k.pos.z) - k.heading) * W.steerGain, -1, 1);
  const f = Object.assign(s.filtered, input);
  f.steer = clamp(want * W.steerAssist + input.steer * (1 - W.steerAssist) * 1.5, -1, 1);
  
  f.drift = false;
  return f;
}
