/** Who each commuter is, what they do and where they wait. Node-safe. */
import { BODY, CLIP, STYLES } from '../../../world/crowds/shared/contract';
import { choose, pick, rnd } from '../pedfit/scenes';
import { commuteAct, type CommuteName } from './acts';

export { rnd };
export type Role = 'phone' | 'wait' | 'queue' | 'talk' | 'listen' | 'look' | 'sit' | 'sitphone';

export const seated = (c: number) => c === CLIP.sit || c === CLIP.sitphone;
const STANDING = new Set<number>([CLIP.stand, CLIP.queue, CLIP.wait, CLIP.phone, CLIP.look, CLIP.talk, CLIP.watch]);
const SKIP = new Set(['staff', 'jogger', 'hawker', 'worship', 'spectator'].map((s) => STYLES.indexOf(s as never)));
/** Whether someone holding this clip can be given a commuter's part. */
export const takes = (clip: number, style: number, body: number) => (STANDING.has(clip) || seated(clip)) && !SKIP.has(style) && body !== BODY.child && body !== BODY.kit;

/** What a commuter does in place of a crowd clip. */
export function roleFor(clip: number, uid: number): Role {
  const r = rnd(uid, 3);
  if (clip === CLIP.sitphone) return r < 0.75 ? 'sitphone' : 'sit';
  if (clip === CLIP.sit) return r < 0.35 ? 'sitphone' : 'sit';
  if (clip === CLIP.queue) return 'queue';
  if (clip === CLIP.phone) return r < 0.9 ? 'phone' : 'wait';
  if (clip === CLIP.talk) return r < 0.6 ? 'talk' : 'listen';
  if (clip === CLIP.look || clip === CLIP.watch) return 'look';
  return r < 0.5 ? 'phone' : 'wait';
}
/** The crowd clip drawn for a role where the fitted bodies are not. */
export const clipFor = (r: Role): number => (r === 'sit' ? CLIP.sit : r === 'sitphone' ? CLIP.sitphone : r === 'phone' ? CLIP.phone : r === 'queue' ? CLIP.queue : r === 'talk' || r === 'listen' ? CLIP.talk : r === 'look' ? CLIP.look : CLIP.wait);

/** Where someone waits: on a platform, elsewhere in a station, or at a bus stop. */
export type Venue = 'platform' | 'station' | 'stop';
export interface Who {
  female: boolean; office: boolean; senior: boolean; skirt: boolean;
  /** Wears a backpack of their own, or could be given one. */
  packed: boolean; fits?: boolean;
}
export interface Scene {
  venue: Venue; hour: number;
  /** Which way the bus or train comes from: 1 right, -1 left, 0 ahead. */
  side: number;
  /** A companion on the right (1) or left (-1), and whether this one speaks. */
  mate?: number; lead?: boolean; share?: boolean;
  /** Room on the left for a suitcase, and how likely one is. */
  luggage?: number;
  /** Seen close by, where busy hands read best. */
  close?: boolean;
}
type Table = [CommuteName, number][];

/** Acts that read alike from a few metres off. */
const KIN: Partial<Record<CommuteName, string>> = {
  text: 'text', text2: 'text', qReady: 'text', scroll: 'scroll', scrollLow: 'scroll', call: 'call',
  pockets: 'pocket', fold: 'fold', qFold: 'fold', behind: 'behind', qBehind: 'behind',
  straps: 'pack', strapPhone: 'pack', hug: 'hug', hugPhone: 'hug', caseWait: 'case', casePhone: 'case', handbag: 'handbag', handbagPhone: 'handbag',
  shopper: 'shop', shopPhone: 'shop', luggage: 'suit', luggagePhone: 'suit',
  sPhone: 'sPhone', sPhoneBag: 'sPhone', sScroll: 'sPhone', sPhoneLow: 'sLow', sLean: 'sLow', sCross: 'sCross', sPhoneCross: 'sCross', sUpright: 'sUp', sEasy: 'sUp',
};
const kin = (a: string) => KIN[a as CommuteName] ?? a;

