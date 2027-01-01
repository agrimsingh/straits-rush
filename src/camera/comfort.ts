import { tuning } from '../sim/kart/tuning';
import { clamp, finite } from './spring';

/** Player comfort settings. Backed by tuning.camera, so a tuner and a settings menu stay in sync. */
export interface CameraComfort {
  /** Vertical FOV at top speed in degrees (45..70), or 0 for the default. */
  fovDeg: number;
  /** 0..1 multipliers. */
  fovKick: number;
  shake: number;
  blur: number;
  roll: number;
  /** Turns off shake and roll and damps FOV kick. */
  reducedMotion: boolean;
}

export function getComfort(): CameraComfort {
  const c = tuning.camera;
  return { fovDeg: c.comfortFovDeg, fovKick: c.fovKickScale, shake: c.shakeScale, blur: c.blurScale, roll: c.rollScale, reducedMotion: !!c.reducedMotion };
}

const unit = (v: number) => clamp(finite(v, 1), 0, 1);

export function setComfort(p: Partial<CameraComfort>): CameraComfort {
  const c = tuning.camera;
  if (p.fovDeg !== undefined) {
    const f = finite(p.fovDeg);
    const [lo, hi] = c.comfortFovRange;
    c.comfortFovDeg = f > 0 ? clamp(f, lo, hi) : 0;
  }
  if (p.fovKick !== undefined) c.fovKickScale = unit(p.fovKick);
  if (p.shake !== undefined) c.shakeScale = unit(p.shake);
  if (p.blur !== undefined) c.blurScale = unit(p.blur);
  if (p.roll !== undefined) c.rollScale = unit(p.roll);
  if (p.reducedMotion !== undefined) c.reducedMotion = !!p.reducedMotion;
  return getComfort();
}

/** Effective multipliers after the reduced-motion preset. */
export const kickScale = () => unit(tuning.camera.fovKickScale) * (tuning.camera.reducedMotion ? unit(tuning.camera.reducedMotionKick) : 1);
export const shakeScale = () => (tuning.camera.reducedMotion ? 0 : unit(tuning.camera.shakeScale));
export const blurScale = () => (tuning.camera.reducedMotion ? 0 : unit(tuning.camera.blurScale));
export const rollScale = () => (tuning.camera.reducedMotion ? 0 : unit(tuning.camera.rollScale));
