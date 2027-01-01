// Built pieces of the Singapore River banks, after photographs of Boat Quay, Clarke Quay and the civic bank.
import type { CrowdSpot } from '../../../crowds/api';
import { add, Bank, Fr, len, lift, M, mix, neg, norm, Pen, rng, sub, sub4, TOP, UP, WATER, type Rect, type Rng, type Strip, type V } from './kit';
import { T } from './rects';

export const RUBBLE: Strip = { t: T.rubble, w: 20.4, h: 3.12 };
export const RUBBLE2: Strip = { t: T.rubble2, w: 20.4, h: 3.12 };
export const COURSE: Strip = { t: T.course, w: 20.4, h: 3.12 };
export const SEAT: Strip = { t: T.seat, w: 20.4, h: 1.84 };
export const COPING: Strip = { t: T.coping, w: 20.4, h: 0.56 };
export const HEDGE: Strip = { t: T.hedge, w: 20.4, h: 1.24 };
export const BLOOM: Strip = { t: T.bloom, w: 20.4, h: 1.24 };
export const PLASTER: Strip = { t: T.plaster, w: 20.4, h: 1.84 };
export const STRING: Strip = { t: T.string, w: 10.2, h: 0.56 };
export const DECK: Strip = { t: T.deck, w: 5, h: 1.85 };
/** Height at which the bottom of a wall strip sits. */
export const FOOT = TOP - 3.12;
/** v of seating row i in SEAT. */
export const seatRow = (i: number) => Math.max(0, 1.84 - ((i % 4) + 1) * 0.48 + 0.04);

export const WHITE = 0xe4e6e8, IRON = 0x34373a, STEEL = 0x6d7074, DARK = 0x4a4743, GRANITE = 0x6c6964;

export interface Site {
  /** Solid masonry and frames. */
  g: Pen;
  /** Cut-outs and small dressing. */
  c: Pen;
  fine: boolean;
  /** Tone of the masonry. */
  tone: number;
  people: CrowdSpot[];
  /** Rings kept clear of onlookers. */
  keep: [number, number][][];
  /** Whether a point over the water stays clear of the course and moored boats. */
  wet(p: V, r?: number): boolean;
  tree(p: V, r: number): boolean;
}

export const ring = (f: Fr, x0: number, z0: number, x1: number, z1: number): [number, number][] =>
  [f.p(x0, 0, z0), f.p(x1, 0, z0), f.p(x1, 0, z1), f.p(x0, 0, z1)].map((p) => [p[0], p[2]]);

export function person(S: Site, p: V, dir: V, pose: CrowdSpot['pose'] = 'watch', seat?: number) {
  S.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(-dir[0], -dir[2]), pose, ...(seat ? { seatHeight: seat } : {}) });
}

// ---------------------------------------------------------------- walls

/** Sheer rubble wall under a heavy dark coping, with the pale string course of the river walls. */
export function sheer(S: Site, B: Bank, s0: number, s1: number, o: { face: number; back: number; strip: Strip; course?: boolean; batter?: number; tint?: number }) {
  const { g } = S, f = o.face, bt = o.batter ?? 0.12, top = TOP + 0.08, cop = 0.26;
  const y1 = top - cop;
  g.ink(o.tint ?? 0xffffff, S.tone, 0.9);
  g.band(B, s0, s1, [f - bt, FOOT], [f, y1], o.strip, 0, 0.85, 1.0, 0, y1 - FOOT);
  // Shade under the overhanging coping.
  g.ink(0xffffff, S.tone * 0.5, 0.9);
  g.band(B, s0, s1, [f - 0.015, y1 - 0.1], [f - 0.012, y1], o.strip, y1 - FOOT - 0.1, 1, 0.8, 0, y1 - FOOT);
  g.ink(0xffffff, 1.0, 0.85);
  g.band(B, s0, s1, [f - 0.14, y1], [f - 0.14, top], COPING, 0.1, 0.8, 1.1);
  g.use(M.deck, 0x55534f, 0.85);
  g.band(B, s0, s1, [f, y1], [f - 0.14, y1], undefined, 0, 0.5);
  g.band(B, s0, s1, [f - 0.14, top], [f + 0.7, top]);
  if (o.back > f + 0.7) { g.use(M.deck, GRANITE, 0.85); g.band(B, s0, s1, [f + 0.7, top - 0.03], [o.back, top - 0.03]); }
  if (o.course) {
    // Pale dressed band a little under the coping, broken every so often.
    for (let s = s0 + 0.5; s < s1 - 3; s += 24) {
      const e = Math.min(s1 - 0.5, s + 21), ya = y1 - 0.44, yb = y1 - 0.18, d = f - bt * 0.2 - 0.07;
      g.ink(0xffffff, 0.9, 0.85);
      g.band(B, s, e, [d, ya], [d, yb], STRING, 0.1, 0.9, 1.08, 0, 0.45);
      g.use(M.deck, 0xa8a49c, 0.85);
      g.band(B, s, e, [d, yb], [d + 0.14, yb]);
      g.band(B, s, e, [d + 0.14, ya], [d, ya], undefined, 0, 0.5);
      g.ink(0xffffff, S.tone * 0.55, 0.9);
      g.band(B, s, e, [f - bt * 0.22 - 0.012, ya - 0.09], [f - bt * 0.2 - 0.012, ya], o.strip, ya - FOOT - 0.09, 1, 0.8, 0, ya - FOOT);
    }
  }
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) { g.ink(0xffffff, S.tone, 0.9); g.cap(B, s, f - bt, Math.max(o.back, f + 0.7), FOOT, top, dir, o.strip); }
}

/** Battered embankment of stepped granite courses, as along Boat Quay. `shape` gives the foot and the setback per course at `s`. */
export function embank(S: Site, B: Bank, s0: number, s1: number, shape: (s: number) => [number, number], back: number, o: { n?: number; tint?: number; marks?: number[]; ends?: [boolean, boolean] } = {}) {
  const { g } = S, n = o.n ?? 7, tint = o.tint ?? 0xffffff, top = TOP + 0.05, rise = 0.4, y0 = top - n * rise;
  const cuts = [...B.cuts(s0, s1, COURSE.w), ...(o.marks ?? []).filter((m) => m > s0 + 0.05 && m < s1 - 0.05)].sort((a, b) => a - b).filter((c, i, l) => !i || c - l[i - 1] > 0.05);
  const edge = (s: number) => { const [f, k] = shape(s); return f + (n - 1) * k + 0.06; };
  for (let i = 0; i < n; i++) {
    const d = (s: number) => { const [f, k] = shape(s); return f + i * k; }, ya = i ? y0 + i * rise : FOOT, yb = y0 + (i + 1) * rise;
    const row = n - 1 - i, v1 = 3.12 - row * 0.4 + 0.04 - 0.01, v0 = Math.max(0, v1 - (i ? 0.38 : yb - ya));
    g.ink(tint, S.tone, 0.9);
    g.sweep(B, cuts, (s) => [[d(s), ya], [d(s) + 0.06, yb]], COURSE, v0, 0.8, 1.08, i, Math.min(3.12, v1));
    if (i < n - 1) { g.use(M.deck, i < 2 ? 0x5a584e : 0x7a766e, 0.9); g.sweep(B, cuts, (s) => [[d(s) + 0.06, yb], [d(s) + shape(s)[1], yb]], undefined, 0, 1.1, 0.6); }
    for (const [j, s, dir] of [[0, s0, -1], [1, s1, 1]] as const) if (o.ends?.[j] ?? true) { g.ink(tint, S.tone, 0.9); g.cap(B, s, d(s), Math.max(back, edge(s) + 0.5), ya, yb, dir, COURSE, v0, 0.9); }
  }
  g.use(M.deck, 0x77736c, 0.85);
  g.sweep(B, cuts, (s) => [[edge(s), top], [edge(s) + 0.5, top]]);
  g.use(M.deck, 0x7a6258, 0.85); g.sweep(B, cuts, (s) => [[edge(s) + 0.5, top - 0.01], [Math.max(back, edge(s) + 0.5), top - 0.01]]);
  return edge;
}

