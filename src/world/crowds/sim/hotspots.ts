/** Authored gathering places. Coordinates are world x/z; heights come from the ground or deck at runtime. */
import type { R2 } from './geom';
import type { ProfileName } from './profiles';
import { CITY_ANCHOR_FIXES, CITY_HOTSPOTS, CITY_OBSTACLES } from '../places/hotspots';

export interface Pocket {
  ring: R2;
  /** People inside at peak. */
  n: number;
  look?: readonly [number, number];
  /** Share who stroll, 0..1. */
  roam?: number;
  /** Weights of activities. */
  act?: Partial<Record<'photo' | 'selfie' | 'look' | 'chat' | 'stand' | 'sit' | 'phone' | 'browse', number>>;
  /** Stands on a deck even where the map shows water or road. */
  deck?: boolean;
  /** Only fills around show time (fraction kept otherwise). */
  offShow?: number;
  seat?: number;
  /** Surface of the hotspot's landmark whose published outline replaces `ring`. */
  surface?: string;
  /** 0..1: how evenly gatherings spread over the ground instead of crowding the front. */
  even?: number;
  /** Idle groups keep to the viewing edge and shade, leaving the middle to walkers. */
  edgewise?: boolean;
  /** Scale applied outside show time. */
  calm?: number;
}
/** A railing or row where people line up facing `look`. */
export interface Row {
  line: R2; n: number; look: readonly [number, number];
  pose?: 'view' | 'sit' | 'lean'; seat?: number; deck?: boolean; offShow?: number;
}
export interface Hotspot {
  id: string; name: string; x: number; z: number;
  /** Influence on nearby footpaths. */
  radius: number;
  /** Walkers per 100 m of path at the centre at peak. */
  flow: number;
  /** Favour the main pedestrian route only. */
  mainOnly?: boolean;
  /** Minimum half width paths here may use. */
  spread?: number;
  profile: ProfileName;
  /** Landmark whose own crowd anchors supersede the authored pockets. */
  landmark?: string;
  /** The authored layout was fitted to that landmark and replaces its anchors. */
  fitted?: boolean;
  pockets: Pocket[]; rows: Row[];
  /** Eye-level camera [x, z, targetX, targetZ]. */
  view: readonly [number, number, number, number];
  /** Camera height above the floor and pitch, when not eye level. */
  eye?: number; pitch?: number;
  /** Suggested hour for previews. */
  peak: number;
}

const oval = (x: number, z: number, rx: number, rz: number, n = 10): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * rx, z + Math.sin(a) * rz] as [number, number]; });

const MERLION = [167.3, -418.3] as const;
const BAY = [380, -250] as const;
const MBS = [850, -80] as const;
const CBD = [0, -120] as const;
const pod = (x: number, z: number, n: number): Pocket => ({ ring: oval(x, z, 2.6, 5), n, look: [300, -250], roam: 0.15, deck: true, act: { photo: 5, selfie: 3, look: 3, chat: 1 } });

