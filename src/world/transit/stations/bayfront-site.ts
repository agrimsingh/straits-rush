/** Bayfront (CC34/DT16) siting. Pure data, loaded eagerly for masks and colliders. Local -Z runs north-east under Bayfront Avenue. */
import { Frame, type Rect } from '../walk';
import type { Mass, Site, SurfaceExit } from './site';

export const BF = { x: 681.3, z: 110.97, h: -0.5822 };
export const B1 = -8, B2 = -14.5, B3 = -21;
export const SLOPE = 0.6;

/** Escalator shafts from street to concourse, descending toward +z. top/bottom are z of the slope ends */
/** z where the street opening ends and the covered part of a shaft begins. */
export const LIP = 5;
export interface Shaft { id: string; x: number; x0: number; x1: number; front: number; top: number; bottom: number; back: number; roof: number }
const shaft = (id: string, x0: number, x1: number, front: number, top: number, landing: number, roof: number): Shaft =>
  ({ id, x: (x0 + x1) / 2, x0, x1, front, top, bottom: top - B1 / SLOPE, back: top - B1 / SLOPE + landing, roof });

export const XA = shaft('A', 23.4, 28.2, 58.4, 68, 7, 3.5);
export const XB = shaft('B', 31.2, 36.0, -120, -113, 9, 3.6);
export const SHAFTS = [XA, XB];

/** Solid street-level volumes of the entrance structures. */
export const MASSES: Mass[] = [
  // Exit A: rear wall and glazing of the lobby, kerb beside the escalators, ventilation block
  [XA.x1, 58, 29.8, 84, 5], [21.7, 58.1, XA.x1, 58.3, 4], [21.65, 58, 21.85, 62.2, 4], [21.65, 67.5, 21.85, 73, 4],
  [XA.x0 - 0.2, 69, XA.x0, XA.top + LIP, 4], [XA.x0 - 0.2, XA.top + LIP, XA.x1, 84, 4],
  [21.4, 84, 29.8, 115.5, 9.5],
  // Exit B: enclosure around the escalators
  // keeps karts out of the escalator mouths
  [XA.x - 1.8, XA.top - 1.2, XA.x + 1.8, XA.top + 5, 2], [XB.x - 1.8, XB.top - 1.2, XB.x + 1.8, XB.top + 5, 2],
  [XB.x0 - 0.4, -114.5, XB.x0, -104, 4], [XB.x1, -116, 40, -104, 4], [XB.x0, XB.top + LIP, XB.x1, -104, 4],
  [30.15, -120.05, 31.05, -119.15, 4], [30.15, -110.95, 31.05, -110.05, 4],
];

export const bfFrame = (ground: number) => new Frame(BF.x, ground, BF.z, BF.h);


export function surfaceExits(ground: (x: number, z: number) => number): SurfaceExit[] {
  const f = bfFrame(ground(BF.x, BF.z));
  const mouth = (s: Shaft): Rect => [s.x0, s.top - 1.5, s.x1, s.top + LIP];
  return [
    { station: 'bayfront', id: 'A', frame: f, shell: [21, 55, 30, 116], mouth: mouth(XA), arrive: [20.5, 64.8], arriveH: Math.PI / 2, replace: 'w173224132' },
    { station: 'bayfront', id: 'B', frame: f, shell: [29.6, -123, 40, -103], mouth: mouth(XB), arrive: [XB.x, XB.front - 1.5], arriveH: 0 },
  ];
}

export const bayfrontSite: Site = {
  id: 'bayfront', name: 'Bayfront',
  parts: [{ station: 'bayfront', key: 'bayfront', ...BF, masses: MASSES, exits: (f) => surfaceExits(() => f.y).map((e) => (e.id === 'A' ? { ...e, clear: [{ r: [17, 61.5, e.shell[0], 68], of: ['props'] }] } : { ...e, clear: [{ r: [e.shell[0] - 2, e.shell[1] - 3, e.shell[2], e.shell[3]], of: ['vegetation'] }] })) }],
};
