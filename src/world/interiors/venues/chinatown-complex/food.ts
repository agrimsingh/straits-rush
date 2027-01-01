import type { Dish, Tenant } from './tenants';

/** Photographed food for one dish: its served picture and, where stalls display it in bulk, its tray. */
export interface Food { dish: number; tray?: number }
const F = (dish: number, tray?: number): Food => ({ dish, tray });

/** Keyed by the dish's English name in tenants.ts. Drinks have no entry. */
export const FOOD: Record<string, Food> = {
  'Char Siew Rice': F(2, 6), 'Roast Pork & Char Siew': F(2, 2), 'Pork Chop Rice': F(31), 'Braised Pork Rice': F(32, 2),
  'Char Kway Teow': F(3, 30), 'Char Kway Teow (Large)': F(3, 30), 'Fried Rice': F(4),
  'Xiao Long Bao': F(8, 21), 'Xiao Long Bao (6 pcs)': F(8, 21), 'Char Siew Bao': F(46, 24), 'Pan-Fried Dumplings': F(23, 22),
  'Wanton Mee': F(6, 29), 'Laksa': F(9), 'Clear Soup Noodles': F(48, 29), 'Fishball Noodle': F(10, 29),
  'Yong Tau Foo': F(20, 25), 'Ikan Bilis Yong Tau Fu': F(20, 25), 'Kway Teow Soup': F(22),
  'Beef Noodle Soup': F(11), 'Beef Brisket Noodles': F(11, 29), 'Ban Mian': F(12, 29), 'Sliced Fish Bee Hoon': F(21),
  'Fish Porridge': F(13), 'Fish & Peanut Porridge': F(13), 'Century Egg Porridge': F(28),
  'Mixed Rice': F(5), 'Economical Rice': F(5), 'Hainanese Curry Rice': F(5, 8), 'Chicken Curry': F(17, 8), 'Spring Rolls': F(44, 15),
  'Kaya Toast': F(53), 'Chendol': F(16), 'Peanut Soup': F(18), 'Glutinous Rice Balls': F(19),
  'Bak Kut Teh': F(14), 'Mutton Soup': F(36), 'Herbal Soup': F(37), 'Old Cucumber Pork Rib Soup': F(38),
  'Chee Cheong Fun': F(34, 13), 'Popiah': F(35, 14), 'Chwee Kueh': F(43, 12), 'Glutinous Rice': F(45, 17), 'Wah Kueh': F(42, 16),
  'Prawn Noodles': F(27), 'Economical Bee Hoon': F(29, 3), 'Fried Bee Hoon': F(29, 3), 'Fried Mee': F(30, 4), 'Thunder Tea Rice': F(26),
  'Har Gow': F(25, 23), 'Poached Chicken Rice': F(0, 18), 'Soya Sauce Chicken Rice': F(1, 19), 'Soya Sauce Chicken Noodles': F(50, 19),
  'Braised Duck Rice': F(7, 20), 'Kway Chap Set': F(47, 20), 'Duck Ramen Soup': F(49, 20), 'Claypot Rice': F(15),
  'Soon Kueh': F(39, 9), 'Yam Cake': F(40, 10), 'Green Bean Rice Dumpling': F(41, 11),
  'Pan-Fried Buns': F(24, 27), 'Zha Jiang Mian': F(33, 29), 'Pork with Preserved Vegetables': F(51, 26), 'Stuffed Bittergourd': F(52, 28),
};

const BOWLS = new Set([9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 26, 27, 28, 33, 36, 37, 38, 48, 49]);
export const inBowl = (i: number) => BOWLS.has(i);
/** Soups that can stand in a stock pot. */
export const isSoup = (i: number) => BOWLS.has(i) && i !== 15 && i !== 16 && i !== 26 && i !== 33;

export const foodOf = (d: Dish): Food | undefined => FOOD[d[1]];

const MIXED = new Set(['Mixed Rice', 'Economical Rice', 'Hainanese Curry Rice']);
export const mixedRice = (t: Tenant) => MIXED.has(t.menu[0][1]);
const MIXED_TRAYS = [0, 1, 2, 5, 8, 6, 26, 28];

/** What fills display slot `k` of a stall: a tray of bulk food, a served dish, or nothing. */
export type Shown = { tray: number } | { dish: number } | null;
export function shown(t: Tenant, k: number): Shown {
  if (mixedRice(t)) {
    const own = t.menu.map((d) => foodOf(d)?.tray).filter((v): v is number => v !== undefined);
    const list = t.kind === 'spice' ? [8, 1, 8, 0, 2, 5] : [...own, ...MIXED_TRAYS];
    return { tray: list[(k + t.style) % list.length] };
  }
  // The signature dish takes every other slot.
  const n = t.menu.length, d = k % 2 === 0 || n === 1 ? t.menu[0] : t.menu[1 + ((k >> 1) % (n - 1))];
  const f = foodOf(d);
  if (!f) return null;
  // A stall with a single dish shows some of it served.
  return f.tray !== undefined && !(n === 1 && k % 3 === 1) ? { tray: f.tray } : { dish: f.dish };
}

/** Served dish for slot `k`, favouring the signature dish. */
export function servedAt(t: Tenant, k: number): number | undefined {
  const n = t.menu.length;
  return foodOf(k % 2 === 0 || n === 1 ? t.menu[0] : t.menu[1 + ((k >> 1) % (n - 1))])?.dish;
}

/** Contents of stock pot `k`, or undefined to keep the lid on. */
export function stockAt(t: Tenant, k: number): number | undefined {
  const s = t.menu.map((d) => foodOf(d)?.dish).filter((v): v is number => v !== undefined && isSoup(v));
  return s.length ? s[k % s.length] : undefined;
}

/** Hanging meat in slot `k` of a roast stall's front or back row. */
export function hungAt(t: Tenant, k: number, back: boolean): string {
  const first = t.menu[0][1], pork = t.menu.some((d) => d[1].includes('Char Siew'));
  const bird = first === 'Braised Duck Rice' ? 'duck' : first === 'Soya Sauce Chicken Rice' ? 'soyHen' : first === 'Poached Chicken Rice' ? 'hen' : null;
  if (bird && !(back && pork && k % 2)) return bird;
  return k % 2 ? 'charSiew' : 'belly';
}
