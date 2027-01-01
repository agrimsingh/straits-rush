import { SPECIES, SPECIES_IDS, type PlantKind, type SpeciesId } from './catalog';
import { Rng } from './build';
import { FLAG_MEDIAN, COVER } from './placement';

export { SPECIES, SPECIES_IDS, COVER };
export type { SpeciesId, PlantKind };

/**
 * Public vegetation API. Node-safe and free of three.js. Calls made before the vegetation layer
 * starts are remembered and applied when it starts. Each call returns a handle to remove it.
 * World metres; heading in contract radians (0 faces -Z, positive turns left).
 */
export type XZ = readonly [number, number];
export type XYZ = readonly [number, number, number];
type Poly = readonly XZ[];
export interface VegHandle { remove(): void }

export interface PlantSpec {
  species: SpeciesId | string; // a SpeciesId or a mix name from MIXES
  position: XYZ;
  /** Absolute target height in metres; overrides `scale`. */
  height?: number;
  /** Absolute target crown diameter in metres. */
  crown?: number;
  scale?: number;
  heading?: number;
  variant?: number;
  /**
   * Lights the plant as if it stood in a lit room, so it stays visible after dark. `true` is a
   * typical lobby; a number from 0 to 2 scales that light. Default off.
   */
  indoor?: boolean | number;
}

export type Mix = [SpeciesId, number][];
export const MIXES: Record<string, Mix> = {
  'mix-canopy': [['rain-tree', 3], ['angsana', 2], ['yellow-flame', 1.5], ['mahogany', 1.5], ['tembusu', 1], ['sea-almond', 1]],
  'mix-garden-tree': [['frangipani', 2], ['bucida', 2], ['sea-almond', 1], ['trumpet-tree', 1]],
  'mix-palm': [['royal-palm', 1], ['foxtail-palm', 1.5], ['alexandra-palm', 1.5], ['coconut-palm', 0.7], ['fan-palm', 0.5]],
  'mix-shrub': [['broadleaf-cluster', 2], ['heliconia', 1.5], ['ti-plant', 1.5], ['ixora', 1.5], ['fern-clump', 1], ['golden-cane-palm', 0.4]],
  'mix-flowering': [['bougainvillea', 1.5], ['ixora', 2], ['hibiscus', 1], ['heliconia', 1]],
  'mix-ground': [['groundcover', 3], ['flower-bed', 1], ['ornamental-grass', 1], ['fern-clump', 0.7]],
  'mix-potted': [['potted-dracaena', 1], ['potted-monstera', 1], ['potted-ficus', 1], ['potted-snake-plant', 1]],
  'mix-tropical': [['broadleaf-cluster', 3], ['fern-clump', 2], ['heliconia', 1.5], ['ti-plant', 1], ['macarthur-palm', 0.5], ['wild-scrub', 0.7]],
};

export interface ResolvedPlant { species: SpeciesId; x: number; y: number; z: number; heading: number; scale: number; spread: number; variant: number; /** Indoor light strength, 0..2. */ indoor?: number }

export interface Clearance {
  /** Polygon (open ring, xz) … */
  polygon?: Poly;
  /** … or a corridor around a polyline. y, when given, is the surface height of the route. */
  corridor?: readonly (XZ | XYZ)[];
  halfWidth?: number;
  /** Absolute vertical range the clearance occupies. Default: everything. */
  yMin?: number;
  yMax?: number;
  /** With a 3D corridor: clear from the route surface up to this many metres above it. */
  headroom?: number;
  /** Default 'all'. 'trees' removes trees and palms, 'understory' everything else, 'medians' only plants flagged as median. */
  affects?: 'all' | 'trees' | 'understory' | 'medians';
  /** Also remove grass. Default true for 'all'. */
  clearGrass?: boolean;
  /** Extra margin in metres around trunks. Default 0.5. */
  margin?: number;
}

/** Patch of lawn for custom sites such as podiums. */
export interface LawnPatch { polygon: Poly; y: number; cover?: keyof typeof COVER; density?: number }

