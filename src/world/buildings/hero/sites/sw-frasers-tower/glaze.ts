// Site atlas and glazing styles. Reflections stay with the engine so the glass still mirrors the sky at dusk;
// the interiors and the floodlight on the folded screen come from strips in the atlas.
import type { HeroAtlas } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { REGIONS } from './regions';

export const ATLAS: HeroAtlas = { albedo: 'd-r3/albedo.ktx2', regions: REGIONS, fallback: '#6a6e72' };

const BAY = 43.6 / 24;
// Strip means are about 0.3, so `lit` on a window is close to ten times its mean emission.
const office: PhotoGlazeStyle = { pane: BAY, warp: 0.004, vary: 0.08, dust: 0.06, interior: REGIONS.office, interiorSize: [60, 3.6], interiorDepth: 0.8, roomMix: 0, see: 0.1, glow: 0.36, probe: 0.6 };
const wing: PhotoGlazeStyle = { ...office, f0: [0.33, 0.46, 0.62], hue: 0.5, scatter: 0.08, mullion: 0.05, mullionColor: [0.03, 0.04, 0.05] };
const veil: PhotoGlazeStyle = { ...office, interior: REGIONS.veilf, interiorSize: [60, 4.5], interiorDepth: 0.3, roomMix: 0, f0: [0.36, 0.46, 0.56], hue: 0.4, scatter: 0, mullion: 0.06, mullionColor: [0.5, 0.53, 0.56] };

export const GLAZING: PhotoGlaze = {
  lightBox: 0.1,
  lightBoxPeak: 1.6,
  weather: 0.4,
  styles: {
    wing,
    spandrel: { ...wing, f0: [0.3, 0.42, 0.57], see: 0.05, roomMix: 0, interiorDepth: 0.2 },
    veil,
    veilDark: { ...veil, interior: REGIONS.veild, interiorDepth: 0.2, roomMix: 0, scatter: 0, see: 0.08 },
    spine: { ...veil, f0: [0.36, 0.44, 0.52], mullion: 0, pane: BAY * 3, warp: 0, vary: 0, scatter: 0 },
    flood: { ...veil, f0: [0.38, 0.46, 0.54], roomMix: 0, interior: REGIONS.flood, interiorSize: [29, 4.5], interiorDepth: 0, see: 0.06, glow: 0.33, scatter: 0, vary: 0.1, mullion: 0.04, mullionColor: [0.6, 0.63, 0.66] },
    fine: { retire: 110 },
    lobby: { f0: [0.07, 0.085, 0.1], hue: 0.3, pane: 1.82, warp: 0.005, vary: 0.1, see: 0.5, glow: 0.7, probe: 0.8 },
    low: { ...office, interior: REGIONS.dim, interiorSize: [40, 4.5], interiorDepth: 0.8, f0: [0.06, 0.08, 0.13], hue: 0.5, pane: 1.53, see: 0.1, roomMix: 0.1, glow: 0.5 },
    podium: { ...office, f0: [0.36, 0.42, 0.48], hue: 0.3, pane: 1.67, see: 0.15, glow: 0.45 },
    grid: { ...office, f0: [0.16, 0.2, 0.26], hue: 0.4, pane: 1.53, see: 0.12, scatter: 0.06, mullion: 0.04, mullionColor: [0.06, 0.07, 0.08] },
    clear: { f0: [0.07, 0.08, 0.09], hue: 0.3, pane: 1.8, warp: 0.004, vary: 0.15, opacity: 0.5, nightOpacity: 0.3, probe: 0.9, dust: 0.06 },
  },
};
