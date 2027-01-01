// The race surface of the active session, for layers that dress its surroundings or keep clear of it.
import { RaceField } from '../race/field';
import { raceOf } from '../race/spec';
import type { Clearance } from './clearance';
import type { Flat2, Rect } from './types';

export interface RaceArea {
  touches(r: Rect, pad?: number): boolean;
  /** Top of the race surface over (x, z) near y, or null. */
  heightAt(x: number, z: number, y: number, dy?: number): number | null;
  /** Outlines of the pieces of race surface in `r` within `dy` of y. */
  outlines(r: Rect, y: number, dy?: number): Flat2[];
}

const areas = new WeakMap<Clearance, RaceArea | null>();

export function raceArea(clear: Clearance): RaceArea | null {
  let a = areas.get(clear);
  if (a === undefined) {
    const r = raceOf(clear);
    areas.set(clear, (a = r.length ? new RaceField(r) : null));
  }
  return a;
}
