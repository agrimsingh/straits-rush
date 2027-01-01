import type { Behaviors, Ctx, Ent } from '../ctx';
import { blastItem, stepBlast } from './blast';
import { boostItem } from './boost';
import { economyItem } from './economy';
import { guardItem } from './guard';
import { hunterItem, stepHunter } from './hunter';
import { invincibleItem } from './invincible';
import { seekerItem, stepSeeker } from './seeker';
import { stepBurst } from './shared';
import { shotItem, stepShot } from './shot';
import { stepTether, tetherItem } from './tether';
import { stepTrap, trapItem } from './trap';

export const BEHAVIORS: Behaviors = {
  boost: boostItem,
  straight_projectile: shotItem,
  homing_projectile: seekerItem,
  trap: trapItem,
  leader_attack: hunterItem,
  invincibility: invincibleItem,
  defense: guardItem,
  economy: economyItem,
  area_blast: blastItem,
  tether: tetherItem,
};

export function stepEntity(c: Ctx, e: Ent): void {
  switch (e.kind) {
    case 'shot': return stepShot(c, e);
    case 'seeker': return stepSeeker(c, e);
    case 'trap': return stepTrap(c, e);
    case 'blast': return stepBlast(c, e);
    case 'burst': return stepBurst(c, e);
    case 'hunter': return stepHunter(c, e);
    case 'tether': return stepTether(c, e);
    default: {
      const never: never = e.kind;
      return never;
    }
  }
}
