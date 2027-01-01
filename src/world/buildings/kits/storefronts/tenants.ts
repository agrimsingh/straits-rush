// One fixed tenant per address: its room, the way its front is built, its signs and what it puts on the walkway.
// Everything here follows from the address alone, so LODs, quality tiers and rebuilds agree.
import { Rng, clamp, hashStr, mixHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import type { Frontage, Hex, Material, Part } from '../../core/types';
import { TRADES, isRoomId, pickRoom, roomInfo, tradeOf } from '../../rooms/catalog';
import type { RoomId } from '../../rooms/catalog';
import { isBakKwa } from '../../rooms/pin';
import { onRoute } from './budget';
import { hasHan } from './copy';
import type { Look, Scheme } from './style';

/** What stands on the walkway in front of the shop. */
export type Apron = 'menu' | 'tables' | 'goods' | 'racks' | 'flowers' | 'planters' | 'plain';
/** How the shop line is built. */
export type Line = 'glass' | 'open' | 'counter' | 'grid' | 'screen' | 'arch' | 'riser';
/** Arrangement of the main sign. */
export type Layout = 'centre' | 'split' | 'stripe' | 'emblem';
/** Sign that faces along the street. */
export type Flag = 'none' | 'blade' | 'tall' | 'round' | 'upright';

export interface Tenant {
  /** address key, e.g. "12 Telok Ayer Street#0" */ key: string;
  seed: number;
  room: RoomId; flip: boolean; gain: number;
  /** 0 cool … 1 warm */ warm: number;
  line: Line; apron: Apron;
  /** cladding of the piers and header */ clad: [Material, Hex];
  /** colour of chairs, crates and trim */ accent: Hex;
  sign: { layout: Layout; /** share of the available width */ size: number; /** height scale */ tall: number; bright: number };
  flag: Flag; flagText: string; flagInks: [Hex, Hex];
  /** side of the front the flag hangs on */ side: 1 | -1;
  lanterns: Hex | null;
}

export function addressKey(ctx: BuildCtx, f: Frontage) {
  const s = ctx.b.src, street = f.street ?? s.street ?? '';
  const base = s.num && street ? `${s.num} ${street}` : s.addr || ctx.b.id;
  return `${base}#${f.index}`;
}

// Trades and rooms added to later catalogues are looked up by name and skipped where absent.
const CUISINE: [RegExp, string][] = [
  [/korea|dosirak|do si rak|kimchi|bibim|seoul|busan|soju|bbq chicken|韩|韓/i, 'korean'],
  [/noodle|laksa|\bmee\b|bee hoon|kway|wonton|wanton|bak chor/i, 'noodles'],
  [/sushi|ramen|japan|izakaya|korea|katsu|bento|udon|sake|yakitori|tempura|tonkatsu|sakura|hoshi|dosirak|do si rak|kimchi|bibim|donburi|kaisendon|fugu|ippudo|tokyo|osaka|seoul|bbq chicken/i, 'japanese'],
  [/india|curry|prata|tandoor|biryani|masala|dosa|thosai|punjab|karahi|kebab|bhavan|annalakshmi|chettinad|malay|nasi|padang|satay|indo|sumatera|peranakan|nyonya|roti|laksa/i, 'indian'],
  [/chin|dim.?sum|zichar|zi char|noodle|hot ?pot|dumpling|claypot|bak ?kut|hokkien|teochew|canton|sichuan|szechuan|hainan|shanghai|shang hai|beijing|lanzhou|roast duck|porridge|congee|fish soup|fish head|bee hoon|\bmee\b|kway|wonton|wanton|wok|seafood|economical rice|chicken rice|xiao|kee\b|lou\b/i, 'chinese'],
  [/pizza|pizz|burger|italian|osteria|trattoria|pasta|steak|bistro|french|brasserie|grill|tapas|spanish|mexic|taco|western|american|sandwich|wrap|salad|rotisserie|oyster|brunch|social|table/i, 'western'],
];

const NAMED: [RegExp, string][] = [
  [/barber/i, 'barber'], [/massage|reflexolog|foot ?(spa|reflex|wellness)/i, 'massage'],
  [/association|kongsi|\bclan\b|huay kuan|会馆|會館|公会|公會/i, 'association'],
];
const VAGUE = /^(salon|hairdresser|spa|beauty|community|services|retail|office)$/;
/** The listed rooms this catalogue has. */
const known = (...ids: string[]) => ids.filter(isRoomId);

/** Trade key in the room catalogue for one tenant. */
function tradeKey(f: Frontage, L: Look) {
  const { type, cat } = L, cue = `${f.cuisine ?? ''} ${f.name ?? L.copy?.main ?? ''} ${L.copy?.sub ?? ''}`;
  if (type === 'condo') return 'condo';
  if (type === 'house') return 'house';
  if (type === 'office' || type === 'entrance') return L.hotel || /hotel|hostel|inn\b/i.test(cue + cat) ? 'hotel' : type === 'entrance' && !L.urban ? 'condo' : 'lobby';
  if (L.hotel && !f.name && !L.copy) return 'hotel';
  if (type === 'shutter' || type === 'service') return 'vacant';
  if (isBakKwa(cue)) return 'bak-kwa';
  if (type === 'goldsmith') return cat === 'pawnshop' ? 'pawnshop' : 'goldsmith';
  if (cat === 'restaurant' || (!cat && f.kind === 'food')) {
    if (/\bbar\b|alehouse|pub\b/i.test(cue) && !/bistro|grill|sake/i.test(cue)) return 'bar';
    if (/caf[eé]|coffee/i.test(cue)) return 'cafe';
    const hit = CUISINE.find(([re, k]) => TRADES[k] && re.test(cue))?.[1];
    if (hit) return hit;
    if (L.copy?.lang === 'zh' || hasHan(cue)) return 'chinese';
    if (L.copy?.lang === 'ta' || L.copy?.lang === 'ms' || L.zone === 'ta' || L.zone === 'ms') return 'indian';
    if (/thai|siam|vietnam|saigon|pho\b|indochine|asian/i.test(cue)) return 'dining';
    return type === 'kopitiam' ? 'chinese' : 'restaurant';
  }
  if (cat === 'food-shop' && /\btea\b|茶/i.test(cue)) return 'tea';
  if (cat === 'entertainment' || cat === 'gaming') return 'bar';
  if (cat === 'arts') return 'gallery';
  if (cat === 'sports') return 'clothes';
  if (cat === 'music' || cat === 'car') return 'electronics';
  if (cat === 'pet') return 'variety';
  if (cat === 'education' || cat === 'property' || cat === 'post-office') return 'services';
  const key = tradeOf(cat) ?? (type === 'kopitiam' ? 'kopitiam' : type === 'minimart' ? 'minimart' : L.food ? 'restaurant' : 'retail');
  return !L.food && VAGUE.test(key) ? NAMED.find(([re, k]) => TRADES[k] && re.test(cue))?.[1] ?? key : key;
}

function roomFor(f: Frontage, L: Look, seed: number, avoid?: RoomId): RoomId {
  const key = tradeKey(f, L), modern = L.scheme === 'podium' || (L.urban && L.scheme !== 'heartland');
  let list: readonly RoomId[] = TRADES[key];
  if (key === 'chinese') list = modern || L.hotel ? ['chinese-formal', 'zichar'] : known('zichar', 'zichar', 'chinese-formal', 'kopi-old', 'noodle-house');
  else if (key === 'western') list = L.scheme === 'heartland' ? ['diner-casual'] : ['trattoria', 'diner-casual'];
  else if (key === 'dining') list = known(...(modern ? ['diner-casual', 'zichar'] : ['zichar', 'kopi-neighbourhood']), 'noodle-house');
  else if (key === 'restaurant' && modern) list = known('trattoria', 'diner-casual', 'sushi-counter', 'chinese-formal', 'korean-grill');
  else if (key === 'kopitiam') list = L.urban ? ['kopi-toast', 'kopi-hawker'] : ['kopi-old', 'kopi-neighbourhood', 'kopi-toast'];
  else if (key === 'cafe') list = L.urban ? ['cafe-mall', 'cafe-chain', 'cafe-roastery'] : ['cafe-roastery', 'cafe-chain'];
  else if (key === 'fast-food' && !L.urban && !f.brand) list = ['kopi-neighbourhood', 'fast-food', 'kopi-hawker'];
  else if (key === 'jewelry') list = ['jeweller-modern'];
  else if (key === 'hotel') list = f.width > 8 ? ['hotel-lobby-grand'] : ['hotel-lobby-boutique'];
  else if (key === 'condo') list = f.width > 7 ? ['condo-lobby'] : ['condo-lobby-small'];
  else if (key === 'clothes' && !modern) list = ['fashion-store'];
  else if (key === 'bar') list = L.cat === 'pub' ? known('bar', 'pub') : known('bar', 'lounge-heritage', 'pub');
  if (!list?.length) return pickRoom(key, seed, { avoid });
  const i = seed % list.length;
  for (let k = 0; k < list.length; k++) { const id = list[(i + k) % list.length]; if (id !== avoid) return id; }
  return list[i];
}

type W<T> = [T, number][];
function roll<T>(r: Rng, w: W<T>, avoid?: T): T {
  const ok = w.filter(([v, k]) => k > 0 && v !== avoid), use = ok.length ? ok : w;
  let x = r.next() * use.reduce((s, q) => s + q[1], 0);
  for (const [v, k] of use) if ((x -= k) < 0) return v;
  return use[use.length - 1][0];
}

const SIT = /^(restaurant|cafe|kopitiam|bar|pub|food-court)$/;
const GRAB = /^(fast-food|drinks|dessert|bakery)$/;
const GOODS = /^(gift|toys|convenience|variety|food-shop|books|home|market|supermarket|tcm)$/;
const CLOTH = /^(clothes|tailor|shoes)$/;
const QUIET = /^(bank|clinic|dentist|services|travel|fitness|money-changer|watches|jewelry|goldsmith|pawnshop|optician|spa|laundry|gallery)$/;

function lineFor(L: Look, r: Rng, avoid?: Line): Line {
  const { cat, type, scheme } = L, busy = scheme === 'heartland' || scheme === 'bazaar' || scheme === 'heritage', posh = scheme === 'podium';
  if (type === 'kopitiam') return GRAB.test(cat) && r.chance(0.6) ? 'counter' : 'open';
  if (type === 'goldsmith') return 'glass';
  if (type === 'minimart') return !posh && r.chance(0.7) ? 'open' : 'glass';
  if (type !== 'glazing' && type !== 'timber') return 'glass';
  const wood = type === 'timber', sit = SIT.test(cat), grab = GRAB.test(cat), goods = GOODS.test(cat) || CLOTH.test(cat) || cat === 'florist';
  const w: W<Line> = [
    ['glass', posh ? 4 : wood ? 0.5 : 2.5],
    ['open', !L.on ? 0 : (sit || goods || grab ? (posh ? 0.5 : busy ? 3 : 2) : 0)],
    ['counter', grab && L.on ? (posh ? 1.2 : 2.5) : cat === 'cafe' && !wood ? 0.7 : 0],
    ['grid', (sit || wood || cat === 'books') && !posh ? 1.6 : posh && sit ? 0.8 : 0.2],
    ['screen', QUIET.test(cat) || sit || cat === 'hairdresser' || cat === 'beauty' ? (wood ? 0.8 : 1.8) : 0.4],
    ['arch', (sit || CLOTH.test(cat) || cat === 'bakery' || cat === 'jewelry') && scheme !== 'heartland' ? 1.3 : 0],
    ['riser', wood ? 3 : posh ? 0.8 : 1.6],
  ];
  return roll(r, w, avoid);
}

function apronFor(L: Look, r: Rng, avoid?: Apron): Apron {
  const { cat, scheme } = L, posh = scheme === 'podium', busy = scheme === 'heartland' || scheme === 'bazaar' || scheme === 'heritage';
  let w: W<Apron>;
  if (SIT.test(cat)) w = [['menu', 3], ['tables', posh ? 2 : 3.5], ['planters', 1.2], ['plain', posh ? 1.5 : 0.4]];
  else if (GRAB.test(cat)) w = [['menu', 4], ['tables', 0.6], ['planters', 1], ['plain', 1.2]];
  else if (cat === 'florist') w = [['flowers', 1]];
  else if (CLOTH.test(cat)) w = [['racks', posh ? 0.2 : busy ? 4 : 1.2], ['planters', 1.5], ['plain', posh ? 3 : 1]];
  else if (GOODS.test(cat)) w = [['goods', posh ? 0.3 : busy ? 4 : 1.5], ['planters', 1], ['plain', posh ? 3 : 1]];
  else w = [['planters', 2], ['menu', /spa|beauty|hair|fitness|travel/.test(cat) ? 1.5 : 0], ['plain', 2.5]];
  return roll(r, w, avoid);
}

const CLAD: Record<Scheme, [Material, Hex][]> = {
  heritage: [['timber', '#5a3a26'], ['paint', '#7a2e2a'], ['tile', '#4e6e64'], ['timber', '#3c2a20'], ['paint', '#2f4a3e'], ['tile', '#b8a888']],
  heartland: [['tile', '#a8a49a'], ['metal', '#8a8e90'], ['tile', '#6e4a40'], ['paint', '#3a4a5a'], ['granite', '#5a5856'], ['tile', '#5e7068'], ['paint', '#8a3a30']],
  nightlife: [['metal', '#2a2c2e'], ['timber', '#5e4030'], ['brick', '#7a4a3c'], ['paint', '#2c3c40'], ['paint', '#5a2a2a'], ['metal', '#6a5640']],
  boutique: [['paint', '#4a5a4c'], ['timber', '#8a6a4c'], ['paint', '#c8c0ae'], ['paint', '#34424e'], ['brick', '#8a5e4c'], ['paint', '#7a5048'], ['timber', '#3e3028']],
  podium: [['metal', '#303234'], ['timber', '#7a5a40'], ['stone', '#b0a898'], ['metal', '#7a6448'], ['granite', '#4a4a4c'], ['stone', '#7e7a74'], ['timber', '#4a3628'], ['tile', '#3e5650']],
  bazaar: [['tile', '#3e7a80'], ['paint', '#a04a3a'], ['timber', '#6a4630'], ['tile', '#c0a060'], ['paint', '#3a5a8a']],
};
const ACCENT: Hex[] = ['#8a3a30', '#3e5e48', '#b08a40', '#34506e', '#5a4a3e', '#a8643a', '#6e6a60', '#7a4a5e'];

/** Short words for projecting signs. A fixed list keeps them cheap in the text atlas. */
const WORD: Record<string, string> = {
  restaurant: 'FOOD', kopitiam: 'KOPI', cafe: 'CAFE', 'fast-food': 'FOOD', 'food-court': 'FOOD', bakery: 'BREAD', dessert: 'SWEETS', drinks: 'TEA',
  bar: 'BAR', pub: 'PUB', nightclub: 'CLUB', convenience: 'MART', supermarket: 'MART', 'food-shop': 'DELI', goldsmith: 'GOLD', jewelry: 'JEWELS',
  watches: 'WATCH', pawnshop: 'PAWN', tcm: 'HERBS', pharmacy: 'RX', clinic: 'CLINIC', dentist: 'DENTAL', optician: 'OPTICS', hairdresser: 'HAIR',
  beauty: 'BEAUTY', spa: 'SPA', tailor: 'TAILOR', shoes: 'SHOES', florist: 'FLOWERS', gift: 'GIFTS', books: 'BOOKS',
  electronics: 'MOBILE', home: 'HOME', furniture: 'HOME', laundry: 'LAUNDRY', 'money-changer': 'FX', bank: 'BANK', travel: 'TRAVEL',
  variety: 'STORE', gallery: 'ART', fitness: 'GYM', toys: 'TOYS', music: 'MUSIC',
};
const FOOD_WORD: Partial<Record<string, string>> = { 'korean-grill': 'BBQ', 'noodle-house': 'NOODLES', zichar: 'WOK', 'chinese-formal': 'FOOD', 'sushi-counter': 'SUSHI', 'indian-eatery': 'CURRY', trattoria: 'PASTA', 'kopi-old': 'KOPI' };
export const FLAG_WORDS = [...new Set([...Object.values(WORD), ...Object.values(FOOD_WORD)])] as string[];

const FLAG_INKS: Record<Scheme, [Hex, Hex][]> = {
  heritage: [['#9a2622', '#f0d890'], ['#d8b040', '#7a1e18'], ['#26221f', '#e0bc70'], ['#e0d8c4', '#8a2420']],
  heartland: [['#e4e0d6', '#a82c26'], ['#b8342c', '#f0ece4'], ['#2c58a0', '#f0ece4'], ['#dcb43c', '#2a2a2a'], ['#2e7450', '#f0ece4']],
  nightlife: [['#26262a', '#f0a060'], ['#e8e0cc', '#26262a'], ['#8a2a2a', '#f4e4c8'], ['#24404a', '#bfe4e0'], ['#26262a', '#f4ecd8']],
  boutique: [['#e0d8c6', '#34302c'], ['#3a4a3e', '#ece4d0'], ['#7a4a3a', '#f0e4cc'], ['#2e3236', '#e8dcc0']],
  podium: [['#ece8e0', '#2a2a2a'], ['#2c2e30', '#f4ecd8'], ['#8a3a30', '#f4ece0'], ['#34506a', '#f0ece4'], ['#b88a40', '#2a2420']],
  bazaar: [['#d4c048', '#8a2a26'], ['#b03e36', '#f0e0a0'], ['#285c9e', '#f0ece4'], ['#2f7c86', '#f0ece4']],
};

/** Position along the street in units of about one shop, so neighbours in separate buildings differ too. */
export function streetSlot(f: Frontage) {
  const flip = f.t[0] < -1e-3 || (Math.abs(f.t[0]) <= 1e-3 && f.t[1] < 0) ? -1 : 1;
  return Math.floor(((f.center[0] * f.t[0] + f.center[2] * f.t[1]) * flip) / 6.5);
}
/** Pick from a list by street position, stepping so that the next unit along never repeats. */
export function staggered<T>(list: readonly T[], f: Frontage, salt: number, avoid?: T): T {
  const n = list.length, step = n > 4 ? (n % 3 ? 3 : 2) : 1, base = hashStr((f.street ?? '') + salt);
  let i = (((streetSlot(f) * step + base) % n) + n) % n;
  if (list[i] === avoid) i = (i + 1) % n;
  return list[i];
}

const lumOf = (h: Hex) => { const v = parseInt(h.slice(1), 16); return (0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255)) / 255; };