export const registry = {
  version: 0,
  plants: new Set<ResolvedPlant[]>(),
  clearances: new Set<Clearance>(),
  lawns: new Set<LawnPatch>(),
};

function addTo<T>(set: Set<T>, v: T): VegHandle {
  set.add(v); registry.version++;
  return { remove: () => { if (set.delete(v)) registry.version++; } };
}

export function pickSpecies(name: SpeciesId | string, r = 0.5): SpeciesId {
  if (name in SPECIES) return name as SpeciesId;
  const mix = MIXES[name];
  if (!mix) throw new Error(`unknown vegetation species "${name}"`);
  let acc = r * mix.reduce((s, m) => s + m[1], 0);
  for (const [id, w] of mix) { acc -= w; if (acc <= 0) return id; }
  return mix[0][0];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function resolvePlant(p: PlantSpec, rng = new Rng(`${p.position[0].toFixed(1)},${p.position[2].toFixed(1)}`)): ResolvedPlant {
  const species = pickSpecies(p.species, rng.next());
  const info = SPECIES[species];
  const hr = rng.next() * Math.PI * 2, sr = rng.range(0.85, 1.15), vr = rng.int(info.variants);
  const scale = clamp(p.height ? p.height / info.height : p.scale ?? sr, 0.3, 2.5);
  const spread = p.crown ? clamp(p.crown / (info.crown * scale), 0.6, 1.6) : 1;
  const out: ResolvedPlant = { species, x: p.position[0], y: p.position[1], z: p.position[2], heading: p.heading ?? hr, scale, spread, variant: p.variant ?? vr };
  const indoor = p.indoor === true ? 1 : typeof p.indoor === 'number' && p.indoor > 0 ? Math.min(2, p.indoor) : 0;
  if (indoor) out.indoor = indoor;
  return out;
}

export function plant(spec: PlantSpec | PlantSpec[]): VegHandle {
  return addTo(registry.plants, (Array.isArray(spec) ? spec : [spec]).map((s) => resolvePlant(s)));
}

export interface LineOpts {
  /** Spacing in metres. For segments defaults to their length so they join. */
  spacing?: number;
  /** Sideways jitter in metres. */
  jitter?: number;
  scale?: [number, number];
  /** Flip which side segments face. By default their front (-Z) is to the left of travel. */
  flip?: boolean;
  seed?: number;
  /** As `PlantSpec.indoor`. */
  indoor?: boolean | number;
}

/** Heading that lays a segment's +X axis along direction (dx, dz). */
export const headingAlong = (dx: number, dz: number) => Math.atan2(-dz, dx);

/** Transforms points to world space, e.g. from a landmark frame: { origin, rotationY }. */
export interface Frame { origin: XYZ; rotationY?: number }
export function toWorld([x, y, z]: XYZ, f: Frame): XYZ {
  const c = Math.cos(f.rotationY ?? 0), s = Math.sin(f.rotationY ?? 0);
  return [f.origin[0] + x * c + z * s, f.origin[1] + y, f.origin[2] - x * s + z * c];
}

export function lineOf(species: SpeciesId | string, pts: readonly XYZ[], o: LineOpts & { frame?: Frame } = {}): ResolvedPlant[] {
  const P = o.frame ? pts.map((p) => toWorld(p, o.frame!)) : pts;
  const rng = new Rng(o.seed ?? `l${P[0]?.[0]},${P[0]?.[2]}`);
  const first = SPECIES[pickSpecies(species, 0)];
  const seg = first.length > 0;
  const [s0, s1] = o.scale ?? (seg ? [1, 1] : [0.85, 1.15]);
  const nominal = o.spacing ?? (seg ? first.length * (s0 + s1) * 0.5 : first.crown * 0.9);
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  const total = cum[cum.length - 1];
  if (total <= 0) return [];
  const n = Math.max(1, seg ? Math.round(total / nominal) : Math.floor(total / nominal) + 1);
  const step = seg ? total / n : n > 1 ? total / (n - 1) : 0;
  const out: ResolvedPlant[] = [];
  let k = 1;
  for (let i = 0; i < n; i++) {
    const d = Math.min(total, seg ? (i + 0.5) * step : i * step);
    while (k < P.length - 1 && cum[k] < d) k++;
    const a = P[k - 1], b = P[k], l = cum[k] - cum[k - 1] || 1, t = (d - cum[k - 1]) / l;
    const dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l;
    const j = (rng.next() - 0.5) * 2 * (o.jitter ?? 0);
    const sc = rng.range(s0, s1);
    const r = resolvePlant({
      species, position: [a[0] + (b[0] - a[0]) * t - dz * j, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + dx * j],
      scale: seg ? step / first.length : sc,
      heading: seg ? headingAlong(dx, dz) + (o.flip ? Math.PI : 0) : undefined, indoor: o.indoor,
    }, rng);
    out.push(r);
  }
  return out;
}
export const plantLine = (species: SpeciesId | string, pts: readonly XYZ[], o?: LineOpts & { frame?: Frame }) => addTo(registry.plants, lineOf(species, pts, o));

export function inPolygon(x: number, z: number, poly: Poly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export interface FillOpts {
  /** Spacing between plants in metres. Default 0.8 × crown. */
  spacing?: number;
  scale?: [number, number];
  max?: number;
  holes?: readonly Poly[];
  seed?: number;
  /** As `PlantSpec.indoor`. */
  indoor?: boolean | number;
  /** y and polygon are in this frame when given. */
  frame?: Frame;
}

export function fillOf(species: SpeciesId | string, poly: Poly, y: number | ((x: number, z: number) => number), o: FillOpts = {}): ResolvedPlant[] {
  const rng = new Rng(o.seed ?? `f${poly[0]?.[0]},${poly[0]?.[1]}`);
  const sp = o.spacing ?? SPECIES[pickSpecies(species, 0)].crown * 0.8;
  const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const [s0, s1] = o.scale ?? [0.85, 1.15];
  const max = o.max ?? 2000;
  const out: ResolvedPlant[] = [];
  let row = 0;
  for (let z = z0 + sp / 2; z < z1; z += sp * 0.87, row++) {
    for (let x = x0 + (row % 2 ? sp : sp / 2); x < x1; x += sp) {
      const px = x + rng.range(-0.3, 0.3) * sp, pz = z + rng.range(-0.3, 0.3) * sp;
      if (!inPolygon(px, pz, poly) || o.holes?.some((h) => inPolygon(px, pz, h))) continue;
      const p: XYZ = [px, typeof y === 'number' ? y : y(px, pz), pz];
      out.push(resolvePlant({ species, position: o.frame ? toWorld(p, o.frame) : p, scale: rng.range(s0, s1), indoor: o.indoor }, rng));
      if (out.length >= max) return out;
    }
  }
  return out;
}
export const plantFill = (species: SpeciesId | string, poly: Poly, y: number | ((x: number, z: number) => number), o?: FillOpts) =>
  addTo(registry.plants, fillOf(species, poly, y, o));

/** Plant in a local frame such as a landmark's. */
export function plantIn(frame: Frame, specs: PlantSpec[]): VegHandle {
  return plant(specs.map((s) => ({ ...s, position: toWorld(s.position, frame), heading: s.heading === undefined ? undefined : s.heading + (frame.rotationY ?? 0) })));
}

export const addLawn = (patch: LawnPatch) => addTo(registry.lawns, patch);
/** Hide city vegetation (custom-planted vegetation is unaffected). Usable at runtime. */
export const addClearance = (c: Clearance) => addTo(registry.clearances, c);

// ---- clearance evaluation ----

export function clearanceBounds(c: Clearance): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x: number, z: number, r: number) => {
    b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], z - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], z + r);
  };
  const m = (c.margin ?? 0.5);
  for (const p of c.polygon ?? []) grow(p[0], p[1], m);
  for (const p of c.corridor ?? []) grow(p[0], p[p.length - 1], m + (c.halfWidth ?? 0));
  return b;
}

