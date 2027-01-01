// Speed class table. The scale values are reference numbers; the kart controller owns how a class is applied.
import type { KartModifiers } from '../../types';
import data from './classes.json';

export type ClassId = 'relaxed' | 'casual' | 'standard' | 'expert';

export interface ClassDef {
  id: ClassId;
  name: string;
  /** 1..4, slowest first. */
  pips: number;
  /** Multiplier on standard top speed. */
  scale: number;
  /** Multiplier on the excess of boost multipliers. */
  boostGain: number;
  gravity: number;
  /** Expected race length relative to standard. */
  timeScale: number;
  tier: ClassId;
  assistSuggested: boolean;
  topSpeed: number;
}

/** Slowest first. */
export const CLASSES: readonly ClassDef[] = (data.classes as Omit<ClassDef, 'topSpeed'>[]).map((c) => ({ ...c, topSpeed: data.baseTopSpeed * c.scale }));
export const CLASS_IDS: readonly ClassId[] = CLASSES.map((c) => c.id);
export const DEFAULT_CLASS = data.default as ClassId;
export const TIME_TRIAL_CLASS = data.timeTrial as ClassId;

export const isClassId = (id: string): id is ClassId => CLASSES.some((c) => c.id === id);
/** Unknown ids fall back to standard, matching the engine default. */
export const classDef = (id: string): ClassDef => CLASSES.find((c) => c.id === id) ?? CLASSES[2];
export const classRank = (id: string): number => CLASS_IDS.indexOf(classDef(id).id);
/** This class and every slower one. */
export const classesUpTo = (id: string): ClassId[] => CLASS_IDS.slice(0, classRank(id) + 1);

/** Apply a class through modifiers, for controllers that ignore config.speedClass. */
export function applyClassMods(mods: KartModifiers, id: string): void {
  const c = classDef(id);
  mods.topSpeed *= c.scale;
  mods.gravity *= c.gravity;
}
