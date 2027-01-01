import { surface, type BakeSurface, type Glow, type ScanId, type SurfaceSpec } from '../_kit/kit';
import { flyerGlass, flyerUber, ROLE } from './look';

export const BLUE = 0x3448ff;
export const WARM = 0xffd2a0;

const plain = (s: SurfaceSpec) => surface({ ...s, uber: flyerUber });
const fx = (role: keyof typeof ROLE, s: SurfaceSpec, color = WARM, intensity = 1, g: Glow = {}) =>
  surface({ grime: 0.1, ...s, shift: ROLE[role], glow: { mode: 'emit', color, intensity, ...g }, uber: flyerUber });

const STEEL = 0xd4cfc4, CREAM = 0xcdc5b4;
const panel = { pattern: 'panels', cell: [2.4, 1.2], roughness: 0.6, variation: 0.12, grime: 0.1 } as const;
const NONE = { color: 0, intensity: 0 };
/** Baked surface: `keep` of the hand-shaped light survives under the bake. */
const bk = (scan: ScanId | undefined, keep = 0.3, more: BakeSurface = {}, strength = 1): SurfaceSpec =>
  ({ ...(scan ? { scan, scanStrength: strength } : {}), bake: { keep, emit: NONE, ...more } });
const thin: BakeSurface = { density: 0, opacity: 0 };
const small: BakeSurface = { density: 0 };
const solid = (color: number, scan: ScanId | undefined, k = 0.3, s: SurfaceSpec = {}, more: BakeSurface = {}) => fx('wash', { color, roughness: 0.6, ...bk(scan, 0.3, more), ...s }, WARM, k);
const inside = (color: number, s: SurfaceSpec = {}) => fx('room', { color, roughness: 0.7, wet: 0, variation: 0.15, indoor: 0.7, ambient: 0xffe6cc, ambientIntensity: 0.6, ...bk(undefined, 0.35, { density: 0.6 }), ...s }, WARM, 0.7);

