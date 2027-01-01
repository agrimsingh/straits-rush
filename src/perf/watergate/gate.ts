// Decides from the share of the screen covered by water whether the planar reflection is worth drawing.

export const GATE = {
  /** Share of the screen below which the reflection may rest (about 1,000 pixels at 1080p). */
  restBelow: 0.0005,
  /** Share above which a resting reflection returns. */
  wakeAbove: 0.0006,
  /** A resting reflection also returns once water covers this much and has grown by `surge` over the lowest recent reading. */
  surgeAbove: 0.0003,
  surge: 3,
  /** Consecutive low readings before resting. */
  restAfter: 12,
  /** Frames between readings while the reflection draws. A resting one is measured every frame. */
  every: 2,
  /** A reading older than this many frames no longer holds the reflection off. */
  maxAge: 90,
  /** Metres the eye may move in one frame before readings are dropped. */
  cutDist: 25,
  /** Radians the view may turn in one frame before a resting reflection returns. */
  cutTurn: 0.2,
};
export type GatePolicy = typeof GATE;

export class WaterGate {
  readonly policy: GatePolicy = { ...GATE };
  resting = false;
  /** Latest share of the screen covered by water, or -1 before the first reading. */
  share = -1;
  private low = 0;
  private at = -Infinity;
  private floor = 0;

  reset() { this.resting = false; this.share = -1; this.low = 0; this.at = -Infinity; this.floor = 0; }

  /** Frames to wait before the next reading. */
  get interval() { return this.resting ? 1 : this.policy.every; }

  /** Take in the share measured in frame `frame`. */
  record(share: number, frame: number) {
    if (!Number.isFinite(share) || share < 0) { this.reset(); return; }
    this.share = share; this.at = frame;
    const P = this.policy;
    if (this.resting) {
      const surged = share > P.surgeAbove && share > Math.max(this.floor, P.surgeAbove / P.surge) * P.surge;
      if (share > P.wakeAbove || surged) { this.resting = false; this.low = 0; return; }
      // follow the lowest recent reading, drifting up slowly
      this.floor = share < this.floor ? share : this.floor + (share - this.floor) * 0.01;
      return;
    }
    this.low = share < P.restBelow ? this.low + 1 : 0;
    if (this.low >= P.restAfter) { this.resting = true; this.floor = share; }
  }

  /** Whether the reflection rests in frame `frame`. */
  rests(frame: number) {
    if (this.resting && frame - this.at > this.policy.maxAge) this.reset();
    return this.resting;
  }
}
