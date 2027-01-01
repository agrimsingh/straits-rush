// Surfaces for Asia Square. Glazing reuses the curtain-wall program of One Raffles Quay.
import { surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { curtain, lit, louvres, surf } from '../one-raffles-quay/facade';
import { CUBE, SOFFIT, TOWERS } from './plan';

export const PANE = 1.5;
const NONE = { color: 0, intensity: 0 };
const fine = { inherit: true, opacity: 0.4 };
const WARM = 0xffd2a0;

const withBake = (s: Surface, bake: SurfaceSpec['bake']): Surface => surf({ ...s.spec, uber: undefined, bake });
const glass = (o: Parameters<typeof curtain>[0], emit = 0) =>
  withBake(curtain(o), { density: 0.25, light: 0.15, emit: emit ? { color: WARM, intensity: emit } : NONE });
const wash = (s: SurfaceSpec, o: Parameters<typeof lit>[1]) => withBake(lit(s, o), { keep: 0.35, emit: NONE, ...(s.bake || {}) });

const office = { glass: 0x5a6c7e, frame: 0x5c6670, reflect: 0.8, lit: 0.34, zone: 10, panes: 5, glow: 0.95, spandrel: 0.3, mullion: 0.03, warm: 0xffd6a0, cool: 0xe6ecf0, wobble: 0.7 };
const [T1, T2] = TOWERS;
const lobby = { glass: 0x2a3034, frame: 0x222628, reflect: 0.55, always: true, lit: 1, depth: 10, spandrel: 0.06, mullion: 0.025, glow: 0.45, day: 0.02, warm: 0xffc890, cool: 0xffe0b8, zone: 8, panes: 6 };

const inside = (color: number, k = 0.5, s: SurfaceSpec = {}) =>
  withBake(lit({ color, roughness: 0.7, wet: 0, ...s }, { mode: 'wash', at: 5, reach: 4, k, day: 0.05 }), { density: 0.5, keep: 0.8, emit: NONE });

export const M = {
  t1: glass({ ...office, cell: [PANE, T1.floor], seed: 12 }),
  t2: glass({ ...office, glass: 0x5c6c7c, cell: [PANE, T2.floor], seed: 27, zone: 9 }),
  hotel: glass({ ...office, glass: 0x5e6e7e, cell: [PANE, T2.floor], seed: 33, lit: 0.3, zone: 3, panes: 3, spandrel: 0.22, warm: 0xffc888, glow: 0.7 }),
  slot: glass({ ...office, glass: 0x2c343c, frame: 0x2a2f33, cell: [1.25, 4.6], reflect: 0.6, lit: 0.06, zone: 2, panes: 2, seed: 5, glow: 0.5 }),
  reveal: surf({ color: 0x46525e, color2: 0x3a434c, pattern: 'curtain', coated: true, cell: [2.2, 4.6], fill: [0.95, 0.85], reflect: 0.55, variation: 0.1, bake: { density: 0.25, light: 0.15 } }),
  white: surf({ color: 0xc8cbcc, pattern: 'panels', cell: [PANE, 1.6], roughness: 0.38, metalness: 0.15, variation: 0.06, relief: 0.3, grime: 0.05, bake: { inherit: true, light: 0.3 } }),
  grey: surf({ color: 0x8a929a, pattern: 'panels', cell: [PANE, 1.6], roughness: 0.3, metalness: 0.3, variation: 0.1, relief: 0.3, grime: 0.05, bake: { inherit: true, light: 0.3 } }),
  vent: withBake(louvres(0x4a525a, 0x1e2328, { pitch: 0.45, len: 6, cover: 0.5, metal: 0.4, vary: 0.1 }), { density: 0.2, emit: NONE }),
  mullion: surf({ color: 0x5a646c, roughness: 0.35, metalness: 0.6, bake: { inherit: true, opacity: 0 } }),
  roof: surf({ color: 0x77797a, pattern: 'concrete', scan: 'membrane', grime: 0.4, bake: { density: 0.2 } }),
  pv: surf({ color: 0x2c3a50, color2: 0x8a9096, pattern: 'curtain', coated: true, cell: [1.1, 2], fill: [0.94, 0.96], reflect: 0.55, variation: 0.12, bake: { density: 0.2, light: 0.2 } }),
  plant: surf({ color: 0x9a9d9c, pattern: 'panels', cell: [2, 1.5], roughness: 0.5, metalness: 0.3, scan: 'metal-painted', bake: { density: 0.3 } }),
  parapet: surf({ color: 0x8e969c, roughness: 0.4, metalness: 0.4, bake: fine }),

  // base
  // frosted glass: mostly diffuse, with a soft sheen and an even glow from inside at night
  veil: wash({ color: 0x8e989a, pattern: 'panels', cell: [3, 4.333], roughness: 0.3, metalness: 0.15, variation: 0.06, relief: 0.1, grime: 0.04, bake: { density: 0.3, keep: 1, light: 0.5 } },
    { mode: 'wash', at: 5, reach: 9, k: 0.4, color: 0xffe8cc, day: 0.02 }),
  veilPost: wash({ color: 0x9aa4a6, roughness: 0.35, metalness: 0.1, bake: { inherit: true, opacity: 0, keep: 1 } }, { mode: 'wash', at: 5, reach: 9, k: 0.25, color: 0xffe8cc, day: 0.02 }),
  joint: surf({ color: 0x7c8486, roughness: 0.4, metalness: 0.3, bake: { inherit: true, opacity: 0 } }),
  fin: surf({ color: 0xa8acac, roughness: 0.35, metalness: 0.5, scan: 'metal-brushed', scanStrength: 0.4, bake: fine }),
  clad: wash({ color: 0xa9acac, pattern: 'panels', cell: [3, 1.5], roughness: 0.42, metalness: 0.35, variation: 0.1, grime: 0.15, scan: 'metal-painted', scanStrength: 0.5 }, { mode: 'wash', at: SOFFIT, reach: 2.5, k: 0.25 }),
  soffit: wash({ color: 0x6c6e6e, pattern: 'panels', cell: [3, 3], roughness: 0.5, metalness: 0.2, wet: 0, variation: 0.08, relief: 0.3 }, { mode: 'grid', spacing: 4.5, k: 0.6, day: 0.04 }),
  soffitCube: wash({ color: 0x5c5c5a, pattern: 'panels', cell: [5.4, 5.4], roughness: 0.55, metalness: 0.15, wet: 0, variation: 0.06, relief: 0.2, bake: { density: 0.5 } }, { mode: 'wash', at: 0, reach: 1e4, k: 0.1, day: 0.03 }),
  skylight: surf({ color: 0xc4c8ca, roughness: 0.4, glow: { mode: 'emit', color: 0xf0f2f4, intensity: 0.7, day: 0.5 }, bake: { density: 0, emit: { color: 0xffe8d0, intensity: 0.5 } } }),
  well: wash({ color: 0xb4b8ba, roughness: 0.6, wet: 0, bake: { density: 0.3, keep: 1 } }, { mode: 'wash', at: 0, reach: 1e4, k: 0.35, color: 0xf0f2f4, day: 0.3 }),
  lamp: surf({ color: 0xd6ccb8, roughness: 0.4, glow: { mode: 'emit', color: WARM, intensity: 2, day: 0.2 }, bake: { density: 0, opacity: 0, emit: NONE } }),
  lobby: glass({ ...lobby, cell: [2.25, SOFFIT], seed: 7 }, 0.25),
  cubeGlass: glass({ ...lobby, glass: 0x3a403a, frame: 0x4a5050, reflect: 0.5, cell: [2, CUBE.y / 2], spandrel: 0.08, seed: 15, glow: 0.5, day: 0.08, depth: 14 }, 0.25),
  cubeSide: withBake(curtain({ ...lobby, glass: 0x262b2e, frame: 0x222628, reflect: 0.45, cell: [3, CUBE.y], spandrel: 0.02, mullion: 0.015, seed: 19, glow: 0.25, day: 0.012, depth: 14, panes: 4 }), { density: 0.25, light: 0.15, emit: NONE }),
  cubePave: wash({ color: 0x565656, pattern: 'tiles', cell: [1.2, 0.6], roughness: 0.55, variation: 0.25, scan: 'paving', wet: 0.2, bake: { density: 0.5 } }, { mode: 'wash', at: 0, reach: 1e4, k: 0.08 }),
  clear: surface({ color: 0x56646a, roughness: 0.06, metalness: 0.4, opacity: 0.2, variation: 0, grime: 0 }),
  dark: surf({ color: 0x34383b, roughness: 0.4, metalness: 0.5, bake: fine }),
  stoneDark: wash({ color: 0x3e4043, pattern: 'stone', cell: [1.5, 1], roughness: 0.35, scan: 'granite', variation: 0.15, grime: 0.1 }, { mode: 'pools', spacing: 6, at: 0.3, reach: 3, k: 0.4 }),
  column: wash({ color: 0xc4c5c3, roughness: 0.35, metalness: 0.3, scan: 'metal-painted', scanStrength: 0.4 }, { mode: 'wash', at: 0, reach: 5, k: 0.4 }),
  pave: wash({ color: 0x6e6f70, pattern: 'tiles', cell: [1.2, 0.6], roughness: 0.6, variation: 0.25, scan: 'paving', bake: { density: 0.5 } }, { mode: 'wash', at: 0, reach: 1e4, k: 0.08 }),
  paveDark: surf({ color: 0x4a4c4e, roughness: 0.5, scan: 'granite', bake: { density: 0.3 } }),
  asphalt: surf({ color: 0x4c4d4f, pattern: 'concrete', roughness: 0.9, scan: 'concrete', grime: 0.4, bake: { density: 0.4 } }),
  kerb: surf({ color: 0x9a9894, roughness: 0.8, scan: 'concrete', bake: { density: 0.4 } }),
  paint: surf({ color: 0xc8a040, roughness: 0.7, bake: fine }),
  granite: surf({ color: 0x8a8a88, roughness: 0.6, scan: 'granite', bake: { density: 0.6 } }),
  soil: surf({ color: 0x3e4a2a, pattern: 'foliage', cell: [0.2, 0.2], bake: { density: 0.3 } }),
  water: surf({ color: 0x3a4a4c, pattern: 'water', bake: { density: 0.3 } }),
  jet: surf({ color: 0xc8d0d2, roughness: 0.3, glow: { mode: 'emit', color: 0xfff0dc, intensity: 0.5, day: 0.05 }, bake: { density: 0, opacity: 0, emit: NONE } }),
  grille: withBake(louvres(0x2c2e30, 0x18191a, { pitch: 0.15, len: 3, cover: 0.65, metal: 0.2, vary: 0.1 }), { density: 0.4, emit: NONE }),
  cladDark: surf({ color: 0x4a4d50, pattern: 'panels', cell: [3, 1.25], roughness: 0.45, metalness: 0.3, variation: 0.1, grime: 0.2, scan: 'metal-painted', scanStrength: 0.5, bake: { density: 0.5 } }),
  panelGrey: surf({ color: 0x454747, pattern: 'panels', cell: [1.5, 3.4], roughness: 0.45, metalness: 0.2, scan: 'metal-painted', scanStrength: 0.5, grime: 0.25, bake: { density: 0.5 } }),
  ramp: inside(0x6a6862, 0.5, { scan: 'concrete' }),
  lime: inside(0x9aa83a, 0.4),
  inWall: inside(0x8e867a, 0.5),
  inWood: inside(0x5e4634, 0.5, { scan: 'timber' }),
  inFloor: inside(0x7e7a74, 0.35, { roughness: 0.25, pattern: 'tiles', cell: [1.2, 1.2] }),
  inDark: inside(0x4a4644, 0.4),
  inWhite: inside(0xa8a49c, 0.45),
  screen: surf({ color: 0x4a3a44, color2: 0x202024, pattern: 'curtain', cell: [1.5, 1.2], fill: [0.98, 0.98], reflect: 0.2, variation: 0.8, glow: { mode: 'emit', color: 0xe0a0b0, intensity: 0.4, day: 0.15 }, bake: { density: 0, emit: NONE } }),
  red: surf({ color: 0xc04040, glow: { mode: 'emit', color: 0xff3020, intensity: 3 }, bake: { density: 0, emit: NONE } }),
};
