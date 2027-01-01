// Photo-derived surfaces and glazing for Maybank Tower. Maps are built by textures.py.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroAtlas, HeroMesh, HeroRect, HeroSurface } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { GLAZE, GRID, REGIONS } from './regions';

export const ATLAS: HeroAtlas = { albedo: 'maybank_albedo.png', normal: 'maybank_normal.png', orm: 'maybank_orm.png', regions: REGIONS, fallback: '#c9c9c6', fine: true };

// Tower glass takes render's local probes in full where they run (high and ultra).
const high: PhotoGlazeStyle = { env: GLAZE.high, envRange: [-20, 60], envMix: 0.85, envGain: 1.25, probe: 1, vary: 0.3, dust: 0.35 };
// Probes stand about 28 m up among towers, so street glass keeps part of the photographed trees.
const street: PhotoGlazeStyle = { env: GLAZE.street, envRange: [-15, 60], envDist: 60, envRepeat: 2, envTurn: 0.92, envMix: 0.9, envGain: 1.1, probe: 0.8, vary: 0.25, dust: 0.4 };
const office: PhotoGlazeStyle = { ...high, envGain: 1.8, dust: 0.12, vary: 0.3, f0: [0.07, 0.165, 0.35], hue: 0.65, pane: 1.36, warp: 0.01, interior: GLAZE.office, interiorSize: [26, 2.4], interiorDepth: 1.6, see: 0.1, glow: 3.4, blind: [0.16, 0.2, 0.26], scatter: 0.22, spot: 0.4, mullion: 0.025, mullionColor: [0.04, 0.06, 0.1] };
const clear: PhotoGlazeStyle = { ...street, envDist: 140, envGain: 1.5, dust: 0.08, vary: 0.15, f0: [0.16, 0.22, 0.21], hue: 0.55, pane: 2.0, warp: 0.005, opacity: 0.5, nightOpacity: 0.3, probe: 0.65, film: [0.06, 0.1, 0.095], filmOpacity: 0.12 };

export const GLAZING: PhotoGlaze = {
  indoorDay: 0.46,
  lightBox: 0.2,
  lightBoxPeak: 0.5,
  weather: 0.8,
  styles: {
    office,
    top: { ...office, interiorSize: [36, 3.3], interiorDepth: 2.5 },
    podium: { ...street, envDist: 80, f0: [0.07, 0.11, 0.16], hue: 0.4, pane: 1.5, warp: 0.01, interior: GLAZE.office, interiorSize: [24, 2.4], see: 0.2, glow: 1.3, blind: [0.32, 0.34, 0.36], scatter: 0.15 },
    slot: { ...street, envDist: 80, f0: [0.06, 0.08, 0.1], hue: 0.3, pane: 1.5, warp: 0.01, interior: GLAZE.podium, interiorSize: [14, 1.75], interiorDepth: 0.8, see: 0.25, glow: 1.2, blind: [0.3, 0.31, 0.32] },
    lobby: { ...street, envDist: 140, envGain: 1.4, f0: [0.14, 0.18, 0.18], hue: 0.4, pane: 2, warp: 0.006, interior: GLAZE.lobby, interiorSize: [40, 9], interiorDepth: 3, see: 0.25, glow: 1.0 },
    clear,
    fine: { retire: 130 },
    film: { ...clear, opacity: 0.2, film: [0.06, 0.2, 0.17], filmOpacity: 0.5 },
    frost: { ...clear, vary: 0.08, opacity: 0.1, film: [0.4, 0.52, 0.5], filmOpacity: 0.58 },
    rear: { ...street, envDist: 140, envTurn: 0.8, envGain: 2.0, dust: 0.05, f0: [0.3, 0.33, 0.32], hue: 0.2, pane: 2.0, warp: 0.004, interior: GLAZE.lobby, interiorSize: [30, 7], see: 0.4, glow: 1.1, blind: [0.3, 0.31, 0.32], scatter: 0.3, mullion: 0.01, mullionColor: [0.1, 0.11, 0.12] },
    canopy: { ...clear, dust: 0.2, envGain: 1, f0: [0.06, 0.08, 0.08], opacity: 0.15, filmOpacity: 0, warp: 0 },
  },
};