/** Chooses what one commuter does. `near` holds what neighbours are doing, so they seldom match. */
export function actFor(role: Role, uid: number, w: Who, S: Scene, near: readonly string[] = []): { act: CommuteName; flip: boolean } {
  const u = (k: number) => rnd(uid, 600 + k);
  const inside = S.venue !== 'stop', rush = (S.hour > 6.5 && S.hour < 10.5) || (S.hour > 16.5 && S.hour < 20);
  const done = (act: CommuteName, flip = u(9) < 0.5) => ({ act, flip });
  if (role === 'talk' || role === 'listen') {
    if (S.share) return done(role === 'talk' ? 'showPhone' : 'seePhone', false);
    return done(role === 'talk' ? pick(u(1), ['chat', 'chat2'] as const) : pick(u(1), ['listen', 'listen2'] as const));
  }
  const sit = role === 'sit' || role === 'sitphone';
  if (sit && S.mate) return done(S.lead ? 'sChat' : 'sListen', S.mate < 0);
  const f = w.female ? 1 : 0, m = 1 - f, off = w.office ? 1 : 0.3;
  const bag = w.fits && !w.packed && !w.senior ? (w.female ? 0.6 : 1) : 0;
  const lug = (S.luggage ?? 0) * (w.senior ? 0.3 : 1), hug = S.venue === 'platform' ? bag : 0;
  const wide = w.female ? 0.3 : 1, idle = S.close ? 0.4 : 1, legs = S.close ? 0.4 : 1;
  let T: Table;
  if (w.senior) {
    T = sit ? [['sUpright', 3], ['sBag', 1.5], ['sEasy', 1.5], ['sLean', m], ['sFold', 1], ['sPhone', 0.8]]
      : [['behind', 2.5], ['clasp', 2], ['fold', 1], ['shopper', 1.5], ['watch', 0.6 * idle], ['text', 1], ['qBehind', role === 'queue' ? 2 : 0]];
  } else if (role === 'sitphone') {
    T = [['sPhone', 3], ['sScroll', 1.5], ['sPhoneCross', (1.2 + f) * legs], ['sPhoneLow', 1.6 * wide], ['sPhoneBag', 1.5 * m + 0.5], ['sVideo', 1.2], ['sCall', 0.5]];
  } else if (role === 'sit') {
    T = [['sCross', 1.5 * legs], ['sLean', 1.8 * wide], ['sUpright', 1.2 + f], ['sEasy', 1.5], ['sFold', 1.5], ['sBag', 2.5 * (0.4 + f)], ['sBook', 0.6], ['sDrink', inside ? 0 : 0.8]];
  } else if (role === 'look') {
    T = [['board', 3], ['qBehind', 1.5], ['fold', 1], ['pockets', m]];
  } else if (role === 'phone') {
    T = [['text', 3], ['text2', 2], ['scroll', 1 + m], ['scrollLow', 1.5], ['video', 0.8], ['call', 0.8],
      ['strapPhone', 3 * bag], ['hugPhone', 1.2 * hug], ['casePhone', 2.5 * off * (0.4 + m)], ['handbagPhone', 2.5 * f], ['shopPhone', 1], ['luggagePhone', lug]];
  } else if (role === 'queue') {
    T = [['text', 3], ['text2', 1.5], ['scroll', 1.5], ['scrollLow', 1.2], ['qReady', 2], ['qFold', 1.6], ['qBehind', 0.8 * idle], ['peek', 0.8 * idle],
      ['straps', 1.8 * bag], ['strapPhone', 2.5 * bag], ['hug', 1.5 * hug], ['hugPhone', 1.5 * hug], ['caseWait', 1.5 * off * (0.4 + m)], ['casePhone', 1.8 * off], ['handbag', 1.2 * f], ['handbagPhone', 1.5 * f], ['luggage', lug]];
  } else {
    T = [['watch', idle], ['pockets', 0.5 + 1.5 * m], ['fold', 2], ['behind', idle], ['clasp', 0.6 + f], ['neck', 0.4 * idle], ['board', (inside ? 1 : 0.5) * idle],
      ['straps', 3 * bag], ['hug', 2 * hug], ['caseWait', 2.5 * off * (0.4 + m)], ['handbag', 2.5 * f], ['shopper', rush ? 0.6 : 1.5], ['luggage', lug],
      ['coffee', inside ? 0 : 1.2], ['takeaway', inside ? 0 : 0.8], ['fan', inside ? 0 : 0.5 * f]];
  }
  if (w.skirt) T = T.filter(([a]) => a !== 'pockets' && a !== 'scroll' && a !== 'caseWait' && a !== 'board');
  if (w.packed) T = T.filter(([a]) => a !== 'behind' && a !== 'qBehind' && a !== 'sBag' && a !== 'sPhoneBag');
  const taken = new Set(near.map(kin));
  const act = choose(u(2), T.map(([a, k]): [CommuteName, number] => [a, taken.has(kin(a)) ? k * 0.08 : k]));
  return done(act, commuteAct(act).sided && S.side ? S.side < 0 : u(9) < 0.5);
}

