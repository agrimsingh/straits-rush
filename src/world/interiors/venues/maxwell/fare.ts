/** Which photographed food stands for each dish on the menus. Dishes without a fitting image have none. */
import { hash, stalls, type Stall, type Table } from './layout';
import { menuOf } from './menus';

/** Vessel a serving comes in: plate, bowl, small dessert bowl, dark clay bowl or bamboo basket. */
export type Vessel = 'plate' | 'bowl' | 'small' | 'clay' | 'basket';
export interface Fare {
  /** Serving in the baked sheet. */
  dish?: string;
  /** Tray of the same food in the baked sheet. */
  tray?: string;
  /** Poultry or roast meat hung in the window. */
  hang?: string;
}

const VESSELS: Record<Exclude<Vessel, 'plate'>, string> = {
  bowl: 'laksa fishballNoodle beefNoodle banMian congee curryBowl fishPorridge spinachNoodle fishballSoup fishSoup fishHead lorMee mala greenCurry mapo wontonSoup tomYum pho ramen danDan kimchiStew lotusSoup seafoodSoup centuryEgg bunThit',
  small: 'chendol beancurd peanutSoup redBean iceKachang tauSuan mangoSago bubur blackRice mungBean',
  clay: 'ribSoup bibimbap',
  basket: 'xiaoLongBao',
};
const vesselOf = new Map<string, Vessel>();
for (const [v, l] of Object.entries(VESSELS)) for (const d of l.split(' ')) vesselOf.set(d, v as Vessel);
export const vessel = (dish: string): Vessel => vesselOf.get(dish) ?? 'plate';
/** Radius in metres of a serving. */
export const RADIUS: Record<Vessel, number> = { plate: 0.115, bowl: 0.095, small: 0.07, clay: 0.09, basket: 0.09 };

/** `dish tray hang` followed by the menu names it covers. */
const TABLE = `
chickenRice whiteChicken hen: Steamed Chicken, Chicken Set, Drumstick Rice, Half Chicken
soyChickenRice roastChicken soyHen: Roasted Chicken, Soy Sauce Chicken
charSiewRice charSiew charSiew: Char Siew Rice
roastPorkRice - belly: Roast Pork Rice, Mixed Roast Rice
duckRice braisedDuck duck: Roast Duck Rice, Three Roast Rice
wontonMee noodles: Roast Meat Noodles, Wonton Mee, Fishball Wonton Mee, Dry Noodles
choySum greens: Oyster Sauce Greens, Stir-fried Greens
- sambalKangkong: Sambal Kangkong
sprouts: Beansprouts
friedRice: Fried Rice, Seafood Fried Rice, Shanghai Fried Rice, Nyonya Fried Rice
hokkienMee: Hokkien Mee, Fried Prawn Mee
kwayTeow: Fried Kway Teow, Char Kway Teow
- friedMee: Fried Noodles, Mee Goreng
- beeHoon: Singapore Noodles, Heng Hwa Bee Hoon
horFun: Beef Hor Fun, Wat Tan Hor, Beef Wat Tan Hor, Seafood Hor Fun
- sweetSour: Sweet & Sour Pork
pepperBeef: Black Pepper Beef
oysterOmelette: Fried Oyster
carrotCake: Carrot Cake
fishballNoodle fishballs: Fishball Noodle, Fishball Bee Hoon, Kway Teow Soup
fishballSoup fishballs: Fishball Soup, Fuzhou Fishball Soup
spinachNoodle: Spinach Noodles
bakChorMee: Bak Chor Mee, Fishball Bak Chor Mee
wontonSoup dumplings: Wonton Soup, Dumpling Soup
- dumplings: Boiled Dumplings, Boiled Gyoza
fishPorridge: Fish Porridge, Teochew Fish Porridge, Sliced Fish Porridge, Seafood Porridge
congee: Chicken Porridge, Minced Pork Porridge, Meatball Porridge
centuryEgg: Century Egg Porridge
fishSoup: Sliced Fish Soup, Fish Soup
fishHead: Fish Head Bee Hoon, Creamy Fish Soup, Fried Fish Soup, Fish Head Soup
seafoodSoup: Seafood Soup, Fish & Prawn Soup
banMian: Ban Mian, Pan Mee
ribSoup: Pork Rib Soup, Double-boiled Soup
lotusSoup: Lotus Root Soup, Lotus Root Rib Soup
kayaToast: Kaya Toast
beancurd: Beancurd, Almond Beancurd, Longan Beancurd, Beancurd with Soya Milk
chendol: Chendol, Coconut Chendol
iceKachang: Ice Kachang
mangoSago: Mango Sago
redBean: Red Bean Soup
bubur: Bubur Cha Cha
blackRice: Black Glutinous Rice
tauSuan: Tau Suan
peanutSoup: Peanut Soup
mungBean: Mung Bean Soup
biryani biryani: Biryani, Chicken Dum Biryani, Mutton Dum Biryani, Mutton Rice, Chicken Pulao, Mutton Pulao
curryBowl curry: Chicken Curry, Curry Chicken
prata: Prata
nasiLemak: Nasi Lemak, Nasi Lemak Ayam Goreng
- wings: Fried Chicken Wing, Fried Wings
- rendang: Beef Rendang, Nasi Lemak Rendang, Rendang Chicken Rice
popiah popiah: Popiah, Rojak & Popiah
humJin humJin: Hum Jin Peng, Hum Jin Pang, Red Bean Pang, Five Spice Pang
pisang pisang: Goreng Pisang, Fried Sweet Potato, Fried Tapioca
padThai: Pad Thai
tomYum: Tom Yum
basilRice: Basil Rice, Basil Chicken
greenCurry: Green Curry, Thai Green Curry
beefNoodle: Boat Noodles, Braised Beef Noodles
mangoRice: Mango Sticky Rice
xiaoLongBao: Xiao Long Bao
gyoza: Pan-fried Dumplings, Gyoza, Chicken Gyoza, Gyoza Set
chickenChop: Chicken Chop, Black Pepper Chop, Chop Set
fishChips: Fish & Chips
banhMi banhMi: Banh Mi, Chicken Banh Mi
pho: Pho
freshRolls: Fresh Rolls
bunThit: Grilled Pork Vermicelli
laksa: Laksa
oysterCake oysterCake: Oyster Cake, Two Oyster Cakes, Peanut Cake, Red Bean Cake
lorMee: Putian Lor Mee, Lor Mee
- ondeh: Ondeh Ondeh
- tapioca: Tapioca Cake
- kueh: Kueh Lapis
angKu angKu: Ang Ku Kueh
- waKueh: Wa Kueh
- huatKueh: Huat Kueh
steamedFish: Steamed Fish, Teochew Steamed Fish
chilliCrab: Chilli Crab
mala: Mala Xiang Guo
braisedRice braisedPork: Braised Pork Rice, Braised Trotter Rice
duckRice braisedDuck: Braised Duck Rice
- braisedEgg: Braised Egg
waffle waffle: Peanut Waffle, Chocolate Waffle, Cheese Waffle, Waffle with Ice Cream
bibimbap: Bibimbap
kimchiRice: Kimchi Fried Rice
koreanChicken: Korean Fried Chicken
kimchiStew: Kimchi Stew
mongolian: Mongolian Chicken Rice, Mongolian Ribs Rice
rojak: Rojak
eggRice: Shrimp Egg Rice, Beef Egg Rice, Char Siew Egg Rice, Chicken Egg Rice
satay satay: Chicken Satay, Mutton Satay, Beef Satay, Mixed Satay
ramen: Gyoza Ramen
kebab: Chicken Kebab, Lamb Kebab
grilledFish: Grilled Fish
mapo: Mapo Tofu
kungPao: Kung Pao Chicken
danDan: Dan Dan Noodles
appam: Egg Appam
`;

