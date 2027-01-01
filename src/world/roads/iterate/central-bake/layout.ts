// Where each baked piece stands beside Straits View on skyline-glide, from the Marina Boulevard crossing to
// where the fitted Central Boulevard streetscape takes over. `e` is metres outside the corridor edge; side +1 is left.
import type { CrowdSpot } from '../../../crowds/api';
import { Rng, type V } from '../../../lookdev/stretch/dress/geo';
import type { Route } from '../../../lookdev/stretch/dress/site';
import { grow, type BedSpec, type TreeSpec } from '../../../lookdev/stretches/straitsview/foliage';
import type { Placement } from './pack';
import type { Variant } from './plan';
import type { SignId } from './signs';

export type Side = 1 | -1;
export type Ring = [number, number][];

/** Span taken over from the Straits View stretch. The right side runs on to the first fitted bed there. */
export const FROM = 3890, LEFT_END = 4129, RIGHT_END = 4150;
export const KERB = 0.16;
/** Heights of the two wall modules above the kerb, and the thickness of front and rear walls. */
export const WALL = { low: 0.36, high: 0.46 }, FRONT = 0.24, REAR = 0.18;

export interface Ground {
  ground(x: number, z: number): number;
  solid(x: number, z: number, r?: number): boolean;
  /** True within `r` of the branch across the lawn. */
  branch(x: number, z: number, r: number): boolean;
  wall?: { s0: number; s1: number } | null;
  /** Whether the fitted streetscape continues past the left end. */
  joined: boolean;
}

export interface Item extends Omit<Placement, 'signs'> { s: number; signs?: SignId[] }
/** A quad of made ground: corners, occlusion per corner and material. */
export interface Patch { s: number; p: [V, V, V, V]; ao: [number, number, number, number]; mat: 'pave' | 'mulch' | 'lawn' | 'stone2'; n: V }
export interface Run { s0: number; s1: number; side: Side; e0: number; e1: number; top: number; bay: boolean }
export interface Layout {
  items: Item[]; patches: Patch[]; runs: Run[];
  beds: BedSpec[]; trees: TreeSpec[]; fans: CrowdSpot[];
  /** Footprints cleared of city furniture and low planting. */
  clear: Ring[];
  /** Footprints cleared of city trees. */
  fell: Ring[];
}

/** Ground floors of Marina Bay Financial Centre towers 1 and 2, which the city's building test misses. */
const frame = (x: number, z: number, deg: number, pts: [number, number][]): Ring => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return pts.map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]);
};
const TOWERS: Ring[] = [
  frame(120.55, 278.4, 19.9, [[0, 4.5], [42.5, 4.5], [42.5, 41], [33, 50.5], [0, 50.5]]),
  frame(80.85, 346.63, 31.95, [[-3, -3], [40, -3], [40, 43.8], [-9, 43.8], [-9, 5], [-3, 5]]),
];
function inRing(x: number, z: number, r: Ring) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!, b = r[j]!;
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export const inTower = (x: number, z: number) => TOWERS.some((r) => inRing(x, z, r));

/** `deep` and `hedge` size the open beds; `bay` and `low` size the narrower, lower beds in front of spectators. */
interface Look { wall: 'low' | 'high'; hedge: number; deep: number; tier: number; bay: number; low: number; pots: boolean }
export const LOOKS: Record<Variant, Look> = {
  stone: { wall: 'high', hedge: 0.52, deep: 1.8, tier: 0.2, bay: 0.9, low: 0.3, pots: true },
  lush: { wall: 'low', hedge: 0.66, deep: 2.4, tier: 0.26, bay: 1.0, low: 0.38, pots: false },
};

interface Bed {
  s0: number; s1: number; side: Side;
  /** Planted width; the look's own when left out. */
  w?: number;
  e0?: number;
  /** Loose clumps instead of one clipped run. */
  loose?: boolean;
  /** Spectators stand right behind: keep it narrow and low. */
  bay?: boolean;
  wall?: 'low' | 'high';
  /** Draw a kerb where the stretch has none. */
  kerb?: boolean;
  /** Leave this end open against a neighbour. */
  open0?: boolean; open1?: boolean;
}

