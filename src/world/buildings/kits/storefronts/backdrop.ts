// The pre-rendered room behind a tenant's shop line. This is the only place that talks to the room library.
import { clamp } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import type { Frame, PaneOpts, Sink } from '../../core/sink';
import type { Hex, Interior, Part } from '../../core/types';
import { ROOM_SETS } from '../../core/scans';
import type { RoomSet } from '../../core/scans';
import { roomInfo, roomSetOf } from '../../rooms/catalog';
import type { RoomId } from '../../rooms/catalog';
import { fitRoom, markBay, roomsLive, roomSpans } from '../../rooms/pin';
import { TONES } from '../../rooms/tones';
import type { Look } from './style';

/** Aspect of the hero sets that stand in while a named room is unavailable. */
const ASPECT: Partial<Record<RoomSet, number>> = { office: 1.552, 'office-open': 2.333, meeting: 1.552, lobby: 1.6, shop: 1.562, cafe: 1.562, restaurant: 1.818, home: 1.394, kopitiam: 1.5, dark: 1.5 };
/** Variants of the standard hero sets that stand in for each named room until the room library is present. */
const STAND_IN: Partial<Record<string, [RoomSet, number[]]>> = {
  'korean-grill': ['restaurant', [1, 3]], 'noodle-house': ['kopitiam', [1, 3]], pub: ['restaurant', [0, 3]], 'bak-kwa': ['shop', [3]], 'dessert-cafe': ['cafe', [1, 2]], 'bakery-cafe': ['cafe', [1, 3]],
  'dried-goods': ['shop', [3]], 'tcm-modern': ['shop', [3]], 'craft-shop': ['shop', [1, 3]], 'goldsmith-white': ['shop', [1]], reflexology: ['shop', [1]], barber: ['shop', [1]],
  'boutique-quiet': ['shop', [0]], 'fashion-store': ['shop', [0]], tailor: ['shop', [0]], 'bag-store': ['shop', [1, 3]],
  'tea-merchant': ['shop', [3]], 'tcm-hall': ['shop', [3]], provisions: ['shop', [3]], bookshop: ['shop', [3]],
  'phone-kiosk': ['shop', [2]], minimart: ['shop', [1, 3]], pharmacy: ['shop', [1]], salon: ['shop', [1]], optician: ['shop', [1]],
  'jeweller-modern': ['shop', [1]], goldsmith: ['shop', [1, 3]], 'gift-shop': ['shop', [1, 3]], homeware: ['shop', [1]], florist: ['shop', [1]], gallery: ['shop', [1]],
  gym: ['shop', [2]], laundry: ['shop', [1]], 'money-changer': ['shop', [2]],
  'cafe-roastery': ['cafe', [0]], 'cafe-mall': ['cafe', [1]], 'cafe-chain': ['cafe', [2]], 'lounge-heritage': ['restaurant', [0]], bar: ['restaurant', [0, 3]],
  bakery: ['cafe', [1, 3]], 'drinks-kiosk': ['cafe', [1, 2]], 'fast-food': ['kopitiam', [2]],
  trattoria: ['restaurant', [0]], 'sushi-counter': ['restaurant', [1]], 'diner-casual': ['restaurant', [2]], 'chinese-formal': ['restaurant', [3]],
  zichar: ['kopitiam', [3, 1]], 'indian-eatery': ['kopitiam', [1, 2]],
  'kopi-old': ['kopitiam', [0]], 'kopi-hawker': ['kopitiam', [1]], 'kopi-neighbourhood': ['kopitiam', [1]], 'kopi-toast': ['kopitiam', [2]],
  'hotel-lobby-grand': ['lobby', [0, 2]], 'hotel-lobby-boutique': ['lobby', [2]], 'condo-lobby': ['lobby', [3, 1]], 'condo-lobby-small': ['lobby', [1]],
};
function standIn(id: RoomId): [RoomSet, number[]] {
  const c = roomInfo(id).code - 1;
  return STAND_IN[id] ?? (c < 48 ? [ROOM_SETS[c >> 2], [c & 3]] : [roomSetOf(id), [0, 1, 2, 3]]);
}
const kindOf = (s: RoomSet): Interior => (s === 'lobby' ? 'lobby' : s === 'cafe' || s === 'restaurant' || s === 'kopitiam' ? 'food' : 'shop');

