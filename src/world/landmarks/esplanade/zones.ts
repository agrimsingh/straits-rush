/** Sunshade layout of both shells, fitted per flank from photographs. */
import { type V3, add, dot, cross, len, mul, norm, smooth, sub } from './layout';
import type { Shape } from './shape';

export interface Zone {
  /** 0 = flat closed plating, 1 = slender visors over mostly bare glass. */
  open: number;
  /** Opening direction in degrees from straight down the slope, positive toward the outer (+u) end. */
  dir: number;
  /** Horizontal heading of the opening in degrees from +u toward +w; overrides dir on the end caps. */
  yaw?: number;
  /** Closed crown carrying the LED grid. */
  led: boolean;
}

const bell = (x: number, c: number, r: number) => Math.exp(-(((x - c) / r) ** 2));

type L = [open: number, dir: number, crown: number, yaw?: number];

function concert(u: number, w: number, h: number): L {
  if (w < 0) {
    // South flank. Either side of one clean vertical seam the visors face opposite ways.
    const seam = 0.06 + 0.004 * (h - 10);
    if (u < seam) {
      if (u < -0.88 && w > -16 && h < 14) return [0.8, 0, 0.88, 200];
      return [0.62, -70, 0.8];
    }
    // One unbroken field runs from the seam to the axis at the west end.
    const t = smooth(0.4, 0.9, u);
    return [0.84, 65 - 20 * t, 0.8 + 0.04 * t];
  }
  // North flank. The west half is a single field seen whole from Esplanade Drive; it meets the south field on the axis.
  if (u < -0.68) return [0.75, 0, 0.88, w < 12 ? 190 : 140];
  if (u < -0.4) return [0.62, -60, 0.8];
  return [0.86, 72 - 22 * smooth(0.3, 0.95, u), 0.8 + 0.04 * smooth(0.4, 0.9, u)];
}

function theatre(u: number, w: number, h: number): L {
  // South end: bare-looking glazing up to a thin pale rim.
  if (u < -0.84 + (w > 0 ? 0.08 : 0)) return [1, 0, 0.95, 170];
  // North end, graded up into the crown.
  const north = 0.52 + 0.12 * smooth(4, 22, h) + (w < 0 ? 0.06 : 0.04);
  if (u > north) return [0.6 + 0.15 * smooth(north, north + 0.2, u), 0, 0.9, 0];
  if (w < 0) {
    // West flank: curved open lobe to the south, large closed diamond field in the middle.
    const edge = 0.04 - 0.014 * h;
    if (u < edge) return [0.85, -50, 0.86 + 0.06 * smooth(-0.4, -0.8, u)];
    if (h < 10 * smooth(0.2, 0.5, u)) return [0.55, 40, 0.76];
    return [0.1, 0, 0.76 + 0.1 * bell(u, 0.6, 0.2)];
  }
  // East flank: dense visors over green glass up to mid-length, closed diamonds beyond.
  const edge = 0.02 - 0.006 * (h - 10);
  if (u < edge) return [u < -0.6 ? 0.7 : 0.62, 0, 0.86 + 0.08 * smooth(-0.45, -0.8, u), 40];
  if (u > north - 0.1 && h < 12) return [0.55, 30, 0.78];
  return [0.1, 20, 0.8 + 0.08 * smooth(0.3, 0.6, u)];
}

/** Sunshade zone at a shell point in local coordinates. */
export function zoneAt(sh: Shape, p: V3, n: V3): Zone {
  const u = p[0] / sh.s.A, h = Math.max(0, p[1] - sh.base(p[0])), w = p[2];
  const [open, dir, crown, yaw] = (sh.s.name === 'concert' ? concert : theatre)(u, w, h);
  if (n[1] > crown) return { open: 0, dir: 0, led: true };
  if (open < 0.4) return { open, dir, led: false, yaw };
  // A narrow graded band under the crown.
  const band = sh.s.name === 'theatre' ? (u < -0.6 ? 0.08 : 0.2) : 0.16;
  return { open: 0.5 + (open - 0.5) * smooth(crown, crown - band, n[1]), dir, led: false, yaw };
}

/** Direction a visor opens toward, in the tangent plane of shell point with normal n. */
export function opening(z: Zone, n: V3): V3 {
  let down = sub([0, -1, 0], mul(n, -n[1]));
  if (len(down) < 0.05) down = [0, 0, n[2] < 0 ? -1 : 1];
  down = norm(down);
  if (z.yaw !== undefined) {
    const a = (z.yaw * Math.PI) / 180, h: V3 = [Math.cos(a), 0, Math.sin(a)];
    const d = add(mul(down, 0.75), h);
    return norm(sub(d, mul(n, dot(d, n))));
  }
  let lat = norm(cross(n, down));
  if (n[2] < 0) lat = mul(lat, -1);
  const a = (z.dir * Math.PI) / 180;
  return norm(add(mul(down, Math.cos(a)), lat, Math.sin(a)));
}
