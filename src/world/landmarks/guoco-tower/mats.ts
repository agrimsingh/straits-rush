import { surface, type BakeSurface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { HOTEL, OF, RF, SHOP_H, LOBBY, SLATS } from './plan';
import { glaze, ROLE, skin } from './shader';

const WARM = 0xffd2a0, NEUTRAL = 0xfff0dc, WHITE = 0xf6f8ff, OFFICE = 0xf4f6f8, CYAN = 0x40d8f0;
/** Custom emission that the baker ignores. */
const own = (color: number, intensity: number, color2 = color, lit = 0) => ({ mode: 'emit' as const, color, color2, intensity, lit, day: -1 });
const NOBAKE = { bake: false as const };

/** Weathered opaque surface; `sheet` adds per-cassette tone and seams. */
const S = (s: SurfaceSpec, wear = 0.6, sheet: [number, number] = [0, 0]): Surface => surface({ seed: 11, variation: 0.12, grime: 0.1, ...s, params: [ROLE.plain, wear, ...sheet], uber: skin });
const metal = (color: number, roughness = 0.42, metalness = 0.35, s: SurfaceSpec = {}) =>
  S({ color, roughness, metalness, scan: metalness > 0.55 ? 'metal-brushed' : 'metal-painted', scanStrength: 0.6, ...NOBAKE, ...s }, 0.4);

interface Curtain {
  glass: number; frame: number; cell: [number, number]; fill?: [number, number]; reflect?: number;
  per?: number; homes?: boolean; depth?: number; lit?: number; glow?: number; light?: number; light2?: number;
  blinds?: number; mullions?: number; transom?: number; day?: number; seed?: number; bake?: BakeSurface | false;
}
const curtain = (c: Curtain): Surface => surface({
  color: c.glass, color2: c.frame, cell: c.cell, fill: c.fill ?? [0.95, 0.86], reflect: c.reflect ?? 0.7, roughness: 0.4,
  variation: 0, grime: 0, seed: c.seed ?? 11, scan: 'metal-painted', scanStrength: 0.5, bake: c.bake ?? false,
  glow: own(c.light ?? (c.homes ? 0xffc488 : OFFICE), c.glow ?? 0.7, c.light2 ?? (c.homes ? 0xffe2c0 : 0xeef2f6), c.lit ?? 0.16),
  params: [ROLE.curtain, c.per ?? (c.homes ? 2 : 5), c.homes ? 1 : 0, c.depth ?? (c.homes ? 5 : 9), c.blinds ?? (c.homes ? 0.5 : 0.12), c.mullions ?? 0, c.transom ?? 0, c.day ?? 0],
  uber: skin,
});
/** Interior surface lit by fittings on a grid. */
const room = (color: number, s: SurfaceSpec = {}, o: { k?: number; h?: number; floor?: number; pitch?: number; light?: number; cove?: number; even?: number } = {}) => surface({
  color, roughness: 0.65, variation: 0.15, grime: 0, wet: 0, seed: 3, ...s, bake: false, glow: own(o.light ?? 0xffd8b0, 1),
  params: [ROLE.room, 0, o.k ?? 1, o.h ?? SHOP_H - 0.6, o.floor ?? 0, o.pitch ?? 3, o.cove ?? 0, o.even ?? 0], uber: skin,
});
const hall = (color: number, s: SurfaceSpec = {}, k = 1, cove = 0) => room(color, s, { k, h: LOBBY.h + 0.5, pitch: 4.5, light: 0xffdcb8, cove });
/** Surface grazed by a row of fittings at height y. */
const graze = (s: SurfaceSpec, y: number, reach: number, pitch: number, intensity: number, color = WARM, fill = 0.05, every = 0, under = 0) => surface({
  seed: 7, variation: 0.1, grime: 0.1, scan: 'metal-painted', scanStrength: 0.5, ...s, bake: s.bake ?? false, glow: own(color, intensity),
  params: [ROLE.graze, 0.4, y, reach, pitch, fill, every, under], uber: skin,
});
const lamp = (color: number, intensity: number, day = 0.25, body = 0x8a847a) => surface({
  color: body, roughness: 0.4, variation: 0, grime: 0, bake: false, glow: own(color, intensity), params: [ROLE.lamp, day], uber: skin,
});
const clear = (color: number, f0: number, body: number, cells = 0) => surface({ color, opacity: 0.3, variation: 0, grime: 0, wet: 0, params: [f0, body, cells], uber: glaze });

const glass = 0x56636f;
const office: Curtain = { glass, frame: 0x4c555e, cell: [1.5, OF], fill: [0.95, 0.84], reflect: 0.74, lit: 0.7, glow: 2.7, per: 10, transom: 0.72 };
const officeEnd: Curtain = { ...office, frame: 0x8f959b, cell: [1.72, OF], fill: [0.9, 0.88], per: 6, seed: 23, transom: 0 };
const homes: Curtain = { glass: 0x4a5662, frame: 0x6c737a, cell: [1.6, RF], fill: [0.94, 0.86], reflect: 0.7, homes: true, lit: 0.11, glow: 1.3, per: 2, seed: 31 };
const hotel: Curtain = { ...homes, glass: 0x4e5a66, frame: 0x3e444a, cell: [2, HOTEL.f], fill: [0.95, 0.86], lit: 0.3, glow: 1.2, per: 2, seed: 17 };
const baked = (density = 1, more: BakeSurface = {}) => ({ bake: { density, nightSky: 0.7, ...more } });
const borrow = { bake: { density: 0, inherit: true, nightSky: 0.7 } };
const SLAT_Y = SLATS.y0 + SLATS.th, SLAT_ROW = (SLATS.y1 - SLATS.y0 - 2 * SLATS.th) / SLATS.rows;
const slat = (color: number, roughness: number, metalness: number) => graze({ color, roughness, metalness }, SLAT_Y, 1.1, 0.52, 2.6, 0xfff2e2, 1.1, SLAT_ROW, 1);

export const M = {
  // long office faces
  offLong: curtain(office),
  offLongFar: curtain({ ...office, frame: 0x7c838a, fill: [0.95, 0.76] }),
  offEnd: curtain(officeEnd),
  offEndFar: curtain({ ...officeEnd, fill: [0.8, 0.9] }),
  spandrel: curtain({ ...office, frame: 0x858b91, fill: [0.95, 0.9], lit: 0, blinds: 0 }),
  slot: curtain({ ...office, glass: 0x46525e, frame: 0x7d838a, cell: [2.4, OF], fill: [0.96, 0.9], lit: 0.45, glow: 1.6, per: 2, transom: 0 }),
  shade: metal(0x9aa0a6, 0.32, 0.6),
  shadeUnder: metal(0x4c5157, 0.7, 0.05),
  fin: metal(0xa4a9ae, 0.3, 0.6),
  mullion: metal(0x6a7178, 0.35, 0.55),
  trim: metal(0xbcc0c2, 0.4, 0.35),
  reveal: S({ color: 0x4a5056, roughness: 0.6, metalness: 0.15, scan: 'metal-painted', ...NOBAKE }),
  louvre: S({ color: 0x7d8389, color2: 0x22262a, pattern: 'louvres', cell: [6, 0.35], fill: [0.45, 1], metalness: 0.3, ...NOBAKE }),
  roof: S({ color: 0x77787a, roughness: 0.9, scan: 'membrane', ...NOBAKE }),
  plant: S({ color: 0x8d9094, roughness: 0.5, metalness: 0.3, pattern: 'panels', cell: [2, 2], scan: 'metal-painted', ...NOBAKE }),

  // residences
  resEnd: curtain({ ...homes, glass: 0x56636f, frame: 0xaeb1b4, cell: [1.7, RF], fill: [0.84, 0.8], seed: 5 }),
  resLong: curtain(homes),
  resLongS: curtain({ ...homes, glass: 0x5a6877, frame: 0x8e959c, fill: [0.96, 0.92], seed: 41, lit: 0.14 }),
  door: curtain({ ...homes, glass: 0x46525e, frame: 0x3c4248, cell: [1.6, RF], fill: [0.94, 0.9], mullions: 1, seed: 37, lit: 0.2 }),
  slit: curtain({ ...homes, glass: 0x343c44, frame: 0x3a3f45, cell: [1.7, RF], reflect: 0.5, lit: 0.08, glow: 0.8, seed: 8 }),
  slab: S({ color: 0xa0a3a6, roughness: 0.7, scan: 'cast-stone', ...NOBAKE }),
  slabDark: S({ color: 0x6c7176, roughness: 0.6, scan: 'cast-stone', ...NOBAKE }),
  soffit: S({ color: 0x5a5e62, roughness: 0.85, scan: 'render', ...NOBAKE }),
  rail: S({ color: 0x46505a, roughness: 0.1, metalness: 0.7, ...NOBAKE }, 0),
  railClear: clear(0x8a98a4, 0.12, 0.22),
  balcFar: curtain({ ...homes, glass: 0x3a424a, frame: 0x8a8f93, cell: [3.2, RF], fill: [0.97, 0.7], per: 2 }),
  terrace: curtain({ glass: 0x3a4148, frame: 0x50555a, cell: [3, 6], fill: [0.95, 0.92], reflect: 0.4, per: 2, depth: 8, lit: 0.75, glow: 1.6, light: 0xffdcb0, light2: 0xfff0dc, blinds: 0, homes: true, seed: 51 }),
  column: S({ color: 0x7c8186, roughness: 0.8, scan: 'concrete', ...NOBAKE }),
  // soffits of the recessed bands, lit from the glazing behind
  bandSoffit: surface({ color: 0x8a8c8e, roughness: 0.7, scan: 'render', ...NOBAKE, glow: own(0xffdcb0, 0.9), params: [ROLE.plain, 0.3, 0, 0, 0, 0, 1, 0], uber: skin }),

  // crown: each bay is washed white from its foot
  pier: graze({ color: 0xa9afb5, roughness: 0.35, metalness: 0.5 }, 260, 10, 0.8, 1.6, WHITE, 0.5),
  crownBay: surface({ color: 0x8e979f, roughness: 0.3, metalness: 0.45, variation: 0.05, grime: 0, scan: 'metal-brushed', ...NOBAKE, glow: own(WHITE, 3.2), params: [ROLE.crown], uber: skin }),
  pierGlass: curtain({ glass: 0x4c5966, frame: 0x8e959c, cell: [1.75, 3.6], fill: [0.95, 0.94], lit: 0.2, glow: 1, per: 2, homes: true, light: 0xffd8a8, seed: 61 }),
  crownGlass: curtain({ glass: 0x4e5b68, frame: 0x8e959c, cell: [1.75, 3.6], fill: [0.94, 0.93], lit: 0.2, glow: 1, per: 2, homes: true, light: 0xffd8a8, blinds: 0.2, seed: 67 }),
  crownEnd: curtain({ ...homes, glass: 0x56636f, frame: 0xaeb1b4, cell: [1.7, 3.6], fill: [0.84, 0.84], lit: 0.2, glow: 1.2, seed: 71 }),
  emblem: S({ color: 0x9a3a32, roughness: 0.45, glow: { mode: 'emit', color: 0xff3a60, intensity: 2.2 }, ...NOBAKE }, 0),
  pergola: graze({ color: 0xb8bcbf, roughness: 0.4, metalness: 0.35 }, 176, 5, 3, 3, 0xfff0dc, 1.2, 0, 0.8),
  pergolaFar: graze({ color: 0xa8acb0, color2: 0x4a525a, pattern: 'fins', cell: [1.72, 6], fill: [0.45, 1], metalness: 0.3 }, 176, 5, 3, 2, 0xfff0dc, 1, 0, 0.6),

  // hotel
  hotGlass: curtain(hotel),
  hotFar: curtain({ ...hotel, frame: 0x9ca1a6, fill: [0.95, 0.74] }),
  hotSlab: metal(0xaeb2b5, 0.5, 0.2),
  hotWall: S({ color: 0x9a9c9c, pattern: 'panels', cell: [1.2, 3.6], roughness: 0.7, scan: 'cast-stone', ...NOBAKE }),

  // podium skin
  pixel: surface({ color: 0xcfd0cc, glow: own(0xffdcae, 1.8, CYAN, 0.16), params: [ROLE.mosaic], scan: 'metal-painted', scanStrength: 0.4, ...baked(0.4, { light: 0.4 }), uber: skin }),
  mosaicBack: curtain({ glass: 0x2c3338, frame: 0x30363b, cell: [2.1, 4.6], fill: [0.98, 0.98], reflect: 0.5, per: 5, depth: 7, lit: 0, blinds: 0.05, seed: 81 }),
  grid: S({ color: 0xd6d6d1, roughness: 0.42, metalness: 0.1, scan: 'metal-painted', scanStrength: 0.4, ...NOBAKE }, 0.4),
  panelA: metal(0xc4c5c1, 0.45, 0.1),
  panelB: metal(0xa9adb0, 0.3, 0.6),
  panelC: metal(0x8a9095, 0.55, 0.2),
  panelD: metal(0x9faeae, 0.15, 0.5),
  barLit: surface({ color: 0xc8c6c0, roughness: 0.35, variation: 0, grime: 0, scan: 'metal-painted', ...NOBAKE, glow: own(0xffdcae, 1.8, CYAN), params: [ROLE.bar], uber: skin }),
  band: S({ color: 0xb4b6b4, roughness: 0.5, metalness: 0.15, scan: 'metal-painted', ...baked(0.5) }),
  frame: S({ color: 0xc6c5bf, pattern: 'panels', cell: [1.5, 3], roughness: 0.5, metalness: 0.1, scan: 'metal-painted', ...baked(1) }),
  stone: S({ color: 0x9c9a94, pattern: 'panels', cell: [1.5, 3], roughness: 0.65, variation: 0.2, scan: 'granite', ...baked(1) }, 1),
  darkStone: S({ color: 0x45474a, pattern: 'stone', cell: [1.2, 0.6], roughness: 0.5, scan: 'granite', ...baked(1) }),
  fascia: S({ color: 0x34373a, roughness: 0.45, metalness: 0.3, scan: 'metal-painted', ...baked(0.8) }),
  shopFrame: metal(0x34383c, 0.35, 0.6),
  steel: metal(0xb0b4b8, 0.28, 0.75),
  lobbyFrame: metal(0x7c8286, 0.35, 0.5),
  lobby: curtain({ glass: 0x46505a, frame: 0x4a4f54, cell: [1.8, 6], fill: [0.96, 0.9], reflect: 0.45, per: 4, depth: 8, lit: 1, glow: 0.8, light: WARM, light2: 0xffe8cc, blinds: 0, day: 0.12, homes: true, seed: 91, bake: { density: 0, emit: { color: WARM, intensity: 0.5 } } }),
  upperGlass: curtain({ glass: 0x4e5c68, frame: 0x8c9298, cell: [1.8, 5.5], fill: [0.95, 0.92], reflect: 0.75, per: 3, depth: 8, lit: 0.4, glow: 0.8, light: WARM, light2: NEUTRAL, blinds: 0.1, homes: true, seed: 93 }),
  clear: clear(0x9fb0b4, 0.1, 0.12),

  // Wallich Street wall
  brushed: S({ color: 0xa2a6aa, roughness: 0.3, metalness: 0.7, scan: 'metal-brushed', scanStrength: 0.9, ...baked(0.8) }, 0.5, [1.5, 6]),
  greyPanel: S({ color: 0x6e7174, roughness: 0.55, metalness: 0.2, scan: 'metal-painted', ...baked(0.8) }, 0.7, [1.5, 2.6]),
  rustBar: S({ color: 0x8a5a42, roughness: 0.45, metalness: 0.3, scan: 'metal-painted', ...borrow }, 0.6),
  stripGlass: curtain({ glass: 0x3c4a4c, frame: 0x2e3236, cell: [1.4, 5.2], fill: [0.97, 0.98], reflect: 0.6, per: 2, depth: 5, lit: 0.5, glow: 0.7, light: WARM, light2: NEUTRAL, blinds: 0, homes: true, seed: 83 }),
  bandGlass: curtain({ glass: 0x3a444c, frame: 0x2e3236, cell: [1.8, 2.4], fill: [0.96, 0.94], reflect: 0.65, per: 4, depth: 5, lit: 0.35, glow: 0.6, light: NEUTRAL, light2: WARM, blinds: 0, homes: true, seed: 85 }),
  darkClad: S({ color: 0x2e3033, roughness: 0.6, metalness: 0.25, scan: 'metal-painted', ...baked(0.8) }, 0.6, [2.4, 0.6]),
  void: S({ color: 0x0c0d0e, roughness: 0.95, ...NOBAKE }, 0),
  tunnel: S({ color: 0x3a3b3d, roughness: 0.9, scan: 'concrete', ...baked(0.6) }, 1),
  asphalt: S({ color: 0x3c3d3f, roughness: 0.85, scan: 'concrete', scanScale: 1.5, ...baked(0.6) }, 1),
  paint: S({ color: 0xd0d0cc, roughness: 0.6, ...NOBAKE }, 0.5),
  red: S({ color: 0xb02a22, roughness: 0.4, ...NOBAKE }, 0.4),
  // drive-through
  driveSoffit: room(0x9a9c98, { pattern: 'panels', cell: [1.5, 3], roughness: 0.4, metalness: 0.2, scan: 'metal-painted' }, { k: 0.8, h: 10, pitch: 4, light: 0xfff0d8, even: 0.6 }),
  driveStone: [0x8a8378, 0x807a70, 0x948c80, 0x787268].map((c) => room(c, { roughness: 0.7, scan: 'granite', variation: 0.3 }, { k: 1, h: 10, pitch: 6, light: 0xffe0b8, cove: 8.6 })),
  driveFloor: room(0x6a6864, { roughness: 0.6, pattern: 'tiles', cell: [1.2, 1.2], scan: 'paving' }, { k: 0.8, h: 10, pitch: 4, light: 0xfff0d8, even: 0.5 }),
  driveLane: room(0x9a968e, { roughness: 0.6, scan: 'paving' }, { k: 0.8, h: 10, pitch: 4, light: 0xfff0d8, even: 0.5 }),
  driveEnd: room(0x8a98a4, { roughness: 0.3 }, { k: 1.6, h: 10, pitch: 3, light: 0xe8eef4, even: 0.8 }),
  porchStone: S({ color: 0xa89478, roughness: 0.7, scan: 'cast-stone', ...baked(1) }, 0.6, [2.4, 0.6]),
  sofitel: S({ color: 0xb88a5c, roughness: 0.6, scan: 'timber', ...baked(1) }, 0.5, [1.5, 3.6]),

  // shop interiors
  inWall: room(0xa8a094, { scan: 'render' }),
  inWall2: room(0x8c8478, { scan: 'render' }),
  inWood: room(0x8a6a4c, { scan: 'timber', pattern: 'planks', cell: [3, 0.15] }),
  inFloor: room(0x8e8a84, { roughness: 0.3, pattern: 'tiles', cell: [0.9, 0.9], scan: 'granite' }),
  inCeil: room(0xc4c0b8, { roughness: 0.8 }),
  inDark: room(0x3a3836, { roughness: 0.5 }),
  inFabric: room(0x6a5a50, { scan: 'fabric', roughness: 0.9 }),
  inFabric2: room(0x4e5c5a, { scan: 'fabric', roughness: 0.9 }),
  goods: [0x9a5a44, 0xc8b898, 0x5a6e7a, 0x7a8a5a, 0xb08a50].map((c) => room(c, { roughness: 0.5 }, { k: 1.3 })),
  inGreen: room(0x4a6a34, { pattern: 'foliage', cell: [0.2, 0.2] }),
  // lobby hall
  hallFloor: hall(0x1e1e1f, { roughness: 0.08, pattern: 'tiles', cell: [1.5, 1.5], variation: 0.08, relief: 0.1, scan: 'granite', scanStrength: 0.3 }, 0.9, 10.6),
  hallDesk: hall(0xd8d4cc, { roughness: 0.3 }, 1.2),
  hallCeil: hall(0x9c9a94, { roughness: 0.45, metalness: 0.2, pattern: 'panels', cell: [1.2, 3], scan: 'metal-painted' }, 0.9),
  hallStone: hall(0xd6cdbd, { pattern: 'panels', cell: [2, 1.5], variation: 0.08, relief: 0.15, scan: 'cast-stone', scanStrength: 0.6, roughness: 0.4 }, 1.3, 10.6),
  hallWood: hall(0x7a5a40, { scan: 'timber', pattern: 'panels', cell: [0.6, 6] }, 1.1),
  hallDark: hall(0x4a4846, { roughness: 0.35, metalness: 0.3 }, 0.8),
  hallCol: S({ color: 0x8f9a96, pattern: 'panels', cell: [1.5, 3], roughness: 0.3, metalness: 0.3, scan: 'metal-painted', scanStrength: 0.5, ...baked(1) }),
  cove: lamp(0xffc890, 2.4, 1),

  slats: [slat(0xc4c5c2, 0.45, 0.15), slat(0x8e9296, 0.3, 0.6), slat(0xa8a094, 0.55, 0.1), slat(0x6c7278, 0.4, 0.4), slat(0xa8b0ae, 0.25, 0.5)],
  slatFar: graze({ color: 0xa2a4a4, color2: 0x55585c, pattern: 'fins', cell: [0.6, 3], fill: [0.6, 1] }, SLAT_Y, 1.5, 0.52, 2, 0xfff2e2, 1.1, SLAT_ROW),
  podFin: S({ color: 0xb4b7b9, color2: 0x4a5056, pattern: 'fins', cell: [0.6, 5], fill: [0.55, 1], metalness: 0.3, ...baked(0.4) }),
  podFinM: metal(0xb8bbbd, 0.4, 0.4, borrow),
  podFinBack: S({ color: 0x5c6268, roughness: 0.55, metalness: 0.25, scan: 'metal-painted', ...baked(0.5) }),
  // east fin frame, washed warm on every storey
  eastFin: graze({ color: 0xc0c2c2, roughness: 0.4, metalness: 0.3, bake: { density: 0, inherit: true, light: 0.6 } }, LOBBY.h, 2.6, 1.2, 1.8, 0xffc888, 1, 5.5),
  eastFinBack: graze({ color: 0x8a8c8c, roughness: 0.55, metalness: 0.2, bake: { density: 0.5, light: 0.6 } }, LOBBY.h, 2.6, 1.2, 1.6, 0xffc888, 1, 5.5),
  eastFinFar: graze({ color: 0xb4b7b9, color2: 0x5a6066, pattern: 'fins', cell: [0.6, 5], fill: [0.55, 1], metalness: 0.3, bake: { density: 0.4, light: 0.6 } }, LOBBY.h, 2.6, 1.2, 1.8, 0xffc888, 1, 5.5),
  greenGlass: curtain({ glass: 0x7d8a86, frame: 0x6e7470, cell: [1.2, 5.5], fill: [0.93, 0.95], reflect: 0.55, per: 4, lit: 0.6, glow: 0.8, light: WARM, light2: NEUTRAL, blinds: 0.6, homes: true, seed: 95 }),
  lamp: lamp(0xffdcb0, 1.8, 0.3),
  lampDim: lamp(0xffd0a0, 0.8, 0.2),
  lampCool: lamp(0xeef2ff, 1.2, 0.35),
  lawn: S({ color: 0x4f6a30, pattern: 'foliage', cell: [0.3, 0.3], relief: 0.6, ...NOBAKE }),
  soil: S({ color: 0x4a3e32, roughness: 0.95, scan: 'concrete', ...NOBAKE }),
  deckWood: S({ color: 0x80705e, pattern: 'planks', scan: 'timber', ...baked(0.6) }),
  pool: S({ color: 0x2f7486, pattern: 'water', glow: { mode: 'emit', color: 0x3aa8c8, intensity: 0.2 }, ...NOBAKE }, 0),

  // canopy
  copper: S({ color: 0x9c6a40, roughness: 0.42, metalness: 0.4, scan: 'metal-painted', scanStrength: 0.8, ...baked(1) }, 0.7, [1.8, 1.2]),
  copperRib: metal(0x3e3a38, 0.45, 0.5),
  joint: S({ color: 0x45464a, roughness: 0.4, metalness: 0.6, scan: 'metal-brushed', ...borrow }, 0.4),
  canopyGlass: clear(0xa0acb4, 0.1, 0.2),
  pvGlass: clear(0xa0acb4, 0.1, 0.18, 1),
  canopyFar: S({ color: 0x8a5a38, color2: 0x8794a0, pattern: 'windows', cell: [2.46, 2.48], fill: [0.86, 0.86], reflect: 0.5, relief: 0.2, ...NOBAKE }),
  pvFar: S({ color: 0x8a5a38, color2: 0x2a3140, pattern: 'windows', cell: [2.5, 1.5], fill: [0.84, 0.78], reflect: 0.6, relief: 0.2, ...NOBAKE }),
  screen: metal(0xc4c8cc, 0.3, 0.65),
  paving: S({ color: 0x8a8884, roughness: 0.62, scan: 'paving', ...baked(0.8) }, 1),
  pavingDark: S({ color: 0x55565a, roughness: 0.45, scan: 'paving', ...baked(0.6) }, 1),
  pavingPale: S({ color: 0xb0aa9e, roughness: 0.7, scan: 'granite', pattern: 'tiles', cell: [1.2, 0.6], ...baked(0.6) }, 1),
  kerb: S({ color: 0x9a9892, roughness: 0.8, scan: 'concrete', ...baked(0.6) }, 1),
  redWall: S({ color: 0x6a4034, roughness: 0.55, metalness: 0.45, grime: 0.25, scan: 'metal-painted', scanStrength: 1, ...baked(1) }, 1, [1.2, 3]),
  rustDark: S({ color: 0x4e2c24, roughness: 0.6, metalness: 0.4, grime: 0.25, scan: 'metal-painted', ...baked(1) }, 1, [1.2, 3]),
  foot: S({ color: 0x444446, roughness: 0.7, scan: 'granite', ...baked(0.8) }),
  white: S({ color: 0xc8c6c0, roughness: 0.6, scan: 'cast-stone', ...baked(0.8) }),
  canvas: S({ color: 0xb8b0a0, roughness: 0.9, scan: 'fabric', ...NOBAKE }, 0.3),
  timber: S({ color: 0x7e6450, roughness: 0.7, scan: 'timber', ...NOBAKE }),
};
