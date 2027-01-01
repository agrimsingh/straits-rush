import { DataUtils } from 'three';

const half = (v: number) => DataUtils.fromHalfFloat(DataUtils.toHalfFloat(v));
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** The exposure target when the frame cannot move it, as with a closed window or no strength. NaN otherwise. */
export function pinnedTarget(strength: number, lo: number, hi: number, trim: number): number {
  if (lo === hi) return lo;
  return strength === 0 && lo < hi ? clamp(-trim, lo, hi) : NaN;
}

/** Follows the adaptation shader on the CPU for as long as its target stays pinned. */
export class PinnedExposure {
  /** Current value, or NaN while only the GPU knows it. */
  ev = NaN;
  private target = NaN;
  private steady = 0;
  /** Counts spells of one pinned target, so a reading from an earlier spell is not adopted. */
  spell = 0;

  get known() { return !Number.isNaN(this.ev); }

  step(target: number, dt: number, snap: boolean, hold: boolean): number {
    if (target !== this.target) { this.target = target; this.steady = 0; this.spell++; } else this.steady += dt;
    if (Number.isNaN(target)) return (this.ev = NaN);
    if (snap) return (this.ev = half(target));
    if (!this.known || hold) return this.ev;
    let d = target - this.ev;
    d = Math.sign(d) * Math.max(Math.abs(d) - 0.03, 0);
    const s = d * (1 - Math.exp(-dt * (d > 0 ? 1.1 : 2.4)));
    return (this.ev = half(this.ev + clamp(s, -3 * dt, 3 * dt)));
  }

  /** Adopt a reading taken during `spell` once adaptation has come to rest. */
  settle(ev: number, spell: number) {
    if (spell === this.spell && !this.known && this.steady > 1 && Math.abs(ev - this.target) <= 0.035) this.ev = ev;
  }
}
