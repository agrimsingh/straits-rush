// Light on the people in the hall through the day. Pure data.
import type { CrowdLighting } from '../../crowds/api';

export type Folk = 'staff' | 'queue' | 'diners';
/** After dusk the hall's fittings carry the light; these levels match its exposure. */
const NIGHT: Record<Folk, number> = { staff: 2.2, queue: 1.4, diners: 1.0 };
/** By day the open sides let sky light in, and the fittings add a little. */
const DAY: Record<Folk, number> = { staff: 1.5, queue: 1.0, diners: 0.9 };
export const LIGHT_STEPS = 4;

/** Step 0 (day) to LIGHT_STEPS (night) for the sky's night factor, holding `was` near a boundary. */
export function lightStep(night: number, was = -1): number {
  const t = Math.min(1, Math.max(0, (night - 0.1) / 0.6)), x = t * t * (3 - 2 * t) * LIGHT_STEPS;
  return was >= 0 && Math.abs(x - was) < 0.75 ? was : Math.round(x);
}

export function peopleLight(who: Folk, step: number): CrowdLighting {
  const t = step / LIGHT_STEPS, mix = (a: number, b: number) => a + (b - a) * t, k = mix(DAY[who], NIGHT[who]);
  return { indoor: mix(0.85, 0.95), skyVis: mix(0.6, 0.3), irradiance: [mix(0.9, 0.92) * k, mix(0.94, 0.92) * k, mix(1.02, 0.94) * k] };
}
