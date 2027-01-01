import { mixLook, resolveLook, type IndoorLook } from '../../../../render/lighting/indoor/profiles';
import { addIndoorFixtures, addIndoorSpace, type IndoorFixtureDesc } from '../../../../render/lighting/indoor/registry';
import { world, wx, wz } from './frame';
import * as L from './layout';

/** Adjustments to the shared mall profile, fitted to photos of the galleria. */
const DAY: Partial<IndoorLook> = { key: 0.16, shadows: [1.05, 1.3], highlights: [0.95, 1.1], lift: 0.4, white: [0, 1.0], saturation: 1.05, tame: 0.2 };
const NIGHT: Partial<IndoorLook> = { key: 0.12, shadows: [1.1, 1.35], highlights: [0.9, 1.0], lift: 0.2, white: [2, 10], balance: 0.5, saturation: 1.05, tame: 0.15 };

/** Declares the hall and its fittings to the shared indoor stage. */
export function indoorLook(base: number) {
  const space = addIndoorSpace({ kind: 'mall', polygon: L.footprint().map(([x, z]) => [wx(x, z), wz(x, z)] as [number, number]), minY: base - 1.5, maxY: base + 13.5, feather: 2 });
  const list: IndoorFixtureDesc[] = [], W = (x: number, y: number, z: number) => world(x, y, z, base);
  for (const s of L.SLOTS) list.push({ position: W(s.x - s.side * 0.6, s.y + 2.4, s.z0 + 1.5), to: W(s.x - s.side * 0.6, s.y + 2.4, s.z1 - 1.5), color: 0xffd9a8, range: 7, strength: 1.2, focus: 0.3 });
  for (const d of L.VOIDS) for (let z = L.Z_GRID + 4.5; z < d.z1 - 3; z += 9) if (z > d.z0 + 3) for (const x of [L.voidC(d, z) + 0.6, L.voidV(d, z) - 0.6]) list.push({ position: W(x, L.F1 - L.SLAB, z), color: 0xffe2bc, range: 8, focus: 0.8 });
  for (let z = L.Z_GRID - 13.5; z < 120; z += 9) list.push({ position: W(L.edge2(z) + 0.7, L.F2 - 0.6, z), color: 0xffe2bc, range: 9, focus: 0.8 });
  const off = addIndoorFixtures(list);
  let last = -1;
  return {
    update(night: number) {
      if (Math.abs(night - last) < 0.02) return;
      last = night;
      space.look = mixLook(mixLook(resolveLook('mall', night), DAY, 1 - night), NIGHT, night);
    },
    release() { space.release(); off(); },
  };
}
