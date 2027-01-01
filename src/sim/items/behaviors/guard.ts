import { bumpRadius, push, railed } from '../kart-link';
import { inLane, toFrame } from '../combat';
import { setEffect, solid, type Behavior, type Ctx, type RS } from '../ctx';

export const guardItem: Behavior = {
  canUse: (_c, s) => !s.fx.guard,
  use(c, s) {
    setEffect(c, s, 'guard', 'chope_lane', c.T.guard.duration, { count: c.T.guard.charges });
    if (!c.guards.includes(s)) c.guards.push(s);
    return null;
  },
};

/** Ease rivals sideways out of the reserved lane. */
export function stepGuard(c: Ctx, s: RS): void {
  const G = c.T.guard, k = s.r.kart, pad = bumpRadius(c.kt) * 0.8;
  const lx = -Math.cos(k.heading), lz = Math.sin(k.heading);
  for (const o of c.st) {
    if (o === s || o.fx.guard || o.fx.invincible) continue;
    const q = o.r.kart;
    if (Math.abs(q.pos.x - k.pos.x) > 10 || Math.abs(q.pos.z - k.pos.z) > 10 || !solid(o) || railed(q)) continue;
    if (!inLane(c, s, q.pos.x, q.pos.y, q.pos.z, pad)) continue;
    const l = toFrame(s, q.pos.x, q.pos.z).l;
    let sg = l >= 0 ? 1 : -1;
    // Never ease anyone off the edge.
    const lim = o.r.loc.halfWidth - 1;
    if (o.r.loc.offset * sg + 1 > lim) sg = Math.abs(s.r.loc.offset - sg * G.halfWidth) < lim ? -sg : 0;
    if (sg) push(q, lx * sg, lz * sg, G.push);
  }
}
