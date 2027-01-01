// Shared data shapes between the page probe (window.__vprobe) and tools/eval/visual. No runtime imports.
import type { Vec3 } from '../../../core/math';

export interface Pose { pos: Vec3; target: Vec3; fov?: number }
/** Pixel rectangle [x, y, w, h] in probe resolution, origin top-left. */
export type Rect = [number, number, number, number];

/** Surface classes written to channel B of the G-buffer. */
export const CLS_VOID = 0;
export const CLS_FRONT = 1;
export const CLS_BACK = 2;
/** Glass, alpha-cutout, custom shaders: covers the view but is never judged for backfaces or z-fighting. */
export const CLS_SOFT = 3;
export const CLS_WATER = 4;

/** Bits of the z-fighting mask. */
export const ZF_COPLANAR = 1;
export const ZF_FLICKER = 2;

export interface SurfaceInfo { id: number; name: string; material: string; /** Same key = same appearance. */ look: string }

export interface CamInfo {
  width: number; height: number;
  pos: number[];
  /** camera.matrixWorld elements. */
  world: number[];
  tanY: number; tanX: number; near: number; far: number;
}

/**
 * Encoded G-buffer, rows top-down, deflated and base64'd:
 * ids: Uint32 per pixel (surface id | sub id << 16 | class << 24); depth: Float32 view depth, 0 = nothing.
 */
export interface GBuffer { cam: CamInfo; ids: string; depth: string }

export interface PopHit {
  /** Index into the swept pose list (the pose at which the change appeared). */
  index: number;
  /** Camera of the measurement (pose index-1); `after` is the pose whose scene state is the new one. */
  pose: Pose;
  after: Pose;
  rect: Rect; width: number; height: number;
  /** Fraction of the frame whose geometry changed independently of camera motion. */
  changed: number;
  position: Vec3;
  distance: number;
  kind: 'appear' | 'disappear' | 'change';
  objects: string[];
  events: string[];
  /** PNG data URLs of both states seen from `pose`, and the share of the rect whose colour changed. */
  shots?: { before: string; after: string; visible: number };
}

export interface SampleOpts { holes?: boolean; zfight?: boolean; width?: number }

export interface SampleResult {
  gbuf: GBuffer;
  /** Z-fighting masks: `mask` one byte per pixel (ZF_* bits), `other` Uint16 id of the competing surface. */
  zfight?: { mask: string; other: string };
  surfaces: SurfaceInfo[];
  groundY: number;
  /** Horizontal distance out to which ground is expected to exist. */
  groundRange: number;
  expectGround: boolean;
  inCity: boolean;
  night: number;
  track?: { s: number; traversal?: string; /** Flat [x,y,z,...] grid of drivable road points ahead, `cols` per row; NaN where no road is expected. */ road: (number | null)[]; cols: number };
  stats: { meshes: number; ms: number };
  pending: number;
}

export interface SceneInfo {
  pose: Pose;
  track: string | null;
  inCity: boolean;
  sandbox: boolean;
  loop: boolean;
  landmarks: { id: string; views: { name: string; pose: Pose }[] }[];
  /** Views and paths published by a fixture or by content via ctx.services 'vprobeViews'. */
  presets: ProbePresets | null;
}
export interface ProbePresets { views?: { name: string; pose: Pose }[]; path?: { keys: Pose[]; duration?: number }; /** Whether ground is expected everywhere below the horizon. */ ground?: boolean }

export interface VProbeApi {
  version: number;
  info(): SceneInfo;
  /** Move there, let streaming and LOD settle, optionally advance the clock, and draw `frames`. */
  place(pose: Pose, o?: { advance?: number; frames?: number; timeoutMs?: number }): Promise<{ pending: number; time: number }>;
  sample(o?: SampleOpts): Promise<SampleResult>;
  /** Walk poses at a frozen clock and report geometry changes that camera motion does not explain. */
  sweep(poses: Pose[], o?: { width?: number; minChanged?: number; shots?: number }): Promise<PopHit[]>;
  /** Resolve any ?cam= string or landmark view. */
  resolve(c: { cam?: unknown; view?: string }): Promise<Pose>;
}
