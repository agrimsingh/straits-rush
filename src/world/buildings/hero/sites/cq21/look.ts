import type { HeroSurface } from '../../api';

/** Heights above ground. */
export const H = {
  walk: 0.12, raised: 1.17,
  soffit: 5.7, screen0: 5.5, row: 2.0, rows: 8, screen1: 21.5, deck: 20.5,
  base: 24.6, storey: 3.95, floors: 16, crown0: 87.8, crown1: 94.8, roof: 93.0,
};

const S = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, ...o });

const I = (mat: HeroSurface['mat'], tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.6, wear: 0, ...o });

/** Smooth coated surface without grime. */
const C = (tint: string, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'emissive', tint, glow: 0, rough: 0.3, wear: 0, ...o });

export const M = {
  inDark: I('steel-dark', '#3a3d40'), inSteel: I('steel-brushed', '#b8bcbc'), inPot: I('granite-polished', '#3a3c3e'),
  clad: [C('#d2e8e2', { ao: 1.5 }), C('#cbe2dc', { ao: 1.5 }), C('#d9eee8', { ao: 1.5 })],
  mullion: C('#7f9296', { rough: 0.4 }),
  trim: S('paint', '#b9bdb9', { rough: 0.4, wear: 0.05 }),
  trimDark: S('paint', '#8d9897', { rough: 0.45, wear: 0 }),
  pipe: S('aluminium', '#b4bab8', { rough: 0.35 }),
  concrete: S('concrete', '#9a9c99', { wear: 0.3 }),
  concreteDark: S('concrete', '#6f716f', { ao: 0.75 }),
  roof: S('roof', '#6e7070'),
  deck: S('concrete', '#8a8b88', { wear: 0.4 }),
  louvre: S('aluminium', '#8b9394', { rough: 0.45 }),
  louvreTex: S('louvre', '#7f8788'),
  void: S('paint', '#1c1f21', { ao: 0.4, rough: 0.9 }),
  plant: S('paint', '#a7aaa8', { wear: 0.3 }),
  plantDark: S('steel-dark', '#4a4f52'),

  screen: [C('#a9cfc8', { rough: 0.22, ao: 3 }), C('#9fc8c2', { rough: 0.22, ao: 3 }), C('#b3d6cf', { rough: 0.22, ao: 3 })],
  ghost: C('#93bdb8', { rough: 0.22, ao: 3 }),
  frit: C('#d6ebe5', { rough: 0.22, ao: 3 }),
  frit2: C('#c2ddd6', { rough: 0.22, ao: 3 }),
  fritEdge: C('#a8c9c2', { rough: 0.22, ao: 3 }),
  fixing: C('#a9b8b9', { rough: 0.4, ao: 3 }),
  sheen: S('glass-clear', '#c8e0e0', { rough: 0.12 }),
  rail: C('#a3b8ba', { rough: 0.35, ao: 3 }),
  spider: C('#d6dcdc', { rough: 0.35 }),

  granite: S('granite', '#9a9c9b', { rough: 0.5 }),
  granite2: S('granite', '#959796', { rough: 0.5 }),
  graniteDark: S('granite-polished', '#3a3c3e'),
  soffit: S('paint', '#4a4d4f', { rough: 0.6, wear: 0 }),
  soffitJoint: S('steel-dark', '#2a2c2e'),
  paving: S('paving', '#8b8a86', { wear: 0.2 }),
  tread: S('granite', '#7c7e7e', { rough: 0.7 }),
  kerb: S('granite', '#9a9a96'),
  alu: S('aluminium', '#b9bdbd', { rough: 0.35 }),
  glass: S('glass-clear', '#d5e4e4'),
  glassFrost: S('paint', '#c3cfce', { rough: 0.4 }),
  blackPanel: S('spandrel', '#1e2124', { rough: 0.25 }),

  marble: I('marble', '#d8d0c2'),
  stoneWall: I('marble', '#cfc6b8', { rough: 0.4, scale: 2 }),
  plaster: I('plaster', '#e2ddd3'),
  ceiling: I('plaster', '#d9d4cb'),
  timber: I('timber', '#9a6a44'),
  timberDark: I('timber', '#5e3f2b'),
  bronze: I('bronze', '#a07a50'),
  fabric: I('fabric', '#7c3b32'),
  fabric2: I('fabric', '#4f5d63'),
  fabric3: I('fabric', '#b8a98f'),
  leaf: I('foliage', '#5c9a3c', { scale: 0.5, indoor: 0.8, ao: 2 }),
  leaf2: I('foliage', '#7cb04a', { scale: 0.5, indoor: 0.8, ao: 2 }),
  lamp: S('emissive', '#fff1dc', { indoor: 0.6, glow: 2.2, glowColor: '#ffd7a0' }),
  lampSoft: S('emissive', '#ffe9cc', { indoor: 0.6, glow: 0.8, glowColor: '#ffcf90' }),
  display: S('emissive', '#6f8fae', { indoor: 0.5, glow: 0.5, glowColor: '#8fb4e0' }),
  red: S('emissive', '#ff5040', { glow: 2, glowColor: '#ff3020' }),
  exit: S('emissive', '#40c070', { indoor: 0.8, glow: 1.2, glowColor: '#30e070' }),
};

export const GLASS = '#6f8a8c';
export const GLASS_DARK = '#4a606c';
