// Fits city content to the world as loaded: blocked or off-road points move to the nearest clear spot.
import { headingFrom } from '../../../../core/math';
import type { TrackRuntime } from '../../../trackTypes';
import { MODES_TUNING } from '../tuning';
import type { CollectibleDef, EntryDef, ErrandDef, ObjectiveDef, FullContent, Spot, StartSpot } from './types';

const P = MODES_TUNING.roam.placement;

/** 'road' needs carriageway; 'lot' accepts any firm ground; 'any' also accepts decks and open ground. */
export type Footing = 'road' | 'lot' | 'any';

export interface Ground {
  /** Height of a clear drivable surface at (x, z) near height y, or null. */
  clear(x: number, z: number, y: number | undefined, on: Footing): number | null;
  /** A nearby lane centre to fall back on. */
  lane?(x: number, z: number, y: number | undefined, max: number): { x: number; y: number; z: number; heading: number } | null;
}

/** The parts of the roads service used here. */
interface RoadsLike {
  surfaceAt(x: number, z: number, y?: number): { y: number; kind: string; offroad: number } | null;
  groundHeight(x: number, z: number): number;
  laneGraph?: { nearest(x: number, z: number, o: { maxDist: number; y?: number; connectors: boolean; filter: (l: { restricted: boolean; grade: string }) => boolean }): { x: number; y: number; z: number; heading: number } | null };
}

export function cityGround(roads: RoadsLike, rt: Pick<TrackRuntime, 'wallAt'> & Partial<Pick<TrackRuntime, 'groundAt'>>): Ground {
  return {
    clear(x, z, y, on) {
      const hint = y ?? roads.groundHeight(x, z);
      if (on === 'any' && rt.groundAt) {
        const g = rt.groundAt({ x, y: hint, z }, 1.2);
        return !g || g.surface === 'water' || g.surface === 'void' || Math.abs(g.y - hint) > P.rise || rt.wallAt({ x, y: g.y + 0.3, z }, P.clearance) ? null : g.y;
      }
      const h = roads.surfaceAt(x, z, hint);
      if (!h) return null;
      if (on === 'road' ? h.kind !== 'road' && h.kind !== 'junction' : h.kind === 'water' || h.kind === 'footbridge' || h.offroad > 0.5) return null;
      if (Math.abs(h.y - hint) > P.rise) return null;
      const at = h.y;
      return rt.wallAt({ x, y: at + 0.3, z }, P.clearance) ? null : at;
    },
    lane: (x, z, y, max) => roads.laneGraph?.nearest(x, z, { maxDist: max, y, connectors: true, filter: (l) => !l.restricted && l.grade !== 'tunnel' }) ?? null,
  };
}

const RING = Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);

/** The spot itself when clear (height refreshed), else the nearest clear one, else null. */
export function settleSpot<T extends Spot>(g: Ground, s: T, on: Footing = 'road', max = P.reach): T | null {
  const here = g.clear(s.x, s.z, s.y, on);
  if (here !== null) return s.y === undefined || Math.abs(here - s.y) < 0.05 ? s : { ...s, y: here };
  const around = (cx: number, cz: number, y: number | undefined, lim: number): T | null => {
    for (let r = P.step; r <= lim; r += P.step) for (const [c, d] of RING) {
      const x = cx + c * r, z = cz + d * r, h = g.clear(x, z, y, on);
      if (h !== null) return { ...s, x, z, ...(s.y === undefined ? {} : { y: h }) };
    }
    return null;
  };
  const near = around(s.x, s.z, s.y, max);
  if (near || on !== 'road') return near;
  const l = g.lane?.(s.x, s.z, s.y, P.laneReach);
  if (!l) return null;
  const h = g.clear(l.x, l.z, l.y, on);
  return h !== null ? { ...s, x: l.x, z: l.z, ...(s.y === undefined ? {} : { y: h }) } : around(l.x, l.z, l.y, 8);
}

export const footingOf = (o: ObjectiveDef): Footing => ((o.type === 'stunts' && !o.line) || (o.type === 'claim' && !o.driver) ? 'lot' : 'road');
export const cardFooting = (c: CollectibleDef): Footing => (c.place === 'hidden' || c.place === 'deck' ? 'any' : 'road');

