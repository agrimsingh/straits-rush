/**
 * Seam between the instanced crowd renderer and a renderer for baked characters.
 * The crowd renderer keeps culling, animation choice and foot locking, and offers each nearby figure here.
 */
import type * as THREE from 'three';
import type { QualitySettings } from '../../core/quality';
import type { WorldContext } from '../../core/world-types';
import type { CrowdBuffer, CrowdRenderFrame } from '../../world/crowds/shared/contract';
import type { AnimBank } from '../../world/crowds/people/clips';
import type { Look } from '../../world/crowds/people/looks';
import type { TintName } from './format';

/** Floats per figure in the instance record. */
export const INST = 36;
/**
 * Offsets in the record. With POSE_GLSL and `uniforms`, skinV(poseBone(b), b, v) * scale gives the posed point;
 * rotate by heading about +Y and add position.
 *  0 x,y,z,heading   4 scale,lookRow,partMask,fade   8 iS0   12 iS1   16 iM   20 iO   24 iC
 *  28 crossfade,fan,footL.xy   32 footL.z,footR.xyz
 */

export interface SeamHost {
  ctx: WorldContext;
  /** Parent for anything drawn. */
  root: THREE.Object3D;
  bank: AnimBank;
  /** uAnim, uAnimSize, uOvQ, uOvT, uZoneA (rgb, indoor), uZoneB (skyVis). */
  uniforms: Record<string, THREE.IUniform>;
}

export interface SeamFrame {
  buf: CrowdBuffer;
  frame: CrowdRenderFrame;
  race: boolean;
  /** Triangle allowance of the whole crowd this frame. */
  budget: number;
  /** Debug override from the sandbox, -1 when automatic. */
  forceLod: number;
  /** The Look of a buffer slot, in view or not. */
  lookAt?(slot: number): Look;
  /** True while the camera follows a player on foot, so figures may soon need a smooth fade. */
  focus?: boolean;
}


export interface SeamFigure {
  uid: number; slot: number; look: Look; dist: number; lod: number;
  clip: number; seated: boolean; fresh: boolean;
  /** 0 none, 1 phone, 2 cup, 3..7 utensils and tools (PROP in clips.ts). */
  prop: number; umbrella: boolean;
  /** The instance record is inst[at .. at+INST). Copy what you keep. */
  inst: Float32Array; at: number;
  /** Set by `offer` during a hand-over: the complementary dither weight for the crowd figure. 0 otherwise. */
  handover?: number;
  /** Set by `offer` when it drew the figure elsewhere and wrote that place into the record, so the contact shadow follows. */
  moved?: boolean;
  /** True while the fade in the record clears the view of a followed player, which calls for a smooth blend. */
  veil?: boolean;
}

export interface Assignment {
  /** Index into the set's `characters` and that entry's id. */
  index: number; id: string;
  /** Colours the person wears, sRGB hex numbers. */
  colors: Partial<Record<TintName, number>>;
}

export interface NearLayer {
  /** Furthest crowd LOD offered. Default 1. */
  readonly maxLod?: number;
  /** True when the layer casts its own sun shadows. */
  readonly ownShadow?: boolean;
  begin(f: SeamFrame): void;
  /** Debug stages only: may edit the instance record before either renderer uses it. */
  adjust?(fig: SeamFigure): void;
  /** Called nearest first for every figure in view. A returned Look replaces the crowd figure's colours and cut. */
  dress?(uid: number, look: Look, dist: number, fresh: boolean): Look | null;
  /**
   * The character this person maps to, at any distance and whether or not it is loaded.
   * Accepts the person's own Look or the one `dress` returned for it.
   * Stable for a given Look and set. null when the person keeps the crowd renderer's own figure.
   */
  assign?(look: Look): Assignment | null;
  /** Called nearest first. Return the triangles spent to take the figure over, or -1 to leave it. */
  offer(fig: SeamFigure): number;
  /** How far out figures of the furthest crowd LOD are offered too. 0 or absent for none. */
  readonly keepTo?: number;
  /** Called before a distant figure is worked out. True when the layer draws it again from what it kept of it. */
  keep?(uid: number, slot: number, dist: number): boolean;
  /** Returns draw calls used. */
  end(): number;
  setQuality(q: QualitySettings): void;
  dispose(): void;
}

export type NearLayerFactory = (host: SeamHost) => Promise<NearLayer | null>;
