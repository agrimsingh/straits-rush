/** Contracts between the areas of the phone version. Every service may be absent. */
import type * as THREE from 'three';
import type { Ring } from '../../core/geo';

export interface PhoneLook {
  /** 0 day .. 1 night for the current race. */
  readonly night: number;
  /** Shared uniforms any phone shader may read. Values change with time of day. */
  readonly uniforms: {
    uNight: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    /** x near, y far in metres. */
    uFogRange: { value: THREE.Vector2 };
    uTime: { value: number };
  };
  /** A cheap lit material that follows the scene's light and fog. */
  material(o: { map?: THREE.Texture | null; color?: THREE.ColorRepresentation; vertexColors?: boolean; emissiveMap?: THREE.Texture | null; emissive?: THREE.ColorRepresentation; emissiveIntensity?: number; alphaTest?: number; transparent?: boolean; opacity?: number; side?: THREE.Side; unlit?: boolean }): THREE.Material;
}

export interface PhoneLandmarks {
  /** Landmark ids drawn by the phone version. */
  readonly ids: readonly string[];
  /** Footprints and geo ids that city buildings must leave clear. */
  readonly clear: readonly { id: string; footprint: readonly Ring[]; replaces: readonly string[] }[];
}

export interface PhoneTouch {
  /** Whether controls are on screen. */
  readonly visible: boolean;
  autoAccel: boolean;
}

declare module '../../core/world-types' {
  interface ServiceMap {
    phoneLook: PhoneLook;
    phoneLandmarks: PhoneLandmarks;
    phoneTouch: PhoneTouch;
  }
}

/** System order for phone systems. Providers come before their users. */
export const PHONE_ORDER = { look: -60, load: -55, tex: -50, landmarks: -10, city: -5, track: 0, karts: 10, fx: 40, audio: 90, hud: 115, touch: 120 };
