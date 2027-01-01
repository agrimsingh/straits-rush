// Named pre-rendered interiors for the shared kits. Pure data, safe in workers and tools.
import { hashStr } from '../core/geom';
import type { RoomSet } from '../core/scans';

/** [name, width, height, depth, warmth 0..1, description]. Sizes in metres. */
type Row = readonly [string, number, number, number, number, string];

/** Append only: a room's position is its code on the GPU. */
const ROWS = [
  // Carried over from the hero library.
  ['office-executive', 4.5, 2.9, 5.5, 0.6, 'Executive suite, dark marble, lounge chairs'],
  ['office-project', 4.5, 2.9, 5.5, 0.4, 'Small project room, green wall, round table'],
  ['office-team', 4.5, 2.9, 5.5, 0.4, 'Team room behind black-framed glass'],
  ['office-partner', 4.5, 2.9, 5.5, 0.6, "Partner's office, walnut slats"],
  ['open-corporate', 7, 3, 9, 0.3, 'Neutral corporate floor'],
  ['open-branded', 7, 3, 9, 0.3, 'Open floor with a strong blue wall'],
  ['open-collab', 7, 3, 9, 0.5, 'Workplace cafe and collaboration zone'],
  ['open-loft', 7, 3, 9, 0.5, 'Exposed soffit over a lounge'],
  ['meeting-marble', 4.5, 2.9, 5.2, 0.6, 'Long marble table'],
  ['meeting-board', 4.5, 2.9, 5.2, 0.5, 'Boardroom'],
  ['meeting-red', 4.5, 2.9, 5.2, 0.3, 'Red chairs, grey felt'],
  ['meeting-square', 4.5, 2.9, 5.2, 0.4, 'Square table, blue carpet'],
  ['lobby-gates', 8, 5, 10, 0.5, 'Office tower lobby with speed gates'],
  ['lobby-concierge', 8, 5, 10, 0.5, 'Office tower lobby with concierge desk'],
  ['lobby-sandstone', 8, 5, 10, 0.7, 'Banded sandstone cores'],
  ['lobby-cream', 8, 5, 10, 0.6, 'Cream stone hall'],
  ['boutique-quiet', 5, 3.2, 6, 0.6, 'Quiet boutique, one long rail'],
  ['tea-merchant', 5, 3.2, 6, 0.8, 'Tea merchant, dark joinery and brass'],
  ['phone-kiosk', 5, 3.2, 6, 0.2, 'Phone-accessory shop packed wall to wall'],
  ['bag-store', 5, 3.2, 6, 0.4, 'Bag store in a mall'],
  ['cafe-roastery', 5, 3.2, 6, 0.7, 'Roastery with a curved timber bar'],
  ['cafe-mall', 5, 3.2, 6, 0.7, 'Mall cafe around a column'],
  ['cafe-chain', 5, 3.2, 6, 0.6, 'Chain coffee house'],
  ['lounge-heritage', 5, 3.2, 6, 0.9, 'Heritage lounge with leather booths'],
  ['trattoria', 6, 3.3, 7, 0.8, 'Italian restaurant in a shophouse'],
  ['sushi-counter', 6, 3.3, 7, 0.8, 'Japanese counter in pale timber'],
  ['diner-casual', 6, 3.3, 7, 0.5, 'Casual all-day diner'],
  ['chinese-formal', 6, 3.3, 7, 0.7, 'Formal Chinese dining room'],
  ['hotel-business', 4.4, 2.8, 5.4, 0.6, 'Business hotel room'],
  ['hotel-classic', 4.4, 2.8, 5.4, 0.7, 'Classic hotel room'],
  ['hotel-twin', 4.4, 2.8, 5.4, 0.6, 'Compact twin room'],
  ['hotel-grand', 4.4, 2.8, 5.4, 0.7, 'Grand hotel room'],
  ['plant-switch', 5, 3.4, 6, 0.2, 'Switch room'],
  ['plant-chiller', 5, 3.4, 6, 0.2, 'Chiller plant'],
  ['plant-pump', 5, 3.4, 6, 0.2, 'Pump room'],
  ['plant-riser', 5, 3.4, 6, 0.2, 'Pipe gallery'],
  ['dark-office', 4.2, 2.8, 4.8, 0.4, 'Unlit office'],
  ['dark-open', 4.2, 2.8, 4.8, 0.4, 'Unlit open office'],
  ['dark-stall', 4.2, 2.8, 4.8, 0.4, 'Closed stall'],
  ['dark-home', 4.2, 2.8, 4.8, 0.5, 'Unlit home'],
  ['home-peranakan', 4.6, 3.3, 6, 0.7, 'Peranakan ancestral hall'],
  ['home-dining', 4.6, 3.3, 6, 0.7, 'Restored shophouse dining room'],
  ['home-living', 4.6, 3.3, 6, 0.7, 'Restored shophouse living room'],
  ['home-bridal', 4.6, 3.3, 6, 0.7, 'Heritage bedroom'],
  ['kopi-old', 5.4, 3.6, 8, 0.5, 'Long, narrow old coffee shop'],
  ['kopi-hawker', 5.4, 3.6, 8, 0.4, 'Hawker stalls'],
  ['kopi-neighbourhood', 5.4, 3.6, 8, 0.4, 'Open-fronted neighbourhood coffee shop'],
  ['kopi-toast', 5.4, 3.6, 8, 0.6, 'Modern toast-and-kopi outlet'],
  // Added for kit ground floors.
  ['goldsmith', 5, 3.3, 7, 0.6, 'Goldsmith, glass counters and red and gold displays'],
  ['jeweller-modern', 5, 3.3, 7, 0.4, 'Modern jeweller or watch shop, lit vitrines'],
  ['florist', 5, 3.3, 7, 0.5, 'Florist, buckets of flowers and a cooler'],
  ['tcm-hall', 5, 3.3, 7, 0.6, 'Chinese medicine hall, drawer walls and jars'],
  ['tailor', 5, 3.3, 7, 0.5, 'Tailor, bolts of cloth and mannequins'],
  ['salon', 5, 3.3, 7, 0.5, 'Hair salon, mirror stations'],
  ['clinic', 5, 3.3, 7, 0.3, 'Clinic reception and waiting seats'],
  ['minimart', 5, 3.3, 7, 0.2, 'Convenience store, gondolas and chillers'],
  ['pharmacy', 5, 3.3, 7, 0.2, 'Pharmacy or beauty store, white shelving'],
  ['bar', 5, 3.3, 7, 0.9, 'Bar with backlit bottles and stools'],
  ['bakery', 5, 3.3, 7, 0.7, 'Bakery, bread racks and display counter'],
  ['fast-food', 5, 3.3, 7, 0.5, 'Fast food, menu screens and counter'],
  ['drinks-kiosk', 5, 3.3, 7, 0.4, 'Bubble tea and dessert counter'],
  ['zichar', 5, 3.3, 7, 0.6, 'Casual Chinese eatery, round tables'],
  ['indian-eatery', 5, 3.3, 7, 0.6, 'Indian eatery, steel counter and trays'],
  ['fashion-store', 5, 3.3, 7, 0.5, 'Fashion or shoe store, dense racks'],
  ['optician', 5, 3.3, 7, 0.3, 'Optician, walls of frames'],
  ['bookshop', 5, 3.3, 7, 0.6, 'Bookshop'],
  ['gift-shop', 5, 3.3, 7, 0.6, 'Souvenir and gift shop'],
  ['homeware', 5, 3.3, 7, 0.7, 'Homeware and ceramics'],
  ['gallery', 5, 3.3, 7, 0.5, 'Art gallery'],
  ['bank-branch', 5, 3.3, 7, 0.3, 'Bank branch or service counter'],
  ['money-changer', 5, 3.3, 7, 0.3, 'Money changer or pawnshop counter'],
  ['gym', 5, 3.3, 7, 0.4, 'Fitness studio'],
  ['laundry', 5, 3.3, 7, 0.3, 'Laundromat'],
  ['provisions', 5, 3.3, 7, 0.5, 'Traditional provisions shop'],
  ['studio-office', 5, 3.3, 7, 0.6, 'Shophouse studio or agency office'],
  ['vacant-unit', 5, 3.3, 7, 0.4, 'Empty unit to let'],
  ['hotel-lobby-grand', 8, 5, 10, 0.8, 'Grand hotel lobby, chandelier and reception'],
  ['hotel-lobby-boutique', 5, 3.6, 8, 0.8, 'Boutique hotel reception'],
  ['condo-lobby', 7, 4.5, 9, 0.7, 'Condominium lobby, stone and lounge seating'],
  ['condo-lobby-small', 5, 3.6, 7, 0.6, 'Small residential lobby, letterboxes and lift'],
  ['korean-grill', 5, 3.3, 7, 0.7, 'Korean barbecue, extractor hoods over the tables'],
  ['reflexology', 5, 3.3, 7, 0.8, 'Foot-massage parlour, rows of recliners'],
  ['clan-hall', 5, 3.3, 7, 0.6, 'Clan association hall, long timber table'],
  ['craft-shop', 5, 3.3, 7, 0.6, 'Dense craft and ceramics shop'],
  ['tcm-modern', 5, 3.3, 7, 0.4, 'Modern Chinese medicine shop'],
  ['goldsmith-white', 5, 3.3, 7, 0.4, 'Bright goldsmith in white and red'],
  ['bakery-cafe', 5, 3.3, 7, 0.7, 'Bakery cafe with seating'],
  ['barber', 5, 3.3, 7, 0.7, 'Barber shop, leather chairs and brick'],
  ['dried-goods', 5, 3.3, 7, 0.6, 'Dried goods shop with open bins'],
  ['pub', 5, 3.3, 7, 0.8, 'Pub with high tables and screens'],
  ['noodle-house', 5, 3.3, 7, 0.5, 'Noodle house, timber tables and a stall'],
  ['dessert-cafe', 5, 3.3, 7, 0.5, 'Dessert cafe with seating'],
  ['bak-kwa', 5, 3.3, 7, 0.65, 'Bak kwa shop in red and gold, glass cases of sliced meat'],
] as const satisfies readonly Row[];

