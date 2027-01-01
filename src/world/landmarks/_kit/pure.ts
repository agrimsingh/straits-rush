// Pure landmark data. No three.js or DOM imports: this file is safe for the sim and Node tools.
// All coordinates inside LandmarkMeta are in the landmark's local frame unless noted.
// Use toWorldMeta() to obtain the same data in world coordinates.

import { bearingToHeading } from '../../../core/geo';

/** [x, z] in metres. */
export type Vec2 = readonly [number, number];
/** [x, y, z] in metres. */
export type Vec3 = readonly [number, number, number];
/** Open polygon ring in the x/z plane (first vertex not repeated). Any winding. */
export type Ring = readonly Vec2[];

export type Tier = 'hero' | 'major' | 'standard';
export type Lod = 0 | 1 | 2;

export interface LodBudget { tris: number; drawCalls: number; buildMs: number }
export const BUDGETS: Record<Tier, readonly [LodBudget, LodBudget, LodBudget]> = {
  hero: [{ tris: 300_000, drawCalls: 10, buildMs: 400 }, { tris: 60_000, drawCalls: 5, buildMs: 150 }, { tris: 6_000, drawCalls: 2, buildMs: 60 }],
  major: [{ tris: 150_000, drawCalls: 8, buildMs: 200 }, { tris: 30_000, drawCalls: 4, buildMs: 100 }, { tris: 4_000, drawCalls: 2, buildMs: 40 }],
  standard: [{ tris: 80_000, drawCalls: 6, buildMs: 150 }, { tris: 16_000, drawCalls: 3, buildMs: 80 }, { tris: 2_000, drawCalls: 2, buildMs: 30 }],
};

/** Raised allowances for landmarks rebuilt to the fidelity bar. */
export const FIDELITY_BUDGETS: Record<string, readonly [LodBudget, LodBudget, LodBudget]> = {
  fullerton: [{ tris: 450_000, drawCalls: 24, buildMs: 1500 }, { tris: 80_000, drawCalls: 10, buildMs: 600 }, { tris: 10_000, drawCalls: 5, buildMs: 200 }],
};
export const FIDELITY_TIERS: Record<Tier, readonly [LodBudget, LodBudget, LodBudget]> = {
  hero: [{ tris: 600_000, drawCalls: 12, buildMs: 1500 }, { tris: 80_000, drawCalls: 6, buildMs: 500 }, { tris: 8_000, drawCalls: 3, buildMs: 150 }],
  major: [{ tris: 300_000, drawCalls: 10, buildMs: 1000 }, { tris: 40_000, drawCalls: 5, buildMs: 350 }, { tris: 5_000, drawCalls: 3, buildMs: 100 }],
  standard: [{ tris: 160_000, drawCalls: 8, buildMs: 700 }, { tris: 20_000, drawCalls: 4, buildMs: 250 }, { tris: 2_500, drawCalls: 2, buildMs: 80 }],
};
const FIDELITY_DISTANCES: Record<Tier, readonly [number, number]> = { hero: [250, 1200], major: [200, 850], standard: [150, 680] };
type Budgeted = { id: string; tier: Tier; fidelity?: boolean; lodDistances?: readonly [number, number] };
export const isFidelity = (m: Budgeted) => !!m.fidelity || m.id in FIDELITY_BUDGETS;
/** Graphics quality tier a landmark is built for. */
export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
/** Tiers that may carry extra detail. */
export type DetailTier = 'high' | 'ultra';
export const QUALITY_TIERS: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];
export const tierLevel = (t: QualityTier) => QUALITY_TIERS.indexOf(t);
export const asQualityTier = (t: string | null | undefined): QualityTier | undefined => (QUALITY_TIERS.includes(t as QualityTier) ? (t as QualityTier) : undefined);
/** Multiplier on LOD0 budgets per quality tier. */
export const TIER_SCALE: Record<QualityTier, number> = { low: 1, medium: 1, high: 1.5, ultra: 2 };
export function budgetFor(m: Budgeted, tier: QualityTier = 'medium'): readonly [LodBudget, LodBudget, LodBudget] {
  const base = FIDELITY_BUDGETS[m.id] ?? (m.fidelity ? FIDELITY_TIERS : BUDGETS)[m.tier], k = TIER_SCALE[tier] ?? 1;
  if (k === 1) return base;
  const b = base[0];
  return [{ tris: Math.round(b.tris * k), drawCalls: Math.ceil(b.drawCalls * k), buildMs: Math.round(b.buildMs * k) }, base[1], base[2]];
}
export const lodDistancesFor = (m: Budgeted) => m.lodDistances ?? (m.fidelity ? FIDELITY_DISTANCES : LOD_DISTANCES)[m.tier];

