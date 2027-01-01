/**
 * Two stretches of chinatown-sprint refitted by hand from street photos: the Tung Ann corner at the end of Cecil
 * Street and Robinson Road from the SIF Building to Boon Tat Street.
 */
import type { SpeciesId } from '../core/catalog';
import type { Drop, Plan, Tree } from './types';

export const TRACK = 'chinatown-sprint';

type Side = 1 | -1;
type Look = Pick<Tree, 'lean' | 'up' | 'give' | 'xz'>;

const drop: Drop[] = [], trees: Tree[] = [];
/** Take out a standing tree, recorded where it was surveyed. */
const cut = (s: number, side: Side, e: number, x: number, z: number, own = true) => drop.push({ s, side, e, xz: [x, z], ...(own ? { own } : {}) }) - 1;
const add = (s: number, side: Side, e: number, sp: SpeciesId, v: number, h: number, c: number, look: Look = {}) => { trees.push({ s, side, e, sp, v, h, c, ...look }); };
/** Put a new tree on the trunk of a standing one. */
const swap = (from: number, sp: SpeciesId, v: number, h: number, c: number, look: Look = {}) => {
  const { s, side, e, xz } = drop[from];
  trees.push({ s, side, e, xz, sp, v, h, c, from, ...look });
};
const move = (from: number, s: number, e: number, sp: SpeciesId, v: number, h: number, c: number, look: Look = {}) => {
  trees.push({ s, side: drop[from].side, e, sp, v, h, c, from, up: 0.15, give: 1, ...look });
};
/** A tree off the route. `s` and `side` give the direction it is seen from. */
const off = (s: number, side: Side, x: number, z: number, sp: SpeciesId, v: number, h: number, c: number, look: Look & { from?: number } = {}) => {
  trees.push({ s, side, e: 0, xz: [x, z], sp, v, h, c, up: 0.15, give: 0, ...look });
};

// Tung Ann corner: mature trees in front of the 141 Cecil Street car park, crowns turned away from the lamp.
cut(1766.6, 1, 7.28, -531.62, 413, false);
off(1720, -1, -530.5, 411.5, 'tembusu', 0, 18.5, 13, { lean: 0 });
off(1720, -1, -532, 402, 'mahogany', 1, 16.5, 11, { lean: 40, from: cut(1766.07, 1, 15.69, -530.95, 404.57, false) });
off(1720, -1, -525.5, 416.3, 'tembusu', 1, 17.5, 12.5, { lean: -20, from: cut(1772, 1, 1.18, -526.12, 420.93) });
swap(cut(1780, 1, 1.18, -517.77, 425.3), 'sterculia', 1, 14, 9.5, { lean: 100 });
cut(1787, 1, 1.18, -511.78, 428.91);

// SIF Building: royal palms with a few leafy trees between them.
move(cut(1915, 1, 2.5, -432.67, 385.7), 1917, 1.6, 'royal-palm', 0, 13.5, 7.5, { give: 0.5 });
swap(cut(1924, 1, 2.26, -427.79, 378.14), 'royal-palm', 1, 14.5, 7.5);
move(cut(1933, 1, 2, -422.89, 370.59), 1937.5, 1.5, 'tembusu', 0, 11.5, 7.5, { lean: 0 });
add(1931, 1, 2.3, 'royal-palm', 0, 13, 7.5, { up: 0.15, give: 1 });
move(cut(1951, 1, 2, -413.51, 355.22), 1951, 2.3, 'royal-palm', 1, 13.5, 7.5);
move(cut(1960, 1, 2, -408.82, 347.57), 1958.5, 1.5, 'sterculia', 1, 12, 8, { lean: 80 });

// Boon Tat junction: two grown trees in the left bed and one spreading crown on the right corner.
cut(1998.4, 1, 1.01, -387.69, 315.48);
swap(cut(1997, 1, 0.97, -388.4, 316.69), 'trumpet-tree', 1, 12, 8, { lean: 80 });
swap(cut(2009, 1, 0.96, -380.96, 305.71), 'tembusu', 0, 13, 8.5, { lean: 80 });
add(2006.5, -1, 1.8, 'angsana', 1, 15.5, 12.5, { lean: 90, up: 0.15, give: 0.5 });

// Robinson Road beyond the junction.
const far = { lean: 80 };
off(2000, -1, -338.2, 279, 'tembusu', 1, 14.5, 10.5, far);
off(2000, -1, -330.1, 266, 'yellow-flame', 1, 13.5, 10.5, far);
off(2000, -1, -322.1, 253, 'tembusu', 0, 14.5, 10, far);
off(2000, -1, -314, 240, 'mahogany', 1, 15, 10, far);
off(2000, 1, -349.7, 256, 'tembusu', 1, 13, 9, far);
off(2000, 1, -342.2, 244, 'royal-palm', 0, 15, 8, far);
off(2000, 1, -337.3, 236, 'royal-palm', 1, 14, 7.5, far);

export const PLAN: Plan = { drop, trees };
