// Reusable form of the Straits View method: tree rows, beds behind kerbs, a resurfaced street and
// redressed race furniture, described per run. This file stays light; the builder loads on demand.
import type * as THREE from 'three';
import type { GameSystem, RaceSession, WorldContext } from '../../../../core/world-types';
import { trackOf, type Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import type { Trackside, TracksideCut } from '../../../trackside/types';
import { enabled } from '../../stretch/plan';
import type { G, V, Xf } from '../../stretch/dress/geo';
import type { Layer, Route, Site } from '../../stretch/dress/site';

export type { V, Xf, G, Site, Route, Layer };
export type XZ = [number, number];
/** +1 is left of travel, -1 right. */
export type Side = 1 | -1;
export type Sides = Side | 'both';
/** A fixed value, or [min, max] drawn per item. */
export type Range = number | [number, number];
/** Metres along the main route. On loops `s1 < s0` crosses the start line. */
export interface Span { s0: number; s1: number }

// ---------------------------------------------------------------- planting

/**
 * `street` and `round` are the two Straits View crowns. `oval` is taller and tighter (Hopea),
 * `spread` wide and flat-topped (rain tree), `open` young and airy, `cone` narrow and conical (Agathis).
 */
export type TreeForm = 'street' | 'round' | 'oval' | 'spread' | 'open' | 'cone';

export interface TreeShape {
  /** One form or a mix. Default ['street', 'round']. */
  form?: TreeForm | TreeForm[];
  /** Metres. Default [13, 15.5]. */
  height?: Range;
  /** Crown diameter in metres. Default [8.6, 10]. */
  width?: Range;
  /** Clear trunk in metres. Default [6.2, 7]. */
  clear?: Range;
  /** How far the crown top leans toward the road, metres. Default 2.4. */
  lean?: Range;
  /** Leaf density multiplier. Default 1. */
  density?: number;
  /** Multiplier on leaf colour, linear RGB. */
  tint?: V;
}

export interface TreeRow extends Span, TreeShape {
  side: Sides;
  /** Metres between trunks. Default [8.5, 10.5]. */
  spacing?: Range;
  /** Metres outside the corridor edge, or [at s0, at s1] to drift. Default 2.4. */
  offset?: number | [number, number];
  /** Offset used behind spectator bays. Default 5.2. */
  bayOffset?: number;
  /** Lean used behind bays. Default `lean` + 0.6. */
  bayLean?: number;
  /** Skip trees where less than this many metres are free before a building. Default 3.5. */
  room?: number;
  /** Narrow crowns to fit in front of buildings. Default true. */
  fit?: boolean;
  /** Plant even on city carriageways. */
  force?: boolean;
}

export interface Tree extends TreeShape {
  /** Either route position ... */
  s?: number; side?: Side; offset?: number;
  /** ... or world position. */
  pos?: V | XZ;
  seed?: number;
  force?: boolean;
}

/** `hedge` clipped, `broad` the Straits View shrub bed, `loose` looser shrubs, `mixed` both, `shrubs` separate rounded shrubs. */
export type BedKind = 'hedge' | 'broad' | 'loose' | 'mixed' | 'shrubs';

export interface BedLook {
  kind?: BedKind;
  /** Default 0.9. */
  height?: number;
  /** Multiplier on leaf colour, linear RGB, e.g. [1.6, 0.45, 0.5] for dark red. */
  tint?: V;
  /** Leaf card density multiplier. Default 1. */
  density?: number;
  /** For `shrubs`: metres between shrub centres. */
  spacing?: number;
}

export interface Bed extends BedLook {
  s0?: number; s1?: number; side?: Sides;
  /** Metres outside the corridor edge to the inner edge. Default 0.3. */
  offset?: number;
  /** Depth across. Default 2.2. */
  depth?: number;
  /** Narrow the bed to leave this many metres before buildings. */
  spare?: number;
  /** World polylines in place of s0/s1/side. */
  inner?: V[]; outer?: V[];
  /** Ignore walls, bays and roads when laying out. */
  force?: boolean;
}

// ---------------------------------------------------------------- kerbs

export type Ground = 'soil' | 'grass' | 'paving' | 'concrete';

export interface Kerb extends Span {
  side: Sides;
  /** Default 'bw' (black and white). */
  style?: 'bw' | 'concrete' | 'granite' | 'none';
  /** Default 0.16. */
  height?: number;
  /** Metres outside the corridor edge. Default 0. */
  offset?: number;
  /** Raised verge behind the kerb. Default 3.4 m of soil. */
  verge?: number;
  ground?: Ground;
  /** Strip sloping back to the ground behind the verge, out to `depth` metres. Default 5. */
  depth?: number;
  back?: Ground;
  /** Build even where the route has no collision wall. */
  force?: boolean;
}

// ---------------------------------------------------------------- road

export type Paint = 'white' | 'yellow' | 'red';
export type EdgeLine = 'none' | 'white' | 'yellow' | 'double-yellow' | 'zigzag' | 'double-zigzag';
export type Divider = 'none' | 'dash' | 'approach' | 'solid' | 'double' | 'bus' | 'bus-dash';
/** 's' straight, 'l' left, 'r' right, 'sl', 'sr', 'lr'. */
export type Arrow = 's' | 'l' | 'r' | 'sl' | 'sr' | 'lr' | null;

export interface Lanes extends Span {
  lanes: number;
  /** Metres kept between each corridor edge and the outer lanes. Default 1.1. */
  margin?: number;
  /** Per-side margins, overriding `margin`. */
  marginL?: number; marginR?: number;
  /** Divider between lanes. Default 'dash'. */
  divider?: Divider;
  /** Per divider, indexed from the left (0 lies between lanes 0 and 1). */
  dividers?: Record<number, Divider>;
  /** Lanes (0 = leftmost in race direction) whose traffic runs against the race. */
  against?: number[];
  /** Edge lines. Default 'double-zigzag'. */
  edge?: EdgeLine;
  edgeL?: EdgeLine; edgeR?: EdgeLine;
  /** Switch dividers to short approach dashes from this s on. */
  approach?: number;
}

/** Lateral extent: whole width, lanes [first, last] of the segment there, or offsets [right, left]. */
export interface Across { lanes?: [number, number]; d?: [number, number] }

export type Marking =
  | { kind: 'arrows'; s: number; arrows: Arrow | Arrow[] }
  | ({ kind: 'stop'; s: number; width?: number } & Across)
  | ({ kind: 'line'; s: number; dash?: [number, number]; width?: number; color?: Paint } & Across)
  | ({ kind: 'crossing'; s: number; depth?: number; style?: 'dash' | 'zebra' } & Across)
  | ({ kind: 'box'; s0: number; s1: number; color?: Paint } & Across)
  | ({ kind: 'hatch'; s0: number; s1: number; color?: Paint } & Across)
  | { kind: 'stripe'; s0: number; s1: number; d: number; d1?: number; dash?: [number, number]; width?: number; color?: Paint }
  | { kind: 'legend'; s: number; lane: number; text: string; color?: Paint; length?: number }
  | { kind: 'rubber'; s0: number; s1: number; d?: number; width?: number }
  /** Parallel lane lines of another street in world space, shown over [s0, s1]. */
  | { kind: 'world'; s0: number; s1: number; o: XZ; dir: XZ; pitch: number; count: number; from?: number[]; dash?: [number, number] | null; color?: Paint };

export interface Road {
  /** Defaults to the run's span. */
  s0?: number; s1?: number;
  /** Metres over which each end dissolves into the track's surface. Default [14, 14]. */
  fade?: number | [number, number];
  lanes?: Lanes[];
  markings?: Marking[];
  /** 0..2 amount of repairs and wear. Default 1. */
  wear?: number;
  albedo?: number; fill?: number; sun?: number;
  /** Openings for the track's boost pads. Default true. */
  pads?: boolean;
  /** Extra GLSL run after the markings. In scope: s (run-local metres from road start), d, hw, edge, fx, fy, fw, vW, alb, W, Y, Rd and the r* helpers. */
  glsl?: string;
}

// ---------------------------------------------------------------- dressing and crowds

export type BarrierStyle = 'fence' | 'heavy' | 'low' | 'rail';
export interface Barrier extends Span { side: Sides; style?: BarrierStyle; force?: boolean }
export interface Bay extends Span {
  side: Side;
  rows?: number;
  /** 0..1 share of places filled. */
  fill?: number;
  barrier?: BarrierStyle | 'none';
}
export interface Sign {
  s: number; side: Side;
  /** 'chev-r', 'chev-l', '150', '100', '50' or 'board'. */
  kind: 'chev-r' | 'chev-l' | '150' | '100' | '50' | 'board';
  offset?: number; width?: number; height?: number; y?: number;
  /** Metres back along the route the sign faces. */
  back?: number;
  i?: number;
}
export interface Spot { s: number; side: Side; offset?: number; i?: number }

export interface Dressing {
  /** Span whose trackside dressing is replaced. Defaults to the run's span. `false` keeps all of it. */
  span?: Span | false;
  barriers?: Barrier[];
  /** Red and white rumble strips inside the edge. */
  rumble?: (Span & { side: Side })[];
  signs?: Sign[];
  flags?: Spot[];
  lamps?: Spot[];
  /** Redress wall rides and their starter ramps. Default true. */
  wallRides?: boolean;
  /** Trackside layers removed. Default ['solid', 'detail', 'sign', 'fence', 'fx', 'shade']. */
  layers?: string[];
  /** Metres outside the corridor cleared. Default 8. */
  reach?: number;
  /** Fill in barriers, corner signs, flags and lamps that were not given. Default true. */
  auto?: boolean;
}

export interface Crowds {
  bays?: Bay[];
  /** Span where the route's own onlookers give way. Defaults to each bay. */
  own?: Span[];
  /** Add bays where the route has standing onlookers, when `bays` is absent. Default true. */
  auto?: boolean;
}

/** A strip beside or across the route. Without `side` it covers the corridor and `reach` beyond both edges. */
export interface Area extends Span { side?: Side; reach?: number; from?: number }

export interface Run {
  id: string;
  track: string;
  s0: number; s1: number;
  seed?: number;
  rows?: TreeRow[];
  trees?: Tree[];
  beds?: Bed[];
  kerbs?: Kerb[];
  road?: Road | false;
  dressing?: Dressing;
  crowds?: Crowds;
  /** Left wholly to the track: no road, dressing, planting or clearing. */
  keep?: Span[];
  /** City vegetation removed. Defaults follow rows and beds. */
  clear?: { trees?: Area[]; understory?: Area[] };
  /** City furniture, signs and lamps removed. Defaults follow kerbs. */
  masks?: (Area & { what?: string[] })[];
  /** Extra trackside cuts. */
  cuts?: (Area & { layers: string[] })[];
  look?: { leafSun?: number; leafSky?: number };
  /** Adjust the description once the site is known. */
  plan?(c: RunContext, run: Run): void;
  /** Add your own geometry, trees, beds and spectators. */
  extra?(c: RunContext): void;
  /** Called once built and before the run is shown. */
  built?(c: RunContext, root: THREE.Group): void | Promise<void>;
}

export interface WallRide { id: string; s0: number; s1: number; side: Side; h: number }

/** Everything here uses unwrapped s in [s0, s1]; `u()` converts. */
export interface RunContext {
  ctx: WorldContext; race: RaceSession; track: Track; trackside: Trackside;
  id: string; s0: number; s1: number; hi: boolean;
  route: Route; site: Site;
  /** Track s to unwrapped s. */
  u(s: number): number;
  /** Pen for geometry near s. */
  pen(s: number, layer: Layer, f?: Xf): G;
  /** Free metres outside the edge before a building. */
  free(s: number, side: number): number;
  ground(x: number, z: number, near?: number): number;
  busy(x: number, z: number, r: number): boolean;
  walled(s: number, side: number): boolean;
  inBay(s: number, side: number, pad?: number): boolean;
  kept(s: number, pad?: number): boolean;
  walls: WallRide[];
  tree(t: Tree): void;
  bed(b: Bed): void;
  fans: CrowdSpot[];
  cut(c: TracksideCut): void;
  onDispose(f: () => void): void;
  onUpdate(f: (cam: THREE.Camera) => void): void;
}

export interface BakedRun { id: string; root: THREE.Group; stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

/** Build one run. Resolves null when the tier, trackside or assets rule it out. */
export async function buildRun(ctx: WorldContext, race: RaceSession, run: Run): Promise<BakedRun | null> {
  const t = trackOf(race.track);
  if (!t || !ctx.inCity || !enabled(ctx)) return null;
  // Loaded on demand so other routes never pay for it.
  const m = await import('./build');
  return m.build(ctx, race, t, run);
}

/**
 * A system that builds its runs on their tracks. `runs` may be a loader so the description stays out
 * of the boot bundle. Handles are in `window.__baked[run.id]`.
 */
export function bakedSystem(name: string, runs: Run[] | (() => Promise<Run[] | { default: Run[] | Run }>), tracks?: string[]): () => GameSystem {
  const ID = name.startsWith('lookdev-trial-') ? name : `lookdev-trial-${name}`;
  return () => {
    let live: BakedRun[] = [], gen = 0;
    const reg = () => ((window as unknown as { __baked?: Record<string, unknown> }).__baked ??= {});
    const stop = () => { gen++; for (const r of live) { r.dispose(); delete reg()[r.id]; } live = []; };
    return {
      id: ID, order: 31, inSandbox: false,
      async onRaceStart(race, ctx) {
        stop();
        if ((tracks && !tracks.includes(race.track.def.id)) || !ctx.inCity || !enabled(ctx) || ctx.params.without.has(ID)) return;
        const my = gen;
        try {
          const got = typeof runs === 'function' ? await runs() : runs;
          const list = ([] as Run[]).concat(Array.isArray(got) ? got : got.default).filter((r) => r.track === race.track.def.id);
          for (const r of list) {
            const b = await ctx.track(buildRun(ctx, race, r));
            if (!b) continue;
            if (my !== gen) { b.dispose(); return; }
            live.push(b); reg()[b.id] = b;
          }
        } catch (e) { console.warn(`[${ID}] disabled:`, e); reg()[ID] = { failed: String((e as Error)?.stack ?? e) }; }
      },
      lateUpdate(_f, ctx) { for (const r of live) r.update(ctx.camera); },
      onRaceEnd: stop,
      dispose: stop,
    };
  };
}
