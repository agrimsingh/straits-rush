import type { SurfaceSpec } from '../_kit/kit';
import { clad, clear, curtain, homes, lamp, lattice, louvres, pave, room, soffitM, soil, surf } from './facade';
import { OF, R, RF } from './layout';

export const CW = 1.5, BAY = 5.4;
const trim: SurfaceSpec = { scan: 'metal-painted', scanStrength: 0.3, scanMacro: 0.4, bake: false };

const metal: SurfaceSpec = { scan: 'metal-painted', scanStrength: 0.35, scanMacro: 0.5 };

const office = { glass: 0x3a4a60, frame: 0x5c6068, reflect: 0.8, lit: 0.24, zone: 5, panes: 2, glow: 0.45, warm: 0xffc080, cool: 0xffdcb0 };
const lobby = { glass: 0x3a4656, frame: 0x3c3e42, reflect: 0.72, always: true, lit: 1, depth: 10, spandrel: 0.12, glow: 0.45, day: 0.02, warm: 0xffc080, cool: 0xffdcb0, zone: 6, panes: 4, spill: 0.5 };
const home = { glass: 0x2a3648, bronze: 0x4a4644, cell: [BAY, RF] as const, reflect: 0.7, lit: 0.2, glow: 0.45 };

export const M = {
  // ---- glazing
  shaded: curtain({ ...office, spandrel: 0.22, ledge: 0.8, mullion: 0.03, seed: 11 }),
  plainGlass: curtain({ ...office, glass: 0x36465c, spandrel: 0.2, mullion: 0.04, major: 6, seed: 23 }),
  innerGlass: curtain({ ...office, glass: 0x42546a, frame: 0x4a525c, spandrel: 0.14, mullion: 0.03, reflect: 0.88, seed: 31, wobble: 0.7 }),
  coreGlass: curtain({ ...office, glass: 0x54709a, frame: 0x6a7a8c, spandrel: 0.06, mullion: 0.03, reflect: 0.9, lit: 0.06, zone: 2, panes: 1, glow: 0.5, seed: 37 }),
  bridgeGlass: curtain({ ...office, spandrel: 0.16, lit: 0.6, zone: 6, seed: 41, glow: 0.65 }),
  lobbyGlass: curtain({ ...lobby, ledge: 0.6, always: false, lit: 0.42, zone: 4, panes: 2, cell: [2, OF], spandrel: 0.18, glow: 0.55, seed: 7, spill: 0.3 }),
  groundGlass: curtain({ ...lobby, cell: [2, OF], spandrel: 0.16, seed: 9 }),
  deckGlass: curtain({ ...lobby, cell: [2, 4.5], spandrel: 0.1, glow: 0.6, seed: 15 }),
  homeLobby: curtain({ ...lobby, ledge: 0.6, glass: 0x34425a, reflect: 0.8, always: false, lit: 0.4, zone: 4, panes: 2, cell: [2, R.base / 3], spandrel: 0.15, glow: 0.55, seed: 13, spill: 0.3 }),
  homeGround: curtain({ ...lobby, cell: [2, R.base / 3], spandrel: 0.12, glow: 0.5, seed: 17 }),
  homeFront: homes({ ...home, seed: 5 }),
  homePainted: homes({ ...home, painted: true, boxes: 0.65, seed: 5 }),
  homeInner: homes({ ...home, glass: 0x3a4858, seed: 8 }),
  homeInnerFar: homes({ ...home, glass: 0x3a4858, painted: true, boxes: 0.5, seed: 8 }),
  crownLattice: lattice(0x8c9aa4, 0x4a5c6a, 3),
  clear: clear(0x8c9ca4, 0.1, 0.2),
  clearUp: clear(0x7c8c98, 0.16, 0.36),
  railGlass: clear(0x84949c, 0.08, 0.16),

  // ---- metalwork
  shade: clad({ color: 0x76767a, metalness: 0.7, roughness: 0.32, scan: 'metal-brushed', scanScale: 3, scanStrength: 0.6, bake: { density: 0.2, light: 0.8 } }, { wear: 0.4, panel: 3 }),
  shadeUnder: clad({ color: 0x55565a, metalness: 0.3, roughness: 0.58, ...metal, bake: { density: 0.2 } }, { wear: 0.3, slat: 0.3 }),
  spandrel: clad({ color: 0x3e464c, metalness: 0.55, roughness: 0.22, bake: false }, { wear: 0.15, panel: 1.5, fb: 0.05 }),
  mullion: clad({ color: 0x4c4e52, metalness: 0.65, roughness: 0.3, ...trim }, { wear: 0.3 }),
  darkM: clad({ color: 0x3a3c3e, metalness: 0.35, roughness: 0.5, ...trim }, { wear: 0.3 }),
  steel: clad({ color: 0xa8aaa8, metalness: 0.8, roughness: 0.3, scan: 'metal-brushed', bake: false }, { wear: 0.2 }),
  darkClad: clad({ color: 0x3a3d42, pattern: 'panels', cell: [1.5, 2.4], metalness: 0.45, roughness: 0.4, variation: 0.15, ...metal, bake: { density: 0.5 } }, { wear: 0.3 }),
  cladTile: clad({ color: 0x34373c, metalness: 0.55, roughness: 0.34, ...metal, bake: { density: 0.6 } }, { wear: 0.25, panel: 1.5 }),
  bronzeClad: clad({ color: 0x5e4c42, pattern: 'panels', cell: [1.2, 2.4], metalness: 0.5, roughness: 0.4, variation: 0.14, scan: 'metal-brushed', scanScale: 3, scanStrength: 0.35, scanMacro: 0.5, bake: { density: 0.5 } }, { wear: 0.3 }),
  paleClad: clad({ color: 0x8e8a84, pattern: 'panels', cell: [1.5, 2.4], metalness: 0.3, roughness: 0.45, variation: 0.15, ...metal, bake: { density: 0.4 } }, { wear: 0.35 }),
  frame: clad({ color: 0x544c46, metalness: 0.55, roughness: 0.36, scan: 'metal-brushed', scanScale: 3, scanStrength: 0.5, scanMacro: 0.6, bake: { density: 0.25 } }, { wear: 0.45, panel: 2.7 }),
  frameDark: clad({ color: 0x3c3a3a, metalness: 0.25, roughness: 0.55, ...metal, bake: { density: 0.25 } }, { wear: 0.3 }),
  paleSlab: clad({ color: 0x62666c, roughness: 0.78, scan: 'concrete', scanStrength: 0.8, bake: { density: 0.2 } }, { wear: 0.5 }),
  ribbon: clad({ color: 0x48403a, metalness: 0.45, roughness: 0.45, ...metal, bake: { density: 0.15 } }, { wear: 0.4, fb: 0.12 }),
  rib: clad({ color: 0x38363a, metalness: 0.5, roughness: 0.42, ...trim }, { wear: 0.3, fb: 0.12 }),
  crownM: clad({ color: 0x9aa4aa, metalness: 0.6, roughness: 0.4, bake: false }, { wear: 0.3, fb: 0 }),
  column: clad({ color: 0x8a8e94, roughness: 0.34, metalness: 0.45, wet: 0.3, scan: 'metal-brushed', scanScale: 2, scanStrength: 0.5, scanMacro: 0.6, bake: { density: 1, light: 0.8 } }, { wear: 0.4, joint: 2.4, panel: 1.5, fb: 0.15 }),
  homeColumn: clad({ color: 0x7c7e80, roughness: 0.85, scan: 'concrete', scanStrength: 1.0, bake: { density: 1, light: 0.8 } }, { wear: 0.6, joint: 3.6, fb: 0.2 }),
  blade: clad({ color: 0x44454a, metalness: 0.7, roughness: 0.3, ...metal, bake: { density: 0.2 } }, { wear: 0.3 }),
  canopy: clad({ color: 0x666a70, metalness: 0.6, roughness: 0.34, ...metal, bake: { density: 0.5 } }, { wear: 0.3, panel: 2.4 }),
  mastClad: clad({ color: 0x3e3834, metalness: 0.5, roughness: 0.42, ...metal, bake: { density: 0.3 } }, { wear: 0.3, slat: 0.4 }),
  flute: clad({ color: 0x6a564a, metalness: 0.5, roughness: 0.42, ...trim }, { wear: 0.3 }),
  beam: clad({ color: 0x5a5c60, metalness: 0.2, roughness: 0.6, ...metal, bake: { density: 0.4 } }, { wear: 0.4, panel: 3 }),
  soffit: soffitM(0x66686c, 3),
  soffitHi: soffitM(0x6e6e70, 4.5, { bake: { density: 0.4 } }),
  roof: clad({ color: 0x6e6e6c, roughness: 0.85, scan: 'membrane', scanMacro: 1.5, bake: { density: 0.15 } }, { wear: 0.6, fb: 0 }),
  plant: louvres(0x7a8084, 0x3a3e42, { pitch: 0.4, cover: 0.55, metal: 0.5 }),
  screen: louvres(0x55524f, 0x34404e, { pitch: 1.2, len: 9, cover: 0.35, metal: 0.5, vary: 0.15, glow: 0.6, storey: OF, lit: 0.25, seed: 6 }),
  homeScreen: louvres(0x5a5550, 0x34404c, { pitch: 0.9, len: 8, cover: 0.4, metal: 0.45, vary: 0.15, glow: 0.5, storey: RF, lit: 0.25, seed: 4 }),

  // ---- ground
  paving: pave(0x7a7874, 0x52514e, [1.2, 0.6], { bake: { density: 0.6 } }, 9.6, 1),
  road: pave(0x6c6a66, 0x807c74, [0.9, 0.45], { roughness: 0.7, scan: 'granite', scanScale: 1.2, bake: { density: 1 } }, 12, 0),
  roadEdge: pave(0x4e4d4b, 0x4e4d4b, [0.9, 0.45], { roughness: 0.6, bake: { density: 1 } }),
  walk: pave(0x86827a, 0x5e5a54, [1.8, 0.9], { roughness: 0.45, bake: { density: 0.9 } }, 0, 0, 0),
  forecourt: pave(0x5e5c58, 0x8a867e, [1.5, 0.75], { roughness: 0.32, scan: 'granite', bake: { density: 1.2 } }, 6, 0, 0),
  setts: clad({ color: 0x86827a, roughness: 0.7, scan: 'paving', scanMacro: 1.4, bake: { density: 0.8 } }, { wear: 0.5 }),
  stone: clad({ color: 0x8e8a82, pattern: 'stone', cell: [1.5, 0.5], roughness: 0.65, variation: 0.25, scan: 'granite' }, { wear: 0.7, fb: 0.15 }),
  wallStone: clad({ color: 0x7c7a76, roughness: 0.7, scan: 'cast-stone', scanStrength: 1.2 }, { wear: 0.7, joint: 0.6, fb: 0.15 }),
  coping: clad({ color: 0x8e8c86, roughness: 0.55, scan: 'cast-stone', bake: { density: 0.8 } }, { wear: 0.5, fb: 0.15 }),
  plinth: clad({ color: 0x3c3d3e, roughness: 0.28, pattern: 'panels', cell: [1.5, 0.6], variation: 0.1, scan: 'granite', scanStrength: 0.7 }, { wear: 0.3, fb: 0.15 }),
  kerb: clad({ color: 0x8a8884, roughness: 0.75, scan: 'concrete' }, { wear: 0.7, fb: 0.15 }),
  soil: soil(0x34441f, 0x2e3a1e),
  hedge: surf({ color: 0x3e5428, pattern: 'foliage', cell: [0.3, 0.3], roughness: 0.9, bake: { density: 0.2 } }),
  deckWood: clad({ color: 0x8a7058, pattern: 'planks', roughness: 0.7, scan: 'timber', bake: { density: 0.6 } }, { wear: 0.5 }),
  wood: clad({ color: 0x7e5c40, roughness: 0.6, scan: 'timber', bake: { density: 0.8 } }, { wear: 0.4, fb: 0.2 }),
  pool: surf({ color: 0x3a7c8a, pattern: 'water', glow: { mode: 'emit', color: 0x50b0c8, intensity: 0.2 }, bake: false }),
  lamp: lamp(0xffcc94, 3),
  lampSoft: lamp(0xffc488, 0.8),

  // ---- interiors
  inFloor: room(0xb0a898, { scan: 'granite', roughness: 0.25, pattern: 'tiles', cell: [1.2, 1.2], variation: 0.15, relief: 0.2 }),
  inWoodFloor: room(0x8a6a4c, { scan: 'timber', roughness: 0.5 }),
  inCeil: room(0x948e86, { scan: 'render', roughness: 0.8 }, 0.9),
  inSlat: room(0x8a6a4c, { scan: 'timber', pattern: 'planks', cell: [4, 0.2] }, 1),
  inWall: room(0x9c9488, { scan: 'cast-stone', pattern: 'panels', cell: [1.2, 2.4], variation: 0.15 }),
  inFeature: room(0x8a6444, { scan: 'timber', pattern: 'fins', cell: [0.25, 4], fill: [0.7, 1], relief: 0.6 }, 1.3),
  inStone: room(0x6e6a64, { scan: 'granite', roughness: 0.35 }, 1.1),
  inWalls: [0xa89478, 0x7a6a5a, 0x6a7468, 0xb0a89a].map((c, i) => room(c, { scan: i === 1 ? 'timber' : 'render' })),
  inWood: room(0x6e4e36, { scan: 'timber' }),
  inDark: room(0x2c2c2c, { roughness: 0.5 }),
  inTop: room(0xd0cabe, { scan: 'granite', roughness: 0.3 }),
  inSeat: [0x7a4a36, 0x4a5e58, 0x9a8460, 0x55555c].map((c) => room(c, { scan: 'fabric', roughness: 0.9 })),
  inLeaf: room(0x4a6a30, { pattern: 'foliage', cell: [0.25, 0.25], roughness: 0.9 }),
  inCarpet: room(0x5a5c5e, { scan: 'fabric', roughness: 0.95 }),
  inLamp: lamp(0xffc890, 2.8, 0.4),
  inCove: lamp(0xffbe78, 1.2, 0.4),
  inScreen: lamp(0xb8c8e0, 0.5, 0.6),
};
