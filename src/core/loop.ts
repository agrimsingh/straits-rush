import { SIM_DT } from '../sim/types';

/** Fixed-timestep accumulator. Returns the interpolation alpha after stepping. */
export class FixedLoop {
  acc = 0;
  timeScale = 1;
  constructor(public maxSteps = 8) {}
  advance(dt: number, step: () => void): number {
    this.acc += Math.min(dt, 0.1) * this.timeScale;
    let n = 0;
    while (this.acc >= SIM_DT && n < this.maxSteps) { step(); this.acc -= SIM_DT; n++; }
    if (n === this.maxSteps) this.acc = Math.min(this.acc, SIM_DT);
    return this.acc / SIM_DT;
  }
}