/** Broad seating steps of dressed granite on a low plinth. */
export function seating(S: Site, B: Bank, s0: number, s1: number, face: number, back: number, n = 6, tread = 0.7, low = WATER + 0.45, plinth = 0, top = TOP + 0.05) {
  const { g } = S, rise = (top - low) / (n - 1);
  const at = (i: number) => face + i * tread + (i ? plinth : 0);
  for (let i = 0; i < n; i++) {
    const d = at(i), yb = low + i * rise, ya = i ? yb - rise : FOOT, v0 = seatRow(i), v1 = Math.min(1.84, v0 + 0.42);
    g.ink(i ? 0xffffff : 0xb0aa9c, S.tone * (i ? 1 : 0.95), 0.9);
    g.band(B, s0, s1, [d, ya], [d, yb - 0.06], SEAT, v0, 0.78, 1.05, i, v1);
    g.use(M.deck, i ? 0xb4afa6 : 0x8a867a, 0.85);
    g.band(B, s0, s1, [d - 0.03, yb - 0.06], [d - 0.03, yb], undefined, 0, 1.0, 1.15);
    const e = i < n - 1 ? at(i + 1) : Math.max(back, d + 0.6);
    g.band(B, s0, s1, [d - 0.03, yb], [e, yb], undefined, 0, 1.05, 0.78);
    for (const [s, dir] of [[s0, -1], [s1, 1]] as const) { g.ink(0xffffff, S.tone, 0.9); g.cap(B, s, d, e, FOOT, yb, dir, COURSE, 0, 1); }
  }
  return at(n - 1);
}

/** A flight of steps built out from the wall, with flights of half steps and seated onlookers. */
export function grandSteps(S: Site, B: Bank, a: number, b: number, o: { face: number; back?: number; n?: number; tread?: number; low?: number; plinth?: number; flights?: number[]; sitters?: number; rail?: boolean; seed?: number; railCol?: number }) {
  const n = o.n ?? 7, tr = o.tread ?? 0.8, low = o.low ?? WATER + 0.5, pl = o.plinth ?? 0;
  const e = seating(S, B, a, b, o.face, o.back ?? 1, n, tr, low, pl);
  const rise = (TOP + 0.05 - low) / (n - 1), fl = o.flights ?? [];
  if (o.rail !== false) {
    let p = a;
    for (const s of [...fl].sort((x, y) => x - y)) { rail(S, B, p, s - 1.6, e + 0.4); p = s + 1.6; }
    rail(S, B, p, b, e + 0.4);
  }
  for (const s of fl) {
    const f = B.frame(s, o.face + pl, 0);
    S.g.use(M.deck, 0xa8a398, 0.85);
    for (let i = 1; i < n; i++) S.g.box(f, -1.3, low + (i - 1) * rise, i * tr - tr / 2, 1.3, low + (i - 0.5) * rise, i * tr, 0.75, 1.08, 2);
    for (const x of [-1.4, 1.4]) railLine(S, f.p(x, low, tr * 0.4), f.p(x, TOP, (n - 1) * tr + 0.2), o.railCol ?? 0xc4c8cc);
  }
  if (o.sitters) {
    const R = rng(o.seed ?? a);
    for (let s = a + 1.5; s < b - 1.5; s += R.r(0.8, 2.4) / o.sitters) {
      if (fl.some((t) => Math.abs(t - s) < 2)) continue;
      const i = 2 + R.i(n - 3);
      person(S, B.p(s, o.face + pl + i * tr + 0.12, low + i * rise - 0.42), B.n(s), R() < 0.45 ? 'sitCheer' : 'sit', 0.42);
    }
  }
  return e;
}

// ---------------------------------------------------------------- railings

/** Cast post with collars and a ball finial. */
export function finial(g: Pen, p: V, h = 1.05, k = 1) {
  g.g.tube(p, lift(p, h + 0.1), 0.065 * k, 0.055 * k, 6);
  g.g.round(lift(p, h + 0.1), [[0.04 * k, 0], [0.11 * k, 0.07 * k], [0.1 * k, 0.15 * k], [0.01, 0.22 * k]], 6, 0.85, 1.1);
  g.g.round(p, [[0.11 * k, 0], [0.11 * k, 0.08], [0.06 * k, 0.12]], 5);
}

/** Three-bar cast railing with ball finials. */
export function rail(S: Site, B: Bank, s0: number, s1: number, d: number, y = TOP + 0.05, col = WHITE) {
  if (s1 - s0 < 1) return;
  const { g } = S;
  g.use(M.plain, col, 0.5, 1.15);
  const cs = B.cuts(s0, s1);
  for (let i = 0; i + 1 < cs.length; i++) for (const h of [0.32, 0.68, 1.04]) g.bar(B.p(cs[i], d, y + h), B.p(cs[i + 1], d, y + h), 0.075, 0.075);
  const n = Math.max(1, Math.round((s1 - s0) / 2.4));
  for (let i = 0; i <= n; i++) {
    const p = B.p(s0 + ((s1 - s0) * i) / n, d, y);
    g.g.tube(p, lift(p, 1.14), 0.065, 0.055, 5);
    g.g.round(lift(p, 1.14), [[0.04, 0], [0.11, 0.09], [0.02, 0.2]], 5);
  }
}

/** Straight railing between two floor points. `heavy` gives the chunky cast iron of the civic landings. */
export function railLine(S: Site, a: V, b: V, col = WHITE, h = 1.0, heavy = false, bars = [0.35, 0.68, 1]) {
  const { g } = S, L = len(sub(b, a));
  if (L < 0.2) return;
  g.use(col === WHITE ? M.plain : M.vivid, col, 0.5, col === WHITE ? 1.25 : 1.05);
  const w = heavy ? 0.1 : 0.09;
  for (const k of bars) {
    if (heavy) g.g.tube(lift(a, h * k), lift(b, h * k), w / 2, w / 2, 6);
    else g.bar(lift(a, h * k), lift(b, h * k), w);
  }
  const n = Math.max(1, Math.round(L / 2.6));
  for (let i = 0; i <= n; i++) {
    const p = mix(a, b, i / n);
    if (heavy) {
      finial(g, p, h, 1.05);
      for (const k of bars) g.g.round(lift(p, h * k - 0.08), [[0.06, 0], [0.1, 0.04], [0.1, 0.12], [0.06, 0.16]], 5);
    } else g.bar(p, lift(p, h + 0.08), 0.1);
  }
}

