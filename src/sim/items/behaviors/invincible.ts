import { attack } from '../combat';
import { endEffect, gain, inPlay, setEffect, solid, type Behavior, type Ctx, type RS } from '../ctx';
import { recordHit } from '../hit';
import { boost, bumpRadius, controllerContacts, knockerOf, push, railed, scaleFor, setInvincible } from '../kart-link';

export const invincibleItem: Behavior = {
  canUse: (_c, s) => !s.fx.invincible,
  use(c, s) {
    const I = c.T.invincible;
    s.protect = 0;
    endEffect(c, s, 'protected');
    s.rehit.fill(-1e9);
    setEffect(c, s, 'invincible', 'showtime', I.duration, { mult: gain(c, I.mult) });
    setInvincible(s.r.kart, I.duration);
    boost(c, s.r.kart, I.kick, I.mult); // launch kick; speedScale carries the rest
    return null;
  },
};

export const rushScale = (s: RS): number => scaleFor(s.r.kart, s.fx.invincible?.mult ?? 1);

/** Translate a contact knock the controller applied this tick into our hit event and effects. */
export function observeContact(c: Ctx, s: RS, seconds: number): void {
  const k = s.r.kart;
  if (!controllerContacts(k) || s.stun > 0 || !inPlay(s)) return;
  let from = knockerOf(c.race, s.id);
  if (from < 0 || !c.st[from]?.fx.invincible) {
    from = -1;
    let best = bumpRadius(c.kt) * 2 + 2;
    for (const o of c.st) {
      if (o === s || !o.fx.invincible) continue;
      const d = Math.hypot(o.r.kart.pos.x - k.pos.x, o.r.kart.pos.z - k.pos.z);
      if (d < best) { best = d; from = o.id; }
    }
  }
  if (from < 0) return;
  recordHit(c, s, 'nudge', 'showtime', from, -1, k.knockTime > 0 ? k.knockTime : seconds, Math.max(0, s.coins - k.coins));
}

/** Contact knocks for controllers that do not apply their own. */
export function stepInvincible(c: Ctx, s: RS): void {
  const I = c.T.invincible, k = s.r.kart;
  if (controllerContacts(k)) return;
  const r = bumpRadius(c.kt) * 2 + I.reach;
  for (const o of c.st) {
    if (o === s) continue;
    const q = o.r.kart;
    const dx = q.pos.x - k.pos.x, dz = q.pos.z - k.pos.z;
    if (Math.abs(dx) > r || Math.abs(dz) > r || Math.abs(q.pos.y - k.pos.y) > c.T.body.hitHeight) continue;
    if (Math.hypot(dx, dz) > r || !solid(o) || o.fx.invincible || c.now - s.rehit[o.id] < I.rehit) continue;
    s.rehit[o.id] = c.now;
    if (attack(c, o, 'showtime', 'nudge', s.id, -1, false, false) === 'hit') {
      // Shove sideways, away from the driver.
      const lx = -Math.cos(k.heading), lz = Math.sin(k.heading);
      let sg = dx * lx + dz * lz >= 0 ? 1 : -1;
      if (Math.abs(o.r.loc.offset + sg * 3) > o.r.loc.halfWidth) sg = -sg;
      if (!railed(q)) push(q, lx * sg, lz * sg, I.push);
    }
  }
}
