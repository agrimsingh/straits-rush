import type { KartEvent, KartState, Vec3 } from '../sim/kart/types';
import type { CameraAdjust } from './modes';

/** Renderer-agnostic camera output. */
export interface CameraPose {
  pos: Vec3;
  target: Vec3;
  up: Vec3;
  /** Vertical field of view in degrees. */
  fovDeg: number;
  /** 0..1 strength hint for radial blur / speed lines. */
  speedFx: number;
  /** True on the frame the view cut (reset, respawn, teleport, look back). Drop temporal history. */
  cut?: boolean;
}

export interface ChaseCameraOptions {
  /** Optional: true if the segment a->b is blocked; return the free fraction 0..1. */
  clearance?: (a: Vec3, b: Vec3) => number;
  /** Optional ground height under a point so the camera never dips below terrain. */
  groundAt?: (x: number, y: number, z: number) => number | null;
  /** Optional reference speed for normalisation. Defaults to tuning.camera.refSpeed * kart.speedScale. */
  topSpeed?: number;
  /** Optional: metres the end b of segment a->b should rise to see over low barriers. */
  riseOver?: (a: Vec3, b: Vec3) => number;
  /** Optional: sideways push (x, z in metres) that keeps the eye `radius` away from nearby walls. */
  keepOut?: (eye: Vec3, radius: number) => { x: number; z: number } | null;
  /** Optional override of the FOV at top speed (degrees); speed and boost kicks still apply. */
  baseFovDeg?: number;
  /** Optional viewport aspect; narrow views get a wider vertical FOV. */
  aspect?: number;
  /** Optional height above the road that a recovery shot must show, when the carrier flies lower than the default. */
  recoverTop?: number;
  /** Optional per-frame edit of the mode adjustments; the result is eased. Extension point for later moves. */
  adjust?: (kart: KartState, adjust: CameraAdjust) => void;
}

export interface ChaseCamera {
  readonly pose: CameraPose;
  /** Feed sim events for the followed kart (or all karts; others are ignored). */
  onEvent(e: KartEvent): void;
  /** Add shake trauma, 0..1. */
  shake?(amount: number): void;
  /**
   * Advance by dt seconds. `kart` should already be interpolated between sim ticks.
   * `topSpeed` is the reference speed used for normalisation.
   */
  update(kart: KartState, dt: number, lookBack?: boolean): CameraPose;
  /** Cut immediately to the rest pose behind the kart. */
  reset(kart: KartState): CameraPose;
}
