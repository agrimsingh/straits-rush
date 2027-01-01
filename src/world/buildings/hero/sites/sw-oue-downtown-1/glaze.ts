// Atlas and glazing of the Downtown Gallery frontage. Each stretch shows an elevation composed from generated
// interiors and mirrored towers under a lighter live reflection; atlas.py in the site data builds the sheet.
import type { HeroAtlas, HeroMesh, HeroSurface } from '../../api';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import type { Hex, Vec3 } from '../../../core/types';
import { LAY, REGIONS, SIZE } from './regions';

const TUNE: Record<string, number> = process.env.OUE_TUNE ? JSON.parse(process.env.OUE_TUNE) : {};
export const tune = (k: string, v: number) => TUNE[k] ?? v;

export const ATLAS: HeroAtlas = { albedo: 'e-r3/albedo.png', regions: REGIONS, fallback: '#6c7076' };
export const art = (region: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'paint', atlas: { region, scan: 0 }, rough: 0.5, metal: 0, wear: 0.05, ...o });

const grey = (v: number, cool = 0.1): Vec3 => [+(v * (1 - cool)).toFixed(3), +v.toFixed(3), +(v * (1 + cool)).toFixed(3)];
const env: PhotoGlazeStyle = { env: REGIONS.env, envRange: [-10, 60], envMix: 0.9, envDist: 200, envRepeat: 3, probe: tune('probe', 0.3), probeGain: 1.1, envGain: tune('gain', 0.9), hue: 0.4, warp: 0.005, vary: 0.12, dust: 0.02 };
// The height only sets the filter footprint; a larger one keeps the elevation crisp at grazing angles.
const inner = (n: string, depth = 0): PhotoGlazeStyle => ({ interior: REGIONS[n], interiorSize: [SIZE[n][0], Math.max(SIZE[n][1], 40) * (depth ? 0.4 : 1)], interiorDepth: depth, roomMix: 0 });

export const BAY = (LAY.t1 - LAY.t0) / LAY.nb, WBAY = (LAY.end - LAY.t1) / LAY.nw;
export const PIER = LAY.pier, WPIER = LAY.wpier;
/** Pane pitch of the unbroken south run. */
export const SPITCH = LAY.p1 / Math.round(LAY.p1 / LAY.pitch);

const sheet = (n: string, pane: number, see: number, f0: number, glow: number): PhotoGlazeStyle => ({
  ...env, ...inner(n), pane, see: tune(n, see), f0: grey(f0 * tune('f0', 1)), glow: glow * tune('glow', 1), mullion: 0.03, mullionColor: grey(0.05),
});
const ground: PhotoGlazeStyle = { ...env, envGain: 0.5, f0: grey(0.05, 0.08), hue: 0.3, pane: 2.4, warp: 0.004, vary: 0.06, see: tune('gSee', 0.75), glow: tune('gGlow', 1.4), mullion: 0.03, mullionColor: grey(0.02) };

export const GLAZING: PhotoGlaze = {
  weather: 0.3, indoorDay: tune('inDay', 0.6),
  styles: {
    south: sheet('south', SPITCH, 1.3, 0.14, 1.0),
    atrium: sheet('atrium', 1.5, 1.1, 0.1, 1.2),
    tower: sheet('tower', (BAY - PIER) / 5, 1.15, 0.1, 1.4),
    wing: sheet('wing', (WBAY - WPIER) / 5, 1.15, 0.1, 1.1),
    // Clear glass over the modelled shops.
    front: { ...env, envGain: 0.6, f0: grey(0.05, 0.08), pane: 2.4, opacity: tune('fOp', 0.3), vary: 0.05, nightOpacity: 0.5 },
    groundN: { ...ground, ...inner('groundN', 0.3) },
    groundS: { ...ground, ...inner('groundS', 0.3) },
    recess: { ...ground, ...inner('recess', 1.2), see: 0.45, glow: 1.0, mullion: 0 },
    fine: { retire: 140 },
  },
};

const FAR: Record<string, [Hex, number]> = { south: ['#8a96a2', 0.7], atrium: ['#4a525c', 0.5], tower: ['#48505a', 0.5], wing: ['#646c76', 0.5] };
const FAR_ART: Record<string, Hex> = { ribs: '#a4a8ae', panels: '#8c9096', lobby: '#4a4038' };

/** The farthest LOD draws plain equivalents of the atlas and glazing, so it needs neither. */
export function plainFar(m: HeroMesh) {
  const use = m.use.bind(m), window = m.window.bind(m);
  m.use = (s) => {
    if (typeof s === 'string' || (!s.atlas && !s.photo)) return use(s);
    const { atlas, photo: _, ...rest } = s;
    return use(atlas ? { ...rest, tint: FAR_ART[typeof atlas === 'object' && 'region' in atlas ? String(atlas.region) : ''] ?? '#6c7076', detail: 0.2 } : rest);
  };
  m.window = (a, b, c, d, w) => {
    if (!w.photo) return window(a, b, c, d, w);
    const { photo, crop: _, ...rest } = w, len = Math.hypot(b[0] - a[0], b[2] - a[2]), hgt = d[1] - a[1];
    const [tint, reflect] = FAR[photo] ?? ['#4a4440', 0.3];
    const nx = Math.max(1, Math.round(len / 6)), ny = Math.max(1, Math.round(hgt / 4.4));
    return window(a, b, c, d, { ...rest, tint, reflect, lit: Math.max(0.6, rest.lit), cell: [len / nx, hgt / ny], litShare: FAR[photo] ? 0.35 : 0.8, bars: [4, 1], frame: [0, 0.15], frameColor: '#5a6068' });
  };
}
