// Lets dressing built on top of this streetscape adjust it while it is built.
import type * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Buf } from '../../../lookdev/stretch/dress/geo';
import type { Shared } from '../../../lookdev/trials/fixtures2/share';
import type { Pen, Xf } from './kit';
import type { Lamp, Street } from './scene';

/** One roof as built: frame with +z toward the road, extents and the vertex ranges it wrote. */
export interface Roof {
  kind: 'link' | 'shelter';
  g: Pen; f: Xf; roof: Xf;
  half: number; x0: number; x1: number;
  /** Depth behind and in front of the frame's axis. */
  back: number; front: number;
  /** Clear height, bays and bay length. */
  H: number; n: number; bay: number;
  /** First vertex of the paving and of the structure, and the end of the structure. */
  v0: number; v1: number; v2: number;
}

export interface Hook {
  /** Before the bake. */
  shape(st: Street): void;
  /** After each chunk is baked. */
  lit(b: Buf, st: Street): void;
  /** Once built. Returns the cleanup. */
  live(st: Street, S: Shared): () => void;
}

export const hooks: { get: ((ctx: WorldContext, race: RaceSession) => Promise<Hook | null>) | null } = { get: null };

/** The built streetscape, lent to dressing that adds planting of its own in the same material. */
export interface Lent {
  st: Street; S: Shared; root: THREE.Object3D; material: THREE.Material;
  /** Bakes the street's light into a buffer. */
  bake(b: Buf, lamps: Lamp[]): void;
}
export const lent: { live: Lent | null } = { live: null };
