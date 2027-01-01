import type { Vec3 } from '../../../../core/math';
import { landmarkIndex, type InteriorVolume } from '../../../landmarks/_kit/api';

/**
 * Local frame of the Hundred Dragons Hall, kept small because def.ts loads it eagerly.
 * +Z faces the main gate on South Bridge Road, +X Sago Street. y = 0 is the hall floor.
 * The landmark's live frame and volume win; the constants are its surveyed values.
 */
export const VENUE_ID = 'buddha-tooth';
export const LANDMARK_ID = 'buddha-tooth-relic-temple';
export const INTERIOR_ID = 'main';

/** Authored extent of the hall volume in local metres. */
export const VOL = { x: 9.4, z0: -19.5, z1: 17.5, top: 8.2, link: 2.4, doorF: 17.95, doorR: -34.2 };

const meta = landmarkIndex.get(LANDMARK_ID);
export const VOLUME: InteriorVolume | undefined = meta?.interiors.find((i) => i.id === INTERIOR_ID);
export const LIVE = !!VOLUME;
export const HEADING = meta?.rotationY ?? 1.0737;
const C = Math.cos(HEADING), S = Math.sin(HEADING);
const O = meta?.origin ?? [-975.6, 4, 167.56];

const toL = (x: number, z: number): [number, number] => { const a = x - O[0], b = z - O[2]; return [a * C - b * S, a * S + b * C]; };

// Shift so the authored hall sits centred in the live hall rectangle (the widest part of the ring).
let sx = 0, sz = 0;
if (VOLUME) {
  const r = VOLUME.ring.map((p) => toL(p[0], p[1]));
  const x0 = Math.min(...r.map((p) => p[0])), x1 = Math.max(...r.map((p) => p[0]));
  const wide = r.filter((p) => Math.min(p[0] - x0, x1 - p[0]) < 0.5).map((p) => p[1]);
  const dx = (x0 + x1) / 2, dz = (Math.min(...wide) + Math.max(...wide)) / 2 - (VOL.z0 + VOL.z1) / 2;
  if (Math.abs(dx) > 0.05) sx = dx;
  if (Math.abs(dz) > 0.05) sz = dz;
}
export const OX = O[0] + sx * C + sz * S, OZ = O[2] - sx * S + sz * C;

export const wx = (x: number, z: number) => OX + x * C + z * S;
export const wz = (x: number, z: number) => OZ - x * S + z * C;
export const lx = (x: number, z: number) => (x - OX) * C - (z - OZ) * S;
export const lz = (x: number, z: number) => (x - OX) * S + (z - OZ) * C;
export const world = (x: number, y: number, z: number, base: number): Vec3 => ({ x: wx(x, z), y: base + y, z: wz(x, z) });
export const heading = (dx: number, dz: number) => HEADING + Math.atan2(-dx, -dz);

export interface Door { id: string; x: number; z: number; /** Outward direction along z. */ out: 1 | -1; h: number; w: number }

function doors(): Door[] {
  const f: Door = { id: 'front', x: 0, z: VOL.doorF, out: 1, h: 3.5, w: 3.4 };
  const r: Door = { id: 'rear', x: 0, z: VOL.doorR, out: -1, h: 2.9, w: 3.4 };
  if (!VOLUME || !meta) return [f, r];
  const live: Door[] = [];
  for (const id of VOLUME.entrances ?? []) {
    const a = meta.anchors.find((q) => q.id === id);
    if (!a) continue;
    const x = lx(a.pos[0], a.pos[2]), z = lz(a.pos[0], a.pos[2]);
    const out = z > (VOL.z0 + VOL.z1) / 2 ? 1 : -1;
    live.push({ ...(out > 0 ? f : r), x, z });
  }
  return live.length ? live : [f, r];
}
export const DOORS = doors();
export const FRONT = DOORS.find((d) => d.out > 0);
export const REAR = DOORS.find((d) => d.out < 0);

/** Spots on the pavement just outside the mapped footprint, used while no landmark stands here. */
export const STREET = { front: { x: 0, z: 39.6 }, rear: { x: 0, z: -41.2 } };
export const ARRIVAL = { x: 0, z: 10.6 };
