import { Color } from 'three';

/** sRGB hex to linear, easing off the most saturated paints and holding whites near 0.7. */
export const lin = (c: number, rich = false) => {
  const k = new Color(c), l = 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b;
  const sat = 1 - Math.min(k.r, k.g, k.b) / Math.max(k.r, k.g, k.b, 1e-3), d = rich ? 0 : 0.15 * sat * sat;
  return k.setRGB(k.r + (l - k.r) * d, k.g + (l - k.g) * d, k.b + (l - k.b) * d).multiplyScalar(0.92);
};
