import { absent, railed, riding } from '../kart-link';
import { DT, RAD, announce, approach, carried, clamp, headingTo, inPlay, kill, setPhase, spawn, wrap, type Behavior, type Ctx, type Ent, type RS } from '../ctx';
import { advanceRoute, airMode, contact, groundAt, liftTo, maybeLocate, moveFree, placeOnRoute, pose, refreshLoc, setMotion } from '../motion';
import { place } from './shared';
import { fireStraight, moveAndClash } from './shot';

/** Forward distance along the course from the entity to a racer that is ahead in the standings. */
export function gapAhead(c: Ctx, e: Ent, p: number, bias = 60): number {
  let d = p - e.p;
  if (c.course.closed) {
    const L = c.course.length;
    d = ((d % L) + L) % L;
    if (d > L - bias) d -= L;
  }
  return d;
}

/** The next racer ahead, skipping one already alongside. */
function pick(c: Ctx, s: RS): number {
  const o = c.race.order;
  for (let i = o.indexOf(s.id) - 1; i >= 0; i--) {
    const t = c.st[o[i]];
    if (!inPlay(t) || absent(t.r.kart)) continue;
    const k = s.r.kart, q = t.r.kart;
    const gap = t.r.dist - s.r.dist;
    if (gap > c.T.seeker.minGap * c.race.speedClass.scale || Math.abs(wrap(headingTo(q.pos.x - k.pos.x, q.pos.z - k.pos.z) - k.heading)) < 0.6) return t.id;
  }
  return -1;
}

export const seekerItem: Behavior = {
  target: (c, s, aim) => (aim > 0 ? pick(c, s) : -1),
  use(c, s, aim) {
    const K = c.T.seeker;
    const t = aim > 0 ? pick(c, s) : -1;
    if (t < 0) return fireStraight(c, s, 'homing_kite', aim, { radius: K.radius, lift: K.height, life: K.straightLife, bounces: 0, assisted: false });
    const e = spawn(c, 'homing_kite', 'seeker', 'track', s, K.life, K.radius);
    e.target = t;
    place(e, s.r.kart, c.T.shot.offset, K.height);
    e.s += c.T.shot.offset;
    e.p = c.course.progressOf(e.route, e.s);
    e.x.startGap = Math.max(1, gapAhead(c, e, c.st[t].r.loc.p));
    setMotion(e, e.heading, K.track * c.V);
    return announce(c, e);
  },
};