export const HOTSPOTS: Hotspot[] = [
  {
    id: 'merlion', name: 'Merlion Park', x: 165, z: -418, radius: 160, flow: 40, spread: 5, profile: 'tourist', landmark: 'merlion', fitted: true, peak: 18.3,
    view: [138, -428, 165, -418], eye: 1.9, pitch: -0.02,
    pockets: [
      { surface: 'viewing-deck', ring: [[162, -442], [186, -451], [203, -435], [196, -428], [180, -441], [170, -438]], n: 110, look: [170, -418], roam: 0.35, edgewise: true, act: { photo: 4, selfie: 2.5, look: 4, chat: 1, stand: 1 } },
      { surface: 'plaza', ring: [[170, -438], [173, -407], [182, -400], [178, -393], [145, -394], [135, -404], [135, -433], [162, -442]], n: 280, look: MERLION, roam: 0.6, edgewise: true, act: { photo: 2.5, selfie: 1, chat: 3.5, look: 3, stand: 2, phone: 0.7 } },
      { ring: oval(155, -422, 6, 9), n: 40, look: MERLION, roam: 0.2, act: { photo: 3, selfie: 1.5, look: 3, chat: 2 } },
      { ring: oval(144.8, -419.9, 6, 6), n: 16, look: [144.8, -419.9], roam: 0, act: { photo: 4, selfie: 1.5, look: 3 } },
      { ring: [[166, -380], [171, -388], [168, -374], [160, -362], [157, -364]], n: 20, look: MBS, roam: 0.3, act: { photo: 3, look: 3, chat: 1 } },
    ],
    rows: [
      { line: [[195, -429], [180.5, -442], [171, -439.5]], n: 32, look: [170, -418] },
      { line: [[170.5, -424], [169.5, -436]], n: 14, look: MBS },
      { line: [[172, -413], [172.8, -407.5], [180, -401]], n: 16, look: MBS },
      { line: [[169, -376], [161, -363]], n: 10, look: MBS },
    ],
  },
  {
    id: 'event-plaza', name: 'Event Plaza', x: 603, z: -130, radius: 170, flow: 34, mainOnly: true, spread: 7, profile: 'show', landmark: 'marina-bay-sands', fitted: true, peak: 20,
    view: [622, -150, 590, -122], eye: 4.6, pitch: -0.12,
    pockets: [
      { surface: 'event-plaza', ring: [[576, -86], [591, -78], [641, -152], [626, -178], [605, -160], [589, -137], [578, -127], [572, -109]], n: 440, look: [470, -215], roam: 0.68, offShow: 0.65, calm: 0.85, edgewise: true, act: { look: 3, photo: 2, selfie: 0.6, stand: 1.5, chat: 3.5, phone: 0.6 } },
      { ring: [[600, -88], [612, -96], [640, -140], [634, -142]], n: 40, look: CBD, roam: 0.8 },
    ],
    rows: [
      { line: [[575, -90], [574, -110], [580, -126], [590, -136], [607, -161], [626, -178]], n: 70, look: [470, -215] },
    ],
  },
  {
    id: 'helix', name: 'Helix Bridge', x: 845, z: -495, radius: 200, flow: 85, mainOnly: true, spread: 3, profile: 'show', landmark: 'helix-bridge', peak: 19.9,
    view: [849, -474, 846, -530],
    pockets: [pod(828, -586, 26), pod(838, -523, 30), pod(834, -461, 30), pod(816, -401, 22)],
    rows: [
      { line: [[835, -583], [842, -550], [845.5, -515], [845, -482], [841, -455], [832, -422]], n: 60, look: [300, -300], deck: true, offShow: 0.5 },
      { line: [[850, -500], [850, -480]], n: 10, look: [1100, -700], deck: true },
    ],
  },
  {
    id: 'promenade', name: 'Marina Bay Promenade', x: 480, z: 45, radius: 220, flow: 26, mainOnly: true, spread: 7, profile: 'tourist', landmark: 'marina-bay-sands', peak: 18.6,
    view: [512, 10, 560, -45],
    pockets: [
      { ring: [[440, 70], [470, 38], [508, 6], [520, -4], [530, 6], [482, 50], [450, 82]], n: 130, look: [250, -200], roam: 0.65, edgewise: true, act: { chat: 3, look: 3, photo: 2, stand: 1, selfie: 1 } },
      { ring: [[518, -4], [540, -38], [562, -72], [576, -64], [556, -30], [532, 4]], n: 100, look: [250, -250], roam: 0.65, edgewise: true },
      { ring: [[517, 0], [527, -16], [540, -8], [529, 8]], n: 20, look: [250, -250], roam: 0.6, edgewise: true, act: { chat: 3, look: 3, photo: 2, stand: 1 } },
      { ring: [[400, 150], [440, 106], [480, 134], [440, 190]], n: 60, look: [250, -100], roam: 0.5 },
    ],
    rows: [
      { line: [[452, 62], [470, 40], [512, 8]], n: 30, look: [250, -200] },
      { line: [[528, -6], [548, -38], [570, -70]], n: 30, look: [250, -250] },
    ],
  },
  {
    id: 'artscience', name: 'ArtScience Museum', x: 700, z: -350, radius: 150, flow: 26, spread: 4, profile: 'tourist', landmark: 'artscience-museum', peak: 18.5,
    view: [636, -318, 642, -360],
    pockets: [{ ring: oval(728, -379, 12, 12), n: 130, look: [690, -330], roam: 0.4 }],
    rows: [{ line: [[745, -415], [715, -421], [690, -419], [665, -408], [648, -390]], n: 30, look: [600, -600] }, { line: [[633, -325], [632, -345], [636, -365]], n: 20, look: [400, -340] }],
  },
  {
    id: 'supertrees', name: 'Supertree Grove', x: 1216, z: 117, radius: 150, flow: 14, profile: 'show', landmark: 'supertrees', peak: 19.9,
    view: [1244, 200, 1230, 160],
    pockets: [
      { ring: circleAround(1223, 183, 18), n: 150, look: [1216, 117], roam: 0.25, offShow: 0.65, act: { look: 5, photo: 3, chat: 1 } },
    ],
    rows: [],
  },
  {
    id: 'esplanade', name: 'Esplanade waterfront', x: 335, z: -655, radius: 220, flow: 30, spread: 5, profile: 'civic', landmark: 'esplanade', peak: 19.5,
    view: [300, -672, 340, -655],
    pockets: [
      { ring: [[316, -658], [360, -658], [350, -645], [322, -645]], n: 110, look: [337, -632], roam: 0.15, act: { look: 5, photo: 1, stand: 1 } },
      { ring: [[300, -670], [360, -700], [370, -664], [300, -664]], n: 50, look: BAY, roam: 0.6 },
    ],
    rows: [{ line: [[250, -655], [305, -654]], n: 25, look: [450, -300] }, { line: [[370, -650], [440, -648]], n: 25, look: [450, -300] }],
  },
  {
    id: 'esplanade-drive', name: 'Esplanade Drive', x: 185, z: -770, radius: 110, flow: 40, spread: 3, profile: 'tourist', peak: 18.5,
    view: [187, -813, 160, -718],
    pockets: [{ ring: oval(190, -771, 4, 4), n: 10, roam: 0.3, act: { chat: 3, stand: 2, phone: 1 } }, { ring: oval(195, -790, 4, 3), n: 8, roam: 0.3, act: { chat: 3, stand: 2, phone: 1 } }], rows: [],
  },
  {
    id: 'raffles-place', name: 'Raffles Place', x: -180, z: -100, radius: 200, flow: 36, spread: 4, profile: 'office', peak: 8.7,
    view: [-173, -78, -182, -30],
    pockets: [{ ring: [[-195, -80], [-165, -78], [-168, -30], [-198, -30]], n: 70, roam: 0.7, act: { chat: 3, phone: 3, stand: 1 } }],
    rows: [],
  },
  {
    id: 'one-fullerton', name: 'Fullerton waterfront', x: 48, z: -170, radius: 160, flow: 26, spread: 5, profile: 'tourist', peak: 19.5,
    view: [50, -146, 52, -210],
    pockets: [{ ring: [[40, -205], [66, -210], [56, -132], [34, -132]], n: 70, look: MBS, roam: 0.5 }],
    rows: [{ line: [[99, -220], [96, -125]], n: 30, look: MBS }],
  },
  {
    id: 'clarke-quay', name: 'Clarke Quay', x: -760, z: -830, radius: 200, flow: 26, profile: 'nightlife', peak: 21.5,
    view: [-760, -820, -720, -800], pockets: [], rows: [],
  },
  {
    id: 'boat-quay', name: 'Boat Quay', x: -360, z: -470, radius: 200, flow: 18, profile: 'nightlife', peak: 20,
    view: [-380, -480, -320, -400], pockets: [], rows: [],
  },
  {
    id: 'pagoda-street', name: 'Pagoda Street', x: -960, z: -80, radius: 200, flow: 30, profile: 'market', peak: 18.5,
    view: [-1000, -100, -920, -60], pockets: [], rows: [],
  },
  {
    id: 'lau-pa-sat', name: 'Lau Pa Sat', x: -280, z: 263, radius: 130, flow: 26, profile: 'market', peak: 12.5,
    view: [-250, 230, -280, 263], pockets: [], rows: [],
  },
];

