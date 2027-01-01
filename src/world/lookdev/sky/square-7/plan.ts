// Dimensions, palette and light levels of Marina Square and the Esplanade powerhouse, measured from street photos.

export const SYSTEM = 'lookdev-sky-square-7';
export const FLAG = 'sky.square-7';
export const MALL_ID = 'w303311927', PLANT_ID = 'w172373823';
/** Distances from the site bounds at which LOD1 and LOD2 take over, and where drawing stops. */
export const LOD_AT = [220, 900, 2600];
export const BOUNDS = [320, -1075, 690, -695];

/** Surface kinds understood by the shader. */
export const K = {
  render: 0, stone: 1, metal: 2, slats: 3, glass: 4, louvre: 5, mesh: 6, soffit: 7, park: 8, sign: 9,
  lamp: 10, leaf: 11, roof: 12, grid: 13, shutter: 14, solar: 15, door: 16, timber: 17, floor: 18,
} as const;

/** Glazing styles. */
export const G = { shop: 0, ribbon: 1, lobby: 2, curtain: 3, window: 4, skylight: 5 } as const;

/** Rows of the lettering atlas. */
export const SIGN = { name: 0, park: 1, tenants: 2 } as const;
export const TENANTS = ['KESTREL', 'HALDEN & CO', 'ORCHID TEA', 'LUMEN BOOKS', 'SALTMARSH', 'NINE LANTERNS', 'VERDE', 'COPPERLEAF'];

/** Massing that may be varied while tuning. */
export const SHAPE = {
  /** Top of the low car-park deck on the east wing and of the white block behind it. */
  deck: 6.6,
  block: 19.5,
  /** How far the white block stands behind the deck front. */
  setback: 10,
  /** Where the low deck ends and the full-height block begins. */
  cut: 26,
  /** How far the west end of the front swings out from the mapped edge. */
  swing: 12,
  /** How far before the corner the entrance bay starts, and its turn off the front in degrees. */
  chamfer: 17,
  turn: 24,
  /** Height and projection of the swept canopy. */
  canopy: 8.4,
  reach: 7,
  /** How far the west end of the framed front comes forward, opening it to the start line. */
  fore: 6.5,
  plant: 19,
};
export type Shape = typeof SHAPE;

export const C = {
  white: '#dedcd6', whiteDim: '#c4c2bc', stone: '#a48f86', stoneDark: '#7d655c', course: '#c9beb6',
  frame: '#cfcbbd', meshBack: '#4a4a44', louvre: '#a3a29c', shutter: '#a8a59c', door: '#8a4a3a',
  bronze: '#6e6258', champ: '#b3a48c', pale: '#c8c0b2', ochre: '#a8714a', dark: '#3c3e40', steel: '#6c6e70',
  roof: '#6f6c68', leaf: '#4c6a34', leaf2: '#5d7a3c', timber: '#9a7a5c', floor: '#77736c', soffit: '#b8b0a4',
  blue: '#1f3f8c',
};

/** Night levels are in display units. */
export const LOOK = {
  amb: 0.07, truss: 0.65, trussReach: 34, authored: 1.05,
  shop: 1.15, ribbon: 1.0, lobby: 1.05, park: 1.0,
  sign: 1.3, lamp: 1.6, accent: 1.0, fixture: 0.8,
  scene: 0.45, knee: 1.3, sat: 0.9, meshGlow: 0.4,
  day: 1.0, glass: 1.0, lift: 0.2, see: 0.12,
  plant: 1.4, east: 1.0, mall: 1.3, warm: 0.6,
  wash: 0.5, grain: 1.0, slat: 1.0, haze: 0.85,
};
export type Look = typeof LOOK;
