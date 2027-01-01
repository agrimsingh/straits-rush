// First use of pinned rooms inside the existing kits.
import { hashStr } from '../core/geom';
import type { Frame, PaneOpts, Sink } from '../core/sink';
import { pickRoom, roomInfo, tradeOf, TRADES } from './catalog';
import type { RoomId } from './catalog';
import { fitRoom, isBakKwa, roomsLive } from './pin';

const CUISINE: [RegExp, string][] = [
  [/korea|seoul|busan|kimchi|bibimbap|soju|k-?bbq|韩|韓/, 'korean'],
  [/sushi|ramen|japan|izakaya|omakase|sakura|udon|yakiniku|tonkatsu|tempura|sake\b|marukyu|yakitori/, 'japanese'],
  [/indian|curry|prata|banana leaf|tandoor|biryani|masala|dosa|mamak|nasi/, 'indian'],
  [/noodle|laksa|mee\b|kway teow|wanton|wonton|bak chor|pho\b|麵|面/, 'noodles'],
  [/chinese|dim.?sum|zi ?char|tze|seafood|bak kut|hotpot|hot pot|cantonese|sichuan|teochew|hainan|duck|dumpling|粥|麵|面|饭|飯|海鲜|海鮮|酒家/, 'chinese'],
  [/pizza|pizz|pasta|italian|trattoria|steak|bistro|brasserie|grill|burger|tapas|french|mexican|spanish|western|american|european|mediterranean|taco/, 'western'],
];
/** Kinds of food and drink a tenant's name gives away. */
const VENUE: [RegExp, string][] = [
  [/kaya|kopitiam|kopi\b|coffee shop/, 'kopitiam'],
  [/\bpub\b|tavern|public house|brew/, 'pub'],
  [/bar\b|cocktail|wine|speakeasy/, 'bar'],
];
/** Trades that a tenant's name gives away more precisely than its category. */
const NAMED: [RegExp, string][] = [
  [/barber/, 'barber'], [/massage|reflexolog|foot ?(spa|reflex|wellness)|推拿|足/, 'massage'],
  [/association|kongsi|clan|huay kuan|会馆|會館|公会|公會|同乡|同鄉/, 'association'],
  [/tattoo/, 'gallery'],
];
const VAGUE = new Set(['salon', 'hairdresser', 'spa', 'beauty', 'community', 'services', 'retail', 'office', 'gallery']);
const FOODISH = new Set(['korean', 'noodles', 'eatery', 'restaurant', 'dining', 'chinese', 'japanese', 'indian', 'western', 'kopitiam', 'kopi', 'food-court', 'cafe', 'bar', 'pub', 'nightclub', 'bakery', 'fast-food', 'drinks', 'dessert']);

/** Trade of a tenant from its category and name. */
export function tenantTrade(cat: string | undefined, name = '', food = false, fallback?: string): string {
  let t = tradeOf(cat);
  const n = name.toLowerCase();
  if (isBakKwa(n)) return 'bak-kwa';
  if (!t || t === 'restaurant' || t === 'dining') {
    const c = CUISINE.find(([re]) => re.test(`${cat ?? ''} ${n}`.toLowerCase()))?.[1];
    if (c) return c;
    const v = VENUE.find(([re]) => re.test(n))?.[1];
    if (v && (food || t)) return v;
  }
  if (t === 'cafe' && VENUE[0][0].test(n)) return 'kopitiam';
  if (!food && (!t || VAGUE.has(t))) t = NAMED.find(([re]) => re.test(n))?.[1] ?? t;
  if (!t && !food && /hostel|backpacker/.test(n)) t = 'hostel';
  if (t && food && !FOODISH.has(t) && t !== 'tea' && t !== 'food-shop') t = undefined;
  return t ?? tradeOf(fallback) ?? (food ? 'restaurant' : 'retail');
}

/** Stable room for a tenant. `index` along a row staggers neighbours of the same trade. */
export function tenantRoom(trade: string, seed: number, index?: number, row = 0): RoomId {
  const list = TRADES[trade];
  if (list && index !== undefined && list.length > 1) return list[Math.abs(Math.floor(index) + (row % 97)) % list.length];
  return pickRoom(trade, seed);
}

