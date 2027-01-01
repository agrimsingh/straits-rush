// Contract for spans that other trials add to garden-a. Put a default export of type `GardenSpan` in
// `src/world/lookdev/trials/<name>/garden.span.ts`; garden-a finds it. Import this file for types only.
import type * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { FieldFixture } from '../../../../render/lighting/step/night-field/api';
import type { Track } from '../../../../sim/track';
import type { Mesh3, V } from '../../../../tracks/supertree-loop/mesh';
import type { Relight } from '../../../../tracks/supertree-loop/site';
import type { Trackside } from '../../../trackside/types';
import type { GardenFixture, GardenLook, PlantUplight } from '../../kits/gardenlight';

export type Range = [number, number];
/** `ground`: 0 asphalt with lines, 1 grey concrete with insets, 2 buff concrete, 3 plain concrete, 4 setts, 5 block paving, 6 stone slabs, 7 deck, 8 plain asphalt. */
export interface Scheme {
  s0: number; s1: number; ground: number; unit: [number, number];
  /** Overhead lamps: kind, spacing, height and pool radius. `side` 1 left, -1 right, 0 either. */
  over: 'swan' | 'post' | 'mast' | 'tree' | 'canopy'; pole: number; poleSide: number; H: number; reach: number;
  /** Linear RGB near luminance 1. */
  lamp: V;
  bollard: number; bollardSide: number;
  up: number; upSide: number; beds: number;
  /** Share of the dim level and of the pool level. */
  dim: number; gain: number;
  /** Linear albedo of a custom surface, so pools on it reach the measured level. */
  albedo?: V;
}
export interface Fix {
  /** 0 downlight, 1 low lamp. */
  kind: number; p: V; at: V; r: number; I: number; c: V; dapple: number; ax: [number, number]; leaf: number; n: number;
}
export interface Tree { p: V; h: number; crown: number; clear: number; s: number; out: number; side: number; kind: 'tree' | 'palm' | 'shrub'; own: boolean }
export interface Glow { p: V; size: number; k: number; c: V }

export interface SpanApi {
  ctx: WorldContext; race: RaceSession; t: Track; ts: Trackside; relight?: Relight;
  /** Length of the lap and its anchors. */
  len: number; anchors: Record<string, number>;
  schemeAt(s: number): Scheme;
  /** Point on the route; `d` is positive to the left. */
  at(s: number, d: number, h?: number): V;
  /** Point `o` metres outside the edge on `side`. */
  beside(s: number, side: number, o: number, h?: number): V;
  locate(p: readonly number[]): { s: number; offset: number; outside: number; y: number };
  walled(s: number, side: number): boolean;
  /** Drop a point onto the drawn ground. */
  stand(p: V): V;
  /** Whether a fitting of radius r may stand at p. */
  free(p: V, r: number, clear?: number): boolean;
  trees(): Tree[];
  /** Every fixture so far. Edit in place inside `place`. */
  fixes: Fix[];
  /** Fittings the older stretches registered inside these spans. */
  hosted: FieldFixture[];
  /** `k` 1 reaches the measured pool level on the surface under `c`. */
  down(p: V, c: V, o?: { k?: number; r?: number; dapple?: number; leaf?: number; color?: V }): Fix;
  low(p: V, o?: { k?: number; r?: number; leaf?: number; color?: V }): Fix;
  glows: Glow[];
  /** Shared fitting mesh: `mesh.use(0, rgb, glow)`. */
  mesh: Mesh3;
  swanNeck(o: V, inward: V, H: number, arm?: number): V;
  post(o: V, inward: V, H: number, arm?: number): V;
  bollard(o: V, grey?: number): void;
  stake(o: V, aim: V): void;
  /** Set from `build` on. */
  root: THREE.Group;
  /** Uniforms and GLSL of the core light: `gaLight(P, N, ground)` and `gaShade(P, alb, E, amb)`. `gaT.x` converts to scene units. */
  uniforms: Record<string, THREE.IUniform>;
  glsl: string;
  /** Optional: redo the foliage lights after `build` changed what `foliage` adds. */
  relightLeaves?(): Promise<void>;
}

export interface GardenSpan {
  /** Metres along the main route. Split a span that crosses the start line. */
  spans: Range[];
  /** Dense planting zones to turn on. */
  zones?: string[];
  /** Return false to leave this span out, for variants chosen in the URL. */
  enabled?(raw: URLSearchParams): boolean;
  /** Schemes inside the spans. Missing fields come from the core scheme there. */
  schemes?(core: (s: number) => Scheme, anchors: Record<string, number>, len: number): (Partial<Scheme> & { s0: number; s1: number })[];
  /** False stops the core placing lamps and adopting hosted fittings here. */
  auto?: boolean;
  place?(api: SpanApi): void | Promise<void>;
  /** Edit foliage lights. Runs again when dense planting changes. */
  foliage?(l: { plants: PlantUplight[]; fixtures: GardenFixture[] }, api: SpanApi): void;
  /** GLSL declarations for `surface`. */
  glsl?: string;
  /** GLSL run inside the spans after the core surface. In scope: d, s, e, uv, dx, dy, fw, fp, m, m2, vW; write alb, bn, cav. */
  surface?: string;
  /** 'keep' leaves the road to whoever draws it. */
  road?: 'keep';
  /** 'keep' leaves the shared light field alone here. */
  field?: 'keep';
  /** Overrides of the core levels and of the foliage look. These apply to the whole lap. */
  tune?: Record<string, number>;
  leaves?: Partial<GardenLook>;
  /** Add your own objects. Return the undo. */
  build?(api: SpanApi): void | (() => void) | Promise<void | (() => void)>;
}
