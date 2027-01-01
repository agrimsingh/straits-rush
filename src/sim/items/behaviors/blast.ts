import { attack, clearedByGuard, immune, restContact, tierOf } from '../combat';
import { announce, kill, setPhase, solid, tickPhase, type Behavior, type Ctx, type Ent } from '../ctx';
import { groundAt, stepLob } from '../motion';
import { burst, throwItem } from './shared';

export const blastItem: Behavior = {
  canUse: (_c, s) => s.r.kart.mode !== 'glide',
  use(c, s, aim) {
    const B = c.T.blast;
    const e = throwItem(c, s, aim, 'ice_kacang', 'blast', (aim > 0 ? B.lobTime : B.dropTime) + B.fuse, B);
    if (!e) return null;
    e.inner = B.inner; e.reach = B.outer;
    return announce(c, e);
  },
};

export function detonate(c: Ctx, e: Ent): void {
  if (e.x.dead) return;
  const B = c.T.blast;
  let y = e.pos.y - e.x.lift;
  if (e.phase === 'lob') { const g = groundAt(c, e.pos.x, y, e.pos.z, 1); if (y - g < 6) y = g; }
  for (const s of c.st) {
    const p = s.r.kart.pos;
    if (!solid(s) || (s.id === e.owner && e.age < e.x.grace) || Math.abs(p.y - y) > B.hitHeight) continue;
    const d = Math.hypot(p.x - e.pos.x, p.z - e.pos.z);
    if (d > B.outer || (immune(s) && !s.fx.invincible)) continue;
    attack(c, s, e.item, d <= B.inner ? tierOf(e.item) : 'nudge', e.owner, e.id);
  }
  kill(c, e, 'arrived');
  burst(c, e, e.pos.x, y, e.pos.z, B.outer, B.inner, B.burst);
}

export function stepBlast(c: Ctx, e: Ent): void {
  const B = c.T.blast;
  if (e.phase === 'lob') {
    if (!stepLob(e)) return;
    e.landing = { x: e.pos.x, y: e.pos.y - e.x.lift, z: e.pos.z };
    setPhase(c, e, 'windup', B.fuse);
  }
  if (c.guards.length && clearedByGuard(c, e)) return;
  // Contact sets it off only once it has settled, leaving time to steer clear.
  if (tickPhase(e) || (e.x.t >= B.arm && restContact(c, e))) detonate(c, e);
}
