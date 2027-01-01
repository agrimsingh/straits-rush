// Fills the new stands through the crowd system's own list of stands, so the packed grandstand crowd seats them.
import type { CrowdHandle, CrowdSpot, CrowdsService } from '../../../crowds/api';
import type { SpectatorRow } from '../../types';

export interface Seating { s0: number; s1: number; side: number; covered: boolean; rows: SpectatorRow[]; /** Ordinary spectators, used while the packed crowd is absent. */ fans: CrowdSpot[] }
interface Area { id: string; kind: 'stand' | 'deck'; path: string; s0?: number; s1?: number; side?: number; covered: boolean; footprint: [number, number][]; rows: SpectatorRow[] }
interface Host { kit: unknown[] | null }
interface Globals { __stands?: { on: boolean }; __crowds?: { sim?: { fans?: Host } } }

const LIGHT = { indoor: 0, skyVis: 1, irradiance: [0.95, 0.85, 0.72] as [number, number, number] };
/**
 * The crowd system reads people from the listed rows. Its own copy of a group's spots only tells derived
 * onlookers to stay 25 m away, so that copy lies off the map and the crowd along the barrier remains.
 */
const TOKEN: CrowdSpot[] = [{ pos: { x: 1e6, y: 0, z: 1e6 }, heading: 0, pose: 'sit', seatHeight: 0.45 }];
/** Below this many people the crowd system keeps each one exactly where listed. */
const EXACT = 28;

const rowOf = (f: CrowdSpot): SpectatorRow => ({ points: [f.pos, f.pos], heading: f.heading, count: 1, pose: f.seatHeight ? 'sit' : 'stand', seatHeight: f.seatHeight });

export function seat(crowds: CrowdsService, id: string, list: Seating[], standing: CrowdSpot[]) {
  const W = globalThis as Globals;
  // A path of their own and no footprint, for the same reason.
  const area = (k: string, kind: Area['kind'], rows: SpectatorRow[], more: Partial<Area> = {}): Area => ({ id: `${id}-${k}`, kind, path: id, covered: false, footprint: [], rows, ...more });
  const plain = [...standing, ...list.flatMap((b) => b.fans)];
  let hs: CrowdHandle[] = [], mine = new Set<unknown>(), state = -1, host: Host | null = null, kit: unknown[] | null = null;
  const off = () => {
    for (const h of hs) h.release(); hs = [];
    if (host?.kit) host.kit = host.kit.filter((a) => !mine.has(a));
    host = null; kit = null; mine = new Set();
  };
  const update = () => {
    const fans = W.__crowds?.sim?.fans, listed = Array.isArray(fans?.kit), packed = listed && !!W.__stands?.on;
    const now = packed ? 2 : listed ? 1 : 0;
    if (now === state) {
      if (!host || fans!.kit === kit) return;
      kit = fans!.kit;
      if (kit!.some((a) => mine.has(a))) return;
    }
    off(); state = now;
    if (!listed) {
      const h = plain.length && crowds.place({ id: `${id}:fans`, owner: 'tracks', count: plain.length, style: 'spectator', fixedCount: true, spots: plain, inRaces: true, radius: 200, lighting: LIGHT });
      if (h) hs.push(h);
      return;
    }
    const add: [Area, number][] = [];
    if (packed) list.forEach((b, i) => add.push([area(`${i}`, 'stand', b.rows, { s0: b.s0, s1: b.s1, side: b.side, covered: b.covered }), 0.05]));
    const rest = packed ? standing : plain;
    for (let i = 0; i < rest.length; i += EXACT) add.push([area(`d${i}`, 'deck', rest.slice(i, i + EXACT).map(rowOf)), 1]);
    if (!add.length) return;
    host = fans!; mine = new Set(add.map(([a]) => a)); host.kit = kit = [...host.kit!, ...mine];
    // While the packed crowd draws the seats, the simulation holds only a token share of them.
    for (const [a, count] of add) {
      const h = crowds.place({ id: `tracks:${a.id}`, owner: 'tracks', count, style: 'spectator', inRaces: true, radius: 260, spots: TOKEN });
      if (h) hs.push(h);
    }
  };
  update();
  return { update, release: off, count: standing.length + list.reduce((n, b) => n + b.rows.reduce((m, r) => m + r.count, 0), 0) };
}
