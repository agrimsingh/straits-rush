import type { Object3D, PerspectiveCamera, WebGLRenderer } from 'three';
import type { VegQuality } from './env';

/** Source sampled by the near-field grass renderer. Implemented by the runtime. */
export interface GroundSource {
  /** Packed cover byte (class << 4 | density), already masked by active clearances. 0 = none. */
  cover(x: number, z: number): number;
  /** World ground height, NaN when unknown. */
  height(x: number, z: number): number;
  /** Bumped whenever cover or height changes. */
  version(): number;
}

/** Implemented in ../grass/index.ts as `createGrassField(source, renderer)`. */
export interface GrassField {
  readonly object: Object3D;
  update(camera: PerspectiveCamera, dt: number): void;
  setQuality(q: VegQuality): void;
  stats(): { triangles: number; drawCalls: number };
  dispose(): void;
}
export type CreateGrassField = (source: GroundSource, renderer: WebGLRenderer) => GrassField | Promise<GrassField>;
