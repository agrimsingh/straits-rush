import type { City } from '../kit/city';
import { hash, hashStr } from '../kit/geom';
import type { MeshBuilder } from '../kit/mesh';
import { SPORTS } from './court-sports';
import { coverIndex, isGrassPitch, type CoverInfo } from './cover';
import { M, sty } from './surf';

export interface Frame { cx: number; cz: number; dx: number; dz: number; hl: number; hw: number }

/** Order matches the branches of `gCourt` in the ground shader. Lengths are half extents of the marked court. */
export const SPORT = [
  { name: 'tennis', hl: 11.885, hw: 5.485, run: 4.5, side: 2.6, fence: 3.6 },
  { name: 'basketball', hl: 14, hw: 7.5, run: 1.5, side: 1.5, fence: 4 },
  { name: 'futsal', hl: 20, hw: 10, run: 1, side: 1, fence: 5 },
  { name: 'volleyball', hl: 9, hw: 4.5, run: 2.5, side: 2.5, fence: 3 },
  { name: 'badminton', hl: 6.7, hw: 3.05, run: 1.5, side: 1, fence: 0 },
  { name: 'multi', hl: 15, hw: 10, run: 1.5, side: 1.5, fence: 3.6 },
  { name: 'bowls', hl: 15, hw: 15, run: 0, side: 0, fence: 0 },
] as const;
export const MULTI = 5, BOWLS = 6;

/** Surface colours, linear: playing area, surround, and the keys of a basketball court. `wear` scales weathering. */
export const COURT_COLOURS: { play: number[]; out: number[]; key: number[]; wear?: number }[] = [
  { play: [0.05, 0.105, 0.064], out: [0.043, 0.092, 0.058], key: [0.17, 0.075, 0.055] }, // all green
  { play: [0.05, 0.088, 0.15], out: [0.06, 0.108, 0.07], key: [0.13, 0.08, 0.06] }, // blue in green
  { play: [0.075, 0.11, 0.085], out: [0.15, 0.062, 0.052], key: [0.16, 0.07, 0.054] }, // grey green in red
  { play: [0.15, 0.07, 0.052], out: [0.062, 0.1, 0.068], key: [0.105, 0.09, 0.063] }, // red in green
  { play: [0.16, 0.07, 0.055], out: [0.05, 0.09, 0.17], key: [0.12, 0.08, 0.1] }, // red in blue
  { play: [0.022, 0.1, 0.27], out: [0.13, 0.04, 0.036], key: [0.04, 0.11, 0.08] }, // 5 Duxton: blue, green keys, red border
  { play: [0.085, 0.125, 0.072], out: [0.08, 0.118, 0.068], key: [0.085, 0.125, 0.072], wear: 2 }, // 6 faded multi-purpose turf
  { play: [0.05, 0.078, 0.032], out: [0.33, 0.305, 0.265], key: [0.02, 0.028, 0.016] }, // 7 bowling green: turf, surround, ditch
  { play: [0.04, 0.098, 0.052], out: [0.037, 0.09, 0.049], key: [0.04, 0.098, 0.052], wear: 1.3 }, // 8 club tennis turf
];
/** Added to the colour index on floodlit courts. */
export const LIT = 16;

/** Half extents of the club's bowling green, widths of its raised surround at -u, +u, -v, +v, the ditch inside it, and its height. */
export const GREEN = { hl: 18.29, hw: 15.81, bank: [2.8, 1.1, 1.2, 1.2], ditch: 0.35, rise: 0.22 };

export type Site = 'club-tennis' | 'club-multi' | 'club-green' | 'duxton';
interface Seen { sport: number; colour: number; along?: [number, number]; site: Site; across?: number; k?: number; apron?: number; lit?: boolean }

// At the Singapore Cricket Club +u runs south-east toward the tennis courts and -v faces the Padang.
const CLUB: [number, number] = [0.866, 0.5];
/** Courts seen in photographs. `along` is the direction of play in plan. */
const SEEN: Record<string, Seen> = {
  w335020663: { sport: 0, colour: 8, along: CLUB, site: 'club-tennis', across: 15, k: 0.94, lit: true },
  w335020664: { sport: MULTI, colour: 6, along: CLUB, site: 'club-multi', lit: true },
  w335020666: { sport: BOWLS, colour: 7, along: CLUB, site: 'club-green', lit: true },
  w171975658: { sport: 1, colour: 5, site: 'duxton', k: 0.9, apron: 0 },
  w171975660: { sport: 2, colour: 5, site: 'duxton' },
};

export interface Court {
  ci: CoverInfo;
  f: Frame;
  sport: number;
  colour: number;
  /** Courts across and along the frame, spacing between their centres, and scale of the markings. */
  n: number; m: number; across: number; along: number; k: number;
  /** Run-off outside the mapped outline, where only the marked court was mapped. */
  apron: number;
  seed: number;
  site: Site | null;
  /** Floodlight masts stand beside this enclosure. */
  lit: boolean;
}

const sportOf = (tag: string | undefined, f: Frame) => {
  if (tag === 'tennis' || tag === 'multi') return 0;
  if (tag === 'basketball') return 1;
  if (tag === 'soccer' || tag === 'futsal') return 2;
  if (tag === 'volleyball') return 3;
  if (tag === 'badminton' || tag === 'pickleball') return 4;
  return f.hl < 8 ? 4 : f.hw > 6.8 && f.hl < 16 ? 1 : 0;
};