export type RoomId = (typeof ROWS)[number][0];
export interface RoomInfo {
  id: RoomId;
  /** 1-based code stored per pane */
  code: number;
  width: number; height: number; depth: number;
  /** Suggested `warm` for the facade spec */
  warm: number;
  about: string;
}

export const ROOMS: readonly RoomInfo[] = ROWS.map(([id, width, height, depth, warm, about], i) => ({ id, code: i + 1, width, height, depth, warm, about }));
const BY_ID = new Map<string, RoomInfo>(ROOMS.map((r) => [r.id, r]));

export const roomInfo = (id: RoomId): RoomInfo => BY_ID.get(id)!;
export const isRoomId = (s: string): s is RoomId => BY_ID.has(s);

/** Rooms that suit each trade. Keys cover the storefronts `cat` and `FrontType` names and the shophouse `Fit` names. */
export const TRADES: Record<string, readonly RoomId[]> = {
  // food and drink
  restaurant: ['trattoria', 'zichar', 'diner-casual', 'sushi-counter', 'indian-eatery', 'chinese-formal', 'korean-grill', 'noodle-house'],
  dining: ['trattoria', 'zichar', 'indian-eatery', 'sushi-counter', 'korean-grill', 'noodle-house'],
  chinese: ['zichar', 'chinese-formal', 'noodle-house'],
  korean: ['korean-grill'],
  noodles: ['noodle-house', 'zichar'],
  eatery: ['kopi-neighbourhood', 'fast-food', 'noodle-house', 'kopi-hawker'],
  japanese: ['sushi-counter'],
  indian: ['indian-eatery'],
  western: ['trattoria', 'diner-casual'],
  kopitiam: ['kopi-old', 'kopi-neighbourhood', 'kopi-toast', 'kopi-hawker'],
  kopi: ['kopi-old', 'kopi-neighbourhood'],
  'food-court': ['kopi-hawker', 'kopi-neighbourhood'],
  cafe: ['cafe-roastery', 'cafe-chain', 'cafe-mall'],
  bar: ['bar', 'lounge-heritage', 'pub'],
  pub: ['pub', 'bar', 'lounge-heritage'],
  nightclub: ['bar'],
  bakery: ['bakery', 'bakery-cafe'],
  'fast-food': ['fast-food'],
  drinks: ['drinks-kiosk'],
  dessert: ['dessert-cafe', 'drinks-kiosk', 'bakery'],
  tea: ['tea-merchant'],
  'bak-kwa': ['bak-kwa'],
  // retail
  goldsmith: ['goldsmith', 'goldsmith-white'],
  jeweller: ['jeweller-modern', 'goldsmith', 'goldsmith-white'],
  jewelry: ['jeweller-modern', 'goldsmith'],
  jewel: ['goldsmith', 'jeweller-modern', 'goldsmith-white'],
  watches: ['jeweller-modern'],
  pawnshop: ['money-changer'],
  'money-changer': ['money-changer'],
  florist: ['florist'],
  tcm: ['tcm-hall', 'tcm-modern'],
  herbs: ['tcm-hall', 'dried-goods', 'tcm-modern'],
  tailor: ['tailor'],
  textile: ['tailor', 'fashion-store'],
  clothes: ['fashion-store', 'boutique-quiet', 'bag-store'],
  fashion: ['fashion-store', 'boutique-quiet', 'bag-store', 'tailor'],
  shoes: ['fashion-store', 'bag-store'],
  convenience: ['minimart'],
  minimart: ['minimart', 'provisions'],
  supermarket: ['minimart'],
  variety: ['minimart', 'gift-shop'],
  provisions: ['provisions', 'dried-goods'],
  'food-shop': ['provisions', 'tea-merchant', 'dried-goods'],
  pharmacy: ['pharmacy'],
  beauty: ['pharmacy', 'salon'],
  electronics: ['phone-kiosk'],
  mobile: ['phone-kiosk'],
  optician: ['optician'],
  books: ['bookshop'],
  gift: ['gift-shop', 'craft-shop'],
  gifts: ['gift-shop', 'craft-shop', 'homeware'],
  crafts: ['craft-shop', 'gift-shop'],
  toys: ['gift-shop'],
  home: ['homeware', 'craft-shop'],
  pottery: ['craft-shop', 'homeware'],
  furniture: ['homeware'],
  antiques: ['craft-shop', 'homeware', 'gift-shop'],
  market: ['provisions'],
  'department-store': ['fashion-store', 'bag-store'],
  community: ['studio-office', 'clan-hall'],
  association: ['clan-hall'],
  gallery: ['gallery'],
  retail: ['gift-shop', 'fashion-store', 'homeware', 'bookshop'],
  // services
  hairdresser: ['salon', 'barber'],
  salon: ['salon', 'barber'],
  barber: ['barber'],
  spa: ['reflexology', 'salon'],
  massage: ['reflexology'],
  clinic: ['clinic'],
  dentist: ['clinic'],
  bank: ['bank-branch'],
  travel: ['bank-branch', 'studio-office'],
  services: ['studio-office', 'bank-branch'],
  fitness: ['gym'],
  gym: ['gym'],
  laundry: ['laundry'],
  office: ['studio-office', 'office-team', 'open-loft'],
  // entrances and others
  lobby: ['lobby-gates', 'lobby-concierge', 'lobby-sandstone', 'lobby-cream'],
  'office-lobby': ['lobby-gates', 'lobby-concierge', 'lobby-sandstone', 'lobby-cream'],
  hotel: ['hotel-lobby-grand', 'hotel-lobby-boutique'],
  'hotel-lobby': ['hotel-lobby-grand'],
  hostel: ['hotel-lobby-boutique'],
  condo: ['condo-lobby', 'condo-lobby-small'],
  'condo-lobby': ['condo-lobby', 'condo-lobby-small'],
  house: ['home-living', 'home-dining', 'home-peranakan'],
  service: ['plant-switch', 'plant-pump'],
  vacant: ['vacant-unit'],
  shutter: ['vacant-unit', 'dark-stall'],
};

