/** The ground under nightwalk's people: measured ahead of time where it was, sampled live elsewhere. Node-safe. */
import { HeightField } from '../nightwalk/floor';
import type { Relief } from '../pedfit/relief';

const RING = [0.2, 0, -0.2, 0, 0, 0.2, 0, -0.2];

export class MeasuredField extends HeightField {
  constructor(readonly relief: Relief) { super(); }

  override at(x: number, y: number, z: number) {
    const R = this.relief;
    return R.covers(x, y, z) ? y + R.lift(x, z, y) : super.at(x, y, z);
  }
  override vouches(x: number, y: number, z: number) { return this.relief.covers(x, y, z) && this.relief.level(x, z); }
  override open(x: number, y: number, z: number) {
    const R = this.relief;
    if (!R.covers(x, y, z)) return super.open(x, y, z);
    return this.roomy(x, z);
  }
  override clear(x: number, y: number, z: number) {
    return this.relief.covers(x, y, z) ? this.roomy(x, z) : super.clear(x, y, z);
  }
  override level(x: number, y: number, z: number) {
    const R = this.relief;
    if (!R.covers(x, y, z)) return super.level(x, y, z);
    const g = R.ground(x, z);
    if (g !== g) return false;
    for (let k = 0; k < 8; k += 2) if (Math.abs(R.ground(x + RING[k]!, z + RING[k + 1]!) - g) > 0.12) return false;
    return true;
  }
  private roomy(x: number, z: number) {
    const R = this.relief;
    if (!R.open(x, z)) return false;
    for (let k = 0; k < 8; k += 2) { const g = R.ground(x + RING[k]!, z + RING[k + 1]!); if (g !== g) return false; }
    return true;
  }
}