// The shared shader picks a variant from the pane seed. With the facade seed fixed at 0, these seeds select each variant and mirror.
const fract = (x: number) => x - Math.floor(x);
function h1(p: number, R: (x: number) => number) { p = R(fract(R(p * R(0.1031)))); p = R(p * R(p + R(33.33))); return fract(R(p * R(p + p))); }
let seeds: number[][] | null = null;
function seedFor(variant: number, flip: boolean, k: number) {
  if (!seeds) {
    seeds = Array.from({ length: 8 }, () => []);
    const F = Math.fround, D = (x: number) => x, slot = (q: number) => Math.floor(q * 4) * 2 + (fract(q * 13.7) > 0.5 ? 1 : 0);
    for (let s = 0; s < 256; s++) {
      const ps = s + 0.5, i = slot(h1(F(F(ps * F(1.91)) + F(0.3)), F));
      // keep only seeds every rounding agrees on
      if (i === slot(h1(F(ps * F(1.91) + F(0.3)), F)) && i === slot(h1(ps * 1.91 + 0.3, D))) seeds[i].push(s);
    }
  }
  const l = seeds[variant * 2 + (flip ? 1 : 0)];
  return l[k % l.length];
}

/** Colour of the light leaving a room. */
export const lightFor = (warm: number): Hex => (warm > 0.72 ? '#ffc890' : warm > 0.55 ? '#ffd8b0' : warm > 0.38 ? '#ffead4' : '#e8eeff');

/** Tuning of pinned rooms, fitted to shop openings in street photos. */
export const LIVE = {
  /** slot emission; the room shader reads 0.75 as neutral and spans 0.8–1.3× */
  emit: 0.75, lobbyEmit: 0.75,
  /** glass reflectance multiplier; 0.5 is the shader's floor and 1.5 its ceiling */
  reflect: 0.5,
  /** mean per-room gain for glazed and open fronts */
  glass: 1.05, open: 0.95,
  /** how far each tenant's own gain spreads around that mean */
  spread: 1.2,
  /** exposure of furnished bays beside their rooms */ hall: 1.0,
};
/** Whether fronts are built around the real room library. */
export const liveRooms = roomsLive;
/** Whether a room's furniture stands on layers of its own. */
export const layered = (id: RoomId) => TONES[id][1] >= 0 && (TONES[id][2] > 0 || TONES[id][3] > 0);

/** Brightness of one tenant's pinned room. */
export function roomGain(L: Look, open: boolean) {
  const T = L.tenant, lobby = roomSetOf(T.room) === 'lobby';
  return clamp((open ? LIVE.open : LIVE.glass) * (1 + (T.gain - 1.05) * LIVE.spread * (lobby ? 0.5 : 1)), 0.5, 1.5);
}

/** Warmth of one tenant's pinned room, eased so warm rooms do not turn orange. */
export const roomWarm = (L: Look) => clamp(0.5 + (L.tenant.warm - 0.5) * 0.9, 0, 1);

/** Shared facade spec for a tenant's room. Warmth and brightness are stepped so a building needs few. */
export function backdropSlot(ctx: BuildCtx, part: Part, L: Look, open = false) {
  const T = L.tenant, p = ctx.parts[0]?.p ?? part.p;
  if (roomsLive() && L.type === 'house') return ctx.spec(p, { interior: 'home', rooms: 'home', warm: 0.7, glass: '#505254', depth: 6, reflect: LIVE.reflect, emit: LIVE.emit, lit: 1, blinds: 0, split: [1, 1], frameW: 1.5, frame: '#2a2c2e', glowMode: 'none' });
  if (roomsLive()) {
    // room, light and state travel per pane, so two slots serve a whole building
    const lobby = roomSetOf(T.room) === 'lobby';
    return ctx.spec(p, {
      interior: lobby ? 'lobby' : 'shop', rooms: lobby ? 'lobby' : 'shop', warm: 0.55, glass: '#505254', depth: lobby ? 10 : 7, reflect: LIVE.reflect,
      emit: lobby ? LIVE.lobbyEmit : LIVE.emit, lit: 1, blinds: 0, split: [1, 1], frameW: ctx.lod ? 2.2 : 1.5, frame: '#2a2c2e', glowMode: 'none',
    });
  }
  const set = standIn(T.room)[0], info = roomInfo(T.room);
  const warm = Math.round(T.warm * 5) / 5, k = T.gain > 1.1 ? 1.2 : T.gain > 1 ? 1 : 0.75;
  // closed units keep a dim security light
  return ctx.spec(p, {
    interior: kindOf(set), rooms: set, seed: 0, warm, glass: '#4c5254', depth: info.depth, reflect: open ? 0 : 0.75,
    emit: L.on ? (set === 'lobby' ? 0.3 : 0.32) * k : 0.12, lit: 1, blinds: 0, split: [1, 1], frameW: ctx.lod ? 2.2 : 1.5, frame: '#2a2c2e', glowMode: 'none',
  });
}

