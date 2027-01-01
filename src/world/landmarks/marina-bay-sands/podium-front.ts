// Layout of the Bayfront Avenue frontage: pure data shared by geometry, baking, planting and metadata.
import type { Vec2 } from '../_kit/pure';
import { HALLS, type Hall, type P2, type P3 } from './podium-plan';

export const FLOOR = 0.36;
/** Glazing line behind the white frame, back of the modelled rooms and the hall core behind them. */
export const FACE = -8, BACK = -16, CORE = 19;
/** Ceiling of the ground floor and floor of the upper storeys. */
export const LOW = 5.4, UPPER = 6.6;
export const beamOf = (H: Hall) => H.top - 3.4;
export const CANOPY_Y = 5.5, CANOPY_Z = -1.2;

export type Upper = 'fins' | 'bands' | 'grid' | 'board' | 'clad' | 'portal' | 'decks' | 'corner' | 'link' | 'solid';
/** 'lightbox' is the continuous lower register of the casino Artwall. */
export type Ground = 'dining' | 'boutique' | 'lobby' | 'foyer' | 'louvre' | 'lounge' | 'lightbox';

export interface Bay {
  hall: number; i: number; t0: number; t1: number; w: number;
  upper: Upper; ground: Ground;
  /** Frame origin on the chord; +x runs along the front and +z outward. */
  o: P2; u: P2; n: P2; rot: number;
  /** Clear span between the party walls. */
  x0: number; x1: number;
  /** Glazing plane and back wall of this bay. */
  z: number; back: number;
  /** Centre, half width and depth of the entrance recess. */
  ex: number; ew: number; ed: number;
  /** Deterministic 0..1 variation. */
  r: number;
}

const U: Record<string, Upper> = { f: 'fins', b: 'bands', g: 'grid', p: 'portal', d: 'board', c: 'clad', k: 'decks', x: 'corner', L: 'link', S: 'solid' };
const G: Record<string, Ground> = { d: 'dining', s: 'boutique', l: 'lobby', v: 'louvre', r: 'lounge', f: 'foyer', a: 'lightbox' };
// Read off street photographs, running from the south end northward. The casino carries the Artwall from
// just south of the link bridge to its main entrance under the last solid bay; the theatre is glazed throughout.
const PLAN: [string, string][][] = [
  [['gkkkkkx', 'lvvvvvl'], ['xccggccggpccg', 'lvvffvvvflvvf']],
  [['gbbLffffSSSb', 'ffaaaaaaaalf']],
  [['pggddgggdgg', 'lffflffffff']],
];

