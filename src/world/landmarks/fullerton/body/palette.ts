// Materials of the hotel body. Fine detail skips the lightmap and is lit by the analytic fittings.
import { surface, type Surface } from '../../_kit/kit';
import { ext, glass, inside, lamp, type Ext } from './skin';

const STONE = 0xb8b2a8, TRIM = 0xc0bab0, BASE = 0xb0aa9f, WHITE = 0xd3cfc6;
const fine = { density: 0, opacity: 0.6 };
const thin = { density: 0, opacity: 0 };
const st: Ext = { skin: 'ashlar', scan: 'shanghai-plaster', weather: 0.7 };
const tr: Ext = { scan: 'cast-stone', strength: 0.25, weather: 0.5, rough: 0.74 };
const wh: Ext = { scan: 'render', weather: 0.3, rough: 0.7 };

export const K = {
  stone: ext(STONE, st),
  recess: ext(STONE, { ...st, wet: 0, weather: 0.4 }),
  trim: ext(TRIM, tr),
  inner: ext(TRIM, { ...tr, wet: 0, weather: 0.3 }),
  /** Small mouldings: dentils, bars, corbels. */
  bit: ext(TRIM, { ...tr, strength: 0.25, bake: fine }),
  shade: ext(0x8a8379, { ...tr, gain: 0.7, bake: fine }),
  void: ext(0x4a4640, { weather: 0.2, gain: 0.3, bake: thin }),
  base: ext(BASE, { skin: 'course', scan: 'shanghai-plaster', weather: 1 }),
  chan: ext(BASE, { skin: 'chan', scan: 'shanghai-plaster', weather: 0.8, gain: 1.1, bake: { density: 0, opacity: 1 } }),
  sill: ext(0xa39d92, { scan: 'granite', weather: 0.5, rough: 0.55, gain: 1.2 }),
  baseFar: ext(BASE, { skin: 'rustic', scan: 'shanghai-plaster', weather: 1 }),
  baseTrim: ext(BASE, { ...tr, weather: 0.8 }),
  plinth: ext(0x8f897f, { scan: 'granite', weather: 1, rough: 0.6 }),
  reed: ext(BASE, { ...tr, skin: 'reed' }),
  col: ext(0xc4beb4, { skin: 'drum', scan: 'render', strength: 0.35, weather: 0.4, rough: 0.72, gain: 1.35, bake: { density: 1.3 } }),
  colFar: ext(0xcac4ba, { skin: 'fluted', scan: 'cast-stone', strength: 0.25, weather: 0.5, rough: 0.72, gain: 1.7 }),
  soffit: ext(0xbdb5a8, { scan: 'render', strength: 0.3, weather: 0.1, wet: 0 }),
  coffer: ext(0xbdb5a8, { skin: 'coffer', scan: 'render', strength: 0.3, weather: 0.1, wet: 0 }),
  entFar: ext(TRIM, { ...tr, skin: 'modil' }),
  bayFar: ext(STONE, { ...st, skin: 'bay', wet: 0, gain: 0.5 }),
  white: ext(WHITE, { ...wh, gain: 0.7 }),
  whiteBit: ext(WHITE, { ...wh, gain: 0.7, bake: fine }),
  dframe: ext(0xf2efe8, { weather: 0, rough: 0.5, gain: 0, bake: thin }),
  frame: ext(0xdcd8ce, { scan: 'metal-painted', strength: 0.5, weather: 0.1, rough: 0.5, wet: 0.3, gain: 0.55, bake: thin }),
  louvre: ext(0xd2cec4, { skin: 'louvre', weather: 0.1, rough: 0.55, wet: 0.3, gain: 0.55, bake: thin }),
  bronze: ext(0x5a4a36, { scan: 'metal-painted', strength: 0.3, weather: 0, rough: 0.3, metal: 0.7, gain: 0.8, bake: thin }),
  iron: ext(0x26282a, { weather: 0, rough: 0.45, metal: 0.5, gain: 0.5, bake: thin }),
  steel: ext(0x8d9294, { scan: 'metal-painted', weather: 0.2, rough: 0.32, metal: 0.5, gain: 1, bake: thin }),
  zinc: ext(0x7f858a, { skin: 'seam', scan: 'metal-painted', weather: 0.4, rough: 0.5, metal: 0.45, gain: 0.25 }),
  roof: ext(0x743326, { skin: 'tile', scan: 'clay-tile', weather: 0, rough: 0.95, wet: 0.5, bake: { density: 0.5, light: 0 } }),
  ridge: ext(0x682e23, { scan: 'cast-stone', weather: 0.5, gain: 0, bake: { density: 0 } }),
  deck: ext(0x8a857c, { scan: 'concrete', weather: 0.6, gain: 0.2, bake: { density: 0.25 } }),
  pave: ext(0x9a9286, { scan: 'paving', weather: 0.3, wet: 0.3, gain: 1.5, bake: { density: 0.7 } }),
  timber: ext(0x7a5a40, { skin: 'timber', scan: 'timber', weather: 0.2, rough: 0.65, wet: 0.3, gain: 1.5, bake: { density: 0.7 } }),
  wood: ext(0x6a4a32, { scan: 'timber', weather: 0, rough: 0.6, wet: 0.3, bake: fine }),
  cushion: ext(0xcfc6b4, { scan: 'fabric', weather: 0, rough: 0.9, wet: 0.3, bake: fine }),
  parasol: ext(0xc8b894, { scan: 'fabric', weather: 0, rough: 0.9, wet: 0.3, gain: 1.2, bake: fine }),
  canvas: ext(0xcfc8b8, { scan: 'fabric', weather: 0.2, rough: 0.9, gain: 1.5, bake: fine }),
  canvasG: ext(0x3c4a44, { scan: 'fabric', weather: 0.2, rough: 0.9, gain: 1.5, bake: fine }),
  sculp: ext(0x9a9286, { scan: 'cast-stone', weather: 0.8, rough: 0.8, gain: 1.2, bake: { density: 0 } }),
  leaf: ext(0x48602c, { skin: 'leaf', weather: 0, rough: 0.8, gain: 0.6, bake: { density: 0, opacity: 0.5 } }),
  red: ext(0xa3302f, { scan: 'fabric', weather: 0, rough: 0.9, gain: 1.4, bake: thin }),
  cloth: ext(0xdcdad4, { scan: 'fabric', weather: 0, rough: 0.9, gain: 1.2, bake: thin }),
  bulb: lamp(0xd8d0bc, 0xffc890, 2.6),
  cove: lamp(0xa59c8c, 0xffbc7a, 1.2),
  pendant: lamp(0xd8d0bc, 0xffc080, 10),
  inLamp: lamp(0xd8c8a8, 0xffc080, 2.4, 0.25),
  // Glazing.
  bayUp: glass({ hall: true, share: 1, gain: 0.8, curtains: 0.7, spill: 0.8 }),
  bayLow: glass({ share: 0.5, gain: 0.75, curtains: 0.8, spill: 0.6 }),
  win: glass({ share: 0.5, gain: 0.7, spill: 0.35 }),
  winDark: glass({ share: 0.25, gain: 0.6, spill: 0.25 }),
  dormer: glass({ color: 0x6c767e, frame: 0xf2efe8, share: 0.3, gain: 0.32, spill: 0.02, curtains: 0.8, day: 1.15, reflect: 0.45 }),
  terrace: glass({ share: 0.45, gain: 1.1, spill: 0.8 }),
  shop: glass({ share: 0.75, gain: 0.8, curtains: 0, spill: 0.2, frame: 0x6a5c4a }),
  // Rooms.
  wall: inside(0xcbbda6, { skin: 1, scan: 'render' }),
  wallG: inside(0x4f6458, { skin: 1 }),
  wallR: inside(0x7c4a3c, { skin: 1 }),
  ceil: inside(0xd8d0c0, { skin: 3 }),
  floor: inside(0xb8ad9a, { skin: 2, rough: 0.3 }),
  boards: inside(0x6e4c32, { scan: 'timber', rough: 0.45 }),
  joinery: inside(0x5a3a24, { scan: 'timber', rough: 0.45 }),
  shelf: inside(0x4a3020, { skin: 4 }),
  linen: inside(0xd8d2c4),
  velvet: inside(0x7a2e2a, { scan: 'fabric' }),
  velvetG: inside(0x2f4a40, { scan: 'fabric' }),
  brass: inside(0xb08a48, { metal: 0.7, rough: 0.35 }),
  art: inside(0xffffff, { skin: 5, gain: 1.2 }),
  rug: inside(0x6e2c28, { skin: 6, scan: 'fabric' }),
  plant: inside(0x3f5a2a, { rough: 0.55 }),
  pot: inside(0xd8d4cc, { rough: 0.25 }),
  bloom: inside(0xb0485a),
  shadeIn: inside(0xe8d2a8, { gain: 3.2 }),
  // Entrance.
  plaque: ext(0xc8a04c, { weather: 0, rough: 0.4, metal: 0.5, gain: 1.0, bake: thin }),
  limestone: inside(0xbfb4a2, { skin: 9, scan: 'render', day: 0.3 }),
  hallWall: inside(0xa89c88, { skin: 9, scan: 'render', day: 0.15, gain: 0.8 }),
  soffitIn: inside(0xb8ae9c, { day: 0.2, gain: 0.6 }),
  marble: inside(0xc4b8a4, { skin: 9, rough: 0.25, day: 0.3 }),
  nero: inside(0x2c2e33, { skin: 8, rough: 0.25, day: 0.3 }),
  onyx: inside(0xf0a030, { skin: 7, gain: 2.6, day: 0 }),
  carpet: inside(0x82222a, { scan: 'fabric', rough: 0.95, gain: 0.85, day: 0.3 }),
  gilt: inside(0xb48c48, { metal: 0.45, rough: 0.3, gain: 1.1, day: 0.3 }),
  hallGlow: inside(0xa89070, { gain: 1.1, day: 0 }),
  drum: inside(0x6e5634, { metal: 0.4, rough: 0.35, gain: 1.0, day: 0.3 }),
  bronzeIn: inside(0x4a3826, { metal: 0.3, rough: 0.4 }),
};

const crosses = new Map<string, Surface>();
/** Shaded X panels of a given size. */
export function xskin(w: number, h: number, color = TRIM): Surface {
  const k = `${w.toFixed(2)}:${h.toFixed(2)}:${color}`;
  let s = crosses.get(k);
  if (!s) crosses.set(k, (s = ext(color, { skin: 'cross', scan: 'cast-stone', weather: 0.3, extra: [+w.toFixed(2), +h.toFixed(2)] })));
  return s;
}
export const slots = (h: number, color = WHITE) => ext(color, { ...wh, skin: 'slots', extra: [h] });

export const CLEAR = surface({ color: 0x8a969a, roughness: 0.05, metalness: 0.9, opacity: 0.18, variation: 0, grime: 0 });
/** Clear glass indoors, kept faint so stacked panes stay transparent. */
export const CLEAR_IN = surface({ color: 0x3a3630, roughness: 0.08, metalness: 0.6, opacity: 0.07, variation: 0, grime: 0 });
export const CANOPY = surface({ color: 0x9fb0b2, roughness: 0.12, metalness: 0.3, opacity: 0.35, variation: 0, grime: 0 });
