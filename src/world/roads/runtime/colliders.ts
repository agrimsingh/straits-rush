import type { CollideDef } from '../kit/layer';
import ground from '../ground/collide';
import surface from '../surface/collide';
import markings from '../markings/collide';
import structures from '../structures/collide';
import signals from '../signals/collide';
import furniture from '../furniture/collide';
import hero from '../hero/collide';
export const COLLIDERS = { ground, surface, markings, structures, signals, furniture, hero } satisfies Record<string, CollideDef>;
