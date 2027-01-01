// Holds the earlier arches apart from the other set pieces and switches between builds.
import * as THREE from 'three';
import type { Track } from '../../../../sim/track';
import type { Soup } from '../../../../tracks/skyline-glide/mesh';
import { BUILDS, isBuild, type Build, type Mode } from './flag';
import { markerPosts } from './posts';

export interface Kit { surf: THREE.Material; glow: THREE.Material; shadows: boolean; rich: boolean }

/** Adds the chosen build under `root`. `light` turns on the lamps of the earlier arches and returns their release. */
export function mountArches(mode: Mode, t: Track, root: THREE.Object3D, kit: Kit, old: { body: Soup; glow: Soup; light: () => () => void }) {
  const mesh = (S: Soup, mat: THREE.Material, cast: boolean) => {
    const m = new THREE.Mesh(S.geometry(), mat);
    m.castShadow = cast; m.receiveShadow = cast;
    return m;
  };
  const sets = new Map<string, THREE.Group>();
  const make = (k: Build | '0') => {
    const g = new THREE.Group(); g.name = `quay-finish-arches-${k}`;
    if (k === '0') g.add(mesh(old.body, kit.surf, kit.shadows), mesh(old.glow, kit.glow, false));
    else if (k === 'posts') g.add(mesh(markerPosts(t, kit.rich), kit.surf, kit.shadows));
    root.add(g); sets.set(k, g);
  };
  let release: (() => void) | null = null;
  const show = (k: string) => {
    const pick = isBuild(k) ? k : k === '0' ? '0' : BUILDS[0];
    if (!sets.has(pick)) make(pick);
    for (const [id, g] of sets) g.visible = id === pick;
    if (pick === '0') release ??= old.light(); else { release?.(); release = null; }
    return pick;
  };
  const W = globalThis as { __quayArches?: unknown };
  if (mode === 'dev') { for (const k of ['0', ...BUILDS] as const) make(k); W.__quayArches = { show, set: (on: boolean) => show(on ? BUILDS[0] : '0') }; }
  show(mode === 'dev' ? BUILDS[0] : mode);
  return () => { release?.(); release = null; if (mode === 'dev') delete W.__quayArches; };
}
