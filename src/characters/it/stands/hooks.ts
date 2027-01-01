/** Optional control points for a layer that dresses the grandstand crowd. */
import type * as THREE from 'three';
import type { CrowdRenderFrame } from '../../../world/crowds/shared/contract';
import type { Caster, Manifest, Mix, Person } from './layout';

export interface StandCrowd {
  id: string; covered: boolean; s0: number; s1: number;
  people: Person[];
  /** Whether the simulation still shows this stand. */
  shown(): boolean;
}

/** Stands that another layer seats in this crowd, in place of some of the simulation's spectators. */
export interface StandsExtra {
  /** Called whenever the crowd is laid out again. Each crowd is drawn while the simulation's group `set` is shown. */
  crowds(caster: Caster, mix: Mix): (StandCrowd & { set: string })[];
  /** Whether this spectator of the simulation gives way. */
  hides(uid: number): boolean;
}

export interface StandsHost {
  man: Manifest;
  /** Parent of the crowd's meshes. */
  group: THREE.Object3D;
  meshes: THREE.Mesh[];
  material: THREE.MeshLambertMaterial;
  uniforms: Record<string, THREE.IUniform>;
  /** Draw distance in metres. */
  reach: number;
  crowds(): StandCrowd[];
  /** Hands the crowd to a layer that started later. */
  join(l: StandsLayer | null): void;
  /** Takes on or drops extra stands. */
  extend(e: StandsExtra | null): void;
  /** Writes every person to the GPU again. */
  redraw(): void;
}

export interface StandsLayer {
  /** Called with each stand's people as they are seated. `Person.tag`, a whole number, rides above the dye strength in `aDye.w` as `dye + 2 * tag`. */
  fill(c: StandCrowd): void;
  /** Called before each draw. `on` is false while the crowd is switched off. */
  frame(f: CrowdRenderFrame, on: boolean): void;
  dispose(): void;
}

export const standsHooks: { attach?: (h: StandsHost) => StandsLayer | null; host?: StandsHost } = {};
