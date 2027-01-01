// Site atlas and photo glazing. The panoramas, interiors, cladding and sign art come from generated
// imagery; the script that builds the sheet is kept with the site data.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import type { HeroAtlas, HeroFrame, HeroRect, HeroSurface, HeroWindow } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { flatTint } from './kit';
import type { Kit } from './kit';
import { REGIONS } from './regions';

const DATA = 'b-r2';
export const ATLAS: HeroAtlas = { albedo: `${DATA}/cqc_albedo.png`, normal: `${DATA}/cqc_normal.png`, orm: `${DATA}/cqc_orm.png`, regions: REGIONS, fallback: '#8c9496' };

/** Tuning shared by the glazing styles and the lifted cladding. */
export const TUNE = {
  f0: [0.22, 0.35, 0.6] as Vec3,
  gain: 1.15,
  sunGain: 1.0,
  paleGain: 1.1,
  sohoGain: 2.5,
  sohoSouth: 1.0,
  finGain: 5,
  see: 0.3,
  lift: 0.2,
  mallGain: 2.2,
  mallSee: 1.3,
};

const high: PhotoGlazeStyle = { env: REGIONS.envhi, envRange: [-10, 70], envRepeat: 1, envMix: 1, envGain: TUNE.gain, probe: 0.15, probeGain: 1.2 };
const street: PhotoGlazeStyle = { env: REGIONS.envlo, envRange: [-15, 60], envRepeat: 2, envMix: 0.95, envGain: TUNE.mallGain, probe: 0.4, probeGain: 1.3, vary: 0.06, dust: 0.06, warp: 0.004 };

const tower: PhotoGlazeStyle = {
  ...high, f0: TUNE.f0, hue: 1, pane: 1.5, warp: 0.005, vary: 0.1, dust: 0.02,
  interior: REGIONS.office, interiorSize: [48, 4.5], interiorDepth: 0.5, roomMix: 0, see: TUNE.see, glow: 1.1,
  blind: [0.25, 0.3, 0.36], scatter: 0.3, spot: 0.3, mullion: 0.02, mullionColor: [0.07, 0.1, 0.15],
};
// Faces seen from Merchant Road mirror a nearer sky, so clouds move across them.
const sun: PhotoGlazeStyle = {
  ...tower, env: REGIONS.envsouth, envRange: [0, 70], envDist: 150, probe: 0, envGain: TUNE.sunGain,
  warp: 0.01, vary: 0.2, see: 0.7, interiorDepth: 0, mullion: 0.04, mullionColor: [0.06, 0.09, 0.14],
};
const soho: PhotoGlazeStyle = {
  ...tower, f0: [0.3, 0.44, 0.64], hue: 0.9, envGain: TUNE.sohoGain, vary: 0.16, warp: 0.006,
  interior: REGIONS.soho, interiorSize: [48, 4.1], interiorDepth: 0.4, see: 0.5, glow: 0.7, scatter: 0.45, spot: 0.45, mullion: 0.015, mullionColor: [0.24, 0.3, 0.36],
};
const mall: PhotoGlazeStyle = {
  ...street, probe: 0.2, probeGain: 1.6, f0: [0.24, 0.33, 0.31], hue: 0.6, pane: 1.9, vary: 0.1, dust: 0.02, interior: REGIONS.mallA, interiorSize: [56, 2.6], interiorDepth: 0.6,
  see: TUNE.mallSee, glow: 0.9, blind: [0.4, 0.5, 0.42], mullion: 0.04, mullionColor: [0.3, 0.34, 0.35],
};
const shop: PhotoGlazeStyle = {
  ...street, envGain: 1.1, f0: [0.06, 0.07, 0.07], hue: 0.3, pane: 2, interior: REGIONS.shop, interiorSize: [64, 3.6], interiorDepth: 1.5,
  see: 1.0, glow: 1.2, mullion: 0.03, mullionColor: [0.04, 0.04, 0.04],
};

export const GLAZING: PhotoGlaze = {
  lightBox: TUNE.lift,
  lightBoxPeak: 0.45,
  weather: 0.25,
  indoorDay: 1.3,
  styles: {
    tower,
    sun,
    // the long south face of the river slab mirrors open sky and reads paler and greyer
    pale: { ...sun, f0: [0.37, 0.46, 0.6], hue: 0.5, envGain: TUNE.paleGain, vary: 0.12, see: 0.5, mullionColor: [0.12, 0.15, 0.19] },
    // greyer gridded glazing over the plant floor
    crown: { ...high, f0: [0.42, 0.48, 0.56], hue: 0.5, envGain: 1.4, pane: 3, warp: 0.003, vary: 0.12, interior: REGIONS.grey, interiorSize: [12, 5.8], interiorDepth: 0, roomMix: 0, see: 0.3, glow: 0.3, scatter: 0, spot: 0, mullion: 0.05, mullionColor: [0.12, 0.15, 0.18] },
    // pale fins: bright by day, quiet at night
    fin: { env: REGIONS.flatsky, envRange: [-10, 70], envMix: 1, envGain: TUNE.finGain, probe: 0, f0: [0.8, 0.84, 0.9], hue: 0, pane: 1, warp: 0, vary: 0, interior: REGIONS.grey, interiorSize: [4, 4], interiorDepth: 0, roomMix: 0, see: 0.6, glow: 0.3 },
    // Soho's street side, deeper blue
    soho: { ...soho, f0: [0.24, 0.37, 0.6], envGain: TUNE.sohoSouth, mullion: 0.03, mullionColor: [0.06, 0.09, 0.13] },
    // its river face: pale silver-blue mirror glass
    sohoW: { ...soho, env: REGIONS.envs, envRange: [10, 60], envRepeat: 8, envTurn: 0.3 + (8 * -160) / 360, envDist: 100, probe: 0 },
    mall,
    mallB: { ...mall, interior: REGIONS.mallB, interiorSize: [64, 2.8], interiorDepth: 0.3 },
    shop,
    lobby: { ...shop, interior: REGIONS.lobby, interiorSize: [56, 3.8], interiorDepth: 2, see: 1.0, glow: 0.9 },
    clear: { ...street, f0: [0.06, 0.08, 0.08], hue: 0.4, pane: 2, opacity: 0.15, nightOpacity: 0.5, film: [0.03, 0.06, 0.06], filmOpacity: 0.08, dust: 0.05 },
  },
};

