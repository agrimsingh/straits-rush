/** Baked hero racers. They share the creature file layout, material and motion, plus a fourth, denser mesh. */
import type * as THREE from 'three';
import type { RacerModelDef } from '../../core/types';
import { creatureRacer, instantiateCreature, loadCreature, type CreatureOpts } from '../../racers/_creature';
import { canLoad, topLevel } from './format';

export function heroRacer(id: string, asset: string, o: CreatureOpts = {}): RacerModelDef {
  const fallback = creatureRacer(id, o);
  return {
    id,
    async build(env, opts) {
      if (!canLoad(env)) return fallback.build(env, opts);
      let a;
      try { a = await loadCreature(env, asset, !!opts.rival || opts.minLod > 0, opts.minLod > 0); } catch (e) {
        console.warn(`hero racer ${id}: ${(e as Error).message}; using the standard model`);
        return fallback.build(env, opts);
      }
      const top = topLevel(env, opts);
      const lods: THREE.BufferGeometry[] = [a.lods[top] ?? a.lods[0], a.lods[1], a.lods[2]];
      const r = instantiateCreature({ ...a, lods }, o, opts.minLod);
      o.onBuild?.(r, opts);
      return r;
    },
  };
}