/** Points of an errand that must be drivable. A stunt area's centre is exempt. */
export function footingSpots(e: ErrandDef): Spot[] {
  const o = e.objective;
  switch (o.type) {
    case 'reach': return [e.start, o.goal];
    case 'gates': return [e.start, ...o.gates];
    case 'collect': return [e.start, ...o.points];
    case 'chase': case 'shadow': return [e.start, ...o.path];
    case 'claim': return [e.start, ...o.zones];
    case 'stunts': return [e.start];
    default: { const x: never = o; return x; }
  }
}

const moved = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** The errand fitted to the ground, or null when too much of it is unusable. */
export function settleErrand(g: Ground, e: ErrandDef): ErrandDef | null {
  const o = e.objective, on = footingOf(o);
  let start = settleSpot<StartSpot>(g, e.start, on);
  if (!start) return null;
  let changed = start !== e.start;
  const one = (s: Spot) => { const q = settleSpot(g, s, on); if (q !== s) changed = true; return q; };
  /** Keep the usable points; give up past a share lost. */
  const some = (pts: Spot[]) => {
    const keep: number[] = [], out: Spot[] = [];
    pts.forEach((p, i) => { const q = one(p); if (q) { keep.push(i); out.push(q); } });
    return out.length && pts.length - out.length <= pts.length * P.maxLost ? { keep, out } : null;
  };
  const share = (n: number | undefined, kept: number, all: number) => (n === undefined || kept === all ? n : Math.max(1, Math.min(kept, Math.round((n * kept) / all))));
  let next: ObjectiveDef = o, first: Spot | undefined;
  switch (o.type) {
    case 'reach': { const goal = one(o.goal); if (!goal) return null; next = { ...o, goal }; first = goal; break; }
    case 'gates': { const k = some(o.gates); if (!k) return null; next = { ...o, gates: k.out }; first = k.out[0]; break; }
    case 'collect': { const k = some(o.points); if (!k) return null; next = { ...o, points: k.out, ...(o.count === undefined ? {} : { count: share(o.count, k.out.length, o.points.length) }) }; first = k.out[0]; break; }
    case 'claim': { const k = some(o.zones); if (!k || (o.driver && k.out.length < o.zones.length)) return null; next = { ...o, zones: k.out, ...(o.count === undefined ? {} : { count: share(o.count, k.out.length, o.zones.length) }) }; first = k.out[0]; break; }
    case 'chase': {
      const k = some(o.path); if (!k || k.out.length < 2) return null;
      next = { ...o, path: k.out, ...(o.profile ? { profile: k.keep.map((i) => o.profile![i]) } : {}) }; first = k.out[1]; break;
    }
    case 'shadow': { const k = some(o.path); if (!k || k.out.length < 2) return null; next = { ...o, path: k.out }; first = k.out[1]; break; }
    case 'stunts': break;
    default: { const x: never = o; return x; }
  }
  if (!changed) return e;
  if (first && start.heading !== undefined && moved(start, e.start) > 3) start = { ...start, heading: headingFrom(first.x - start.x, first.z - start.z) };
  return { ...e, start, objective: next };
}

export interface Settled { content: FullContent; repaired: string[]; dropped: string[] }

/** Fit the chosen content. `pick` selects what to check; everything else passes through. */
export function settleContent(g: Ground, c: FullContent, pick: (item: object) => boolean = () => true): Settled {
  const repaired: string[] = [], dropped: string[] = [];
  const run = <T extends object>(xs: T[], id: (x: T) => string, f: (x: T) => T | null) => xs.flatMap((x) => {
    if (!pick(x)) return [x];
    const y = f(x);
    if (!y) { dropped.push(id(x)); return []; }
    if (y !== x) repaired.push(id(x));
    return [y];
  });
  const entry = (e: EntryDef): EntryDef | null => {
    const at = settleSpot(g, e);
    if (!at) return null;
    if (!e.exit) return at;
    const exit = settleSpot(g, e.exit);
    return exit === e.exit ? at : { ...at, exit: exit ?? undefined };
  };
  return {
    content: { ...c, errands: run(c.errands, (e) => e.id, (e) => settleErrand(g, e)), collectibles: run<CollectibleDef>(c.collectibles, (k) => k.id, (k) => settleSpot(g, k, cardFooting(k))), entries: run(c.entries, (e) => e.trackId, entry),
      ...(c.rivals ? { rivals: run(c.rivals, (v) => v.id, (v) => { const duel = settleErrand(g, v.duel), again = v.rematch && settleErrand(g, v.rematch); return !duel ? null : duel === v.duel && again === v.rematch ? v : { ...v, duel, ...(v.rematch ? { rematch: again ?? undefined } : {}) }; }) } : {}) },
    repaired, dropped,
  };
}