/**
 * Unpublished geometry that invalidates part of a landmark crowd anchor. People are kept out of `keepOut`
 * and gather in front of it instead.
 */
export const ANCHOR_FIXES: { landmark: string; id: string; keepOut: R2; ring: R2 }[] = [
  {
    // Tiered seating of the outdoor theatre; the audience stands along its rim.
    landmark: 'esplanade', id: 'outdoor-theatre-crowd',
    keepOut: arc(335, -645, 16 * 1.75, 10.5 * 0.95 * 1.75, 1.1, 1.9),
    ring: [[304, -650], [366, -650], [368, -664], [358, -672], [335, -676], [312, -672], [302, -664]],
  },
];
function arc(x: number, z: number, rx: number, rz: number, a: number, b: number): [number, number][] {
  return [[x, z], ...Array.from({ length: 13 }, (_, i) => { const t = Math.PI * (a + ((b - a) * i) / 12); return [x + Math.cos(t) * rx, z + Math.sin(t) * rz] as [number, number]; })];
}

function circleAround(x: number, z: number, r: number) { return oval(x, z, r, r, 12); }

/** Furniture a landmark draws without publishing colliders. */
export const SITE_OBSTACLES: { landmark: string; rings: R2[]; inward: readonly [number, number] }[] = [
  {
    // Timber benches along the seaward edge of Event Plaza.
    landmark: 'marina-bay-sands', inward: [610, -120],
    rings: benches([[576, -86], [572, -109], [578, -127], [589, -137], [597, -150], [605, -160]], [610, -120]),
  },
];
function benches(edge: [number, number][], to: [number, number]): R2[] {
  const mix = (a: readonly number[], b: readonly number[], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return edge.slice(1).map((q, i) => {
    const a = mix(edge[i], to, 0.12), c = mix(q, to, 0.12), p = mix(a, c, 0.15), r = mix(a, c, 0.85);
    const l = Math.hypot(r[0] - p[0], r[1] - p[1]), nx = (-(r[1] - p[1]) / l) * 0.8, nz = ((r[0] - p[0]) / l) * 0.8;
    return [[p[0] + nx, p[1] + nz], [r[0] + nx, r[1] + nz], [r[0] - nx, r[1] - nz], [p[0] - nx, p[1] - nz]] as [number, number][];
  });
}

for (const h of CITY_HOTSPOTS) { const i = HOTSPOTS.findIndex((q) => q.id === h.id); if (i >= 0) HOTSPOTS[i] = h; else HOTSPOTS.push(h); }
ANCHOR_FIXES.push(...CITY_ANCHOR_FIXES);
SITE_OBSTACLES.push(...CITY_OBSTACLES);