/** Default LOD switch distances in metres, measured from the camera to the bounding sphere surface. */
export const LOD_DISTANCES: Record<Tier, readonly [number, number]> = {
  hero: [450, 1400],
  major: [300, 1000],
  standard: [220, 800],
};

interface ColliderBase {
  /** Bottom and top heights. */
  y0: number;
  y1: number;
  /** 'solid' (default) blocks everything; 'camera' only pushes the camera; 'soft' is decorative and ignored by karts. */
  kind?: 'solid' | 'camera' | 'soft';
  /** Whether the top counts as ground in free roam. Default true. */
  roof?: boolean;
  tag?: string;
  /** Door plug: this collider is disabled while `setInteriorOpen(id, gate, true)` is active. */
  gate?: string;
}
export type Collider =
  | (ColliderBase & { shape: 'prism'; ring: Ring })
  /** Box centred at (x, z) with full size w (local x) and d (local z), rotated by rotY radians. */
  | (ColliderBase & { shape: 'box'; x: number; z: number; w: number; d: number; rotY?: number })
  | (ColliderBase & { shape: 'cylinder'; x: number; z: number; r: number });

export type SurfaceMaterial = 'asphalt' | 'concrete' | 'stone' | 'tile' | 'wood' | 'metal' | 'grass' | 'sand' | 'water';
/** A flat or sloped drivable/walkable deck. For a sloped deck give `slope`: y rises linearly from y at `from` to y1 at `to`. */
export interface DeckSurface {
  id: string;
  ring: Ring;
  y: number;
  slope?: { from: Vec2; to: Vec2; y1: number };
  material: SurfaceMaterial;
  /** Thickness below the top for underside checks. Default 1. */
  thickness?: number;
  /** Optional curved centreline; when set the height follows it across `width` metres. Build with stripDeck(). */
  strip?: { points: readonly Vec3[]; width: number };
  /** true makes the slab's sides block movement (flat decks only). */
  solidSides?: boolean;
}

export type PathKind = 'drive' | 'shortcut' | 'interior' | 'launch' | 'glide' | 'rail' | 'wallride' | 'walk';
/** A suggested corridor. Points run in travel direction at surface height (for glide: the flight line). */
export interface LandmarkPath {
  id: string;
  kind: PathKind;
  points: readonly Vec3[];
  /** Clear width in metres. */
  width: number;
  /** Clear headroom in metres above the points. */
  clearance: number;
  bidirectional?: boolean;
  note?: string;
}

export type AnchorKind = 'poi' | 'crowd' | 'viewpoint' | 'entrance' | 'spawn' | 'light' | 'launch' | 'landing' | 'collectible' | 'ride' | 'audio';
export interface Anchor {
  id: string;
  kind: AnchorKind;
  pos: Vec3;
  /** Facing, radians, same convention as heading (0 faces -Z, CCW positive). */
  heading?: number;
  radius?: number;
  /** Suggested number of people for crowd anchors, or absolute point-light intensity for lights (omit for the preset default: 10–40, flood 500). */
  amount?: number;
  color?: number;
  /** For 'light' anchors: preset understood by the renderer. Keep to a handful per landmark. */
  light?: 'street' | 'arcade' | 'window' | 'shop' | 'flood' | 'neon' | 'interior';
  note?: string;
}

export interface Exclusion {
  ring: Ring;
  /** What other generators must skip inside the ring. Default ['buildings', 'vegetation', 'props']. */
  layers?: readonly ('buildings' | 'vegetation' | 'props' | 'ground' | 'roads' | 'water' | 'traffic' | 'crowds' | (string & {}))[];
  /** Optional height range (local y). */
  y0?: number; y1?: number;
}

