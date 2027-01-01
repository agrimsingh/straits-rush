import { attack, clearedByGuard, restContact, tierOf } from '../combat';
import { announce, kill, setPhase, tickPhase, type Behavior, type Ctx, type Ent } from '../ctx';
import { stepLob } from '../motion';
import { throwItem } from './shared';

export const trapItem: Behavior = {
  canUse: (_c, s) => s.r.kart.mode !== 'glide',
  use(c, s, aim) {
    const e = throwItem(c, s, aim, 'durian_trap', 'trap', c.T.trap.life, c.T.trap);
    if (!e) return null;
    e.x.forgive = c.T.trap.forgive;
    let n = 0, oldest: Ent | null = null;
    for (const o of c.ents) if (o.kind === 'trap' && !o.x.dead) { n++; oldest ??= o; }
    if (n > c.T.caps.traps && oldest) kill(c, oldest, 'cap');
    return announce(c, e);
  },
};

export function stepTrap(c: Ctx, e: Ent): void {
  if (e.phase === 'lob') {
    if (stepLob(e)) setPhase(c, e, 'rest', Math.max(0.1, e.life - e.age));
    return;
  }
  if (tickPhase(e)) return kill(c, e, 'time');
  if (c.guards.length && clearedByGuard(c, e)) return;
  // A short settle lets a tailgater slip past.
  if (e.x.t < c.T.trap.arm) return;
  const s = restContact(c, e);
  if (!s) return;
  const hit = attack(c, s, e.item, tierOf(e.item), e.owner, e.id) === 'hit';
  kill(c, e, hit ? 'arrived' : 'absorbed', hit ? 'expired' : 'destroyed', s.id);
}
