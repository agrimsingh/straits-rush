/** Livery, fittings and level-of-detail policy for the six-car stock: R151, C151B and refurbished C751A. */
import type { UV } from './atlas';
import { P, type MeshArrays, type Surf, type V3 } from './mesh';
import { CAR } from './stock';
import { Geo, lerp, rrect, type V2 } from './train-geo';
import { BAY_X, CEIL_Y, EAVE, WIN_Y0, WIN_Y1, mat, outX } from './train-shell';
import type { StockStyle } from './train';

const paint = (c: number, r = 0.3): Surf => ({ c, r });
const BELT0 = WIN_Y0 - 0.08;

export interface SixCar {
  /** Lower body stripes, [top y, surface], bottom up. */
  livery: [number, Surf][];
  /** Surface between the windows and above them. */
  belt: Surf; brow: Surf; cant: Surf;
  /** Width of the dark surround beside each window. */
  rim: number;
  /** Split each window with a centre mullion. */
  mullion: boolean;
  /** Checker fade on the lower body. */
  pixels: boolean;
  wall: number; ceil: number; grille: number; lamp: number; lampGap: number;
  /** Door header trim. */
  header: number | null;
  destTint: number;
  /** Centre stanchion: number of bowed arms and their spread. */
  arms: number; spread: number;
  /** Draught screen: top of the glass and the stanchion path. */
  screenTop: number; stanchion: V2[];
  /** Enclosed driver's cab. */
  closedCab: boolean;
  /** Corner radius and red banner of door windows. */
  leafRound: number; banner: boolean;
  /** Side panes of the cab front, as |x| ranges. */
  cabPane: [number, number];
  /** Height range of those panes. */
  cabY: [number, number];
  /** Colour of the seats at each end of a bench, per car scheme. */
  endSeats: number[];
}

export const SIX_STYLES: Record<string, StockStyle> = {
  NSL: { id: 'r151', body: 0xdcdddc, band: 0x3f8f6c, band2: 0x121417, nose: 0xdedfde, door: 0xd6d8d8, seats: [0xc8404a, 0x3aaab4, 0x3aa850], reserved: 0xc8404a, straps: [0xc85058, 0x4fb8b8, 0x3aa858], pole: 'tri', strap: 'tri', floor: 0x6a6f75, aisle: null, rail: 0xdcdfe2 },
  EWL: { id: 'c151b', body: 0xd4d6d6, band: 0xc8322a, band2: 0x17181a, nose: 0xdedfde, door: 0xd0d2d2, seats: [0xd87a96, 0x5c84d8, 0x40b4ac], reserved: 0xc85a78, straps: [0xd6d2c6, 0xd6d2c6, 0xd6d2c6], pole: 'tri', strap: 'tri', floor: 0xa0a2a2, aisle: null, rail: 0xdcdfe2 },
  NEL: { id: 'c751a', body: 0xdcdcd8, band: 0x6a2a8c, band2: 0x111214, nose: 0xdededb, door: 0x15171a, seats: [0x94409c, 0x94409c, 0x94409c], reserved: 0xb4a8e0, straps: [0x1e1f22, 0x1e1f22, 0x1e1f22], pole: 'tri', strap: 'round', floor: 0x7c7e80, aisle: null, rail: 0xdcdfe2 },
};

const black: Surf = { c: 0x121417, p: P.glassDark, r: 0.16 };
const grey = paint(0x6c7074, 0.45);

