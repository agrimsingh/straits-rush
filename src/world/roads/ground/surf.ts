import type { MeshBuilder } from '../kit/mesh';

/** Custom channel for terrain, cover overlays, masonry and decks. */
export const CHANNEL = 'ground:flat';

/**
 * Vertex layout on CHANNEL:
 *  uv      metres (pattern space)
 *  color   rgb tint * 0.5 (so tints reach 2), a = ambient occlusion
 *  surf.x  material id + 32 * lift level (0..3) + 128 water staining + 256 upright + 512 (adds 4 lift levels)
 *          + 1024 shore lighting + 2048 * style
 *  surf.y  night illumination from nearby promenade lights (0..)
 */
export const M = {
  terrain: 0,
  granite: 1, // large promenade slabs
  sett: 2, // small pavers
  brick: 3, // red clay brick paving
  concrete: 4,
  asphalt: 5,
  cycle: 6, // red cycle surfacing, uv.x = lateral offset
  timber: 7,
  gravel: 8,
  wall: 9, // weathered concrete seawall
  ashlar: 10, // coursed granite blocks
  rock: 11,
  earth: 12, // grassed bank
  court: 13,
  steps: 14, // stepped paving, uv.y along the flight
  stone: 15, // plain dressed granite (coping)
  water: 16,
  planks: 17, // concrete deck panels
  paint: 18, // court line paint
  paving: 19, // procedural slabs, style = paving id
  turf: 20, // mown lawn inside edging
  foliage: 21, // ground cover inside planted beds
  grate: 22, // slotted drain, uv.x across
  dressed: 23, // jointless sawn granite (style 0) or polished dark granite (style 1)
  led: 24, // integrated light strip; surf.y = strength
  walk: 25, // paved footpath, uv = along, across; style = paving id + 32 * half width in quarter metres
  pitch: 26, // marked sports court: uv = metres in its frame, style = colours; colour and surf.y pack its layout (courts.ts)
} as const;
export type Mat = (typeof M)[keyof typeof M];

export const F_LIFT = 32, F_LIFT2 = 64, F_WET = 128, F_UP = 256, F_LIFT4 = 512;
/** uv is (metres along a lit edge, metres from it) and glow carries a pool code; the shader derives the pattern. */
export const F_SHORE = 1024;
/** Variant of a material, carried above the flags. With F_SHORE on paving, the style is a precinct index + 1. */
export const sty = (n: number) => n * 2048;
export const walkCode = (paving: number, hw: number) => M.walk + sty(paving + 32 * Math.max(1, Math.min(40, Math.round(hw * 4))));
/** Spacing of the downlights set into waterfront handrails where no lit posts stand. */
export const POOL = 6;

export function mat(m: MeshBuilder, id: number, tint: number | readonly number[] = 1, ao = 1, glow = 0) {
  m.sid = id; m.ao = ao; m.glow = glow;
  if (typeof tint === 'number') m.r = m.g = m.b = tint * 0.5; else { m.r = tint[0] * 0.5; m.g = tint[1] * 0.5; m.b = tint[2] * 0.5; }
  return m;
}

type V3 = ArrayLike<number>;
/** Quad whose front faces along (hx, hy, hz) regardless of the given winding. */
export function face(m: MeshBuilder, a: V3, b: V3, c: V3, d: V3, hx: number, hy: number, hz: number, uv?: ArrayLike<number>) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  // use diagonals so degenerate corners still give a normal
  const ex = c[0] - a[0], ey = c[1] - a[1], ez = c[2] - a[2], fx = d[0] - b[0], fy = d[1] - b[1], fz = d[2] - b[2];
  let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * hx + ny * hy + nz * hz < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  const lu = Math.sqrt(ux * ux + uy * uy + uz * uz), lv = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const q = uv ?? [0, 0, lu, 0, lu, lv, 0, lv];
  const i = m.v(a[0], a[1], a[2], nx, ny, nz, q[0], q[1]);
  m.v(b[0], b[1], b[2], nx, ny, nz, q[2], q[3]);
  m.v(c[0], c[1], c[2], nx, ny, nz, q[4], q[5]);
  m.v(d[0], d[1], d[2], nx, ny, nz, q[6], q[7]);
  if (flip) { m.tri(i, i + 2, i + 1); m.tri(i, i + 3, i + 2); } else { m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3); }
}

/** Open-ended bar between two points with a rectangular section (w across, h up). */
export function bar(m: MeshBuilder, a: V3, b: V3, w: number, h: number, sides = 4) {
  let dx = b[0] - a[0], dz = b[2] - a[2];
  const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  const ox = (dz * w) / 2, oz = (-dx * w) / 2, t = h / 2;
  const P = (p: V3, s: number, y: number) => [p[0] + ox * s, p[1] + y, p[2] + oz * s];
  const a0 = P(a, -1, -t), a1 = P(a, 1, -t), a2 = P(a, 1, t), a3 = P(a, -1, t);
  const b0 = P(b, -1, -t), b1 = P(b, 1, -t), b2 = P(b, 1, t), b3 = P(b, -1, t);
  const X = dz, Z = -dx;
  if (sides <= 2) { face(m, a0, b0, b3, a3, -X, 0, -Z); face(m, a1, b1, b2, a2, X, 0, Z); return; }
  face(m, a3, b3, b2, a2, 0, 1, 0);
  face(m, a0, b0, b3, a3, -X, 0, -Z);
  face(m, a1, b1, b2, a2, X, 0, Z);
  if (sides >= 4) face(m, a0, b0, b1, a1, 0, -1, 0);
}

/** Vertical square post aligned with direction (dx, dz), no caps. */
export function post(m: MeshBuilder, x: number, y: number, z: number, dx: number, dz: number, w: number, d: number, h: number, cap = false) {
  const ux = (dx * w) / 2, uz = (dz * w) / 2, vx = (dz * d) / 2, vz = (-dx * d) / 2;
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [x + ux * s + vx * t, z + uz * s + vz * t]);
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) & 3];
    face(m, [p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + h, q[1]], [p[0], y + h, p[1]], (p[0] + q[0]) / 2 - x, 0, (p[1] + q[1]) / 2 - z);
  }
  if (cap) face(m, [c[0][0], y + h, c[0][1]], [c[1][0], y + h, c[1][1]], [c[2][0], y + h, c[2][1]], [c[3][0], y + h, c[3][1]], 0, 1, 0);
}
