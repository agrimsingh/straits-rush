/**
 * Rebuilt creature coverings. tools/vehicles/coat grows fur, feathers and scales over each baked
 * body and writes vehicles/coat/<id>.bin. `?coat=0` keeps the original bodies; any other value
 * than 1 loads the trial build vehicles/coat/<id>-<value>.bin.
 */
import type * as THREE from 'three';
import type { VehicleEnv } from '../core/types';
import type { CreatureHeader } from '../racers/_creature/format';
import { createCoatMaterial, type CoatParams } from './material';

const COATED = new Set(['mika', 'boro', 'vela', 'kip', 'lumi', 'brine']);
const DEFAULT = '1';

const param = (k: string) => (typeof location !== 'undefined' ? new URLSearchParams(location.search).get(k) : null);
export const coatVariant = (): string => param('coat') ?? DEFAULT;

function coatedId(path: string): string | null {
  const id = /vehicles\/(?:racers\/(\w+)\/\1|hero\/heromika2\/(mika))/.exec(path);
  const name = id?.[1] ?? id?.[2];
  return name && COATED.has(name) && typeof createImageBitmap === 'function' ? name : null;
}

/** Path of the coated build that replaces `path`, or null to keep the original. */
export function coatPath(path: string, v = coatVariant()): string | null {
  const name = v === '0' ? null : coatedId(path);
  return name ? `vehicles/coat/${name}${v === '1' ? '' : `-${v}`}.bin` : null;
}

export function coatMaterial(color: THREE.Texture, data: THREE.Texture, h: CreatureHeader, env: VehicleEnv) {
  return createCoatMaterial(color, data, h.material, h.coat as unknown as CoatParams, env.materials);
}

interface Look { header: CreatureHeader; lods: THREE.BufferGeometry[]; material: THREE.Material }
type Loader = (path: string) => Promise<Look>;
const live: { mesh: THREE.SkinnedMesh; path: string; load: Loader; looks: Map<string, Look>; src: THREE.Material }[] = [];

/** `?coatswap=1` lets a capture tool switch coverings on a staged frame. */
export function trackCoat(mesh: THREE.SkinnedMesh, path: string, look: Look, load: Loader) {
  if (!param('coatswap') || !coatedId(path)) return;
  live.push({ mesh, path, load, src: look.material, looks: new Map([[coatVariant(), look]]) });
  (window as unknown as { __coat: unknown }).__coat = async (v: string, tune?: Record<string, number[]>, fresh?: boolean) => {
    for (const e of live) {
      let l = fresh && v !== '0' ? undefined : e.looks.get(v);
      if (!l) e.looks.set(v, (l = await e.load(coatPath(e.path, v) ?? e.path)));
      const u = l.material.userData.creature;
      u.uCrParams.value.w = e.src.userData.creature.uCrParams.value.w;
      if (tune) for (const [k, val] of Object.entries(tune)) u[k]?.value.fromArray(val);
      let lod = 0;
      for (const o of e.looks.values()) lod = Math.max(lod, o.lods.indexOf(e.mesh.geometry));
      e.mesh.geometry = l.lods[lod];
      e.mesh.material = l.material;
    }
    return live.length;
  };
}
