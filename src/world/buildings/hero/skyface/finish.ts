// Glazing finish for the Singapore Land cluster: coated glass and a filtered mullion grid that glows faintly at night.
import type { Hex } from '../../core/types';
import type { HeroFinish } from '../reflections';
import { tune } from './kit';

export const FINISHED = !!tune('fin', 1);

export interface Coat { hue: number; coat: number; see: number; blinds: number; vary: number; bar: Hex; width: number; glow?: number; glowColor?: Hex; falloff?: number }

export function coatFinish(key: string, c: Coat): HeroFinish | undefined {
  if (!FINISHED) return undefined;
  const t = (k: string, v: number) => tune(`${key}.${k}`, v);
  return {
    preset: 'new', probes: [], weather: 0.2, clear: 1.6,
    glass: { gain: 1.1, hue: t('hue', c.hue), coat: t('coat', c.coat), see: t('see', c.see), blinds: t('fbl', c.blinds), vary: c.vary, distort: 0.4, grime: 0.1, sat: 0.9, falloff: t('fo', c.falloff ?? 0.5) },
    mullions: { width: t('mw', c.width), color: tune(`${key}.mc`, c.bar), glow: t('mg', c.glow ?? 0), glowColor: c.glowColor ?? '#d8e2ff' },
  };
}
