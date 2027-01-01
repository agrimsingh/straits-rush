// Pre-rendered shop interiors, printed boards and vegetation placements carried in tile geometry.
// Rooms are chosen from the shared rooms catalogue. Until its renderer ships, the kit's own renders
// stand in for each room and `live.system.ts` draws them.
import { clamp } from '../../core/geom';
import { K_LIGHT, K_PANE } from '../../core/sink';
import type { Frame, MeshData, PaneOpts, Sink } from '../../core/sink';
import type { Vec3 } from '../../core/types';
import { TRADES, isRoomId, pickRoom, roomSetOf, tradeOf } from '../../rooms/catalog';
import type { RoomId, RoomPin } from '../../rooms/catalog';
import { laneRoom } from '../../rooms/kits';
import { hash } from './draw';
import type { Fit } from './fitout';

/** Whether this tile's geometry may rely on the runtime layer. Low quality keeps modelled rooms and plants. */
export const liveOn = (g: Sink) => (g.quality ?? 0.8) >= 0.8;

/** Layers of buildings/shophouse/rooms.jpg, in the order tools/rooms/pack.py writes them. */
export const LAYERS = ['kopi0', 'kopi1', 'kopi2', 'dining0', 'dining1', 'dining2', 'dining3', 'cafe0', 'cafe1', 'bar0', 'bar1', 'bakery0',
  'textile0', 'textile1', 'textile2', 'goods0', 'goods1', 'goods2', 'craft0', 'craft1', 'jewel0', 'jewel1', 'herbs0', 'herbs1',
  'office0', 'office1', 'office2', 'salon0', 'salon1', 'gallery0', 'menus', 'stock'] as const;
export type Layer = (typeof LAYERS)[number];
export const ROOM_ASSET = 'buildings/shophouse/rooms.jpg';
export const SHEET_COLS = 8;
/** Size the rooms were rendered at. */
export const ROOM_SHAPE = { w: 4.6, h: 3.4, d: 7 };

/** Rooms asked of the shared library, each with the catalogue room that serves until it exists. */
export const WANTED = { 'korean-grill': 'diner-casual', 'craft-shop': 'homeware', 'clan-hall': 'home-peranakan', reflexology: 'salon' } as const satisfies Record<string, RoomId>;
export type RoomName = RoomId | keyof typeof WANTED;
/** The catalogue room to pin for a name. */
export const pinOf = (n: RoomName): RoomId => (isRoomId(n) ? n : WANTED[n]);

/** The kit's render standing in for each room. */
const STAND_IN: Partial<Record<RoomName, Layer>> = {
  'kopi-old': 'kopi0', 'kopi-neighbourhood': 'kopi1', 'kopi-hawker': 'kopi2', 'kopi-toast': 'kopi1', 'fast-food': 'kopi1',
  'diner-casual': 'dining0', 'korean-grill': 'dining1', zichar: 'dining2', 'chinese-formal': 'dining2', trattoria: 'dining3',
  'sushi-counter': 'dining0', 'indian-eatery': 'kopi2',
  'cafe-roastery': 'cafe0', 'cafe-chain': 'cafe1', 'cafe-mall': 'cafe1', 'drinks-kiosk': 'cafe1',
  bar: 'bar0', 'lounge-heritage': 'bar1', bakery: 'bakery0',
  'fashion-store': 'textile0', tailor: 'textile1', 'boutique-quiet': 'textile2', 'bag-store': 'textile2',
  minimart: 'goods0', 'phone-kiosk': 'goods0', 'gift-shop': 'goods1', provisions: 'goods2', 'tea-merchant': 'goods2', bookshop: 'goods2',
  homeware: 'craft0', 'craft-shop': 'craft1', florist: 'craft1',
  goldsmith: 'jewel0', 'jeweller-modern': 'jewel1', 'money-changer': 'jewel1', optician: 'jewel1',
  'tcm-hall': 'herbs0', pharmacy: 'herbs1',
  'studio-office': 'office0', 'hotel-lobby-boutique': 'office0', clinic: 'office1', 'bank-branch': 'office1', 'clan-hall': 'office2', 'home-peranakan': 'office2',
  salon: 'salon0', reflexology: 'salon1', gym: 'salon1', gallery: 'gallery0',
};
export function layerOf(n: RoomName): Layer {
  const own = STAND_IN[n]; if (own) return own;
  const set = roomSetOf(pinOf(n));
  return set === 'restaurant' ? 'dining0' : set === 'cafe' ? 'cafe0' : set === 'kopitiam' ? 'kopi0' : set === 'shop' ? 'goods1' : 'office0';
}

