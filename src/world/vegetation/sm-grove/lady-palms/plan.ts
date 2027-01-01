import type { PatchPlan } from '../../dense/stands/patch';
import raw from './plan.json';

export const ID = 'lady-palms', FLAG = `sm.${ID}`;
/** `bamboo` rows are [x, y, z, height, crown, s]. */
export interface Plan extends PatchPlan { bamboo: number[][] }

export const planOf = (q: URLSearchParams): Plan | null => (['0', 'off', 'false'].includes(q.get(FLAG) ?? '') ? null : (raw as unknown as Plan));

/** The plan's bamboo as entries of the palm kit. */
export const bambooOf = (p: PatchPlan) => ((p as Plan).bamboo ?? []).map(([x, y, z, h, w, s], i) =>
  ({ id: `${ID}-${i}`, pos: [x, y, z], form: 'bamboo', species: 'bamboo', height: h, crown: w, clear: h * 0.25, heading: i * 2.4, seed: 4100 + i * 13, s }));