export interface Spot {
  x: number; y: number; z: number; h: number; role: Role; seat: number;
  /** Which way the bus or train comes from: 1 right, -1 left. */
  side: number;
  /** Index of a companion in the same list, and whether this one leads. */
  pair?: number; lead?: boolean; share?: boolean;
}

/** Share of a bus stop's places taken by hour. */
const CURVE = [0.15, 0.05, 0.03, 0.03, 0.05, 0.2, 0.5, 0.8, 1, 0.9, 0.65, 0.7, 0.75, 0.75, 0.75, 0.8, 0.8, 0.85, 1, 0.95, 0.75, 0.6, 0.5, 0.35];
export function busy(hour: number) {
  const h = ((hour % 24) + 24) % 24, i = Math.floor(h), f = h - i;
  return CURVE[i]! * (1 - f) + CURVE[(i + 1) % 24]! * f;
}

export interface Shelter { id: number; x: number; y: number; z: number; h: number; len: number; depth: number; style: number; n: number; low: boolean; spots: Spot[] }

/**
 * Places at a bus shelter, in the order they fill. Local -Z faces the road and +X points upstream, where the bus pulls in.
 * The layout follows src/world/roads/furniture/stops.ts.
 */
export function shelter(a: number[], id: number): Shelter {
  const [x, y, z, h, len, D, style, n, low, ...posts] = a as [number, number, number, number, number, number, number, number, number, ...number[]];
  const c = Math.cos(h), s = Math.sin(h), seed = id * 7919 + 13;
  const tshape = style === 1, pitched = style === 2;
  const cz = tshape ? 0.35 : D / 2 - 0.3, sz = tshape ? cz : cz - 0.42, front = -D / 2;
  const bays = Math.round(len / 3), twin = bays >= 5 && !pitched && !low, span = (len - 0.7) / bays;
  const taken: [number, number][] = [], spots: Spot[] = [];
  const clear = (u: number, v: number, gap: number) => {
    if (u > len / 2 - 1.4 && u < len / 2 - 0.4 && Math.abs(v - 0.05) < 1.05) return false;
    if (twin && u < -len / 2 + 1.4 && u > -len / 2 - 0.4 && Math.abs(v - 0.05) < 1.05) return false;
    if (pitched && Math.abs(v - (front + 0.45)) < 0.35) for (let i = 0; i <= bays; i++) if (Math.abs(u - (-len / 2 + 0.35 + i * span)) < 0.35) return false;
    for (let i = 0; i < posts.length; i += 2) if (Math.hypot(posts[i]! - u, posts[i + 1]! - v) < 0.5) return false;
    return taken.every(([p, q]) => Math.hypot(p - u, q - v) >= gap);
  };
  const put = (u: number, v: number, turn: number, role: Role, seat = 0) => {
    taken.push([u, v]);
    // The bus comes from upstream, on the right of anyone facing the road.
    spots.push({ x: x + u * c + v * s, y: y + 0.02, z: z - u * s + v * c, h: h + turn, role, seat, side: turn < -1.1 ? 0 : 1 });
    return spots.length - 1;
  };
  const pairUp = (a: number, b: number, share = false) => { spots[a]!.pair = b; spots[a]!.lead = true; spots[b]!.pair = a; if (share) spots[a]!.share = spots[b]!.share = true; };
  const benches: number[] = [];
  for (let i = bays - 1; i >= 0; i--) if (!(i === bays - 1 || (i === 0 && twin))) benches.push(-len / 2 + 0.35 + (i + 0.5) * span);
  // One person to a bench before anyone shares one.
  const seats: [number, number][] = [];
  for (const pass of [0, 1]) for (const [i, cx] of benches.entries()) seats.push([cx, (rnd(seed, i) < 0.5 ? 0.6 : -0.6) * (pass ? -1 : 1)]);
  const used = new Set<number>();
  const open = (u: number) => taken.every(([p, q]) => Math.hypot(p - u, q - sz - 0.03) >= 0.59);
  // A loose queue runs back under the edge of the roof from the head of the stop.
  const line: [number, number][] = [], loose: [number, number][] = [];
  const qv = front + 0.3, room = Math.max(front + 0.9, sz - 0.85);
  for (let q = 0, u = len / 2 - 1.8; q < 6 && u > -len / 2 + 1.5; q++, u -= 1.0 + rnd(seed, 20 + q) * 0.35) line.push([u, qv + rnd(seed, 30 + q) * 0.3]);
  const reach = Math.min(len - 3, 13);
  for (let t = 0; t < 80 && loose.length < 14; t++) {
    const u = len / 2 - 1.8 - rnd(seed, 100 + t) ** 1.15 * reach, v = front + 0.75 + rnd(seed, 200 + t) * Math.max(0.1, room - front - 0.75);
    if (loose.every(([p, q]) => Math.hypot(p - u, q - v) > 1.4)) loose.push([u, v]);
  }
  const order = 'sqlsqpslqslqslpslslslsl';
  let j = 0, pairs = 0;
  for (const w of order) {
    const r = rnd(seed, 300 + j), r2 = rnd(seed, 400 + j++), role: Role = r < 0.55 ? 'phone' : r < 0.93 ? 'wait' : 'look';
    const sit = () => {
      let q = seats.shift();
      while (q && (used.has(q[0] * 10 + q[1]) || !open(q[0] + q[1]))) q = seats.shift();
      if (!q) return false;
      used.add(q[0] * 10 + q[1]);
      put(q[0] + q[1], sz + 0.03, (r2 - 0.5) * 0.2, r < 0.55 ? 'sitphone' : 'sit', 0.46);
      return true;
    };
    if (w === 's' && sit()) continue;
    if (w === 'p') {
      // Two friends waiting together, on a bench or standing.
      const cx = benches.find((q) => !used.has(q * 10 + 0.6) && !used.has(q * 10 - 0.6) && open(q - 0.6) && open(q));
      if (cx !== undefined && (pairs++ + id) % 2 === 0) {
        used.add(cx * 10 + 0.6); used.add(cx * 10 - 0.6);
        pairUp(put(cx - 0.63, sz + 0.03, -0.15, 'sit', 0.46), put(cx + 0.03, sz + 0.03, 0.15, 'sit', 0.46));
        continue;
      }
      const k = loose.findIndex(([u, v]) => clear(u, v, 1) && clear(u - 0.95, v + 0.1, 1));
      if (k >= 0) {
        const [u, v] = loose.splice(k, 1)[0]!;
        if (r2 < 0.4) pairUp(put(u - 0.65, v, -0.3, 'talk'), put(u, v + 0.05, -0.1, 'listen'), true);
        else pairUp(put(u, v, 1.0, 'talk'), put(u - 0.95, v + 0.1, -1.0, 'listen'));
        continue;
      }
    }
    if (w === 'q' && line.length) {
      let p = line.shift();
      while (p && !clear(p[0], p[1], 0.8)) p = line.shift();
      const first = !spots.some((q) => q.role === 'queue');
      // Facing up the road for the bus, the body half turned toward it.
      if (p) { put(p[0], p[1], first ? -0.6 : -1.0 + (r2 - 0.5) * 0.6, 'queue'); continue; }
    }
    let p = loose.shift();
    while (p && !clear(p[0], p[1], 1.1)) p = loose.shift();
    if (p) put(p[0], p[1], -0.6 + r2 * 0.9, role);
    else sit();
  }
  return { id, x, y, z, h, len, depth: D, style, n, low: !!low, spots };
}

