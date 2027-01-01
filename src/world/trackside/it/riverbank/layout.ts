// Where each treatment goes along the two banks. Positions are metres along the baked shore lines.
import type { CrowdSpot } from '../../../crowds/api';
import { Ground } from './footing';
import { Bank, Fr, norm, Pen, rng, sub, TOP, WATER, type Strip } from './kit';
import * as K from './parts';
import * as P from './pieces';
import { T } from './rects';
import shore from './shore.json';

/** `fitted` follows the photographs of each stretch closely; `landings` adds the ferry shelter, a civic landing and fuller awnings. */
export type Variant = 'fitted' | 'landings';
export const VARIANTS: Variant[] = ['fitted', 'landings'];
export interface Chunk { g: Pen; c: Pen }
/** `open` holds water in front of landings and stairs that moored craft leave clear. */
export interface Built { chunks: Chunk[]; people: CrowdSpot[]; keep: [number, number][][]; clear: [number, number][][]; open: [number, number][][]; ground: Ground }

export const banks = () => shore.banks.map((b) => new Bank(b.st, b.stairs));

/** Cells taken by the set pieces moored off the banks. */
const taken = new Set<number>();
for (let i = 0; i < shore.taken.length; i += 2) taken.add((shore.taken[i] + 4096) * 8192 + shore.taken[i + 1] + 4096);
function clearOf(x: number, z: number) {
  let r = 9;
  const cx = Math.round(x), cz = Math.round(z);
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (taken.has((cx + i + 4096) * 8192 + cz + j + 4096)) r = Math.min(r, Math.hypot(cx + i - x, cz + j - z));
  return r;
}

/** Whether any of the flat [x, z, ...] points lies within `r`. */
function near(a: number[], x: number, z: number, r: number) {
  for (let i = 0; i < a.length; i += 2) if (Math.abs(a[i] - x) < r && Math.abs(a[i + 1] - z) < r && Math.hypot(a[i] - x, a[i + 1] - z) < r) return true;
  return false;
}

