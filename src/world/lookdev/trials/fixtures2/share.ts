// What the live stretch lends to dressing that stands beside it.
import type * as THREE from 'three';
import type { V } from '../../stretch/dress/geo';
import type { Plan } from './plan';
import type { Scene } from './scene';

export interface Shared {
  plan: Plan; scene: Scene; root: THREE.Object3D;
  bounce: (x: number, y: number, z: number, nx: number, ny: number, nz: number, o: V) => void;
  /** Fixture gain and fixed exposure in stops. */
  gain: number; ev: number;
}
export const shared: { live: Shared | null } = { live: null };