const LOOSE: [RegExp, string][] = [
  [/korea|bbq|barbecue/, 'korean'], [/noodle/, 'noodles'], [/barber/, 'barber'], [/massage|reflexolog/, 'massage'], [/clan|association|kongsi/, 'association'], [/craft/, 'crafts'],
  [/sushi|ramen|japan|izakaya/, 'japanese'], [/indian|curry|prata|banana/, 'indian'], [/chinese|dim.?sum|zichar|noodle|seafood/, 'chinese'],
  [/pizza|burger|italian|steak|bistro/, 'western'], [/coffee|espresso/, 'cafe'], [/hawker|food.?court/, 'food-court'],
  [/wine|cocktail|brew|lounge|nightclub/, 'bar'], [/bubble|juice|ice.?cream|gelato/, 'drinks'], [/pastr|patiss|cake/, 'bakery'],
  [/jewel/, 'jewelry'], [/watch/, 'watches'], [/pawn/, 'pawnshop'], [/money|exchange|remit/, 'money-changer'],
  [/flower|florist/, 'florist'], [/herb|tcm/, 'tcm'], [/tailor|fabric|textile/, 'tailor'], [/cloth|fashion|boutique|apparel/, 'clothes'],
  [/shoe|bag/, 'shoes'], [/mart|grocer|convenien/, 'convenience'], [/pharm|chemist|drug/, 'pharmacy'], [/cosmetic|beauty/, 'beauty'],
  [/phone|mobile|electr|computer/, 'electronics'], [/optic|eyewear/, 'optician'], [/book|stationer/, 'books'],
  [/gift|souvenir|toy/, 'gift'], [/furnit|home|ceramic|interior/, 'home'], [/gallery|museum|\bart\b/, 'gallery'],
  [/hair|barber|salon|nail|\bspa\b|massage/, 'salon'], [/clinic|dent|doctor|medical|vet/, 'clinic'], [/bank|insur|finance/, 'bank'],
  [/gym|fitness|yoga|pilates|dance/, 'fitness'], [/laundr|dry.?clean/, 'laundry'], [/hotel/, 'hotel'], [/hostel/, 'hostel'],
  [/restaurant|food|eat/, 'restaurant'],
];