/** Row of short dark posts along the Boat Quay edge. */
export function posts(S: Site, B: Bank, s0: number, s1: number, at: number | ((s: number) => number), y = TOP + 0.05) {
  if (s1 - s0 < 1) return;
  const d = (s: number) => (typeof at === 'number' ? at : at(s));
  S.c.ink(0xffffff, 1.1);
  const n = Math.max(1, Math.round((s1 - s0) / 2.4));
  for (let i = 0; i < n; i++) { const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n; S.c.card(B.p(a, d(a), y), B.p(b, d(b), y), 1.1, T.railB); }
}

/** Squat domed bollards on the coping, as east of Clarke Quay. */
export function domes(S: Site, B: Bank, s0: number, s1: number, d: number, every = 4) {
  S.g.use(M.metal, 0x55565a, 0.6, 1.15, 0.3);
  for (let s = s0 + 1.5; s < s1 - 0.8; s += every) S.g.g.round(B.p(s, d, TOP + 0.06), [[0.36, 0], [0.33, 0.13], [0.24, 0.27], [0.11, 0.36], [0.01, 0.39]], 10, 0.7, 1.35);
}

/** Strip of mown lawn behind a low kerb. */
export function lawn(S: Site, B: Bank, s0: number, s1: number, d0: number, d1: number, y = TOP + 0.05) {
  if (s1 - s0 < 1) return;
  const g = S.g, L: Strip = { t: T.lawn, w: 4, h: 4 }, top = y + 0.12;
  g.use(M.deck, 0x8a867e, 0.85);
  g.band(B, s0, s1, [d0, y - 0.05], [d0, top + 0.03], undefined, 0, 0.8, 1.05);
  g.band(B, s0, s1, [d0, top + 0.03], [d0 + 0.18, top + 0.03]);
  g.ink(0xffffff, 1.4, 0.95);
  for (let d = d0 + 0.18; d < d1 - 0.01; d += 4) g.band(B, s0, s1, [d, top], [Math.min(d1, d + 4), top], L, 0, 0.95, 1.05);
  g.use(M.deck, 0x8a867e, 0.85);
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) g.cap(B, s, d0, d1, y - 0.05, top, dir);
}

/** Clipped hedge with a solid body and a crisp top, standing on `y`. */
export function hedgeRun(S: Site, B: Bank, s0: number, s1: number, d: number, y: number, h = 1.0, bloom = false, w = 1.0) {
  if (s1 - s0 < 1) return;
  const { g, c } = S, strip = bloom ? BLOOM : HEDGE, body = h * 0.82;
  g.ink(0xffffff, 1.0, 0.95);
  const L0 = g.lift; g.lift = 0.3;
  g.band(B, s0, s1, [d + 0.08, y], [d + 0.12, y + body], HEDGE, 0.02, 0.75, 1.05, 0, 0.9);
  g.lift = L0;
  g.band(B, s0, s1, [d + 0.12, y + body], [d + w, y + body], strip, 0.3, 0.9, 0.9, 0, 0.9);
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) g.cap(B, s, d + 0.08, d + w, y, y + body, dir, HEDGE, 0, 0.85);
  c.ink(0xffffff, 1.1, 0.95);
  const cs = B.cuts(s0, s1, strip.w);
  for (let i = 0; i + 1 < cs.length; i++) {
    const p = cs[i], q = cs[i + 1], t0 = Math.floor(((p + q) / 2) / strip.w) * strip.w, n = norm(add(B.n(p), UP, 0.4));
    c.card(B.p(p, d, y), B.p(q, d, y), h, sub4(strip.t, (p - t0) / strip.w, 0, (q - t0) / strip.w, 1), 0.8, 1.1, false, n);
    c.card(B.p(p, d + w * 0.5, y + 0.12), B.p(q, d + w * 0.5, y + 0.12), h * 0.95, sub4(strip.t, (q - t0) / strip.w, 0, (p - t0) / strip.w, 1), 0.85, 1.1, false, n);
  }
}

/** Clipped hedge in a low stone kerb. */
export function hedge(S: Site, B: Bank, s0: number, s1: number, d: number, h = 1.0, bloom = false, y = TOP, kerb = 0.3) {
  if (s1 - s0 < 2) return;
  const { g } = S, w = 1.0;
  g.ink(0xffffff, 0.85, 0.9); g.band(B, s0, s1, [d - 0.1, y - 0.1], [d - 0.1, y + kerb], STRING, 0.05, 0.75, 1.05, 0, 0.5);
  g.use(M.deck, 0x807c74, 0.9); g.band(B, s0, s1, [d - 0.1, y + kerb], [d + w, y + kerb]);
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) g.cap(B, s, d - 0.1, d + w, y - 0.1, y + kerb, dir);
  hedgeRun(S, B, s0, s1, d, y + kerb - 0.03, h, bloom, w);
}

export function shrub(S: Site, p: V, w: number, h: number, R: Rng, kinds: Rect[] = [T.bush, T.bush2, T.leafy, T.palm, T.tuft]) {
  const t = R.pick(kinds), a = R() * 3;
  S.c.ink(0xffffff, R.r(0.85, 1.05), 0.9);
  for (let i = 0; i < 3; i++) {
    const r: V = [Math.cos(a + i * 1.047) * w / 2, 0, Math.sin(a + i * 1.047) * w / 2];
    S.c.card(sub(p, r), add(p, r), h, t, 0.7, 1.15, true, norm([r[2] * 1.2, 0.6, -r[0] * 1.2]));
  }
}

export function pot(S: Site, p: V, R: Rng, k = 1) {
  S.g.use(M.plain, R.pick([0x8a5a44, 0x6e6a64, 0xa8a294, 0x4a4c4e]), 0.8);
  S.g.g.round(p, [[0.22 * k, 0], [0.3 * k, 0.5 * k], [0.32 * k, 0.56 * k]], 8, 0.7, 1);
  shrub(S, lift(p, 0.45 * k), 1.1 * k, 1.0 * k, R);
}

// ---------------------------------------------------------------- fittings

export function lifeRing(S: Site, f: Fr, x = 0, z = 0) {
  S.g.use(M.plain, 0xc8c8c2, 0.6); S.g.box(f, x - 0.42, 0.2, z - 0.03, x + 0.42, 1.04, z + 0.06);
  S.g.ink(0xffffff, 1.0, 0.6); S.g.card(f.p(x - 0.4, 0.22, z - 0.05), f.p(x + 0.4, 0.22, z - 0.05), 0.8, T.ring);
  buoy(S, f.p(x, 0.62, z - 0.12), f.out, 0.25);
}

/** Orange life buoy with white bands. */
export function buoy(S: Site, c: V, axis: V, r = 0.36) {
  S.g.use(M.vivid, 0xc85a34, 0.6, 1.05); S.g.g.torus(c, axis, r, r * 0.28, 14, 6);
  const s = norm([-axis[2], 0, axis[0]]);
  S.g.use(M.plain, 0xe8e8e4, 0.6, 1.1);
  for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const p = add(add(c, s, i * r * 0.707), UP, j * r * 0.707), t = norm(add(add([0, 0, 0], s, -j), UP, i));
    S.g.g.tube(add(p, t, -0.06), add(p, t, 0.06), r * 0.3, r * 0.3, 6);
  }
}