export const SIX: Record<string, SixCar> = {
  r151: {
    livery: [[-0.3, mat.under], [0.1, grey], [0.74, paint(0xdcdddc)], [0.86, paint(0x3f8a6a)], [BELT0, paint(0xdcdddc)]],
    belt: paint(0xdcdddc), brow: paint(0xc42a24), cant: paint(0xdcdddc), rim: 0.3, mullion: false, pixels: false,
    wall: 0xd2d3d0, ceil: 0xd4d5d3, grille: 0x4a5058, lamp: 0xf6f8ff, lampGap: 1.5, header: 0xe0aa12, destTint: 0xffffff,
    arms: 2, spread: 0.17, screenTop: 1.55, stanchion: [[1.4, 0.3], [1.0, 0.3], [0.99, 0.45], [1.0, 1.5], [0.9, 1.75]],
    closedCab: true, leafRound: 0.05, banner: true, cabPane: [0.72, 1.08], cabY: [1.05, 1.75],
    endSeats: [0xa83a48, 0x4a98b0, 0x2c9a80],
  },
  c151b: {
    livery: [[-0.2, mat.under], [0.18, paint(0x1c1d20)], [0.5, paint(0xc23a2c)], [0.64, paint(0xd8702a)], [0.72, paint(0xdca82c)], [BELT0, paint(0xd4d6d6)]],
    belt: paint(0xd4d6d6), brow: paint(0xd4d6d6), cant: black, rim: 0.06, mullion: true, pixels: true,
    wall: 0xd0d0cc, ceil: 0xccccc8, grille: 0x6a6e72, lamp: 0xfff6ea, lampGap: 1.7, header: 0xe0aa12, destTint: 0x80b0ff,
    arms: 3, spread: 0.09, screenTop: 1.25, stanchion: [[1.4, 0.32], [1.02, 0.32], [0.99, 0.5], [1.0, 1.55], [0.95, 1.75]],
    closedCab: true, leafRound: 0.05, banner: false, cabPane: [0.7, 1.3], cabY: [1.02, 1.8],
    endSeats: [0xc85a78, 0x4a70cc, 0x22a09a],
  },
  c751a: {
    livery: [[-0.24, mat.under], [-0.04, grey], [0.56, paint(0xdcdcd8)], [0.78, paint(0x6a2a8c)], [BELT0, paint(0xe2501e)]],
    belt: black, brow: black, cant: black, rim: 0.3, mullion: false, pixels: false,
    wall: 0xd0d0cc, ceil: 0xd2d2ce, grille: 0x6a6e72, lamp: 0xfff8ee, lampGap: 1.8, header: null, destTint: 0x50ff90,
    arms: 2, spread: 0.11, screenTop: 1.6, stanchion: [[1.4, 0.34], [1.0, 0.34], [0.98, 0.5], [1.02, 1.1], [1.16, 1.6]],
    closedCab: false, leafRound: 0.04, banner: true, cabPane: [0.82, 1.32], cabY: [1.0, 1.84],
    endSeats: [0xb4a8e0, 0xb4a8e0, 0xb4a8e0],
  },
};

/** Extra exterior detail on one side of a bay centred at z = m. */
export function bayDetail(b: Geo, k: SixCar, s: number, m: number, glassX: number, lod: number, fade?: UV) {
  if (k.mullion) b.box(mat.gasket, s * (glassX - 0.012), WIN_Y0, m - 0.04, s * (glassX + 0.014), WIN_Y1, m + 0.04, 'yY');
  // the bands break into pixels around the emblem on the middle bay
  if (!k.pixels || Math.abs(m) > 1) return;
  const y0 = 0.13, y1 = 0.72, z0 = m - 2.08, z1 = m + 2.08, X = (y: number) => s * (outX(y) + 0.004);
  if (fade) { const l = s > 0 ? z1 : z0, r = s > 0 ? z0 : z1; b.q({ c: 0xf2f2f2, p: P.sign, r: 0.4 }, [X(y0), y0, l], [X(y0), y0, r], [X(y1), y1, r], [X(y1), y1, l], [s, 0, 0], { uv: fade }); return; }
  const q = lod ? 0.2 : 0.1, f = paint(0xd4d6d6);
  b.rx(f, X(y0), y0, y1, -0.9, 0.9, s);
  for (const e of [-1, 1]) for (let i = 0; 0.9 + i * q * 1.5 + q < 2.08; i++) for (let j = i % 2; j < 0.6 / q; j += 2) b.rx(f, X(y0), y0 + j * q, Math.min(y1, y0 + (j + 1) * q), e * (0.9 + i * q * 1.5), e * (0.9 + i * q * 1.5 + q), s);
}