/** Rooms that suit a district's character, by the storefronts scheme of the street. */
const DISTRICT: Record<string, Record<string, readonly RoomId[]>> = {
  heritage: { restaurant: ['zichar', 'chinese-formal', 'noodle-house', 'trattoria', 'indian-eatery'], kopitiam: ['kopi-old', 'kopi-neighbourhood', 'kopi-toast'], retail: ['craft-shop', 'gift-shop', 'tea-merchant', 'homeware'], cafe: ['cafe-roastery', 'cafe-chain'], office: ['studio-office'] },
  heartland: { restaurant: ['zichar', 'noodle-house', 'indian-eatery', 'kopi-neighbourhood'], kopitiam: ['kopi-neighbourhood', 'kopi-hawker', 'kopi-old'], retail: ['provisions', 'minimart', 'homeware'], minimart: ['provisions', 'minimart'] },
  bazaar: { restaurant: ['zichar', 'noodle-house', 'indian-eatery', 'chinese-formal'], kopitiam: ['kopi-hawker', 'kopi-old', 'kopi-neighbourhood'], retail: ['gift-shop', 'craft-shop', 'dried-goods'], minimart: ['provisions', 'dried-goods'] },
  nightlife: { restaurant: ['trattoria', 'korean-grill', 'sushi-counter', 'diner-casual', 'lounge-heritage'], bar: ['bar', 'pub', 'lounge-heritage'], cafe: ['cafe-roastery', 'dessert-cafe'] },
  boutique: { restaurant: ['trattoria', 'sushi-counter', 'diner-casual', 'korean-grill', 'chinese-formal'], kopitiam: ['kopi-toast', 'kopi-old'], retail: ['boutique-quiet', 'homeware', 'craft-shop', 'bookshop'], cafe: ['cafe-roastery', 'bakery-cafe', 'dessert-cafe'] },
  podium: { restaurant: ['diner-casual', 'korean-grill', 'sushi-counter', 'chinese-formal', 'trattoria'], kopitiam: ['kopi-toast', 'kopi-hawker', 'kopi-neighbourhood'], retail: ['fashion-store', 'bag-store', 'bookshop', 'homeware'], cafe: ['cafe-chain', 'cafe-mall', 'cafe-roastery'], tcm: ['tcm-modern'], minimart: ['minimart'], chinese: ['chinese-formal', 'noodle-house'] },
};
/** Stand-ins for a trade with one room, used by unnamed tenants so that neighbours differ. */
const NEAR: Record<string, readonly RoomId[]> = {
  korean: ['korean-grill', 'sushi-counter'], japanese: ['sushi-counter', 'korean-grill'], indian: ['indian-eatery', 'zichar'],
  'fast-food': ['fast-food', 'noodle-house', 'kopi-toast'], drinks: ['drinks-kiosk', 'dessert-cafe'], convenience: ['minimart', 'provisions'],
  pharmacy: ['pharmacy', 'tcm-modern'], clinic: ['clinic', 'pharmacy'], electronics: ['phone-kiosk', 'minimart'], books: ['bookshop', 'gift-shop'],
  tailor: ['tailor', 'fashion-store'], massage: ['reflexology', 'salon'], barber: ['barber', 'salon'],
  tea: ['tea-merchant', 'dried-goods'], gallery: ['gallery', 'craft-shop'], bank: ['bank-branch', 'studio-office'],
};

export interface FrontLook { type: string; cat: string; hotel?: boolean; food?: boolean; vary?: number; scheme?: string; urban?: boolean; copy?: { main: string; sub?: string; generic?: boolean } | null }
/** What a frontage records about its tenant and place. */
export interface FrontPlace { name?: string | null; category?: string | null; cuisine?: string; street?: string | null; center?: readonly number[]; t?: readonly number[] }

/** Position of a front along its street in shop widths, the same for every building on that street. */
function along(f: FrontPlace): number | undefined {
  if (!f.center || !f.t) return undefined;
  let [tx, tz] = f.t;
  if (tx < -1e-3 || (Math.abs(tx) <= 1e-3 && tz < 0)) { tx = -tx; tz = -tz; }
  return Math.floor((f.center[0] * tx + f.center[2] * tz) / 5.5) + 100000;
}

