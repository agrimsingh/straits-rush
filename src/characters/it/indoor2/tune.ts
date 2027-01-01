/** Light on people in the hawker halls and in every venue after dark. Node-safe. */
import type { LightZone } from '../../../world/crowds/shared/contract';
import type { Venue } from '../indoor/ids';
import type { Hall } from './ids';

/** Gain on the room light, its tint, and the least share of it that comes from the room. */
export interface Lit { k: number; tint?: [number, number, number]; indoor?: number; /** Added light, whatever the venue gives. */ add?: [number, number, number] }
export interface Tune2 {
  /** Look of the bodies after dark, as in the first layer. */
  look: number[];
  day: Record<Hall, Lit>;
  night: Record<Hall | Venue, Lit>;
  /** Share of the extra places filled after dark, against the day. */
  extra: number;
  /** Share of the extra places filled in the halls. */
  hall: number;
  /** Share of the places the table groups leave empty that fill. */
  spare: number;
  /** Whether every hall is dressed, by day too. `?indoor2=all` does. */
  byDay: boolean;
}

export const BASE2: Tune2 = {
  look: [1.05, 1.0, 1.0, 1.0, 1.0, 1.0, 1.4, 1.2],
  day: { maxwell: { k: 1 }, complex: { k: 1 }, lps: { k: 1 } },
  night: {
    mall: { k: 1.1 }, museum: { k: 1.0 }, temple: { k: 1.15 }, dome: { k: 1 },
    maxwell: { k: 1.15, indoor: 0.8, tint: [1, 0.97, 0.92] }, complex: { k: 1 }, lps: { k: 0.75, tint: [1, 0.97, 0.93] },
  },
  extra: 1.2, hall: 0.6, spare: 0.6, byDay: false,
};
const scaled = (f: number) => Object.fromEntries(Object.entries(BASE2.night).map(([k, l]) => [k, { ...l, k: l.k * f }])) as Tune2['night'];
export const LOOKS2: Record<string, Tune2> = {
  base: BASE2,
  few: { ...BASE2, extra: 0.8, hall: 0.3, spare: 0.3 },
  full: { ...BASE2, extra: 1.5, hall: 1, spare: 1 },
  all: { ...BASE2, byDay: true },
  dim: { ...BASE2, night: scaled(0.8) },
  bright: { ...BASE2, night: scaled(1.25) },
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Writes the light on someone into `o`: r, g, b, indoor. `night` runs 0..1. */
export function light(Z: LightZone, day: Lit, night: Lit, t: number, o: number[]) {
  const one = (L: Lit, c: number, v: number) => v * L.k * (L.tint ? L.tint[c]! : 1) + (L.add ? L.add[c]! : 0);
  o[0] = mix(one(day, 0, Z.r), one(night, 0, Z.r), t);
  o[1] = mix(one(day, 1, Z.g), one(night, 1, Z.g), t);
  o[2] = mix(one(day, 2, Z.b), one(night, 2, Z.b), t);
  o[3] = mix(Math.max(Z.indoor, day.indoor ?? 0), Math.max(Z.indoor, night.indoor ?? 0), t);
  return o;
}
