// Camera grade inside the hall after dusk, through the shared indoor stage. The outdoor grade meters
// the floor and undoes most changes made to the hall's own light, so contrast is set here.
import { addIndoorSpace, type IndoorLook } from '../../../render/lighting/indoor';
import { A, ORIGIN, ROT, octDist } from './plan';

const LOOK: Partial<IndoorLook> = {
  key: 0.106, adapt: 0.8, range: [-2, 2], bias: 0,
  spread: [1.8, 1.4], shadows: [1.6, 1.9], highlights: [1.1, 1.25], lift: 0.2, clarity: 0.1, glow: 0.2, sky: 0,
  white: [0, 0.5], balance: 0.8, balanceLimit: 0.35, saturation: 1.3, tame: 0.05,
  contact: 0.2, unmasked: 0.2, falloff: 0.15, bounce: 0.4, ceiling: 0, reach: 6,
};
const c = Math.cos(ROT), s = Math.sin(ROT);
const ramp = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

export function hallCamera(env: { night?: number } | undefined) {
  return addIndoorSpace({
    kind: 'hawker', look: LOOK,
    contains: (p) => {
      const dx = p.x - ORIGIN[0], dz = p.z - ORIGIN[2];
      if (p.y - ORIGIN[1] > 14 || Math.abs(dx) > 60 || Math.abs(dz) > 60) return 0;
      return ramp(0.2, 0.7, env?.night ?? 0) * (1 - ramp(A - 6, A + 2, octDist(dx * c - dz * s, dx * s + dz * c)));
    },
  });
}
