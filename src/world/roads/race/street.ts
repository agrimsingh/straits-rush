import type * as THREE from 'three';
import type { TrackRuntime } from '../../../sim/trackTypes';
import { routeSections } from './derive';
import { R_X, R_Z, ROW, type RaceRibbon } from './spec';

/** Mark the main route's cover ribbons when trackside has rebuilt the street along it. */
export function markStreet(rt: TrackRuntime, kit: { group?: THREE.Object3D } | undefined | null, cover: RaceRibbon[]): RaceRibbon[] {
  if (!cover.length || !kit?.group?.userData.street) return cover;
  const main = routeSections(rt)[0], key = (x: number, z: number) => `${Math.round(x * 1000)},${Math.round(z * 1000)}`;
  const on = new Set(main.secs.map((q) => key(q.x, q.z)));
  return cover.map((r) => {
    const o = Math.floor(r.rows.length / ROW / 2) * ROW;
    return on.has(key(r.rows[o + R_X], r.rows[o + R_Z])) ? { ...r, street: true } : r;
  });
}
