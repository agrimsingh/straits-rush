// Photographic cladding and glazing for Six Battery Road. Maps are built by textures.py.
import { at, type HeroAtlas, type HeroFrame, type HeroMesh, type HeroSurface } from '../../api';
import type { Hex, Vec3 } from '../../../core/types';
import type { PhotoGlaze, PhotoGlazeStyle } from '../../photoglaze-api';
import { REGIONS } from './regions';

interface Look {
  /** Granite albedo at the foot and at the crown. */
  low: Hex; high: Hex; rough: number;
  f0: Vec3; gain: number; blind: Vec3; blinds: number; see: number; recess: number; vary: number;
  fineBlinds: boolean; mullion: number; louvre: number;
  /** Podium glass: tones of the fritted facets, their night glow, reflectance and brightness of the rooms behind. */
  crystal: Hex[]; lantern: number; veil: number; lining: Vec3; refl: number; hall: number;
}
/** Dark granite, near-flush glazing with blinds set by room, and a see-through glass podium. */
export const LOOK: Look = {
  low: '#7a6c63', high: '#877c78', rough: 0.42, f0: [0.06, 0.17, 0.18], gain: 1.7, blind: [0.24, 0.66, 0.64], blinds: 0.55, see: 0.25, recess: 0.1, vary: 0.12,
  fineBlinds: true, mullion: 0.07, louvre: 0.6,
  crystal: ['#b9c8d4', '#aebfcb', '#c4d1db', '#a6b8c6', '#b4c4d0', '#bfcdd8'], lantern: 0.16, veil: 0.45, lining: [0.5, 0.58, 0.66], refl: 0.14, hall: 2.2,
};

export const ATLAS: HeroAtlas = { albedo: 's2/six_albedo.png', normal: 's2/six_normal.png', orm: 's2/six_orm.png', regions: REGIONS, fallback: LOOK.low, fine: true };

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const parse = (h: Hex) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const hex = (c: number[]): Hex => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, srgb(v))) * 255).toString(16).padStart(2, '0')).join('');
const BASE = parse('#d8c8b8');

/** Granite colour `t` of the way up the tower. */
export function stoneAt(t: number, k = 1): Hex {
  const a = parse(LOOK.low), b = parse(LOOK.high), q = Math.round(Math.min(1, Math.max(0, t)) * 12) / 12;
  return hex(a.map((v, i) => (v + (b[i] - v) * q) * k));
}
const tintFor = (c: Hex): Hex => hex(parse(c).map((v, i) => v / BASE[i]));

export const plainStone = (t: number, k = 1, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'granite-polished', tint: stoneAt(t, k), rough: LOOK.rough + 0.04, wear: 0.1, ...o });
export const cladStone = (region: string | undefined, t: number, k = 1): HeroSurface => ({ mat: 'paint', wear: 0, rough: LOOK.rough, tint: tintFor(stoneAt(t, k)), atlas: region ? { region } : {} });
export const louvreSkin = (t: number, k = 1): HeroSurface => ({ mat: 'paint', wear: 0, tint: tintFor(stoneAt(t, k)), atlas: 'louvre' });

/** Tiles a panel grid of `cols` x `rows` panels over a rectangle of wall. */
export function cladGrid(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, region: 'wall' | 'pier', pw: number, ph: number, t: number | ((h: number) => number), k = 1) {
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  const [C, R] = region === 'wall' ? [8, 6] : [1, 6], r = REGIONS[region];
  const nc = Math.max(1, Math.round((s1 - s0) / pw)), nr = Math.max(1, Math.round((h1 - h0) / ph));
  const cw = (s1 - s0) / nc, rh = (h1 - h0) / nr;
  for (let j = 0; j < nr; j += R) {
    const rows = Math.min(R, nr - j), y0 = h0 + j * rh, y1 = y0 + rows * rh;
    m.use(cladStone(undefined, typeof t === 'number' ? t : t((y0 + y1) / 2), k));
    for (let i = 0; i < nc; i += C) {
      const cols = Math.min(C, nc - i), x0 = s0 + i * cw, x1 = x0 + cols * cw, n = m.pos.length / 3;
      m.quad(at(f, x0, y0, d), at(f, x1, y0, d), at(f, x1, y1, d), at(f, x0, y1, d));
      const u1 = r[0] + ((r[2] - r[0]) * cols) / C, v1 = r[1] + ((r[3] - r[1]) * rows) / R;
      m.uv.splice(n * 2, 8, r[0], r[1], u1, r[1], u1, v1, r[0], v1);
    }
  }
}