/** Interior mullion. */
export function innerMullion(b: Geo, s: number, m: number, glassX: number, wall: Surf) {
  b.box(wall, s * (BAY_X - 0.004), WIN_Y0, m - 0.04, s * glassX, WIN_Y1, m + 0.04, 'yY');
}

/** Glass draught screen framed by a bent stanchion. Template on +X. */
export function sixScreen(glassOut: Geo, k: SixCar, rail: Surf, [rx, ry]: [number, number]): MeshArrays {
  const g = new Geo(), top = k.screenTop;
  const path = k.stanchion;
  const xAt = (y: number) => {
    for (let i = 2; i < path.length; i++) if (y <= path[i][1]) return lerp(path[i - 1][0], path[i][0], (y - path[i - 1][1]) / (path[i][1] - path[i - 1][1]));
    return path[path.length - 1][0];
  };
  const edge: V2[] = [0.42, 0.8, 1.1, top].filter((y, i, a) => i === a.length - 1 || y < top - 0.05).map((y) => [xAt(y) + 0.01, y]);
  const out: V2[] = [[BAY_X, 0.42], ...edge, [BAY_X, top + 0.12]];
  glassOut.poly({ c: 0x3a4a48, r: 0.05, e: 0.12 * 8 }, out, (x, y) => [x, y, 0], [0, 0, 1]);
  if (k.mullion) {
    // curved frosted arcs on the C151B glass
    const fr: Surf = { c: 0xc4c8ca, r: 0.5 };
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
      const P2 = (q: number, o: number): V3 => [lerp(xAt(0.8) + 0.04, BAY_X - 0.02, q / 4), 0.62 + i * 0.2 + 0.16 * Math.sin((q / 4) * 1.6) + o, s * 0.003];
      g.q(fr, P2(j, 0), P2(j + 1, 0), P2(j + 1, 0.04), P2(j, 0.04), [0, 0, s]);
    }
  }
  g.box(mat.steel, xAt(0.6) - 0.01, 0.58, -0.012, xAt(0.6) + 0.06, 0.64, 0.012);
  const pts: V3[] = [...path.map(([x, y]): V3 => [x, y, 0]), k.stanchion[k.stanchion.length - 1][0] > 1.1 ? [1.3, 2.08, 0] : [rx, ry, 0]];
  g.rod(rail, pts, 0.017, 0.12, 7, 2);
  return g.build();
}

/** Centre stanchion with bowed arms, symmetric about the centre line. */
export function sixPole(g: Geo, k: SixCar, f: Surf, z: number, top: number, lod: number) {
  if (lod) { g.cyl(f, 0, 0, z, 0.02, top, 5); return; }
  const vee = k.spread > 0.15, lo = vee ? 0.62 : 0.7;
  g.cyl(f, 0, 0, z, 0.02, lo, 10);
  g.cyl(f, 0, 1.8, z, 0.02, top - 1.8, 10);
  g.tube(f, [0, 0, z], [0, 0.12, z], 0.042, 10, false, 0.022);
  g.tube(f, [0, top - 0.08, z], [0, top, z], 0.022, 10, false, 0.04);
  for (const y of [lo - 0.02, 1.8]) g.tube(f, [0, y - 0.05, z], [0, y + 0.05, z], 0.03, 8, true);
  const n = k.arms === 2 ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const pts: V3[] = [];
    for (let j = 0; j <= 12; j++) {
      const t = j / 12;
      // the R151 opens in a long V and closes quickly under the upper joint
      const w = vee ? (t < 0.72 ? Math.pow(t / 0.72, 0.85) : Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2))) : Math.pow(Math.sin(Math.PI * t), 0.7);
      const r = 0.01 + k.spread * w;
      pts.push([c * r, lerp(lo, 1.8, t), z + s * r]);
    }
    g.pipe(f, pts, 0.015, 7);
  }
}

