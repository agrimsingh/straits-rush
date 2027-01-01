// Measurements taken from photographs of each building. Colours and pitches come from
// commons-847719, commons-626519, commons-25661262, commons-148217395, commons-183284940 and commons-109954235.

/**
 * Tuning shared by the cluster; `?sky.quay-c=2` picks the second set.
 * `gain` scales lit windows, `fill` is the faint light left in unlit ones, `wash` scales light on walls, `slit` is the open share of each storey in The Arcade's slit zone.
 * `back` eases the night fit toward the denser look it replaced: 0 matches the night photos, 0.5 sits halfway.
 */
export interface Tune { gain: number; fill: number; wash: number; reflect: number; lit: number; stone: number; slit: number; back: number }
export const TUNES: Record<string, Tune> = {
  '1': { gain: 2.6, fill: 0.012, wash: 1, reflect: 1, lit: 1, stone: 1, slit: 0.24, back: 0 },
  '2': { gain: 2.6, fill: 0.009, wash: 1, reflect: 1, lit: 1, stone: 1, slit: 0.24, back: 0.5 },
};

// Night light per building, fitted to night photos from 2023 to 2026 (commons-143514327, 143984608, 148494727,
// 156945345, 204006546, 204006557, 204007823, 204008664). `lit` matches the photos; `half` sits halfway to the denser look before.

export const ARCADE = {
  floors: 15, pitch: 3.4, pane: 1.5,
  stone: '#e0d6c6', stoneDark: '#cfc6b6', glass: '#343a46', frame: '#5a5650', spandrel: '#3c3d42',
  /** Shares of the north face from its east end: edge, blank core, slit zone, pier; glass fills the rest. */
  north: [0.04, 0.25, 0.3, 0.08],
  /** Share of the east end taken by the stone core. */
  core: 0.3,
  /** Lit share of each floor from the bottom: two whole floors in otherwise dark glass. */
  lit: [0, 0, 0, 0, 0, 1, 0, 0, 0.25, 0, 0, 1, 0, 0, 0],
  half: [0, 0.5, 0, 0.6, 0, 1, 0, 0.5, 0.6, 0, 0, 1, 0, 0.6, 0.5],
  /** A few short dashes in the slits of the north face. */
  slits: [0, 0, 0, 0, 0.75, 0, 0, 0, 0.5, 0, 0, 0.75, 0, 0, 0.5],
  slitsHalf: [0.5, 0.5, 0, 0.75, 0, 0.5, 0.5, 0, 0.5, 0, 0.75, 0, 0.5, 0.5, 0],
  light: '#eef2f4',
};

export const CHEVRON = {
  floors: 30, pitch: 4.1, open: 0.58, bay: 9.5,
  clad: '#eef0f2', cladShade: '#c8ccd0', glass: '#34485e', drumGlass: '#4a6480', ring: '#b8bec4',
  /** Lit share of each floor from the bottom: short runs in pairs of floors. */
  lit: [0.3, 0.2, 0.5, 0.4, 0, 0, 0.3, 0, 0.6, 0.5, 0.2, 0, 0.35, 0, 0, 0.55, 0.45, 0, 0.3, 0, 0.2, 0.5, 0.45, 0, 0, 0.4, 0, 0.4, 0.35, 0],
  half: [0.5, 0.3, 0.7, 0.65, 0, 0.3, 0.45, 0, 0.8, 0.7, 0.3, 0, 0.5, 0.35, 0, 0.75, 0.65, 0, 0.4, 0.3, 0, 0.7, 0.65, 0, 0, 0.5, 0, 0.55, 0.45, 0],
  light: '#fff0e0',
};

export const RQ6 = {
  floors: 21, pitch: 4.0, podium: 24,
  beige: '#b8ab94', dark: '#4a4744', brown: '#6a5a50', glass: '#60647e',
  /** Lit share of each floor from the bottom: short runs with dark floors between. */
  lit: [0.5, 0.6, 0.35, 0, 0.5, 0.65, 0.45, 0.35, 0, 0.5, 0.6, 0.4, 0.45, 0.2, 0.55, 0.4, 0.45, 0.3, 0.45, 0.35, 0.25],
  half: [0.7, 0.8, 0.55, 0.2, 0.7, 0.9, 0.7, 0.5, 0, 0.7, 0.8, 0.6, 0.7, 0.2, 0.75, 0.55, 0.65, 0, 0.6, 0.55, 0.4],
  light: '#f6f2e6',
};

export const OFG = {
  floors: 13, pitch: 3.55, podium: 15.5,
  stone: '#b49c80', stoneLight: '#c4ae92', spandrel: '#8a8278', glass: '#3e6470',
  /** Runs along a few floors. */
  lit: [0.3, 0, 0.8, 0, 0.2, 0, 0.7, 0.4, 0, 0, 0.6, 0, 0.25],
  half: [0.45, 0.25, 0.9, 0, 0.35, 0, 0.85, 0.55, 0, 0.25, 0.75, 0, 0.4],
  light: '#ffe6c8',
};

export const ASCOTT = {
  floors: 14, pitch: 3.5, base: 7,
  cream: '#d6cbb4', trim: '#e0d8c6', glass: '#4a4c4c', dark: '#3a3a3a', cap: '#8c8a80',
  /** Single rooms scattered over the block. */
  lit: [0.25, 0.2, 0.3, 0.15, 0.25, 0.2, 0.25, 0.2, 0.15, 0.3, 0.2, 0.25, 0.2, 0.25, 0.2, 0.2, 0.25],
  half: [0.35, 0.3, 0.4, 0.28, 0.35, 0.28, 0.37, 0.32, 0.26, 0.42, 0.3, 0.35, 0.28, 0.37, 0.32, 0.28, 0.35],
  light: '#ffdcb8',
};