/** Slim lamp column with a pale head, as along the civic promenade. */
export function column(S: Site, p: V, h = 6, head = 0xd8c890, r = 0.14) {
  const g = S.g.g, n = 8;
  S.g.use(M.metal, 0x6a6e72, 0.5, 1, 0.3); g.tube(p, lift(p, h), r, r * 0.9, n);
  S.g.use(M.plain, head, 0.4, 1.1); g.tube(lift(p, h), lift(p, h + 1.3), r * 0.92, r * 0.92, n);
  S.g.use(M.metal, 0x3a3c3e, 0.5, 1, 0.4); g.round(lift(p, h + 1.3), [[r, 0], [0.01, 0.1]], n);
}

/** Black heritage lamp standard with twin lanterns. */
export function standard(S: Site, f: Fr, h = 4.2) {
  const g = S.g.g, p = f.o, n = S.fine ? 6 : 4;
  S.g.use(M.metal, 0x2a2d2c, 0.55, 1, 0.4);
  g.round(p, [[0.24, 0], [0.2, 0.5], [0.1, 0.9]], n); g.tube(lift(p, 0.8), lift(p, h), 0.09, 0.06, n);
  S.g.bar(f.p(-0.6, h - 0.3, 0), f.p(0.6, h - 0.3, 0), 0.07);
  for (const x of [-0.6, 0.6]) {
    S.g.use(M.plain, 0xd8d2bc, 0.3); g.round(f.p(x, h - 0.3, 0), [[0.1, 0], [0.2, 0.45]], n);
    S.g.use(M.metal, 0x2a2d2c, 0.55, 1, 0.4); g.round(f.p(x, h + 0.15, 0), [[0.26, 0], [0.02, 0.25]], n);
  }
}

export function culvert(S: Site, B: Bank, s: number, face: number) {
  const f = B.frame(s, face, WATER - 0.2), g = S.g;
  g.use(M.concrete, 0x9c978c, 0.9);
  g.box(f, -0.9, 0, -0.25, -0.55, 1.3, 0.2, 0.7, 1, 18); g.box(f, 0.55, 0, -0.25, 0.9, 1.3, 0.2, 0.7, 1, 18);
  g.box(f, -1.0, 1.3, -0.3, 1.0, 1.65, 0.2, 0.9, 1.05, 34);
  g.ink(0xffffff, 0.9, 0.9); g.card(f.p(-0.55, 0, -0.04), f.p(0.55, 0, -0.04), 1.3, sub4(T.culvert, 0.25, 0.05, 0.75, 0.7));
}

export function tyres(S: Site, f: Fr, xs: number[], y: number, z: number, r = 0.32) {
  for (const x of xs) {
    S.g.use(M.rubber, 0x222222, 0.9);
    S.g.g.torus(f.p(x, y, z - r * 0.4), f.out, r, r * 0.4, 12, 6);
    S.g.use(M.plain, 0x5a5040, 1); S.g.bar(f.p(x, y + r, z - r * 0.3), f.p(x, y + r + 0.5, z), 0.05);
  }
}

// ---------------------------------------------------------------- stairs and landings

/** Stair running down along the face of a wall to a landing. `f` sits on the wall face at quay level. */
export function sideStair(S: Site, f: Fr, dir: number, depth = 1.5, strip = RUBBLE2, railCol = WHITE, foot = 3, tread = 0xa6a196) {
  const run = 5.2, g = S.g, n = S.fine ? 14 : 8, go = run / n, drop = TOP - (WATER + 0.4), rise = drop / n, lo = FOOT - TOP, base = lo;
  const X = (a: number, b: number): [number, number] => (dir > 0 ? [a, b] : [-b, -a]);
  const blk = (a: number, b: number, y: number, u: number) => {
    const [x0, x1] = X(a, b);
    g.ink(0xffffff, S.tone * 0.85, 0.9); g.block(f, x0, lo, -depth, x1, y - 0.08, 0.3, strip, u, 0.8, 1, 2, base);
    g.use(M.deck, tread, 0.85); g.box(f, x0 - 0.03, y - 0.1, -depth - 0.04, x1 + 0.03, y, 0.3, 0.9, 1.05, 2);
  };
  blk(-1.8, 0, 0.08, 0);
  for (let i = 1; i < n; i++) blk((i - 1) * go, i * go, 0.08 - i * rise, 1.8);
  blk((n - 1) * go, run + foot, 0.08 - drop, 6);
  const z = -depth + 0.1, P = (x: number, y: number, zz = z) => f.p(x * dir, y, zz);
  railLine(S, P(-1.7, 0.08, 0.2), P(-1.7, 0.08), railCol); railLine(S, P(-1.7, 0.08), P(0, 0.08), railCol); railLine(S, P(0, 0.08), P(run, 0.08 - drop), railCol);
  tyres(S, f, [dir * (run + 0.8), dir * (run + foot - 0.7)], 0.08 - drop - 0.1, -depth);
  g.use(M.metal, IRON, 0.6, 1, 0.3);
  for (const x of [run + 0.8, run + foot - 0.7]) g.g.round(P(x, 0.08 - drop, -depth + 0.35), [[0.14, 0], [0.11, 0.3], [0.17, 0.38], [0.01, 0.45]], 6);
}

/** Narrow stair straight out from the embankment between cheek walls. `f` sits on the top edge. */
export function frontStair(S: Site, f: Fr, run = 3.4, w = 2.0) {
  const g = S.g, n = S.fine ? 14 : 8, drop = TOP - (WATER + 0.25), lo = FOOT - TOP, hw = w / 2;
  for (let i = 0; i < n; i++) {
    const z1 = -(run * i) / n, z0 = -(run * (i + 1)) / n, y = -(drop * (i + 1)) / n;
    g.use(M.deck, i > n * 0.7 ? 0x5e5c52 : 0x8a857c, 0.9, 0.92 + (i % 3) * 0.05);
    g.box(f, -hw, y - drop / n - 0.02, z0, hw, y, z1 + 0.02, 0.6, 1.1, 14);
  }
  // Cheek walls slope with the flight.
  for (const sg of [-1, 1]) {
    const xa = sg * hw, xb = sg * (hw + 0.4), [x0, x1] = sg > 0 ? [xa, xb] : [xb, xa];
    const t0 = 0.45, t1 = -drop + 0.5;
    g.ink(0xffffff, S.tone * 0.9, 0.9);
    const u0 = 0.3, u1 = 0.3 + (run + 0.4) / COURSE.w, va = sub4(COURSE.t, u0, 0, u1, 1), vb = (t1 - lo) / (t0 - lo), vt = va[1] + (va[3] - va[1]) * vb;
    g.g.face([f.p(x1, lo, -run), f.p(x1, lo, 0.4), f.p(x1, t0, 0.4), f.p(x1, t1, -run)], f.x, [0.8, 0.8, 1, 1], [[va[0], va[1]], [va[2], va[1]], [va[2], va[3]], [va[0], vt]]);
    g.g.face([f.p(x0, lo, 0.4), f.p(x0, lo, -run), f.p(x0, t1, -run), f.p(x0, t0, 0.4)], neg(f.x), [0.8, 0.8, 1, 1], [[va[0], va[1]], [va[2], va[1]], [va[2], vt], [va[0], va[3]]]);
    g.q(f.p(x0, lo, -run), f.p(x1, lo, -run), f.p(x1, t1, -run), f.p(x0, t1, -run), f.out, 0.8, 1, sub4(COURSE.t, 0.5, 0, 0.52, 0.4));
    g.use(M.deck, 0x7c776e, 0.85);
    g.q(f.p(x0, t1, -run), f.p(x1, t1, -run), f.p(x1, t0, 0.4), f.p(x0, t0, 0.4), UP);
  }
}

