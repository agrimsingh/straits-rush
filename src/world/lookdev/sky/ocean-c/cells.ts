import * as THREE from 'three';
import { CROWN, PLANT, TEX_H, TEX_W } from './plan';

/** Statistics read off photographs of the tower. */
export const FIT = {
  /** Share of panes with a blind down, and the range of their drop. */
  blind: 0.68, drop: [0.5, 0.95] as const,
  /** Share of office bays lit in the evening. */
  lit: 0.6,
  /** Typical length in bays of one lighting zone and of one run of blinds. */
  zone: 7, run: 5,
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** One texel per bay and storey: R evening light, G blind drop, B warmth of the tenant's lamps, A strength of the storey line. */
export function cellTexture(lit = FIT.lit): THREE.DataTexture {
  const R = rng(2011), d = new Uint8Array(TEX_W * TEX_H * 4);
  let tenant = 0, warm = 0.5, habit = 0.5, left = 0;
  for (let f = 0; f < TEX_H; f++) {
    if (left-- <= 0) { left = Math.floor(R() * 3); tenant = R(); warm = R(); habit = R(); }
    const floorOn = 0.4 * tenant + 0.6 * R();
    const plant = f === PLANT || f === PLANT + 1;
    // The top office storeys under the crown are mostly dark in the evening.
    const share = f >= CROWN + 5 ? 0 : f >= CROWN ? lit * 0.6 : lit;
    const floorLine = 0.7 + 0.3 * R();
    let x = 0;
    while (x < TEX_W) {
      const n = 2 + Math.floor(R() * FIT.zone * 2);
      const score = floorOn * 0.45 + R() * 0.55;
      const on = !plant && share > 0 && score > 0.5 + (0.5 - share) * 0.62;
      const level = on ? 0.4 + 0.6 * R() : 0.0;
      const strip = plant ? 0.5 : floorLine * (on ? 0.8 : R() < 0.2 ? 0.35 : 0.7 + 0.3 * R());
      for (let i = 0; i < n && x < TEX_W; i++, x++) {
        const o = (f * TEX_W + x) * 4;
        const gap = R() < 0.1 ? 0.4 : 0.8 + 0.2 * R();
        d[o] = Math.round(255 * level * gap);
        d[o + 2] = Math.round(255 * warm);
        d[o + 3] = Math.round(255 * strip);
      }
    }
    x = 0;
    const floorHabit = FIT.blind + (habit - 0.5) * 0.5 + (R() - 0.5) * 0.3;
    while (x < TEX_W) {
      const n = 1 + Math.floor(R() * FIT.run * 2), down = R() < floorHabit;
      const drop = FIT.drop[0] + (FIT.drop[1] - FIT.drop[0]) * R();
      for (let i = 0; i < n && x < TEX_W; i++, x++) {
        const v = down ? (R() < 0.05 ? 0.2 : drop + (R() - 0.5) * 0.1) : R() < 0.06 ? 0.4 : 0.08;
        d[(f * TEX_W + x) * 4 + 1] = Math.round(255 * Math.min(1, Math.max(0, v)));
      }
    }
  }
  const t = new THREE.DataTexture(d, TEX_W, TEX_H, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
