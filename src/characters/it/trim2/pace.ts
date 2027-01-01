/**
 * How often the pose of a pedestrian is worked out again. People close by move every frame; further off,
 * and for those standing about, a pose serves for a few hundredths of a second. Node-safe.
 */

/** Seconds a pose may serve. `d` is the distance scaled to a 55° view. */
export function lasts(d: number, moving: boolean) {
  if (moving) return d < 22 ? 0 : d < 38 ? 0.03 : 0.045;
  return d < 8 ? 0 : d < 20 ? 0.03 : d < 38 ? 0.06 : 0.09;
}

export class Pace<T = unknown> {
  /** Clock and frame of the last pose, and what it was made for. */
  at = -1; frame = -9; key = -1; of: unknown = null;
  right: T | undefined; left: T | undefined; stock: T | null = null;
  /** Whether the pose kept still serves. `id` staggers neighbours. */
  holds(now: number, frame: number, span: number, key: number, of: unknown, id: number) {
    if (span <= 0 || this.frame < frame - 1 || this.key !== key || this.of !== of) return false;
    const age = now - this.at;
    return age >= 0 && age < span * (0.85 + 0.3 * ((id * 0.618) % 1));
  }
  stamp(now: number, frame: number, key: number, of: unknown) { this.at = now; this.frame = frame; this.key = key; this.of = of; }
}