/** People a shelter holds at this hour. */
export const wanted = (S: Shelter, hour: number, more: number) => Math.min(S.spots.length, Math.round(Math.min(14, 4 + S.n * 0.5, S.len * 0.75) * busy(hour) * more));

export interface Waiting {
  x: number; y: number; z: number; h: number; uid: number;
  /** Nobody stands here yet, so the queue starts on the spot. */
  empty?: boolean;
  /** How far behind the head of the queue this person stands. */
  late?: number;
}

export const doorKey = (x: number, z: number) => Math.round(x * 20) * 1e6 + Math.round(z * 20);

/**
 * How far forward of each authored door spot the head of its queue stands. Stations scatter their spots from a known
 * least distance off the screen doors, so the foremost spot on a side shows where the doors are.
 */
export function doorSteps(id: string, spots: readonly { pos: { x: number; y: number; z: number }; heading: number; seatHeight?: number; pose?: string }[]) {
  const out = new Map<number, number>();
  if (!platform(id)) return out;
  const least = id.includes(':raffles-place:') ? 1.2 : id.includes(':bayfront:') ? 1.4 : 1.5;
  const list = spots.filter((q) => !q.seatHeight && (q.pose === 'wait' || q.pose === 'phone'));
  const ahead = (q: (typeof list)[number]) => -Math.sin(q.heading) * q.pos.x - Math.cos(q.heading) * q.pos.z;
  const face = (q: (typeof list)[number]) => Math.round(q.heading * 10) * 1000 + Math.round(q.pos.y);
  const front = new Map<number, { at: number; n: number }>();
  for (const q of list) {
    const f = front.get(face(q)) ?? front.set(face(q), { at: -Infinity, n: 0 }).get(face(q))!;
    f.at = Math.max(f.at, ahead(q)); f.n++;
  }
  for (const q of list) {
    const f = front.get(face(q))!, k = doorKey(q.pos.x, q.pos.z);
    const off = f.at - ahead(q) + least;
    out.set(k, f.n < 6 ? 0 : Math.max(0, Math.min(1.8, off - 1.05 - rnd(k | 0, 49) * 0.3)));
  }
  return out;
}

