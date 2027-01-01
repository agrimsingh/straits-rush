// Layout of the rebuilt Bayfront Avenue frontage, read off street photographs. Pure data shared by the
// geometry, its bake and its shader. Bay frames, planters, pots and entrances come from podium-front.
import { BAYS, beamOf, FACE, type Bay } from './podium-front';
import { HALLS } from './podium-plan';

/** What fills a bay above the canopy. */
export const UP = { box: 0, expo: 1, glass: 2, bands: 3, art: 4, solid: 5, arch: 6, course: 7, poster: 8, teal: 9, decks: 10, corner: 11 } as const;
/** What fills the ground floor. */
export const LOW = { concourse: 0, service: 1, foyer: 2, lobby: 3, shop: 4, art: 5, entry: 6, none: 7 } as const;

/** Canopy plane and its outer edge. */
export const CAN_Y = 5.6, CAN_Z = -1.0;
/** Expo: underside and top of the ledge over the concourse, its front edge, the upper glazing, and the face and crown of the tiled boxes. */
export const LEDGE0 = 10.0, LEDGE1 = 11.0, LEDGE_Z = -3.0, EXPO_Z = -6.4, BOX_Z = 0.55, BOX_TOP = 21.6;
/** Elsewhere: head of the ground floor and foot of the upper wall. */
export const G0 = 5.3, U0 = 6.4;
export const PIER_W = 0.62, PIER_Z0 = -1.4, PIER_Z1 = 0.3, OUT = 0.8;
/** Face of the theatre's panelled wall. */
export const COURSE_Z = -7.2;

export interface RBay extends Bay {
  k: number;
  up: number; low: number; top: number;
  /** Light level of the ground floor and weight on the share of lit upper rooms. */
  lev: number; ulev: number;
  /** Lamp warmth 0..1. */
  warm: number;
  /** Interior plate, upper plate, shop graphic and fascia sign. */
  plate: number; uplate: number; art: number; sign: number;
  canopy: boolean;
  /** Pier centres at either end. */
  p0: number; p1: number;
  /** Glazing plane, back wall and ceiling of the rebuilt ground-floor room. */
  gz: number; bk: number; ceil: number;
}

const UPC: Record<string, number> = { b: UP.box, e: UP.expo, g: UP.glass, n: UP.bands, a: UP.art, s: UP.solid, r: UP.arch, c: UP.course, p: UP.poster, t: UP.teal, d: UP.decks, k: UP.corner };
const LOWC: Record<string, number> = { c: LOW.concourse, v: LOW.service, f: LOW.foyer, l: LOW.lobby, s: LOW.shop, a: LOW.art, e: LOW.entry, '.': LOW.none };

// One letter per bay, south to north.
const UPPER_PLAN = [
  'gdddddkk' + 'bbeebbeee' + 'bbe',
  'gnnaaaaasssn',
  'rcpppcttptt',
];
const LOWER_PLAN = [
  'l.....ll' + 'vccccccc' + 'l' + 'vcc',
  'ffaaaaaaaaef',
  'lffflfsfsss',
];

const hash = (a: number) => { const s = Math.sin(a * 91.7 + 17.3) * 43758.5453; return s - Math.floor(s); };
// Plates: 0 gallery, 1 shop, 2 dine, 3 bar, 4 grand lobby, 5 expo hall, 6 foyer, 7 upper hall, 8 pre-function,
// 9 colonnade, 10 onyx, 11 promenade, 12 dining, 13 cafe, 14 bistro, 15 boutique.
/** Theatre shops: plate, window graphic, fascia sign. */
const SHOPS: Record<number, [number, number, number]> = { 6: [12, 2, 0], 8: [15, 0, 2], 9: [1, 0, 6], 10: [13, 1, 7] };

let k = 0;
export const RBAYS: RBay[][] = BAYS.map((list, h) => list.map((q, i) => {
  const up = UPC[UPPER_PLAN[h][i]], low = LOWC[LOWER_PLAN[h][i]];
  const r1 = hash(k * 3.1 + 1), r2 = hash(k * 5.7 + 2);
  const expo = h === 0 && i >= 8, top = beamOf(HALLS[h]);
  const lev = low === LOW.none || low === LOW.art ? 0 : low === LOW.lobby ? 1.2 : low === LOW.entry ? 0.9 : low === LOW.service ? 1.0 : expo ? 1.05 + 0.3 * r1 : 1.1 + 0.3 * r1;
  // Upper storeys are mostly dark after hours; above 5 one room of the bay stays in use.
  const ulev = up === UP.expo ? (i === 16 || i === 11 ? 6 : 0.8 + 0.4 * r2)
    : up === UP.teal && i === 9 ? 6 : up === UP.arch ? 0.95 : up === UP.teal || up === UP.course || up === UP.poster ? 0.6 : 1.0;
  const shop = h === 2 ? SHOPS[i] : undefined;
  const warm = expo ? 0.6 + 0.15 * r2 : h === 1 ? 0.55 : up === UP.arch ? 0.3 : shop ? (shop[0] === 12 ? 0.5 : 0.28 + 0.15 * r2) : low === LOW.lobby ? 0.5 : 0.35 + 0.15 * r2;
  const plate = expo ? [5, 0, 4, 6][i % 4] : shop ? shop[0] : low === LOW.entry ? 10 : h === 1 ? [9, 10][i % 2] : h === 2 ? [6, 0, 9, 6, 4, 1][i % 6] : [6, 4, 11, 14, 0][(i + h) % 5];
  const uplate = expo ? [5, 8, 0][i % 3] : h === 2 ? [12, 0, 11, 14][i % 4] : [5, 7][i % 2];
  const sign = expo ? (i === 16 ? 9 : i < 14 ? 10 : 11) : shop ? shop[2] : h === 2 ? [15, 12, 13][i % 3] : h === 1 ? 12 : 15;
  return {
    ...q, k: k++, up, low, top, lev, ulev, warm, plate, uplate, art: shop ? shop[1] : (i * 5 + h) % 6, sign,
    canopy: up !== UP.decks && up !== UP.corner && up !== UP.arch,
    p0: i === 0 ? 0.7 : 0, p1: i === list.length - 1 ? q.w - 0.7 : q.w,
    gz: expo ? FACE : q.z, bk: q.back, ceil: expo ? LEDGE0 : up === UP.arch ? top : G0,
  };
}));
export const RALL = RBAYS.flat();
export const isExpo = (q: RBay) => q.hall === 0 && q.i >= 8;
