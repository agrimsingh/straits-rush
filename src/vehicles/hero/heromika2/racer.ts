/** Mika with projected photographic textures, built by tools/vehicles/hero/heromika2. */
import { forgetFailure } from '../../../core/loadGuard';
import type { BuildOpts, RacerModelDef, VehicleEnv } from '../../core/types';
import { coatPath } from '../../coat';
import { creatureRacer, type CreatureOpts } from '../../racers/_creature';

export const MIKA_ASSETS = { medium: 'vehicles/hero/heromika2/mika-medium.bin', ultra: 'vehicles/hero/heromika2/mika-ultra.bin' };

/** The dense build is for the followed racer on high tiers. Everyone else gets the medium build. */
export function mikaAsset(env: Pick<VehicleEnv, 'quality' | 'studio'>, o: Partial<BuildOpts>): string {
  const lead = o.hero ?? (env.studio && !o.seed);
  return (env.quality?.level ?? 0) >= 2 && !o.minLod && !o.rival && lead ? MIKA_ASSETS.ultra : MIKA_ASSETS.medium;
}

export function heroMika(o: CreatureOpts): RacerModelDef {
  const standard = creatureRacer('mika', o);
  const builds = new Map(Object.values(MIKA_ASSETS).map((asset) => [asset, creatureRacer('mika', { ...o, asset })]));
  const found = new Map<string, Promise<boolean>>();
  return {
    id: 'mika',
    async build(env, opts) {
      if (!env.assets || typeof createImageBitmap !== 'function') return standard.build(env, opts);
      const asset = mikaAsset(env, opts);
      if (coatPath(asset)) return builds.get(asset)!.build(env, opts);
      // The loader caches the download, so asking once costs nothing and keeps the standard model as fallback.
      let ok = found.get(asset);
      if (!ok) found.set(asset, (ok = env.assets.tryLoad(env.assets.binary(asset)).then((b) => !!b)));
      forgetFailure(found, asset, ok);
      if (!(await ok)) return standard.build(env, opts);
      return builds.get(asset)!.build(env, opts);
    },
  };
}
