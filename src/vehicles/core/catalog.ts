/** Visual catalog of the roster. Pure data, safe in Node. */
import data from './catalog.json';

export interface Stats5 { speed: number; acceleration: number; weight: number; handling: number; driftCharge: number }
export interface Livery { primary: string; secondary: string; trim: string }

export interface RacerInfo {
  id: string; name: string; number: number; kind: 'animal' | 'human' | 'automaton'; species: string;
  weightClass: 'light' | 'medium' | 'heavy'; stats: Stats5; tagline: string; statBlurb: string;
  palette: { body: string; primary: string; secondary: string; accent: string };
  liveryColor: string; rig: 'biped-standard' | 'wide-mount'; favoredKarts: string[]; reserve: boolean;
}
export interface KartInfo {
  id: string; name: string; role: string; statMods: Stats5; statBlurb: string;
  defaultPaint: Livery; dimensionsM: { length: number; width: number; height: number };
  liverySlot: 'primary' | 'secondary';
}
export interface ItemInfo {
  id: string; name: string; sizeM: number; set?: string; iconColor?: string; color?: string;
  variants?: { id: string; name: string; charges: number; look: string }[];
}

export const RACERS = data.racers as RacerInfo[];
export const KARTS = data.karts as KartInfo[];
export const ITEMS = data.items as ItemInfo[];
/** Drift tiers, index 1..3 (index 0 unused). */
export const DRIFT_TIERS = [{ level: 0, name: '', color: '#FFFFFF' }, ...data.drift];
export const DEFAULT_RACER = 'mika';
export const DEFAULT_KART = 'quayside';

export const racerInfo = (id: string): RacerInfo | undefined => RACERS.find((r) => r.id === id);
export const kartInfo = (id: string): KartInfo | undefined => KARTS.find((k) => k.id === id);

/** Base item id for a variant id such as kopi_x3. */
export function itemFamily(id: string): string {
  for (const i of ITEMS) if (i.id === id || i.variants?.some((v) => v.id === id)) return i.id;
  return id;
}

/** Paint for a kart driven by a racer. Pass null to get the kart's own paint. */
export function liveryFor(kartId: string, racerId: string | null): Livery {
  const k = kartInfo(kartId) ?? kartInfo(DEFAULT_KART)!;
  const out = { ...k.defaultPaint };
  const r = racerId ? racerInfo(racerId) : undefined;
  if (r) out[k.liverySlot] = r.liveryColor;
  return out;
}
