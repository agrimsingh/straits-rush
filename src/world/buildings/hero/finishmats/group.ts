// Per-building settings of the shared material pass.
import type { Hex } from '../../core/types';
import type { HeroBuilding, HeroSurface, HeroWindow } from '../api';
import { resolveFinish } from '../reflections';
import type { HeroFinish, HeroGlassFinish } from '../reflections';
import { gainHex, glazed, muteHex, r2, remat, tune, weathered } from './index';
import type { Glass, Wear } from './index';

interface Dress { wear: Wear; glass: Glass; finish: Partial<HeroFinish> & { glass?: HeroGlassFinish }; surf?: (s: HeroSurface) => HeroSurface; win?: (w: HeroWindow) => HeroWindow }

/** Daylight refit of CapitaGreen's double skin to the deeper blue-green seen from Central Boulevard. */
interface Skin { glass: Hex; gain: number; see: number; band: number; refl: number; clad: number; coat: number }
const CG: Skin = { glass: '#3f6a7e', gain: 0.38, see: 0.4, band: 0.25, refl: 0.8, clad: 0.45, coat: 0.6, ...tune<Partial<Skin>>('cg', {}) };
const CG_CLAD = new Set(['#93aab0', '#a4a8a8', '#bcc2c2', '#a0a8a9', '#8aa2a8', '#8aa0a6', '#6c8086', '#7f98a0', '#84999f']);

const DRESS: Record<string, Dress> = {
  'city-house': {
    wear: { age: 0.45, wear: 0.12, weather: 1.6, detail: 0.4 },
    glass: { vary: 0.1, steady: 0.75, lit: 1.15 },
    finish: { weather: 0.9, glass: { grime: 0.45, vary: 0.7, distort: 0.7, blinds: 0.12, falloff: 0.8 } },
    surf: (s) => {
      // frosted panes read as backlit glass
      if (s.sculpt === 'frost') return { ...s, tint: '#5e6868', mirror: 0.5, glow: tune('cfrost', 0.16), glowColor: '#f0e6d8', wash: [4 + 3.4, 2.2] };
      if (s.tint === '#34484a') return { ...s, tint: '#566060', glow: 0.12, glowColor: '#f0e6d8' };
      if (s.sculpt === 'canopy') return { ...s, mirror: 0.35 };
      if (s.mat === 'glass-clear' && s.tint === '#6a8a8c') return { ...s, tint: '#6c7c80' };
      return s;
    },
  },
  capitagreen: {
    wear: { wear: 0.15, weather: 1.5, detail: 0.3 },
    glass: { mute: 0.1, lit: 1.1 },
    finish: { weather: 0.7, glass: { gain: CG.gain, coat: CG.coat, grime: 0.3, vary: 0.5, distort: 0.5, sat: 0.75, hue: 0.65 } },
    win: (w) => (w.tint === '#4a7a84'
      ? { ...w, tint: CG.glass, reflect: r2((w.reflect ?? 0.3) * CG.refl), see: w.depth === 1 ? CG.band : r2((w.see ?? 1) * CG.see) }
      : w),
    surf: (s) => {
      if (s.mat === 'paint' && s.tint && CG_CLAD.has(s.tint)) return { ...s, tint: gainHex(s.tint, [CG.clad * 0.9, CG.clad, CG.clad * 1.1]), bounce: r2((s.bounce ?? 0) * 0.5) };
      // white cladding of the colonnade, in jointed panels
      if (s.tint === '#d6d8d6' && s.mat === 'paint') return { ...s, mat: 'aluminium', metal: 0, tint: '#c8cac8', joints: [0, 1.5, 0.015, 0.35] };
      if (s.tint === '#c8ccca' && s.mat === 'paint') return { ...s, tint: '#b4b6b4' };
      if (s.mat === 'paint' && s.tint && !s.glow && !s.indoor) return { ...s, tint: muteHex(s.tint, 0.3) };
      return s;
    },
  },
  'manulife-tower': {
    wear: { age: 0.4, wear: 0.12, weather: 1.5, detail: 0.3 },
    glass: { vary: 0.1, steady: 0.8, mute: 0.2 },
    finish: { weather: 0.8, glass: { grime: 0.35, vary: 0.65, distort: 0.55, sat: 0.75 } },
    surf: (s) => (s.mat === 'granite' && s.tint && !s.indoor ? { ...s, tint: muteHex(s.tint, 0.15), detail: Math.max(s.detail ?? 1, 0.5) } : s),
  },
};

/** Wraps a hero so that its materials go through the shared pass. */
export function dressed(h: HeroBuilding): HeroBuilding {
  const D = DRESS[h.id];
  if (!D || tune('off', [] as string[]).includes(h.id)) return h;
  const f = resolveFinish(h.finish) ?? {}, wear = { ...D.wear, ...tune<Wear>(`${h.id}.wear`, {}) }, glass = { ...D.glass, ...tune<Glass>(`${h.id}.glass`, {}) };
  const fin = tune<HeroFinish>(`${h.id}.finish`, {});
  return {
    ...h,
    finish: { ...f, ...D.finish, ...fin, glass: { ...f.glass, ...D.finish.glass, ...fin.glass } },
    build(c) {
      h.build(c);
      if (c.lod === 2) return;
      remat(c.m, { surf: (s) => { const o = weathered(s, wear); return D.surf ? D.surf(o) : o; }, win: (w) => glazed(D.win ? D.win(w) : w, glass) });
    },
  };
}
