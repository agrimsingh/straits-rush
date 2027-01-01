import type { BakeDef } from '../kit/layer';
import ground from '../ground/bake';
import surface from '../surface/bake';
import markings from '../markings/bake';
import structures from '../structures/bake';
import signals from '../signals/bake';
import furniture from '../furniture/bake';
export const BAKERS = { ground, surface, markings, structures, signals, furniture } satisfies Record<string, BakeDef>;