/** A volume available for an explorable interior. */
export interface InteriorVolume {
  id: string;
  /** Usable floor outline, inside the exterior shell. */
  ring: Ring;
  floorY: number;
  topY: number;
  /** Ids of entrance anchors leading in. */
  entrances?: readonly string[];
  note?: string;
}

/** Fixture for the shared light shows. */
export interface ShowFixture { show: 'bay' | 'supertrees'; kind: 'beam' | 'fountain' | 'mist' | 'projection'; pos: Vec3; heading?: number; /** radians above horizontal */ pitch?: number }

export interface Source { title: string; url?: string; license?: string; note?: string }

export interface LandmarkMeta {
  id: string;
  name: string;
  district: 'marina-bay' | 'gardens-by-the-bay' | 'cbd' | 'civic-district' | 'singapore-river' | 'chinatown' | 'tanjong-pagar' | (string & {});
  tier: Tier;
  /** World position of the local origin. y is the ground level at the site. */
  origin: Vec3;
  /** Rotation of the local frame about +Y in radians (three.js rotation.y). Default 0. */
  rotationY?: number;
  /** Bounding sphere in local coords enclosing all geometry. */
  bounds: { center: Vec3; radius: number };
  /** Height of the highest point above local y=0. */
  height: number;
  /** [lod0→1, lod1→2] distances in metres. */
  lodDistances?: readonly [number, number];
  /** Opt in to the raised fidelity budgets and nearer LOD0. */
  fidelity?: boolean;
  /** Geo ids (w123, r123, n123) of buildings/bridges/features this landmark replaces. */
  replaces: readonly string[];
  exclusion: readonly Exclusion[];
  colliders: readonly Collider[];
  surfaces?: readonly DeckSurface[];
  paths?: readonly LandmarkPath[];
  anchors?: readonly Anchor[];
  /** Footprints of interior or covered volumes, sheltered from rain. */
  shelters?: readonly { ring: Ring; top: number }[];
  /** Named camera poses in WORLD coords (unlike the rest); `fov` is vertical degrees. The first is the default. */
  views?: Record<string, MetaView>;
  interiors?: readonly InteriorVolume[];
  show?: readonly ShowFixture[];
  sources: readonly Source[];
  /** One-line notes on what is approximated, for the final accuracy report. */
  approximations?: readonly string[];
}

export const DEFAULT_EXCLUDES = ['buildings', 'vegetation', 'props'];

/** Views are world-space camera poses exposed to the game as ?view=<id>:<name>. */
export interface MetaView { pos: Vec3; target: Vec3; fov?: number }



/** Heading that faces compass bearing `deg` (clockwise from north). */
export const headingFromBearing = bearingToHeading;

type Frame = Pick<LandmarkMeta, 'origin' | 'rotationY'>;

export function toWorld(f: Frame, p: Vec3): [number, number, number] {
  const r = f.rotationY ?? 0, c = Math.cos(r), s = Math.sin(r);
  return [f.origin[0] + p[0] * c + p[2] * s, f.origin[1] + p[1], f.origin[2] - p[0] * s + p[2] * c];
}
export function toLocal(f: Frame, p: Vec3): [number, number, number] {
  const r = f.rotationY ?? 0, c = Math.cos(r), s = Math.sin(r);
  const x = p[0] - f.origin[0], z = p[2] - f.origin[2];
  return [x * c - z * s, p[1] - f.origin[1], x * s + z * c];
}
export function toWorld2(f: Frame, p: Vec2): [number, number] {
  const w = toWorld(f, [p[0], 0, p[1]]);
  return [w[0], w[2]];
}
export function toLocal2(f: Frame, p: Vec2): [number, number] {
  const l = toLocal(f, [p[0], 0, p[1]]);
  return [l[0], l[2]];
}
/** Convert a world-space ring (e.g. an OSM footprint) into the local frame. */
export const ringToLocal = (f: Frame, ring: Ring): [number, number][] => ring.map((p) => toLocal2(f, p));
export const ringRect = (cx: number, cz: number, w: number, d: number, rotY = 0): [number, number][] => {
  const f: Frame = { origin: [cx, 0, cz], rotationY: rotY };
  return ([[-w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2]] as Vec2[]).map((p) => toWorld2(f, p));
};
export const headingToWorld = (f: Frame, h = 0) => {
  const a = h + (f.rotationY ?? 0);
  return Math.atan2(Math.sin(a), Math.cos(a));
};

