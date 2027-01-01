/**
 * Blender-built suited drivers. The look comes from the same HumanSpec as the shared body,
 * which remains the fallback when the baked asset is missing.
 */
import { defineHuman, type HumanModel, type HumanOpts, type HumanSpec } from '../../racers/_human';
import { buildDriver } from './runtime';

/** Posture and finish overrides read by the offline builder (see hd/body.py DEFAULT_TUNE). */
export interface DriverTune { lean?: number; drop?: number; round?: number; elbowOut?: number; upperArm?: number; foreArm?: number; headPitch?: number; headDrop?: number; folds?: number; saturation?: number; paintSaturation?: number; anatomy?: number; layered?: boolean; raceLeather?: boolean }
export interface HeroDriver { asset: string; tune?: DriverTune }
export type HeroDriverModel = HumanModel & { hero: HeroDriver };

export function defineHeroDriver(spec: HumanSpec, opts: HumanOpts, hero: HeroDriver): HeroDriverModel {
  const fallback = defineHuman(spec, opts);
  return {
    ...fallback, hero,
    async build(env, b) {
      const live = env.studio && typeof location !== 'undefined' && /[?&]live=1/.test(location.search);
      if (!live) {
        try {
          const inst = await buildDriver(hero.asset, opts, env, b);
          if (inst) return inst;
        } catch (e) { console.warn(`herodriver ${spec.id}: ${(e as Error).message}`); }
      }
      return fallback.build(env, b);
    },
  };
}
