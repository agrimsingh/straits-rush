import { buildBayfront } from './bayfront';
import { buildExterior } from './bayfront-exterior';
import { dressBayfront } from './bayfront/dress';
import { withConcourse } from './bayfront/concourse/dress';
import { builders as chinatown } from './chinatown';
import { builders as dhoby } from './dhoby-ghaut';
import { builders as raffles } from './raffles-place';
import type { PartBuilders } from './types';

export const BUILDERS: PartBuilders = { bayfront: { interior: buildBayfront, exterior: buildExterior, dress: withConcourse(dressBayfront) }, ...raffles, ...chinatown, ...dhoby };
