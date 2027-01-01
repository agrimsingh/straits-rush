import { surface, PRESETS, type BakeSurface, type ScanId, type SurfaceSpec } from '../_kit/kit';
import { K, uber } from './shader';

const NONE = { color: 0, intensity: 0 };
const cu = (kind: number, color: number, spec: SurfaceSpec = {}) => surface({ color, roughness: 0.5, metalness: 0, bake: { density: 0 }, ...spec, pattern: 'plain', shift: kind, uber });

interface Suite { size: [number, number]; panes: [number, number]; frame?: number; depth?: number; lit?: number; amb?: number; light?: number; light2?: number; gain?: number; day?: number; reflect?: number; cafe?: boolean }
const suite = (color: number, o: Suite) => cu(K.suite, color, {
  cell: o.size, fill: o.panes, color2: o.frame ?? 0x4a4e52, relief: o.depth ?? 6, reflect: o.reflect ?? 0.6,
  glow: { mode: 'windows', base: o.cafe ? 1 : 0, lit: o.lit ?? 0.6, floor: o.amb ?? 0.04, color: o.light ?? 0xff9a48, color2: o.light2 ?? 0xffc890, intensity: o.gain ?? 1, day: o.day ?? 0.04 },
});
const hall = (color: number, gain: number, o: Partial<SurfaceSpec> & { day?: number } = {}) => {
  const { day = 0.06, ...rest } = o;
  return cu(K.hall, color, { cell: [2.75, 3], color2: 0x6a6e70, relief: 12, glow: { color: 0xff9c50, intensity: gain, day }, ...rest });
};
/** Weathered cladding lit at night by `light`, scaled by per-vertex glow. */
const clad = (color: number, light: number, gain: number, o: { cell?: [number, number]; joints?: number; rough?: number; metal?: number; scan?: ScanId; lit?: number } = {}) =>
  cu(K.clad, color, { cell: o.cell ?? [3, 1.5], fill: [o.joints ?? 0.6, 0], roughness: o.rough ?? 0.6, metalness: o.metal ?? 0, glow: { color: light, intensity: gain },
    ...(o.scan ? { scan: o.scan, scanStrength: 0.6, scanMacro: 0.6 } : {}),
    bake: o.lit ? { density: o.lit, keep: 0.6, emit: NONE } : { density: 0, emit: NONE } });
const wash = (color: number, intensity: number, reach = 1e4) => ({ mode: 'flood' as const, color, intensity, reach });