// ---------------------------------------------------------------- terraces

export type Kind = 'pitch' | 'pergola' | 'hip';
/** `ink` brightens the canvas. */
export interface Tenant { kind: Kind; roof: number; frame: number; inside: number; furn: number; sign: number; eave: number; ridge: number; seat: number; cloth?: number; ink?: number }
const IN = [T.in0, T.in1, T.in2, T.in3], FU = [T.fu0, T.fu1, T.fu2, T.fu3];
const MENU = [T.menu0, T.menu1, T.menu2, T.menu3];
export const SIGNS = [T.sign0, T.sign1, T.sign2, T.sign3, T.sign4, T.sign5, T.sign6, T.sign7, T.sign10, T.sign11];

const MAROON = 0x8a3640, NAVY = 0x32497c, SLATE = 0x55585e, DK = 0x3e4044, TIMBER = 0x6e5644;
/** Low pergolas and shallow awnings of present-day Boat Quay, kept under the shophouse windows. */
export const FITTED: Tenant[] = [
  { kind: 'pitch', roof: 0x84363f, frame: DK, inside: 0, furn: 0, sign: 2, eave: 2.6, ridge: 3.6, seat: 0x7e6450, ink: 1.32 },
  { kind: 'pergola', roof: 0x743a42, frame: 0x54463c, inside: 1, furn: 2, sign: 0, eave: 3.0, ridge: 3.25, seat: 0x8a6e54, ink: 1.32 },
  { kind: 'pitch', roof: 0x364a7a, frame: DK, inside: 3, furn: 3, sign: 9, eave: 2.65, ridge: 3.7, seat: 0x5e4c40, cloth: 0xd4d0c8, ink: 1.38 },
  { kind: 'pergola', roof: SLATE, frame: DK, inside: 2, furn: 2, sign: 7, eave: 3.05, ridge: 3.3, seat: 0x8a6e54, ink: 1.2 },
  { kind: 'pitch', roof: 0x8a3c3c, frame: TIMBER, inside: 2, furn: 2, sign: 5, eave: 2.55, ridge: 3.55, seat: 0x8a6e54, ink: 1.32 },
  { kind: 'pergola', roof: 0x4e5c6c, frame: DK, inside: 3, furn: 3, sign: 3, eave: 3.0, ridge: 3.2, seat: 0x4a4644, cloth: 0xd4d0c8, ink: 1.32 },
  { kind: 'hip', roof: 0x7a4a48, frame: DK, inside: 0, furn: 0, sign: 1, eave: 2.65, ridge: 3.6, seat: 0x7e4a42, ink: 1.2 },
  { kind: 'pitch', roof: 0x3a5488, frame: DK, inside: 1, furn: 3, sign: 3, eave: 2.6, ridge: 3.65, seat: 0x5e4c40, ink: 1.38 },
];
/** The unbroken run of maroon and navy canvas in the earlier photographs. */
export const AWNINGS: Tenant[] = [
  { kind: 'pitch', roof: MAROON, frame: DK, inside: 0, furn: 0, sign: 2, eave: 2.6, ridge: 4.0, seat: 0x8a6a4e, ink: 1.35 },
  { kind: 'pergola', roof: 0x6e3a40, frame: 0x5a4636, inside: 1, furn: 2, sign: 0, eave: 3.1, ridge: 3.3, seat: 0x9a7650, ink: 1.35 },
  { kind: 'pitch', roof: NAVY, frame: TIMBER, inside: 3, furn: 3, sign: 9, eave: 2.7, ridge: 4.1, seat: 0x6a5040, cloth: 0xdcd8d0, ink: 1.4 },
  { kind: 'pitch', roof: 0x82363e, frame: DK, inside: 2, furn: 2, sign: 5, eave: 2.55, ridge: 3.95, seat: 0xa07c58, ink: 1.35 },
  { kind: 'pergola', roof: SLATE, frame: DK, inside: 3, furn: 3, sign: 3, eave: 3.15, ridge: 3.35, seat: 0x56687c, ink: 1.3 },
  { kind: 'hip', roof: 0x8e4a44, frame: 0x4e6256, inside: 0, furn: 0, sign: 1, eave: 2.7, ridge: 4.0, seat: 0x8a4a40, ink: 1.35 },
  { kind: 'pitch', roof: 0x3c5888, frame: DK, inside: 2, furn: 2, sign: 3, eave: 2.65, ridge: 4.05, seat: 0x56687c, ink: 1.4 },
  { kind: 'pergola', roof: MAROON, frame: 0x5a4636, inside: 1, furn: 3, sign: 7, eave: 3.1, ridge: 3.3, seat: 0x5a4a40, cloth: 0xdcd8d0, ink: 1.35 },
  { kind: 'pitch', roof: 0x8e4042, frame: TIMBER, inside: 2, furn: 2, sign: 0, eave: 2.6, ridge: 4.0, seat: 0x9a7650, ink: 1.35 },
  { kind: 'pitch', roof: 0x6a6c70, frame: DK, inside: 1, furn: 2, sign: 7, eave: 2.6, ridge: 3.9, seat: 0x8a6a4e, ink: 1.2 },
];

/** Table with two chairs, modelled coarsely. */
export function tableSet(p: Pen, f: Fr, x: number, z: number, seat: number, k = 1, cover?: number) {
  if (cover) { p.use(M.cloth, cover, 0.9, k); p.box(f, x - 0.46, 0.4, z - 0.42, x + 0.46, 0.78, z + 0.42, 0.8, 1.1, 2); }
  else { p.use(M.plank, 0xa08060, 0.8, k); p.box(f, x - 0.44, 0.71, z - 0.4, x + 0.44, 0.78, z + 0.4, 0.9, 1.1, 2); }
  p.use(M.plain, 0x2c2a28, 0.8, k); p.box(f, x - 0.04, 0, z - 0.04, x + 0.04, 0.72, z + 0.04, 1, 1, 18);
  p.use(M.plain, seat, 0.7, k);
  for (const sg of [-1, 1]) {
    const cx = x + sg * 0.7;
    p.box(f, cx - 0.21, 0.4, z - 0.21, cx + 0.21, 0.47, z + 0.21, 0.9, 1, 2);
    const bx = cx + sg * 0.21;
    p.box(f, bx - 0.035, 0.45, z - 0.21, bx + 0.035, 0.95, z + 0.21, 0.8, 1.05, 2);
    p.box(f, bx - 0.03, 0, z - 0.21, bx + 0.03, 0.45, z - 0.15, 0.6, 0.8, 18);
  }
}

/** Canvas slope in panels that sag a little between the rafters. */
function slope(g: Pen, f: Fr, x0: number, x1: number, y0: number, z0: number, y1: number, z1: number, t: Rect, n = 4) {
  const out = norm(add(f.out, UP, (z1 - z0) / Math.max(0.2, y1 - y0)));
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, um = (u0 + u1) / 2;
    const P = (u: number, v: number, s = 0) => f.p(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v - s, z0 + (z1 - z0) * v);
    for (const [a, sa, b, sb] of [[u0, 0, um, 0.07], [um, 0.07, u1, 0]]) {
      const ka = sa ? 0.9 : 1.05, kb = sb ? 0.9 : 1.05, r = sub4(t, a, 0, b, 1), uv: [number, number][] = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
      const Q = [P(a, 0, sa), P(b, 0, sb), P(b, 1, sb), P(a, 1, sa)];
      g.g.face(Q, out, [ka, kb, kb * 1.05, ka * 1.05], uv);
      g.g.face(Q, neg(out), [0.62, 0.62, 0.45, 0.45], uv);
    }
  }
}

