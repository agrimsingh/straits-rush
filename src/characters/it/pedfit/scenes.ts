/** What a party of people does together by day, and where each of them stands. Node-safe. */
import type { ActName } from './acts';

export function rnd(a: number, b: number) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export const headingOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const pick = <T>(u: number, l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(u * l.length))]!;
export function choose<T>(u: number, o: readonly (readonly [T, number])[]): T {
  let t = 0; for (const [, w] of o) t += w;
  let r = u * t; for (const [v, w] of o) if ((r -= w) <= 0 && w > 0) return v;
  return o[o.length - 1]![0];
}

export type Mood = 'sight' | 'river' | 'office' | 'street';
export interface Place {
  id: string; x: number; z: number; r: number; mood: Mood; look?: readonly [number, number];
  /** Share of open spots tried, and passers-by added. */
  fill: number; walk: number;
  /** Metres between parties standing, and between those resting. */
  apart?: number; gap?: number;
  /** Added later: holds only inside the measured area of the same name, and has tours and map reading. */
  more?: boolean;
  /** Guided tours stop here. */
  tours?: boolean;
}

/** Busy places where extra parties gather. */
export const PLACES: Place[] = [
  { id: 'merlion', x: 165, z: -415, r: 80, mood: 'sight', look: [167.3, -418.3], fill: 0.8, walk: 10, apart: 5, gap: 2.6 },
  { id: 'fullerton', x: 60, z: -170, r: 70, mood: 'sight', look: [850, -80], fill: 0.8, walk: 10, apart: 5, gap: 3 },
  { id: 'raffles', x: -180, z: -95, r: 110, mood: 'office', fill: 0.6, walk: 28, apart: 7, gap: 6 },
  { id: 'clarke', x: -740, z: -770, r: 150, mood: 'river', fill: 0.8, walk: 28, apart: 5.5, gap: 3.2 },
  { id: 'boat', x: -375, z: -465, r: 120, mood: 'river', fill: 0.8, walk: 16, apart: 6 },
  { id: 'bayfront', x: 550, z: -50, r: 170, mood: 'sight', look: [100, -250], fill: 0.5, walk: 12, apart: 7, gap: 4.5 },
  { id: 'esplanade', x: 335, z: -665, r: 100, mood: 'sight', look: [850, -80], fill: 0.5, walk: 10, apart: 7 },
  { id: 'laupasat', x: -280, z: 263, r: 90, mood: 'office', fill: 0.5, walk: 12, apart: 7 },
  { id: 'pagoda', x: -980, z: -80, r: 110, mood: 'street', fill: 0.8, walk: 22, apart: 6 },
];
const TOURS = new Set(['artscience', 'flyer', 'empress', 'gallery', 'waterfront']);
const more = (id: string, x: number, z: number, r: number, mood: Mood, fill: number, walk: number, apart: number, look?: readonly [number, number]): Place =>
  ({ id, x, z, r, mood, fill, walk, apart, gap: 4, look, more: true, tours: TOURS.has(id) });