export const FARE = new Map<string, Fare>();
for (const line of TABLE.trim().split('\n')) {
  const [k, names] = line.split(':'), [dish, tray, hang] = k.trim().split(' ').map((v) => (v === '-' ? undefined : v));
  for (const n of names.split(',').map((v) => v.trim()).filter(Boolean)) FARE.set(n, { dish, tray, hang });
}

/** Food a stall can show, signature first. */
export function fareOf(s: Pick<Stall, 'n' | 'kind'>): Fare[] {
  return menuOf(s).map((m) => FARE.get(m[1])).filter((f): f is Fare => !!f);
}
const uniq = (l: (string | undefined)[]) => [...new Set(l.filter((v): v is string => !!v))];
export const dishesOf = (s: Pick<Stall, 'n' | 'kind'>) => uniq(fareOf(s).map((f) => f.dish));
export const traysOf = (s: Pick<Stall, 'n' | 'kind'>) => uniq(fareOf(s).map((f) => f.tray));
export const hungOf = (s: Pick<Stall, 'n' | 'kind'>) => uniq(fareOf(s).map((f) => f.hang));

const SIDE = new Set(['choySum', 'sprouts']);
const nearby = new Map<Table, string[]>();
/** Dishes sold by the stalls around a table, signatures counted twice. */
export function dishesNear(t: Table): string[] {
  let l = nearby.get(t);
  if (!l) {
    const near = stalls.filter((s) => s.open && s.kind !== 'drink' && Math.abs(s.x - t.x) < 8 && Math.abs(s.z - t.z) < 9);
    l = [];
    for (const s of near) for (const [i, d] of dishesOf(s).filter((d) => !SIDE.has(d)).slice(0, 3).entries()) { l.push(d); if (!i) l.push(d); }
    if (!l.length) l = ['chickenRice', 'fishballNoodle', 'fishPorridge', 'friedRice', 'kwayTeow', 'fishHead'];
    nearby.set(t, l);
  }
  return l;
}
export const dishNear = (t: Table, i: number) => { const l = dishesNear(t); return l[Math.floor(hash(t.x * 3.1 + t.z * 1.7 + i * 5.3) * l.length)]; };
