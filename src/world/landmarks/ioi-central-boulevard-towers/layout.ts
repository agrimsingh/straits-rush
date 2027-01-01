// Plan and levels in the landmark frame: +x runs east along Central Boulevard, -z faces it.
import type { Vec2, Vec3 } from '../_kit/meta';

export type P2 = [number, number];
export type Rect = readonly [number, number, number, number];
export const FRAME = { origin: [-161.87, 4, 354.46] as Vec3, rotationY: -0.5719 };
export const rect = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

/** Podium levels: L1 retail, L2 arrival hall, spandrel, car-park louvres, L5–6 offices, L7 garden. */
export const L = { shop: 5, hall: 13.5, vent: 15.8, office: 20, deck: 29.6, wing: 6, low: 20 };
export const OFFICE_H = (L.deck - L.office) / 2;

export const MAIN: Rect = [-28.7, -22.9, 80, 21.1];
export const LOW: Rect = [-28.7, 21.1, 73.6, 34.7];
/** Slanted north edge of the west wing. */
export const wingZ = (x: number) => -35.5 + ((x + 79.7) * 9.4) / 45.3;
export const WING: P2[] = [[-79.7, -35.5], [-34.4, -26.1], [-34.4, -22.9], [-28.7, -22.9], [-28.7, 34.7], [-74.4, 34.7], [-74.4, -8.1], [-79.7, -11.7]];
export const PODIUM: P2[] = [[-79.7, -35.5], [-34.4, -26.1], [-34.4, -22.9], [80, -22.9], [80, 21.1], [-28.7, 21.1], [-28.7, 34.7], [-74.4, 34.7], [-74.4, -8.1], [-79.7, -11.7]];
/** Ground floor under the west wing's open colonnade. */
export const WING_GROUND: P2[] = [[-62, -18], [-28.7, -16], [-28.7, 34.7], [-62, 34.7]];
/** Tall glazed atrium behind the west wing's north and west faces. */
export const ATRIUM = { x: -56, z: -6 };
/** Ground floor of the main podium, set back from the north and east faces. */
export const GROUND: Rect = [-28.7, -19, 75, 21.1];
/** Modelled arrival hall behind clear glass at the north-east corner. */
export const HALL: Rect = [-12, -22.9, 80, 8];

export const APRON: P2[] = [[-85, -39.5], [-34, -30], [-30, -29.5], [83, -29.5], [83, 24], [77, 24], [77, 38], [-85, 38]];
export const SITE: P2[] = [[-81, -37], [-33, -27], [-33, -22.6], [-18, -22.6], [-18, -24], [81, -24], [81, 22], [74.5, 22], [74.5, 34.4], [-75.5, 35.5], [-75.5, -7.5], [-81, -11]];

export interface Tower { id: string; x0: number; z0: number; x1: number; z1: number; nx: number; nz: number; base: number; floors: number; fh: number; top: number; core: Rect; cols: P2[] }

const row = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
function columns(x0: number, z0: number, x1: number, z1: number, nx: number, nz: number): P2[] {
  const xs = row(nx, x0, x1), zs = row(nz, z0, z1);
  return [...xs.flatMap((x): P2[] => [[x, z0], [x, z1]]), ...zs.slice(1, -1).flatMap((z): P2[] => [[x0, z], [x1, z]])];
}
export const EAST: Tower = { id: 'east', x0: -5, z0: -22.4, x1: 64.5, z1: 20.8, nx: 3.2, nz: 3.2, base: 44, floors: 9, fh: 4.6, top: 100.4, core: [4, -8, 51.5, 6.7], cols: columns(0, -20.6, 59.5, 19, 7, 5) };
export const WEST: Tower = { id: 'west', x0: -72.8, z0: -26.1, x1: -28.3, z1: 34.7, nx: 6.6, nz: 2, base: 43, floors: 41, fh: 4.5, top: 245, core: [-58.5, -17, -42.5, 24], cols: columns(-71.2, -22.6, -29.9, 31.2, 5, 7) };
export const TOWERS = [EAST, WEST];
export const crownOf = (t: Tower) => t.base + t.floors * t.fh;

export const outline = (t: Tower): P2[] => {
  const { x0, z0, x1, z1, nx, nz } = t;
  return [[x0 + nx, z0], [x1 - nx, z0], [x1 - nx, z0 + nz], [x1, z0 + nz], [x1, z1 - nz], [x1 - nx, z1 - nz], [x1 - nx, z1], [x0 + nx, z1], [x0 + nx, z1 - nz], [x0, z1 - nz], [x0, z0 + nz], [x0 + nx, z0 + nz]];
};

/** Restaurant pavilion under the East Tower. */
export const DINING: Rect = [0, -16.5, 58, 15.5];
/** Glazed pods on the garden. */
export const PODS: Rect[] = [[-22, 6, -13, 13], [-24, -14, -18, -9]];
/** Jogging loop around the East Tower: outer and inner rounded rectangles. */
export const TRACK = { x0: -16, z0: -19.2, x1: 69, z1: 18.4, r: 9, w: 2.2 };
export function rounded(x0: number, z0: number, x1: number, z1: number, r: number, n = 5): P2[] {
  const out: P2[] = [];
  for (const [cx, cz, a0] of [[x1 - r, z0 + r, -90], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, 90], [x0 + r, z0 + r, 180]]) {
    for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; out.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); }
  }
  return out;
}
/** Raised garden beds on the deck: [x0, z0, x1, z1]. */
export const BEDS: Rect[] = [
  [71.5, -21, 79, -2], [71.5, 0.5, 79, 19.5], [-27.5, -21, -17, -15.5], [-27.5, -7.5, -17.5, 4.5], [-27.5, 14.5, -17, 20],
  [-27.5, 22.5, -8, 33.5], [-78.5, -33, -74, -13], [-64, -31, -51, -27.6],
  [-12.8, -12, -3, 11], [61, -14, 66, -8], [61, 8, 66, 14],
  [-27.5, -14.5, -25.2, -8.5], [-6, 22.5, 20, 33.5],
];
/** Street planters: [x0, z0, x1, z1]. */
export const PLANTERS: Rect[] = [[-12, -29, 14, -27.4], [30, -29, 56, -27.4], [-84.6, -8, -82.8, 12], [-84.6, 18, -82.8, 32], [-62, -35.2, -52, -33.6], [-72.5, -27, -70.5, -14], [-64, -27.5, -50, -25.5]];
export const WING_PIERS: Vec2[] = [[-78.4, -33.9], [-78.4, -23.5], [-78.4, -12.6], [-73.2, -2], [-73.2, 9.5], [-73.2, 21], [-73.2, 33.4], [-67.5, wingZ(-67.5) + 1.3], [-56.5, wingZ(-56.5) + 1.3], [-45.5, wingZ(-45.5) + 1.3], [-35.6, wingZ(-35.6) + 1.3],
  [-68, -22], [-68, -11], [-68, 0], [-68, 11], [-68, 22], [-68, 33.4], [-56.5, -21.5], [-45.5, -21], [-35.6, -20.5]];