/** One bay of dining terrace. `f` at the middle of its river edge, on the deck. `ends` 1 and 2 close the left and right. */
export function bay(S: Site, f: Fr, w: number, D: number, o: Tenant, R: Rng, ends = 0, sign = true) {
  const { g, c } = S, hw = w / 2, e = o.eave, top = o.ridge, flat = o.kind === 'pergola', hip = o.kind === 'hip';
  const zr = hip ? D * 0.6 : Math.min(D - 0.1, 3.2), zf = flat ? 0.1 : -0.5, ink = o.ink ?? 1.4;
  // Forward throw of a pergola's awning.
  const az = -0.9, ay = e - 0.5;
  const roofY = (z: number) => (z <= zr ? e + ((top - e) * (z - zf)) / (zr - zf) : top - ((top - e) * (hip ? 0.6 : 0.15) * (z - zr)) / Math.max(0.1, D - zr));
  const zb = D - 0.15, hb = roofY(zb);
  const t = T.roof;

  // Frame: posts at the river edge and rafters under the canvas.
  g.use(o.frame === DK ? M.metal : M.plain, o.frame, 0.6, 1, o.frame === DK ? 0.3 : 0);
  const xs = ends & 2 ? [-hw + 0.1, hw - 0.1] : [-hw + 0.1];
  for (const x of xs) {
    g.post(f, x, 0.15, 0, roofY(0.15), 0.18, 0.75, 1);
    g.box(f, x - 0.14, 0, 0.01, x + 0.14, 0.25, 0.29, 0.7, 0.9, 2);
    g.bar(f.p(x, roofY(0.1) - 0.1, 0.1), f.p(x, top - 0.1, zr), 0.12, 0.18);
    if (D > 2.6) g.post(f, x, D * 0.55, 0, roofY(D * 0.55), 0.12, 0.55, 0.65);
  }
  g.box(f, -hw, roofY(0.15) - 0.2, 0.08, hw, roofY(0.15) - 0.02, 0.24, 0.85, 1, 32);
  if (flat) {
    // Pergola: exposed rafters and a second beam, with a short awning thrown forward.
    for (let i = 1; i < 5; i++) { const x = -hw + (w * i) / 5; g.bar(f.p(x, e - 0.12, -0.2), f.p(x, top - 0.12, zr), 0.08, 0.16); }
    g.ink(0x6a6a6c, 1.1, 0.8);
    g.both(f.p(-hw, e, 0.1), f.p(hw, e, 0.1), f.p(hw, top, zr), f.p(-hw, top, zr), UP, T.sheet, 1, 1, 0.6);
    if (zr < zb - 0.2) g.both(f.p(-hw, top, zr), f.p(hw, top, zr), f.p(hw, hb, zb), f.p(-hw, hb, zb), UP, T.sheet, 1, 1, 0.6);
    g.ink(o.roof, ink, 0.9);
    slope(g, f, -hw + 0.1, hw - 0.1, ay, az, e + 0.1, 0.1, t);
    g.card(f.p(-hw + 0.1, ay - 0.28, az), f.p(hw - 0.1, ay - 0.28, az), 0.28, T.fascia, 0.95, 1.05, true);
    g.card(f.p(-hw, e - 0.1, 0.05), f.p(hw, e - 0.1, 0.05), 0.28, T.fascia, 0.9, 1);
  } else {
    g.ink(o.roof, ink, 0.9);
    slope(g, f, -hw, hw, e, zf, top, zr, t);
    if (zr < zb - 0.2) {
      g.both(f.p(-hw, top, zr), f.p(hw, top, zr), f.p(hw, hb, zb), f.p(-hw, hb, zb), norm(add(f.z, UP, 2)), t, 1, 0.95, 0.5);
    }
    g.use(M.metal, DK, 0.6); g.box(f, -hw, top - 0.04, zr - 0.08, hw, top + 0.08, zr + 0.08, 1, 1, 0);
    g.ink(o.roof, ink, 0.9);
    g.card(f.p(-hw, e - 0.36, zf), f.p(hw, e - 0.36, zf), 0.36, T.fascia, 0.92, 1.08, true);
  }

  // Backdrop of the dining room, lit from within.
  {
    g.ink(0xffffff, 1.3, 0.9, 0.15);
    const ih = Math.min(hb, 3.1), flip = R() < 0.5, I = IN[o.inside % 4];
    g.card(f.p(-hw, 0, zb), f.p(hw, 0, zb), ih, flip ? sub4(I, 1, 0, 0, 1) : I, 1.0, 0.85);
    g.use(M.plank, 0x5e5046, 0.9);
    if (hb > ih) g.q(f.p(-hw, ih, zb), f.p(hw, ih, zb), f.p(hw, hb, zb), f.p(-hw, hb, zb), f.out, 0.8, 0.6);
    g.use(M.plain, 0x34322f, 0.9); g.q(f.p(hw, 0, zb + 0.05), f.p(-hw, 0, zb + 0.05), f.p(-hw, hb, zb + 0.05), f.p(hw, hb, zb + 0.05), f.z, 0.8);
  }

  // Furniture: modelled tables in front, a drawn row behind.
  for (let i = 0; i < 3; i++) tableSet(c, f, -hw + (w * (i + 0.5)) / 3 + R.r(-0.08, 0.08), 0.95 + R.r(0, 0.2), o.seat, 1.15, o.cloth);
  if (D > 3) { c.ink(0xffffff, 1.05, 0.8, 0.08); c.card(f.p(-hw + 0.3, 0, D * 0.65), f.p(hw - 0.3, 0, D * 0.65), 1.2, sub4(FU[(o.furn + 1) % 4], 1, 0, 0, 1), 0.8, 0.95); }
  c.ink(0xffffff, 1.1, 0.6, 0.2); c.card(f.p(-hw + 0.1, roofY(0.6) - 0.7, 0.6), f.p(hw - 0.1, roofY(0.6) - 0.75, 0.6), 0.6, T.festoon);

  // Name board standing on the roof slope or hung on the pergola.
  if (sign) {
    const sw = Math.min(w - 1.2, 3.4), sh = sw / 6.4;
    const z = flat ? -0.04 : 0.3, y = flat ? e + 0.2 : roofY(0.3) - 0.05;
    g.use(M.metal, DK, 0.6); g.box(f, -sw / 2 - 0.06, y - 0.06, z, sw / 2 + 0.06, y + sh + 0.06, z + 0.1, 1, 1, 33);
    if (!flat) for (const x of [-sw / 3, sw / 3]) g.bar(f.p(x, y + sh * 0.8, z + 0.1), f.p(x, roofY(z + 1.2), z + 1.2), 0.06);
    g.ink(0xffffff, 1.2, 0.7, 0.1); g.card(f.p(-sw / 2, y, z - 0.01), f.p(sw / 2, y, z - 0.01), sh, SIGNS[o.sign % 10]);
  }

  // Gable ends between tenants, and a half screen on open ends.
  for (const [bit, sg] of [[1, -1], [2, 1]] as const) if (ends & bit) {
    const x = sg * (hw - 0.02), dir = sg > 0 ? f.x : neg(f.x), lo = e - 0.34;
    g.ink(o.roof, ink * 0.9, 0.9);
    if (flat) {
      g.both(f.p(x, ay - 0.28, az), f.p(x, e - 0.3, 0.1), f.p(x, e + 0.1, 0.1), f.p(x, ay, az), dir, T.cloth, 0.85, 0.9);
      g.both(f.p(x, e - 0.25, 0.1), f.p(x, hb - 0.25, zb), f.p(x, hb, zb), f.p(x, e, 0.1), dir, T.cloth, 0.85, 0.9);
    } else {
      g.both(f.p(x, lo, zf), f.p(x, lo, zr), f.p(x, top, zr), f.p(x, e, zf), dir, T.cloth, 0.85, 0.95);
      if (zr < zb - 0.2) g.both(f.p(x, lo, zr), f.p(x, lo, zb), f.p(x, hb, zb), f.p(x, top, zr), dir, T.cloth, 0.85, 0.95);
    }
    // Open side with a low rail, so the tables show from down the river.
    g.use(M.metal, IRON, 0.6, 1, 0.3);
    g.box(f, x - 0.04, 0.95, 0.15, x + 0.04, 1.02, zb, 1, 1, 0);
    g.post(f, x, zb - 0.05, 0, flat ? e : lo, 0.12, 0.7, 0.9);
  }

  // Low rail on the river edge, a menu board and a planter.
  g.use(M.metal, IRON, 0.6, 1, 0.3); g.box(f, -hw, 0.95, 0.12, hw, 1.02, 0.2, 1, 1, 2);
  const side = R() < 0.5 ? -1 : 1;
  if (R() < 0.55) {
    const x = side * (hw - 0.6), m = f.sub(x, 0, -0.15, side * 0.5);
    g.use(M.plank, 0x5a4434, 0.8); g.box(m, -0.36, 0.3, 0, 0.36, 1.5, 0.06); g.post(m, -0.3, 0.03, 0, 0.3, 0.06); g.post(m, 0.3, 0.03, 0, 0.3, 0.06);
    g.ink(0xffffff, 1.2, 0.6, 0.1); g.card(m.p(-0.32, 0.34, -0.01), m.p(0.32, 0.34, -0.01), 1.12, R.pick(MENU));
  }
  if (R() < 0.6) {
    const x = -side * (hw - 0.9);
    g.use(M.plank, 0x6a5040, 0.8); g.box(f, x - 0.7, 0, -0.3, x + 0.7, 0.55, 0.1, 0.75, 1);
    c.ink(0xffffff, 1.15, 0.95); c.card(f.p(x - 0.75, 0.5, -0.15), f.p(x + 0.75, 0.5, -0.15), 0.7, sub4(T.hedge, 0.2, 0, 0.28, 1), 0.8, 1.1, true, norm(add(f.out, UP)));
    shrub(S, f.p(x, 0.5, -0.1), 1.3, 0.9, R, [T.bush2, T.leafy, T.palm, T.pl1]);
  }
}

