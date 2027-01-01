// Shared layout for gameplay data and geometry.
import { pointInRing, type Ring, type Vec2, type Vec3 } from '../_kit/meta';
import { COURTYARD, TIERS } from './plan';
import { CAPSULE_FLOOR, CAPSULE_R, HUB_Y } from './wheel';

/** Top of each storey's slab. */
export const LEVELS = [9, 14.5, 20] as const;
export const SLAB = 1.3;
export const BOARD_Y = HUB_Y - CAPSULE_R + CAPSULE_FLOOR;
export const COLUMN_Z = 13;
export const COLUMN_R = 1.425;
export const STAY_X = 38;
export const STAY_Z = 34;
/** Half length of the boarding deck along the wheel. */
export const DECK_HALF = 20;

const CENTER: Vec2 = [8, 6];

function cast(ring: Ring, dx: number, dz: number): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const ex = q[0] - p[0], ez = q[1] - p[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const px = p[0] - CENTER[0], pz = p[1] - CENTER[1];
    const t = (px * ez - pz * ex) / den, u = (px * dz - pz * dx) / den;
    if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best === Infinity ? 10 : best;
}

/** Resample a ring at matching angles (CCW from above), lightly smoothed. Index 0 points along +X. */
export function radial(ring: Ring, n: number, smooth = 1): [number, number][] {
  const dir = (i: number): Vec2 => { const a = (i / n) * Math.PI * 2; return [Math.cos(a), -Math.sin(a)]; };
  let r = Array.from({ length: n }, (_, i) => { const d = dir(i); return cast(ring, d[0], d[1]); });
  for (let k = 0; k < smooth; k++) r = r.map((v, i) => (r[(i + n - 1) % n] + 2 * v + r[(i + 1) % n]) / 4);
  return r.map((v, i) => { const d = dir(i); return [CENTER[0] + d[0] * v, CENTER[1] + d[1] * v]; });
}

export const stayFoot = (sx: number, sz: number): Vec2 => [sx * STAY_X, sz * STAY_Z];
export const stayHead = (sx: number, sz: number): Vec3 => [sx * 1.3, HUB_Y - 0.6, sz * (COLUMN_Z + 1.6)];

/** Height of the highest slab under (x, z), or 0 on open ground. */
export function roofAt(x: number, z: number): number {
  if (pointInRing(x, z, COURTYARD)) return 0;
  for (let i = 2; i >= 0; i--) if (pointInRing(x, z, TIERS[i])) return LEVELS[i];
  return 0;
}

/** Point where a stay meets the terminal roof. */
export function stayAnchor(sx: number, sz: number): [number, number, number] {
  // The north-west foot lands on the upper roof to stay clear of parking aisle w172474144.
  if (sx < 0 && sz < 0) return [-22, LEVELS[2], -15.8];
  const h = stayHead(sx, sz), f = stayFoot(sx, sz);
  const at = (y: number): [number, number, number] => {
    const k = (h[1] - y) / h[1];
    return [h[0] + (f[0] - h[0]) * k, y, h[2] + (f[1] - h[2]) * k];
  };
  for (const y of [LEVELS[2], LEVELS[1], LEVELS[0]]) {
    const p = at(y);
    if (roofAt(p[0], p[2]) >= y) return p;
  }
  return at(0);
}

export const STAYS: readonly (readonly [number, number])[] = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

/** Split the annulus between two matched rings into sector prisms. */
export function sectors(outer: Ring, inner: Ring, count: number): [number, number][][] {
  const per = 3, n = count * per;
  const O = radial(outer, n, 0), I = radial(inner, n, 0);
  return Array.from({ length: count }, (_, k) => {
    const idx = Array.from({ length: per + 1 }, (_, j) => (k * per + j) % n);
    return [...idx.map((i) => O[i]), ...idx.reverse().map((i) => I[i])].map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
  });
}


/** Boarding platforms run along the wheel between these x, on both sides of the capsule slot. */
export const deckSpan = (side: number): Vec2 => (side > 0 ? [-37, 38] : [-40, 37]);
export const DECK_IN = 3.9;
export const DECK_OUT = 10.5;

/** Long planted bed carrying the freestanding sign beside the entrance. Its local +Z faces outward. */
export const SIGN_BED = { x: -58.5, z: 23.5, yaw: -0.73, len: 12 } as const;
/** Round planter on the other side of the forecourt: x, z, radius. */
export const FORECOURT_BED = [-65.5, -11.5, 2.6] as const;
/** Footprint of the forecourt paving, kept outside the promenade path. */
export const FORECOURT: Ring = [[-56.0,-13.0],[-57.5,-13.8],[-61.0,-15.8],[-64.6,-16.9],[-67.8,-16.6],[-70.5,-14.8],[-72.8,-11.6],[-74.7,-7.8],[-76.1,-3.4],[-76.5,1.1],[-75.8,5.6],[-74.4,10.1],[-72.5,14.6],[-70.3,18.9],[-67.9,23.0],[-65.0,26.7],[-61.6,30.1],[-58.1,32.8],[-54.6,35.0],[-51.5,36.2],[-48.9,36.5],[-46.8,35.3],[-45.1,32.4],[-44.2,30.4],[-44.0,30.0],[-50.0,18.0],[-60.0,6.0]];
export const PALM_BED = [-49.6, 32.2] as const;

/** Width of the paved apron at radial angle `a`; it stops short of the service roads on the north-west side. */
export const apronWidth = (a: number) => {
  const d = ((a % 360) + 360) % 360, ramp = (x: number) => Math.max(0, Math.min(1, x / 15));
  return 0.3 + 3.7 * (d < 90 ? ramp(45 - d) : ramp(d - 125));
};
export function apronRing(o: readonly Vec2[]): [number, number][] {
  return o.map(([x, z], i) => { const dx = x - CENTER[0], dz = z - CENTER[1], l = Math.hypot(dx, dz), w = apronWidth((i / o.length) * 360); return [x + (dx / l) * w, z + (dz / l) * w]; });
}