PLACES.push(
  more('artscience', 700, -310, 160, 'sight', 0.6, 16, 7, [690, -340]),
  more('flyer', 1120, -670, 110, 'sight', 0.7, 8, 6, [1130, -710]),
  more('jubilee', 165, -550, 110, 'sight', 0.9, 16, 6, [850, -80]),
  more('waterfront', 130, -290, 90, 'sight', 0.8, 14, 6, [850, -80]),
  more('clifford', 75, -60, 90, 'sight', 0.8, 10, 5.5, [850, -80]),
  more('empress', -180, -500, 150, 'sight', 0.5, 16, 7.5, [-175, -490]),
  more('gallery', -130, -790, 120, 'sight', 0.8, 14, 6, [-170, -800]),
  more('market', -295, -160, 170, 'office', 0.7, 18, 6.5),
  more('northboat', -530, -660, 140, 'river', 0.8, 16, 6),
  more('robertson', -1350, -770, 180, 'river', 0.6, 16, 7.5),
  more('espwest', 230, -740, 110, 'sight', 0.6, 14, 7, [300, -560]),
);
export const placeAt = (x: number, z: number) => PLACES.find((p) => !p.more && (p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) ?? null;
export const placeNamed = (id: string | undefined) => (id ? PLACES.find((p) => p.more && p.id === id) ?? null : null);

export interface Role { x: number; z: number; yaw: number; act: ActName; flip: boolean; tilt?: number; under?: boolean }
export interface Scene { kind: string; roles: Role[]; clock: number }

export interface Stage {
  key: number; x: number; z: number;
  /** Heading toward the view, or NaN. */
  view: number;
  n: number; mood: Mood;
  /** 0..1 how strongly the sun calls for shade. */
  sun: number;
  /** Whether someone may stand here. */
  free: (x: number, z: number) => boolean;
  /** Heading from the party toward someone watching nearby. Rows then turn so that they don't hide one another. */
  eye?: number;
  /** Whether someone taking a photograph may stand here. */
  shoot?: (x: number, z: number) => boolean;
  /** Favours sightseeing and carrying things. */
  lively?: boolean;
  /** Also stages tours and map reading. */
  more?: boolean;
}

/** Turns a row facing `h` until it is seen from `eye` at no more than `most` radians off its axis. */
function opened(h: number, eye: number | undefined, most: number) {
  if (eye === undefined) return h;
  let d = wrap(h - eye);
  if (Math.abs(d) > Math.PI / 2) d = wrap(d + Math.PI);
  const over = Math.abs(d) - most;
  return over > 0 ? h - Math.sign(d) * over : h;
}

const POSES: ActName[] = ['poseWave', 'poseHip', 'poseFold', 'poseLean', 'poseHip', 'poseEasy', 'poseWave', 'poseFold', 'poseLean'];
const SOLO: Record<Mood, [ActName, number][]> = {
  sight: [['view', 3], ['viewHigh', 0.7], ['selfieLead', 1], ['shadeEyes', 1], ['gaze', 1], ['phone', 1], ['fan', 0.6]],
  river: [['view', 2], ['viewHigh', 0.5], ['selfieLead', 0.8], ['gaze', 1.5], ['gazeFold', 0.8], ['phone', 1.5], ['coffee', 0.8], ['fan', 0.5]],
  office: [['call', 2], ['phone', 2], ['coffee', 2], ['takeaway', 2], ['takeawayPhone', 2]],
  street: [['phone', 2], ['call', 1], ['gaze', 1], ['coffee', 0.8], ['view', 1], ['takeaway', 0.6]],
};

/** Lays out one party. Returns null when there is no room. */
export function stage(S: Stage): Scene | null {
  const u = (k: number) => rnd(S.key, k);
  const hasView = !Number.isNaN(S.view), view = hasView ? S.view : S.eye !== undefined ? S.eye + (u(1) - 0.5) * 2.4 : u(1) * 6.283;
  const clock = u(2) * 4.5 + (u(3) < 0.2 ? 5 : 0);
  const role = (x: number, z: number, yaw: number, act: ActName, flip = false): Role => ({ x, z, yaw, act, flip });
  // Offsets in a frame facing `h`: right and forward.
  const off = (h: number, r: number, f: number, x = S.x, z = S.z): [number, number] => [x + Math.cos(h) * r - Math.sin(h) * f, z - Math.sin(h) * r - Math.cos(h) * f];
  const done = (kind: string, roles: Role[]) => (roles.every((r) => S.free(r.x, r.z)) ? { kind, roles, clock } : null);
  const n = Math.max(1, Math.min(S.more ? 6 : 5, S.n)), shade = S.sun * (S.mood === 'office' ? 0.12 : 0.3) * (S.lively ? 1.4 : 1);

  if (n === 1) {
    const act = u(4) < shade ? 'umb' : S.more && S.mood === 'river' && u(192) < 0.2 ? 'snack' : choose(u(5), SOLO[S.mood]);
    const out = act === 'view' || act === 'viewHigh' || act === 'shadeEyes' || act === 'gaze' || act === 'gazeFold' || act === 'umb';
    const yaw = act === 'selfieLead' ? view + Math.PI + (u(6) - 0.5) : out && hasView ? view + (u(6) - 0.5) * 0.5 : u(6) * 6.283;
    return done('solo', [role(S.x, S.z, yaw, act, u(7) < 0.5)]);
  }

  const photo = (): Scene | null => {
    const m = n - 1, gap = 0.66;
    const near = 1.9 + m * 0.35;
    const tries: [number, number][] = ([[near, 0], [1.9, 0.5], [1.9, -0.5], [near, 1.0], [near, -1.0], [1.9, 1.6], [1.9, -1.6], [2.0, 2.4], [2.0, -2.4]] as const)
      .map(([d, turn]) => [d, view + turn * (hasView ? 0.6 : 1.5)]);
    if (S.eye !== undefined) {
      // Seen from the side at three quarters, both the one taking the photograph and those posing show.
      const d = wrap(view - S.eye), side = d < 0 ? -1 : 1, want = S.eye + side * (m > 1 ? 0.85 : 1.05);
      const h = hasView ? view + Math.max(-0.9, Math.min(0.9, wrap(want - view))) : want;
      tries.unshift([near, h], [1.9, h]);
      // The one taking it may also stand beyond those posing.
      tries.splice(2, 0, [near, hasView ? view + Math.max(-1.1, Math.min(1.1, wrap(S.eye + side * 2.2 - view))) : S.eye + side * 2.2]);
    }
    for (const [d, h] of tries) {
      const [px, pz] = off(h, (u(8) - 0.5) * 0.6, -d);
      const [mx, mz] = off(h, 0, -d / 2);
      if (!S.free(mx, mz) || (S.shoot && !S.shoot(px, pz))) continue;
      const roles: Role[] = [role(px, pz, headingOf(S.x - px, S.z - pz), pick(u(9), ['shoot', 'shoot', 'shootTall'] as const))];
      const back = headingOf(px - S.x, pz - S.z);
      const pair = m >= 2 && u(11) < 0.5, first = Math.floor(u(12) * POSES.length);
      // A row seen edge-on swings part of the way round toward the onlooker.
      const row = m > 1 ? opened(back, S.eye, 0.8) : back;
      for (let i = 0; i < m; i++) {
        const side = (i - (m - 1) / 2) * gap - (pair && i === 1 ? 0.08 : 0), [x, z] = off(row, side, -Math.abs(side) * 0.15 + (u(20 + i) - 0.5) * 0.16);
        let act = POSES[(first + i * 3) % POSES.length]!, flip = side > 0;
        if (pair && i === 0) { act = 'poseAround'; flip = false; } else if (pair && i === 1) { act = 'poseLean'; flip = true; }
        else if (act === 'poseWave' && i === m - 1 && u(40) < 0.4) { act = 'poseOpen'; flip = side < 0; }
        roles.push(role(x, z, headingOf(px - x, pz - z), act, flip));
      }
      const s = done('photo', roles);
      if (s) return s;
    }
    return null;
  };
  const selfie = (): Scene | null => {
    if (n > 3) return null;
    const h = opened(view + Math.PI + (u(13) - 0.5) * 0.8, S.eye, 0.9), m = n;
    const roles = [role(S.x, S.z, h, 'selfieLead')];
    const [ax, az] = off(h, -0.55, -0.05); roles.push(role(ax, az, h - 0.25, 'selfieJoin'));
    if (m > 2) { const [bx, bz] = off(h, 0.6, -0.2); roles.push(role(bx, bz, h + 0.35, 'selfieCalm', true)); }
    return done('selfie', roles);
  };
  const look = (): Scene | null => {
    const roles: Role[] = [], lead = Math.floor(u(14) * n), shooter = u(15) < 0.75, row = opened(view, S.eye, 0.8);
    for (let i = 0; i < n; i++) {
      const side = (i - (n - 1) / 2) * 0.85, [x, z] = off(row, side, (u(30 + i) - 0.5) * 0.6);
      const act: ActName = i === lead ? (shooter ? pick(u(16), ['view', 'view', 'viewHigh'] as const) : 'point') : pick(u(40 + i), ['follow', 'gaze', 'gazeFold', 'gaze', 'gazeFold'] as const);
      roles.push(role(x, z, view + (u(50 + i) - 0.5) * 0.3, act, act === 'point' ? i === 0 : i > lead));
    }
    return done('look', roles);
  };
  const share = (): Scene | null => {
    const h = opened(hasView ? view + (u(17) - 0.5) * 1.5 : view, S.eye, 0.9), [x, z] = off(h, 0.66, 0.05);
    const roles = [role(S.x, S.z, h, 'showPhone'), role(x, z, h + 0.3, 'seePhone')];
    for (let i = 2; i < n; i++) { const [a, b] = off(h, 0.3 + (i - 2) * 0.7, 0.95); roles.push(role(a, b, headingOf(S.x - a, S.z - b), 'listen2')); }
    return done('share', roles);
  };
  const parasol = (): Scene | null => {
    const h = opened(hasView ? view + (u(18) - 0.5) : view, S.eye, 0.9), [x, z] = off(h, -0.6, 0.05);
    const roles: Role[] = [{ ...role(S.x, S.z, h + 0.2, 'umbShare'), tilt: 0.3 }, { ...role(x, z, h - 0.5, pick(u(19), ['listen2', 'chat', 'gazeFold', 'gaze'] as const), true), under: true }];
    for (let i = 2; i < n; i++) { const [a, b] = off(h, 0.3 + (i - 2) * 0.9, 1.5); roles.push(role(a, b, headingOf(S.x - a, S.z - b), i === 2 ? 'chat' : 'listen')); }
    return done('parasol', roles);
  };
  const chat = (): Scene | null => {
    const r = n === 2 ? 0.6 : n === 3 ? 0.75 : 0.9, lead = Math.floor(u(61) * n), roles: Role[] = [];
    // Two people talking stand across the line of sight, so neither hides the other.
    const a0 = S.eye !== undefined && n === 2 ? -S.eye + (u(60) - 0.5) * 1.2 : u(60) * 6.283;
    const office = S.mood === 'office', umb = u(62) < shade ? (lead + 1) % n : -1;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 6.283 + (u(70 + i) - 0.5) * 0.4, x = S.x + Math.cos(a) * r * (umb >= 0 ? 1.2 : 1), z = S.z + Math.sin(a) * r * (umb >= 0 ? 1.2 : 1);
      const act: ActName = i === umb ? 'umbChat'
        : office ? pick(u(80 + i), i === lead ? ['coffeeChat', 'takeawayChat', 'chat'] as const : ['coffee', 'takeaway', 'takeawayChat', 'listen', 'coffeeChat'] as const)
        : S.more && S.mood === 'river' && i !== lead ? pick(u(80 + i), ['listen', 'snack', 'listen2', 'laugh', 'chat2', 'coffeeChat', 'fan'] as const)
        : pick(u(80 + i), i === lead ? ['chat', 'chat2'] as const : ['listen', 'listen2', 'laugh', 'chat2', 'coffeeChat', 'fan'] as const);
      roles.push(role(x, z, headingOf(S.x - x, S.z - z) + (u(90 + i) - 0.5) * 0.3, act, u(100 + i) < 0.5));
    }
    return done('chat', roles);
  };

  /** A guide with a pennant facing a loose arc of listeners. */
  const tour = (): Scene | null => {
    if (n < 5) return null;
    const h = S.eye !== undefined ? S.eye + (u(110) < 0.5 ? 1.5 : -1.5) : view, roles = [role(S.x, S.z, h, 'guide')];
    for (let i = 1; i < n; i++) {
      const back = i > 3, a = (back ? (i - 4.5) * 0.6 : (i - 2) * 0.62) + (u(110 + i) - 0.5) * 0.15, d = (back ? 3.1 : 2.1) + u(120 + i) * 0.3;
      const [x, z] = off(h + a, 0, d);
      const act: ActName = i === 2 && u(130) < 3 * shade ? 'umb' : pick(u(140 + i), ['tourist', 'listen', 'listen2', 'gaze', 'gazeFold', 'tourist'] as const);
      roles.push(role(x, z, headingOf(S.x - x, S.z - z) + (u(150 + i) - 0.5) * 0.3, act, u(160 + i) < 0.5));
    }
    return done('tour', roles);
  };
  const map = (): Scene | null => {
    if (n > 3) return null;
    const h = opened(hasView ? view + (u(17) - 0.5) * 2 : view, S.eye, 0.9), [x, z] = off(h, 0.7, 0.05);
    const roles = [role(S.x, S.z, h, 'mapRead'), role(x, z, h + 0.3, 'mapPoint')];
    if (n > 2) { const [a, b] = off(h, -0.75, 0.5); roles.push(role(a, b, headingOf(S.x - a, S.z - b), 'listen2')); }
    return done('map', roles);
  };
  if (S.more && n >= 5) return tour();

  const W: Record<Mood, [() => Scene | null, number][]> = {
    sight: [[photo, S.lively ? 9 : 6], [selfie, 0.8], [look, 2], [share, 0.5], [parasol, 4 * shade], [chat, 1]],
    river: [[photo, hasView ? (S.lively ? 6 : 4) : 1], [selfie, 0.6], [look, hasView ? 2 : 0], [share, 0.6], [parasol, 4 * shade], [chat, 2.5]],
    office: [[chat, 6], [share, 0.6], [parasol, 3 * shade]],
    street: [[chat, 3.5], [photo, 1.5], [selfie, 0.6], [share, 1], [parasol, 3 * shade]],
  };
  if (S.more && S.mood !== 'office') {
    // Now and then someone unfolds a map.
    if (n <= 3 && u(200) < 0.06) { const s = map(); if (s) return s; }
    // Away from the best-known sights, more people just talk and look about.
    const w = W[S.mood];
    w[0] = [photo, w[0]![1] * (hasView ? 0.6 : 0.3)];
    w[w.length - 1] = [chat, w[w.length - 1]![1] + 1.2];
    w[2] = [look, hasView ? 2.6 : 0];
  }
  return choose(u(0), W[S.mood])() ?? choose(u(99), W[S.mood])() ?? choose(u(98), W[S.mood])() ?? chat();
}

