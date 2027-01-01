// Cladding colours, glass and lighting levels read from the reference photos.
import type { Hex } from '../../../core/types';
import type { HeroFinish } from '../../reflections';

export interface Look {
  oue: {
    clad: Hex; clad2: Hex; glass: Hex; glass2: Hex; far: Hex; reflect: number; reflect2: number; bounce: number;
    lift: number; share: number; level: number; blinds: number; finish: HeroFinish;
  };
  mas: {
    clad: Hex; glass: Hex; reflect: number; bounce: number; lift: number; liftColor: Hex; recess: number;
    share: number; level: number; crown: number; finish: HeroFinish;
  };
}

const one: Look = {
  oue: {
    clad: '#a9abad', clad2: '#a3a5a7', glass: '#3d5a5c', glass2: '#5d8488', far: '#4f7276', reflect: 0.22, reflect2: 0.4,
    bounce: 0, lift: 0.03, share: 0.55, level: 0.6, blinds: 0.08,
    finish: { preset: 'kept', glass: { gain: 0.85, hue: 0.7, coat: 0.7, distort: 0.4, grime: 0.2, blinds: 0.03, see: 0.6, sat: 0.7, vary: 0.35, contrast: 0.9, falloff: 0.5 }, weather: 0.5, combine: true },
  },
  mas: {
    clad: '#8f7270', glass: '#3a3638', reflect: 0.3, bounce: 0.2, lift: 0.034, liftColor: '#f4e8e4', recess: 0.55,
    share: 0.62, level: 0.9, crown: 0.05,
    finish: { preset: 'kept', glass: { gain: 0.9, hue: 0.4, distort: 0.4, grime: 0.2, blinds: 0.05, see: 0.9, sat: 0.6, vary: 0.3, falloff: 0.3 }, weather: 0.6, combine: true },
  },
};

const two: Look = {
  oue: {
    ...one.oue, clad: '#b9bbbc', clad2: '#b3b5b6', glass: '#4a6c70', glass2: '#6a9096', far: '#5a8086', reflect: 0.34, reflect2: 0.52,
    finish: { ...one.oue.finish, glass: { ...one.oue.finish.glass, gain: 1.0, coat: 0.8 } },
  },
  mas: { ...one.mas, clad: '#866e6e', lift: 0.022, liftColor: '#ece8ee', recess: 0.45, share: 0.7, level: 1.2, crown: 0.03 },
};

export const LOOKS: Record<string, Look> = { one, two };
export const LOOK: Look = LOOKS[process.env.MASOUE_V ?? 'one'] ?? LOOKS.one;
