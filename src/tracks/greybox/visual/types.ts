import type * as THREE from 'three';
import type { GreyboxLayout } from '../layout/types';

export interface GreyboxVisual {
  root: THREE.Object3D;
  /** Per frame. `focus` is the followed kart position. */
  update(dt: number, camera: THREE.Camera, focus: THREE.Vector3): void;
  /** Optional: install sky, lights, fog and environment on the scene. */
  installLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void;
  sunDir: THREE.Vector3;
  dispose(): void;
}

export type BuildGreyboxVisual = (layout: GreyboxLayout) => GreyboxVisual;
