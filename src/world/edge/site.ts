// What placement needs to know about the surroundings.
import type { Rect2 } from '../../core/geo';
import type { WorldShared } from '../../sim/world';

export interface Way { pts: ArrayLike<number>; width: number; kind?: string; grade?: string; inBuilding?: boolean }

/** One walkable surface at a point. */
export interface Floor {
  y: number;
  /** A deck or embankment standing clear of the ground beneath. */
  raised: boolean;
  /** Clear height up to the underside of the next deck. */
  room: number;
}

export interface Site {
  /** Height of the surface nearest `hint`. */
  ground(x: number, z: number, hint: number): number;
  /** The surface nearest `hint` with its surroundings, or null where nothing can stand. */
  floor?(x: number, z: number, hint: number): Floor | null;
  /** Water level, or null on land. */
  water(x: number, z: number): number | null;
  /** True inside a building or landmark. */
  solid(x: number, y: number, z: number): boolean;
  /** True where street furniture, a signal pole or a tree trunk stands. */
  cluttered?(x: number, y: number, z: number, r: number): boolean;
  /** Surface class, e.g. 'grass', 'road'. */
  surface(x: number, z: number): string | null;
  /** Direction of the road at a point. */
  roadDir?(x: number, y: number, z: number): { x: number; z: number; kind: string; grade: string } | null;
  roads?(r: Rect2): readonly Way[];
  walks?(r: Rect2): readonly Way[];
  /** Fixed treatment and mural for a stretch, for previews. */
  style?(x: number, z: number): { kind: string; mural?: number; tint?: number } | null;
}

export const flatSite = (y = 0): Site => ({ ground: () => y, water: () => null, solid: () => false, surface: () => null });

export const floorAt = (s: Site, x: number, z: number, hint: number): Floor | null =>
  s.floor ? s.floor(x, z, hint) : { y: s.ground(x, z, hint), raised: false, room: Infinity };

/** The loaded city. Missing services fall back to bare terrain. */
export function citySite(w: WorldShared): Site {
  const r = w.services.get('roads'), b = w.services.get('buildings'), geo = w.services.get('geo');
  const has = (k: string) => typeof r?.[k] === 'function';
  const hit: any = {};
  const marks = [...w.colliders].filter((c) => c.wallAt && c.id.startsWith('landmark:'));
  const at = { x: 0, y: 0, z: 0 };
  const props = [...w.colliders].filter((c) => c.wallAt && (c.id === 'roads' || c.id === 'vegetation-trunks'));
  const ground = has('groundHeight') ? (x: number, z: number) => r.groundHeight(x, z) as number : (x: number, z: number) => w.groundHeight(x, z);
  const depth: number = r?.data?.meta?.deckDepth ?? 1.2, layered = has('surfaceAt') && has('levelsAt');
  const floor = (x: number, z: number, hint: number): Floor | null => {
    const g = ground(x, z), h = r.surfaceAt(x, z, hint, hit);
    if (!h) return { y: g, raised: false, room: Infinity };
    if (h.kind === 'water') return null;
    const y: number = h.y, grade: string = h.grade, kind: string = h.kind;
    // A tunnel mouth carries nothing, and neither does a cutting seen from the ground above it.
    if (y < g - 0.5 && (grade === 'tunnel' || (grade === 'trench' && hint - y > 1.5))) return grade === 'tunnel' && hint - y > 3 ? bridge(x, z, g) : null;
    const levels = r.levelsAt(x, z) as number[];
    let room = Infinity;
    for (const l of levels) if (l > y + 1.5) room = Math.min(room, l - depth - y);
    // Only a surface with another beneath it, or over water, is a deck.
    const up = grade === 'elevated' || grade === 'ramp' || kind === 'footbridge';
    const raised = up && (levels[levels.length - 1] < y - 0.6 || !!r.isWater?.(x, z));
    return { y, raised, room };
  };
  // Close pinhole seams in the ground over a tunnel.
  const bridge = (x: number, z: number, g: number): Floor | null => {
    const at = (dx: number, dz: number) => { const h = r.surfaceAt(x + dx, z + dz, g, hit); return h && h.grade !== 'tunnel' && Math.abs(h.y - g) < 0.6 ? (h.y as number) : null; };
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const a = at(dx, dz), b = a === null ? null : at(-dx, -dz);
      if (a !== null && b !== null) return { y: (a + b) / 2, raised: false, room: Infinity };
    }
    return null;
  };
  return {
    floor: layered ? floor : undefined,
    ground(x, z, hint) {
      if (layered) return floor(x, z, hint)?.y ?? ground(x, z);
      const g = ground(x, z);
      if (Math.abs(g - hint) > 1.5 && has('deckHeight')) { const d = r.deckHeight(x, z, hint); if (d !== null && Math.abs(d - hint) < 1.5) return d; }
      return g;
    },
    water(x, z) {
      if (!has('isWater') || !r.isWater(x, z)) return null;
      const h = r.surfaceAt(x, z, undefined, hit);
      return h?.kind === 'water' ? h.y : geo?.waterY ?? 1;
    },
    solid(x, y, z) {
      if (typeof b?.buildingAt === 'function') { const q = b.buildingAt(x, z, y + 1); if (q && !q.excluded) return true; }
      at.x = x; at.y = y + 1; at.z = z;
      for (const c of marks) if (c.wallAt!(at, 0.5)) return true;
      return false;
    },
    cluttered(x, y, z, rad) {
      at.x = x; at.y = y; at.z = z;
      for (const c of props) { const h = c.wallAt!(at, Math.min(rad, 1.8)); if (h && h.kind !== 'parapet' && h.kind !== 'trench' && h.kind !== 'tunnel') return true; }
      return false;
    },
    surface: (x, z) => (has('surfaceKind') ? r.surfaceKind(x, z, ground(x, z)) : null),
    roadDir: has('nearestEdge') ? (x, y, z) => {
      const e = r.nearestEdge(x, z, { y, maxDist: 25 });
      return e ? { x: -Math.sin(e.heading), z: -Math.cos(e.heading), kind: e.edge.kind, grade: e.edge.grade } : null;
    } : undefined,
    roads: has('edgesIn') ? (q) => r.edgesIn(q) : undefined,
    walks: has('walksIn') ? (q) => r.walksIn(q) : undefined,
  };
}
