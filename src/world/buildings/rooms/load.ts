// Loads the kit room library. Its first 48 layers stand in for the hero rooms, so one array serves both.
import { assetIO } from '../../../core/assets-io';
import { ROOMS } from './catalog';
import { DEPTH_LAYOUT, FIRST_LIBRARY, setRoomsLive } from './pin';
import { LAYER_SHEETS } from './tones';

export const ROOMS_DIR = 'buildings/rooms/';
export interface RoomSetDef { name: string; first: number; count: number; aspect?: number; depth?: number; avg: [number, number, number]; gain?: number }
/** Plates, masks and side walls of the rooms, tiled into the layers that follow the colour layers. */
export interface RoomDepthDef { first: number; layout: number; layers: number }
export interface RoomsManifest { version: number; file: string; high?: string; ids: string[]; rooms: RoomSetDef[]; depth?: RoomDepthDef }

let probe: Promise<RoomsManifest | null> | null = null;

/** Whether a library matches this catalogue. An older one may lack rooms appended since the first. */
export const fitsCatalog = (ids: string[] | undefined) => !!ids && ids.length >= FIRST_LIBRARY && ids.slice(0, ROOMS.length).every((id, i) => id === ROOMS[i].id);

/** The manifest when the library is present and matches this catalogue. `?rooms=0` turns it off. */
export function roomsManifest(level: number): Promise<RoomsManifest | null> {
  if (level < 1 || typeof location === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  const q = new URLSearchParams(location.search);
  if (q.get('rooms') === '0' || q.get('bscans') === '0' || q.get('bscans') === 'norooms') return Promise.resolve(null);
  return (probe ??= assetIO.tryJson<RoomsManifest>(ROOMS_DIR + 'rooms.json').then((m) => (m?.file && m.rooms?.length && fitsCatalog(m.ids) ? m : null), () => null));
}

let failed = false;
/** Resolves once kits know whether they may replace modelled interiors. */
export const roomsReady = (level: number) => roomsManifest(level).then((m) => setRoomsLive(m && !failed ? m.ids.length : 0));

/** Marker set appended to the manifest's room sets. */
export const PIN_SET = 'kit-rooms';
/** Value of bScanOn.y: 1 hero rooms, 2 with pinned rooms, 3 with their depth layers too. */
export const roomsMode = (rooms: { name: string; depth?: number }[] | undefined) => {
  const m = rooms?.find((r) => r.name === PIN_SET);
  return !m ? 1 : m.depth === DEPTH_LAYOUT ? 3 : 2;
};
const depthOf = (m: RoomsManifest) => {
  const d = m.depth;
  return d && d.first === ROOMS.length && m.ids.length >= ROOMS.length && d.layout === DEPTH_LAYOUT && d.layers === LAYER_SHEETS ? d : undefined;
};

/** Load the library's array in place of the hero rooms. Falls back to `own` when it is absent or unusable. */
export async function withKitRooms<T, S extends RoomSetDef>(level: number, own: () => Promise<T>, sets: S[], load: (dir: string, file: string, layers: number) => Promise<T>): Promise<{ tex: T; sets: S[] }> {
  const m = await roomsManifest(level);
  if (m) {
    try {
      const d = depthOf(m);
      const tex = await load(ROOMS_DIR, (level >= 2 && m.high) || m.file, m.ids.length + (d?.layers ?? 0));
      return { tex, sets: [...m.rooms, { name: PIN_SET, first: 0, count: m.ids.length, avg: [0.3, 0.3, 0.3], ...(d ? { depth: d.layout } : {}) }] as S[] };
    } catch (e) { failed = true; setRoomsLive(false); console.warn('[rooms] library unusable', e); }
  }
  return { tex: await own(), sets };
}
