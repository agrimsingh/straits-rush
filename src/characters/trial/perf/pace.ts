/** Spreads the casting of new spectators over several frames. Node-safe. */

export const PACE = {
  /** Milliseconds a frame spends casting people in view. */
  viewMs: 0.4,
  /** Milliseconds a frame spends casting people before they come into view. */
  aheadMs: 0.12,
  /** People nearer than this are cast at once, up to `nowMost` of them. */
  now: 30,
  nowMost: 150,
  /** Frames within which a backlog of waiting people is cleared. */
  drain: 10,
  /** Seconds over which a person who waited fades in. */
  fade: 0.15,
  /** Fewest people cast in a frame. */
  least: 24,
  /** Metres beyond the draw distance within which people are cast ahead. */
  margin: 40,
  /** Slots looked at per frame for people to cast ahead. */
  scan: 192,
};

export class CastPacer {
  private t0 = 0;
  private spent = 0;
  private n = 0;
  private each = 0.004;
  private limit = 100;
  private floor = PACE.least;
  private ahead = 30;
  private left = PACE.drain;
  private paced = false;
  /** People turned away this frame. */
  deferred = 0;
  constructor(readonly on = true, private clock: () => number = () => performance.now()) {}

  /** Starts a frame. With `paced` false everyone in view is cast at once. */
  begin(paced = true) {
    // Browser clocks are coarse, so the cost of one cast is averaged over many.
    if (this.n >= 16) this.each += (Math.min(0.05, Math.max(0.001, this.spent / this.n)) - this.each) * 0.3;
    this.left = this.deferred === 0 ? PACE.drain : Math.max(1, this.left - 1);
    this.floor = Math.max(PACE.least, Math.ceil(this.deferred / this.left));
    this.limit = Math.max(this.floor, Math.round(PACE.viewMs / this.each));
    this.ahead = Math.max(6, Math.round(PACE.aheadMs / this.each));
    this.paced = this.on && paced;
    this.n = 0; this.spent = 0; this.deferred = 0;
  }

  /** Whether a new person at distance `d` may be cast now. Ask nearest first. */
  allow(d: number): boolean {
    if (!this.paced || this.n < this.limit || (d < PACE.now && this.n < PACE.nowMost)) return true;
    this.deferred++;
    return false;
  }
  /** Whether there is time left to cast ahead. */
  get spare() { return this.on && this.deferred === 0 && this.n < this.ahead; }
  /** False while people in view are waiting. */
  get idle() { return this.on && this.deferred === 0; }

  start() { this.t0 = this.clock(); }
  stop() {
    this.spent += this.clock() - this.t0; this.n++;
    // The first casts of a session cost far more than the estimate.
    if (this.n >= this.floor && this.spent > PACE.viewMs * 2) this.limit = this.n;
  }
}