const d2 = (a: Vec2, c: Vec2) => Math.hypot(a[0] - c[0], a[1] - c[1]);
const hash = (a: number) => { const s = Math.sin(a * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Distance along the expo front to its south-east corner. */
export const EXPO_CORNER = HALLS[0].front.pts.slice(1, 5).reduce((l, q, k) => l + d2(HALLS[0].front.pts[k], q), 0);

function layout(H: Hall, hall: number): Bay[] {
  const F = H.front, cuts = hall === 0 ? [0, EXPO_CORNER, F.len] : [0, F.len];
  const out: Bay[] = [];
  PLAN[hall].forEach(([up, gr], c) => {
    const n = up.length, w = (cuts[c + 1] - cuts[c]) / n;
    for (let k = 0; k < n; k++) {
      const t0 = cuts[c] + k * w, t1 = t0 + w, a = F.at(t0), e = F.at(t1), L = d2(a, e), i = out.length;
      const u: P2 = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], nn: P2 = [-u[1], u[0]];
      const upper = U[up[k]], ground = upper === 'portal' ? 'lobby' : G[gr[k]];
      const r = hash(hall * 31 + i);
      const first = i === 0, last = c === cuts.length - 2 && k === n - 1;
      // Keep clear of the slanted end walls.
      const x0 = first ? 2.2 : upper === 'corner' && k === 0 ? 4.5 : 0.45, x1 = L - (last ? (hall === 2 ? 0.8 : 2.6) : upper === 'corner' && k === n - 1 ? 4.5 : 0.45);
      const z = upper === 'portal' ? FACE - 2.5 : upper === 'corner' ? -4.5 : upper === 'decks' ? -3.5 : FACE;
      const back = upper === 'corner' ? -10 : upper === 'decks' ? -12 : first || last ? (upper === 'portal' ? -15 : -12.5) : BACK;
      const big = ground === 'lobby', casino = hall === 1;
      const ew = Math.min(upper === 'portal' ? 3.6 : big ? (casino ? 4.2 : 2.6) : ground === 'foyer' ? 1.8 : 1.5, (x1 - x0) / 2 - 1.2);
      const ex = ground === 'lightbox' ? x0 + 2.6 : big || ground === 'foyer' || x1 - x0 < 9 ? (x0 + x1) / 2 : r < 0.5 ? x0 + 3.4 : x1 - 3.4;
      out.push({ hall, i, t0, t1, w: L, upper, ground, o: a, u, n: nn, rot: Math.atan2(nn[0], nn[1]), x0, x1, z, back, ex, ew, ed: upper === 'portal' ? 2.0 : big ? (casino ? 3.4 : 2.6) : ground === 'foyer' ? 1.2 : 2.2, r });
    }
  });
  return out;
}

export const BAYS: Bay[][] = HALLS.map(layout);
export const bayAt = (q: Bay, x: number, z: number): P2 => [q.o[0] + q.u[0] * x + q.n[0] * z, q.o[1] + q.u[1] * x + q.n[1] * z];
export const bayP = (q: Bay, x: number, y: number, z: number): P3 => { const p = bayAt(q, x, z); return [p[0], y, p[1]]; };
export const bayDir = (q: Bay, x: number, y: number, z: number): P3 => [q.u[0] * x + q.n[0] * z, y, q.u[1] * x + q.n[1] * z];

export const hasRoom = (q: Bay) => q.ground !== 'louvre' && q.ground !== 'lightbox' && q.upper !== 'decks';
/** The first light-box bay opens with a side door before the continuous run begins. */
export const sideDoor = (q: Bay) => q.ground === 'lightbox' && BAYS[q.hall][q.i - 1]?.ground !== 'lightbox';
/** Bays carrying the finned upper register of the Artwall. */
export const finned = (q: Bay | undefined) => !!q && (q.upper === 'fins' || q.upper === 'link');
/** Depth of the Artwall's upper register in the bay frame: a sine wave running along the front. */
export const waveZ = (q: Bay, x: number) => FACE + 1.3 + 1.1 * Math.sin(((q.t0 + x) / 39) * Math.PI * 2);
/** Planter along the frame line: [x0, x1] or null. */
export function planterOf(q: Bay): [number, number] | null {
  if (q.upper === 'portal' || q.upper === 'corner' || q.upper === 'link' || q.ground === 'lobby') return null;
  if (q.upper === 'decks' || q.ground === 'louvre') return [1.6, q.w - 1.6];
  // Low beds leave the light boxes in view.
  if (q.ground === 'lightbox') return q.i % 3 === 1 ? [2.5, q.w - 2.5] : null;
  if (q.ground === 'foyer') return q.i % 3 === 0 ? [1.6, q.ex - q.ew - 1.2] : null;
  if (q.i % 2) return null;
  return q.ex < q.w / 2 ? [q.ex + q.ew + 1.2, q.w - 1.6] : [1.6, q.ex - q.ew - 1.2];
}
export const PLANTER_Z = 0.2, PLANTER_Y = 0.8;

/** Hall core pulled back behind the modelled rooms, and the index of its last front point. */
export function coreRing(H: Hall, idx: number): { ring: Vec2[]; last: number } {
  const F = H.front, n = F.pts.length;
  let acc = 0;
  const ts = F.pts.map((p, i) => (acc += i ? d2(F.pts[i - 1], p) : 0));
  const rest = H.body.slice(n);
  /** Walk along the side wall until it is CORE behind the front. */
  const slide = (t: number, side: Vec2[]): [Vec2, number] => {
    const o = F.pts[t ? n - 1 : 0], nn = F.n(t), depth = (p: Vec2) => -((p[0] - o[0]) * nn[0] + (p[1] - o[1]) * nn[2]);
    let p = o;
    for (let k = 0; k < side.length; k++) {
      const q = side[k], a = depth(p), c = depth(q);
      if (c >= CORE) { const s = (CORE - a) / (c - a); return [[p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s], k]; }
      p = q;
    }
    return [p, 0];
  };
  const [s0, k0] = slide(0, [...rest].reverse()), [s1, k1] = idx === 2 ? [rest[0], 1] : slide(F.len, rest);
  const front: Vec2[] = [s0];
  ts.forEach((t, i) => {
    if (i === 0 || i === n - 1) return;
    if (idx === 0 && i !== 4 && Math.abs(t - EXPO_CORNER) < CORE) return;
    if (idx === 0 && i === 4) {
      const a = F.n(t - 20), c = F.n(t + 20), k = CORE / (1 + a[0] * c[0] + a[2] * c[2]), p = F.pts[i];
      front.push([p[0] - (a[0] + c[0]) * k, p[1] - (a[2] + c[2]) * k]);
      return;
    }
    const p = F.at(t, -CORE), along = (q: Vec2) => { const d = F.n(t); return (q[0] - p[0]) * d[2] - (q[1] - p[1]) * d[0]; };
    if ((t < 40 && along(s0) > -1) || (t > F.len - 40 && along(s1) < 1)) return;
    front.push(p);
  });
  front.push(s1);
  return { ring: [...front, ...rest.slice(k1, rest.length - k0)], last: front.length - 1 };
}
export const coreOf = (H: Hall, idx: number) => coreRing(H, idx).ring;

/** Potted plants inside a ground-floor room: [x, z, height]. */
export function potsOf(q: Bay): [number, number, number][] {
  if (!hasRoom(q) || (q.ground !== 'lobby' && q.ground !== 'foyer')) return [];
  const cx = (q.x0 + q.x1) / 2, w = q.x1 - q.x0;
  if (q.upper === 'portal') return [[cx - w / 2 + 1.3, q.z - 1.3, 3.2], [cx + w / 2 - 1.3, q.z - 1.3, 3.2]];
  if (q.ground === 'lobby') return [[cx - w * 0.36, q.back + 1.2, 2.8], [cx + w * 0.36, q.back + 1.2, 2.8]];
  return [[q.x0 + 1.4, q.z - 1.5, 2.6], ...(q.r < 0.5 ? [[q.x1 - 1.4, q.z - 1.5, 2.6] as [number, number, number]] : [])];
}
export const POT_H = 0.6;
