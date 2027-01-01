// Scanned cladding, weathered coatings and graded glass for the Hong Leong Building. Tiles: finishmats/tiles.py.
import type { Hex } from '../../../core/types';
import type { HeroMesh, HeroSurface, HeroWindow } from '../../api';
import type { HeroFinish } from '../../reflections';
import { gainHex, paneHash, r2, remat, tileTint, tune, weathered } from '../../finishmats';
import { FIT } from './fit';

export const ATLAS = tune('hatlas', FIT.atlas);
const GLOW = tune('hglow', 0.62), AMBER = tune<Hex>('hamber', '#ffb460');

/** Perforated screen band. The Cross Street face takes the afternoon sun. */
export const screen = (sun: boolean): HeroSurface => ({
  mat: 'paint', tint: '#a8a69f', sculpt: sun ? 'screen2' : 'screen', glow: GLOW, glowColor: AMBER, wear: 0.05, age: 0.25,
  bounce: sun ? 0 : tune('hbounce', FIT.lift),
});
export const stone = (tint: Hex = tune<Hex>('hgran', FIT.stone)): HeroSurface => ({
  mat: 'granite', tint: tileTint(tint, 0.35), sculpt: 'granite', wear: 0.1, age: tune('hage', 0.5), bounce: tune('hgb', FIT.glift),
});
export const soffit: HeroSurface = { mat: 'paint', tint: tileTint('#a8a298', 0.4), sculpt: 'soffit', age: 0.4, bounce: 0.5 };

const FIN = tune('hfin', 0);
/** Optional site reflections. */
export const FINISH: HeroFinish | undefined = FIN ? {
  preset: 'kept', probes: [], combine: true, weather: 0.7, clear: 1.0, lod1: false,
  glass: { gain: tune('hgain', 1.0), hue: 0.6, distort: 0.5, grime: 0.35, blinds: 0, see: 0.8, sat: 0.7, vary: 0.6, contrast: 0.7, coat: 0.5, falloff: 0.6 },
} : undefined;

const BRONZE = new Set(['#7a5f48', '#9a7c5c', '#5e4838', '#8a6e52', '#8c6a52']);

function surf(s: HeroSurface): HeroSurface {
  if (s.sculpt) return s;
  if (s.mat === 'emissive' && s.glow === 0 && !s.indoor && s.tint && BRONZE.has(s.tint))
    return { mat: 'bronze', tint: gainHex(s.tint, FIT.bronze), rough: 0.4, metal: 0.35, detail: 0.6, wear: 0.15, age: 0.3, bounce: 0.15 };
  if (s.mat === 'emissive' && s.glowColor === '#ffa848') return { ...s, glowColor: AMBER };
  const out = weathered(s, { age: 0.35, wear: 0.1, detail: 0.25 });
  if (out !== s && s.tint === FIT.white) return { ...out, mat: 'aluminium', metal: 0, rough: 0.5 };
  return out;
}

const VARY = tune('hvary', 0.12), STEADY = tune('hsteady', FIT.steady), GAIN = tune('hgrade', FIT.grade);
function win(w: HeroWindow): HeroWindow {
  if (w.grade) return w;
  if (w.room !== 'dark' && w.room !== 'office' && w.room !== 'office-open' && w.room !== 'meeting') return w;
  // panes differ a little in how much sky they return
  const k = 1 + VARY * (Math.floor(paneHash(w) * 5) / 2 - 1);
  const out: HeroWindow = { ...w, grade: { gain: r2(GAIN * k), chroma: 0.15, steady: STEADY } };
  if (FIN) out.reflect = r2(Math.min(1, (w.reflect ?? 0.5) + tune('hrefl', 0.3)));
  return out;
}

export function dress(m: HeroMesh, lod: number) {
  if (lod === 2) return;
  remat(m, { surf, win });
}