/** World-space copy of the gameplay data. */
export interface WorldLandmarkMeta {
  id: string; name: string; district: string; tier: Tier;
  origin: Vec3; rotationY: number;
  bounds: { center: Vec3; radius: number };
  topY: number;
  replaces: readonly string[];
  exclusion: Exclusion[];
  colliders: Collider[];
  surfaces: DeckSurface[];
  paths: LandmarkPath[];
  anchors: Anchor[];
  shelters: { ring: Ring; top: number }[];
  interiors: InteriorVolume[];
  show: ShowFixture[];
}

export function toWorldMeta(m: LandmarkMeta): WorldLandmarkMeta {
  const oy = m.origin[1];
  const ring = (r: Ring) => r.map((p) => toWorld2(m, p));
  return {
    id: m.id, name: m.name, district: m.district, tier: m.tier,
    origin: m.origin, rotationY: m.rotationY ?? 0,
    bounds: { center: toWorld(m, m.bounds.center), radius: m.bounds.radius },
    topY: oy + m.height,
    replaces: m.replaces,
    exclusion: m.exclusion.map((e) => ({ ring: ring(e.ring), layers: e.layers ?? DEFAULT_EXCLUDES, y0: e.y0 === undefined ? undefined : e.y0 + oy, y1: e.y1 === undefined ? undefined : e.y1 + oy })),
    colliders: m.colliders.map((c): Collider => {
      const ys = { y0: c.y0 + oy, y1: c.y1 + oy, kind: c.kind ?? 'solid' };
      if (c.shape === 'prism') return { ...c, ...ys, ring: ring(c.ring) };
      const [x, z] = toWorld2(m, [c.x, c.z]);
      return c.shape === 'box' ? { ...c, ...ys, x, z, rotY: (c.rotY ?? 0) + (m.rotationY ?? 0) } : { ...c, ...ys, x, z };
    }),
    surfaces: (m.surfaces ?? []).map((s) => ({
      ...s, strip: s.strip && { width: s.strip.width, points: s.strip.points.map((q) => toWorld(m, q)) }, ring: ring(s.ring), y: s.y + oy, thickness: s.thickness ?? 1,
      slope: s.slope && { from: toWorld2(m, s.slope.from), to: toWorld2(m, s.slope.to), y1: s.slope.y1 + oy },
    })),
    paths: (m.paths ?? []).map((p) => ({ ...p, points: p.points.map((q) => toWorld(m, q)) })),
    anchors: (m.anchors ?? []).map((a) => ({ ...a, pos: toWorld(m, a.pos), heading: headingToWorld(m, a.heading) })),
    show: (m.show ?? []).map((f) => ({ ...f, pos: toWorld(m, f.pos), heading: headingToWorld(m, f.heading) })),
    interiors: (m.interiors ?? []).map((i) => ({ ...i, ring: ring(i.ring), floorY: i.floorY + oy, topY: i.topY + oy })),
    shelters: (m.shelters ?? []).map((s) => ({ ring: ring(s.ring), top: s.top + oy })),
  };
}