/** Trade key for a free-form category, or undefined when nothing fits. */
export function tradeOf(cat: string | undefined): string | undefined {
  if (!cat) return undefined;
  const c = cat.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(TRADES, c)) return c;
  return LOOSE.find(([re]) => re.test(c))?.[1];
}

/**
 * A stable room for one tenant. `trade` is a key of TRADES or any shop category; unknown trades fall back to `fallback`.
 * Pass the same `seed` (an address or tenant id) for every pane of that tenant.
 * `avoid` skips a neighbour's room when the trade has another. `variant` steps through the trade's rooms from that choice.
 * A room name passed as `trade` returns that room.
 */
export function pickRoom(trade: string | undefined, seed: number | string, o: { fallback?: string; avoid?: RoomId; variant?: number } = {}): RoomId {
  const exact = !!trade && Object.prototype.hasOwnProperty.call(TRADES, trade.toLowerCase());
  if (!exact && trade && isRoomId(trade)) return trade;
  const t = tradeOf(trade);
  const list = TRADES[t ?? tradeOf(o.fallback) ?? 'retail'];
  const h = typeof seed === 'string' ? hashStr(seed) : hashStr(String(Math.floor(seed)));
  const i = ((h >>> 0) + Math.abs(Math.floor(o.variant ?? 0))) % list.length;
  return list[i] === o.avoid && list.length > 1 ? list[(i + 1) % list.length] : list[i];
}

