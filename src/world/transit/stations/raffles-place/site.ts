/** Raffles Place (NS26/EW14) siting. Pure data, loaded eagerly for masks and colliders. Local -Z runs north under Raffles Place park. */
import { Frame, type Rect } from '../../walk';
import type { Mass, Site, SurfaceExit } from '../site';

export const RP = { x: -163.46, z: -153.08, h: -0.0911 };
export const B1 = -5.4, B2 = -10.2, B3 = -15.6, B4 = -21.6;
export const SLOPE = 0.6;
/** Raised floor of the entrance pavilions. */
export const PLINTH = 0.45;
/** Pavilion dimensions in its own frame: u across, v inward from the front face. */
export const PAV = { hw: 5.75, len: 22, porch: 4.2, eave: 5.0, top: 8.6, lip: 14.2, shaft: 3.3, mouth: 7.1 };
export const PIER_X = [-5.3, -2.05, 2.05, 5.3];

export interface Pavilion { id: 'A' | 'B'; x: number; front: number; /** +1 when the flight descends toward +z */ dir: 1 | -1; geo: string }
export const PAVS: Pavilion[] = [
  { id: 'A', x: -4.4, front: 37, dir: 1, geo: 'w106193391' },
  { id: 'B', x: -4.4, front: -10, dir: -1, geo: 'w106193387' },
];
export const pavZ = (p: Pavilion, v: number) => p.front + p.dir * v;
/** Rect in station coordinates from pavilion coordinates. */
export const pavR = (p: Pavilion, u0: number, v0: number, u1: number, v1: number): Rect => {
  const a = p.x + p.dir * u0, b = p.x + p.dir * u1, c = pavZ(p, v0), d = pavZ(p, v1);
  return [Math.min(a, b), Math.min(c, d), Math.max(a, b), Math.max(c, d)];
};
export const RUN_IN = (PLINTH - B1) / SLOPE;
export const LAND = PAV.top + RUN_IN + 7;

/** Raised lawns flanking the path between the pavilions, in station coordinates. */
export const LAWN_H = 0.4, PATH_HW = 2.3;
export const LAWNS: Rect[] = PAVS.flatMap((p) => [pavR(p, -11, -21, -PATH_HW, -5.5), pavR(p, PATH_HW, -21, 11, -5.5)]);

/** Pedestal of the bronze sculpture on the lawn west of exit A. */
export const SCULPTURE: [number, number] = [-12.3, 19.2];

export const MASSES: Mass[] = [[SCULPTURE[0] - 0.6, SCULPTURE[1] - 0.6, SCULPTURE[0] + 0.6, SCULPTURE[1] + 0.6, 3], ...LAWNS.map((r): Mass => [...r, LAWN_H]), ...PAVS.flatMap((p): Mass[] => {
  const m = (u0: number, v0: number, u1: number, v1: number, h = 6): Mass => [...pavR(p, u0, v0, u1, v1), h];
  const { hw, len, porch, lip, shaft } = PAV;
  return [
    ...PIER_X.map((u) => m(u - 0.42, 0, u + 0.42, 0.85)),
    m(-hw, porch, -hw + 0.6, len), m(hw - 0.6, porch, hw, len),
    m(-hw, lip, hw, len),
    m(-hw, 6.6, -shaft, lip, 3), m(shaft, 6.6, hw, lip, 3),
    m(-shaft, PAV.mouth, shaft, lip, 2),
    m(p.dir * (hw + 0.8), 4.8, p.dir * (hw + 4.8), 9.2, 1.5),
  ];
})];

export const rpFrame = (ground: number) => new Frame(RP.x, ground, RP.z, RP.h);

export const rafflesPlaceSite: Site = {
  id: 'raffles-place', name: 'Raffles Place',
  parts: [{
    station: 'raffles-place', key: 'raffles-place', ...RP, masses: MASSES,
    exits: (f): SurfaceExit[] => PAVS.map((p) => ({
      station: 'raffles-place', id: p.id, frame: f, replace: p.geo,
      shell: pavR(p, -PAV.hw - 1, -2, PAV.hw + 1, PAV.len + 1),
      // The ground cut grows 0.4 m toward +z; keep it inside the pavilion.
      mouth: pavR(p, -PAV.shaft, PAV.mouth, PAV.shaft, PAV.lip),
      arrive: [p.x, pavZ(p, -3.5)], arriveH: p.dir > 0 ? 0 : Math.PI,
      clear: [{ r: pavR(p, -11.5, -23.5, 11.5, -2), of: ['props', 'vegetation'] }, { r: pavR(p, -11, -2, 11, PAV.len), of: ['props'] }],
    })),
  }],
};