export function tenantFor(ctx: BuildCtx, f: Frontage, part: Part, L: Look, prev?: Tenant): Tenant {
  const key = addressKey(ctx, f), seed = hashStr(`${key}|${ctx.b.id}|${f.name ?? ''}`) >>> 0;
  // separate streams, so changing one choice leaves the others alone
  const R = (k: number) => new Rng(seed ^ Math.imul(k, 0x9e3779b1));
  const room = roomFor(f, L, seed >>> 3, prev?.room);
  const r1 = R(1), r2 = R(2), r3 = R(3), r4 = R(4);
  const shop = (f.kind === 'shop' || f.kind === 'food') && /timber|glazing|kopitiam|goldsmith|minimart/.test(L.type);
  const line = shop ? lineFor(L, r1, prev?.line) : 'glass';
  let apron = shop ? apronFor(L, r1, prev?.apron) : 'plain';
  if (line === 'counter' && apron === 'tables') apron = 'menu';

  let clad = staggered(CLAD[L.scheme], f, 11, prev?.clad);
  if (L.scheme !== 'podium' && r2.chance(0.3)) clad = ['paint', mixHex(lumOf(L.bg) > 0.6 ? L.fg : L.bg, '#3a3632', 0.35)];
  const accent = staggered(ACCENT, f, 5, prev?.accent);

  const posh = L.scheme === 'podium', busy = L.scheme === 'heartland' || L.scheme === 'bazaar';
  const layout = roll<Layout>(r3, [['centre', 3], ['split', L.copy?.sub ? 3 : 0], ['stripe', busy ? 2.5 : 1.2], ['emblem', L.urban || L.scheme === 'boutique' ? 2.2 : 1]], prev?.sign.layout);
  const size = busy ? r3.range(0.85, 1) : L.urban ? r3.pick([0.4, 0.55, 0.7, 0.85]) : r3.pick([0.6, 0.75, 0.9, 1]);
  const sign = { layout, size, tall: r3.pick([0.8, 0.95, 1.1, 1.25]), bright: r3.range(0.7, 1.25) };

  const dens = typeof part.p.x?.signage === 'number' ? part.p.x.signage : 0.5, near = onRoute(f.center[0], f.center[2]);
  const han = L.copy?.vertical ?? '';
  const word = (L.cat === 'restaurant' && FOOD_WORD[room]) || WORD[L.cat] || '';
  const share = { heritage: 1.3, heartland: 1.2, nightlife: 1.5, boutique: 1.1, podium: 0.8, bazaar: 1.2 }[L.scheme];
  let flag: Flag = 'none';
  if (shop && L.copy && !L.hotel && (han || word) && r4.chance(Math.min(0.95, dens * share * (near ? 1.6 : 0.8)))) {
    flag = roll<Flag>(r4, [['tall', posh ? 1.5 : 3.5], ['round', L.food || L.scheme === 'boutique' || posh ? 2 : 0.6], ['blade', 1.6], ['upright', han ? 0.8 : 0.3]], prev?.flag);
  }
  const flagText = (han && (flag === 'tall' || flag === 'upright' || !word) ? han : word);
  const own: [Hex, Hex] = [L.bg, L.fg];
  const flagInks = r4.chance(0.45) ? own : staggered(FLAG_INKS[L.scheme], f, 3);
  const lanterns = shop && L.food && (L.copy?.lang === 'zh' || L.scheme === 'heritage') && !posh && r2.chance(0.5) ? r2.pick(['#b8302a', '#b8302a', '#d8b860']) : null;

  return {
    key, seed, room, flip: prev && prev.room === room ? !prev.flip : (seed & 4) !== 0,
    gain: r2.range(0.9, 1.2), warm: clamp(roomInfo(room).warm + r2.range(-0.12, 0.12), 0, 1),
    line, apron, clad, accent, sign, flag: flagText ? flag : 'none', flagText, flagInks, side: prev ? (prev.side > 0 ? -1 : 1) : r4.chance(0.5) ? 1 : -1, lanterns,
  };
}
