// Per-run hooks for placement and road markings.
import type * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';
import type { CrowdHandle } from '../../../crowds/api';
import type { SpectatorArea, Trackside, TracksideCut } from '../../../trackside/types';
import type { Rect } from '../../stretch/dress/geo';
import type { Circuit } from './circuit';
import type { Rig } from './light';
import type { Ground, Marks, Run } from './plan';
import type { Relight } from './relight';
import type { RunEntry } from './registry';

/** A point located on the run: `d` offset (left positive), `o` metres outside the edge, `h` height above the road. */
export interface Hit { s: number; d: number; o: number; side: number; h: number; x: number; y: number; z: number }

export interface RunSite {
  entry: RunEntry; ctx: WorldContext; race: RaceSession; track: Track; ts: Trackside;
  /** The piece being built. A run across the start line is built as two pieces. */
  s0: number; s1: number;
  /** Whether another run continues at each end. */
  joined: [boolean, boolean];
  owner: string; hi: boolean;
  rects: Record<string, Rect[]>; tiles: THREE.Texture; atlas: THREE.Texture;
}

export interface RunBuild extends RunSite {
  R: Run; sc: Circuit; rig: Rig; root: THREE.Group; box: THREE.Box3; relight: Relight;
  /** Where a world point lies on this piece, or null outside it. */
  inside(x: number, y: number, z: number, pad?: number): Hit | null;
  /** Outline between `left` and `right` metres outside the edges. */
  ring(a: number, b: number, left: number, right: number): [number, number][];
  cut(c: Omit<TracksideCut, 'box'> & { box?: THREE.Box3 }): void;
  /** Runs when the piece is torn down. */
  undo(f: () => void): void;
  /** Called about every 40 frames while the piece is shown. */
  every(f: () => void): void;
  /** Called each frame before drawing while the piece is shown. */
  frame(f: (cam: THREE.Camera, weight: number) => void): void;
  /** Crowd groups placed for this piece. */
  crowds: CrowdHandle[];
}

export interface Markings {
  /** Draw the real street markings wherever the city's layout covers the road. */
  street?: boolean;
  /** GLSL functions and uniforms placed before main(). `ln` and `band` are available. */
  pars?: string;
  /**
   * GLSL statements that set the masks `yellow`, `white`, `edge`, `gRed`, `gYel` (all start at 0).
   * In scope: d, s, hw, line, ramp, e, fx, fy, fw, dash (3 m on, 6 m off), vR, vW.
   */
  body?: string;
  /** GLSL statements after the standard paint. Use `PAINT(mask, vec3(...))` or edit `alb`. */
  after?: string;
  uniforms?: Record<string, THREE.IUniform>;
}

export type MarkingChoice = 'street' | 'circuit' | Markings;
type Maybe<T> = T | Promise<T>;
type CutRule = (h: Hit, standard: boolean, R: Run) => boolean;

export interface RunHooks {
  /** Adjust the ground survey and marks before the run is surveyed. */
  survey?(site: RunSite, ground: Ground, marks: Marks): Maybe<void>;
  /** Edit the surveyed run (walls, keep, hops, gantries...) before dressing. */
  plan?(R: Run, site: RunSite): Maybe<void>;
  /** Subclass of Circuit to build instead. */
  circuit?: typeof Circuit;
  /** Add or remove geometry, lights, plants and spectators after dressing and before baking. */
  dress?(sc: Circuit, site: RunSite): Maybe<void>;
  /**
   * 'street' draws the real street layout (default for registered runs), 'circuit' the generic pattern.
   * An object customises it; with `street: true` its `body` applies only off the real street.
   */
  markings?: MarkingChoice | ((R: Run, site: RunSite) => Maybe<MarkingChoice | undefined>);
  /** Ease road light onto the shared level at joined ends. Default true for registered runs. */
  seams?: boolean;
  /** 'soft' shades up to four karts, hero karts included (default for registered runs); 'classic' is the original single shadow. */
  shadows?: 'soft' | 'classic';
  /** Keep this run's engine lights off the game's road, as the built-in run does. */
  offRoad?: boolean;
  /** Replace a material outright. */
  roadMaterial?(rig: Rig, R: Run, site: RunSite): THREE.ShaderMaterial;
  solidMaterial?(rig: Rig, R: Run, site: RunSite): THREE.ShaderMaterial;
  /** Override what is removed from the kit: dressing, decals, kit road, city paint and edge props. */
  cuts?: { edge?: CutRule; overlay?: CutRule; road?: CutRule; paint?: CutRule; props?: CutRule };
  /** Which kit spectator areas this run replaces. */
  spectators?(a: SpectatorArea, standard: boolean, R: Run): boolean;
  /** Per-run light and surface tuning. Exposure and grade stay shared. */
  tune?: Partial<{ gain: number; sky: number; bounce: number; albedo: number; road: number; spec: number; emit: number; live: number }>;
  /** Metres outside the edges kept clear of the game's onlookers; 0 keeps them. Default 10. */
  suppress?: number;
  /** After everything is assembled. */
  built?(b: RunBuild): Maybe<void>;
}

const START = 'float e = hw - abs(d), lanes = step(6.5, hw);';
const CHEV = 'float chev = 0.0;';
const END = 'PAINT(chev, vec3(0.50, 0.34, 0.07))';

/** Swap the standard markings of a road material for a run's own. */
export function markRoad(m: THREE.ShaderMaterial, k: Markings) {
  let f = m.fragmentShader;
  const a = f.indexOf(START), c = f.indexOf(CHEV), z = f.indexOf(END);
  if (a < 0 || c < 0 || z < 0) throw new Error('fixtures: road shader layout changed; markings hook cannot apply');
  const tail = f.slice(z + END.length), head = f.slice(0, a);
  const masks = k.body === undefined ? f.slice(a, c) : `float e = hw - abs(d), lanes = step(6.5, hw);\n  float dash = band(mod(s, 9.0), 0.0, 3.0, fy);\n  float yellow = 0.0, white = 0.0, edge = 0.0, gRed = 0.0, gYel = 0.0;\n  ${k.body}\n  `;
  f = head + masks + f.slice(c, z + END.length) + (k.after ? `\n  ${k.after}` : '') + tail;
  if (k.pars) { const i = f.indexOf('void main()', f.indexOf('float ln(')); f = f.slice(0, i) + k.pars + '\n' + f.slice(i); }
  m.fragmentShader = f;
  Object.assign(m.uniforms, k.uniforms);
  m.needsUpdate = true;
  return m;
}
