// Site atlas and glazing styles. The script that builds the atlas is kept with the site data.
import type { HeroAtlas } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { REGIONS } from './regions';

export const ATLAS: HeroAtlas = { albedo: 'd-r8/ct_albedo.png', normal: 'd-r8/ct_normal.png', orm: 'd-r8/ct_orm.png', regions: REGIONS, fallback: '#a49c9a' };

// A light share of the panorama keeps some structure in the glass; the rest stays with the engine's sky.
const around: PhotoGlazeStyle = { env: REGIONS.env, envRange: [-12, 40], envMix: 0.3, envGain: 1.4, envRepeat: 2, probe: 0.85, probeGain: 1.15 };
const office: PhotoGlazeStyle = {
  ...around, f0: [0.17, 0.29, 0.46], hue: 0.6, pane: 1.5, warp: 0.003, vary: 0.1, dust: 0,
  interior: REGIONS.office, interiorSize: [44, 2.75], interiorDepth: 0.8, roomMix: 0.15, see: 0.22, glow: 1.45,
  blind: [0.3, 0.31, 0.32], scatter: 0.12, mullion: 0.05, mullionColor: [0.1, 0.11, 0.13],
};

// Tower offices: the same glass by day, with the night light held in a band under the ceiling.
const desk: PhotoGlazeStyle = { ...office, interior: REGIONS.desk, interiorSize: [60, 2.4], interiorDepth: 0.3, roomMix: 0.05, see: 0.22, glow: 1.35, scatter: 0, mullion: 0.04 };
const band: PhotoGlazeStyle = { ...desk, interior: REGIONS.band, interiorSize: [60, 4.25], interiorDepth: 0.2, roomMix: 0, see: 0.2, glow: 1.1 };
// Furthest LOD: the broken rows are drawn into the strip, and kept faint by day.
const rows: PhotoGlazeStyle = { ...desk, interior: REGIONS.rowsD, interiorSize: [120, 2.4], interiorDepth: 0, roomMix: 0, see: 0.2, mullion: 0 };

export const GLAZING: PhotoGlaze = {
  lightBox: 0.12,
  lightBoxPeak: 0.7,
  weather: 0.45,
  styles: {
    ribbon: desk,
    rows,
    rowsB: { ...rows, f0: [0.2, 0.3, 0.43], interior: REGIONS.rowsB, interiorSize: [120, 4.25], see: 0.22, glow: 1.1 },
    punch: { ...desk, f0: [0.15, 0.26, 0.42], pane: 1.4, glow: 1.2, roomMix: 0.1, mullion: 0.05, mullionColor: [0.08, 0.09, 0.1] },
    curtain: { ...band, f0: [0.15, 0.27, 0.46], interiorSize: [60, 3.1] },
    base: { ...office, f0: [0.13, 0.25, 0.46], hue: 0.7, pane: 1.6, interiorSize: [56, 3.5], interiorDepth: 1.2, see: 0.25, glow: 1.3, scatter: 0.15, mullion: 0 },
    gym: { ...office, f0: [0.12, 0.21, 0.36], pane: 1.5, interior: REGIONS.gymS, interiorSize: [59, 4.6], interiorDepth: 1.2, roomMix: 0.1, see: 0.3, glow: 1.2, scatter: 0, mullion: 0 },
    high: { ...band, f0: [0.22, 0.31, 0.42], pane: 1.8, mullion: 0.1, mullionColor: [0.5, 0.52, 0.55] },
    shop: { ...around, envMix: 0.25, f0: [0.07, 0.08, 0.09], hue: 0.3, pane: 1.6, warp: 0.004, vary: 0.08, see: 0.6, glow: 1.1, mullion: 0.04, mullionColor: [0.05, 0.05, 0.06] },
    clear: { ...around, envMix: 0.25, f0: [0.07, 0.09, 0.1], hue: 0.4, pane: 1.6, warp: 0.004, vary: 0.1, opacity: 0.3, nightOpacity: 0.35, film: [0.03, 0.05, 0.06], filmOpacity: 0.12 },
    canopy: { f0: [0.06, 0.08, 0.08], opacity: 0.2, warp: 0, film: [0.2, 0.24, 0.24], filmOpacity: 0.2 },
    fine: { retire: 140 },
  },
};
