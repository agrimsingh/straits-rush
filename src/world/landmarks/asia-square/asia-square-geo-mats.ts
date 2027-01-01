// Surfaces of the remodelled Asia Square. All reuse existing shared programs.
import type { Surface, SurfaceSpec } from '../_kit/kit';
import { clear, lamp, room } from '../marina-one/facade';
import { curtain, lit, louvres, surf } from '../one-raffles-quay/facade';
import { SOFFIT, TOWERS } from './plan';

export const PANE = 1.5;
const NONE = { color: 0, intensity: 0 };
const fine = { inherit: true, opacity: 0.4 };

const withBake = (s: Surface, bake: SurfaceSpec['bake']): Surface => surf({ ...s.spec, uber: undefined, bake });
const glass = (o: Parameters<typeof curtain>[0], emit = 0) =>
  withBake(curtain(o), { density: 0.25, light: 0.15, emit: emit ? { color: 0xffd2a0, intensity: emit } : NONE });
const wash = (s: SurfaceSpec, o: Parameters<typeof lit>[1]) => withBake(lit(s, o), { keep: 0.35, emit: NONE, ...(s.bake || {}) });

const [T1, T2] = TOWERS;
const office = {
  glass: 0x6a7e92, frame: 0x6c7884, reflect: 0.85,
  lit: 0.4, zone: 10, panes: 5, glow: 1, spandrel: 0.28, mullion: 0.035, warm: 0xffc890, cool: 0xf0e6d6, wobble: 0.6, ledge: 0.3,
};
const lobby = { glass: 0x5a6c70, frame: 0x3a4246, reflect: 0.7, always: true, lit: 1, depth: 10, spandrel: 0.04, mullion: 0.02, glow: 0.8, day: 0.3, warm: 0xffd0a0, cool: 0xf4ece0, zone: 8, panes: 6 };

const frost = { mode: 'wash' as const, at: 4, reach: 10, k: 0.42, color: 0xffe8cc, day: 0.03 };
const fritSpec: SurfaceSpec = { color: 0xc0c8cc, roughness: 0.12, metalness: 0.4, grime: 0, wearClass: 'glass' };

export const G = {
  t1: glass({ ...office, cell: [PANE, T1.floor], seed: 12 }),
  t2: glass({ ...office, cell: [PANE, T2.floor], seed: 27, zone: 9 }),
  hotel: glass({ ...office, glass: 0x7c90a2, cell: [PANE, T2.floor], seed: 33, lit: 0.3, zone: 3, panes: 3, spandrel: 0.22, warm: 0xffc080, glow: 0.75 }),
  slot: glass({ ...office, glass: 0x34404c, frame: 0x3a424a, cell: [0.9, 4.6], reflect: 0.6, lit: 0.08, zone: 2, panes: 2, seed: 5, glow: 0.5 }),
  reveal: glass({ ...office, glass: 0x4c5c6c, frame: 0x4a545e, cell: [1.8, 4.6], reflect: 0.65, lit: 0.1, zone: 2, panes: 2, seed: 8, glow: 0.5 }),
  slab: surf({ color: 0x9aa2a8, roughness: 0.4, metalness: 0.3, bake: fine }),
  white: surf({ color: 0xdde1e3, pattern: 'panels', cell: [PANE, 4.5], roughness: 0.35, metalness: 0.1, variation: 0.04, relief: 0.2, grime: 0.03, bake: { inherit: true, light: 0.3 } }),
  grey: surf({ color: 0x8e979f, pattern: 'panels', cell: [PANE, 4.5], roughness: 0.28, metalness: 0.3, variation: 0.08, relief: 0.2, grime: 0.03, bake: { inherit: true, light: 0.3 } }),
  greyDim: surf({ color: 0x7a8692, pattern: 'panels', cell: [PANE, 4.5], roughness: 0.2, metalness: 0.45, variation: 0.08, relief: 0.2, grime: 0.03, bake: { inherit: true, light: 0.3 } }),
  hotelBar: surf({ color: 0xb4bcc2, roughness: 0.3, metalness: 0.25, variation: 0.05, grime: 0, bake: { inherit: true, light: 0.3 } }),
  vent: withBake(louvres(0x5a646e, 0x2a3036, { pitch: 0.4, len: 6, cover: 0.5, metal: 0.4, vary: 0.1 }), { density: 0.2, emit: NONE }),

  // fritted skin: smooth glass in fine courses
  frit: wash({ ...fritSpec, pattern: 'panels', cell: [3, 1.625], variation: 0.04, relief: 0.05, bake: { density: 0.3, keep: 1, light: 0.4, ao: 0.5 } }, frost),
  fritMark: wash({ ...fritSpec, variation: 0, bake: { inherit: true, opacity: 0, keep: 1, light: 0.4, ao: 0.5 } }, frost),

  // ground floor
  lobby: glass({ ...lobby, cell: [2.25, SOFFIT], seed: 7 }, 0.3),
  clear: clear(0x8aa0a4, 0.18, 0.12),
  black: wash({ color: 0x1c1e20, pattern: 'panels', cell: [1.5, 1.2], roughness: 0.12, metalness: 0.35, variation: 0.08, relief: 0.1, grime: 0, wearClass: 'glass' }, { mode: 'wash', at: SOFFIT, reach: 3, k: 0.3 }),
  mullion: surf({ color: 0x4a5256, roughness: 0.35, metalness: 0.5, bake: fine }),
  soffit: wash({ color: 0x5a5d60, pattern: 'panels', cell: [3, 1.5], roughness: 0.45, metalness: 0.25, wet: 0, variation: 0.06, relief: 0.2 }, { mode: 'grid', spacing: 3, k: 0.6, day: 0.04 }),
  shelter: wash({ color: 0xa4a8a8, roughness: 0.4, metalness: 0.3, variation: 0.05, grime: 0.05 }, { mode: 'wash', at: 3.3, reach: 2, k: 0.4 }),
  shelterPost: surf({ color: 0xa0a4a4, roughness: 0.4, metalness: 0.4, bake: fine }),
  board: wash({ color: 0xc8ccca, roughness: 0.3, variation: 0.1 }, { mode: 'wash', at: 1.5, reach: 2, k: 0.6, color: 0xf0f4ff }),
  service: surf({ color: 0x2e3030, pattern: 'panels', cell: [1.5, 3.4], roughness: 0.45, metalness: 0.2, scan: 'metal-painted', scanStrength: 0.5, grime: 0.25, bake: { density: 0.5 } }),

  // escalator hall
  inFloor: room(0x5e6264, { roughness: 0.2, pattern: 'tiles', cell: [1.2, 1.2], variation: 0.15, relief: 0.1 }, 1.1, 0.4),
  inCeil: room(0x70767a, { roughness: 0.8 }, 1.1, 0.4),
  inWall: room(0x6c7476, { pattern: 'panels', cell: [1.5, 3], variation: 0.2 }, 1.2, 0.4),
  inStone: room(0x4a4e52, { roughness: 0.3, pattern: 'panels', cell: [1.2, 2.4], variation: 0.2 }, 1.2, 0.4),
  inDark: room(0x1e2022, { roughness: 0.3 }, 1.2, 0.4),
  inPale: room(0xc4e4e2, { roughness: 0.3 }, 2.0, 0.3),
  inSteel: room(0x7a8286, { roughness: 0.3 }, 1.2, 0.4),
  inLamp: lamp(0xfff0dc, 1.6, 0.22),
};
