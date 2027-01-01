// Ground plan of the Supertree Grove: rings of pale paving around the trunks, the asphalt plaza joining them,
// the round lawn to the south and the mapped walks beyond.
import * as beds from '../../../landmarks/supertrees/beds';
import { SHAPES } from '../../../landmarks/supertrees/shape';
import { ORIGIN, SITES, type TreeSite } from '../../../landmarks/supertrees/sites';
import { CANOPY, WALKS } from './map';

export type XZ = [number, number];

/** Square of ground covered by the baked fields. */
export const X0 = 1150, Z0 = -30, SIZE = 288;

export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

export function polyDist(x: number, z: number, P: XZ[]) {
  let d = 1e9, inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[j], b = P[i];
    d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1]));
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? -d : d;
}

export interface Trunk {
  i: number; site: TreeSite; x: number; z: number; h: number; foot: number; crown: number;
  /** Outer radius of the planter wall and of the pale paving around it. */
  wall: number; ring: number;
  /** Outer radius of the wider seat wall this stretch builds around it, and half the angle left open at the door. */
  seat: number; gap: number;
  /** Direction of the entrance, as an angle from +X toward -Z. */
  door: number | null;
}

export const TRUNKS: Trunk[] = SITES.map((t, i) => ({ t, i })).filter(({ t }) => t.cluster === 'grove').map(({ t, i }) => {
  const s = SHAPES[t.h], wall = beds.ringR(t), seat = wall + (t.h >= 42 ? 1.8 : 1.6);
  return {
    i, site: t, x: t.x + ORIGIN[0], z: t.z + ORIGIN[2], h: s.h, foot: s.foot, crown: s.R,
    // The small tree east of the entrance carries the wide ring seen in photos from the middle of the plaza.
    wall, seat, ring: beds.apronR(t) + (t.id === 'grove-east-north' ? 4 : 0), door: t.h >= 42 ? beds.doorAngle(t) : null,
    gap: t.h === 50 ? 0.75 : t.h >= 42 ? Math.asin(3.2 / seat) : 0,
  };
});

/** Planted islands the landmark owns. */
export const ISLANDS = beds.BEDS.filter(([, , , i]) => SITES[i].cluster === 'grove').map(([x, z, r]) => ({ x: x + ORIGIN[0], z: z + ORIGIN[2], r }));

const local = ([x, z, r]: readonly [number, number, number]): [number, number, number] => [x + ORIGIN[0], z + ORIGIN[2], r];
/** Plain pale discs set in the asphalt between the rings. */
export const DISCS = beds.DISCS.map(local);

/** Metres outside the seat walls, islands and entrance forecourts. */
export function footDist(x: number, z: number) {
  let d = 1e3;
  for (const t of TRUNKS) {
    const dx = x - t.x, dz = z - t.z, r = Math.hypot(dx, dz);
    if (r > 40) continue;
    let e = r - t.seat;
    if (t.door !== null) {
      const reach = t.seat + 2;
      e = Math.min(e, segDist(x, z, t.x, t.z, t.x + Math.cos(t.door) * reach, t.z - Math.sin(t.door) * reach) - (t.site.h === 50 ? 6 : 3));
    }
    d = Math.min(d, e);
  }
  for (const o of ISLANDS) d = Math.min(d, Math.hypot(x - o.x, z - o.z) - o.r);
  return d;
}

/** Metres outside the forecourts of the entrances. */
export function doorDist(x: number, z: number) {
  let d = 1e3;
  for (const t of TRUNKS) if (t.door !== null) d = Math.min(d, Math.hypot(x - t.x - Math.cos(t.door) * t.wall, z - t.z + Math.sin(t.door) * t.wall) - (t.site.h === 50 ? 5 : 2.5));
  return d;
}

/** The round lawn south of the grove. */
export const LAWN = { x: 1223.5, z: 183, r: 19.5 };
export const lawnDist = (x: number, z: number) => Math.hypot(x - LAWN.x, z - LAWN.z) - LAWN.r;

/** Metres outside the asphalt plaza. */
export function plazaDist(x: number, z: number) {
  let d = beds.plazaDist(x - ORIGIN[0], z - ORIGIN[2]);
  // A walk rings the lawn.
  const l = lawnDist(x, z);
  d = smin(d, l - 5, 5);
  return Math.max(d, -l);
}