export const M = {
  // Structure.
  steel: fx('wash', { color: STEEL, roughness: 0.45, metalness: 0.1, variation: 0.12, grime: 0.2, scan: 'metal-painted', scanStrength: 0.5, bake: { density: 0, emit: NONE } }, 0xfff0e0, 0.1),
  column: fx('column', { color: STEEL, roughness: 0.45, metalness: 0.1, variation: 0.1, grime: 0.15, scan: 'metal-painted', scanStrength: 0.5, bake: { keep: 1, light: 0.6, density: 0.3, emit: NONE } }, 0xfff1e2, 0.2),
  rim: fx('rim', { color: 0xd4cfc5, roughness: 0.45, metalness: 0.1, variation: 0.1, scan: 'metal-painted', scanStrength: 0.4 }, BLUE, 1.7),
  rimFar: fx('wash', { color: 0xc8c6c0, roughness: 0.5 }, BLUE, 2.4),
  dark: plain({ color: 0x2e2d2c, roughness: 0.6, metalness: 0.3, glow: { mode: 'emit', color: BLUE, intensity: 0.2 }, bake: { density: 0, emit: NONE } }),
  galv: plain({ color: 0x8c8e8e, roughness: 0.45, metalness: 0.6, glow: { mode: 'flood', color: 0x8090ff, intensity: 0.2, reach: 200, floor: 1 }, bake: thin }),
  // Cabin
  cabin: fx('cabin', { color: 0xa8a6a2, color2: 0x3a7080, variation: 0 }, 0x9cb8ff, 3, { lit: 0.45 }),
  cabShell: fx('cabin', { color: 0xa8a6a2, color2: 0x3a7080, variation: 0, params: [1] }, 0x9cb8ff, 3, { lit: 0.45 }),
  cabBand: fx('cabin', { color: 0xa8a6a2, color2: 0x3a7080, variation: 0, params: [2] }, 0x9cb8ff, 3, { lit: 0.45 }),
  cabIn: fx('cabIn', { color: 0xd8d8d4, roughness: 0.6, variation: 0.1, wet: 0 }, 0xffe0c0, 0.35),
  cabGlass: surface({ color: 0x2f7484, roughness: 0.05, metalness: 0.5, opacity: 0.55, variation: 0, uber: flyerGlass, params: [1] }),
  ring: fx('ring', { color: 0xb4b4b0, metalness: 0.7, roughness: 0.35 }),
  cabFar: plain({ color: 0x3c4a52, roughness: 0.3, metalness: 0.3, glow: { mode: 'emit', color: 0x9aa8e0, intensity: 0.3 } }),
  cabFarLed: plain({ color: 0x2a3550, roughness: 0.4, glow: { mode: 'emit', color: 0xa0bcff, intensity: 3.5 } }),
  // Terminal shell
  facade: fx('fascia', { color: CREAM, ...panel, scanMacro: 0.4, ...bk('metal-painted', 0.4, {}, 0.4) }, WARM, 0.5),
  wall: fx('wall', { color: 0xc8bfae, ...panel, roughness: 0.7, scanMacro: 0.5, ...bk('render', 0.25, { density: 1.2 }, 0.5) }, WARM, 0.45),
  wallNear: fx('wall', { color: 0xc8bfae, ...panel, roughness: 0.7, params: [1], scanMacro: 0.5, ...bk('render', 0.25, { density: 1.2 }, 0.5) }, WARM, 0.45),
  wrap: fx('wrap', { color: 0xc8bfae, ...panel, roughness: 0.7, variation: 0.1, ...bk('render', 0.4, { density: 1.2 }, 0.4) }, 0xffe6cc, 0.8, { base: 0 }),
  hoard: fx('wrap', { color: 0x3a2848, ...panel, variation: 0.1, ...bk(undefined, 0.6, small) }, 0xffe0c0, 0.9, { base: 1 }),
  pillar: fx('wash', { color: CREAM, roughness: 0.55, variation: 0.12, grime: 0.2, ...bk('cast-stone', 0.3, { density: 1 }, 0.7) }, WARM, 0.45),
  trim: solid(CREAM, 'metal-painted', 0.25, { scanStrength: 0.6 }, small),
  lip: solid(CREAM, 'metal-painted', 0.2, { scanStrength: 0.6 }, { density: 0.6 }),
  soffit: fx('soffit', { color: 0xc2bbae, cell: [4.5, 4], fill: [0, 1.2], roughness: 0.8, wet: 0, ...bk('render', 0.4, { density: 0.8 }, 0.6) }, WARM, 0.6, { reach: 1, base: 0 }),
  hallSoffit: fx('soffit', { color: 0xc8c2b6, cell: [4.5, 3.5], fill: [0, 1.2], roughness: 0.8, wet: 0, ...bk(undefined, 0.8) }, 0xffdcb8, 0.5, { reach: 6, base: 1 }),
  hall: fx('wash', { color: 0xc4bcae, roughness: 0.75, wet: 0, indoor: 0.5, ambient: 0xffe2c0, ambientIntensity: 0.7, scanMacro: 0.3, ...bk('render', 0.35, {}, 0.35) }, 0xffdcb8, 0.4),
  lamp: fx('lamp', { color: 0xd8d0c0, bake: { ...thin, emit: NONE } }, 0xffd8a8, 4),
  lampCool: fx('lamp', { color: 0xc8d0d8, bake: { ...thin, emit: NONE } }, 0xc8dcff, 3),
  lampBlue: fx('lamp', { color: 0x8090c0, bake: { ...thin, emit: NONE } }, BLUE, 3),
  glass: fx('glass', { color: 0x34464c, color2: 0x6c6e6c, reflect: 0.5, seed: 3, variation: 0, bake: { light: 0.15, density: 0.2, emit: NONE } }, 0xffc890, 1.0, { color2: 0xd8e4ff, lit: 0.5, day: 0.04 }),
  lobby: fx('glass', { color: 0x3a4446, color2: 0x55585a, reflect: 0.35, seed: 11, variation: 0, bake: { light: 0.15, density: 0.2, emit: NONE } }, 0xffd0a0, 1.0, { color2: 0xffe8d0, lit: 1, day: 0.2 }),
  clear: surface({ color: 0x3c4c50, roughness: 0.05, metalness: 0.6, opacity: 0.4, variation: 0, uber: flyerGlass, params: [0] }),
  lift: plain({ color: 0x3a4c52, color2: 0x9a9c9c, pattern: 'curtain', coated: true, cell: [1.9, 4], panes: 2, glow: { mode: 'emit', color: 0xffe0c0, intensity: 0.5 }, bake: { light: 0.2, emit: NONE } }),
  louvre: plain({ color: 0xb4aea2, color2: 0x3c3d3e, pattern: 'louvres', cell: [6, 0.25], fill: [0.55, 1], glow: { mode: 'flood', color: WARM, intensity: 0.25, reach: 100, floor: 1 }, bake: { keep: 0.3 } }),
  blade: solid(0xa8a398, 'metal-painted', 0.25, { roughness: 0.45, metalness: 0.4 }, thin),
  frame: solid(0x55585a, undefined, 0.2, { roughness: 0.4, metalness: 0.5 }, thin),
  framePale: solid(0xa9a9a4, undefined, 0.25, { roughness: 0.4, metalness: 0.5 }, thin),
  plinth: solid(0x6e6a64, 'granite', 0.3, {}, small),
  door: solid(0x5c6266, 'metal-painted', 0.3, { roughness: 0.5 }, small),
  screen: solid(0x4a4e52, 'metal-painted', 0.2, { roughness: 0.45, metalness: 0.4 }),
  fin: solid(0x9c9a94, undefined, 0.2, { roughness: 0.45, metalness: 0.5 }, thin),
  // Rooms
  roomWall: inside(0xb4aa98),
  roomCeil: inside(0xb8b2a8),
  roomFloor: inside(0x8a7c6c, { roughness: 0.35, scan: 'granite' }),
  roomWood: inside(0x9a6e4a, { scan: 'timber', bake: { ...thin, emit: NONE } }),
  roomProp: inside(0xd0ccc4, { bake: { ...thin, emit: NONE } }),
  roomDark: inside(0x4a4846, { bake: { ...thin, emit: NONE } }),
  roomLamp: fx('lamp', { color: 0xe8e0d0, params: [0.8], bake: { ...thin, emit: NONE } }, 0xffdcb0, 3),
  // Ground and roofs
  terrace: fx('roof', { color: 0x5a643c, color2: 0x80604e, roughness: 0.9, variation: 0, ...bk(undefined, 0.4, { density: 0.5 }) }, WARM, 0.5, { base: 0 }),
  roofTop: fx('roof', { color: 0x5a643c, color2: 0x7c6a5c, roughness: 0.9, variation: 0, ...bk(undefined, 0.4, { density: 0.4 }) }, WARM, 0.4, { base: 1 }),
  decking: solid(0x8a6650, 'timber', 0.2, { roughness: 0.75 }, { density: 0.7 }),
  stone: solid(0x9a948a, 'paving', 0.2, { roughness: 0.8 }, { density: 0.7 }),
  concrete: solid(0x9a968e, 'concrete', 0.2, { pattern: 'concrete', roughness: 0.85 }, small),
  paving: fx('paving', { color: 0x8e877c, roughness: 0.8, variation: 0.1, ...bk('paving', 0.25, { density: 0.7 }) }, WARM, 0.6),
  forecourt: fx('forecourt', { color: 0x8a847a, roughness: 0.8, variation: 0.1, ...bk('paving', 0.3) }, WARM, 0.6),
  rail: plain({ color: 0x8a8c8e, roughness: 0.4, metalness: 0.6, glow: { mode: 'emit', color: WARM, intensity: 0.05 }, bake: { ...thin, emit: NONE } }),
  edgeDark: solid(0x3e4246, 'metal-painted', 0.15, { pattern: 'panels', cell: [2.4, 2.4], roughness: 0.4, metalness: 0.4 }, small),
  canopy: fx('wash', { color: 0xcfc9bc, pattern: 'panels', cell: [1.5, 1.5], roughness: 0.5, ...bk('fabric', 0.6, small) }, WARM, 0.15),
  timber: solid(0x8c6444, 'timber', 0.25, { roughness: 0.7 }, thin),
  accent: fx('wash', { color: 0x4a5a70, roughness: 0.5, ...bk(undefined, 0.6, small) }, 0xffffff, 0.3),
  // Deck
  grating: fx('wash', { color: 0x8a8c8e, pattern: 'tiles', cell: [1.2, 1.2], relief: 0.2, variation: 0.15, roughness: 0.6, metalness: 0.2, ...bk('concrete', 0.3, { density: 0.8 }, 0.6) }, 0x8090ff, 0.1),
  deckSteel: fx('wash', { color: 0xcccbc4, roughness: 0.5, grime: 0.2, ...bk('metal-painted', 0.45, { density: 0.6 }, 0.6) }, 0x7088ff, 0.1),
  deckBar: fx('wash', { color: 0xcccbc4, roughness: 0.5, grime: 0.2, ...bk('metal-painted', 0.45, small, 0.6) }, 0x7088ff, 0.16),
  stripe: fx('wash', { color: 0x2a5a9a, roughness: 0.5, ...bk(undefined, 0.5, small) }, 0x8090ff, 0.3),
  // Planting
  soil: plain({ color: 0x3a3226, roughness: 1, scan: 'concrete', bake: small }),
  lawn: plain({ color: 0x4c6030, pattern: 'foliage', cell: [0.3, 0.3], relief: 0.5, bake: { density: 0.3 } }),
};