/** Onlookers the race derives per 5 m from s 4060, within 9 m of the edge, counted at medium. */
const DERIVED: Record<Side, number[]> = {
  1: [3, 2, 0, 8, 5, 3, 0, 0, 1, 10, 37, 44, 7, 8],
  [-1]: [1, 3, 17, 27, 14, 0, 0, 0, 2, 5, 7, 11, 15, 15, 26, 27, 18, 8],
};
const derived = (s: number, side: Side) => DERIVED[side][Math.floor((s - 4060) / 5)] ?? 0;
/** Where the stretch gathered its own spectators: [s0, s1, side, people]. */
const GATHER: [number, number, Side, number][] = [
  [3935, 3948, 1, 34], [3967, 3985, 1, 48], [3985, 3999, -1, 36], [4015, 4031, 1, 36], [4046, 4062, 1, 30],
];
const POSES = ['cheer', 'cheer', 'clap', 'watch', 'photo', 'cheer', 'clap', 'cheer', 'look', 'clap'];
/** Posts the stretch keeps: [s, side, e]. */
const POSTS: [number, number, number][] = [
  [3896, 1, 1], [3936, 1, 1], [3966, 1, 1], [3983, -1, 1], [4012, 1, 1], [4042, 1, 1], [4094, -1, 1],
  [3940, 1, 1], [3990, 1, 1], [4040, 1, 1], [4001, -1, 1.6], [4102, 1, 1.1], [4114, 1, 1.1], [4126, 1, 1.1],
  [3934.2, 1, 0.9], [3968.2, 1, 0.9], [3983.8, 1, 0.9], [3986.2, -1, 0.9], [4018.2, 1, 0.9], [4048.2, 1, 0.9],
  [4070, -1, 0.9], [4092, -1, 0.9], [4114, -1, 0.9], [4136, -1, 0.9],
];

type Sign = [s: number, side: Side, e: number, model: string, faces: SignId[], yaw?: number];
/** Surveyed signs, moved out to the corridor edge where the survey puts them inside it. */
const SIGNS: Sign[] = [
  [3903.5, 1, 1.2, 'oneway', ['oneway', 'marina', 'marina']],
  [3923.5, 1, 1.3, 'advance', ['advance']],
  [3931, 1, 1.0, 'tall', ['mrt']],
  [3956, 1, 1.2, 'lanes', ['lanes']],
  [3987.5, 1, 1.0, 'disc', ['nocross', 'ahead']],
  [3979.5, -1, 1.0, 'disc', ['nocross', 'ahead2']],
  [4045.5, 1, 1.0, 'disc', ['nocross', 'ahead']],
  [4066, -1, 1.0, 'disc', ['nocross', 'ahead2']],
  [4094, 1, 1.0, 'disc', ['noturn', 'ahead']],
  [4098, 1, 1.3, 'names', ['central', 'central', 'straits', 'straits']],
  [4109, -1, 1.1, 'names', ['central', 'central', 'straits', 'straits']],
];