/** A photo cladding: a grid of panels in the atlas, with a jointless stand-in for other faces. */
export interface Skin { grid: string; surf: HeroSurface; plain: HeroSurface }
export function skin(grid: string, plain: string, o: Partial<HeroSurface> = {}, normal = 1): Skin {
  const base: HeroSurface = { mat: 'paint', wear: 0, ...o };
  return { grid, surf: { ...base, atlas: { normal } }, plain: { ...base, atlas: { region: plain, normal } } };
}
export const region = (r: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', wear: 0, ...o, atlas: r });

export function uvIn(r: HeroRect, u: number, v: number): Vec2 { return [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v]; }

/** Quad with its own atlas UVs. */
export function tquad(m: HeroMesh, p: [Vec3, Vec3, Vec3, Vec3], uv: [Vec2, Vec2, Vec2, Vec2]) {
  const n = m.pos.length / 3;
  m.quad(p[0], p[1], p[2], p[3]);
  if (m.pos.length / 3 === n) return;
  for (let i = 0; i < 4; i++) { m.uv[(n + i) * 2] = uv[i][0]; m.uv[(n + i) * 2 + 1] = uv[i][1]; }
}

export interface Layout { o: number; m: number; y: number; h: number; shift?: number; shiftY?: number }

/**
 * Covers [s0, s1] x [y0, y1] of a patch with a tiled panel grid.
 * `r` clips the s range per height; `cuts` are extra split positions.
 */
export function lay(m: HeroMesh, k: Skin, L: Layout, P: (s: number, y: number) => Vec3, r: (y: number) => [number, number], y0: number, y1: number, cuts: number[] = []) {
  const [C, R] = GRID[k.grid], rect = REGIONS[k.grid], TW = C * L.m, TH = R * L.h;
  const ox = L.o - (L.shift ?? 0) * L.m, oy = L.y - (L.shiftY ?? 0) * L.h;
  m.use(k.surf);
  for (let j = Math.floor((y0 - oy) / TH + 1e-6); oy + j * TH < y1 - 1e-4; j++) {
    const ty = oy + j * TH, a = Math.max(y0, ty), b = Math.min(y1, ty + TH);
    if (b - a < 0.005) continue;
    const ra = r(a), rb = r(b), lo = Math.min(ra[0], rb[0]), hi = Math.max(ra[1], rb[1]);
    if (hi - lo < 0.005) continue;
    for (let i = Math.floor((lo - ox) / TW + 1e-6); ox + i * TW < hi - 1e-4; i++) {
      const tx = ox + i * TW, s0 = Math.max(lo, tx), s1 = Math.min(hi, tx + TW);
      const xs = [s0, ...cuts.filter((c) => c > s0 + 0.005 && c < s1 - 0.005), s1];
      for (let q = 0; q < xs.length - 1; q++) {
        const cl = (s: number, e: [number, number]) => Math.min(Math.max(s, e[0]), Math.max(e[0], e[1]));
        let a0 = cl(xs[q], ra), a1 = cl(xs[q + 1], ra), b0 = cl(xs[q], rb), b1 = cl(xs[q + 1], rb);
        if (a1 - a0 < 0.005 && b1 - b0 < 0.005) continue;
        // keep a sliver so the quad survives
        if (a1 - a0 < 0.004) { a0 = Math.min(Math.max(a0, b0), b1 - 0.004); a1 = a0 + 0.004; }
        if (b1 - b0 < 0.004) { b0 = Math.min(Math.max(b0, a0), a1 - 0.004); b1 = b0 + 0.004; }
        const U = (s: number, y: number) => uvIn(rect, (s - tx) / TW, (y - ty) / TH);
        tquad(m, [P(a0, a), P(a1, a), P(b1, b), P(b0, b)], [U(a0, a), U(a1, a), U(b1, b), U(b0, b)]);
      }
    }
  }
}