export const isRect = (ci: CoverInfo, f: Frame) => ci.area > 0.8 * 4 * f.hl * f.hw;

function fit(ci: CoverInfo, f0: Frame): Court | null {
  const c = ci.c, seen = SEEN[c.geo];
  if (!seen && (c.kind !== 'pitch' || isGrassPitch(c, ci.area) || /skate/i.test(c.name ?? '') || f0.hl < 5.5 || f0.hw < 2.8)) return null;
  let f = f0;
  if (seen?.along) {
    if (Math.abs(f.dx * seen.along[0] + f.dz * seen.along[1]) < 0.7) f = { ...f, dx: -f.dz, dz: f.dx, hl: f.hw, hw: f.hl };
    if (f.dx * seen.along[0] + f.dz * seen.along[1] < 0) f = { ...f, dx: -f.dx, dz: -f.dz };
  }
  if (seen?.sport === BOWLS) f = { ...f, hl: GREEN.hl, hw: GREEN.hw };
  const sport = seen?.sport ?? sportOf(SPORTS.get(c.geo), f), S = SPORT[sport];
  const square = isRect(ci, f);
  // a bare outline of the markings gets a strip of run-off around it
  const bare = square && f.hl < S.hl + 1.2 && f.hw < S.hw + 0.8 && f.hl > S.hl * 0.8;
  const apron = seen?.apron ?? (bare ? (sport === 0 ? 2 : 1) : 0);
  const L = f.hl + apron, W = f.hw + apron, grid = square && sport < MULTI;
  const n = grid ? Math.max(1, Math.min(7, Math.floor((2 * W + S.side) / (2 * S.hw + S.side)))) : 1;
  const m = grid ? Math.max(1, Math.min(3, Math.floor((2 * L + S.run) / (2 * S.hl + S.run)))) : 1;
  const across = seen?.across ?? Math.min(63.75, Math.floor(((2 * W) / n) * 4) / 4), along = Math.min(127.5, Math.floor(((2 * L) / m) * 2) / 2);
  const tight = Math.min(1, (along / 2 - (apron ? 0.6 : 0.4)) / S.hl, (across / 2 - 0.3) / S.hw);
  // leave room to play around the lines without shrinking a court far below its size
  const roomy = Math.min((along / 2 - S.run * 0.6) / S.hl, (across / 2 - S.side * 0.6) / S.hw);
  const k = seen?.k ?? (sport === BOWLS ? 1 : Math.max(0.5, Math.min(tight, Math.max(roomy, tight * 0.88))));
  // neighbouring courts of one club share a colour
  const h = hash(Math.floor(f.cx / 150) * 977 + Math.floor(f.cz / 150), 11);
  const colour = seen?.colour ?? (sport === 0 ? [2, 2, 2, 0, 4, 1][Math.floor(h * 6)] : [1, 2, 4, 3][Math.floor(h * 4)]);
  const seed = (hashStr(c.geo) % 251) / 251;
  const lit = seen ? !!seen.lit : !!S.fence && square && ci.area > 550 && seed < 0.6;
  return { ci, f, sport, colour, n, m, across, along, k: Math.floor(k * 255) / 255, apron, seed, site: seen?.site ?? null, lit };
}

/** Layouts of every hard court in the city. */
export function courtsOf(city: City, frame: (r: number[]) => Frame) {
  return city.memo('ground.courts', () => {
    const out = new Map<CoverInfo, Court>();
    for (const [c, ci] of coverIndex(city)) if (c.kind === 'pitch' || c.geo in SEEN) { const q = fit(ci, frame(c.ring)); if (q) out.set(ci, q); }
    return out;
  });
}

export const toWorld = (f: Frame, u: number, v: number): [number, number] => [f.cx + u * f.dx - v * f.dz, f.cz + u * f.dz + v * f.dx];

/** Outline of a court's run-off. */
export function apronRing(q: Court) {
  const L = q.f.hl + q.apron, W = q.f.hw + q.apron;
  return [[-L, -W], [L, -W], [L, W], [-L, W]].flatMap(([u, v]) => toWorld(q.f, u, v));
}

/** Select the court surface; uv is metres in the court's frame. */
export function courtSurface(m: MeshBuilder, q: Court, lift: number, lit = q.lit) {
  m.sid = M.pitch + lift + sty(q.colour + (lit ? LIT : 0));
  m.r = q.k; m.g = q.seed; m.b = Math.min(1, (q.f.hl + q.apron) / 63.75); m.ao = Math.min(1, (q.f.hw + q.apron) / 63.75);
  m.glow = q.sport + 8 * q.n + 64 * q.m + 256 * Math.round(q.across * 4) + 65536 * Math.round(q.along * 2);
}

/** Centres of the marked courts in frame coordinates. */
export function centres(q: Court) {
  const out: [number, number][] = [];
  for (let j = 0; j < q.m; j++) for (let i = 0; i < q.n; i++) out.push([(j - (q.m - 1) / 2) * q.along, (i - (q.n - 1) / 2) * q.across]);
  return out;
}

/** Mast positions along u, as a share of the half length; the shader lights the same spots. */
export const mastsAlong = (q: Court) => (q.f.hl + q.apron - 0.1 > 14 ? [-0.5, 0.5] : [0]);
