import type { InputSource } from '../../../input/types';
import { tuning, type KartEvent } from '../../../sim/kart';

/** [strong, weak, ms] for a player event, or null. */
export function rumbleFor(e: KartEvent): [number, number, number] | null {
  const m = (ref: number) => Math.min(1, Math.max(0.15, e.value / ref));
  switch (e.type) {
    case 'go':
      return [0.2, 0.3, 120];
    case 'stall':
      return [0.5, 0.2, 400];
    case 'hop':
      return e.level > 0 ? [0.2 + 0.1 * e.level, 0.5, 120] : [0, 0.2, 50];
    case 'driftStart':
      return [0.15, 0.2, 80];
    case 'chargeLevel':
      return [0.1 * e.level, 0.25 + 0.15 * e.level, 70 + 20 * e.level];
    case 'boostStart':
      return e.source === 'coin' ? null : [0.45, 0.6, 220];
    case 'land':
      return [0.8 * m(20), 0.3 * m(20), 140];
    case 'wall':
      return [m(22), 0.6 * m(22), 180];
    case 'bump':
      return [0.6 * m(10), 0.4, 120];
    case 'knocked':
      return [1, 0.8, 400];
    case 'splash':
      return [0.4 * m(1), 0.5 * m(1), 160];
    case 'railStart':
      return [0.3, 0.6, 120];
    case 'wallRideStart':
      return [0.5, 0.4, 140];
    case 'glideStart':
      return [0.2, 0.4, 200];
    case 'trick':
      return [0, 0.4, 100];
    case 'coin':
      return [0, 0.15, 40];
    case 'respawn':
      return [0.25, 0.2, 120];
    default:
      return null;
  }
}

export function playRumble(input: InputSource | null, e: KartEvent): void {
  const s = tuning.stage.rumbleScale;
  if (!input || s <= 0) return;
  const r = rumbleFor(e);
  if (r) input.rumble(Math.min(1, r[0] * s), Math.min(1, r[1] * s), r[2]);
}