/**
 * Lines up commuters beside platform doors, the way Singapore queues form on either side of a door.
 * `wait` holds the heads of the queues; `free` says whether someone can stand there.
 */
export type Queued = Spot & { uid: number; after: number };
export function queues(wait: Waiting[], share: number, free: (x: number, y: number, z: number) => boolean, taken: Waiting[] = wait): Queued[] {
  const out: Queued[] = [], heads: Waiting[] = [];
  const clear = (x: number, y: number, z: number, gap = 0.6) => {
    for (const L of [taken, out] as { x: number; y: number; z: number }[][]) for (const o of L) if (Math.abs(o.y - y) < 1 && Math.hypot(o.x - x, o.z - z) < gap) return false;
    return free(x, y, z);
  };
  for (const w of wait) {
    if (rnd(w.uid, 50) >= (w.empty ? share * 0.25 : share)) continue;
    if (heads.some((o) => Math.abs(o.y - w.y) < 1 && Math.hypot(o.x - w.x, o.z - w.z) < (w.empty ? 2 : 1.2))) continue;
    if (w.empty && !clear(w.x, w.y, w.z, 1.3)) continue;
    heads.push(w);
    const late = w.late ?? 0, r = rnd(w.uid, 51);
    // Mostly one or two behind the first; now and then three.
    const n = Math.max(0, Math.min(3, (w.empty ? 0 : 1) + Math.floor(r + share * 0.6) + (rnd(w.uid, 55) < share * 0.2 ? 1 : 0) - (late > 0.6 ? 1 : 0)));
    const fx = -Math.sin(w.h), fz = -Math.cos(w.h);
    let back = 0, side = 0;
    const drift = rnd(w.uid, 52) < 0.5 ? 1 : -1, slant = rnd(w.uid, 53) < 0.5 ? 0.25 + rnd(w.uid, 54) * 0.2 : 0;
    for (let q = 0; q <= n; q++) {
      if (q) {
        back += 0.66 + rnd(w.uid, 60 + q) * 0.18;
        // Some lines slant off to one side, the rest stagger a little, so none stands ruler-straight.
        side = slant ? side + drift * slant * 0.8 : drift * (q % 2 ? 1 : -0.5) * (0.12 + rnd(w.uid, 70 + q) * 0.22);
      }
      if (!q && !w.empty) continue;
      const x = w.x - fx * back - fz * side, z = w.z - fz * back + fx * side;
      if (q && !clear(x, w.y, z)) break;
      // Whoever stands off to one side turns a little back toward the line.
      const turn = (slant ? drift * 0.25 : side * 0.8) + (rnd(w.uid, 80 + q) - 0.5) * (q ? 0.8 : 0.4);
      out.push({ x, y: w.y, z, h: w.h + turn, role: 'queue', seat: 0, side: 0, uid: (0x50000000 + w.uid * 4 + q) >>> 0, after: w.empty ? 0 : w.uid });
    }
  }
  return out;
}

/** Moves seated people onto their bench and down onto its top: forward and up, in metres. */
export const seatFit = (id: string): [number, number] => (id.startsWith('transit:raffles-place:') ? [-0.07, -0.02] : [0, 0]);

/** Whether a group waits at platform doors. */
export const platform = (id: string) => /:(upper|lower|platform)$/.test(id);
