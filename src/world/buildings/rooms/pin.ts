// Per-pane encoding of pinned rooms, and the switch that lets kits rely on them.
import { ROOMS, roomInfo, roomSetOf } from './catalog';
import type { RoomId, RoomPin } from './catalog';

let live = false, held = ROOMS.length;
/** Whether the room library is present, so kits may replace modelled interiors with pinned rooms. */
export const roomsLive = () => live;
/** State for worker threads: 0 while off, otherwise how many rooms the loaded library holds. */
export const roomsHeld = () => (live ? held : 0);
export function setRoomsLive(on: boolean | number) { live = !!on; held = typeof on === 'number' && on ? on : ROOMS.length; }
/** Rooms appended after the first library, and what stands in for them while an older library is loaded. */
export const FIRST_LIBRARY = 92;
const OLDER: Partial<Record<RoomId, RoomId>> = { 'bak-kwa': 'dried-goods' };
/** Whether the loaded library holds this room. */
export const hasRoom = (id: RoomId) => roomInfo(id).code <= held;

/** [code, flags] stored in the spare tint channels of a pane. Left at 0 while the library is off, so a kit's own stand-in can claim the pane.
 * Flags: bit 0 flip, bit 1 open, bits 2-4 gain (0 = closed), bits 5-7 warmth (0 = default). */
export function packPin(o: RoomPin, seed: number): [number, number] {
  const r = live && o.pin ? roomInfo(hasRoom(o.pin) ? o.pin : OLDER[o.pin] ?? o.pin) : undefined;
  if (!r) return [0, 0];
  const flip = o.flip ?? (Math.floor(seed * 7.31) & 1) === 1;
  const g = o.closed ? 0 : 1 + Math.round((Math.min(1.5, Math.max(0.5, o.gain ?? 1)) - 0.5) * 6);
  const w = o.warm === undefined ? 0 : 1 + Math.round(Math.min(1, Math.max(0, o.warm)) * 6);
  return [r.code, (flip ? 1 : 0) | (o.open ? 2 : 0) | (g << 2) | (w << 5)];
}

/** Extent of a room behind an opening: at least the opening, kept near the room's own proportions. */
export function fitRoom(id: RoomId, s0: number, h0: number, s1: number, h1: number, ceiling = Infinity): [number, number, number, number] {
  const r = roomInfo(id), w = s1 - s0, aspect = r.width / r.height;
  const h = Math.min(31, Math.max(h1 - h0, Math.min(Math.max(r.height * 0.9, (w / aspect) * 0.8), Math.max(ceiling - h0, h1 - h0 + 0.6))));
  const want = Math.min(31, Math.max(w, h * aspect * 0.85)), pad = (want - w) / 2;
  return [s0 - pad, h0, s1 + pad, h0 + h];
}

/** Layout of the depth layers written by hero/mats/roomlayers.py. */
export const DEPTH_LAYOUT = 2;
/** Modelled fittings of a room are plain vertices tagged FIT_TAG + an index into FIT_SCANS. Their roughness byte holds warmth and finish. */
export const FIT_TAG = 80;
export const FIT_SCANS = ['none', 'timber', 'plaster', 'marble', 'limestone', 'granite', 'concrete', 'brick', 'tile', 'fabric', 'paint', 'bronze', 'steel-dark', 'steel-brushed', 'foliage', 'granite-polished', 'terracotta-floor', 'timber-painted'] as const;

/** Vertex tag of a pinned pane that closes a furnished bay. */
export const BAY_TAG = 60;
/** Patterns drawn on modelled interiors, carried in the material byte. */
export const BAY_PATTERN = { stock: 32, bottles: 33, books: 34, slats: 35, tiles: 36, planks: 37, brick: 38, cloth: 39, panels: 40, lamp: 41, bread: 42, eyewear: 43, trays: 44, print: 45, board: 46, gifts: 47 } as const;

/** Surface state (see Sink.save) for modelled interiors with baked light, graded beside pinned rooms. */
export function bayState(st: number[], pattern: number, gain: number, warm: number, scan = 127, lit = 0) {
  st[1] = pattern + lit * 64; st[6] = Math.min(255, Math.round(gain * 100)); st[7] = 16 + Math.round(Math.min(1, Math.max(0, warm)) * 200); st[9] = scan;
  return st;
}
/**
 * Vertex tag of a pinned pane graded for one building: the slot's `glow` colours its light at every hour,
 * and `zone` and `emit` scale its brightness by day and by night.
 */