const office: PhotoGlazeStyle = {
  env: REGIONS.glaze_city, envRange: [0, 80], envDist: 150, envRepeat: 2, envMix: 0.9, envGain: LOOK.gain, probe: 1,
  f0: LOOK.f0, hue: 0.6, pane: 1.4, warp: 0.005, vary: LOOK.vary, dust: 0.12,
  interior: REGIONS.glaze_office, interiorSize: [26, 2.4], interiorDepth: 1.4, see: LOOK.see, glow: 1.3,
  blind: LOOK.blind, scatter: 0.2, spot: 0.4, mullion: LOOK.mullion, mullionColor: [0.03, 0.035, 0.035],
};
const street: PhotoGlazeStyle = { env: REGIONS.glaze_street, envRange: [-20, 50], envDist: 0, envRepeat: 2, envMix: 0.9, envGain: 1.3, probe: 0.8, vary: 0.1, dust: 0.1 };
const R = LOOK.refl;
const clear: PhotoGlazeStyle = { ...street, envGain: 1.5, f0: [R * 0.85, R, R * 1.15], hue: 0.4, pane: 1.8, warp: 0.004, opacity: 0.1, nightOpacity: 0.5, film: [0.2, 0.28, 0.36], filmOpacity: 0.05, dust: 0.05 };
const hall: PhotoGlazeStyle = { ...street, envMix: 0, probe: 0, f0: [0.03, 0.04, 0.05], hue: 0.2, pane: 2.1, warp: 0, vary: 0, dust: 0, interior: REGIONS.glaze_hall, interiorSize: [44, 4.4], interiorDepth: 3, see: 1.0, glow: LOOK.hall, mullion: 0.1, mullionColor: [0.05, 0.06, 0.07] };

export const GLAZING: PhotoGlaze = {
  weather: 0.4,
  styles: {
    office,
    cbd: { ...office, env: REGIONS.glaze_cbd },
    podium: { ...street, f0: [0.08, 0.12, 0.13], hue: 0.3, pane: 1.4, warp: 0.008, interior: REGIONS.glaze_office, interiorSize: [26, 3], see: 0.3, glow: 1.3, blind: [0.2, 0.4, 0.38], scatter: 0.2, mullion: 0.04 },
    clear,
    veil: { ...clear, f0: [0.12, 0.15, 0.18], film: [0.62, 0.72, 0.82], filmOpacity: LOOK.veil, opacity: 0.15 },
    veil2: { ...clear, f0: [0.18, 0.22, 0.26], film: [0.7, 0.8, 0.9], filmOpacity: LOOK.veil * 1.35, opacity: 0.15 },
    veil3: { ...clear, f0: [0.24, 0.29, 0.34], film: [0.55, 0.66, 0.78], filmOpacity: LOOK.veil * 0.75, opacity: 0.15 },
    // Pale lining behind the fritted facets.
    lining: { ...hall, f0: [0.05, 0.06, 0.07], pane: 3, blind: LOOK.lining, glow: LOOK.hall * 0.8, mullion: 0.03, mullionColor: [0.3, 0.34, 0.38] },
    // Glazing behind the clear facets, crossed by close pale fins.
    fins: { ...hall, ...street, envMix: 0.5, probe: 0.4, f0: [0.05, 0.06, 0.07], pane: 1.2, see: 0.35, mullion: 0.12, mullionColor: [0.36, 0.4, 0.44] },
    fine: { retire: 120 },
  },
};