/** Room behind a storefronts frontage. `kind` is the kit's own room class. */
export function storefrontRoom(L: FrontLook, kind: string, seed: number, width: number, index?: number, row = 0, f?: FrontPlace): RoomId | undefined {
  if (!roomsLive()) return undefined;
  const name = `${f?.name ?? ''} ${L.copy?.main ?? ''} ${L.copy?.sub ?? ''}`;
  if (kind === 'home') return pickRoom('house', seed);
  if (kind === 'lobby' || kind === 'warm' || L.type === 'entrance') {
    if (L.type === 'condo') return width > 5.5 ? 'condo-lobby' : 'condo-lobby-small';
    if (L.hotel || /hotel|hostel/.test(L.cat)) return width > 6.5 && L.cat !== 'hostel' ? 'hotel-lobby-grand' : 'hotel-lobby-boutique';
    if (/food cent|hawker|market/i.test(name)) return 'kopi-hawker';
    if (L.type === 'office' || kind === 'lobby') return pickRoom('office-lobby', row || seed);
    return 'condo-lobby-small';
  }
  const food = kind === 'food' || !!L.food;
  const cat = L.type === 'kopitiam' && !/market|florist/.test(L.cat) ? (L.cat === 'food-court' ? L.cat : 'kopitiam') : L.type === 'goldsmith' ? 'goldsmith' : L.cat;
  const fallback = kind === 'office' ? 'office' : L.type === 'minimart' ? 'minimart' : undefined;
  let trade = tenantTrade(cat, `${f?.cuisine ?? ''} ${name}`, food, fallback);
  // the mapped category outranks a guess from the sign
  const own = f?.name && !f.cuisine ? tradeOf(f.category ?? undefined) : undefined;
  if (food && own && /^(bar|pub|nightclub)$/.test(own) && !/^(bar|pub|nightclub)$/.test(trade)) trade = own;
  const at = f && along(f);
  if (at === undefined) return tenantRoom(trade, seed, index, row);
  const key = trade === 'dining' ? 'restaurant' : trade;
  const generic = !f!.name;
  const list = DISTRICT[L.scheme ?? '']?.[key] ?? (generic ? NEAR[key] : undefined) ?? TRADES[trade];
  if (!list) return pickRoom(trade, seed);
  return list[(at + (hashStr(f!.street ?? '') % 97)) % list.length];
}

/** Night level of a shophouse room: the kit's dimming is eased. Circular Road's fronts are dimmer in photographs and stay lower. */
export const laneGain = (gain: number, zone: string) => (!roomsLive() ? gain : zone === 'circular' ? Math.max(0.5, gain * 0.55) : Math.min(1.5, 0.75 + 0.7 * gain));

/** Pane options for one tenant's opening. Empty when rooms are off. */
export interface PinLook { open?: boolean; gain?: number; ceiling?: number; closed?: boolean; shift?: number }
export function pinOpts(id: RoomId | undefined, s0: number, h0: number, s1: number, h1: number, o: PinLook = {}): PaneOpts {
  if (!id || !roomsLive()) return {};
  return { pin: id, open: o.open, gain: o.gain, closed: o.closed, warm: o.shift ? roomInfo(id).warm + o.shift : undefined, room: fitRoom(id, s0, h0, s1, h1, o.ceiling) };
}

/** Per-tenant variation of a storefronts room. */
export function frontLook(L: { on: boolean; vary: number; spill: number; type: string; urban?: boolean; scheme?: string }, toned: boolean): PinLook {
  const [shift, gain] = toned ? [[0, 1], [-0.4, 0.9], [0.3, 1.15]][L.vary % 3] : [0, 1];
  // downtown fronts are lit harder than shophouses
  const lift = L.urban || L.scheme === 'podium' ? 1.1 : 1;
  return { shift, gain: gain * lift * Math.min(1.15, Math.max(0.9, 0.6 + 0.4 * L.spill)), closed: !L.on, open: L.type === 'kopitiam' };
}

/**
 * Close an opening with a pinned room set `depth` behind the wall line, lined with plain reveals.
 * The caller wraps this in its infill scope.
 */
export function pinnedBay(g: Sink, f: Frame, slot: number, id: RoomId, s0: number, h0: number, s1: number, h1: number, depth: number, seed: number, o: PinLook & { wall?: string } = {}) {
  const P = (s: number, h: number, d: number): [number, number, number] => [f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d];
  const d = -depth, e = 0.01, a = s0 + e, c = s1 - e, t = h1 - e, b = h0 + e;
  const glow = o.closed ? 0.12 : 0.35 * (o.gain ?? 1);
  g.surf({ mat: 'plaster', color: o.wall ?? '#8a847a', scan: 'none', indoor: true, glow, ao: 0.5 });
  g.quad(P(a, b, 0), P(a, b, d), P(a, t, d), P(a, t, 0));
  g.quad(P(c, b, d), P(c, b, 0), P(c, t, 0), P(c, t, d));
  g.quad(P(a, t, d), P(c, t, d), P(c, t, 0), P(a, t, 0));
  g.surf({ mat: 'plaster', color: '#6a655e', scan: 'none', indoor: true, glow, ao: 0.5 });
  g.quad(P(a, b, 0), P(c, b, 0), P(c, b, d), P(a, b, d));
  g.pane(f, slot, s0, h0, s1, h1, d, { ...pinOpts(id, s0, h0, s1, h1, o), seed });
}

