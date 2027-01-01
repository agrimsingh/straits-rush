/** Seam through which table groups direct single figures of the crowd renderer. */
import type * as THREE from 'three';
import type { CrowdBuffer, CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import type { Look } from '../../../world/crowds/people/looks';
import type { NearLayer } from '../../shared/seam';

export interface DineHook {
  begin(b: CrowdBuffer, f: CrowdRenderFrame, near: NearLayer | null): void;
  /** True when slot i is directed this frame. */
  has(i: number): boolean;
  /** Clothes for a directed figure, or null to leave the choice. A returned Look keeps the figure in the crowd renderer. */
  dress(i: number, L: Look): Look | null;
  /** The Look the near layer dresses a directed figure from. */
  wear(i: number, L: Look): Look;
  /** Write the pose of slot i into the record. Returns false to keep the renderer's own. */
  pose(i: number, A: Float32Array, a: number, L: Look, lod: number): boolean;
  end(b: CrowdBuffer): number;
  triangles: number;
  dispose(): void;
}
export type DineFactory = (root: THREE.Object3D, U: Record<string, THREE.IUniform>) => DineHook;

/** What the fitted pedestrians of one crowd and its table groups tell each other. */
export interface FootLink {
  /** True while the fitted pedestrians draw. */
  on: boolean;
  /** For a figure the table groups direct: '' keeps its pose and hands as given, any other name is one of the pedestrians' acts. */
  lead: ((uid: number) => string | undefined) | null;
  /** x, z of each extra pedestrian standing about. */
  standing: number[];
  /** What a directed figure does in a hall, for a layer that dresses the hall's people itself. */
  part?: ((uid: number) => FootPart | undefined) | null;
  /** True when that layer draws the figure in clothes of its own. */
  takes?: ((uid: number, slot: number, L: Look) => boolean) | null;
}
/** `venue` names the hall. `move` is an authored motion, 'carry' for a walking tray carrier. `kind` is the knot a guest stands in, `nth` their place in it. */
export interface FootPart { venue: string; move: string; apron: boolean; kind?: 'queue' | 'chat' | 'lone' | 'walk' | 'table'; nth?: number }
const links = new WeakMap<THREE.Object3D, FootLink>();
export function footLink(root: THREE.Object3D): FootLink {
  let l = links.get(root);
  if (!l) links.set(root, (l = { on: false, lead: null, standing: [] }));
  return l;
}
