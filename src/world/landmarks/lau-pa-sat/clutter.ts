// Meals, drinks, bags and leftovers on the dining tables. Each item is one or two flat cut-out cards.
import type { Surface } from '../_kit/kit';
import type { UV } from './atlas';
import type { Geo, P3 } from './geo';
import { HERO, HERO_H, HERO_W } from './heromap';
import type { Look } from './look';
import { edgeDist, type Table } from './plan';
import type { Seat } from './seating';

type Rect = readonly [number, number, number, number];
interface Item { r: UV; w: number; h: number }
// Pixel rectangles in unused space of hero.webp.
const CLUTTER: Rect[] = [
  [2606, 4838, 150, 114],
  [2768, 4838, 150, 123],
  [2930, 4838, 150, 117],
  [3092, 4838, 138, 150],
  [3242, 4838, 79, 150],
  [3333, 4838, 52, 150],
  [3397, 4838, 107, 150],
  [3516, 4838, 124, 150],
  [3652, 4838, 101, 150],
  [3765, 4838, 100, 150],
  [3877, 4838, 110, 150],
  [2606, 5000, 149, 150],
];
const item = ([x, y, w, h]: Rect, size: number): Item => ({ r: [x / HERO_W, 1 - (y + h) / HERO_H, (x + w) / HERO_W, 1 - y / HERO_H], w: (size * w) / h, h: size });
const C = (i: number, h: number) => item(CLUTTER[i], h), O = (i: number, h: number) => item(HERO[`table-food:${i}`], h);
const DISHES = [0, 1, 2, 3, 4, 5].map((i) => O(i, 0.22)).concat([C(0, 0.21), C(1, 0.2), C(2, 0.2)]);
const DRINKS = [O(6, 0.2), O(7, 0.2), O(8, 0.12), C(4, 0.21), C(5, 0.23)];
const BAGS = [O(10, 0.32), C(9, 0.32), C(8, 0.36), C(6, 0.36), C(7, 0.3), O(10, 0.3)];
const PACKS = [O(11, 0.44), C(10, 0.42), C(6, 0.4), C(7, 0.32), C(8, 0.4)];
const SMALL = [O(9, 0.12), C(3, 0.16), O(9, 0.12), C(11, 0.18)];
const BOWLS = C(3, 0.2);
const pick = <T,>(a: readonly T[], R: () => number) => a[Math.floor(R() * a.length) % a.length];
const TOP = 0.78;

function card(g: Geo, L: Look, it: Item, x: number, y: number, z: number, rot: number, lean = 0, s = 1) {
  const c = Math.cos(rot), n = Math.sin(rot), w = (it.w * s) / 2, h = it.h * s, b = -lean * h;
  const p = (u: number, v: number, o: number): P3 => [x + u * c + o * n, y + v, z - u * n + o * c];
  g.card(L.heroCut, p(-w, -0.01, 0), p(w, -0.01, 0), p(w, h, b), p(-w, h, b), it.r);
}
const cross = (g: Geo, L: Look, it: Item, x: number, y: number, z: number, rot: number, s = 1) => {
  card(g, L, it, x, y, z, rot, 0, s); card(g, L, it, x, y, z, rot + Math.PI / 2, 0, s);
};
/** A dish lying almost flat, tipped a little toward the diner. */
function dish(g: Geo, L: Look, it: Item, x: number, y: number, z: number, rot: number) {
  const c = Math.cos(rot), n = Math.sin(rot), w = it.w / 2, d = it.h * 0.55;
  const p = (u: number, v: number, o: number): P3 => [x + u * c + o * n, y + v, z - u * n + o * c];
  g.card(L.heroCut, p(-w, 0.005, d), p(w, 0.005, d), p(w, 0.1, -d), p(-w, 0.1, -d), it.r);
}
const lit = (g: Geo) => g.set(0.75, 1, 0.25);

/** A meal on a tray, in a frame whose +z faces the diner. */
export function tableMeal(g: Geo, L: Look, R: () => number, tray: Surface) {
  g.set(2.2); g.lump(tray, 0, TOP, 0, 0.46, 0.025, 0.34);
  g.set(0.75, 1, 2.25); // marked so look.ts can hide these cards
  dish(g, L, pick(DISHES, R), -0.06, TOP + 0.025, 0, (R() - 0.5) * 0.6);
  cross(g, L, pick(DRINKS, R), 0.15, TOP + 0.02, -0.06, R() * 3);
  g.set();
}

/** What else lies on a table and on its free stools. */
export function tableClutter(g: Geo, L: Look, t: Table, seats: Seat[], R: () => number) {
  const near = edgeDist(t.x, t.z) < 14, busy = seats.some((s) => s.taken);
  if (!near && R() < 0.6) return;
  lit(g);
  if (busy) {
    cross(g, L, pick(SMALL, R), (R() - 0.5) * 0.1, TOP, (R() - 0.5) * 0.1, R() * 3);
    if (R() < 0.7) cross(g, L, pick(DRINKS, R), (R() - 0.5) * 0.24, TOP, (R() - 0.5) * 0.24, R() * 3);
    if (R() < 0.35) cross(g, L, pick(BAGS, R), 0, TOP, 0, R() * 3, 0.85);
  } else if (R() < 0.5) { // a table waiting to be cleared
    cross(g, L, BOWLS, 0.1, TOP, 0.05, R() * 3);
    cross(g, L, pick(DRINKS, R), -0.15, TOP, -0.1, R() * 3);
  }
  for (const s of seats) {
    const x = s.sx * (t.long ? 1 : 0.33), z = s.sz * (t.long ? 0.3 : 0.33), q = R();
    if (s.taken) continue;
    if (!busy) { if (q < 0.08) cross(g, L, SMALL[0], x, TOP, z, R() * 3); continue; }
    if (q < 0.45) cross(g, L, pick(BAGS, R), x * 0.8, TOP, z * 0.8, R() * 3);
    else if (q < 0.75) {
      g.set(2.2); g.lump(L.trays[Math.floor(R() * 4)], x * 0.8, TOP, z * 0.8, 0.4, 0.025, 0.32, R());
      lit(g);
      if (R() < 0.5) cross(g, L, BOWLS, x * 0.8, TOP + 0.02, z * 0.8, R() * 3);
      else dish(g, L, pick(DISHES, R), x * 0.8, TOP + 0.025, z * 0.8, R() * 3);
    }
    if (R() < 0.5) cross(g, L, pick(PACKS, R), s.x, 0.55, s.z, R() * 3);
  }
  g.set();
}
