/** Chooses who works and eats in each hawker hall, and who comes out in the evening. Node-safe. */
import type { Want } from '../indoor/cast';
import type { Person } from '../pedfit/format';
import { rnd } from '../pedfit/scenes';
import type { Hall } from './ids';

export type Job = 'cook' | 'clean' | 'eat';
/** Share of customers in office clothes by day and in the evening, and of older customers. */
const OFFICE: Record<Hall, [number, number]> = { maxwell: [0.35, 0.15], complex: [0.1, 0.05], lps: [0.7, 0.3] };
const OLD: Record<Hall, number> = { maxwell: 0.2, complex: 0.4, lps: 0.08 };

/** Settles what kind of customer someone in a hall is. */
export function customer(w: Want, h: Hall, late: boolean) {
  w.hall = h; w.job = 'eat'; w.staff = false; w.late = late;
  w.office = rnd(w.key, 71) < OFFICE[h][late ? 1 : 0];
  w.senior = w.senior || (!w.office && rnd(w.key, 72) < OLD[h]);
  return w;
}

const vivid = (c: number) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return Math.max(r, g, b) - Math.min(r, g, b) > 110; };
/** Broad grins and open mouths look posed close to the camera. */
const GRINS = new Set(['office00', 'office01', 'office03', 'night00', 'night02', 'night06', 'night07', 'prom02', 'night01', 'busy13']);
const beaming = (p: Person) => GRINS.has(p.id);
/** Middle-aged customers who can pass among the older ones. */
const OLDER = new Set(['in2-eat00', 'ped17', 'com17', 'com20', 'ped07', 'busy04']);
const lum = (p: Person) => 0.2126 * p.topLin[0] + 0.7152 * p.topLin[1] + 0.0722 * p.topLin[2];

/** The best body for someone in a hall, or -1. */
export function chooseHall(people: readonly Person[], w: Want, used: (i: number) => number): number {
  let best = -1, top = Infinity;
  for (let i = 0; i < people.length; i++) {
    const p = people[i]!, ex = p.extras, staff = p.kind === 'staff';
    if (w.job !== 'eat') {
      if (!staff || !ex.includes('hall')) continue;
      let s = rnd(w.key, 500 + i) * 3 + used(i);
      if (ex.includes('clean') !== (w.job === 'clean')) s += 6;
      if ((p.sex === 'f') !== w.female) s += 1;
      if (s < top) { top = s; best = i; }
      continue;
    }
    if (staff) continue;
    // After work some of the evening crowd eats at Lau Pa Sat.
    const eve = ex.includes('eve');
    if (!ex.includes('hall') && !(eve && w.late && w.hall === 'lps')) continue;
    let s = rnd(w.key, 500 + i) * 3 + used(i);
    if ((p.sex === 'f') !== w.female) s += 4;
    if ((p.kind === 'senior') !== w.senior) s += w.senior ? (OLDER.has(p.id) ? 0.8 : 2) : 2.5;
    if ((p.kind === 'office') !== !!w.office) s += 2;
    if (ex.includes('scarf') !== w.scarf) s += 2.5;
    if (p.group !== w.group) s += 0.5;
    if (eve) s += 0.8;
    // Pale shirts glare under lamps. Plain ones are dyed darker instead.
    if (w.late) s += Math.min(1.5, Math.max(0, lum(p) - 0.4) * 3) * (p.plain >= 0.9 ? 0.5 : 1.3);
    if (!p.id.startsWith('in2-')) s += 0.5;
    // Loose shorts and bright cloth hold up less well close by.
    if (w.close) s += (p.legs < 0.6 ? 1.2 : 0) + (vivid(p.top) ? 0.8 : 0) + (beaming(p) ? 6 : 0) + (p.id.startsWith('in2-') ? -0.8 : 0);
    if (s < top) { top = s; best = i; }
  }
  return best;
}

/** How much less a body suits a visitor by day or after dark. */
export function suits(p: Person, w: Want): number {
  const eve = p.extras.includes('eve');
  if (!w.late) return eve || p.id.startsWith('in2-') ? 100 : 0;
  const near = w.close && beaming(p) ? 6 : 0;
  if (eve) return near - 1.6;
  // Most who come to the evening service wear practice clothes.
  if (w.venue === 'temple') return near + (w.devotee && !p.extras.includes('devotee') ? 6 : 0) + (lum(p) > 0.5 ? 1 : 0);
  // Shorts and pale summer clothes are rarer in the evening.
  return near + (p.legs < 0.8 ? 1.2 : 0) + (lum(p) > 0.6 ? 0.6 : 0);
}

/** Whether a plain pale shirt takes a darker colour after dark. */
export const dims = (p: Person, w: Want) => !!w.late && (!!w.hall || w.venue === 'temple') && lum(p) > 0.45 && rnd(w.key, 64) < 0.75;
