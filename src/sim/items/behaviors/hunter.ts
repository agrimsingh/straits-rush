import { absent } from '../kart-link';
import { absorbGuard, attack, blocked, immune, tierOf } from '../combat';
import { DT, announce, carried, approach, clamp, inPlay, kill, setPhase, spawn, tickPhase, wrap, type Behavior, type Ctx, type Ent, type RS } from '../ctx';
import { liftTo } from '../motion';
import { gapAhead } from './seeker';
import { burst, itemBoost, place } from './shared';

function leader(c: Ctx): number {
  for (const id of c.race.order) if (inPlay(c.st[id])) return id;
  return -1;
}
function prey(c: Ctx, s: number): number {
  const id = leader(c);
  return id === s ? -1 : id;
}

function follow(e: Ent): void {
  e.vel.x = (e.pos.x - e.x.ox) / DT; e.vel.y = (e.pos.y - e.x.oy) / DT; e.vel.z = (e.pos.z - e.x.oz) / DT;
}
function copyLoc(e: Ent, t: RS) {
  const l = t.r.loc;
  e.route = l.route; e.s = l.s; e.p = l.p; e.offset = l.offset;
}

export const hunterItem: Behavior = {
  canUse: (c, s) => prey(c, s.id) >= 0,
  target: (c, s) => prey(c, s.id),
  use(c, s) {
    const H = c.T.hunter;
    itemBoost(c, s, 'sky_toll', H.boostTime, H.boostMult);
    const e = spawn(c, 'sky_toll', 'hunter', 'track', s, H.life, H.radius);
    e.target = prey(c, s.id);
    place(e, s.r.kart, 1, 2);
    const main = c.course.locateOn(0, e.pos.x, e.pos.y - 2, e.pos.z, e.p);
    e.route = 0; e.s = main.s; e.p = main.p; e.offset = main.offset;
    e.x.startGap = Math.max(1, gapAhead(c, e, c.st[e.target].r.loc.p, 0));
    e.x.speed = clamp(e.x.startGap / H.travelMax + Math.max(c.V, c.st[e.target].r.kart.speed), H.speed * c.V, 6 * c.V);
    e.life = Math.max(H.life, e.x.startGap / (e.x.speed - c.V) + H.windup + 3);
    return announce(c, e);
  },
};

function leave(c: Ctx, e: Ent, reason: 'arrived' | 'absorbed' | 'targetGone'): void {
  e.landing = null;
  e.x.apex = reason === 'arrived' ? 0 : reason === 'absorbed' ? 1 : 2;
  setPhase(c, e, 'fade', c.T.hunter.fade);
  e.vel.y = 8;
}

function commitPoint(c: Ctx, e: Ent, t: RS): void {
  const H = c.T.hunter, l = t.r.loc;
  let route = l.route, s = l.s + Math.max(0.5 * c.V, Math.min(t.r.kart.speed, c.V * 1.06)) * H.commit;
  if (route && s > c.course.routes[route].length) { s = l.p + c.V * H.commit; route = 0; }
  const q = c.course.poseAt(route, s, l.offset);
  e.x.ax = q.x; e.x.ay = t.r.kart.pos.y; e.x.az = q.z;
  e.x.locked = true;
  e.x.lastY = c.now;
}

function resolve(c: Ctx, e: Ent, t: RS): void {
  const H = c.T.hunter, k = t.r.kart;
  if (t.fx.invincible) { blocked(c, t, e.item, e.owner, 'showtime', e.id); return leave(c, e, 'absorbed'); }
  if (t.fx.guard) { absorbGuard(c, t, e.item, e.owner, e.id, true); return leave(c, e, 'absorbed'); }
  const escaped = t.boostAt >= e.x.lastY - DT / 2 || absent(k) || k.ghostTime > 0;
  const x = escaped ? e.x.ax : k.pos.x, y = escaped ? e.x.ay : k.pos.y, z = escaped ? e.x.az : k.pos.z;
  if (!escaped) attack(c, t, e.item, tierOf(e.item), e.owner, e.id);
  for (const o of c.st) {
    if (o === t || o.id === e.owner || immune(o)) continue;
    const p = o.r.kart.pos;
    if (Math.abs(p.y - y) < 3 && Math.hypot(p.x - x, p.z - z) <= H.splash) attack(c, o, e.item, 'nudge', e.owner, e.id, false, false);
  }
  e.landing = { x, y, z };
  burst(c, e, x, y, z, H.splash, 0, H.strike * 1.5);
  setPhase(c, e, 'strike', H.strike);
}

export function stepHunter(c: Ctx, e: Ent): void {
  const H = c.T.hunter;
  if (e.phase === 'fade') {
    const done = tickPhase(e);
    e.pos.x += e.vel.x * DT; e.pos.y += e.vel.y * DT; e.pos.z += e.vel.z * DT;
    if (done) { const a = e.x.apex; kill(c, e, a === 0 ? 'arrived' : a === 1 ? 'absorbed' : 'targetGone', a === 1 ? 'destroyed' : 'expired', e.target); }
    return;
  }
  if (e.phase === 'strike') {
    if (tickPhase(e)) leave(c, e, 'arrived');
    return;
  }
  if (e.phase === 'track') {
    e.target = prey(c, e.owner);
    if (e.target < 0) return leave(c, e, 'targetGone');
    if (e.age > e.life) return kill(c, e, 'time');
    const t = c.st[e.target], k = t.r.kart;
    const gap = gapAhead(c, e, t.r.loc.p, 80);
        e.s += e.x.speed * DT;
    if (c.course.closed && e.s >= c.course.length) e.s -= c.course.length;
    e.p = c.course.progressOf(0, e.s);
    e.offset = approach(e.offset, 0, 8 * DT);
    const q = c.course.poseAt(0, e.s, e.offset);
    e.pos.x = q.x; e.pos.z = q.z;
    liftTo(e, q.y + H.height, 12);
    e.heading = q.heading;
    follow(e);
    const lock = H.lockRange * c.race.speedClass.scale;
    e.phaseT = clamp(1 - (gap - lock) / Math.max(1, e.x.startGap - lock), 0, 1);
    if (gap <= lock && !carried(t.r)) {
      e.radius = H.openRadius;
      e.landing = { x: k.pos.x, y: k.pos.y, z: k.pos.z };
      setPhase(c, e, 'windup', H.windup);
    }
    return;
  }

  const t = c.st[e.target], k = t.r.kart, L = e.landing!;
  if (!inPlay(t)) return leave(c, e, 'targetGone');
  const done = tickPhase(e);
  if (!e.x.locked && H.windup - e.x.t <= H.commit + 1e-9) commitPoint(c, e, t);
  if (e.x.locked) { L.x = e.x.ax; L.y = e.x.ay; L.z = e.x.az; }
  else { L.x = k.pos.x; L.y = k.pos.y; L.z = k.pos.z; }
  copyLoc(e, t);
  const tx = e.x.locked ? L.x : k.pos.x, tz = e.x.locked ? L.z : k.pos.z;
  const u = Math.min(1, 14 * DT + (e.x.t > 0.6 ? 1 : 0));
  e.pos.x += (tx - e.pos.x) * u; e.pos.z += (tz - e.pos.z) * u;
  e.pos.y += (L.y + H.hover - e.pos.y) * u;
  e.heading = wrap(e.heading + wrap(k.heading - e.heading) * u);
  follow(e);
  if (done && !carried(t.r)) resolve(c, e, t);
}
