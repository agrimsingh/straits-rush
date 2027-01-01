// Mirror of `gPadang` in roads/ground/material.ts, so near-field blades carry the same mowing
// stripes, leave the painted pitch lines visible and tint the worn goalmouths.

const OX = 2, OZ = -846.1, AX = 0.4762, AZ = -0.8793;

const sm = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function onPadang(x: number, z: number) {
  const ox = x - OX, oz = z - OZ;
  return Math.abs(ox * AX + oz * AZ) < 153 && Math.abs(-ox * AZ + oz * AX) < 61;
}

/** True when the last `padangTurf` point lay close to a painted line. */
export let nearLine = false;

/** Worn share at the last `padangTurf` point, 0..1. */
export let worn = 0;

/** Brightness gain of the turf at (x, z); 0 on a painted line. */
export function padangTurf(x: number, z: number): number {
  const ox = x - OX, oz = z - OZ, qx = ox * AX + oz * AZ, qy = -ox * AZ + oz * AX;
  nearLine = false; worn = 0;
  if (Math.abs(qx) > 150 || Math.abs(qy) > 58) return 1;
  const fx = Math.abs(qx - (qx < 0 ? -68 : 68)), fy = Math.abs(qy);
  const px = fx - 50;
  let d = Math.abs(Math.max(fx - 50, fy - 32));
  if (fy < 32) d = Math.min(d, fx);
  d = Math.min(d, Math.abs(Math.hypot(fx, fy) - 9.15));
  d = Math.min(d, Math.abs(Math.max(-px - 16.5, px, fy - 20)));
  d = Math.min(d, Math.abs(Math.max(-px - 5.5, px, fy - 9)));
  if (d < 0.17) return 0;
  nearLine = d < 1.7;
  worn = (1 - sm(0.3, 1.2, Math.hypot((px + 3) / 5, fy / 7))) * 0.5;
  const t = qx / 12, st = (t - Math.floor(t) - 0.5) * 12;
  return 1 + 0.09 * (sm(-0.3, 0.3, 3 - Math.abs(st)) * 2 - 1);
}
