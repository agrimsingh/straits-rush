/** Contract between the dense foliage host and the kit parts in `dense/<part>/index.ts`. */
import type { Camera, Object3D } from 'three';
import type { WorldContext } from '../../../core/world-types';
import type { BudgetTier } from '../../../perf/budgets';

export type V3 = [number, number, number];
export type V2 = [number, number];

export interface DenseTree {
  id: string;
  /** Foot of the trunk, world metres. */
  pos: V3;
  form: string;
  height: number;
  /** Crown diameter. */
  crown: number;
  /** Clear trunk height. */
  clear: number;
  /** Optional: the crown must start at least this high above the foot. */
  lift?: number;
  /** Radians, as three.js `rotation.y`. */
  heading: number;
  seed: number;
  /** Metres along the route. */
  s: number;
  /** Optional switchable group, such as 'grove' or 'heritage'. See `zones.ts`. */
  zone?: string;
}

export interface DenseBed {
  id: string;
  form: string;
  height: number;
  /** Road-side edge. `inner` and `outer` have the same number of points, about 2 m apart. */
  inner: V3[];
  outer: V3[];
  seed: number;
  s: number;
  zone?: string;
  /** Optional free-text description of the planting. */
  look?: string;
}

/** `trees` covers every tall plant, shared between the trees and palms parts. `palms` removes only palms. */
export type ClearWhat = 'trees' | 'palms' | 'understory' | 'grass';
export interface DenseClear {
  what: ClearWhat[];
  polygon: V2[];
  /** Optional height range of the plants removed. */
  y?: [number, number];
  /** Optional: also remove palms, wall and potted plants and plants at other heights. */
  all?: boolean;
  zone?: string;
}

export interface DenseLayout {
  version: 1; track: string; trees: DenseTree[]; beds: DenseBed[]; clear: DenseClear[];
  /** Optional default state per zone. Unlisted zones are off. */
  zones?: Record<string, boolean>;
}

export type DensePartName = 'trees' | 'hedges' | 'palms';

/** Forms in `trees` that go to the palms part. */
export const PALM_FORMS: readonly string[] = ['tall-palm', 'small-palm', 'fan-palm', 'cluster-palm', 'bamboo'];

export interface DensePart {
  ctx: WorldContext;
  track: string;
  tier: BudgetTier;
  /** 1 medium … 4 cinematic. */
  level: number;
  /** The palms part gets its palms and bamboo here. Empty for the hedges part. */
  trees: DenseTree[];
  /** Empty for the trees and palms parts. */
  beds: DenseBed[];
  /** Asset folder for `assetIO`, 'vegetation/dense/<part>/'. */
  dir: string;
  /** Triangles and draws this part should stay within in one view. */
  budget: { tris: number; draws: number };
  /** Ground height at (x, z), including embankments the track built. */
  ground(x: number, z: number): number;
  /** Where the viewer starts. Prepare what is near here first. */
  focus: V3;
  /** Aborted when the host no longer wants this instance. */
  signal: AbortSignal;
  /** Helpers for work spread over frames. */
  stream: DenseStream;
}

export interface DenseStream {
  /** True while more than one camera is drawn; select all around then. */
  omni(): boolean;
  /** Multiplier on `budget.tris` from adaptive quality, 1 when nothing is shed. */
  scale(): number;
  /** Run `job` in the background, nearest to the viewer first. Captures wait for it. */
  later(at: V3 | null, job: () => Promise<void> | void): Promise<void>;
  /** Yield to the next frame once this frame's share of build time is spent. */
  breathe(): Promise<void>;
  /** Compile shaders of content created after `build`. */
  warm(o: Object3D): Promise<void>;
  /** Redraw cached shadows after casters changed. */
  reshadow(): void;
}

export interface DenseStats { tris: number; draws: number; texMB: number; [k: string]: unknown }

export interface DenseInstance {
  object: Object3D;
  /** Called every frame, and again before drawing when the camera moved since. */
  update(camera: Camera, dt: number): void;
  stats(): DenseStats;
  dispose(): void;
  /** Optional: ids of trees or beds this instance left out. Their stock plants stay. */
  declined?: readonly string[];
  /** Optional: resolves once everything wanted in the current view is ready. */
  settle?(): Promise<void>;
  /** Optional: stop drawing the trees `skip` picks, for authored stands that replace them. */
  withhold?(skip: ((t: DenseTree) => boolean) | null): void;
}

export type DenseBuild = (p: DensePart) => Promise<DenseInstance>;

export interface DenseModule {
  build: DenseBuild;
  /** Optional: forms this part draws. Others are left out and keep their stock plants. */
  forms?: readonly string[];
}