export interface Backdrop { slot: number; box: [number, number, number, number]; open: boolean; opts: PaneOpts; cells: number; seeds: number[]; /** metres the room stands behind the frame, closing a furnished bay */ back?: number; /** part of the front that bay spans */ span?: [number, number] }

/**
 * Lay out the room seen through [a, c] × [b, t]. The room keeps roughly its authored proportions;
 * wide fronts repeat the tenant's own room.
 */
export function backdrop(ctx: BuildCtx, part: Part, L: Look, a: number, b: number, c: number, t: number, open = false): Backdrop {
  const T = L.tenant, info = roomInfo(T.room), W = c - a;
  if (roomsLive()) {
    // one room across the whole front, which the shader continues in spans; split only past what a pane can carry
    const fit = fitRoom(T.room, a, b, c, t, t + (info.height > 4 ? 1.5 : 0.6)), h = fit[3] - fit[1];
    const cells = ctx.lod ? 1 : clamp(Math.ceil(W / 30), 1, 4);
    const box: [number, number, number, number] = cells > 1 || W > 30 ? [a, b, c, b + h] : fit;
    const opts: PaneOpts = { pin: T.room, flip: T.flip, open, gain: roomGain(L, open), warm: roomWarm(L), closed: !L.on };
    return { slot: backdropSlot(ctx, part, L, open), box, open, opts, cells, seeds: Array.from({ length: cells }, () => T.seed & 255) };
  }
  const H = Math.max(t - b, Math.min(info.height, 3.4) - 0.4);
  // the shader pads each pane's room by 0.6 m across and 0.4 m up
  const [set, vs] = standIn(T.room), want = (H + 0.4) * (ASPECT[set] ?? info.width / info.height);
  // stretch one room a little before adding a second, since repeats show
  let cells = clamp(Math.floor(W / (want * 1.15) + 0.4), 1, 4);
  while (cells < 4 && W / cells + 0.6 > want * 1.35) cells++;
  if (ctx.lod) cells = 1;
  const v = T.seed >>> 8, list: number[] = [];
  for (let i = 0; i < cells; i++) list.push(seedFor(vs[v % vs.length], i % 2 ? !T.flip : T.flip, v >>> 3));
  const opts: PaneOpts = { seed: list[0], pin: T.room, flip: T.flip, open, gain: T.gain, warm: clamp(0.5 + (T.warm - 0.5) * 1.3, 0, 1), closed: !L.on };
  return { slot: backdropSlot(ctx, part, L, open), box: [a, b, c, b + H], open, opts, cells, seeds: list };
}

/** Stand the room `D` metres back, closing a bay that runs from a to c. Its walls carry on from the bay's. */
export function closeBay(B: Backdrop, D: number, a: number, c: number) {
  B.back = D;
  B.box = [a, B.box[1], c, B.box[3]];
  B.cells = clamp(Math.ceil((c - a) / 30), 1, 4);
  B.seeds = Array.from({ length: B.cells }, () => B.seeds[0]);
}

/** Where one span of the room meets the next, as shares of the backdrop's width. */
export function bayJoins(B: Backdrop): number[] {
  const [x0, y0, x1, y1] = B.box, n = B.cells * roomSpans(B.opts.pin!, (x1 - x0) / B.cells, y1 - y0);
  return Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
}

/** One pane looking into the backdrop. */
export function backdropPane(g: Sink, fr: Frame, B: Backdrop, a: number, b: number, c: number, t: number, z: number, bars = false) {
  if (B.span) {
    // beside a narrowed bay a modelled niche closes the front
    const [u, v] = B.span;
    a = Math.max(a, u); c = Math.min(c, v);
    if (c - a < 0.02) return;
  }
  const [x0, y0, x1, y1] = B.box, w = (x1 - x0) / B.cells, v0 = g.vertexCount;
  for (let i = 0; i < B.cells; i++) {
    const u = x0 + i * w, v = u + w, l = Math.max(a, u), r = Math.min(c, v);
    if (r - l < 0.02) continue;
    const room: [number, number, number, number] | undefined = w < 31.5 ? [u, y0, v, y1] : undefined;
    const o: PaneOpts = { ...B.opts, seed: B.seeds[i], room, bars, flip: i % 2 ? !B.opts.flip : B.opts.flip };
    g.pane(fr, B.slot, l, b, r, t, z - (B.back ?? 0), o);
  }
  if (B.back) markBay(g.raw().nrm, v0, g.vertexCount);
}