export const M = {
  west: cu(K.west, 0x4e5860),
  westFar: cu(K.west, 0x4e5860, { params: [1] }),
  westBare: cu(K.west, 0x4e5860, { params: [2] }),
  eastGlass: cu(K.eastNear, 0x6a6e70),
  eastFar: cu(K.east, 0x6a6e70),
  eastMid: cu(K.east, 0x6a6e70, { params: [1] }),
  core: cu(K.west, 0x4a5762),
  finArm: surface({ color: 0x2e3236, roughness: 0.5, metalness: 0.5 }),
  hull: cu(K.hull, 0xc2bdb4, { cell: [50, 1], scan: 'metal-painted', scanStrength: 0.5, scanMacro: 0.4 }),
  end: cu(K.end, 0xd4d6d6, { scan: 'cast-stone', scanStrength: 0.35, scanMacro: 0.4 }),

  finGlass: cu(K.fin, 0x5c6872, { roughness: 0.1, metalness: 0.85, glow: { color: 0x8090b0, intensity: 0.04 }, bake: { density: 0, emit: NONE } }),
  linkBeam: clad(0xa8a8a4, 0xffc890, 0.12, { joints: 0, rough: 0.5 }),
  kerb: clad(0xc4c2ba, 0xc8c8e8, 0.1, { joints: 0.3, cell: [3, 1], rough: 0.55, scan: 'concrete', lit: 0.5 }),
  slab: clad(0xa6a39c, 0x9c9aa8, 0.04, { joints: 0, cell: [11, 3], scan: 'concrete' }),
  party: clad(0x98958f, 0x8c94b0, 0.018, { joints: 0, scan: 'concrete' }),
  concrete: surface({ ...PRESETS.concrete, color: 0xa39e94, scan: 'concrete', bake: { density: 0 } }),
  white: surface({ color: 0xd6d4cc, roughness: 0.55 }),
  finEdge: clad(0x6c7882, 0x8090b0, 0.06, { joints: 0, rough: 0.35, metal: 0.4 }),
  gapBox: clad(0x6a6c6e, 0x8088c0, 0.15, { joints: 0.5, cell: [2, 1] }),
  rim: clad(0xcbc8c0, 0x8c94c8, 0.12, { cell: [3, 1], joints: 0.5, rough: 0.5 }),
  cladding: clad(0xc0beb8, 0xffc890, 0.2, { cell: [2.5, 1.25], joints: 0.6, rough: 0.55, scan: 'render', lit: 0.6 }),
  truss: clad(0x44464a, 0xffa860, 0.12, { joints: 0, rough: 0.5, metal: 0.3 }),
  steelW: surface({ color: 0xc9c8c2, roughness: 0.45, metalness: 0.1, glow: { mode: 'flood', color: 0xc8c8ff, intensity: 0.5, reach: 1000, base: 0 } }),
  strut: clad(0xb0b0ac, 0x7888e0, 0.22, { joints: 0, rough: 0.5 }),
  metal: surface({ color: 0x8e9296, roughness: 0.4, metalness: 0.6, bake: { density: 0 } }),
  dark: surface({ color: 0x3a3c40, roughness: 0.5, metalness: 0.5, bake: { density: 0 } }),
  crown: suite(0x5a6870, { size: [5.5, 4.5], panes: [3, 1], frame: 0x9a9c9a, depth: 7, lit: 0.45, gain: 0.7, amb: 0.04 }),
  slot: suite(0x2c343c, { size: [6, 3], panes: [3, 1], frame: 0x303438, depth: 10, lit: 0.35, gain: 0.7, amb: 0.03 }),
  atrium: surface({ color: 0x62807f, color2: 0x8c9a98, pattern: 'curtain', cell: [3, 3], fill: [0.95, 0.93], reflect: 0.7, glow: { mode: 'emit', color: 0xffb566, intensity: 0.75, day: 0.04 } }),
  tAtrium: hall(0x46545e, 0.6),
  atriumIn: suite(0x4c5054, { size: [5.5, 3], panes: [2, 1], frame: 0x4a4a4a, depth: 5, lit: 0.5, gain: 0.8, amb: 0.12, reflect: 0.3 }),
  atriumRoof: surface({ color: 0x7a878c, color2: 0xb8bab8, pattern: 'curtain', coated: true, variation: 0.15, relief: 0.3, cell: [3, 3], fill: [0.9, 0.9], reflect: 0.5, glow: { mode: 'emit', color: 0xffa860, intensity: 0.14 }, bake: { density: 0 } }),
  plant: surface({ color: 0x6a6e72, color2: 0x22252a, pattern: 'louvres', cell: [6, 0.3], fill: [0.45, 1] }),
  tPlant: surface({ color: 0x3a4046, color2: 0x121417, pattern: 'louvres', cell: [6, 0.3], fill: [0.4, 1], bake: { density: 0 } }),

  // deck
  deckWood: surface({ color: 0x8a7562, pattern: 'planks', cell: [3, 0.2] }),
  tDeckWood: surface({ color: 0x8a7562, pattern: 'planks', cell: [3, 0.2], glow: wash(0xffcf98, 0.1), scan: 'timber', bake: { density: 0.3, keep: 0.6 } }),
  deckStone: surface({ color: 0xa8a39a, pattern: 'tiles', cell: [1.2, 0.6], roughness: 0.6 }),
  tDeckStone: surface({ color: 0xa8a39a, pattern: 'tiles', cell: [1.2, 0.6], roughness: 0.6, glow: wash(0xffcf98, 0.08), scan: 'granite', bake: { density: 0.3, keep: 0.6 } }),
  strip: cu(K.deck, 0x84725f, { color2: 0xa29c92, scan: 'timber', scanStrength: 0.7, bake: { density: 0.35, keep: 0.6 } }),
  pool: surface({ color: 0x2f8a94, pattern: 'water', cell: [1.5, 1.5], reflect: 0.35, glow: { mode: 'emit', color: 0x2cb8d8, intensity: 0.5 }, bake: { density: 0 } }),
  poolEdge: surface({ color: 0x3c4a4c, roughness: 0.4, bake: { density: 0 } }),
  solar: surface({ color: 0x1e2a40, color2: 0x8a8e94, pattern: 'curtain', coated: true, cell: [1.7, 1.1], fill: [0.95, 0.93], reflect: 0.4, variation: 0.1, bake: { density: 0 } }),
  roofGrey: surface({ color: 0xa8a6a0, pattern: 'concrete', cell: [3, 3], scan: 'membrane', bake: { density: 0 } }),
  coreBox: clad(0xb4b5b4, 0xa0a8e0, 0.16, { cell: [2.5, 1.6], joints: 0.7, rough: 0.45, metal: 0.15, scan: 'concrete', lit: 0.6 }),
  cafe: suite(0x3a464c, { size: [6, 4], panes: [3, 1], frame: 0x3e3a36, depth: 6, lit: 1, gain: 0.8, day: 0.1, reflect: 0.45, cafe: true }),
  timber: surface({ color: 0x7c5a40, pattern: 'planks', cell: [2.5, 0.14], glow: wash(0xffc890, 0.15), scan: 'timber', bake: { density: 0, opacity: 0.5 } }),
  cushion: surface({ color: 0xd8d2c4, roughness: 0.85, glow: wash(0xffc890, 0.12), scan: 'fabric', bake: { density: 0 } }),
  leaf: surface({ color: 0x3f5a30, pattern: 'foliage', cell: [0.8, 0.8], glow: wash(0xffc880, 0.25), bake: { density: 0 } }),
  lawn: surface({ color: 0x4a642e, pattern: 'foliage', cell: [0.4, 0.4], relief: 0.6, glow: wash(0xffc880, 0.15), bake: { density: 0 } }),
  blossom: surface({ color: 0x8a4a68, pattern: 'foliage', cell: [0.25, 0.25], bake: { density: 0 } }),
  flowers: surface({ color: 0x56603e, pattern: 'foliage', cell: [0.25, 0.25], bake: { density: 0 } }),
  led: surface({ color: 0x6a645c, glow: { mode: 'emit', color: 0xffcf90, intensity: 3 } }),
  tLed: surface({ color: 0x6a645c, glow: { mode: 'emit', color: 0xffb870, intensity: 2 }, bake: { density: 0 } }),
  ledBlue: surface({ color: 0x707478, glow: { mode: 'emit', color: 0x3a5cff, intensity: 3 } }),
  ledCool: surface({ color: 0x5a5e62, glow: { mode: 'emit', color: 0x9fd8ff, intensity: 1.8, day: 0.1 }, bake: { density: 0 } }),
  umbrella: surface({ color: 0xc8c0b0, roughness: 0.8 }),
  red: surface({ color: 0xb02a28, roughness: 0.7, glow: wash(0xff6040, 0.15), bake: { density: 0 } }),
  rail: surface({ color: 0x9fb4b8, roughness: 0.05, metalness: 0.3, opacity: 0.2, variation: 0 }),

  soffit: surface({ color: 0xa9a7a0, pattern: 'panels', cell: [1.5, 4], roughness: 0.6, glow: { mode: 'flood', color: 0xffd8a0, intensity: 0.6, reach: 1e5 } }),
  tSoffit: surface({ color: 0xb4b0a8, pattern: 'panels', cell: [1.5, 4], roughness: 0.6, glow: wash(0xffd8a0, 0.45), scan: 'render', bake: { density: 0.5, keep: 0.7 } }),
  stone: surface({ color: 0xb8ae9c, pattern: 'stone', cell: [1.5, 0.75], glow: { mode: 'flood', color: 0xffc890, intensity: 0.35, reach: 12 }, scan: 'granite', bake: { density: 0, opacity: 0.5 } }),
  beam: surface({ color: 0xc8c8c4, roughness: 0.5, glow: { mode: 'flood', color: 0xffe0c0, intensity: 0.3, reach: 1e4 } }),


  neck: surface({ color: 0x6f8a84, color2: 0x9aa4a2, pattern: 'curtain', cell: [1.5, 3], fill: [0.94, 0.9], glow: { mode: 'emit', color: 0xffc27a, intensity: 0.5 } }),
  hallRoof: surface({ color: 0xd2d0c8, pattern: 'panels', cell: [6, 1.2], roughness: 0.45, metalness: 0.15, variation: 0.12, glow: { mode: 'flood', color: 0x1838ff, intensity: 0.7, reach: 1e5 } }),
  hallApron: surface({ color: 0xcfcdc6, pattern: 'panels', cell: [1.2, 8], roughness: 0.5, variation: 0.1, glow: { mode: 'flood', color: 0x2038ff, intensity: 1.0, reach: 1e5 } }),
  clere: surface({ color: 0x3c4248, color2: 0x5a5e62, pattern: 'curtain', cell: [2.5, 4], fill: [0.9, 0.95], reflect: 0.5, glow: { mode: 'emit', color: 0x3050ff, intensity: 0.8 } }),
  canopy: surface({ color: 0xcfcfca, pattern: 'panels', cell: [1.5, 6], roughness: 0.4, metalness: 0.2, variation: 0.12, glow: { mode: 'flood', color: 0xffdcb0, intensity: 0.12, reach: 1e5 } }),
  shopGlass: surface({ color: 0x56706e, color2: 0x9a9a96, pattern: 'curtain', cell: [3, 5], fill: [0.96, 0.92], reflect: 0.65, glow: { mode: 'windows', lit: 0.8, cluster: 6, color: 0xffc88a, intensity: 0.9, day: 0.06 } }),
  shopInner: surface({ color: 0x9a8670, color2: 0x4a4038, pattern: 'windows', cell: [8, 5], fill: [0.8, 0.6], glow: { mode: 'emit', color: 0xffc890, intensity: 1.2, day: 0.3 } }),
  seeGlass: surface({ color: 0x6a8284, roughness: 0.05, metalness: 0.5, opacity: 0.45, variation: 0 }),
  hallWall: surface({ color: 0xbab6ac, pattern: 'panels', cell: [3, 1.5], roughness: 0.6, glow: { mode: 'flood', color: 0xffd8b0, intensity: 0.25, reach: 20 } }),
  vault: surface({ color: 0x93a0a0, color2: 0xcccac4, pattern: 'curtain', cell: [3, 3], fill: [0.9, 0.9], reflect: 0.6, glow: { mode: 'emit', color: 0xffd09a, intensity: 0.8 } }),
  planter: surface({ color: 0x47602a, pattern: 'foliage', cell: [1, 1] }),
  plaza: surface({ color: 0x8c7a68, pattern: 'planks', cell: [3, 0.2] }),
  steps: surface({ color: 0xa29c92, pattern: 'stone', cell: [3, 1.5] }),
  crystal: surface({ color: 0x6a7a78, color2: 0x8c9490, pattern: 'trigrid', cell: [2.5, 2.5], fill: [0.92, 0.92], reflect: 0.75, glow: { mode: 'emit', color: 0xffcf90, intensity: 0.7, day: 0.03 } }),
  dome: surface({ color: 0x56626c, color2: 0x2c3034, pattern: 'curtain', cell: [2.2, 1.4], fill: [0.97, 0.9], reflect: 0.9, glow: { mode: 'emit', color: 0xffe6c8, intensity: 0.3 } }),
  plantWall: surface({ color: 0x8e9296, color2: 0x40444a, pattern: 'louvres', cell: [8, 0.4], fill: [0.6, 1] }),
  fan: surface({ color: 0x3c4044, roughness: 0.7 }),
  bronze: surface({ color: 0x8c7150, roughness: 0.4, metalness: 0.6, glow: wash(0xffc080, 0.15), bake: { density: 0 } }),
  portal: surface({ color: 0xd8d7d2, pattern: 'panels', cell: [4.5, 3], roughness: 0.5, variation: 0.08, relief: 0.2, glow: { mode: 'flood', color: 0xd6dcff, intensity: 0.2, base: 0, reach: 16, floor: 0.45 } }),
  curb: surface({ color: 0xb5b3ac, roughness: 0.8, scan: 'concrete', bake: { density: 0.4 } }),
  brace: surface({ color: 0xcfd0ce, roughness: 0.45, glow: wash(0xffd8b0, 0.08), scan: 'metal-painted', bake: { density: 0 } }),
};