function seg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): [number, number] {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  return [Math.hypot(px - ax - dx * t, pz - az - dz * t), t];
}

/**
 * Vertical interval that `c` clears at (x, z) for an object with footprint radius r, or null if outside.
 */
export function clearanceSpan(c: Clearance, x: number, z: number, r = 0): [number, number] | null {
  const pad = r + (c.margin ?? 0.5);
  if (c.polygon) {
    const P = c.polygon;
    let hit = inPolygon(x, z, P);
    if (!hit) for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (seg(x, z, P[j][0], P[j][1], P[i][0], P[i][1])[0] < pad) { hit = true; break; }
    if (hit) return [c.yMin ?? -Infinity, c.yMax ?? Infinity];
  }
  if (c.corridor) {
    const L = c.corridor, hw = (c.halfWidth ?? 0) + pad;
    let best = Infinity, y = NaN;
    for (let i = 1; i < L.length; i++) {
      const a = L[i - 1], b = L[i];
      const az = a[a.length - 1], bz = b[b.length - 1];
      if (x < Math.min(a[0], b[0]) - hw || x > Math.max(a[0], b[0]) + hw || z < Math.min(az, bz) - hw || z > Math.max(az, bz) + hw) continue;
      const [d, t] = seg(x, z, a[0], az, b[0], bz);
      if (d < hw && d < best) { best = d; y = a.length === 3 && b.length === 3 ? a[1] + (b[1] - a[1]) * t : NaN; }
    }
    if (best < hw) return Number.isNaN(y) ? [c.yMin ?? -Infinity, c.yMax ?? Infinity] : [y - 1.5, y + (c.headroom ?? 6)];
  }
  return null;
}

