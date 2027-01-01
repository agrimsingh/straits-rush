// What the photographic edge and crowd of Maxwell Road hand to the verges. Free of runtime imports.
import type * as THREE from 'three';
import type { PhotoContext } from '../../../lookdev/photo/core/api';

export type Spot = [number, number, number];

/** A run of the barrier line. */
export interface EdgeRun {
  side: 1 | -1; s0: number; s1: number;
  /** Point on the line at s, the direction away from the road and the distance from the centreline. */
  at(s: number): { x: number; y: number; z: number; ox: number; oz: number; d: number };
  /** Height of the footway `e` metres behind the line. */
  walk(s: number, e: number): number;
}

export interface EdgeHost {
  c: PhotoContext; root: THREE.Object3D; runs: EdgeRun[];
  /** Shows or hides the small beds of the edge and their plants. */
  beds(on: boolean): void;
}

export interface CrowdHost {
  home: Spot[];
  move(to: Spot[] | null): void;
}

export const host = { edge: null as EdgeHost | null, crowd: null as CrowdHost | null, changed: null as (() => void) | null };

export function offerEdge(e: EdgeHost): () => void {
  host.edge = e; host.changed?.();
  return () => { if (host.edge === e) { host.edge = null; host.changed?.(); } };
}
export function offerCrowd(c: CrowdHost): () => void {
  host.crowd = c; host.changed?.();
  return () => { if (host.crowd === c) { host.crowd = null; host.changed?.(); } };
}