/** Rooms that suit each fit in a shophouse. */
const BY_FIT: Record<Fit, RoomName[]> = {
  kopi: ['kopi-old', 'kopi-neighbourhood', 'kopi-hawker'],
  dining: ['diner-casual', 'trattoria', 'zichar', 'korean-grill'],
  cafe: ['cafe-roastery', 'cafe-chain'],
  bar: ['bar', 'lounge-heritage'],
  bakery: ['bakery'],
  textile: ['fashion-store', 'tailor', 'boutique-quiet'],
  pottery: ['gift-shop', 'homeware', 'craft-shop'],
  provisions: ['minimart', 'gift-shop', 'provisions'],
  gallery: ['gallery', 'craft-shop'],
  salon: ['salon', 'reflexology'],
  jewel: ['goldsmith', 'jeweller-modern'],
  office: ['studio-office', 'clinic', 'hotel-lobby-boutique'],
  herbs: ['tcm-hall', 'pharmacy'],
};
/** Categories too broad to narrow the choice. */
const BROAD = new Set(['restaurant', 'dining', 'retail', 'cafe', 'bar', 'pub', 'kopitiam', 'services', 'community', 'office', 'hotel', 'jewelry', 'clothes', 'spa', 'beauty', 'home', 'tcm', 'food-shop', 'variety', 'drinks', 'dessert']);

/** Names that settle the room. The first match within the tenant's fit wins. */
const NAMED: [RegExp, RoomName | RoomName[], Fit[]?][] = [
  [/korean|bbq|barbecue|dakgalbi|galbi|samgye|bulgogi|yakiniku|烤/, 'korean-grill', ['dining', 'kopi', 'bar']],
  [/ramen|sushi|japan|izakaya|udon|donburi|teiyoshi|teppan|soba|omakase/, 'sushi-counter', ['dining', 'kopi']],
  [/indian|curry|briyani|biryani|prata|tandoor|banana leaf|masala|dosa|mamak/, 'indian-eatery', ['dining', 'kopi']],
  [/pasta|pizza|trattoria|italian|bistro|steak|tapas|brasserie|burger|grill/, 'trattoria', ['dining']],
  [/seafood|dim ?sum|hotpot|zichar|chinese|sichuan|hunan|canton|duck|crab/, 'zichar', ['dining']],
  [/[\u4e00-\u9fff]/, ['zichar', 'kopi-old', 'zichar', 'diner-casual'], ['dining']],
  [/massage|reflex|foot|\bspa\b|wellness/, 'reflexology', ['salon']],
  [/aesthetic|clinic|dental|dentist|medical|\bvet\b/, 'clinic', ['salon', 'office']],
  [/pawn|當|money|exchange|remit/, 'money-changer', ['jewel', 'office']],
  [/goldsmith|gold|金/, 'goldsmith', ['jewel']],
  [/association|會館|会馆|閣|阁|temple|clan|society|fui kun/, 'clan-hall'],
  [/hotel|hostel|\binn\b|suites/, 'hotel-lobby-boutique', ['office']],
  [/bank|travel|insurance/, 'bank-branch', ['office']],
  [/tailor|fabric|textile|batik|silk|carpet/, 'tailor', ['textile']],
  [/antique|ceramic|pottery|porcelain/, 'homeware', ['pottery']],
  [/souvenir|gift|tintin/, 'gift-shop', ['pottery', 'provisions']],
  [/pharmacy|chemist|cosmetic/, 'pharmacy', ['provisions', 'salon']],
  [/mart\b|convenien|grocer/, 'minimart', ['provisions']],
  [/\btea\b|燕窩|燕窝|bird.?nest|dried|wine|汾酒|liquor/, 'provisions', ['provisions']],
  [/gelato|ice ?cream|juice|bubble/, 'drinks-kiosk', ['bakery', 'cafe']],
  [/noodle|beef|laksa|米粉/, 'kopi-neighbourhood', ['kopi', 'dining']],
  [/cocktail|lounge|speakeasy|wine/, 'lounge-heritage', ['bar']],
];

/**
 * The room behind one tenant. A `pin` from a survey record wins, then a telling name, then a specific
 * category through the shared picker. Otherwise `slot`, which counts lots along the street, gives
 * neighbours of one trade different rooms.
 */
export function roomFor(fit: Fit, text: string, slot: number, pin?: RoomName, cat?: string, zone = ''): RoomName {
  if (pin) return pin;
  const t = text.toLowerCase();
  for (const [re, room, fits] of NAMED) if ((!fits || fits.includes(fit)) && re.test(t)) return laneRoom(Array.isArray(room) ? room[slot % room.length] : room, fit, t, slot, zone, true);
  const trade = tradeOf(cat);
  if (trade && !BROAD.has(trade) && TRADES[trade].every((r) => STAND_IN[r])) return laneRoom(pickRoom(trade, slot, { fallback: fit }), fit, t, slot, zone, true);
  const list = BY_FIT[fit];
  return laneRoom(list[(((slot % list.length) + list.length) % list.length)], fit, t, slot, zone, false);
}

/** Brightness habit of each trade: traditional shops sit deeper in shade than bars and cafes. */
const LEVEL: Record<Fit, number> = { kopi: 0.85, dining: 0.95, cafe: 1, bar: 0.8, bakery: 1.05, textile: 0.85, pottery: 0.8, provisions: 0.95, gallery: 0.9, salon: 0.9, jewel: 0.7, office: 0.7, herbs: 0.75 };
export const levelOf = (fit: Fit, slot: number) => LEVEL[fit] * (0.8 + 0.35 * hash(slot, 911));

