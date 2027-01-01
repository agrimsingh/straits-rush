import type * as THREE from 'three';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { placeSpectators } from '../../stretch/realism';

export interface Dressing { geo: THREE.BufferGeometry[]; people: CrowdSpot[] }

/** `?mm.furama-corner=dev`: swaps the dressing and its crowd in place, for `__furamaCorner.set(on)`. */
export function liveSwitch(crowds: CrowdsService | undefined, id: string, meshes: THREE.Mesh[], base: Dressing, next: Dressing) {
  let shown: Dressing | null = null, off = () => {};
  const set = (on: boolean) => {
    const d = on ? next : base;
    if (d !== shown) {
      shown = d;
      meshes.forEach((m, i) => { m.geometry = d.geo[i]!; });
      off();
      if (crowds) off = placeSpectators(crowds, id, d.people);
    }
    return { people: d.people.length, tris: (d.geo[0]?.index?.count ?? 0) / 3 };
  };
  const win = window as unknown as { __furamaCorner?: unknown };
  win.__furamaCorner = { set };
  set(true);
  return () => {
    delete win.__furamaCorner; off();
    meshes.forEach((m, i) => { m.geometry = base.geo[i]!; });
    next.geo.forEach((g) => g.dispose());
  };
}
