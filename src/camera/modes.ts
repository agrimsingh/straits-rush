import { tuning } from '../sim/kart/tuning';
import type { KartMode, KartState } from '../sim/kart/types';

const DEG = Math.PI / 180;

/**
 * Adjustments layered over the base chase rig. Every field is eased, so a profile
 * may switch abruptly without popping.
 */
export interface CameraAdjust {
  /** Metres added to follow distance and camera height. */
  distance: number;
  height: number;
  /** Metres the eye shifts to the left of the kart. */
  side: number;
  /** Degrees added to the field of view. */
  fovDeg: number;
  /** Radians added to the rig pitch (+ = nose up). */
  pitch: number;
  /** Radians of extra downward view, mostly by raising the eye over the kart. */
  tilt: number;
  /** Radians added to the followed yaw (+ = left). */
  yaw: number;
  /** Radians of roll (+ = top of frame tilts left). */
  roll: number;
}

export const ADJUST_KEYS = ['distance', 'height', 'side', 'fovDeg', 'pitch', 'tilt', 'yaw', 'roll'] as const;

export function makeAdjust(): CameraAdjust {
  return { distance: 0, height: 0, side: 0, fovDeg: 0, pitch: 0, tilt: 0, yaw: 0, roll: 0 };
}

/** Vertical follow behaviour for a mode. */
export interface VerticalProfile {
  /** True when the kart is off the road and follows velocity rather than the surface normal. */
  flying: boolean;
  lag: number;
  /** Lag of yaw as a multiple of the base lag. */
  yawScale: number;
}

export const isSpecialMode = (m: KartMode) => m === 'glide' || m === 'rail' || m === 'wall';

export function verticalProfile(k: KartState, mode: KartMode): VerticalProfile {
  const c = tuning.camera;
  switch (mode) {
    case 'ground':
      return { flying: false, lag: k.onWater ? c.waterLag : c.groundLag, yawScale: 1 };
    case 'countdown':
    case 'recover':
      return { flying: false, lag: c.groundLag, yawScale: 1 };
    case 'air':
      return { flying: true, lag: c.airLag, yawScale: 1 };
    case 'knocked': {
      const flying = k.groundDist > 0.05 || k.airTime > 0;
      return { flying, lag: flying ? c.airLag : c.groundLag, yawScale: 1 };
    }
    case 'glide':
      return { flying: true, lag: c.glideLag, yawScale: 1.4 };
    case 'rail':
      return { flying: false, lag: c.groundLag * 1.5, yawScale: 1 };
    case 'wall':
      return { flying: false, lag: c.airLag * 0.6, yawScale: 1.8 };
    default: {
      const never: never = mode;
      void never;
      return { flying: true, lag: c.airLag, yawScale: 1 };
    }
  }
}

const lim = (v: number, m: number) => (Number.isFinite(v) ? Math.max(-m, Math.min(m, v)) : 0);

/**
 * Baseline adjustments for each mode. `flightPitch` is the travel pitch in radians;
 * `yaw` is the camera yaw. Writes into `out`.
 */
export function modeAdjust(k: KartState, yaw: number, flightPitch: number, out: CameraAdjust): CameraAdjust {
  const c = tuning.camera;
  for (const key of ADJUST_KEYS) out[key] = 0;
  switch (k.mode) {
    case 'countdown':
    case 'ground':
    case 'air':
    case 'recover':
    case 'knocked':
      break;
    case 'glide':
      out.distance = c.glideDistance;
      out.height = c.glideHeight;
      out.fovDeg = c.glideFovDeg;
      out.pitch = flightPitch * c.glidePitchFollow;
      out.tilt = c.glideLookDownDeg * DEG;
      break;
    case 'rail':
      out.distance = c.railDistance;
      out.height = c.railHeight;
      out.fovDeg = c.railFovDeg;
      out.pitch = flightPitch * c.railPitchFollow;
      // Extrapolate along the rail's curvature.
      out.yaw = lim(k.yawRate * c.railLookahead, 20 * DEG);
      break;
    case 'wall': {
      // Stand off from the wall. The traversal moves publish ext.wallSide (+1 = wall on the left);
      // failing that, infer it from `up` pointing out of the surface.
      const side = k.ext?.wallSide;
      const away = side ? -Math.sign(side) : lim(k.up.x * -Math.cos(yaw) + k.up.z * Math.sin(yaw), 1);
      out.distance = c.wallDistance;
      out.height = c.wallHeight;
      out.fovDeg = c.wallFovDeg;
      out.side = away * c.wallSideOffset;
      out.roll = away * c.wallRollDeg * DEG;
      break;
    }
    default: {
      const never: never = k.mode;
      void never;
    }
  }
  return out;
}