// Modelled near-view surfaces at the tower feet and in the lobbies.
const PAT = { plain: 0, panel: 1, slat: 2, slab: 3, onyx: 4, louvre: 5, leaf: 6, art: 7, coffer: 8 };
interface Skin { pat?: keyof typeof PAT; cell?: [number, number]; rough?: number; metal?: number; scan?: ScanId; gain?: number; light?: number; bake?: BakeSurface }
const FINE: BakeSurface = { density: 0, opacity: 0, emit: NONE };
const skin = (kind: number, color: number, k: number, o: Skin) => cu(kind, color, {
  roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, scan: o.scan, scanStrength: 0.7, scanMacro: 0.6, wet: kind === K.inside ? 0 : 1,
  glow: { color: o.light ?? 0xffc088, intensity: kind === K.inside ? 1 : 0.07 },
  params: [PAT[o.pat ?? 'plain'], o.gain ?? 1, k, o.cell?.[0] ?? 1, o.cell?.[1] ?? 1],
  bake: { keep: 0.35, emit: NONE, ...o.bake },
});
const ext = (color: number, o: Skin & { weather?: number } = {}) => skin(K.ext, color, o.weather ?? 0.5, o);
const inside = (color: number, o: Skin & { day?: number } = {}) => skin(K.inside, color, o.day ?? 0.6, { light: 0xffd6ac, ...o, bake: o.bake ?? FINE });
const lamp = (glow: number, k: number, day = 0) => cu(K.lamp, 0xcfc6b4, { glow: { color: glow, intensity: k }, params: [0, 0, day], bake: FINE });

