// Synthetic ground for testing: lawn with a bare clearing, a slope, and patches of every cover class.
import type { SurfaceSource } from '../scatter';
import { COVER } from '../../core/placement';

const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const enc = (c: number, d = 15) => (c << 4) | d;

/** Slope rises toward -z beyond z = -12. Layout along x: shade | lawn | rough | wet. */
export function syntheticGround(): SurfaceSource & { bump(): void; off: boolean } {
  let v = 1;
  return {
    off: false,
    bump() { v++; },
    version: () => v,
    height(x, z) {
      if (Math.abs(x) > 120 || Math.abs(z) > 120) return NaN;
      return sm(12, 34, -z) * 5 + 0.25 * Math.sin(x * 0.15) * Math.sin(z * 0.12);
    },
    surface(x, z) { return Math.hypot(x - 3, z + 4) < 2.6 || Math.abs(z - 14) < 1.2 ? 'walk' : 'grass'; },
    cover(x, z) {
      if (this.off) return 0;
      if (Math.hypot(x - 3, z + 4) < 2.6) return 0; // clearing
      if (Math.abs(z - 14) < 1.2) return 0; // path
      const j = Math.sin(z * 0.4) * 1.2;
      if (x + j < -14) return x < -24 ? enc(COVER.litter) : enc(COVER.shade);
      if (x + j > 30) return enc(COVER.wet);
      if (x + j > 14) return enc(COVER.rough);
      return enc(COVER.lawn);
    },
  };
}