/** Whether clearance `c` removes a city plant. */
export function clears(c: Clearance, kind: PlantKind, flags: number, x: number, y: number, z: number, height: number, trunkR: number): boolean {
  const a = c.affects ?? 'all';
  const isTree = kind === 'tree' || kind === 'palm';
  if ((a === 'trees' && !isTree) || (a === 'understory' && isTree) || (a === 'medians' && !(flags & FLAG_MEDIAN))) return false;
  const s = clearanceSpan(c, x, z, trunkR);
  return !!s && y + height > s[0] && y < s[1];
}

// ---- queries (filled in by the loader) ----

export interface Trunk { x: number; y: number; z: number; radius: number; height: number; species: SpeciesId }
export interface VegQuery {
  /** Tree trunks near a point, excluding cleared ones. */
  trunksNear(x: number, z: number, radius: number): Trunk[];
  /** Approximate canopy cover 0..1 overhead. */
  canopyAt(x: number, z: number): number;
  /** Ground cover class at a point. */
  coverAt(x: number, z: number): keyof typeof COVER;
}
export const query: { current: VegQuery | null } = { current: null };
export const trunksNear = (x: number, z: number, r: number): Trunk[] => query.current?.trunksNear(x, z, r) ?? [];
export const canopyAt = (x: number, z: number): number => query.current?.canopyAt(x, z) ?? 0;
export const coverClassAt = (x: number, z: number) => query.current?.coverAt(x, z) ?? 'none';

/**
 * Declarative planting for contributors that prefer not to import this module. Put it in a landmark
 * `meta.ts` (or any `*.world.ts` meta) under the key `vegetation`, in world coordinates.
 */
export interface PlantingDecl {
  plants?: PlantSpec[];
  lines?: { species: SpeciesId | string; points: readonly XYZ[]; opts?: LineOpts }[];
  fills?: { species: SpeciesId | string; polygon: Poly; y: number; opts?: Omit<FillOpts, 'frame'> }[];
  lawns?: LawnPatch[];
  clearances?: Clearance[];
}
export function plantDecl(d: PlantingDecl): VegHandle {
  const out: ResolvedPlant[] = (d.plants ?? []).map((p) => resolvePlant(p));
  for (const l of d.lines ?? []) out.push(...lineOf(l.species, l.points, l.opts));
  for (const f of d.fills ?? []) out.push(...fillOf(f.species, f.polygon, f.y, f.opts));
  const hs = [addTo(registry.plants, out), ...(d.lawns ?? []).map(addLawn), ...(d.clearances ?? []).map(addClearance)];
  return { remove: () => hs.forEach((h) => h.remove()) };
}
