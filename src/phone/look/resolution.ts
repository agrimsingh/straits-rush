/** Pixel budget and dynamic resolution. Reads frame times only; never queries the GPU. */

/** Most pixels drawn per frame at full scale. */
export const PIXEL_BUDGET = 720_000;
export const MAX_RATIO = 1.75;
export const MIN_RATIO = 0.85;

/** Pixel ratio for a viewport of w x h CSS pixels. */
export function baseRatio(w: number, h: number, dpr: number, cap = MAX_RATIO): number {
  const fit = Math.sqrt(PIXEL_BUDGET / Math.max(1, w * h));
  return Math.max(0.5, Math.min(dpr || 1, cap, Math.max(fit, 0.75)));
}

const STEPS = [1, 0.9, 0.8, 0.72, 0.64];
const WINDOW = 1.5;

export class DynamicResolution {
  enabled = true;
  /** Index into the scale steps. */
  level = 0;
  /** Frame time aimed for, in seconds. */
  target = 1 / 60;
  private acc = 0;
  private n = 0;
  private slow = 0;
  private good = 0;
  private hold = 3;
  private patience = 8;
  private sinceUp = 99;
  /** Frame time before the last step down, to tell whether it helped. */
  private before = 0;
  private misses = 0;
  private floor = STEPS.length - 1;

  get scale() { return STEPS[this.level]; }

  /** Limit how far down the steps may go. */
  setMinScale(s: number) {
    let f = 0;
    while (f < STEPS.length - 1 && STEPS[f + 1] >= s - 1e-3) f++;
    this.floor = f;
    if (this.level > f) this.level = f;
  }

  /** Ignore the next moments, e.g. while a race settles in. */
  settle(sec = 3) { this.hold = sec; this.acc = this.n = this.slow = this.good = 0; this.before = 0; }

  reset() { this.level = 0; this.patience = 8; this.misses = 0; this.settle(); }

  /** Feed one frame. Returns true when the scale changed. */
  frame(dt: number): boolean {
    if (!this.enabled || dt <= 0) return false;
    if (this.hold > 0) { this.hold -= dt; return false; }
    // Single hitches (loading, tab switches) say nothing about fill cost.
    this.acc += Math.min(dt, this.target * 3); this.n++;
    if (this.acc < WINDOW) return false;
    const avg = this.acc / this.n, span = this.acc;
    this.acc = this.n = 0;
    this.sinceUp += span;

    if (this.before > 0) {
      const was = this.before;
      this.before = 0;
      const capped = this.target < 0.03 && Math.abs(avg - 1 / 30) < 0.0025 && Math.abs(was - 1 / 30) < 0.0025;
      this.misses = capped ? this.misses + 1 : 0;
      if (this.misses >= 2) {
        // The display is held at 30 Hz (battery saver): give the pixels back and aim for that.
        this.misses = 0;
        this.level = Math.max(0, this.level - 2);
        this.target = 1 / 30;
        this.settle(2);
        return true;
      }
    }

    if (avg > this.target * 1.18) {
      this.good = 0;
      if (++this.slow >= 2 && this.level < this.floor) {
        this.slow = 0;
        if (this.sinceUp < 10) this.patience = Math.min(60, this.patience * 2);
        this.before = avg;
        this.level++;
        this.hold = 1;
        return true;
      }
    } else {
      this.slow = 0;
      if (avg < this.target * 1.06) {
        this.good += span;
        this.misses = 0;
        if (this.good >= this.patience && this.level > 0) {
          this.good = 0; this.sinceUp = 0; this.level--; this.hold = 1;
          return true;
        }
      } else this.good = 0;
    }
    return false;
  }
}