// ---------------------------------------------------------------- landing houses

/** Ferry pier shelter: a louvred steel hood curling down one end, over a ticket counter, after North Boat Quay. */
export function shelter(S: Site, f: Fr, w = 7, D = 3.2, h = 3.7, sign: Rect = T.sign8, flip = false) {
  const g = S.g, hw = w / 2, n = 8, r = 1.5, fascia = 1.0, fy = h - fascia, m = flip ? -1 : 1;
  const P = (x: number, y: number, z: number) => f.p(x * m, y, z);
  const ax: V = [f.x[0] * m, 0, f.x[2] * m];
  // Outer profile of the hood: up from the ground at one end, round the corner and across.
  const prof: [number, number][] = [[-hw, 0.9], [-hw, h - r]];
  for (let i = 1; i <= n; i++) { const a = Math.PI - (i / n) * Math.PI * 0.5; prof.push([-hw + r + Math.cos(a) * r, h - r + Math.sin(a) * r]); }
  prof.push([hw + 0.5, h]);
  const N = (i: number): [number, number] => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const W = (q: [number, number]): V => norm(add(add([0, 0, 0], ax, q[0]), UP, q[1]));
  const I = (i: number, t: number): [number, number] => [prof[i][0] - N(i)[0] * t, prof[i][1] - N(i)[1] * t];
  for (let i = 0; i + 1 < prof.length; i++) {
    const a = prof[i], b = prof[i + 1], na = W(N(i)), nb = W(N(i + 1)), ia = I(i, 0.16), ib = I(i + 1, 0.16);
    g.use(M.plain, 0xa8acb0, 0.45, 1.1);
    g.g.face([P(a[0], a[1], -0.3), P(a[0], a[1], D), P(b[0], b[1], D), P(b[0], b[1], -0.3)], na, [1, 1, 1, 1], undefined, [na, na, nb, nb]);
    g.use(M.plain, 0xc8c8c4, 0.6);
    g.q(P(ia[0], ia[1], -0.3), P(ia[0], ia[1], D), P(ib[0], ib[1], D), P(ib[0], ib[1], -0.3), neg(na), 0.9);
    g.use(M.plain, 0x4e5256, 0.5);
    for (const [z, o] of [[-0.3, f.out], [D, f.z]] as [number, V][]) g.q(P(a[0], a[1], z), P(b[0], b[1], z), P(ib[0], ib[1], z), P(ia[0], ia[1], z), o);
    // Louvred infill under the curve.
    if (ib[1] > fy) {
      const ya = Math.max(fy, ia[1]), yb = Math.max(fy, ib[1]);
      g.ink(0xe8eaec, 1.3, 0.6);
      const t = sub4(T.louvre, 0, 0, Math.min(1, Math.abs(ib[0] - ia[0]) / 2.4), 1);
      for (const [z, o] of [[-0.22, f.out], [D - 0.08, f.z]] as [number, V][]) g.q(P(ia[0], fy, z), P(ib[0], fy, z), P(ib[0], yb, z), P(ia[0], ya, z), o, 0.95, 1.05, t);
    }
  }
  // Closed, louvred square end and soffit.
  g.ink(0xe8eaec, 1.3, 0.6);
  g.q(P(hw + 0.5, fy, -0.3), P(hw + 0.5, fy, D), P(hw + 0.5, h, D), P(hw + 0.5, h, -0.3), ax, 0.95, 1.05, T.louvre);
  g.use(M.plain, 0xb0b0ac, 0.7); g.q(P(-hw + 0.3, fy, -0.22), P(hw + 0.5, fy, -0.22), P(hw + 0.5, fy, D - 0.08), P(-hw + 0.3, fy, D - 0.08), [0, -1, 0], 0.9);
  // Ticket counter.
  const [cx0, cx1] = flip ? [hw - 2.8, hw - 0.3] : [-hw + 0.3, -hw + 2.8];
  g.ink(0xa85a50, 1.2, 0.8); g.block(f, cx0, 0, 0.5, cx1, 1.1, D - 0.4, { t: T.render, w: 4, h: 2 }, 0, 0.9, 1.1, 0);
  g.use(M.plain, 0xd8d8d4, 0.6); g.box(f, cx0 - 0.08, 1.1, 0.4, cx1 + 0.08, 1.18, D - 0.35, 1, 1, 32);
  g.ink(0xffffff, 1.6, 0.3, 0.1);
  g.card(f.p(cx0 + 0.05, 1.18, 0.6), f.p(cx1 - 0.05, 1.18, 0.6), fy - 1.18, T.window);
  g.card(f.p(cx1 - 0.05, 1.18, 0.6), f.p(cx1 - 0.05, 1.18, D - 0.5), fy - 1.18, T.window);
  g.card(f.p(cx1 - 0.05, 1.18, D - 0.5), f.p(cx0 + 0.05, 1.18, D - 0.5), fy - 1.18, T.window);
  g.card(f.p(cx0 + 0.05, 1.18, D - 0.5), f.p(cx0 + 0.05, 1.18, 0.6), fy - 1.18, T.window);
  g.use(M.plain, 0x5c6064, 0.5);
  for (const x of [cx0, cx1]) for (const z of [0.6, D - 0.5]) g.post(f, x, z, 1.1, fy, 0.09);
  for (const z of [0.2, D - 0.4]) g.post(f, m * (hw - 0.1), z, 0, fy, 0.16);
  g.use(M.plank, 0x8a6a4c, 0.8);
  const [b0, b1] = flip ? [-hw + 0.5, cx0 - 0.6] : [cx1 + 0.6, hw - 0.5];
  g.box(f, b0, 0.4, D - 1.0, b1, 0.47, D - 0.5, 1, 1, 32);
  g.use(M.plain, 0x4a4c4e, 0.6); for (const x of [b0 + 0.3, b1 - 0.3]) g.post(f, x, D - 0.75, 0, 0.4, 0.08);
  const sw = Math.min(3.4, w - 3), sx = m * (hw + 0.2 - sw / 2);
  g.ink(0xffffff, 1.15, 0.7); g.card(f.p(sx - sw / 2, fy + 0.2, -0.26), f.p(sx + sw / 2, fy + 0.2, -0.26), sw / 6.4, sign);
  S.keep.push(ring(f, -hw - 0.5, -0.5, hw + 0.5, D + 0.4));
}

