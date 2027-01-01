/**
 * Shared race-suit body for every human racer.
 * Usage and baking: see README.md in this folder.
 */
import { retryImport } from '../../../core/loadGuard';
import type { ExtraBone } from '../../core/rig';
import type { RacerInstance, RacerModelDef, VehicleEnv } from '../../core/types';
import type { RigStyle } from '../../rig/animator';
import type { HumanSpec } from './spec';

export type * from './spec';


export interface HumanOpts {
  style?: RigStyle;
  /** Additional bones after the standard ones. */
  bones?: ExtraBone[];
  /** Hook for racer-specific extras; may set inst.postAnimate. */
  setup?: (inst: RacerInstance, env: VehicleEnv) => void;
}

export type HumanModel = RacerModelDef & { human: HumanSpec };

export function defineHuman(spec: HumanSpec, opts: HumanOpts = {}): HumanModel {
  return { id: spec.id, human: spec, build: async (env, b) => (await retryImport('runtime', () => import('./runtime'), (m) => !!m.buildHuman, 1)).buildHuman(spec, opts, env, !!b?.rival) };
}
