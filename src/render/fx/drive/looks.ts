import * as THREE from 'three';
import type { BoostSource } from '../../../sim/types';
import { DRIFT_TIERS } from '../../../vehicles/core/catalog';
import { fxColor } from '../lib';

/** Pull a colour toward its own grey. */
function mute(c: THREE.Color, k: number): THREE.Color {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const o = c.clone().lerp(new THREE.Color(l, l, l), k);
  return o.multiplyScalar(1 / Math.max(o.r, o.g, o.b));
}

export interface TierLook {
  color: THREE.Color; tail: THREE.Color;
  rate: number; size: number; life: number; speed: number; lift: number; stretch: number; power: number;
  halo: number; pool: number;
}

/** Deepens a hue so it survives tone mapping. */
function deepen(c: THREE.Color, k: number): THREE.Color {
  const m = Math.max(c.r, c.g, c.b);
  return new THREE.Color((c.r / m) ** k, (c.g / m) ** k, (c.b / m) ** k);
}
const tier = (i: number, o: Omit<TierLook, 'color' | 'tail'>): TierLook => {
  const c = fxColor(DRIFT_TIERS[i].color);
  const color = deepen(c, 1.6), tail = deepen(c, 2.2);
  // Teal bleaches fastest under tone mapping, so it starts deeper.
  if (i === 3) { color.setRGB(0, 1, 0.6); tail.setRGB(0, 0.9, 0.5); }
  return { color, tail, ...o };
};

export const TIERS: TierLook[] = [
  tier(0, { rate: 0, size: 0, life: 0, speed: 0, lift: 0, stretch: 0, power: 0, halo: 0, pool: 0 }),
  tier(1, { rate: 130, size: 0.07, life: 0.34, speed: 3.8, lift: 3.6, stretch: 0.07, power: 4, halo: 0.6, pool: 1.1 }),
  tier(2, { rate: 150, size: 0.058, life: 0.38, speed: 4.2, lift: 3.4, stretch: 0.07, power: 4, halo: 0.55, pool: 1.2 }),
  tier(3, { rate: 240, size: 0.058, life: 0.42, speed: 5, lift: 4, stretch: 0.07, power: 4, halo: 0.6, pool: 1.3 }),
];

export interface BoostLook { color: THREE.Color; sheath: THREE.Color; tail: THREE.Color; spill: THREE.Color; length: number; width: number; power: number; diamonds: number }

const FLAME = new THREE.Color(1, 0.62, 0.2), EMBER = new THREE.Color(1, 0.3, 0.03);
/** A flame tinted by its source. Cool sources keep a pale version of their own hue, since orange mixed with blue greys out. */
const look = (c: THREE.ColorRepresentation, k: number, length: number, width: number, power = 1, diamonds = 5): BoostLook => {
  const t = mute(fxColor(c), 0);
  const cool = t.b > t.r;
  const color = cool ? mute(t, 0.35) : FLAME.clone().lerp(t, k * 0.3);
  const sheath = cool ? mute(t, 0.15) : EMBER.clone().lerp(t, k * 0.75);
  return { color, sheath, tail: sheath, spill: mute(sheath, 0.6), length, width, power, diamonds };
};

const BASE: Record<BoostSource, BoostLook> = {
  drift: look('#ffffff', 0, 1.1, 0.36),
  pad: look('#4a7dff', 1, 1.35, 0.4, 1.1, 6),
  item: look('#ff8a2a', 0.5, 1.5, 0.44, 1.15, 6),
  start: look('#ffc060', 0.4, 1.25, 0.4),
  trick: look('#ffd890', 0.5, 1.1, 0.36),
  slipstream: look('#8cc8ff', 1, 0.95, 0.32, 0.8, 4),
  coins: look(FLAME, 0, 0, 0),
  other: look(EMBER, 0, 1.1, 0.36),
};
const DRIFT = [BASE.drift, look(TIERS[1].color, 0.6, 0.9, 0.32, 0.9, 4), look(TIERS[2].color, 0.8, 1.2, 0.38, 1, 5), look(TIERS[3].color, 1, 1.6, 0.46, 1.15, 7)];

export const boostLook = (src: BoostSource, level = 0): BoostLook => (src === 'drift' ? DRIFT[level] ?? BASE.drift : BASE[src] ?? BASE.other);
