// Layout of the pre-lit interior atlas, shared by the offline baker and the runtime.
import { MOUNTAIN, mountainAt, mix } from './shape';

export const CM_ATLAS = 2048;
/** Radiance stored at full scale. */
export const CM_RANGE = 2.0;
/** Rows of the atlas given to the mountain wrap, and the heights it spans. */
export const CM_MTN = { y: 0, h: 832, y0: 0, y1: 44 };
/** Tall planting groups: 8 x 2 cells. */
export const CM_TALL = { y: 832, w: 256, h: 384, cols: 8, n: 16, mw: 10, mh: 15 };
/** Low planting strips: 4 x 2 cells. */
export const CM_LOW = { y: 1600, w: 512, h: 224, cols: 4, n: 8, mw: 16, mh: 7 };

export const cmAxis = (y: number): [number, number] => {
  const f = Math.min(1.2, Math.max(0, y / MOUNTAIN.h));
  return [MOUNTAIN.c[0] + MOUNTAIN.lean * f, MOUNTAIN.c[1] - 7 * f];
};

/** Radius of the smoothed proxy surface that carries the mountain wrap. */
export function cmMtnR(th: number, y: number) {
  const [cx, cz] = cmAxis(y), v = Math.min(1, Math.max(0, y / MOUNTAIN.h));
  let r = 0;
  for (let k = -2; k <= 2; k++) { const p = mountainAt(th + k * 0.12, v); r += Math.hypot(p[0] - cx, p[2] - cz) / 5; }
  return Math.max(1.5, r + mix(0.5, 1.0, Math.min(1, v * 1.2)));
}
