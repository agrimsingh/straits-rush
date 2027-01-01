// The street frontage of OCBC Centre: a deep stepped portal, frameless glazing, the entrance canopy with its
// cluster of pale spires and the glazed shelters over the side stairs (kartaview-1877589929-f204, kartaview-1877562937-f260).
import type { MeshBuilder, SignAtlas, Surface, Vec3 } from '../_kit/kit';
import { bar, disc, flat, front, side } from './geom';
import type { Mats } from './mats';
import { frontMats, type FrontMats } from './ocbc-front-look';
import type { GeoMats } from './ocbc-geo-look';
import { GLAZE, HALF, HALL, PORTAL, R } from './plan';

/** Lettering of the frontage, in place of entries 1 and 2 of the atlas. */
export const FRONT_SIGNS = [
  { text: 'OCBC', heightM: 1.8, color: '#a8181a', weight: 800, glow: 0.8, glowColor: '#ff3020', edge: '#901416' },
  { text: 'OCBC', heightM: 1.2, color: '#f2eeea', weight: 800, glow: 1.2, glowColor: '#fff0e0' },
];

/** Shelter over a side stair: a glass roof overhanging square posts that lean outward, glazed between. */
function shelter(b: MeshBuilder, m: Mats, G: GeoMats, F: FrontMats, x: number, y: number, z: number) {
  const w = 2.3, d = 2.6, h = y + 3.7, lean = 0.45, t = b.near ? 0.24 : 0.3;
  // roof frame around a glazed field
  const o = 0.6, rw = w + 0.3, z0 = z - d - 0.2, z1 = z + d + o;
  b.box(F.pane, [x - rw, h, z0], [x + rw, h + 0.12, z1], { bottom: true });
  for (const s of [-1, 1]) b.box(G.steel, [x + s * rw - 0.1, h - 0.12, z0], [x + s * rw + 0.1, h + 0.16, z1], { bottom: true });
  for (const e of [z0, z1]) b.box(G.steel, [x - rw, h - 0.12, e - 0.1], [x + rw, h + 0.16, e + 0.1], { bottom: true });
  if (b.near) for (const f of [-0.5, 0, 0.5]) b.box(G.steel, [x - rw, h - 0.08, z + f * d * 1.3 - 0.06], [x + rw, h, z + f * d * 1.3 + 0.06], { top: false, bottom: true });
  // clear glazed fascia across the front over a slim rail
  b.box(F.pane, [x - w, h - 0.35, z + d - 0.06], [x + w, h - 0.1, z + d], { top: false, bottom: true });
  const fz = z + d - 0.03;
  front(b, m.linkGlass, x - w, x + w, h - 0.85, h - 0.35, fz);
  b.quad(m.linkGlass, [x + w, h - 0.85, fz], [x - w, h - 0.85, fz], [x - w, h - 0.35, fz], [x + w, h - 0.35, fz]);
  b.box(G.steel, [x - w, h - 0.95, z + d - 0.1], [x + w, h - 0.85, z + d + 0.03], { bottom: true });
  const rows = b.near ? [-1, -0.33, 0.33, 1] : [-1, 1];
  for (const s of [-1, 1]) {
    const xo = x + s * w, xi = x + s * (w - lean);
    for (const f of rows) b.beam(G.steel, [xi, y + 0.3, z + f * (d - 0.25)], [xo, h, z + f * d], t);
    b.box(G.base, [xi - 0.22, y, z - d], [xi + 0.22, y + 0.35, z + d]);
    b.box(G.steel, [xo - 0.1, h - 0.3, z - d], [xo + 0.1, h - 0.1, z + d], { top: false, bottom: true });
    const q: Vec3[] = [[xi, y + 0.35, z - d + 0.25], [xi, y + 0.35, z + d - 0.25], [xo - s * 0.04, h - 0.3, z + d], [xo - s * 0.04, h - 0.3, z - d]];
    b.quad(m.linkGlass, q[0], q[1], q[2], q[3]);
    b.quad(m.linkGlass, q[3], q[2], q[1], q[0]);
    // balustrade along the stair
    if (b.near) b.beam(G.steel, [xi - s * 0.3, y + 1.1, z - d + 0.3], [xi - s * 0.3, y + 1.1, z + d - 0.3], 0.06);
  }
  flat(b, G.base, x - w + 0.7, x + w - 0.7, y + 0.03, z - d + 0.3, z + d - 0.6);
}

/** One tapering spire with chamfered corners. */
function spire(b: MeshBuilder, s: Surface, x: number, y: number, z: number, r: number, h: number, lean = 0) {
  const n = b.near ? 8 : 4;
  const ring = (f: number, k: number): Vec3[] => Array.from({ length: n }, (_, i): Vec3 => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    return [x + lean * f * h + Math.cos(a) * r * k, y + f * h, z - Math.sin(a) * r * k * 0.8];
  });
  b.loft(s, [ring(0, 1.1), ring(0.1, 1), ring(0.7, 0.72), ring(0.92, 0.4), ring(1, 0.05)], { smooth: 0, smoothAlong: false });
}

