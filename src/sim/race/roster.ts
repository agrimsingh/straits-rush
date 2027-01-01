import { classDef } from './classes';
import data from './roster.json';
import type { KartStats } from './kart';
import { forkRng, shuffle } from './rng';
import type { Entrant, SpeedClass, SpeedClassId } from './types';

export type RosterStats = { speed: number; acceleration: number; weight: number; handling: number; driftCharge: number };
export interface Character { id: string; name: string; number: number; weightClass: string; stats: RosterStats; favoredKarts: string[]; archetype: string; color: string; reserve: boolean }
export interface KartModel { id: string; name: string; statMods: RosterStats }

export const CHARACTERS: Character[] = data.racers;
export const KARTS: KartModel[] = data.karts;
export const CUPS = data.cups;
export const MODES = data.modes;
export const DEFAULTS = data.defaults;
export const characterById = (id: string) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
export const kartById = (id: string) => KARTS.find((c) => c.id === id) ?? KARTS[0];

export const SPEED_CLASSES: SpeedClass[] = data.speedClasses.map((c) => {
  const { pips, scale, boostGain, timeScale, assistSuggested } = classDef(c.id);
  return { id: c.id as SpeedClassId, name: c.name, scale, boostGain, pips, timeScale, assistSuggested };
});
export const speedClassById = (id: SpeedClassId) => SPEED_CLASSES.find((c) => c.id === id) ?? SPEED_CLASSES[2];

/** Provisional mapping until the handling team supplies one. */
export function statsFor(character: string, kart: string): KartStats {
  const c = characterById(character).stats, k = kartById(kart).statMods;
  const t = (key: keyof RosterStats) => (Math.min(10, Math.max(1, c[key] + k[key])) - 5.5) / 4.5; // -1..1
  return { topSpeed: 1 + 0.025 * t('speed'), accel: 1 + 0.15 * t('acceleration'), mass: 1 + 0.3 * t('weight'), handling: 1 + 0.06 * t('handling'), traction: 1, charge: 1 + 0.08 * t('driftCharge') };
}

/** Build a grid. Humans start at the back. */
export function makeGrid(seed: number, humans: { character: string; kart: string }[] = [], size = 12): Entrant[] {
  const rng = forkRng(seed, 'grid');
  const taken = new Set(humans.map((h) => h.character));
  const pool = shuffle(CHARACTERS.filter((c) => !taken.has(c.id)), rng);
  const out: Entrant[] = [];
  for (let i = 0; i < size - humans.length; i++) {
    const c = pool[i % pool.length];
    out.push({ character: c.id, kart: rng.pick(c.favoredKarts.slice(0, 2)), controller: 'ai' });
  }
  for (const h of [...humans].reverse()) out.push({ ...h, controller: 'human' });
  return out;
}
