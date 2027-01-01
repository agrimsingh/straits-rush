import { SIM_DT, tuning } from '../../../sim/kart';

/**
 * Fixed-step accumulator. Independent of the DOM so it can be driven by rAF,
 * a capture script or another host loop.
 */
export class FixedStepper {
  acc = 0;
  readonly dt = SIM_DT;

  /** Interpolation weight between the previous and current tick. */
  get alpha(): number {
    return Math.min(1, Math.max(0, this.acc / this.dt));
  }

  /** Advance by `seconds`. `capped` guards real-time use against a spiral of death. */
  step(seconds: number, tick: () => void, capped = false): number {
    if (!(seconds > 0)) return 0;
    const t = tuning.stage;
    this.acc += capped ? Math.min(seconds, Math.max(this.dt, t.maxFrameDt)) : seconds;
    const limit = capped ? Math.max(1, Math.floor(t.maxTicksPerFrame)) : Infinity;
    let n = 0;
    const eps = 1e-7;
    while (this.acc >= this.dt - eps && n < limit) {
      tick();
      this.acc -= this.dt;
      n++;
    }
    if (this.acc < 0) this.acc = 0;
    // Drop time we could not simulate.
    if (this.acc >= this.dt) this.acc %= this.dt;
    return n;
  }

  reset(): void {
    this.acc = 0;
  }
}

/** requestAnimationFrame driver. Returns a stop function. */
export function startFrameLoop(frame: (dt: number) => void): () => void {
  let last = -1;
  let id = 0;
  let live = true;
  const cb = (now: number) => {
    if (!live) return;
    id = requestAnimationFrame(cb);
    const dt = last < 0 ? 0 : (now - last) / 1000;
    last = now;
    frame(Math.min(dt, Math.max(SIM_DT, tuning.stage.maxFrameDt)));
  };
  id = requestAnimationFrame(cb);
  return () => {
    live = false;
    cancelAnimationFrame(id);
  };
}