/** Bulkhead closing off the driver's cab, with a glazed door. */
export function cabBulkhead(b: Geo, g: Geo, e: number, z: number, wall: Surf, lod: number) {
  const inn: V3 = [0, 0, -e], seg = lod ? 1 : 3;
  const hole: [number, number, number, number] = [-0.3, 1.15, 0.3, 1.75];
  const loop = b.framed(wall, [-BAY_X, 0, BAY_X, EAVE - 0.07], hole, 0.06, seg, (x, y) => [x, y, z], inn);
  b.framed({ c: 0x55585c, r: 0.5 }, [-BAY_X, 0, BAY_X, EAVE - 0.07], hole, 0.06, seg, (x, y) => [x, y, z + e * 0.04], [0, 0, e]);
  b.band(mat.rubber, loop.map(([x, y]): V3 => [x, y, z]), loop.map(([x, y]): V3 => [x, y, z + e * 0.04]), (p) => [-p[0], 1.45 - p[1], 0], true, true);
  g.rz({ c: 0x141c20, r: 0.05, e: 0.55 * 8 }, z + e * 0.02, -0.3, 0.3, 1.15, 1.75, -e);
  b.poly(wall, [[-1.47, 1.94], [1.47, 1.94], [1.13, 2.22], [1.0, CEIL_Y + 0.03], [-1.0, CEIL_Y + 0.03], [-1.13, 2.22]], (x, y) => [x, y, z], inn);
  const f = z - e * 0.004;
  b.rz(mat.steel, f, -BAY_X, BAY_X, 0, 0.2, -e);
  if (lod) return;
  const o = rrect(-0.33, 1.12, 0.33, 1.78, 0.09, seg);
  b.band(mat.rubber, o.map(([x, y]): V3 => [x, y, f]), loop.map(([x, y]): V3 => [x, y, f]), () => inn, true, true);
  for (const x of [-0.45, 0.45]) b.rz(mat.seam, f, x - 0.005, x + 0.005, 0, 1.9, -e);
  b.rz(mat.seam, f, -0.45, 0.45, 1.9, 1.91, -e);
  b.bbox(mat.steel, 0.3, 0.98, f, 0.4, 1.02, f - e * 0.04, 0.01);
  b.rz({ c: 0xc2302c, r: 0.4 }, f, -0.15, 0.15, 0.95, 1.05, -e);
  for (const s of [-1, 1]) {
    b.rz(mat.seam, f, s * 0.7, s * 1.3, 0.35, 1.8, -e);
    b.rz(wall, f - e * 0.003, s * 0.708, s * 1.292, 0.358, 1.792, -e);
  }
}

/** Overhead vents down the middle of the ceiling. */
export function ceilingVents(b: Geo, k: SixCar, zA: number, zB: number) {
  if (k.mullion) for (let z = zA + 2; z < zB - 1.5; z += 2.85) {
    const o = rrect(-0.26, z - 0.55, 0.26, z + 0.55, 0.2, 3), i = rrect(-0.22, z - 0.51, 0.22, z + 0.51, 0.17, 3);
    b.poly({ c: 0x8a8e92, r: 0.5 }, o, (x, y) => [x, CEIL_Y - 0.004, y], [0, -1, 0]);
    b.poly({ c: 0x4a4e53, p: P.louvre, r: 0.55 }, i, (x, y) => [x, CEIL_Y - 0.008, y], [0, -1, 0]);
  } else if (k.spread > 0.15) for (const z of [-6.4, 0.6, 6.4]) {
    // perforated return-air panels in the centre ceiling
    b.ry({ c: 0x8a8e92, p: P.louvre, r: 0.6 }, CEIL_Y - 0.004, -0.2, 0.2, z - 0.25, z + 0.25, -1);
  }
}

/**
 * Which cars of a train show full detail. Long trains keep only the nearest few,
 * so two six-car trains at one platform stay affordable.
 */
export function detailedCars(zs: number[], camZ: number, near: number): boolean[] {
  const on = zs.map((z) => Math.abs(camZ - z) < near);
  if (zs.length <= 4) return on;
  const limit = near > 30 ? 3 : near > 20 ? 2 : 1;
  const reach = Math.min(near, limit * CAR * 0.6 + 4);
  const keep = new Set(zs.map((z, i) => i).filter((i) => Math.abs(camZ - zs[i]) < reach).sort((a, b) => Math.abs(camZ - zs[a]) - Math.abs(camZ - zs[b])).slice(0, limit));
  return zs.map((_, i) => keep.has(i));
}