export function stepSeeker(c: Ctx, e: Ent): void {
  const K = c.T.seeker, t = c.st[e.target], k = t.r.kart, l = t.r.loc;
  if (e.age >= e.life) return kill(c, e, 'time');
  if (!inPlay(t) || absent(k)) return kill(c, e, 'targetGone');
  const scale = c.race.speedClass.scale;
  const lifted = carried(t.r), flying = k.mode === 'glide';
  if (lifted && e.phase === 'chase') {
    // Ride the transfer behind its target and resume the chase on landing.
    refreshLoc(c, e);
    e.x.fallback = e.x.locked = false;
    e.x.startGap = Math.max(1, gapAhead(c, e, l.p));
    setPhase(c, e, 'track', Math.max(0.1, e.life - e.age));
  }

  if (e.phase === 'track') {
    const gap = gapAhead(c, e, l.p);
    e.x.speed = approach(e.x.speed, Math.max(K.track * c.V, k.speed + K.minClosing * c.V), 60 * DT);
    const hold = K.forceChase * scale;
    // On a lower or higher road running beside the target's, keep pace until the roads meet.
    const beside = e.route !== l.route && Math.abs(k.pos.y - (e.pos.y - e.x.lift)) > 4;
    const over = c.course.sampleAt(e.route, e.s).mode === 'scripted';
    if (over) e.x.speed = Math.max(e.x.speed, 4 * c.V);
    const d = lifted || beside ? clamp(gap - hold, 0, e.x.speed * DT) : e.x.speed * DT;
    if (!advanceRoute(c, e, d, l.route) && gap > 5) return kill(c, e, 'targetGone');
    const same = e.route === l.route;
    const hw = Math.max(0, c.course.sampleAt(e.route, e.s).halfWidth - 1);
    e.offset = approach(e.offset, clamp(same ? l.offset : 0, -hw, hw), K.lateral * DT);
    let gy = placeOnRoute(c, e, over ? 3 : 1.6);
    const real = groundAt(c, e.pos.x, gy, e.pos.z, 1.5);
    if (gy - real < 2) gy = real;
    if (over) liftTo(e, gy + e.x.lift, 150);
    else if (flying && airMode(c.course.sampleAt(e.route, e.s).mode)) { gy = k.pos.y; liftTo(e, gy + e.x.lift, 15); }
    else liftTo(e, gy + e.x.lift, 15);
    e.vel.x = (e.pos.x - e.x.ox) / DT; e.vel.y = (e.pos.y - e.x.oy) / DT; e.vel.z = (e.pos.z - e.x.oz) / DT;
    if (e.vel.x || e.vel.z) e.heading = headingTo(e.vel.x, e.vel.z);

    const range = K.chaseRange * scale;
    e.phaseT = clamp((e.x.startGap - gap) / Math.max(1, e.x.startGap - range), 0, 1);
    if (gap <= range && !lifted && !over) {
      const dx = k.pos.x - e.pos.x, dz = k.pos.z - e.pos.z;
      const straight = Math.hypot(dx, dz);
      const bend = Math.abs(wrap(l.heading - pose.heading));
      const close = straight <= K.forceChase * scale;
      // Across a fork, follow the road round instead of cutting through the divider.
      const b = c.course.routes[l.route];
      const apart = !same && gap > 0 && straight > K.forceChase * scale * 0.5 && (e.route !== 0 || e.p <= b.p0 + 8 || beside);
      if (!apart && (close || (straight <= range && bend < K.chaseAlignDeg * RAD && Math.abs(k.pos.y - gy) < 5) || gap < 0)) {
        setPhase(c, e, 'chase', 1);
        e.x.apex = e.x.speed;
        e.x.startGap = Math.max(1, straight);
        e.x.lastY = gy;
        // In open air, or when the first tick's sideways correction skewed the heading, start on a sensible line.
        const skewed = Math.abs(wrap(e.heading - pose.heading)) > 1;
        setMotion(e, close || flying ? headingTo(dx, dz) : skewed ? pose.heading : e.heading, e.x.speed);
      }
    }
  } else {
    const speed = approach(e.x.apex, Math.max(K.chase * c.V, k.speed + K.minClosing * c.V), 60 * DT);
    e.x.apex = speed;
    const dx = k.pos.x - e.pos.x, dz = k.pos.z - e.pos.z, dist = Math.hypot(dx, dz) || 1e-3;
    const ux = dx / dist, uz = dz / dist;
    // Intercept course: cancel the target's sideways motion and close along the line of sight.
    const lat = clamp(-uz * k.vel.x + ux * k.vel.z, -0.9 * speed, 0.9 * speed);
    const fwd = Math.sqrt(speed * speed - lat * lat);
    let vx = ux * fwd - uz * lat, vz = uz * fwd + ux * lat;
    let rate = K.turnDeg * RAD, sp = speed;
    const curv = Math.abs(c.course.sampleAt(l.route, l.s).curvature);
    const bendy = curv > K.sharpCurv && dist > K.diveNear;
    if (dist < K.closeRange * scale && !bendy) {
      // Close in, cut across relative to the target so a kart alongside can still be reached.
      const rel = K.dive * c.V;
      vx = k.vel.x + ux * rel; vz = k.vel.z + uz * rel;
      sp = clamp(Math.hypot(vx, vz), 0.3 * c.V, speed);
      rate *= K.closeTurn;
    }
    // Away from hairpins the final approach is a committed lunge with little steering left,
    // so a change of line or a bend taken during it can shake the kite off.
    const closing = (e.vel.x - k.vel.x) * ux + (e.vel.z - k.vel.z) * uz;
    if (!e.x.fallback && closing > 1 && dist / closing < K.lunge && curv <= K.sharpCurv && !railed(k) && !flying) { e.x.fallback = true; e.x.ax = e.heading; e.x.az = e.x.speed; }
    if (e.x.fallback) {
      const lim = K.lungeTurnDeg * RAD * DT;
      e.x.ax = wrap(e.x.ax + clamp(wrap(headingTo(vx, vz) - e.x.ax), -lim, lim));
      vx = -Math.sin(e.x.ax); vz = -Math.cos(e.x.ax); sp = e.x.az;
    }
    // Passing underneath a jumping kart spends the kite.
    if (dist < 2.5 && !flying && k.pos.y - (e.pos.y - e.x.lift) > c.T.body.hitHeight) e.x.locked = true;
    if (e.x.locked) { vx = -Math.sin(e.heading); vz = -Math.cos(e.heading); sp = speed; }
    const lost = e.x.locked || Math.abs(wrap(headingTo(dx, dz) - e.heading)) > K.missDeg * RAD;
    e.x.t = lost ? e.x.t + DT : 0;
    if (e.x.t > K.missAfter) return kill(c, e, 'targetGone');
    setMotion(e, wrap(e.heading + clamp(wrap(headingTo(vx, vz) - e.heading), -rate * DT, rate * DT)), sp);
    e.phaseT = clamp(1 - dist / e.x.startGap, 0, 1);

    const base = e.pos.y - e.x.lift;
    const g = groundAt(c, e.pos.x, Math.max(base, k.groundDist < 50 ? k.pos.y - k.groundDist : base), e.pos.z, 2);
    const held = riding(k) || railed(k) || airMode(c.course.sampleAt(e.route, e.s).mode);
    // Over open road the kite hugs the ground, so a well-timed jump clears it.
    if (e.x.locked) { if (g > base - K.groundFollow) liftTo(e, g + e.x.lift, 20); }
    else if (!held && g > k.pos.y - K.groundFollow && g < k.pos.y + 2) liftTo(e, g + e.x.lift, 20);
    else liftTo(e, k.pos.y + e.x.lift, held ? 20 : K.climb);
    e.vel.y = (e.pos.y - e.x.oy) / DT;

    if (moveFree(c, e, false) === 'wall' && k.mode !== 'wall') {
      if (Math.asin(contact.into) > K.breakDeg * RAD) return kill(c, e, 'wall');
      const dot = e.vel.x * contact.nx + e.vel.z * contact.nz;
      setMotion(e, headingTo(e.vel.x - dot * contact.nx, e.vel.z - dot * contact.nz), speed);
    }
    maybeLocate(c, e);
    if (e.x.locked) return;
  }
  moveAndClash(c, e);
}
