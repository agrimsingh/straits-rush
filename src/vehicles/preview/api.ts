/**
 * Preview studio extension point. Default-export an Exhibit from
 * `src/vehicles/**\/*.exhibit.ts` or `src/render/fx/**\/*.exhibit.ts` and open it with
 * `?standalone=garage&show=<id>`.
 */
import type * as THREE from 'three';
import type { VehicleEnv } from '../core/types';
import type { Vehicle } from '../core/vehicle';
import type { FxHost } from '../../render/fx/core/host';

export interface Studio {
  env: VehicleEnv;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  args: URLSearchParams;
  vehicles: Vehicle[];
  /** Present when fx or vehicles are enabled. Cast `fx.world.items` to BasicItemFeed to script items. */
  fx: FxHost | null;
}

export interface ExhibitInstance {
  object: THREE.Object3D;
  /** Framing radius for the default camera. */
  radius?: number;
  target?: THREE.Vector3Like;
  update?(dt: number, t: number): void;
}

export interface Exhibit {
  id: string;
  /** Vehicles to spawn alongside; default 0. */
  vehicles?: number;
  /** Scenario for those vehicles. */
  scenario?: string;
  fx?: boolean;
  build(s: Studio): ExhibitInstance | Promise<ExhibitInstance>;
}
