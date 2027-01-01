// Site atlas and glazing styles. The panoramas are stitched from renders of the surroundings;
// the sign art is drawn. The script that builds the sheet is kept with the site data.
import type { HeroAtlas, HeroSurface } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { REGIONS } from './regions';

export const ATLAS: HeroAtlas = { albedo: 'hs_albedo.ktx2', regions: REGIONS, fallback: '#8a8e90' };

/** Surface showing one tile of the atlas. */
export const art = (region: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: { region, scan: 0 }, rough: 0.5, metal: 0, wear: 0.1, ...o });
/** Atlas tile that glows at night in its own colours. */
export const litArt = (region: string, glow: number, glowColor = '#fff0dc', o: Partial<HeroSurface> = {}) => art(region, { glow, glowColor, ...o });

const high: PhotoGlazeStyle = { env: REGIONS.envhi, envRange: [-20, 70], envMix: 0.95, envGain: 1.3, probe: 0.2, probeGain: 1.6 };
const street: PhotoGlazeStyle = { env: REGIONS.envlo, envRange: [-20, 70], envMix: 0.8, envGain: 1.1, probe: 0.6, vary: 0.12, dust: 0.2, warp: 0.005 };
const office: PhotoGlazeStyle = { interior: REGIONS.office, interiorSize: [40, 3.25], interiorDepth: 1.6, roomMix: 0.5 };

const tower: PhotoGlazeStyle = {
  ...high, ...office, f0: [0.27, 0.46, 0.58], hue: 0.6, pane: 1.25, warp: 0.004, vary: 0.06, dust: 0.05,
  see: 0.15, glow: 0.8, blind: [0.3, 0.36, 0.4], scatter: 0.45, mullion: 0.045, mullionColor: [0.015, 0.025, 0.035],
};
const ribbon: PhotoGlazeStyle = { ...street, ...office, f0: [0.07, 0.075, 0.08], hue: 0.2, pane: 1.5, see: 0.45, envGain: 0.8, glow: 1.0, blind: [0.5, 0.5, 0.47], roomMix: 0.7 };

export const GLAZING: PhotoGlaze = {
  lightBox: 0.08,
  lightBoxPeak: 0.8,
  weather: 0.6,
  styles: {
    tower,
    // the base of the slab, seen from the street with modelled mullions
    apron: { ...tower, ...street, envGain: 2.0, probe: 0.3, probeGain: 1.8, f0: [0.32, 0.56, 0.68], hue: 0.6, warp: 0.004, vary: 0.07, dust: 0.08, see: 0.15, roomMix: 0, interiorDepth: 0.2, scatter: 0, mullion: 0 },
    west: { ...tower, envGain: 1.95 },
    black: { ...street, f0: [0.04, 0.045, 0.05], hue: 0.3, pane: 1.25, see: 0.05, mullion: 0.03, mullionColor: [0.02, 0.02, 0.025] },
    ribbon,
    green: { ...street, ...office, interiorSize: [40, 6], roomMix: 0.15, f0: [0.2, 0.29, 0.26], hue: 0.7, pane: 2.2, warp: 0.004, see: 0.4, glow: 0.5, blind: [0.26, 0.36, 0.32], envGain: 1.2 },
    shop: { ...street, f0: [0.07, 0.08, 0.085], hue: 0.3, pane: 1.4, see: 0.6, glow: 1.0, blind: [0.55, 0.54, 0.5] },
    dim: { ...street, envGain: 0.7, f0: [0.06, 0.065, 0.07], hue: 0.3, pane: 1.4, see: 0.3, glow: 0.9, blind: [0.2, 0.2, 0.2] },
    clear: { ...street, f0: [0.1, 0.12, 0.12], hue: 0.4, pane: 1.4, opacity: 0.4, nightOpacity: 0.4, film: [0.04, 0.05, 0.05], filmOpacity: 0.15 },
    fine: { retire: 120 },
  },
};