export function layOut(R: Route, G: Ground, variant: Variant, old: TreeSpec[]): Layout {
  const look = LOOKS[variant], r = new Rng(3950), y0 = R.p(4000, 0)[1];
  const out: Layout = { items: [], patches: [], runs: [], beds: [], trees: [], fans: [], clear: [], fell: [] };
  const at = (s: number, side: number, e: number, h = 0): V => { const p = R.out(s, side, e); p[1] = y0 + h; return p; };
  const dir = (a: V, b: V): [number, number] => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; };
  const fwd = (s: number) => dir(at(s - 0.5, 1, 0), at(s + 0.5, 1, 0));
  const away = (s: number, side: number) => dir(at(s, side, 0), at(s, side, 1));
  const solid = (x: number, z: number, m = 0) => inTower(x, z) || G.solid(x, z, m);
  const rooms = new Map<number, number>();
  const room = (s: number, side: Side) => {
    const q = Math.round(s), k = q * 2 + (side > 0 ? 1 : 0);
    let v = rooms.get(k);
    if (v === undefined) {
      v = 14;
      for (let e = 0.5; e < 14; e += 0.25) { const p = at(q, side, e); if (solid(p[0], p[2]) || (side < 0 && q > 4040 && G.branch(p[0], p[2], 0.8))) { v = e; break; } }
      rooms.set(k, v);
    }
    return v;
  };
  const strip = (s0: number, s1: number, side: number, e0: number, e1: number): Ring => {
    const A: Ring = [], B: Ring = [], n = Math.max(1, Math.ceil((s1 - s0) / 5));
    for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n, a = at(s, side, e0), b = at(s, side, e1); A.push([a[0], a[2]]); B.push([b[0], b[2]]); }
    return [...A, ...B.reverse()];
  };
  const UP: V = [0, 1, 0];

  // ---- Placing models.
  /** A model whose +x runs from a to b and whose +z points along `o`. */
  const span = (model: string, len: number, s: number, a: V, b: V, o: [number, number], tone = 1) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), [ax, az] = dir(a, b);
    // Square the depth axis to the run.
    const sg = ax * o[1] - az * o[0] > 0 ? 1 : -1;
    out.items.push({ s, model, x: a[0], y: a[1], z: a[2], ax, az, ox: -az * sg, oz: ax * sg, sx: L / len, tone });
  };
  const run = (model: string, len: number, s0: number, s1: number, side: Side, e: number, h = 0, vary = 0) => {
    const n = Math.max(1, Math.round((s1 - s0) / len));
    for (let i = 0; i < n; i++) {
      const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
      span(model, len, a, at(a, side, e, h), at(b, side, e, h), away((a + b) / 2, side), 1 + r.r(-vary, vary));
    }
  };
  /** A model facing oncoming traffic, turned `yaw` radians toward the road. */
  const facing = (model: string, s: number, side: Side, e: number, h = KERB, signs?: SignId[], yaw = 0.25): Item => {
    const p = at(s, side, e, h), [fx, fz] = fwd(s), c = Math.cos(yaw * side), n = Math.sin(yaw * side);
    // Turning the model's +x away from the road swings its face toward it.
    const ax = fx * c + fz * n, az = fz * c - fx * n;
    const it: Item = { s, model, x: p[0], y: p[1], z: p[2], ax, az, ox: -az, oz: ax, signs };
    out.items.push(it); return it;
  };
  /** A model with its front toward the road. */
  const beside = (model: string, s: number, side: Side, e: number, h = KERB): Item => {
    const p = at(s, side, e, h), [ox, oz] = away(s, side);
    const it: Item = { s, model, x: p[0], y: p[1], z: p[2], ax: oz, az: -ox, ox, oz };
    out.items.push(it); return it;
  };
  const local = (it: Item, u: number, w: number, h = 0): V => [it.x + it.ax * u + it.ox * w, it.y + h, it.z + it.az * u + it.oz * w];
  const bedOn = (it: Item, x0: number, x1: number, z0: number, z1: number, h: number, height: number) => {
    const n = Math.max(1, Math.ceil((x1 - x0) / 2)), inner: V[] = [], outer: V[] = [];
    for (let i = 0; i <= n; i++) { const u = x0 + ((x1 - x0) * i) / n; inner.push(local(it, u, z0, h)); outer.push(local(it, u, z1, h)); }
    out.beds.push({ kind: 'hedge', height, inner, outer, at: it.s });
  };
  const foot = (it: Item, x0: number, x1: number, z0: number, z1: number): Ring =>
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([u, w]) => { const p = local(it, u!, w!); return [p[0], p[2]] as [number, number]; });

  // ---- Ground.
  const floor = (s0: number, s1: number, side: Side, a: (s: number) => number, b: (s: number) => number, h: number, mat: Patch['mat'], ao0 = 1, ao1 = 1, step = 3) => {
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    for (let i = 0; i < n; i++) {
      const u = s0 + ((s1 - s0) * i) / n, w = s0 + ((s1 - s0) * (i + 1)) / n;
      if (b(u) - a(u) < 0.02 && b(w) - a(w) < 0.02) continue;
      out.patches.push({ s: u, mat, n: UP, p: [at(u, side, a(u), h), at(w, side, a(w), h), at(w, side, Math.max(a(w), b(w)), h), at(u, side, Math.max(a(u), b(u)), h)], ao: [ao0, ao0, ao1, ao1] });
    }
  };
  const skirt = (s: number, p: V, q: V, n: [number, number]) =>
    out.patches.push({ s, mat: 'stone2', n: [n[0], 0, n[1]], p: [[p[0], y0 - 0.3, p[2]], [q[0], y0 - 0.3, q[2]], q, p], ao: [0.4, 0.4, 0.95, 0.95] });
  /** Paving behind the edge, out to `depth`. */
  const pave = (s0: number, s1: number, side: Side, from: number, depth: number, mat: Patch['mat'] = 'pave') => {
    const d = (s: number) => Math.max(from + 0.1, Math.min(depth, room(s, side) + 0.3)), h = KERB - 0.01;
    floor(s0, s1, side, () => from, (s) => Math.min(d(s), from + 0.6), h, mat, from > 0.5 ? 0.45 : 0.8, 1);
    floor(s0, s1, side, (s) => Math.min(d(s), from + 0.6), d, h, mat);
    const n = Math.max(1, Math.ceil((s1 - s0) / 3));
    for (let i = 0; i < n; i++) {
      const u = s0 + ((s1 - s0) * i) / n, w = s0 + ((s1 - s0) * (i + 1)) / n;
      skirt(u, at(u, side, d(u), h), at(w, side, d(w), h), away(u, side));
    }
    const [fx, fz] = fwd(s0), [gx, gz] = fwd(s1);
    skirt(s0, at(s0, side, from, h), at(s0, side, d(s0), h), [-fx, -fz]);
    skirt(s1, at(s1, side, from, h), at(s1, side, d(s1), h), [gx, gz]);
  };

  // ---- Beds in granite walls.
  const H = WALL[look.wall], soil = KERB + H - 0.08, sfx = look.wall === 'high' ? 'hi' : '';
  const hedge = (s0: number, s1: number, side: Side, a: number, b: number, height: number, h = soil - 0.04) => {
    // Long beds are cut where the foliage batches, so each part keeps its own level of detail.
    for (let u = s0; u < s1 - 0.01;) {
      const w = Math.min(s1, (Math.floor(u / 60) + 1) * 60), n = Math.max(1, Math.ceil((w - u) / 2));
      const S = Array.from({ length: n + 1 }, (_, i) => u + ((w - u) * i) / n);
      out.beds.push({ kind: 'hedge', height, inner: S.map((s) => at(s, side, a, h)), outer: S.map((s) => at(s, side, b, h)), at: u });
      u = w;
    }
  };
  const clumps = (a: number, b: number, side: Side, i0: number, i1: number, h: number, y: number, k = 1.3) => {
    hedge(a, b, side, i0, i1 + 0.04, h * 0.8, y);
    for (let s = a + 0.3; s < b - 1.5;) {
      const L = Math.min(b - s, r.r(1.8, 3.8)), w = i1 - i0, c = r.r(0.05, 0.25);
      hedge(s, s + L, side, i0 + w * c, i0 + w * (c + r.r(0.55, 0.75)), h * r.r(1.02, k), y);
      s += L + r.r(0.5, 2.5);
    }
  };
  const bed = (B: Bed) => {
    const { s0, s1, side } = B, e0 = B.e0 ?? 0.28, w = B.w ?? (B.bay ? look.bay : look.deep), i0 = e0 + FRONT - 0.04, i1 = e0 + FRONT + w, e1 = i1 + REAR;
    const kind = B.wall ?? look.wall, top = KERB + WALL[kind], sx = kind === 'high' ? 'hi' : '', y = top - 0.12;
    if (B.kerb) run('kerb', 2, s0, s1, side, 0);
    run('wall' + sx, 3, s0, s1, side, e0, 0, 0.05);
    run('rear' + sx, 3, s0, s1, side, i1);
    for (const [s, sg, open] of [[s0, -1, B.open0], [s1, 1, B.open1]] as const) {
      const [fx, fz] = fwd(s);
      // Where a narrower run joins, only the step behind it shows.
      span('end' + sx, 1.5, s, at(s, side, open ? e0 + FRONT + 0.6 : e0 + 0.02), at(s, side, e1), [-fx * sg, -fz * sg]);
    }
    floor(s0, s1, side, () => i0, () => i1, top - 0.08, 'mulch', 0.5, 0.5);
    out.runs.push({ s0, s1, side, e0, e1, top, bay: !!B.bay });
    const a = s0 + (B.open0 ? 0 : 0.12), b = s1 - (B.open1 ? 0 : 0.12), h = look.hedge * (w < 1.2 ? 0.9 : 1);
    if (B.bay) hedge(a, b, side, i0, i1 + 0.04, look.low, y);
    else if (B.loose) clumps(a, b, side, i0, i1, h, y);
    else if (w >= 1.35) {
      // Two clipped tiers, as along Marina Boulevard and Straits View.
      const m = i0 + w * 0.5;
      hedge(a, b, side, i0, m + 0.1, h * 0.85, y);
      if (look.pots) hedge(a + 0.1, b - 0.1, side, m, i1 + 0.04, h + look.tier, y);
      else clumps(a + 0.1, b - 0.1, side, m, i1, h + look.tier * 0.7, y, 1.25);
    } else hedge(a, b, side, i0, i1 + 0.04, h, y);
    return e1;
  };
  const runAt = (s: number, side: Side) => out.runs.find((q) => q.side === side && s >= q.s0 - 0.3 && s <= q.s1 + 0.3);
  const rearAt = (s: number, side: Side) => runAt(s, side)?.e1 ?? 0.3;
  const busy = (s: number, side: Side) => !!runAt(s, side)?.bay;
  /** A bed along the edge with paving behind it. */
  const chain = (s0: number, s1: number, side: Side, o: Partial<Bed> = {}, depth = 7, mat: Patch['mat'] = 'pave') => {
    let lim = 14; for (let s = s0; s <= s1; s += 2) lim = Math.min(lim, room(s, side));
    const w = Math.max(0.7, Math.min(o.w ?? (o.bay ? look.bay : look.deep), lim - (o.e0 ?? 0.28) - (o.bay ? 2.2 : 1.4)));
    const e1 = bed({ ...o, s0, s1, side, w });
    pave(s0, s1, side, e1 - 0.05, depth, mat);
  };
  /** A run of joined beds: [end, in front of spectators]. */
  const joined = (s0: number, side: Side, parts: [number, boolean, Partial<Bed>?][], o: Partial<Bed> = {}, depth = 7, mat: Patch['mat'] = 'pave') => {
    let a = s0;
    parts.forEach(([b, bay, q], i) => { chain(a, b, side, { ...o, ...q, bay, open0: i > 0 || o.open0, open1: i < parts.length - 1 || o.open1 }, depth, mat); a = b; });
  };

  const wall = G.wall ?? { s0: 3910, s1: 3975 };
  // Left: across Marina Boulevard and down the frontage of the towers.
  chain(FROM, 3926, 1, { kerb: true, w: Math.min(look.deep, 1.6) }, 4.5);
  // Mouth of Straits View: stout granite bollards on the paved corner (kartaview-1881192025-f215).
  gate(3926, 3934, 1, 'stonepost', 1.5);
  // Narrower past the close frontage of Tower 2.
  joined(3934, 1, [[3949, true], [3966, false], [3986, true], [4014, false], [4031, true], [4045, false, { w: 1.2 }], [4062, true, { w: 0.8 }], [4072, false, { w: 1.2 }], [4088, true], [4096, false, { w: 1.5, loose: true }]], {}, 8);
  // Corner onto Central Boulevard: stainless bollards along the footway (kartaview-1881247241-f197).
  gate(4096, 4105, 1, 'steelpost', 1.3);
  chain(4105, G.joined ? LEFT_END : 4150, 1, { kerb: true, e0: 0.14, w: 1.1, open1: G.joined, bay: true, wall: 'high' }, 7);
  // Right.
  chain(FROM, wall.s0 - 0.2, -1, { kerb: true, w: Math.min(look.deep, 1.6) }, 4, 'lawn');
  joined(wall.s1 + 0.3, -1, [[3984, false], [4000, true], [4005.5, false]], {}, 6, 'lawn');
  joined(4052, -1, [[4062, false, { w: 0.8 }], [4150, true, { w: 1.1, wall: 'high' }]], { kerb: true }, 6.5);

  /** A paved opening in the bed line: bollards at the kerb and a bed set back behind them. */
  function gate(s0: number, s1: number, side: Side, model: string, gap: number) {
    if (s0 < 3928) run('kerb', 2, s0, 3928, side, 0); else if (s1 > 4094) run('kerb', 2, s0, s1, side, 0);
    pave(s0, s1, side, 0.22, 8);
    bed({ s0, s1, side, e0: 1.4, w: 0.9, bay: model === 'steelpost' });
    for (let s = s0 + 0.8; s < s1 - 0.5; s += gap) beside(model, s, side, 0.75);
  }

  // Along the far side of the branch across the lawn.
  {
    const edge = (s: number) => { for (let e = 0; e < 30; e += 0.5) { const p = at(s, -1, e); if (!G.branch(p[0], p[2], 1.2)) return e; } return 30; };
    const P: V[] = [];
    for (let s = 4012; s <= 4048; s += 3) { const e = edge(s); if (e > 1) P.push(at(s, -1, e)); }
    if (P.length > 2) {
      const [ax, az] = dir(P[0]!, P[P.length - 1]!), o = away(4030, -1), sg = ax * o[1] - az * o[0] > 0 ? 1 : -1, ox = -az * sg, oz = ax * sg;
      const off = (p: V, d: number, h = 0): V => [p[0] + ox * d, p[1] + h, p[2] + oz * d];
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i]!, b = P[i + 1]!;
        span('wall' + sfx, 3, 4030, a, b, o, 1 + r.r(-0.05, 0.05));
        span('rear' + sfx, 3, 4030, off(a, 1.6), off(b, 1.6), o);
        out.patches.push({ s: 4030, mat: 'mulch', n: UP, p: [off(a, 0.2, soil), off(b, 0.2, soil), off(b, 1.62, soil), off(a, 1.62, soil)], ao: [0.5, 0.5, 0.5, 0.5] });
      }
      out.beds.push({ kind: 'hedge', height: look.hedge + 0.15, inner: P.map((p) => off(p, 0.2, soil - 0.04)), outer: P.map((p) => off(p, 1.62, soil - 0.04)), at: 4030 });
      // A second, looser row on the lawn behind it.
      out.beds.push({ kind: 'hedge', height: 0.95, inner: P.map((p) => off(p, 2.3, 0)), outer: P.map((p) => off(p, 3.5, 0)), at: 4030 });
      for (const [p, k] of [[P[0]!, 1], [P[P.length - 1]!, -1]] as const) span('end' + sfx, 1.5, 4030, p, off(p, 1.78), [ax * k, az * k]);
    }
  }

  // ---- Furniture.
  for (const [s, side, e, model, faces, yaw] of SIGNS) {
    const q = out.runs.find((k) => k.side === side && s >= k.s0 && s <= k.s1);
    facing(model, s, side, q ? Math.min(Math.max(e, q.e0 + 0.5), q.e1 - 0.4) : e, KERB, faces, yaw);
  }
  // Surveyed control boxes.
  for (const [s, side, model] of [[3900.5, 1, 'cab2'], [3899.2, 1, 'cab'], [4003, 1, 'cab'], [4092.5, 1, 'cab'], [4091.3, 1, 'cab2'], [4064, -1, 'cab']] as const) {
    const e = rearAt(s, side) + 0.55;
    beside(model, s, side, e);
  }
  // Stainless bollards at the drop-off between the towers.
  for (let s = 4006; s < 4013; s += 1.3) beside('steelpost', s, 1, rearAt(s, 1) + 0.5);
  // Orange wayfinding pylons on the forecourt (kartaview-1881246089, kartaview-1880868297-f213).
  for (const s of [3960.5, 3996, 4026, 4077, 4090]) {
    const e = Math.min(rearAt(s, 1) + (busy(s, 1) ? 3.4 : 1.8), room(s, 1) - 0.8);
    if (e > rearAt(s, 1) + 1) facing('totem', s, 1, e, KERB, ['totem', 'totem'], 0.5);
  }
  beside('bin', 4004.6, 1, rearAt(4004.6, 1) + 0.6);
  beside('bin', 3893, 1, rearAt(3893, 1) + 0.6);
  if (look.pots) for (const s of [3991, 4000, 4009.5]) {
    const e = rearAt(s, 1) + 3.4;
    if (e < room(s, 1) - 0.6 && !busy(s, 1)) bedOn(beside('pot2', s, 1, e), -1.4, 1.4, -0.5, 0.5, 0.48, 0.45);
  }
  // Surveyed bicycle parking inside the corner.
  beside('bikes', 4100, -1, 6.5);

  // The glazed pavilion on the right-hand corner, set clear of the riding wall's trestles.
  {
    const s = 3928, e = 11, p = at(s, -1, e, KERB), [fx, fz] = fwd(s), [ox, oz] = away(s, -1);
    const it: Item = { s, model: 'pavilion', x: p[0], y: p[1], z: p[2], ax: fx, az: fz, ox, oz };
    out.items.push(it);
    const t = at(s + 1, -1, e + 8, KERB);
    out.items.push({ s, model: 'terrace', x: t[0], y: t[1], z: t[2], ax: ox, az: oz, ox: fx, oz: fz });
    const q = (u0: number, u1: number, w0: number, w1: number) => out.patches.push({ s, mat: 'pave', n: UP, p: [local(it, u0, w0), local(it, u1, w0), local(it, u1, w1), local(it, u0, w1)], ao: [1, 1, 1, 1] });
    q(-3, 12, -3, 19);
    skirt(s, local(it, -3, -3), local(it, -3, 19), [-fx, -fz]);
    skirt(s, local(it, -3, 19), local(it, 12, 19), [ox, oz]);
    skirt(s, local(it, 12, -3), local(it, 12, 19), [fx, fz]);
    bedOn(it, 0.5, 8, -2.6, -1.0, -0.03, 0.8);
    out.clear.push(foot(it, -3, 12, -3, 19)); out.fell.push(foot(it, -3, 12, -3, 19));
    for (let k = 0; k < 6; k++) { const b = local(it, -2.4, 1 + k * 1.6); out.items.push({ s, model: 'stonepost', x: b[0], y: b[1], z: b[2], ax: fx, az: fz, ox, oz }); }
  }

  // ---- Trees: the stretch's own rows, with trunks moved into the beds or behind the crowd.
  const blocked = (x: number, z: number) => out.fell.some((f) => inRing(x, z, f));
  let seed = 100;
  const plant = (s: number, side: Side, e: number, h: number, crown: number, clear: number, lean: number, kind: TreeSpec['kind'], y = KERB - 0.05) => {
    const [ox, oz] = away(s, side);
    out.trees.push(grow(at(s, side, e, y), h, crown, clear, kind, [-ox * lean, 0, -oz * lean], seed++, s));
  };
  const taken: [number, Side, number][] = [];
  const free = (s: number, side: Side, e: number, m = 1.2) =>
    !POSTS.some(([a, d]) => d === side && Math.abs(a - s) < m) && !SIGNS.some(([a, d, , model]) => d === side && s > a - (model === 'advance' || model === 'lanes' ? 8 : 2) && s < a + 1.5) &&
    !taken.some(([a, d, b]) => d === side && Math.abs(a - s) < 4 && Math.abs(b - e) < 4);
  for (const t of old) {
    const l = R.loc(t.pos[0], t.pos[2], t.at), side: Side = l.offset > 0 ? 1 : -1, e = Math.abs(l.offset) - l.halfWidth;
    if (blocked(t.pos[0], t.pos[2])) continue;
    const q = out.runs.find((k) => k.side === side && l.s >= k.s0 && l.s <= k.s1);
    if (!q || e > 6) { out.trees.push(t); taken.push([l.s, side, e]); continue; }
    const lean = Math.hypot(t.lean[0], t.lean[2]);
    let s = l.s; for (let k = 0; k < 6 && !free(s, side, e); k++) s += 1.5;
    const b = runAt(s, side) ?? q, back = b.e1, lim = room(s, side) - 0.8;
    // Trunks rise from the bed where nobody stands behind it or the frontage is close, else from behind the crowd.
    const inside = (!b.bay && back - b.e0 > 1.5) || lim < back + 2.2;
    const ne = inside ? back - (back - b.e0 > 1.8 ? 0.75 : 0.6) : Math.min(lim, Math.max(e, back + 3));
    taken.push([s, side, ne]);
    plant(s, side, ne, t.height, t.crown, t.clear, inside ? Math.max(lean, 2.2) : lean, t.kind, inside ? b.top - 0.18 : KERB - 0.05);
  }
  // Close the gap in the left row before Tower 2, where the surveyed row runs on at 7 m.
  for (const s of [4000, 4009, 4036]) {
    const b = runAt(s, 1)!, e = b.e1 - 0.7;
    if (e > room(s, 1) - 0.7 || !free(s, 1, e)) continue;
    taken.push([s, 1, e]);
    plant(s, 1, e, r.r(12.5, 14.5), s > 4030 ? 3.6 : 4.2, r.r(5.8, 6.5), 2.8, r.p(0.5) ? 'tree' : 'tree2', b.top - 0.18);
  }

  // ---- People.
  const stand = (s: number, side: Side, e: number) => {
    if (e > room(s, side) - 0.4) return false;
    if (taken.some(([a, d, b]) => d === side && Math.abs(a - s) < 0.8 && Math.abs(b - e) < 0.8)) return false;
    const f = R.face(s, side, e), p = f.o;
    if (out.items.some((it) => Math.abs(it.s - s) < 2 && (it.model === 'cab' || it.model === 'cab2' || it.model === 'totem' || it.model === 'bin') && Math.hypot(it.x - p[0], it.z - p[2]) < 0.9)) return false;
    out.fans.push({ pos: { x: p[0], y: y0 + KERB, z: p[2] }, heading: f.heading(-side * 0.35 + r.r(-0.35, 0.35)), pose: r.pick(POSES) });
    return true;
  };
  const gather = (s0: number, s1: number, side: Side, n: number) => {
    let left = n;
    for (let row = 0; row < 6 && left > 0; row++) {
      const slots = Math.floor((s1 - s0) / 0.66), share = Math.min(1, (left / slots) * (row ? 1 : 0.85) + (row > 2 ? 1 : 0));
      let acc = r.r(0, 1);
      for (let i = 0; i < slots && left > 0; i++) {
        acc += share;
        if (acc < 1) continue;
        acc -= 1;
        const s = s0 + 0.3 + (i + (row % 2) * 0.5) * 0.66 + r.r(-0.1, 0.1);
        if (stand(s, side, Math.max(rearAt(s - 0.6, side), rearAt(s + 0.6, side)) + 0.42 + row * 0.62 + r.r(0, 0.15))) left--;
      }
    }
    return left;
  };
  for (const [a, b, side, n] of GATHER) gather(a, b, side, n);
  // Past s 4062 the placed crowd stands in for the derived one, a little fuller.
  for (const side of [1, -1] as const) {
    let owed = 0;
    const end = side > 0 && G.joined ? LEFT_END : 4150;
    for (let s = 4060; s < end; s += 5) {
      owed += Math.round(derived(s + 1, side) * 1.35) + (side < 0 && s >= 4085 && s < 4105 ? 5 : 0) + (side > 0 && s >= 4095 && s < 4110 ? 7 : 0);
      if (owed > 0) owed = gather(Math.max(s, 4062), Math.min(s + 5, end), side, owed);
    }
    if (owed > 0) gather(end - 16, end, side, owed);
  }

  out.clear.push(strip(FROM, LEFT_END, 1, -0.5, 8), strip(FROM, wall.s0, -1, -0.5, 5), strip(wall.s1, 4006, -1, -0.5, 6), strip(4052, 4150, -1, -0.5, 8));
  return out;
}
