/** Camera and grading inside the baked cabin. */
import type * as THREE from 'three';
import { addIndoorSpace, type IndoorLook } from '../../../../render/lighting/indoor';

/**
 * The bake already carries occlusion and falloff, so less is added on screen and more of its range is kept.
 * Every value is set here so that retuning the procedural cabins leaves the baked one alone.
 * Some contact shading stays on to ground passengers, whom the bake does not include.
 */
export const BAKED_LOOK: Partial<IndoorLook> = {
  adapt: 0.85, range: [-2, 2], glow: 1.0, balance: 0.6, falloff: 0.2, bounce: 0.6, ceiling: 0.1, reach: 2.5,
  key: 0.13, spread: [1.4, 1.35], shadows: [1.0, 1.3], highlights: [1.1, 1.4], lift: 0.4, clarity: 0.22,
  saturation: 1.08, tame: 0.12, white: [0.5, 2.6], contact: 0.5,
};

export function bakedLook(root: THREE.Object3D, half: number, on: () => boolean, look: Partial<IndoorLook> = {}) {
  return addIndoorSpace({
    kind: 'station', priority: 2, look: { ...BAKED_LOOK, ...look },
    contains: (p) => {
      if (!on() || !root.visible) return 0;
      const e = root.matrixWorld.elements, dx = p.x - e[12], dy = p.y - e[13], dz = p.z - e[14];
      const x = dx * e[0] + dz * e[2], z = dx * e[8] + dz * e[10];
      return Math.abs(x) < 1.5 && Math.abs(z) < half && dy > 0 && dy < 2.3 ? 1 : 0;
    },
  });
}
