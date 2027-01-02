/**
 * Backstop for fetching a race's closing music, counted in driven seconds.
 * Wall-clock timers started with the scene run out behind a long loading screen.
 */
export class LateMusicClock {
  private t = 0;
  private stage = 0;
  private readonly at: [number, number];

  constructor(laps: number) {
    this.at = [(laps > 2 ? 90 : laps === 2 ? 40 : 15), laps >= 2 ? 150 : 30];
  }

  /** Returns the stage now due, or 0. */
  step(dt: number): number {
    if (this.stage >= 2 || !(dt > 0)) return 0;
    this.t += dt;
    if (this.t < this.at[this.stage]) return 0;
    return ++this.stage;
  }
}
