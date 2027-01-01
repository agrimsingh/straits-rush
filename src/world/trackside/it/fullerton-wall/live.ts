// Draws the clear panes with the kit's own glass and switches between builds of the wall.
import * as THREE from 'three';
import type { Geo } from '../../geo';
import type { Trackside } from '../../types';
import { BUILDS, isBuild, type Build } from './flag';

/** The panes as one mesh sharing the kit's fence material, or null where the kit has none. */
export function paneMesh(ts: Trackside | undefined, panes: Geo, name: string): THREE.Mesh | null {
  const src = ts?.layers.fence?.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  if (!src) return null;
  const m = new THREE.Mesh(panes.build(), src.material);
  m.name = name; m.matrixAutoUpdate = false; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder;
  m.userData.bake = { exclude: true }; m.userData.noReflection = true;
  return m;
}

export interface Shown { show(on: boolean): void }

/** `?it.fullerton-wall=dev`: every build stands ready and `window.__fullertonWall` picks one. */
export function switcher(make: (how: Build | null) => Shown) {
  const all = new Map<string, Shown>([['0', make(null)], ...BUILDS.map((b): [string, Shown] => [b, make(b)])]);
  const show = (k: string) => {
    const pick = isBuild(k) ? k : k === '0' ? '0' : BUILDS[0];
    for (const [id, s] of all) if (id !== pick) s.show(false);
    all.get(pick)!.show(true);
    return pick;
  };
  const W = globalThis as { __fullertonWall?: unknown };
  W.__fullertonWall = { show, set: (on: boolean) => show(on ? BUILDS[0] : '0') };
  show(BUILDS[0]);
  return () => { delete W.__fullertonWall; };
}