// ---------- 2D helpers ----------
/** Signed area; positive when the ring runs counter-clockwise seen from above. */
export function ringArea(r: Ring): number {
  let a = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return -a / 2;
}
export function ringCCW(r: Ring): Vec2[] {
  const out = r.slice();
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  return ringArea(out) < 0 ? out.reverse() : out;
}
export function ringCentroid(r: Ring): [number, number] {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0, n = r.length; i < n; i++) {
    const p = r[i], q = r[(i + 1) % n];
    const k = p[0] * q[1] - q[0] * p[1];
    a += k; cx += (p[0] + q[0]) * k; cz += (p[1] + q[1]) * k;
  }
  if (Math.abs(a) < 1e-9) return [r[0][0], r[0][1]];
  return [cx / (3 * a), cz / (3 * a)];
}
export function pointInRing(x: number, z: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** Offset a ring outward by d metres (negative shrinks), using mitred joins. */
export function offsetRing(ring: Ring, d: number): [number, number][] {
  const r = ringCCW(ring), n = r.length;
  const nrm = (i: number): [number, number] => {
    const p = r[(i + n) % n], q = r[(i + 1 + n) % n];
    const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  };
  return r.map((p, i) => {
    const a = nrm(i - 1), b = nrm(i);
    let mx = a[0] + b[0], mz = a[1] + b[1];
    const l = Math.hypot(mx, mz) || 1;
    mx /= l; mz /= l;
    const k = d / Math.max(0.35, mx * a[0] + mz * a[1]);
    return [p[0] + mx * k, p[1] + mz * k];
  });
}
/** Minimum-area oriented rectangle around a ring. rotY aligns local x with the long side. */
export function orientedBox(ring: Ring): { cx: number; cz: number; w: number; d: number; rotY: number } {
  let best = { cx: 0, cz: 0, w: 0, d: 0, rotY: 0 }, bestA = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5 && ring.length > 4) continue;
    const rotY = -Math.atan2(q[1] - p[1], q[0] - p[0]);
    const f: Frame = { origin: [0, 0, 0], rotationY: rotY };
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const v of ring) {
      const [x, z] = toLocal2(f, v);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const A = (x1 - x0) * (z1 - z0);
    if (A < bestA - 1e-6) {
      bestA = A;
      const [cx, cz] = toWorld2(f, [(x0 + x1) / 2, (z0 + z1) / 2]);
      const w = x1 - x0, d = z1 - z0;
      best = w >= d ? { cx, cz, w, d, rotY } : { cx, cz, w: d, d: w, rotY: rotY + Math.PI / 2 };
    }
  }
  return best;
}
/** Deck height at (x, z), in the same frame as the deck. */
export function deckHeight(s: DeckSurface, x: number, z: number): number {
  if (s.strip) return stripSample(s.strip.points, x, z).y;
  if (!s.slope) return s.y;
  const { from, to, y1 } = s.slope;
  const dx = to[0] - from[0], dz = to[1] - from[1];
  const t = Math.min(1, Math.max(0, ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz || 1)));
  return s.y + (y1 - s.y) * t;
}

export function stripSample(pts: readonly Vec3[], x: number, z: number, out = { y: 0, d: 0, i: 0 }) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    const d = (a[0] + dx * t - x) ** 2 + (a[2] + dz * t - z) ** 2;
    if (d < best) { best = d; out.y = a[1] + (b[1] - a[1]) * t; out.i = i; }
  }
  out.d = Math.sqrt(best);
  return out;
}
/** One deck following a curved, sloped centreline. */
export const stripDeck = (id: string, points: readonly Vec3[], width: number, material: SurfaceMaterial, thickness = 1): DeckSurface =>
  ({ id, ring: ribbonRing(points.map((p) => [p[0], p[2]] as Vec2), width), y: points[0][1], material, thickness, strip: { points, width } });

/** Deterministic PRNG returning [0, 1). */
export function rng(seed: number | string): () => number {
  let a = typeof seed === 'number' ? seed >>> 0 : [...seed].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Outline of a constant-width strip centred on a polyline. */
export function ribbonRing(pts: readonly Vec2[], width: number): [number, number][] {
  const L: [number, number][] = [], R: [number, number][] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, h = width / 2 / l;
    L.push([p[0] + dz * h, p[1] - dx * h]); R.push([p[0] - dz * h, p[1] + dx * h]);
  });
  return [...L, ...R.reverse()];
}
/** Split a 3D centreline into consecutive sloped deck slabs. */
export function pathDecks(id: string, pts: readonly Vec3[], width: number, material: SurfaceMaterial, thickness = 1): DeckSurface[] {
  return pts.slice(1).map((q, i) => {
    const p = pts[i], dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz) || 1;
    const a: Vec2 = [p[0] - (dx / L) * 0.5, p[2] - (dz / L) * 0.5], b: Vec2 = [q[0] + (dx / L) * 0.5, q[2] + (dz / L) * 0.5];
    return { id: `${id}-${i}`, ring: ribbonRing([a, b], width), y: p[1], material, thickness, slope: Math.abs(q[1] - p[1]) > 1e-3 ? { from: [p[0], p[2]] as Vec2, to: [q[0], q[2]] as Vec2, y1: q[1] } : undefined };
  });
}