/** Lobby behind tower glazing. */
export function towerRoom(interior: string, seed: number, side: boolean, i: number): RoomId | undefined {
  if (!roomsLive()) return undefined;
  if (side && i % 3 !== 0) return tenantRoom(i % 3 === 1 ? 'cafe' : 'restaurant', seed, i, seed);
  return interior === 'hotel' ? 'hotel-lobby-grand' : pickRoom('office-lobby', seed);
}

/** Pin every pane emitted by `fn` to one shared room. */
export function pinAll(g: Sink, o: PaneOpts, fn: () => void) {
  if (!o.pin) { fn(); return; }
  const own = g.pane;
  g.pane = (f, slot, s0, h0, s1, h1, d, p) => own.call(g, f, slot, s0, h0, s1, h1, d, { ...p, ...o });
  try { fn(); } finally { delete (g as { pane?: unknown }).pane; }
}

export const condoRoom = (width: number): RoomId | undefined => (roomsLive() ? (width > 5.5 ? 'condo-lobby' : 'condo-lobby-small') : undefined);

/** Shophouse districts by the character of their fronts. */
const LANES: Record<string, string> = { chinatown: 'bazaar', pasoh: 'heritage', glam: 'bazaar', beach: 'heartland', bridge: 'heartland', quay: 'nightlife', circular: 'nightlife', clarke: 'nightlife', canal: 'nightlife', telok: 'boutique', pagar: 'boutique', ayer: 'boutique' };
const FIT_TRADE: Record<string, string> = { dining: 'restaurant', kopi: 'kopitiam', cafe: 'cafe', bar: 'bar', bakery: 'bakery', textile: 'clothes', pottery: 'gifts', provisions: 'provisions', salon: 'salon', jewel: 'jewel', herbs: 'tcm' };
/** Wider choice for shophouse trades than the kit's own short lists. */
const LANE_ROOMS: Record<string, readonly RoomId[]> = {
  dining: ['trattoria', 'zichar', 'korean-grill', 'noodle-house', 'sushi-counter', 'chinese-formal', 'diner-casual', 'indian-eatery'],
  cafe: ['cafe-roastery', 'cafe-chain', 'dessert-cafe', 'bakery-cafe'], bar: ['bar', 'pub', 'lounge-heritage'], bakery: ['bakery', 'bakery-cafe'],
  pottery: ['gift-shop', 'craft-shop', 'homeware'], provisions: ['provisions', 'dried-goods', 'minimart', 'gift-shop'], salon: ['salon', 'reflexology', 'barber'],
  jewel: ['goldsmith', 'jeweller-modern', 'goldsmith-white'], herbs: ['tcm-hall', 'dried-goods', 'tcm-modern'], textile: ['fashion-store', 'tailor', 'boutique-quiet'],
};

/**
 * Refines the room a shophouse chose for one lot. `chosen` is the kit's pick and `named` whether the tenant's name or
 * category settled it. Returns `chosen` while the library is off.
 */
export function laneRoom<T extends string>(chosen: T, fit: string, text: string, lot: number, zone: string, named: boolean): T | RoomId {
  if (!roomsLive()) return chosen;
  const t = text.toLowerCase(), i = Math.abs(lot);
  if (isBakKwa(t)) return 'bak-kwa';
  if (fit === 'dining' || fit === 'kopi' || fit === 'cafe') {
    if (/kaya|ya kun|toast box|kopi/.test(t)) return 'kopi-toast';
    if (/marukyu|sake\b|yakitori|tonkatsu|tempura/.test(t)) return 'sushi-counter';
    if (fit === 'dining' && /noodle|laksa|mee\b|kway teow|wanton|米粉/.test(t)) return 'noodle-house';
    if (fit === 'dining' && /seafood|dim ?sum|hotpot|zichar|chinese|sichuan|hunan|canton|duck|crab|[\u4e00-\u9fff]/.test(t) && (chosen === 'zichar' || chosen === 'kopi-old' || chosen === 'diner-casual'))
      return (['zichar', 'chinese-formal', 'noodle-house'] as const)[i % 3];
    if (fit === 'dining' && chosen === 'trattoria' && named) return (['trattoria', 'diner-casual'] as const)[i % 2];
  }
  if (/tattoo/.test(t)) return 'gallery';
  if (named) return chosen === 'bakery' ? (['bakery', 'bakery-cafe'] as const)[i % 2] : chosen;
  const trade = FIT_TRADE[fit];
  const list = (trade && DISTRICT[LANES[zone] ?? '']?.[trade]) ?? LANE_ROOMS[fit];
  return list ? list[i % list.length] : chosen;
}