/** Window using one of the styles above. */
export const win = (photo: string, o: Partial<HeroWindow> = {}): HeroWindow => ({ room: 'office-open', tint: '#8fa8c4', reflect: 0.7, lit: 0, kelvin: 4500, blind: 0, depth: 6, seed: 1, photo, ...o });

// ---------- atlas surfaces ----------

/** The river front and west end stand in shade through the morning. */
export const shaded = (f: HeroFrame) => f.n[0] * 0.85 + f.n[1] * 0.52 < -0.1;

/** Atlas cladding with its own UVs. `lift` adds a little bounced daylight in shade. */
export function skin(lift = false, o: Partial<HeroSurface> = {}): HeroSurface {
  return { mat: 'paint', atlas: {}, wear: 0, ao: 1.3, ...(lift ? { glow: 0.004, glowColor: '#c8d4e8' } : {}), ...o };
}
/** One whole tile stretched over each quad. */
export const art = (region: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: { region }, wear: 0, ao: 1.3, ...o });
export const litArt = (region: string, glow = 0.5, glowColor: Hex = '#fff0dc', o: Partial<HeroSurface> = {}) => art(region, { glow, glowColor, ...o });

const uvIn = (r: HeroRect, u: number, v: number): Vec2 => [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v];

/** Quad showing part of a tile. Corners run bottom-left, bottom-right, top-right, top-left. */
export function tquad(k: Kit, p: [Vec3, Vec3, Vec3, Vec3], region: string, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  const m = k.m, n = m.pos.length / 3, r = REGIONS[region];
  m.quad(p[0], p[1], p[2], p[3]);
  if (m.pos.length / 3 === n) return;
  const uv = [uvIn(r, u0, v0), uvIn(r, u1, v0), uvIn(r, u1, v1), uvIn(r, u0, v1)];
  for (let i = 0; i < 4; i++) { m.uv[(n + i) * 2] = uv[i][0]; m.uv[(n + i) * 2 + 1] = uv[i][1]; }
}
export function trect(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, region: string, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  tquad(k, [k.p(f, s0, h0, d), k.p(f, s1, h0, d), k.p(f, s1, h1, d), k.p(f, s0, h1, d)], region, u0, v0, u1, v1);
}

const GRID: Record<string, [number, number]> = {
  frit: [16, 2], dark: [16, 2], tall: [16, 1], darkT: [16, 1], box: [8, 2], endf: [8, 2], lane: [8, 2],
  crownS: [8, 1], plinth: [8, 1], clad: [8, 4],
};

/** Covers a wall rectangle with `nc` x `nr` panels of a tiled grid, starting `off` panels into the tile. */
export function panels(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, region: string, nc: number, nr = 1, off = 0) {
  if (k.far) { k.m.use({ ...k.m.current, tint: flatTint(region) }); k.rect(f, s0, h0, s1, h1, d); return; }
  const [C, R] = GRID[region], cw = (s1 - s0) / nc, rh = (h1 - h0) / nr;
  for (let j = 0, row = off % R; j < nr;) {
    const rows = Math.min(R - row, nr - j), y0 = h0 + j * rh;
    for (let i = 0, c = (off + j * 5) % C; i < nc;) {
      const cols = Math.min(C - c, nc - i), x0 = s0 + i * cw;
      trect(k, f, x0, y0, x0 + cols * cw, y0 + rows * rh, d, region, c / C, row / R, (c + cols) / C, (row + rows) / R);
      i += cols; c = 0;
    }
    j += rows; row = 0;
  }
}

/** Poster `i` of the menu sheet. */
export function poster(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, i: number) {
  const c = i % 4, r = Math.floor(i / 4) % 2;
  trect(k, f, s0, h0, s1, h1, d, 'menus', c / 4 + 0.004, r / 2 + 0.006, (c + 1) / 4 - 0.004, (r + 1) / 2 - 0.006);
}

/** Round column wrapped in the column tile. */
export function cladColumn(k: Kit, x: number, z: number, r: number, h0: number, h1: number, seg: number) {
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [], R = REGIONS.column;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
    pos.push([x + c * r, k.g + h0, z + s * r], [x + c * r, k.g + h1, z + s * r]);
    nrm.push([c, 0, s], [c, 0, s]); uv.push(uvIn(R, i / seg, 0), uvIn(R, i / seg, 1));
    if (i < seg) { const q = i * 2; idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
  }
  k.m.raw(pos, nrm, uv, idx);
}