/** The hero set closest to a room, used while the room library is missing. */
export function roomSetOf(id: RoomId): RoomSet {
  const c = roomInfo(id).code - 1;
  if (c < 48) return SETS[c >> 2];
  return EXTRA_SET[id] ?? 'shop';
}
const SETS: RoomSet[] = ['office', 'office-open', 'meeting', 'lobby', 'shop', 'cafe', 'restaurant', 'hotel', 'plant', 'dark', 'home', 'kopitiam'];
const EXTRA_SET: Partial<Record<RoomId, RoomSet>> = {
  bar: 'cafe', pub: 'cafe', bakery: 'cafe', 'bakery-cafe': 'cafe', 'dessert-cafe': 'cafe', 'korean-grill': 'restaurant', 'noodle-house': 'kopitiam', 'clan-hall': 'home', 'fast-food': 'cafe', 'drinks-kiosk': 'cafe', zichar: 'restaurant', 'indian-eatery': 'restaurant',
  clinic: 'office', 'bank-branch': 'office', 'studio-office': 'office', 'vacant-unit': 'dark',
  'hotel-lobby-grand': 'lobby', 'hotel-lobby-boutique': 'lobby', 'condo-lobby': 'lobby', 'condo-lobby-small': 'lobby',
};

/** Options added to `PaneOpts` of `g.pane()`. */
export interface RoomPin {
  /** Show exactly this room behind the pane. */
  pin?: RoomId;
  /** Mirror the room left to right. Default: chosen from the pane seed. */
  flip?: boolean;
  /** Open frontage with no glass in front of the room. */
  open?: boolean;
  /** 0.5..1.5 brightness of this room, default 1. */
  gain?: number;
  /** 0..1 colour temperature of this room's light. Default: the room's own, leaning toward the slot's `warm`. */
  warm?: number;
  /** Lights off: the room stays faintly visible. */
  closed?: boolean;
}