/** Raised planted terrace behind the promenade: a retaining wall and clipped planting, with a white balustrade on the civic bank. */
export function terrace(S: Site, B: Bank, s0: number, s1: number, d: number, o: { rise?: number; depth?: number; hedge?: number; bloom?: boolean; balustrade?: boolean; white?: boolean; y?: number; shrubs?: boolean; piers?: boolean } = {}) {
  if (s1 - s0 < 3) return;
  const { g, c } = S, rise = o.rise ?? 0.8, D = o.depth ?? 3, y0 = o.y ?? TOP, y = y0 + rise, hh = o.hedge ?? 1.0;
  const W = o.white ? PLASTER : SEAT, vh = Math.min(1.8, rise + 0.1);
  g.ink(0xffffff, o.white ? 1.5 : 1.0, 0.9, o.white ? 0.15 : 0);
  g.band(B, s0, s1, [d, y0 - 0.2], [d, y - 0.12], W, o.white ? 0.05 : 0.0, 0.85, 1.05, 0, (o.white ? 0.05 : 0) + vh);
  g.use(M.deck, o.white ? 0xdcd8d0 : 0xb0aca2, 0.85, o.white ? 1.15 : 1);
  g.band(B, s0, s1, [d - 0.1, y - 0.16], [d - 0.1, y], undefined, 0, 0.95, 1.1);
  g.band(B, s0, s1, [d, y - 0.16], [d - 0.1, y - 0.16], undefined, 0, 0.55);
  g.band(B, s0, s1, [d - 0.1, y], [d + 0.4, y]);
  g.use(M.plain, 0x4a5a30, 1); g.band(B, s0, s1, [d + 0.4, y - 0.03], [d + D, y - 0.03]);
  g.ink(0xffffff, o.white ? 1.2 : 1.0, 0.9);
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) g.cap(B, s, d, d + D, y0 - 0.2, y, dir, W, 0, 0.9);
  if (o.piers) {
    const n = Math.max(1, Math.round((s1 - s0) / 5));
    for (let i = 0; i <= n; i++) {
      const f = B.frame(s0 + ((s1 - s0) * i) / n, d, y0);
      g.ink(0xffffff, o.white ? 1.2 : 1.0, 0.9); g.block(f, -0.3, -0.2, -0.2, 0.3, rise + 0.1, 0.4, W, 0.3, 0.85, 1.05, 2, -0.2);
      g.use(M.deck, o.white ? 0xdcd8d0 : 0xb0aca2, 0.85, 1.1); g.box(f, -0.38, rise + 0.1, -0.28, 0.38, rise + 0.26, 0.48, 1, 1, 32);
    }
  }
  const hd = d + (o.balustrade ? 0.8 : 0.3);
  if (hh > 0) hedgeRun(S, B, s0 + 0.1, s1 - 0.1, hd, y - 0.05, hh, !!o.bloom, Math.min(1.2, D - 0.6));
  if (o.shrubs) { const R = rng(s0); for (let s = s0 + 1.5; s < s1 - 1; s += R.r(3, 6)) shrub(S, B.p(s, hd + 1.0, y + 0.2), R.r(1.5, 2.2), R.r(1.3, 1.9), R, o.bloom ? [T.pl4, T.pl5, T.pl6] : [T.bush, T.tuft, T.palm, T.leafy]); }
  if (o.balustrade) {
    c.ink(0xffffff, 1.2, 0.7);
    const n = Math.max(1, Math.round((s1 - s0) / 2.4));
    for (let i = 0; i < n; i++) c.card(B.p(s0 + ((s1 - s0) * i) / n, d + 0.2, y), B.p(s0 + ((s1 - s0) * (i + 1)) / n, d + 0.2, y), 1.05, T.railP, 0.9, 1.05, true);
    g.use(M.deck, 0xd4d0c8, 0.8);
    g.band(B, s0, s1, [d + 0.05, y + 0.92], [d + 0.05, y + 1.08]); g.band(B, s0, s1, [d + 0.05, y + 1.08], [d + 0.35, y + 1.08]);
    for (let i = 0; i <= n; i += 2) g.box(B.frame(s0 + ((s1 - s0) * i) / n, d + 0.2, y), -0.22, 0, -0.22, 0.22, 1.25, 0.22, 0.85, 1.05);
  }
}

/** Stone posts linked by chains, as at the Clarke Quay landing. */
export function chainPosts(S: Site, B: Bank, s0: number, s1: number, d: number) {
  const n = Math.max(1, Math.round((s1 - s0) / 2.6));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, f = B.frame(s, d, TOP);
    S.g.use(M.ashlar, 0xa89c88, 0.9); S.g.box(f, -0.22, 0, -0.22, 0.22, 0.95, 0.22, 0.75, 1);
    S.g.use(M.deck, 0xb8ae9c, 0.85); S.g.box(f, -0.27, 0.95, -0.27, 0.27, 1.08, 0.27, 1, 1, 32);
    if (i < n) { S.c.ink(); S.c.card(B.p(s, d, TOP), B.p(s + (s1 - s0) / n, d, TOP), 1.2, sub4(T.railC, 0.1, 0, 0.9, 1)); }
  }
}
