/**
 * Fits the street entrance to whatever shopfronts the city currently builds along Sago Lane.
 * The hall nearly fills the podium, so its frame stays put and the doorway and lobby move to meet the facade.
 */
import type { Frontage } from '../../../buildings/api';
import { lx, lz, SITE } from './site';

export type Span = [number, number];

/** A city shopfront in the local frame. */
export interface Bay {
  id: string | null;
  /** Extent of the opening along x. */
  o0: number; o1: number;
  /** The city's door, which glazed fronts frame with fixed jambs and a transom. */
  d0: number; d1: number; dh: number;
  z: number; top: number; head: number; depth: number; floorY: number; openable: boolean;
}

export interface Front {
  bay: Bay;
  /** Threshold depth and clear height of the doorway. */
  z: number; top: number;
  /** Walkable gaps, ascending in x. */
  gaps: Span[];
  /** Outer extent of the portal including its columns, and the centre of the main gap. */
  x0: number; x1: number; cx: number;
  /** Lobby walls. */
  v0: number; v1: number;
  /** Passage behind the neighbouring rooms, from `link` inward, joining the lobby to the full width of the core. */
  l0: number; l1: number; link: number;
  /** Parts of opened bays closed off with a panel. */
  fill: Span[];
  /** Stand-in eateries replacing city rooms that would reach into the market. */
  rooms: { x0: number; x1: number; z1: number }[];
  /** Other frontages to clear. */
  clear: string[];
}

/** Half width of the floor in front of the stairs and escalators. */
export const CORE_HALF = 3.25;
/** Where the lobby meets the market, and how far back a widened east wing reaches. */
export const LOBBY_END = 3.6, WING_END = 5.4;
/** Thickness of the front wall. */
export const WALL = 0.75;
const REACH: Span = [-12, 9], DEPTH: Span = [-3.4, 1.0], MARKET_X1 = 9;
const WIDE = 10, JAMB = 0.17, COL = 0.45;

function toBay(f: Frontage): Bay | null {
  const d = f.doors[0];
  // Only fronts facing the same way as the hall.
  if (!d || Math.cos(f.heading - SITE.heading) < 0.995) return null;
  const X = (s: number) => lx(f.a[0] + f.t[0] * s - f.normal[0] * f.recess, f.a[2] + f.t[1] * s - f.normal[1] * f.recess);
  const span = (a: number, b: number): Span => { const p = X(a), q = X(b); return p < q ? [p, q] : [q, p]; };
  const [o0, o1] = span(f.opening.from, f.opening.to), [d0, d1] = span(d.along - d.width / 2, d.along + d.width / 2);
  const z = lz(d.position[0], d.position[2]);
  return { id: f.id, o0, o1, d0, d1, dh: d.height, z: Math.abs(z) < 0.01 ? 0 : z, top: f.opening.top, head: f.sign.top + 0.1, depth: f.maxDepth, floorY: f.floorY, openable: f.openable };
}

interface Pick { bay: Bay; gaps: Span[]; x0: number; x1: number; top: number; cost: number }

/** Open as much of a bay as possible, leaving piers wherever the city may keep a fixed door frame. */
function choose(b: Bay): Pick | null {
  const top = Math.min(3.1, b.dh - 0.1);
  let x0 = Math.max(b.o0, REACH[0]), x1 = Math.min(b.o1, REACH[1]);
  if (x1 - x0 > WIDE) { x0 = Math.max(x0, Math.min(x1 - WIDE, -WIDE / 2)); x1 = x0 + WIDE; }
  // The lobby behind must meet the market floor over a usable width.
  if (top < 2.05 || Math.min(x1, MARKET_X1) - Math.max(x0, -CORE_HALF) < 2.5) return null;
  const col = x1 - x0 > 4 ? COL : 0.2;
  const cuts = [b.d0, b.d1].filter((c) => c > b.o0 + 0.3 && c < b.o1 - 0.3 && c > x0 - JAMB && c < x1 + JAMB);
  const edges = [x0 + col - JAMB, ...cuts, x1 - col + JAMB], gaps: Span[] = [];
  for (let i = 1; i < edges.length; i++) if (edges[i] - edges[i - 1] - JAMB * 2 >= 1.1) gaps.push([edges[i - 1] + JAMB, edges[i] - JAMB]);
  if (!gaps.length) return null;
  const open = gaps.reduce((s, [a, e]) => s + e - a, 0);
  return { bay: b, gaps, x0, x1, top, cost: Math.abs((x0 + x1) / 2) - open * 0.5 };
}

function arrange(p: Pick, others: Bay[]): Front {
  const { bay, gaps, x0, x1, top } = p, z = bay.z;
  const mid = (g: Span) => (g[0] + g[1]) / 2;
  const main = gaps.reduce((m, g) => (Math.abs(mid(g)) < Math.abs(mid(m)) ? g : m));
  const v0 = gaps[0][0], v1 = gaps[gaps.length - 1][1];
  const fill: Span[] = [], rooms: Front['rooms'] = [], clear: string[] = [];
  const l0 = Math.min(v0, -CORE_HALF), l1 = Math.max(v1, CORE_HALF), link = Math.max(z + 2.0, LOBBY_END - 1.6);
  const close = (a: number, e: number) => {
    const z1 = Math.min(z + 3.4, (e > l0 - 0.2 && a < l1 + 0.2 ? link : LOBBY_END) - 0.2);
    if (e - a >= 2.8) rooms.push({ x0: a, x1: e, z1 }); else if (e - a > 0.02) fill.push([a, e]);
  };
  close(bay.o0, x0); close(x1, bay.o1);
  for (const o of others) {
    if (o === bay || !o.openable || Math.abs(o.z - z) > 0.5) continue;
    if (o.o1 < -CORE_HALF - 0.6 || o.o0 > MARKET_X1 + 0.3 || o.z + o.depth < LOBBY_END - 0.5) continue;
    if (o.id) clear.push(o.id);
    close(o.o0, o.o1);
  }
  return { bay, z, top, gaps, x0, x1, cx: mid(main), v0, v1, l0, l1, link, fill, rooms, clear };
}
/** The entrance for the given frontages, or null when none can serve. */
export function fitFront(list: readonly Frontage[]): Front | null {
  const bays = list.map(toBay).filter((b): b is Bay => !!b);
  let best: Pick | null = null;
  for (const b of bays) {
    if (!b.openable || b.z < DEPTH[0] || b.z > DEPTH[1]) continue;
    const p = choose(b);
    if (p && (!best || p.cost < best.cost)) best = p;
  }
  return best && arrange(best, bays);
}

/** Layout used when the city has no buildings loaded. */
export function fallbackFront(): Front {
  const bay = (c: number): Bay => ({ id: null, o0: c - 3.29, o1: c + 3.29, d0: c - 3.29, d1: c + 3.29, dh: 3.2, z: 0, top: 3.4, head: 4.45, depth: 10, floorY: SITE.y, openable: true });
  const b = bay(0);
  return arrange({ bay: b, gaps: [[-2.75, 2.75]], x0: -3.29, x1: 3.29, top: 3.1, cost: 0 }, [b, bay(7.27)]);
}
