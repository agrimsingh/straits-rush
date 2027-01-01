import type { Tuning } from '../sim/kart/tuning';

export type InputTuning = Tuning['input'];

export const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);

function rescale(v: number, lo: number, hi: number): number {
  return clamp01((v - lo) / Math.max(1e-3, hi - lo));
}

function shapeAxis(v: number, axial: number, curve: number): number {
  const m = rescale(Math.abs(v), axial, 1);
  if (m === 0) return 0;
  const out = Math.pow(m, Math.max(0.1, curve));
  return v < 0 ? -out : out;
}

/**
 * Shape a raw stick (screen convention: +x right, +y down) into kart convention
 * (+steer left, +pitch forward).
 */
export function shapeStick(x: number, y: number, t: InputTuning, out: { steer: number; pitch: number }, deadzone = t.deadzone, sensitivity = 1): void {
  out.steer = 0;
  out.pitch = 0;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const r = Math.hypot(x, y);
  const mag = rescale(r, deadzone, t.outerDeadzone);
  if (mag === 0) return;
  const ux = x / r;
  const uy = y / r;
  // Stretch the circular gate towards a square so a full diagonal keeps enough steer for fast drift charge.
  const square = 1 / Math.max(Math.abs(ux), Math.abs(uy));
  const gain = mag * (1 + (square - 1) * clamp01(t.diagonalExpand));
  const sx = shapeAxis(ux * gain, t.axialDeadzone, t.steerCurve / sensitivity);
  const sy = shapeAxis(uy * gain, t.axialDeadzone, t.pitchCurve);
  out.steer = sx === 0 ? 0 : -sx;
  out.pitch = sy === 0 ? 0 : -sy;
}

/** Move a digital-driven axis value toward `target`. Rates are in units per second. */
export function rampAxis(v: number, target: number, dt: number, up: number, down: number, reverse: number, kick: number): number {
  if (v === target) return v;
  if (target !== 0 && v * target < 0) {
    // Counter-steer: sweep back through centre quickly, then carry leftover time into the rise.
    const need = Math.abs(v) / Math.max(1e-3, reverse);
    if (need > dt) return v - Math.sign(v) * reverse * dt;
    return rampAxis(0, target, dt - need, up, down, reverse, kick);
  }
  if (target === 0 || Math.abs(target) < Math.abs(v)) {
    const step = Math.max(0, down) * dt;
    return Math.abs(target - v) <= step ? target : v + Math.sign(target - v) * step;
  }
  const dir = Math.sign(target);
  const mag = Math.min(Math.abs(target), Math.max(Math.abs(v) + Math.max(0, up) * dt, kick));
  return dir * mag;
}

/** Keyboard steering inside an established drift. */
export class DriftKeys {
  value = 0;
  private inside = 0;
  private heldFor = 0;
  private last = 0;

  enter(v: number, inside: number): void {
    this.value = v;
    this.inside = inside;
    this.heldFor = 0;
    this.last = 0;
  }

  /**
   * A press steps at once to a mid deflection (higher inward, where charge builds) and eases on
   * to full lock while held. Release decays to neutral.
   */
  step(dir: number, dt: number, soft: boolean, t: InputTuning): number {
    if (dir !== this.last) {
      this.heldFor = 0;
      this.last = dir;
    }
    const keep = Math.exp(-t.keyDriftReturn * dt);
    if (dir === 0) {
      this.value *= keep;
      if (Math.abs(this.value) < 0.02) this.value = 0;
      return this.value;
    }
    this.heldFor += dt;
    let m = this.value * dir;
    if (m < 0) {
      m = Math.min(0, m + t.keyDriftReverse * dt);
    } else {
      const start = dir === this.inside ? t.keyDriftTap : t.keyDriftOutTap;
      const u = clamp01(this.heldFor / Math.max(0.01, t.keyDriftFullTime));
      // Soft steer goes straight to its fixed deflection.
      const goal = soft ? t.softSteerDrift : start + (1 - start) * u;
      m = m > goal ? goal + (m - goal) * keep : goal;
    }
    this.value = m === 0 ? 0 : dir * m;
    return this.value;
  }
}