// ---- carriers ----
// Rooms ride on ordinary panes, in tag bytes the shared shader ignores. Prints and plants ride on
// vertices no triangle uses, so nothing shows where the runtime layer is absent.
const T_ROOM = 101, T_PRINT = 102, T_PLANT = 103, T_SEAL = 77;
const q7 = (v: number, k: number) => clamp(Math.round(v * k), 0, 127);

export type RoomOpts = PaneOpts & Omit<RoomPin, 'pin'>;

/** A pane showing one pre-rendered room. Without the runtime layer it is the pane of `slot`. */
export function roomPane(g: Sink, f: Frame, slot: number, s0: number, h0: number, s1: number, h1: number, d: number, name: RoomName, o: RoomOpts = {}) {
  const v = g.vertexCount, opts: PaneOpts & RoomPin = { ...o, pin: pinOf(name) };
  g.pane(f, slot, s0, h0, s1, h1, d, opts);
  if (g.vertexCount !== v + 4) return;
  const { nrm: N, tint: C, kind: K } = g.raw(), i = v * 4 + 3;
  // a pane the shared library has claimed keeps its own encoding
  if (N[i] !== 0 || C[i - 2] !== 0 || C[i - 1] !== 0 || C[i] !== 255 || K[i] !== 0 || K[i - 3] !== K_PANE) return;
  N[i] = T_ROOM; N[i + 4] = LAYERS.indexOf(layerOf(name)) | (o.flip ? 32 : 0) | (o.open ? 64 : 0);
  N[i + 8] = q7(o.gain ?? 1, 60); N[i + 12] = T_SEAL;
}

function carrier(g: Sink, tag: number, r: number, gg: number, b: number, fn: () => void) {
  const st = g.save();
  g.light('#000000', 0).mode(tag).bytes(r, gg, b);
  fn();
  g.restore(st);
}

/** Printed image over the quad a, b, c, d (counter-clockwise from bottom left). `cell` picks one of four menus. */
export function printQuad(g: Sink, q: [Vec3, Vec3, Vec3, Vec3], layer: 'menus' | 'stock', cell = 0, glow = 0.3) {
  const [a, b, , d] = q;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const u0 = layer === 'menus' ? (cell & 3) / 4 + 0.005 : 0.01, u1 = layer === 'menus' ? u0 + 0.24 : 0.99;
  const uv = [u0, 0.01, u1, 0.01, u1, 0.99, u0, 0.99];
  carrier(g, T_PRINT, LAYERS.indexOf(layer), q7(glow, 60), T_SEAL, () => { for (let i = 0; i < 4; i++) g.vtx(q[i][0], q[i][1], q[i][2], nx, ny, nz, uv[i * 2], uv[i * 2 + 1]); });
}

/** Vegetation species the kit places. */
export const SPECIES = ['ixora', 'heliconia', 'ti-plant', 'broadleaf-cluster', 'bougainvillea', 'golden-cane-palm', 'groundcover', 'frangipani', 'young-street-tree'] as const;
export type Species = (typeof SPECIES)[number];

/** Ask for one vegetation plant with its base at p. */
export function sow(g: Sink, p: Vec3, species: Species, height: number, crown: number) {
  carrier(g, T_PLANT, SPECIES.indexOf(species), 0, T_SEAL, () => g.vtx(p[0], p[1], p[2], 0, 1, 0, height, crown));
}

export interface Card { v: number; layer: number; flat: boolean; flip: boolean; open: boolean; gain: number; w: number; h: number }
export interface Sown { v: number; species: Species; x: number; y: number; z: number; height: number; crown: number }

/** Everything the kit left in a tile for the runtime layer. Positions of plants are in world space. */
export function readCarriers(d: MeshData): { cards: Card[]; sown: Sown[] } {
  const cards: Card[] = [], sown: Sown[] = [], N = d.nrm, K = d.kind, C = d.tint, n = d.slot.length;
  for (let v = 0; v < n; v++) {
    const i = v * 4, t = N[i + 3];
    if (t < T_ROOM || t > T_PLANT) continue;
    if (t === T_ROOM) {
      if (K[i] !== K_PANE || v + 3 >= n || N[i + 15] !== T_SEAL) continue;
      const c = N[i + 7];
      cards.push({ v, layer: c & 31, flat: false, flip: !!(c & 32), open: !!(c & 64), gain: N[i + 11] / 60, w: K[i + 1] / 8, h: K[i + 2] / 8 });
      v += 3;
    } else if (K[i] === K_LIGHT && C[i + 2] === T_SEAL) {
      if (t === T_PRINT) { if (v + 3 < n) cards.push({ v, layer: C[i], flat: true, flip: false, open: true, gain: C[i + 1] / 60, w: 1, h: 1 }); v += 3; }
      else if (C[i] < SPECIES.length) sown.push({ v, species: SPECIES[C[i]], x: d.pos[v * 3] + d.ox, y: d.pos[v * 3 + 1], z: d.pos[v * 3 + 2] + d.oz, height: d.uv[v * 2], crown: d.uv[v * 2 + 1] });
    }
  }
  return { cards, sown };
}
