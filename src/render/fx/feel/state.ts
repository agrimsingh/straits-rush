import { feelEnabled as shared, type FeelPart } from '../../../core/feel';
import { clamp, damp, lerp } from '../../../core/math';
import { tuning } from '../../../sim/kart/tuning';

export type FeelTuning = typeof tuning.feelFx;

/** Effects-side view of the shared switch in src/core/feel.ts. */
export function feelEnabled(search: string, part: FeelPart = 'fx'): boolean {
  return shared(part, search);
}

export interface Comfort { motion: number; pulse: number; reduced: boolean; shake: number; kick: number }

/** Scales for screen motion and impact pulses after the player's comfort settings. */
export function comfortOf(cam: { blur?: number; reducedMotion?: boolean; shake?: number; fovKick?: number } | undefined, ui: { motionBlur?: boolean; reducedMotion?: boolean } | undefined, t: FeelTuning = tuning.feelFx): Comfort {
  const reduced = !!cam?.reducedMotion || !!ui?.reducedMotion;
  const blur = clamp(Number.isFinite(cam?.blur) ? cam!.blur! : 1, 0, 1);
  const unit = (v: number | undefined) => (reduced ? 0 : clamp(Number.isFinite(v) ? v! : 1, 0, 1));
  return { reduced, motion: reduced || ui?.motionBlur === false ? 0 : blur, pulse: reduced ? t.reducedPulse : 1, shake: unit(cam?.shake), kick: unit(cam?.fovKick) };
}

/** Blur length for a camera speed signal that already includes the comfort scale. */
export function blurFor(speedFx: number, surge: number, motion: number, t: FeelTuning = tuning.feelFx): number {
  if (motion <= 0) return 0;
  const c = tuning.camera, cruise = Math.max(0.01, c.speedFxCruise), boost = Math.max(cruise + 0.01, c.speedFxBoostMin);
  const raw = clamp(speedFx / motion, 0, 1);
  const lo = clamp(raw / cruise, 0, 1);
  const k = 0.75 * clamp((raw - cruise) / (boost - cruise), 0, 1) + 0.25 * clamp((raw - boost) / Math.max(0.01, 1 - boost), 0, 1);
  return (lerp(t.blurCruise * lo * lo, t.blurBoost, k) + t.blurSurge * surge) * motion;
}

/** Envelopes for the boost surge and the impact pulse. */
export class Envelopes {
  surge = 0;
  private hit = 0;
  private hitAge = 9;
  private since = 9;

  ignite(k: number) { this.surge = Math.max(this.surge, clamp(k, 0, 1.3)); }

  /** Start an impact pulse of strength 0..1. Returns whether it was taken. */
  impact(k: number, t: FeelTuning = tuning.feelFx, synced = false): boolean {
    if (k < t.pulseMin) return false;
    // The camera applies its own cooldown; only guard against strobing.
    if (this.since < (synced ? 0.25 : t.pulseCooldown) && k < this.hit + 0.3) return false;
    this.hit = clamp(k, 0, 1); this.hitAge = 0; this.since = 0;
    return true;
  }

  step(dt: number, t: FeelTuning = tuning.feelFx) {
    this.surge = damp(this.surge, 0, 3 / Math.max(0.05, t.surgeTime), dt);
    if (this.surge < 0.01) this.surge = 0;
    this.hitAge += dt; this.since += dt;
  }

  reset() { this.surge = 0; this.hit = 0; this.hitAge = this.since = 9; }

  pulse(t: FeelTuning = tuning.feelFx) {
    const u = this.hitAge / Math.max(0.05, t.pulseTime);
    if (u >= 1) return 0;
    const f = 1 - u * u * (3 - 2 * u);
    return this.hit * f * Math.min(1, 0.6 + this.hitAge * 12);
  }
}

/** Signals the camera feel layer publishes as `cameraFx.feel`. Screen directions: +x right, +y up. */
export interface CamFeel {
  speed: number; vibration: number; surge: number; drift: number;
  impact: number; impactX: number; impactY: number; impactKind: string; impactCount: number; crash: number;
}

/** Follows the camera layer's signals and turns them into inputs for the screen pass. */
export class CamSync {
  private src: CamFeel | null = null;
  private seen = 0;
  /** Unit screen direction the latest impact came from, or zero. */
  dirX = 0; dirY = 0;

  /** Call once per frame after the camera moved. Returns the strength of a new impact, or 0. */
  track(f: CamFeel | undefined, c: Comfort): number {
    if (!f) { this.src = null; return 0; }
    if (f !== this.src) { this.src = f; this.seen = f.impactCount; return 0; }
    if (f.impactCount === this.seen) return 0;
    this.seen = f.impactCount;
    if (c.shake <= 0) return 0;
    const x = f.impactX / c.shake, y = f.impactY / c.shake;
    this.dirX = clamp(x, -1, 1); this.dirY = clamp(y, -1, 1);
    return clamp(f.impact / c.shake, 0, 1) * (f.impactKind === 'bump' ? 0.7 : 1);
  }
}

/** Blur length when the camera layer also adds to `speedFx`. */
export function syncedBlur(speedFx: number, f: CamFeel, c: Comfort, t: FeelTuning = tuning.feelFx): number {
  if (c.motion <= 0) return 0;
  const cam = (tuning as { feelCam?: { cruiseFx: number; surgeFx: number } }).feelCam;
  const surge = clamp(f.surge, 0, 1);
  // Take back what the camera added, since the surge is applied here on the camera's own curve.
  const added = cam ? (cam.cruiseFx * clamp(f.speed, 0, 1) + cam.surgeFx * surge) * c.motion : 0;
  const steady = blurFor(Math.max(0, speedFx - added), 0, c.motion, t);
  return Math.min(t.camBlurMax * c.motion, steady * t.camBlurScale + (t.blurSurge * t.camSurge * surge + t.camVibe * clamp(f.vibration, 0, 1)) * c.motion);
}