export const N = {
  pier: ext(0xcccdcc, { pat: 'panel', cell: [1.5, 1.5], scan: 'cast-stone', rough: 0.65 }),
  plinth: ext(0x8d8880, { pat: 'slab', cell: [1.2, 0.6], scan: 'granite', rough: 0.55, weather: 0.8 }),
  concrete: ext(0xa8a399, { scan: 'concrete', rough: 0.85, weather: 0.8 }),
  pave: ext(0x9c968c, { scan: 'paving', rough: 0.72, weather: 0.6, gain: 1.3, bake: { density: 0.6 } }),
  paveDark: ext(0x6e6a64, { scan: 'paving', rough: 0.65, gain: 1.3, bake: { density: 0.6 } }),
  fascia: ext(0xc4c2bc, { pat: 'panel', cell: [2.77, 3], scan: 'metal-painted', rough: 0.55, metal: 0.15, weather: 0.4 }),
  coffer: ext(0xb8b3aa, { pat: 'coffer', cell: [2.5, 2.5], scan: 'metal-painted', weather: 0.1, gain: 1.2, bake: { density: 0.4 } }),
  ceiling: ext(0xb8b3aa, { pat: 'panel', cell: [1.4, 1.4], scan: 'render', weather: 0.1, gain: 0.6 }),
  soffit: ext(0xc0bdb6, { pat: 'panel', cell: [2, 4], scan: 'metal-painted', rough: 0.55, weather: 0.15, gain: 0.6, bake: { density: 0.4 } }),
  bench: ext(0x7c5a40, { scan: 'timber', rough: 0.6, weather: 0.2, gain: 1.3, bake: { density: 0, opacity: 0.6 } }),
  steel: ext(0x9a9ea2, { scan: 'metal-brushed', rough: 0.42, metal: 0.6, weather: 0.1, gain: 1.2, bake: FINE }),
  column: ext(0xc4c4c0, { scan: 'metal-painted', rough: 0.45, metal: 0.15, weather: 0.2, bake: { density: 0.8 } }),
  frame: ext(0x3c4044, { rough: 0.45, metal: 0.4, weather: 0, gain: 1.5, light: 0xffc090, bake: FINE }),
  transom: ext(0x56606a, { rough: 0.4, metal: 0.45, weather: 0, gain: 0.35, light: 0x8090b0, bake: FINE }),
  bronze: ext(0x6e5e4a, { rough: 0.38, metal: 0.6, weather: 0, gain: 1.5, bake: FINE }),
  soil: ext(0x3c3428, { pat: 'leaf', rough: 0.95, gain: 0.6, bake: { density: 0 } }),
  clear: surface({ color: 0x6f7f84, roughness: 0.06, metalness: 0.6, opacity: 0.22, variation: 0, grime: 0 }),
  balustrade: surface({ color: 0x9fb4b8, roughness: 0.05, metalness: 0.3, opacity: 0.22, variation: 0 }),
  downlight: lamp(0xffc080, 3),
  pendant: lamp(0xffc080, 2.6, 0.3),
  globe: lamp(0xfff0dc, 2.2, 0.35),
  // Lobby interior.
  floor: inside(0xcfc4b0, { pat: 'slab', cell: [1.2, 1.2], rough: 0.3, scan: 'granite', bake: { density: 0.5, keep: 0.7 } }),
  wall: inside(0xd8d2c6, { scan: 'render', bake: { density: 0.5, keep: 0.7 } }),
  gallery: inside(0xdcd8d0, { scan: 'render', gain: 1.1, bake: { density: 0.5, keep: 0.7 } }),
  ceil: inside(0xd6d0c4, { pat: 'panel', cell: [2.4, 2.4], gain: 0.8, bake: { density: 0.4, keep: 0.7 } }),
  wood: inside(0x8a6a50, { pat: 'slat', cell: [0.2, 4], scan: 'timber', rough: 0.55, gain: 1.0, bake: { density: 0.5, keep: 0.7 } }),
  joinery: inside(0x6e4a30, { scan: 'timber', rough: 0.5, gain: 1.3 }),
  counter: inside(0x2e2a28, { rough: 0.35, gain: 1.5 }),
  marble: inside(0xd8d2c8, { rough: 0.3 }),
  onyx: inside(0xd8a868, { pat: 'onyx', cell: [1.2, 2.4], rough: 0.3, gain: 2.2 }),
  goods: inside(0xffffff, { rough: 0.5, gain: 1.3 }),
  darkWood: inside(0x4a3426, { pat: 'slat', cell: [0.14, 4], scan: 'timber', rough: 0.55, gain: 1.6, bake: { density: 0.5, keep: 0.7 } }),
  sofa: inside(0x34302e, { scan: 'fabric', rough: 0.9, gain: 1.3 }),
  sofaLight: inside(0xb8a890, { scan: 'fabric', rough: 0.9 }),
  rug: inside(0x5a4a40, { scan: 'fabric', rough: 0.95 }),
  brass: inside(0xb08a48, { rough: 0.35, metal: 0.6, gain: 1.5 }),
  green: inside(0x3e5a2a, { pat: 'leaf', rough: 0.9, gain: 1.2 }),
  pot: inside(0x8a7a64, { rough: 0.6 }),
  // Stand-in glazing for the lobbies at a distance.
  lobbyFar: suite(0x46545c, { size: [11.09, 9], panes: [6, 3], frame: 0x8a8c8c, depth: 9, lit: 1, gain: 0.45, day: 0.06, reflect: 0.5, cafe: true }),
};