/** What someone resting on a step does. `side` is +1 with a neighbour on the right, -1 on the left. */
export function rest(key: number, mood: Mood, side: number, lead: boolean, close = false): { act: ActName; flip: boolean } {
  const u = rnd(key, 5);
  if (side && u < 0.7) return { act: lead ? 'restChat' : 'restListen', flip: side < 0 };
  // Close by, calmer poses hold up better.
  if (close) return { act: choose<ActName>(rnd(key, 6), [['rest', 2], ['restPhone', 2], ['restBack', 1]]), flip: rnd(key, 7) < 0.5 };
  const act = choose<ActName>(rnd(key, 6), mood === 'office'
    ? [['restEat', 3], ['restPhone', 3], ['restDrink', 2], ['rest', 1.5], ['restBack', 0.5]]
    : [['rest', 2.5], ['restBack', 1.5], ['restPhone', 2], ['restDrink', 1.2], ['restView', 0.8], ['restEat', 0.4]]);
  return { act, flip: rnd(key, 7) < 0.5 };
}

export interface Bystander { key: number; x: number; z: number; yaw: number; clip: 'talk' | 'photo' | 'selfie' | 'phone' | 'look' | 'idle'; umb: boolean }

/** Gives a party that is already standing somewhere something to do, moving each person only a little. */
export function settle(m: Bystander[], mood: Mood, sun: number, free: ((x: number, z: number) => boolean) | null, eye?: number): Scene | null {
  const s = settleIn(m, mood, sun, free, eye);
  if (s && free && eye !== undefined && m.length > 1 && s.kind !== 'photo') spread(s, free, eye);
  return s;
}