export const GRADED_TAG = 61;
export function markGraded(nrm: Int8Array, from: number, to: number) { for (let v = from; v < to; v++) nrm[v * 4 + 3] = GRADED_TAG; }
/** Mark the panes emitted since vertex `from` as closing a furnished bay. */
export function markBay(nrm: Int8Array, from: number, to: number) { for (let v = from; v < to; v++) nrm[v * 4 + 3] = BAY_TAG; }

/** Relative level of rooms that are brighter or dimmer than the rest in street photos. */
export const ROOM_LEVEL: Partial<Record<RoomId, number>> = {
  'vacant-unit': 0.6, bar: 0.75, pub: 0.85, 'lounge-heritage': 1.0, reflexology: 0.8, 'studio-office': 0.85, 'tea-merchant': 0.9,
  minimart: 1.25, pharmacy: 1.2, goldsmith: 1.2, 'goldsmith-white': 1.25, 'fast-food': 1.15, zichar: 1.4, 'sushi-counter': 1.45, bakery: 1.25, homeware: 1.35, 'noodle-house': 1.15, 'kopi-neighbourhood': 1.1, 'drinks-kiosk': 1.15, 'phone-kiosk': 1.1, optician: 1.35, 'chinese-formal': 1.15, 'bak-kwa': 1.05,
};

/** Tallest an eatery's furnishings grow in a high hall, so menus and dishes keep their size. Infinity for other rooms. */
export function roomReach(id: RoomId) {
  const set = roomSetOf(id);
  return set === 'cafe' || set === 'restaurant' || set === 'kopitiam' ? roomInfo(id).height * 1.2 : Infinity;
}
/** Height of the furnishings of a room drawn h tall, as in bPinImg. */
export function roomTall(id: RoomId, h: number) {
  const rh = Math.round(h * 8) / 8;
  return Math.min(rh, Math.max(roomReach(id), rh * 0.5), Math.max(6.5, rh * 0.6));
}
/** Spans a pinned room is drawn in across an opening w x h, as in bPinImg. */
export function roomSpans(id: RoomId, w: number, h: number) {
  const r = roomInfo(id), tall = roomTall(id, h);
  const ratio = Math.round(w * 8) / 8 / tall / (r.width / r.height);
  return ratio > 2.4 ? Math.max(2, Math.floor(ratio * 1.15 + 0.5)) : 1;
}

const standIns = new WeakMap<object, Map<string, [number, number]>>();
/** Note pieces a kit stands against the glazing of `front`, emitted by `fn`. A modelled bay behind that glazing replaces them. */
export function standIn(g: { readonly indexCount: number }, front: string, fn: () => void) {
  const i0 = g.indexCount;
  fn();
  if (!live || g.indexCount === i0) return;
  let m = standIns.get(g);
  if (!m) standIns.set(g, (m = new Map()));
  m.set(front, [i0, g.indexCount - i0]);
}
export function takeStandIns(g: object) { const m = standIns.get(g); standIns.delete(g); return m; }

/** Whether a tenant's name marks a bak kwa shop. */
export const isBakKwa = (name: string) => live && hasRoom('bak-kwa') && /bak ?kwa|bee cheng hiang|肉乾|肉干/i.test(name);

/**
 * How a trading room is lit by day: [share of the full daytime lift, share of amber glow].
 * Coffee shops and casual eateries keep their lights on; other shops less so; warm lobbies glow amber.
 */
export function daylightOf(id: RoomId): [number, number] {
  const set = roomSetOf(id), warm = roomInfo(id).warm;
  if (set === 'dark' || set === 'plant') return [0, 0];
  if (set === 'home' || set === 'hotel') return [0.1, 0];
  if (set === 'kopitiam' || id === 'zichar' || id === 'fast-food' || id === 'indian-eatery') return [1, 0.2];
  if (set === 'lobby' && (warm >= 0.6 || id.startsWith('hotel'))) return [0.7, 1];
  return [0.25, 0.1];
}
/** Daylight profiles shared by modelled fittings: 0 unlit, 1 shop, 2 eatery, 3 amber lobby. */
export const LIT_PROFILES: [number, number][] = [[0, 0], [0.25, 0.1], [1, 0.2], [0.7, 1]];
export function litProfile(id: RoomId) {
  const [k, amber] = daylightOf(id);
  return k < 0.15 ? 0 : amber >= 1 ? 3 : k >= 1 ? 2 : 1;
}
