/**
 * Effect plugins. Default-export an FxPlugin from `src/render/fx/<area>/<name>.fx.ts`.
 * The same plugin runs in races and in the scripted preview (`?standalone=garage&fx=<scenario>`).
 */
import type * as THREE from 'three';
import type { EnvState, QualitySettings, RaceSession, Services } from '../../../core/world-types';
import type { Vec3 } from '../../../core/math';
import type { TimedSimEvent } from '../../../sim/events';
import type { LightInfo } from '../../../vehicles/core/renderBridge';
import type { ItemFeed } from '../../../vehicles/core/items';
import type { VehicleView } from '../../../vehicles/core/types';

export interface FxWorld {
  /** World-space parent for effect objects. */
  root: THREE.Group;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  env: EnvState;
  quality: QualitySettings;
  /** Particle density multiplier, from ctx.quality.density.fx. */
  density: number;
  vehicles: readonly VehicleView[];
  /** Index of the followed vehicle. */
  focus: number;
  /** The race, or null in the scripted preview. */
  race: RaceSession | null;
  /** Item entities, per-kart effects and item events. */
  items: ItemFeed;
  /** Scene lighting and exposure compensation, refreshed each frame. */
  light: LightInfo;
  services?: Services;
  /** Subscribe to sim events (scripted in the preview). */
  on(fn: (e: TimedSimEvent) => void): void;
  /** Ground height under a point, or null. */
  groundAt(p: Vec3): number | null;
  /** Deterministic random 0..1. */
  random(): number;
}

export interface FxInstance {
  update(dt: number, time: number): void;
  /** After the camera moved this frame. */
  lateUpdate?(dt: number, time: number): void;
  dispose(): void;
}

export interface FxPlugin {
  id: string;
  order?: number;
  create(w: FxWorld): FxInstance;
}

/** `ctx.services.get('fx')`: lets other systems fire named bursts registered by plugins. */
export type FxBurst = (pos: Vec3, o?: { scale?: number; color?: string | number; dir?: Vec3; kart?: number; item?: string }) => void;
export interface FxService { burst(name: string, pos: Vec3, o?: Parameters<FxBurst>[1]): void }

const bursts = new Map<string, FxBurst>();
export function registerBurst(name: string, fn: FxBurst): () => void {
  bursts.set(name, fn);
  return () => { if (bursts.get(name) === fn) bursts.delete(name); };
}
export const fxService: FxService = { burst: (n, p, o) => bursts.get(n)?.(p, o) };

declare module '../../../core/world-types' {
  interface ServiceMap { fx: FxService }
}