/** Distance outside the mapped walks, bucketed. */
export const walkDist = (() => {
  const B = 16, CAP = 24, grid = new Map<number, number[]>();
  const key = (i: number, j: number) => i * 1024 + j;
  for (const w of WALKS) for (let n = 1; n + 4 < w.length; n += 2) {
    const hw = w[0], ax = w[n], az = w[n + 1], bx = w[n + 2], bz = w[n + 3], m = hw + CAP;
    for (let i = Math.floor((Math.min(ax, bx) - m) / B); i <= Math.floor((Math.max(ax, bx) + m) / B); i++)
      for (let j = Math.floor((Math.min(az, bz) - m) / B); j <= Math.floor((Math.max(az, bz) + m) / B); j++) {
        const k = key(i, j); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(ax, az, bx, bz, hw);
      }
  }
  return (x: number, z: number) => {
    let d = CAP;
    const l = grid.get(key(Math.floor(x / B), Math.floor(z / B)));
    if (l) for (let n = 0; n < l.length; n += 5) d = Math.min(d, segDist(x, z, l[n], l[n + 1], l[n + 2], l[n + 3]) - l[n + 4]);
    return d;
  };
})();

/** Surveyed canopy height in metres. */
export function canopy(x: number, z: number) {
  const i = Math.floor((x - 1140) / 8), j = Math.floor((z + 40) / 8);
  return i < 0 || j < 0 || i >= 35 || j >= CANOPY.length ? 5 : parseInt(CANOPY[j][i], 16);
}

/** Themed gardens beside the route. */
export const SECRET: XZ[] = [[1311, 47], [1332, 59], [1352, 39], [1339, 13], [1323, 13], [1309, 31]];
export const PALMS: XZ[] = [[1316, 158], [1342, 157], [1340, 118], [1334, 111], [1320, 112], [1306, 120], [1309, 130], [1302, 141]];
/** The food hall under the planted bank east of the lawn. */
export const HALL: XZ[] = [[1248.5, 198.1], [1253, 201], [1267, 173.2], [1280.6, 159.1], [1278.8, 157.3], [1268.9, 167], [1258.2, 182]];
/** The generic block that stands there in the city data. */
export const HALL_ID = 'w886129429';
/** Front line of the colonnade that replaces it, from its north-east end, bowed toward the lawn. */
export function colonnade(u: number, depth = 0): { x: number; z: number; nx: number; nz: number } {
  const ax = 1279, az = 157.5, bx = 1249, bz = 198, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L;
  // (nx, nz) points out of the front, toward the grove.
  const nx = -tz, nz = tx, bow = 3, k = 4 * u * (1 - u), dk = (4 * (1 - 2 * u) * bow) / L;
  const fx = nx - tx * dk, fz = nz - tz * dk, l = Math.hypot(fx, fz);
  return { x: ax + (bx - ax) * u + nx * bow * k - (fx / l) * depth, z: az + (bz - az) * u + nz * bow * k - (fz / l) * depth, nx: fx / l, nz: fz / l };
}
export const COLONNADE = { length: 50, depth: 9 };
/** Where the bamboo stands north of the grove entrance. */
export const BAMBOO = { x: 1292, z: 22, r: 16 };

export type Zone = 'secret' | 'bamboo' | 'palms' | 'grove' | 'south';
export function zoneAt(x: number, z: number): Zone {
  if (x > 1295 && z < 70 && polyDist(x, z, SECRET) < 6) return 'secret';
  if (Math.hypot(x - BAMBOO.x, z - BAMBOO.z) < BAMBOO.r) return 'bamboo';
  if (x > 1290 && z > 100 && z < 170 && polyDist(x, z, PALMS) < 8) return 'palms';
  return z > 200 ? 'south' : 'grove';
}

/** Mapped ticket booth of the skyway. The track covers the spot, so the booth stands just beside it. */
export const BOOTH: XZ = [1266, 66];

/** Sight lines from the approach to the grove, kept free of broad crowns. */
const VISTAS: [number, number, number, number, number][] = [[1350, 12, 1260, 80, 13], [1336, 36, 1240, 80, 13]];
export const inVista = (x: number, z: number) => VISTAS.some(([ax, az, bx, bz, w]) => segDist(x, z, ax, az, bx, bz) < w);

/** True inside a wedge seen from (x, z), between two compass bearings and out to `reach` metres. */
function wedge(px: number, pz: number, x: number, z: number, b0: number, b1: number, reach: number) {
  const d = Math.hypot(px - x, pz - z);
  if (d > reach) return false;
  const b = ((Math.atan2(px - x, z - pz) * 180) / Math.PI + 360) % 360;
  return b > b0 && b < b1;
}
/** The open view from the lawn's south-east side to the central trunk and the hotel. */
export const inClearing = (x: number, z: number) => wedge(x, z, 1249, 197, 292, 340, 75);
/** Where tall fan palms stand behind the ticket booth. */
export const inPalmGrove = (x: number, z: number) => wedge(x, z, 1246, 90, 40, 80, 90);