/** Cluster of pale spires standing on the east end of the canopy. */
function spires(b: MeshBuilder, F: FrontMats, x: number, y: number, z: number) {
  b.shade({ glow: 0.8 }, () => b.box(F.spire, [x - 2.0, y, z - 0.55], [x + 2.0, y + 0.25, z + 0.55]));
  const S: [number, number, number, number, number][] = [[-1.15, 0.1, 0.3, 4.5, -0.02], [0.0, -0.15, 0.28, 3.8, 0.0], [1.1, 0.1, 0.27, 4.2, 0.02]];
  for (const [dx, dz, r, h, l] of S) spire(b, F.spire, x + dx, y + 0.2, z + dz, r, h, l);
  if (b.near) b.shade({ glow: 0.9 }, () => { for (const [dx, dz, h] of [[-1.8, 0.25, 1.1], [-0.65, 0.35, 0.9], [0.6, 0.35, 1.3], [1.75, 0.25, 1.0], [-0.6, -0.3, 1.9]]) spire(b, F.spire, x + dx, y + 0.2, z + dz, 0.2, h); });
}

/** Reveals, red frame, glazing and canopies in the facade frame. */
export function portal(b: MeshBuilder, m: Mats) {
  const { hw, top, glass: gz, floor: y } = HALL, G = m.geo, F = frontMats(m.core);
  const { frame: fz, step, stepAt } = PORTAL;
  const iw = hw - step, it = top - step, gw = GLAZE.hw, gt = GLAZE.top;
  b.shade({ ao: (_x, _y, z) => 0.55 + 0.4 * Math.min(1, Math.max(0, (z - gz) / (R - gz))) }, () => {
    side(b, m.reveal, -hw, -1, top, stepAt, R, 1); side(b, m.reveal, hw, -1, top, stepAt, R, -1);
    flat(b, m.reveal, -hw, hw, top, stepAt, R, true);
  });
  b.shade({ ao: 0.7 }, () => {
    front(b, m.reveal, -hw, -iw, y, it, stepAt); front(b, m.reveal, iw, hw, y, it, stepAt);
    front(b, m.reveal, -hw, hw, it, top, stepAt);
    side(b, m.reveal, -iw, y, it, gz, stepAt, 1); side(b, m.reveal, iw, y, it, gz, stepAt, -1);
    flat(b, m.reveal, -iw, iw, it, gz, stepAt, true);
  });
  // red frame, with a shallow lip along its outer edge
  for (const s of [-1, 1]) {
    bar(b, m.frame, s < 0 ? -iw : gw, s < 0 ? -gw : iw, y, gt, gz, fz, false);
    bar(b, m.frame, s < 0 ? -iw : iw - 0.3, s < 0 ? -iw + 0.3 : iw, y, it - 0.3, fz, fz + 0.2, false);
  }
  bar(b, m.frame, -iw, iw, gt, it, gz, fz, true, false);
  bar(b, m.frame, -iw, iw, it - 0.3, it, fz, fz + 0.2, true, false);
  b.shade({ ao: 0.6 }, () => flat(b, m.pave, -hw, hw, y, gz, R));
  if (b.near) for (let x = -hw + 2; x < hw; x += 3.6) flat(b, m.lamp, x - 0.12, x + 0.12, top - 0.03, 9.4, 9.64, true);
  front(b, m.clear, -gw, gw, y, gt, gz);
  bar(b, m.darkMetal, -gw, gw, y, y + 0.1, gz, gz + 0.1, true, false);

  // canopy over the doors, carried on past its west post as a thinner slab
  const cw = 5.8, cy = y + 3.3, cz = R + 1.2;
  b.box(G.steel, [-cw, cy, gz], [cw, cy + 0.55, cz], { bottom: G.under });
  b.box(G.steel, [cw, cy + 0.15, gz], [cw + 2.6, cy + 0.5, cz - 1.6], { bottom: G.under });
  for (const s of [-1, 1]) {
    const x = s * (cw - 0.25);
    b.box(G.steel, [x - 0.24, y, cz - 0.5], [x + 0.24, cy, cz - 0.04], { top: false });
    shelter(b, m, G, F, s * 12.6, y, 14.6);
  }
  spires(b, F, -cw + 1.9, cy + 0.55, cz - 1.0);
}

/** Pale lettering on the head of the red frame, and red lettering above the portal and low on the east core (kartaview-1877589929-f203). */
export function portalSigns(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const F = frontMats(m.core);
  const wy = HALL.top + 3.6;
  b.at(0, 0, 0, Math.PI, () => disc(b, m.red, -3.0, wy, R + 0.15, 0.9, b.pick(20, 10)));
  signs?.place(1, -1.1, wy, -R - 0.15, 0, 5.8);
  const uy = GLAZE.top + (PORTAL.head - 0.3) / 2, ux = -5.2, uz = PORTAL.frame + 0.06;
  b.at(0, 0, 0, Math.PI, () => disc(b, F.pale, ux - 2.6, uy, uz, 0.5, b.pick(20, 10)));
  signs?.place(2, -(ux + 0.5), uy, -uz, 0, 4.6);
  const a = 0.12, nx = Math.sin(a), nz = -Math.cos(a), sr = R + 0.4, sx = HALF + nx * sr, sz = nz * sr, sy = 5.8;
  b.at(sx, 0, sz, Math.PI - a, () => disc(b, m.red, -2.3, sy, 0, 0.68, b.pick(20, 10)));
  signs?.place(1, sx - 0.75 * Math.cos(a), sy, sz - 0.75 * nx, -a, 4.0);
}