/** `course` gives the clearance from the race corridor and moored boats at a point. `moored` keeps clear of the stunt set pieces. `stepped` leaves Clarke Quay Central to another layer's steps. */
export function layout(v: Variant, fine: boolean, course: (x: number, z: number) => number, moored = false, stepped = false): Built {
  const [south, north] = banks();
  // Callers ask for about 3 m; this keeps 1.5 m off the moored set pieces.
  const room = moored ? (x: number, z: number) => Math.min(course(x, z), clearOf(x, z) + 1.5) : course;
  const G = new Ground([south, north]);
  const out: Built = { chunks: [], people: [], keep: [], clear: [], open: [], ground: G };
  const full = v === 'landings';
  const tenants = full ? K.AWNINGS : K.FITTED;
  const site = (tone = 1, lift = 0): K.Site => {
    const ch = { g: new Pen(fine), c: new Pen(fine) }; out.chunks.push(ch); ch.g.lift = lift;
    return {
      ...ch, fine, tone, people: out.people, keep: out.keep,
      wet: (p, r = 0) => room(p[0], p[2]) > r,
      tree: (p, r) => shore.trees.some(([x, z]) => Math.abs(x - p[0]) < r && Math.abs(z - p[2]) < r && Math.hypot(x - p[0], z - p[2]) < r) || near(shore.beds, p[0], p[2], r),
    };
  };
  /** Spans of [s0, s1] left after removing holes. */
  const minus = (s0: number, s1: number, holes: [number, number][]) => {
    const res: [number, number][] = []; let a = s0;
    for (const [h0, h1] of [...holes].sort((p, q) => p[0] - q[0])) { if (h0 > a) res.push([a, Math.min(h0, s1)]); a = Math.max(a, h1); }
    if (a < s1) res.push([a, s1]);
    return res.filter(([p, q]) => q - p > 1);
  };
  const fits = (f: Fr, x0: number, x1: number, z: number, r = 3) => [x0, (x0 + x1) / 2, x1].every((x) => room(f.p(x, 0, z)[0], f.p(x, 0, z)[2]) > r);
  /** Rigid frame spanning a chord of the shore. */
  const chord = (B: Bank, a: number, b: number, d: number, y = TOP + 0.05) => {
    const p = B.p(a, d, y), q = B.p(b, d, y), t = norm(sub(q, p));
    return { f: new Fr([(p[0] + q[0]) / 2, y, (p[2] + q[2]) / 2], [t[2], 0, -t[0]]), w: Math.hypot(q[0] - p[0], q[2] - p[2]) };
  };
  const strip = (B: Bank, a: number, b: number, d0: number, d1: number): [number, number][] => {
    const c = B.cuts(a, b).filter((_, i, l) => i % 2 === 0 || i === l.length - 1);
    return [...c.map((s) => B.p(s, d0, 0)), ...c.reverse().map((s) => B.p(s, d1, 0))].map((p) => [p[0], p[2]]);
  };

  /** A run of sheer wall with the stairs the city already has there, rebuilt, plus extras. */
  const walled = (S: K.Site, B: Bank, s0: number, s1: number, o: { strip: Strip; face?: number; course?: boolean; tint?: number; railing?: 'white' | 'domes' | 'chain' | 'none'; extra?: [number, number][]; holes?: [number, number][]; lamps?: 'column' | 'standard'; rings?: boolean; culverts?: boolean; stairRail?: number; skip?: boolean; pull?: number }) => {
    const face = o.face ?? -0.3, holes: [number, number][] = [...(o.holes ?? [])];
    // Split where the inset depth changes.
    let a = s0;
    const depth = (s: number) => { const q = B.at(s); return q.kind ? q.d + 0.5 : 0; };
    const marks = [s0, ...B.st.filter((q) => q.s > s0 + 0.5 && q.s < s1 - 0.5).map((q) => q.s), s1];
    for (let i = 1; i < marks.length; i++) {
      const cur = depth((marks[i - 1] + marks[i]) / 2);
      const nxt = i + 1 < marks.length ? depth((marks[i] + marks[i + 1]) / 2) : -1;
      if (nxt !== cur) { K.sheer(S, B, a, marks[i], { face, back: cur, strip: o.strip, course: o.course, tint: o.tint }); a = marks[i]; }
    }
    const stairs = [...(o.skip ? [] : B.stairs.filter(([s]) => s > s0 + 3 && s < s1 - 3)), ...(o.extra ?? [])];
    const taken: [number, number][] = [];
    for (const [s, dir] of stairs) {
      const f = B.frame(s, face), [x0, x1] = dir > 0 ? [-1.8, 8.2] : [-8.2, 1.8];
      if (s + x0 < s0 - 1 || s + x1 > s1 + 1 || (o.holes ?? []).some(([p, q]) => s + x1 > p - 8 && s + x0 < q + 8) || !fits(f, x0, x1, -1.8, 2.6)) continue;
      K.sideStair(S, f, dir, 1.8, o.strip === K.RUBBLE ? K.RUBBLE2 : K.COURSE, o.stairRail);
      out.open.push(K.ring(f, x0 - 1, -8, x1 + 1, 0));
      taken.push([s + x0, s + x1]);
      holes.push(dir > 0 ? [s - 1.8, s + 0.1] : [s - 0.1, s + 1.8]);
      if (o.rings !== false) K.lifeRing(S, B.frame(s - dir * 3.2, face + 0.2, TOP + 0.05));
    }
    const rd = Math.max(face + 0.35, 0.3);
    G.deck(B, s0, s1, Math.max(rd, face + 0.4) + 0.6, Math.max(1.5, ...B.st.filter((q) => q.s > s0 && q.s < s1).map((q) => depth(q.s)), depth((s0 + s1) / 2)) + 0.2, { pull: o.pull });
    for (const [p, q] of minus(s0, s1, holes)) {
      if (o.railing === 'domes') K.domes(S, B, p, q, face + 0.4);
      else if (o.railing === 'chain') K.chainPosts(S, B, p, q, rd);
      else if (o.railing !== 'none') K.rail(S, B, p, q, rd);
    }
    if (o.culverts) for (let s = s0 + 14; s < s1 - 6; s += 34) if (![...taken, ...holes].some(([p, q]) => s > p - 4 && s < q + 4)) K.culvert(S, B, s, face - 0.1);
    if (o.lamps) for (let s = s0 + 8; s < s1 - 4; s += 26) {
      const d = Math.max(1.8, depth(s) - 2), p = B.p(s, d, TOP);
      if (S.tree(p, 2) || B.at(s).free < d + 1 || taken.some(([p0, q0]) => s > p0 && s < q0)) continue;
      G.block(B, s - 0.7, s + 0.7, d - 0.7, d + 0.7);
      if (o.lamps === 'column') K.column(S, p); else K.standard(S, B.frame(s, d));
    }
    return holes;
  };
  /** Raised planted terraces wherever the ground behind the promenade is clear. */
  const gardens = (S: K.Site, B: Bank, s0: number, s1: number, d: number, o: Parameters<typeof K.terrace>[5] = {}) => {
    const D = o.depth ?? 3;
    let a = -1;
    for (let s = s0; s <= s1 + 2; s += 2) {
      const ok = s <= s1 && B.at(s).free > d + D + 0.5 && !S.tree(B.p(s, d + D / 2, 0), D / 2 + 1);
      if (ok && a < 0) a = s;
      if (!ok && a >= 0) { if (s - a >= 8) { K.terrace(S, B, a, s - 2, d, o); G.block(B, a - 0.5, s - 1.5, d - 0.5, d + D + 0.5); } a = -1; }
    }
  };
  /** A row of terrace bays, two or three to a tenant. */
  const row = (S: K.Site, B: Bank, p0: number, q0: number, d: number | ((s: number) => number), D: (s: number) => number, R: ReturnType<typeof rng>, k0: number, diners = 0) => {
    const n = Math.max(1, Math.round((q0 - p0) / 5.4));
    const owner: number[] = [];
    let k = k0;
    while (owner.length < n) { k++; const m = 2 + R.i(2); for (let j = 0; j < m && owner.length < n; j++) owner.push(k); }
    for (let i = 0; i < n; i++) {
      const first = i === 0 || owner[i - 1] !== owner[i], last = i === n - 1 || owner[i + 1] !== owner[i];
      const u = p0 + ((q0 - p0) * i) / n, w = p0 + ((q0 - p0) * (i + 1)) / n;
      const dd = typeof d === 'number' ? d : d((u + w) / 2);
      const { f, w: W } = chord(B, u, w, dd), o = tenants[owner[i] % tenants.length];
      const depth = Math.max(2.2, Math.min(D(u + 0.4), D(w - 0.4), D((u + w) / 2)));
      K.bay(S, f, W, depth, o, R, (first ? 1 : 0) | (last ? 2 : 0), first);
      const mine = !!diners && R() < diners;
      if (mine) K.person(S, f.p(0.7, 0, 1.05), [-f.x[0], 0, -f.x[2]], 'eat', 0.45);
      G.block(B, u - 0.4, w + 0.4, dd - 0.9, 6.5);
      for (let j = 0; j < 3; j++) for (const sg of [-1, 1]) {
        if (mine && j === 1 && sg > 0) continue;
        const x = -W / 2 + (W * (j + 0.5)) / 3 + sg * 0.7;
        G.seat(B, (u + w) / 2 + x, f.p(x, 0, 1.05), [-f.x[0] * sg, 0, -f.x[2] * sg]);
      }
    }
  };
  /** Frame on a chord, steadier than a single station. */
  const on = (B: Bank, s: number, d: number, w = 10, y = TOP) => chord(B, s - w / 2, s + w / 2, d, y).f;

  /** Splits [a, b] into runs of about `run` metres with gaps between. */
  const runs = (a: number, b: number, run: number, gap: number): [number, number][] => {
    if (!gap) return [[a, b]];
    const n = Math.max(1, Math.round((b - a + gap) / (run + gap))), L = (b - a - gap * (n - 1)) / n;
    return Array.from({ length: n }, (_, i): [number, number] => [a + i * (L + gap), a + i * (L + gap) + L]);
  };

  // ================= South bank =================
  // Forecourt below the towers, east of the slipway: low granite planters.
  {
    const S = site(1.0, 0.2), B = south;
    walled(S, B, 2, 37, { strip: K.RUBBLE2, course: true });
    walled(S, B, 44, 150, { strip: K.RUBBLE2, course: true, face: -1.7, culverts: true, skip: true });
    for (let s = 48; s < 136; s += 22) K.terrace(S, B, s, s + 16, -0.6, { rise: 0.5, depth: 1.8, hedge: 0.7 });
    gardens(S, B, 60, 140, 9, { rise: 0.6, hedge: 0.9 });
  }

  // Boat Quay: one battered embankment from the slipway to Elgin Bridge.
  {
    const B = south;
    const spans: [number, number, number[]][] = [[194, 300, [206, 259.5]], [300, 344, [318]], [344, 404, [366, 397]], [404, 454, []], [454, 520, [480]]];
    // The foot eases from one span to the next and returns to the shore at both ends.
    const keys: [number, number, number][] = [[194, -1.2, 0.2], [204, -4.4, 0.26], [338, -4.4, 0.26], [348, -3.4, 0.26], [400, -3.4, 0.26], [408, -3.0, 0.16], [450, -3.0, 0.16], [458, -3.6, 0.26], [511, -3.6, 0.26], [520, -1.0, 0.16]];
    const shape = (s: number): [number, number] => {
      let i = 0; while (i < keys.length - 2 && keys[i + 1][0] < s) i++;
      const [a, f0, k0] = keys[i], [b, f1, k1] = keys[i + 1], t = Math.max(0, Math.min(1, (s - a) / (b - a)));
      return [f0 + (f1 - f0) * t, k0 + (k1 - k0) * t];
    };
    let k = 9;
    spans.forEach(([a, b, stairs], i) => {
      const S = site(full ? 1.1 : 1.0, 0.3), R = rng(a);
      const narrow = a === 404, elgin = a === 454;
      const edge = K.embank(S, B, a, b, shape, narrow ? 1.2 : 5.5, { tint: full ? 0xffffff : 0xf4ece0, marks: keys.map((q) => q[0]), ends: [i === 0, i === spans.length - 1] });
      G.deck(B, a, b, (s) => edge(s) + 0.85, narrow ? 1.2 : 5.6, { shift: (s) => edge(s) - 0.1 });
      const holes: [number, number][] = [];
      for (const s of stairs) {
        const f = B.frame(s, edge(s), TOP + 0.05);
        if (fits(f, -1.5, 1.5, -4.6, 2.5)) { K.frontStair(S, f, 4.6, 2.2); holes.push([s - 1.6, s + 1.6]); out.open.push(K.ring(f, -3, -12, 3, 0)); }
      }
      for (const [p, q] of minus(a, b, holes)) K.posts(S, B, p, q, (s) => edge(s) + 0.25);
      if (narrow) return;
      // Terraces come forward to the water's edge in front of the shelters already standing here.
      const d = (s: number) => edge(s) + 0.9, room2 = (s: number) => Math.min(4.8, B.at(s).front - d(s) + 0.3);
      const cuts = [a === 194 ? 209 : elgin ? 459 : a + 0.3, ...stairs.filter((s) => s > 210).flatMap((s) => [s - 2.2, s + 2.2]), elgin ? 510 : b - 0.3];
      for (let j = 0; j < cuts.length; j += 2) {
        const p0 = cuts[j], q0 = cuts[j + 1];
        if (q0 - p0 < 4) continue;
        // The Elgin end has its own planting behind the walk, so its terraces stay shallow and broken.
        const gap = elgin ? (full ? 5 : 7) : 0;
        for (const [u, w] of runs(p0, q0, elgin ? 11 : 22, gap)) {
          row(S, B, u, w, d, elgin ? () => 3.6 : room2, R, k, a >= 300 && a < 404 ? 0.3 : elgin ? 0.5 : 0);
          k += 3;
          out.keep.push(strip(B, u, w, 0, 5));
        }
      }
    });
  }

  // The Riverwalk, between the bridges. Its planting is already laid out.
  {
    const S = site(1.0, 0.2), B = south;
    walled(S, B, 553, 676, { strip: K.RUBBLE, course: true, lamps: 'standard', face: -0.35 });
  }
  // Clarke Quay Central.
  {
    const S = site(1.0, 0.3), B = south;
    if (!stepped) {
      walled(S, B, 748, 845.5, { strip: K.RUBBLE, course: true });
      if (full) gardens(S, B, 752, 842, 8, { rise: 0.5, depth: 2.2, hedge: 0.8 });
    }
    const S2 = site(1.05, 0.2);
    // Enclose the city's steps, whose distant form rises early.
    const st = { face: -2.6, back: 5.0, n: 7, tread: 0.85, low: WATER + 0.75 };
    K.grandSteps(S2, B, 846, 963.5, { ...st, sitters: 0.15, seed: 5 });
    G.steps(B, 846, 963.5, st);
  }

  // ================= North bank =================
  // Clarke Quay blocks D and E: chain posts. The low walk before the scalloped wall stays as the city built it.
  {
    const S = site(1.0, 0.2), B = north;
    walled(S, B, 2, 83.5, { strip: K.RUBBLE, railing: 'chain' });
  }
  // East of Clarke Quay: pale rubble under a dark coping, domed bollards and lawn before the trees.
  {
    const S = site(1.22, 0.4), B = north, face = -0.4, tint = 0xfff8ee;
    if (full) {
      const pc = 207, pw = 11, f = on(B, pc, face, pw);
      walled(S, B, 166, 226, { strip: K.RUBBLE, face, tint, skip: true, holes: [[pc - pw / 2, pc + pw / 2]], pull: 9 });
      P.ferryPier(S, f, pw, 2.8, -1);
      out.open.push(K.ring(f, -pw / 2 - 11, -12, pw / 2 + 2, 0));
      // Shelter kept low and set back under the trees.
      const sh = on(B, pc, 0.6, pw, TOP + 0.05).sub(0, 0, 0, 0.3);
      K.shelter(S, sh, 8, 3.4, 3.9, T.sign8, true);
      P.crowd(S, f, 2, 4.8, -2.2, -1.6, 2, 0.1, 7);
      K.lawn(S, B, 170, 199, 2.6, 5);
      G.block(B, pc - 5.5, pc + 5.5, -1, 6.5); G.block(B, 169.5, 199.5, 2.4, 5.2);
      K.lifeRing(S, B.frame(184, face + 0.25, TOP + 0.08));
      P.onlookers(S, B, 172, 198, 1.2, 2.2, 10);
    } else {
      // Stair in the gap between the moored boats, coming down toward the approach.
      const at = 201;
      P.quayStair(S, on(B, at, face, 8), -1, { depth: 3.2, run: 5.6, strip: K.RUBBLE });
      walled(S, B, 166, 226, { strip: K.RUBBLE, face, tint, skip: true, railing: 'domes', holes: [[at - 0.5, at + 3]] });
      K.lawn(S, B, 168, 199, 1.4, 5);
      K.lawn(S, B, 205, 223, 1.4, 5);
      K.hedge(S, B, 172, 190, 3.4, 0.7, false, TOP + 0.15, 0.15);
      K.hedge(S, B, 207, 222, 3.4, 0.7, false, TOP + 0.15, 0.15);
      G.block(B, 171.5, 190.5, 3.0, 6.5); G.block(B, 206.5, 222.5, 3.0, 6.5);
      K.lifeRing(S, B.frame(at + 4, face + 0.3, TOP + 0.08));
      P.onlookers(S, B, 174, 198, 2.0, 3.0, 6, TOP + 0.17);
    }
    walled(S, B, 226, 279, { strip: K.RUBBLE, course: true, face: -0.4, tint, extra: [[258, -1]] });
  }
  // High Street Centre, with the North Boat Quay ferry landing.
  {
    const S = site(1.05, 0.25), B = north, face = -0.4;
    walled(S, B, 345, 377, { strip: K.RUBBLE, course: true, face });
    walled(S, B, 383, 428, { strip: K.RUBBLE, course: true, face, culverts: true, extra: [[410, -1]] });
    const pc = 462, pw = 11, f = on(B, pc, face, pw);
    walled(S, B, 436, 470, { strip: K.RUBBLE, course: true, face, skip: true, holes: [[pc - pw / 2, pc + pw / 2]] });
    P.ferryPier(S, f, pw, 3.4, -1, full ? 0xb85a48 : 0xa86454);
    out.open.push(K.ring(f, -pw / 2 - 11, -12, pw / 2 + 2, 0));
    {
      const sh = on(B, pc + 0.5, -2.6, pw, TOP + 0.1).sub(0, 0, 0, 0.3);
      K.shelter(S, sh, 8, 3.0, 3.9, T.sign8, true);
      G.block(B, pc - 5.5, pc + 6, -1, 2.6);
    }
    P.crowd(S, f, -4.5, 4.5, -3.0, -2.8, 3, 0.1, 7);
  }
  // Parliament bank: rubble wall, open white rails and the low white garden wall before the planting.
  {
    const S = site(1.25, 0.45), B = north, face = -0.4;
    let holes: [number, number][];
    if (full) {
      const lc = 568, lw = 11;
      P.civicLanding(S, on(B, lc, face, lw), lw, 4.2, -1, 6); holes = [[lc - lw / 2, lc + lw / 2]];
      out.open.push(K.ring(on(B, lc, face, lw), -lw / 2 - 10, -13, lw / 2 + 2, 0));
    } else {
      P.quayStair(S, on(B, 567, face, 8), -1, { depth: 3.0, run: 5.6 }); holes = [[566.5, 570]];
      K.lifeRing(S, B.frame(571.5, face + 0.2, TOP + 0.05));
    }
    walled(S, B, 503, 602.5, { strip: K.RUBBLE2, course: true, face, holes, extra: [[522, 1]] });
    walled(S, B, 603, 670, { strip: K.RUBBLE2, course: true, extra: [[618, -1], [652, -1]], culverts: true });
    // Garden wall just in front of the hedges and bougainvillea.
    const h = full ? 1.0 : 0.75;
    const gw = (a: number, b: number, d: number, hh: number) => { P.gardenWall(S, B, a, b, d, hh); G.block(B, a - 0.6, b + 0.6, d - 0.6, 8); };
    {
      gw(505, 527, 4.3, h);
      gw(547, 553, 5.0, h);
      if (full) K.terrace(S, B, 553, 562, 10.6, { rise: 0.9, depth: 1.8, hedge: 0.8, white: true, bloom: true, piers: true });
      else gw(553, 562, 11.8, h);
      gw(571, 579, 10.5, h);
      gw(584, 599, 9.4, h);
      gw(609, 625, 6.2, h);
    }
    P.onlookers(S, B, 506, 538, 1.0, 2.4, 7);
    P.onlookers(S, B, 549, 561, 1.0, 2.6, 4);
    P.onlookers(S, B, 575, 598, 1.0, 2.6, 6);
  }
  // Museum bank: sheer wall and one compact granite landing.
  {
    const S = site(1.2, 0.4), B = north;
    walled(S, B, 677, 774, { strip: K.RUBBLE2, course: true, extra: [[700, 1], [735, 1]], culverts: true });
    if (full) gardens(S, B, 706, 744, 7, { rise: 0.5, depth: 2.4, hedge: 0.8 });
    const S2 = site(1.25, 0.5), lc = 799, lw = 16, f = on(B, lc, -0.3, lw);
    P.blockLanding(S2, f, lw, 6.2, 1, full ? 9 : 7);
    out.open.push(K.ring(f, -lw / 2 - 4, -16, lw / 2 + 10, 0));
    walled(S2, B, 774, 900, { strip: K.RUBBLE2, course: true, face: -0.3, holes: [[lc - lw / 2, lc + lw / 2]], extra: [[858, -1]], culverts: true });
    if (full) K.hedge(S2, B, 800, 812, 8.6, 0.8, false, TOP, 0.25);
  }
  return out;
}
