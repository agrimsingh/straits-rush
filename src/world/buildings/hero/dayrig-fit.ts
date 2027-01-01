// Light fields for the basin towers, solved jointly over six photographs with one exposure per photo and the
// unchanged landmark towers as anchors. Each face seen from the river takes a level for wall and glass and a
// rise with height, from the difference between the solved photographs and the render. Entries replace those
// fields of the tower's rig in dayrig.ts.
import type { Vec3 } from '../core/types';
import type { DayRig } from './dayrig';

export const FITTED: Record<string, Partial<DayRig> & { annexGain?: Vec3 }> = {
  'six-battery': {
    wall: 0.000,
    glass: 0.000,
    rise: 0.000,
    glassRise: 0.000,
    wallGain: [1.044, 0.992, 1.029],
    glassGain: [1.121, 1.087, 1.176],
    field: { y0: 20.000, y1: 160.000, a: { at: 336.000, wall: -0.834, glass: -0.827, rise: -0.329, mirror: 0.000 }, b: { at: 275.000, wall: -0.034, glass: 0.073, rise: 1.588, mirror: 0.000 }, sharp: 14.000, wallSat: 0.750, sill: 0.350, annexWall: 0.700, direct: 0.000, mirror: [0.500, 0.600, 6.000] },
    even: 0.750,
    evenLevel: 0.520,
    glassSat: 0.600,
    head: 0.420,
    headDepth: 0.900,
    band: { y0: 120.200, y1: 126.800, n: [-0.819, -0.574], spread: 0.700, gain: 0.550 },
    podWall: [0.892, 0.850, 0.807],
  },
  'maybank': {
    wall: 0.000,
    glass: 0.000,
    rise: 0.000,
    glassRise: 0.000,
    wallGain: [0.992, 0.996, 1.057],
    glassGain: [1.087, 0.986, 1.001],
    field: { y0: 35.000, y1: 160.000, a: { at: 330.000, wall: -0.752, glass: -0.052, rise: 0.199, mirror: 0.000 }, b: { at: 244.000, wall: -0.851, glass: 0.029, rise: 1.315, mirror: 0.000 }, sharp: 5.000, wallSat: 1.000, sill: 0.000, annexWall: 1.000, direct: 0.000, mirror: [0.500, 0.600, 6.000] },
  },
  'boc': {
    wall: 0.000,
    glass: 0.000,
    rise: 0.000,
    glassRise: 0.000,
    wallGain: [0.987, 0.947, 0.925],
    glassGain: [0.773, 0.799, 0.859],
    field: { y0: 35.000, y1: 155.000, a: { at: 330.000, wall: -0.645, glass: -0.748, rise: 0.060, mirror: 0.000 }, b: { at: 270.000, wall: -0.036, glass: -0.139, rise: 0.060, mirror: 0.000 }, sharp: 6.000, wallSat: 1.000, sill: 0.000, annexWall: 1.000, direct: 0.000, mirror: [0.500, 0.600, 6.000] },
    occl: 0.600,
  },
};