/** Moves people who hide behind one another a step aside, across the line of sight. */
function spread(s: Scene, free: (x: number, z: number) => boolean, eye: number) {
  const rx = Math.cos(eye), rz = -Math.sin(eye), R = s.roles;
  const across = (r: Role) => r.x * rx + r.z * rz;
  const order = [...R].sort((a, b) => across(a) - across(b)), gap = 0.6;
  const want = order.map(across);
  for (let i = 1; i < want.length; i++) want[i] = Math.max(want[i]!, want[i - 1]! + gap);
  const mid = (want[want.length - 1]! - across(order[order.length - 1]!)) / 2;
  if (mid <= 0.01) return;
  order.forEach((r, i) => {
    const d = Math.max(-0.8, Math.min(0.8, want[i]! - mid - across(r))), x = r.x + rx * d, z = r.z + rz * d;
    if (free(x, z)) { r.x = x; r.z = z; }
  });
  if (s.kind === 'chat') {
    let cx = 0, cz = 0;
    for (const r of R) { cx += r.x / R.length; cz += r.z / R.length; }
    for (const r of R) r.yaw = headingOf(cx - r.x, cz - r.z);
  }
}

function settleIn(m: Bystander[], mood: Mood, sun: number, free: ((x: number, z: number) => boolean) | null, eye?: number): Scene | null {
  const n = m.length, key = m[0]!.key, u = (k: number) => rnd(key, 200 + k);
  let cx = 0, cz = 0, fx = 0, fz = 0;
  for (const b of m) { cx += b.x / n; cz += b.z / n; fx -= Math.sin(b.yaw); fz -= Math.cos(b.yaw); }
  const cohere = Math.hypot(fx, fz) / n, face = cohere > 0.3 ? headingOf(fx, fz) : m[0]!.yaw;
  // Seen along their row, people taking a selfie only hide one another.
  const edgeOn = eye !== undefined && Math.abs(Math.sin(face - eye)) > 0.75;
  const has = (c: Bystander['clip']) => m.some((b) => b.clip === c);
  const clock = u(1) * 4.5 + (u(2) < 0.2 ? 5 : 0), shade = sun * (mood === 'office' ? 0.08 : 0.18);
  const sight = mood === 'sight' || mood === 'river', office = mood === 'office';
  const at = (b: Bystander, act: ActName, yaw = b.yaw, k = 1): Role => ({ x: cx + (b.x - cx) * k, z: cz + (b.z - cz) * k, yaw, act, flip: rnd(b.key, 3) < 0.5 });
  const toward = (b: Bystander, k = 1) => b.yaw + wrap(headingOf(cx - b.x, cz - b.z) - b.yaw) * k;
  const umb = (r: Role, b: Bystander, act: ActName = 'umb'): Role => (b.umb ? { ...r, act, flip: false } : r);
  const done = (kind: string, roles: Role[]): Scene => ({ kind, roles, clock });

  if (n === 1) {
    const b = m[0]!;
    if (b.umb) return done('solo', [at(b, 'umb')]);
    if (u(3) < shade) return done('solo', [at(b, 'umb')]);
    if (b.clip === 'photo') return done('solo', [at(b, pick(u(4), ['view', 'view', 'viewHigh'] as const))]);
    if (b.clip === 'selfie') return done('solo', [at(b, 'selfieLead')]);
    if (b.clip === 'phone') return done('solo', [at(b, pick(u(4), office ? ['phone', 'call', 'takeawayPhone'] as const : ['phone', 'phone', 'call'] as const))]);
    if (u(5) > (sight || office ? 0.75 : 0.4)) return null;
    const act = choose(u(6), SOLO[mood]);
    return done('solo', [at(b, act, act === 'selfieLead' ? b.yaw + Math.PI : b.yaw)]);
  }
  const lead = Math.floor(u(7) * n);
  const chat = () => done('chat', m.map((b, i) => umb(at(b, u(8) < shade && i === lead ? 'umbChat' : pick(rnd(b.key, 9), office
    ? (i === lead ? ['coffeeChat', 'takeawayChat', 'chat'] as const : ['coffee', 'takeaway', 'listen', 'coffeeChat', 'listen2'] as const)
    : (i === lead ? ['chat', 'chat2'] as const : ['listen', 'listen2', 'laugh', 'chat2'] as const)), toward(b)), b, 'umbChat')));
  if (has('talk') || !sight || cohere < 0.4) return u(10) < (office || sight ? 0.85 : 0.5) ? chat() : null;
  if (m.some((b) => b.umb)) return done('look', m.map((b) => umb(at(b, 'gaze'), b)));

  const kind = choose(u(11), [['photo', free ? (has('photo') ? 6 : 5) : 0], ['selfie', n <= 3 && !edgeOn ? (has('selfie') ? 5 : 1) : 0], ['look', 2], ['share', n === 2 ? 0.8 : 0], ['chat', 0.8]] as const);
  if (kind === 'chat') return chat();
  if (kind === 'photo' && free) {
    const t = m[lead]!; let gx = 0, gz = 0;
    for (const b of m) if (b !== t) { gx += b.x / (n - 1); gz += b.z / (n - 1); }
    for (const [d, s] of [[2.3, 0], [2.0, 0.8], [2.0, -0.8]] as const) {
      let h = face + s * 0.6;
      if (eye !== undefined && s === 0) { const e = wrap(h - eye); h += Math.max(-0.8, Math.min(0.8, wrap(eye + (e < 0 ? -1 : 1) * 0.8 - h))); }
      const px = gx + Math.sin(h) * d, pz = gz + Math.cos(h) * d;
      if (!free(px, pz) || !free((px + gx) / 2, (pz + gz) / 2)) continue;
      const first = Math.floor(u(12) * POSES.length);
      // Those posing line up across from the camera, keeping their order.
      const row = opened(h + Math.PI, eye, 0.8), rx = Math.cos(row), rz = -Math.sin(row);
      const order = m.filter((b) => b !== t).sort((a, b) => (a.x - b.x) * rx + (a.z - b.z) * rz);
      const spot = new Map(order.map((b, i) => {
        const o = (i - (order.length - 1) / 2) * 0.66, x = gx + rx * o, z = gz + rz * o;
        return [b, free(x, z) ? [x, z, o] : [b.x, b.z, o]] as const;
      }));
      return done('photo', m.map((b, i) => {
        if (b === t) return { x: px, z: pz, yaw: headingOf(gx - px, gz - pz), act: pick(u(13), ['shoot', 'shoot', 'shootTall'] as const), flip: false };
        const [x, z, o] = spot.get(b)! as [number, number, number];
        return { x, z, yaw: headingOf(px - x, pz - z), act: POSES[(first + i * 3) % POSES.length]!, flip: o > 0 };
      }));
    }
  }
  const right = (b: Bystander, o: Bystander, h: number) => (o.x - b.x) * Math.cos(h) - (o.z - b.z) * Math.sin(h) > 0;
  if (kind === 'selfie') {
    const h = face + Math.PI;
    // The one furthest right holds the phone.
    const t = [...m].sort((a, b) => (right(a, b, h) ? 1 : -1))[0]!;
    return done('selfie', m.map((b) => b === t ? at(b, 'selfieLead', h, 0.85) : { ...at(b, b === m.find((o) => o !== t) ? 'selfieJoin' : 'selfieCalm', h - 0.25, 0.85), flip: false }));
  }
  if (kind === 'share') {
    const [a, b] = right(m[0]!, m[1]!, face) ? [m[0]!, m[1]!] : [m[1]!, m[0]!];
    return done('share', m.map((q) => (q === a ? at(a, 'showPhone', face, 0.8) : at(b, 'seePhone', face + 0.3, 0.8))));
  }
  const t = m[lead]!;
  return done('look', m.map((b) => b === t ? { ...at(b, u(14) < 0.8 ? 'view' : 'point', face), flip: m.some((o) => o !== b && right(b, o, face)) }
    : { ...at(b, pick(rnd(b.key, 15), ['follow', 'gaze', 'gazeFold', 'gaze', 'gazeFold'] as const), face), flip: right(b, t, face) }));
}
