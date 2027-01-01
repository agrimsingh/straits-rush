// Where each fitted piece stands behind the race barriers on skyline-glide, from the start on Shenton Way along Park Street.
// `e` is metres outside the edge of the race corridor; side +1 is left.
import { M, Xf, norm, scaleHex, sub, type V } from '../../../lookdev/stretch/dress/geo';
import { SOIL, barRail, bin, board, bollard, cabinet, clad, hydrant, plate, postBollard, quadTo, signPost, stopPole, tubeRail } from './models';
import { bench, cased, linkCanopy, parkShelter, shentonShelter, tallShelter } from './shelters';
import type { Fit, Side } from './site';
import type { Tone } from './trim';

export const S0 = 20, S1 = 545;
const KERB = 0.16, UP: V = [0, 1, 0];
const POSES = ['cheer', 'clap', 'cheer', 'watch', 'cheer', 'photo', 'clap', 'cheer', 'cheer', 'clap'];
const STONE = 0xa4a098, CONCRETE = 0x9c9a94, GREEN = 0x2c5238;
/** First metre clear of the race barriers. */
const BEHIND = 1.0;
/** Where onlookers stand before a bed, and where that bed begins. */
const FRONT = 1.6, WALK = 2.8;

type Num = number | ((s: number) => number);
const val = (v: Num, s: number) => (typeof v === 'number' ? v : v(s));
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Foliage is batched in long stretches to save draw calls. */
const batch = (s: number) => (s < 130 ? 90 : s < 350 ? 210 : 390);

/** Frame on the frontage of V on Shenton, `u` metres north-east of its middle and `d` out from its face; +z faces the road and +x runs back along the route. */
const vAt = (F: Xf, u: number, d: number) => F.at(-u, 0, d);
const vFrame = (y: number) => Xf.facing([-403.9357 - 15.8 * 0.84783, y, 617.3775 - 15.8 * 0.530268], -0.84783, -0.530268);
/** Frame of the Asia Square landmark. */
function squareFrame(): Xf {
  const a = (-32.07 * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return new Xf([c, 0, -s], UP, [s, 0, c], [-213.88, 4, 490.57]);
}
/** Distance from the corridor edge to the line z = `d` of frame `F`. */
function reach(f: Fit, F: Xf, s: number, side: Side, d: number) {
  const p = f.route.out(s, side, 0), q = norm(sub(f.route.out(s, side, 1), p)), o = F.p(0, 0, d);
  const along = q[0] * F.z[0] + q[2] * F.z[2];
  return -((p[0] - o[0]) * F.z[0] + (p[2] - o[2]) * F.z[2]) / (Math.abs(along) < 0.2 ? -0.2 : along);
}

/** Sweeps a profile of [offset, height] along the route; offsets are relative to `base(s)`. */
function ribbon(f: Fit, s0: number, s1: number, side: Side, base: (s: number) => number, prof: [number, number][], ao: number[] = [], step = 2.5) {
  const R = f.route, g = f.pen, n = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, A = base(a), B = base(b);
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, h0] = prof[k]!, [o1, h1] = prof[k + 1]!, l = Math.hypot(o1 - o0, h1 - h0);
      const p = R.out(a, side, A + o0, h0), q = R.out(b, side, B + o0, h0), r = R.out(b, side, B + o1, h1), t = R.out(a, side, A + o1, h1);
      const k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
      if (side > 0) g.quadW(p, q, r, t, k0, k1, [a, acc, b, acc, b, acc + l, a, acc + l]);
      else g.quadW(q, p, t, r, k0, k1, [b, acc, a, acc, a, acc + l, b, acc + l]);
      acc += l;
    }
  }
}

function fillStrip(f: Fit, s0: number, s1: number, side: Side, a: (s: number) => number, b: (s: number) => number, h: number, ao = 0.7) {
  const R = f.route, g = f.pen, n = Math.max(1, Math.ceil((s1 - s0) / 2.5));
  for (let i = 0; i < n; i++) {
    const u = s0 + ((s1 - s0) * i) / n, w = s0 + ((s1 - s0) * (i + 1)) / n;
    quadTo(g, R.out(u, side, a(u), h), R.out(w, side, a(w), h), R.out(w, side, b(w), h), R.out(u, side, b(u), h), UP, ao, ao, [u, a(u), w, a(w), w, b(w), u, b(u)]);
  }
}

/** A strip of planting between offsets `a` and `b`. */
function grow(f: Fit, s0: number, s1: number, side: Side, a: (s: number) => number, b: (s: number) => number, y: number, h: number, tone: Tone = 'green') {
  const R = f.route, n = Math.max(1, Math.ceil((s1 - s0) / 2)), inner: V[] = [], outer: V[] = [];
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; inner.push(R.out(s, side, a(s), y - 0.03)); outer.push(R.out(s, side, b(s), y - 0.03)); }
  f.beds.push({ kind: 'hedge', height: h, inner, outer, at: batch(s0), tone });
}

/** Loose shrubs: clumps of uneven height over a low continuous base. */
function loose(f: Fit, s0: number, s1: number, side: Side, a: (s: number) => number, b: (s: number) => number, y: number, h: number, tone: Tone = 'green', clump: Tone = tone) {
  const r = f.rng, mix = (k: number) => (s: number) => a(s) + (b(s) - a(s)) * k;
  grow(f, s0, s1, side, a, b, y, h * 0.75, tone);
  for (let s = s0 + 0.3; s < s1 - 1.5;) {
    const L = Math.min(s1 - 0.2 - s, r.r(2, 4)), k = r.r(0.05, 0.25);
    grow(f, s, s + L, side, mix(k), mix(k + r.r(0.6, 0.75)), y, h * r.r(1.0, 1.3), clump);
    s += L + r.r(1.0, 3.0);
  }
}

/** Patchwork of low shrubs in contrasting colours over a green base (mapillary-26075898655339477). */
function patchwork(f: Fit, s0: number, s1: number, side: Side, a: (s: number) => number, b: (s: number) => number, y: number, h: number) {
  const r = f.rng, mix = (k: number) => (s: number) => a(s) + (b(s) - a(s)) * k;
  const tones: Tone[] = ['gold', 'green', 'lime', 'plum', 'green', 'gold', 'deep', 'lime'];
  grow(f, s0, s1, side, a, b, y, h * 0.6, 'deep');
  const rows = Math.max(1, Math.round((b(s0 + 1) - a(s0 + 1)) / 1.0));
  let t = r.i(8);
  for (let j = 0; j < rows; j++) for (let s = s0 + r.r(0.1, 1.2); s < s1 - 1.2;) {
    const L = Math.min(s1 - 0.1 - s, r.r(1.4, 3.2)), k0 = clamp(j / rows + r.r(-0.05, 0.08), 0, 0.8), k1 = Math.min(1, k0 + (1 / rows) * r.r(0.8, 1.05));
    grow(f, s, s + L, side, mix(k0), mix(k1), y, h * r.r(0.85, 1.35) * (1 + 0.15 * j), tones[(t += 1 + r.i(2)) % 8]);
    s += L + r.r(0.1, 0.9);
  }
}

interface Verge {
  s0: number; s1: number; side: Side;
  /** Front of the wall. */
  e0?: Num;
  /** Planted depth. */
  w: Num;
  /** Height of the wall above the pavement. */
  wall?: number;
  /** Plain concrete edging in place of jointed granite. */
  plain?: boolean;
  /** Railing along the bed: [share of the depth, height, colour]. */
  rail?: [number, number, number];
  plant: (a: (s: number) => number, b: (s: number) => number, y: number, r0: number, r1: number) => void;
}

/** A planted bed held by a low wall. Returns its soil height and the offset of its back. */
function verge(f: Fit, v: Verge) {
  const R = f.route, { s0, s1, side } = v, e0 = (s: number) => val(v.e0 ?? BEHIND, s), stone = v.plain ? CONCRETE : STONE;
  const wall = v.wall ?? 0.3, plain = !!v.plain;
  const top = KERB + wall, soil = top - 0.06, front = (s: number) => e0(s) + 0.2, rear = (s: number) => front(s) + val(v.w, s);
  const g = f.in(), mat = plain ? M.concrete : M.granite;
  g.m(M.soil, SOIL);
  fillStrip(f, s0, s1, side, front, rear, soil);
  if (plain) {
    g.m(M.concrete, stone);
    ribbon(f, s0, s1, side, e0, [[0, -0.3], [0, top - 0.03], [0.03, top], [0.2, top], [0.2, soil]], [0.55, 0.95, 1, 1, 0.6]);
  } else {
    // Jointed granite wall with an overhanging coping.
    const n0 = Math.max(1, Math.round((s1 - s0) / 1.5)), L0 = (s1 - s0) / n0;
    for (let i = 0; i < n0; i++) {
      const s = s0 + i * L0;
      g.m(M.granite, scaleHex(stone, f.rng.r(0.92, 1.05)));
      ribbon(f, s + 0.008, s + L0 - 0.008, side, e0, [[0, -0.3], [0, top - 0.1], [-0.025, top - 0.1], [-0.025, top], [0.22, top], [0.22, soil]], [0.55, 0.95, 0.6, 1, 1, 0.6], 2);
    }
    g.m(M.granite, scaleHex(stone, 0.6)); ribbon(f, s0, s1, side, (s) => e0(s) + 0.02, [[0, -0.3], [0, top - 0.01]]);
  }
  g.m(mat, stone); ribbon(f, s0, s1, side, rear, [[0, soil], [0, top], [0.16, top], [0.16, -0.3]], [0.6, 1, 1, 0.5]);
  for (const [s, dir] of [[s0, -1], [s1, 1]] as const) {
    const t = sub(R.out(s + dir, side, 0), R.out(s, side, 0)), a = e0(s), b = rear(s) + 0.16;
    quadTo(g, R.out(s, side, a, -0.3), R.out(s, side, b, -0.3), R.out(s, side, b, top), R.out(s, side, a, top), t, 0.5, 1);
  }
  if (v.rail) {
    const [k, h, hex] = v.rail, n = Math.max(1, Math.round((s1 - s0) / 2.4));
    const pts = Array.from({ length: n + 1 }, (_, i) => { const s = s0 + 0.1 + ((s1 - s0 - 0.2) * i) / n; return R.out(s, side, front(s) + val(v.w, s) * k, soil); });
    barRail(f.in(), pts, hex, h, f.hi ? 0.14 : 0.18);
  }
  for (let s = s0 + 0.1; s < s1 - 0.11; s += 60) v.plant(front, rear, soil, s, Math.min(s1 - 0.1, s + 60));
  f.tally('vergeM', Math.round(s1 - s0));
  f.claim(f.strip(s0, s1, side, (s) => e0(s) - 0.2, (s) => rear(s) + 0.3), true);
  return { y: soil, back: (s: number) => rear(s) + 0.16 };
}

/** Frame standing in a bed whose soil lies `y` above the road. */
function inBed(f: Fit, s: number, side: Side, e: number, y: number, r = 0.4, oncoming = 0) {
  const fr = oncoming ? f.oncoming(s, side, e, oncoming) : f.face(s, side, e);
  fr.o[1] = f.route.out(s, side, e, y)[1];
  return f.put(fr, r);
}
/** Onlookers the race derives per 10 m from s 0, counted at medium. */
const DERIVED: Record<Side, number[]> = {
  1: [18, 13, 29, 46, 19, 16, 16, 25, 23, 26, 26, 27, 28, 15, 14, 3, 7, 1, 15, 0, 3, 7, 7, 1, 0, 0, 23, 23, 33, 22, 4, 10, 3, 0, 26, 28, 5, 0, 0, 10, 18, 3, 2, 4, 1, 3, 0, 8, 1, 2, 3, 9, 5, 7, 5, 0],
  [-1]: [16, 48, 103, 41, 13, 9, 15, 23, 16, 16, 22, 56, 54, 2, 3, 12, 6, 1, 0, 5, 3, 2, 6, 4, 0, 3, 18, 35, 24, 14, 2, 21, 43, 36, 37, 8, 4, 1, 4, 2, 8, 1, 5, 1, 4, 2, 5, 3, 0, 3, 6, 15, 7, 11, 5, 13],
};
const derived = (s: number, side: Side) => (DERIVED[side][Math.floor(s / 10)] ?? 0) / 10;

const derivedIn = (s0: number, s1: number, side: Side) => { let n = 0; for (let s = s0 + 0.5; s < s1; s += 1) n += derived(s, side); return n; };

/** One onlooker beside the route, unless something stands there. */
function stand(f: Fit, s: number, side: Side, e: number, join = false) {
  const r = f.rng, fr = f.face(s, side, e), [x, , z] = fr.o;
  if (f.busy(x, z, 0.1) || f.w.trunk(x, z, 0.35) || f.w.solid(x, z, 0.1)) return false;
  f.who(fr, 0, 0, -side * 0.45 + r.r(-0.35, 0.35), r.pick(POSES), { wait: join });
  return true;
}

/**
 * Onlookers in rows from `e` back to `lim`: `per` a metre, or more where the race already gathers a crowd,
 * since a placed group clears derived onlookers within 4 m.
 */
function crowd(f: Fit, s0: number, s1: number, side: Side, e: (s: number) => number, per: number, lim: (s: number) => number = () => 12) {
  const r = f.rng, gap = 0.66;
  let owed = r.r(0.5, 2), party = 0, rows = 1;
  for (let s = s0 + 0.4; s < s1 - 0.3; s += gap) {
    const was = Math.max(derived(s, side), 0.6 * Math.max(derived(s - 6, side), derived(s + 6, side))) * 1.5;
    owed += Math.max(per, was) * gap;
    const dense = was >= 1.2 || per >= 1.2;
    if (party <= 0 && !dense) { if (owed < 2.5 && s < s1 - 4) continue; party = Math.round(r.r(3, 7)); rows = r.p(0.6) ? 2 : 1; }
    for (let row = 0; owed >= 1 && row < (dense ? 4 : rows); row++) {
      const q = s + (row % 2) * gap * 0.5 + r.r(-0.12, 0.12), d = e(q) + row * 0.6 + r.r(0, 0.15);
      if (d > lim(q)) break;
      if (stand(f, q, side, d)) { owed--; party--; }
    }
    owed = Math.min(owed, dense ? 4 : 8);
  }
}

/** A close group of `n` onlookers from `s`, `rows` deep. Returns how many found room. */
function group(f: Fit, s: number, side: Side, n: number, e: number, rows: number, join = false) {
  const r = f.rng;
  let made = 0;
  for (let i = 0; made < n && i < n * 2 + 6; i++) {
    const row = i % rows, q = s + Math.floor(i / rows) * 0.7 + (row % 2) * 0.35 + r.r(-0.1, 0.1);
    if (stand(f, q, side, e + row * 0.58 + r.r(0, 0.12), join)) made++;
  }
  return made;
}

/** Onlookers standing on a raised walk in frame `F`, along local x at `z`. */
function gallery(f: Fit, F: Xf, x0: number, x1: number, z: number, y: (x: number) => number, gap: number, yaw: number) {
  for (let x = x0 + f.rng.r(0.3, gap); x < x1 - 0.3; x += gap * f.rng.r(0.6, 1.5)) f.who(F, x, z - f.rng.r(0, 0.5), yaw + f.rng.r(-0.3, 0.3), f.rng.pick(POSES), { y: y(x) });
}

const split = (a: (s: number) => number, b: (s: number) => number, k: number) => (s: number) => a(s) + (b(s) - a(s)) * k;
type Plant = Verge['plant'];
/** Flowering shrubs before a taller clipped hedge (kartaview-1880873289-f302). */
const twoTier = (f: Fit, side: Side, h0: number, h1: number, clump: Tone = 'bloom'): Plant => (a, b, y, r0, r1) => {
  const r = f.rng, mix = (k: number) => split(a, b, k);
  grow(f, r0, r1, side, a, mix(0.55), y, h0 * 0.75, 'green');
  // Clumps stand further apart away from the middle of the stretch.
  const far = r0 < 130 || r0 > 470 ? 2 : 1;
  for (let s = r0 + 0.3; s < r1 - 1.5;) {
    const L = Math.min(r1 - 0.2 - s, r.r(1.4, 2.8)), k = r.r(0.02, 0.12);
    grow(f, s, s + L, side, mix(k), mix(k + 0.42), y, h0 * r.r(1.0, 1.25), r.p(0.4) ? clump : r.p(0.55) ? 'lime' : 'green');
    s += L + r.r(0.8, 2.4) * far;
  }
  grow(f, r0, r1, side, mix(0.5), b, y, h1, 'green');
};
/** A single clipped hedge for stretches seen from afar. */
const clipped = (f: Fit, side: Side, h: number, tone: Tone = 'green'): Plant => (a, b, y, r0, r1) => grow(f, r0, r1, side, a, b, y, h, tone);

/** Mixed tropical shrubs rising out of a bed: ti plants, broad leaves and heliconia. */
function accents(f: Fit, s0: number, s1: number, side: Side, e: Num, y: number, gap: number, h: number, kinds = ['ti-plant', 'broadleaf-cluster', 'heliconia', 'ti-plant', 'ixora']) {
  for (let s = s0 + f.rng.r(0.5, gap); s < s1 - 0.5; s += gap * f.rng.r(0.7, 1.3)) {
    const at = f.route.out(s, side, val(e, s) + f.rng.r(-0.2, 0.2), y);
    if (f.w.trunk(at[0], at[2], 0.4) || f.busy(at[0], at[2], 0.2)) continue;
    const k = h * f.rng.r(0.85, 1.2);
    f.veg.push({ species: f.rng.pick(kinds), position: at, height: k, crown: k * 0.9 });
  }
}

interface Lined extends Omit<Verge, 'e0' | 'plant'> {
  /** Front of the bed in the `bays` look. */
  e0?: Num;
  /** Planting for the `walk` look, where onlookers stand before the bed, and for the `bays` look. */
  plant: Plant;
  near?: Plant;
  /** Front of the bed in the `walk` look. */
  walk?: number;
  /** Where onlookers gather: groups before the bed in the `walk` look, open bays in the `bays` look. */
  bays: [number, number][];
  /** Furthest the onlookers in a bay may stand. */
  lim?: number;
  /** Onlookers a metre in each group. */
  per?: number;
}

/**
 * A planted stretch shared with onlookers. In the `walk` look they gather in groups between the barriers and the bed.
 * In the `bays` look the bed keeps close to the barriers and opens into bays where they gather.
 */
function lined(f: Fit, v: Lined) {
  const { s0, s1, side, bays } = v;
  f.hush.push(f.strip(s0 - 1, s1 + 1, side, 0.5, 10));
  // Each group takes in the onlookers of the stretch up to the middle of the gaps on either side.
  const count = (i: number) => {
    const [g0, g1] = bays[i]!, a = i ? (bays[i - 1]![1] + g0) / 2 : s0 - 4, b = i + 1 < bays.length ? (g1 + bays[i + 1]![0]) / 2 : s1 + 4;
    return Math.ceil(Math.max((v.per ?? 1.6) * (g1 - g0), derivedIn(a, b, side) * 1.5));
  };
  if (!f.bays) {
    const e0 = v.walk ?? WALK, B = verge(f, { ...v, e0 });
    const rows = Math.max(1, Math.floor((e0 - 0.3 - FRONT) / 0.58) + 1);
    return { ...B, e0: () => e0, runs: [[s0, s1]] as [number, number][], fill: () => bays.forEach(([g0], i) => group(f, g0, side, count(i), FRONT, rows)) };
  }
  const e0 = (s: number) => val(v.e0 ?? BEHIND, s);
  const runs: [number, number][] = [];
  let a = s0;
  for (const [g0, g1] of bays) { if (g0 > a) runs.push([a, g0]); a = g1; }
  if (a < s1) runs.push([a, s1]);
  const B = runs.map(([r0, r1]) => verge(f, { ...v, s0: r0, s1: r1, e0, plant: v.near ?? v.plant }))[0]!;
  return {
    ...B, e0, runs,
    fill: () => bays.forEach(([g0, g1], i) => {
      const n = count(i), across = Math.max(1, Math.floor((g1 - g0 - 0.6) / 0.7)), deep = Math.floor(((v.lim ?? 3.8) - FRONT) / 0.58) + 1;
      group(f, g0 + 0.4, side, n, FRONT, clamp(Math.ceil(n / across), Math.min(2, deep), deep));
    }),
  };
}

// ---------------------------------------------------------------- sites

/** One tree, unless a trunk, fixture or wall is in the way. */
function tree(f: Fit, at: V, species: string, h: number, crown: number, gap = 3) {
  if (f.w.trunk(at[0], at[2], gap) || f.busy(at[0], at[2], 0.6) || f.w.solid(at[0], at[2], 0.3)) return false;
  if (f.veg.some((v) => (v.height ?? 0) > 4 && Math.hypot(v.position[0] - at[0], v.position[2] - at[2]) < gap)) return false;
  f.veg.push({ species, position: at, height: h * f.rng.r(0.88, 1.12), crown: crown * f.rng.r(0.88, 1.12) });
  f.fixed.push([at[0], at[2], 0.4]);
  f.tally('trees');
  return true;
}
/** Street trees filling the gaps in the city's rows, at least `gap` metres from any other trunk. */
function trees(f: Fit, s0: number, s1: number, side: Side, e: Num, y: number, gap: number, species: string | string[], h: number, crown: number) {
  for (let s = s0; s <= s1; s += 1) {
    if (tree(f, f.route.out(s, side, val(e, s), y), typeof species === 'string' ? species : f.rng.pick(species), h, crown, gap)) s += gap;
  }
}
const SLIM = ['young-street-tree', 'sterculia', 'young-street-tree', 'hopea'];

/** Downtown Gallery and OUE Downtown on the left of Shenton Way. */
function downtown(f: Fit, F: Xf) {
  // Behind the crowd at the start, where the surveyed railing runs. The start gantry stands at s 55.
  const Z = verge(f, { s0: 34, s1: 52, side: 1, e0: 4.2, w: 1.6, wall: 0.45, plant: clipped(f, 1, 1.15) });
  trees(f, 35, 50, 1, 5.3, Z.y, 7, SLIM, 10, 4.6);
  const A = verge(f, { s0: 59, s1: 150, side: 1, e0: (s) => 4.2 - (f.bays ? 3.0 : 1.4) * clamp((s - 138) / 12, 0, 1), w: 1.6, wall: 0.45, plant: twoTier(f, 1, 0.85, 1.2) });
  signPost(f, inBed(f, 80, 1, 4.7, A.y, 0.2, 30), 'nowalk', 0.6, 0.6, 2.1, 'plate');
  trees(f, 62, 146, 1, 5.3, A.y, 7, SLIM, 10.5, 5);

  const tall = twoTier(f, 1, 0.92, 1.28), near = twoTier(f, 1, 0.85, 1.15);
  // The drive into the drop-off and taxi stop E19 lie between the two surveyed railings.
  const B = lined(f, { s0: 150, s1: 162, side: 1, e0: 1.2, w: 1.6, wall: 0.45, plant: tall, near, bays: f.bays ? [[152, 157]] : [[154, 158]] });
  const C = lined(f, {
    s0: 169, s1: 256, side: 1, w: 1.8, wall: 0.45, plant: tall, near, per: 1.8,
    bays: f.bays ? [[171, 175.5], [183, 191], [201, 206], [218, 225], [234, 239], [247, 252]] : [[170, 174], [181, 189], [196, 200], [204, 208], [213, 218], [222, 227], [238, 242], [250, 254]],
  });
  const front = (s: number) => C.e0(s) + 0.55;
  // Taxi stop E19 and the two-pole drop-off sign surveyed beside it.
  signPost(f, inBed(f, 177, 1, front(177), C.y, 0.2, 25), 'taxi', 0.6, 0.84, 2.0);
  board(f, inBed(f, 179.3, 1, front(179.3) + 0.2, C.y, 0.6, 25), 'dropoff', 1.1, 0.7, 2.1);
  signPost(f, inBed(f, 244, 1, front(244), C.y, 0.2, 30), 'nowalk', 0.6, 0.6, 2.1, 'plate');
  for (const [a, b] of C.runs) {
    const a0 = Math.max(a + 1.5, 172);
    if (b - 1.5 > a0) trees(f, a0, b - 1.5, 1, (s) => C.e0(s) + 1.2, C.y, 5.5, SLIM, 10.5, 5.2);
    accents(f, a, b, 1, (s) => C.e0(s) + 1.0, C.y, 8, 1.25, ['broadleaf-cluster', 'ixora', 'heliconia', 'broadleaf-cluster']);
  }
  corner(f, F);
  f.hush.push(f.strip(162, 169, 1, 0.5, 10));
  B.fill(); C.fill();
  crowd(f, 163, 168.5, 1, () => FRONT + 0.3, 1.3, () => 3.4);
  f.tally('sites');
}

/** The end of the planted verge before and under the overhead bridge (kartaview-1880893753-f302). */
function corner(f: Fit, F: Xf) {
  // Frame along the frontage of Downtown Gallery: +x runs with the route and +z faces the road. x 0 is u 52, z 0 is 35.2 m out from V on Shenton.
  const K = vAt(F, 52, 35.2).at(0, 0, 0, Math.PI), at = batch(270);
  const bedAt = (x0: number, x1: number, z0: number, z1: number, h: number) => {
    const g = f.in(K), top = 0.62;
    clad(f, g, x0, x1, z0, z1, -0.3, top - 0.08, STONE);
    g.m(M.granite, scaleHex(STONE, 1.05)).bx(x0 - 0.03, top - 0.08, z0 - 0.03, x1 + 0.03, top, z1 + 0.03, 0);
    g.m(M.soil, SOIL).top(x0 + 0.15, z0 + 0.15, x1 - 0.15, z1 - 0.15, top + 0.01, 0.7);
    const mid = (z0 + z1) / 2;
    f.bed(K, x0 + 0.15, x1 - 0.15, z0 + 0.15, mid + 0.1, top - 0.03, h, 'green', at);
    f.bed(K, x0 + 0.15, x1 - 0.15, mid, z1 - 0.15, top - 0.03, h * 0.55, 'green', at);
    for (let x = x0 + 0.3; x < x1 - 1.4;) {
      const L = Math.min(x1 - 0.2 - x, f.rng.r(1.3, 2.4));
      f.bed(K, x, x + L, mid - 0.1, z1 - 0.12, top - 0.03, h * f.rng.r(0.7, 0.95), f.rng.pick<Tone>(['bloom', 'lime', 'green', 'green']), at);
      x += L + f.rng.r(0.3, 1.0);
    }
    f.claim(f.ring(K, x0 - 0.2, z0 - 0.5, x1 + 0.2, z1 + 0.2), true);
    f.tally('vergeM', Math.round(x1 - x0));
    return top;
  };
  // Behind the crowd on the outside of the turn, then forward into the gap before the bridge.
  bedAt(0, 17, -0.3, 1.1, 1.4);
  const y = bedAt(17.5, 29, 1.0, 3.4, 1.3);
  // Slim trees clear of the bridge deck, which spans u 77–83.
  for (const [x, z, sp, h] of [[19, 1.6, 'young-street-tree', 9.5], [22.5, 1.5, 'sterculia', 8]] as const) {
    f.veg.push({ species: sp, position: K.p(x, y, z), height: h, crown: 3.8 });
    f.tally('trees');
  }
  for (const [x, z] of [[4, 0.5], [9, 0.5], [15, 0.5], [21, 2.6], [24.5, 2.2], [27, 2.0]] as const) f.veg.push({ species: f.rng.pick(['broadleaf-cluster', 'heliconia', 'ixora', 'ti-plant']), position: K.p(x, y, z), height: 1.5, crown: 1.4 });
  // Those the bed displaces join the front rows.
  group(f, 266.5, 1, 16, 1.5, 2, true);
}

/** Shrubs under the trees before the side road (kartaview-1880779177-f32). */
function park(f: Fit) {
  const A = verge(f, { s0: 34, s1: 52, side: -1, e0: 4.4, w: 2.0, wall: 0.4, plant: clipped(f, -1, 1.3) });
  verge(f, { s0: 59, s1: 106, side: -1, e0: 4.0, w: 2.0, wall: 0.4, plant: twoTier(f, -1, 0.85, 1.2, 'lime') });
  signPost(f, inBed(f, 80, -1, 4.5, A.y, 0.2, 30), 'nowalk', 0.6, 0.6, 2.1, 'plate');
  trees(f, 36, 50, -1, 5.8, A.y, 7, 'sterculia', 13, 6.5);
  trees(f, 62, 104, -1, 5.4, A.y, 7, 'sterculia', 13, 6.5);
  f.tally('sites');
}
/** Layered beds, cabinets and the open ramp before V on Shenton (mapillary-1171930638345352, kartaview-1877751321-f162). */
function vOnShenton(f: Fit, F: Xf) {
  const s0 = 134, s1 = 256, OPEN = 154;
  const plinth = (s: number) => reach(f, F, s, -1, 0.8);
  // The building's own ramps project 2 m from the plinth at s 130–148 and s 211–227; the surveyed ramp runs from s 238.
  const keep = (s: number) => (s < 150 ? 2.4 : s < 206 ? 0.3 : s < 230 ? 0.3 + 1.9 * clamp((s - 206) / 4, 0, 1) : 2.2 + 2.6 * clamp((s - 230) / 6, 0, 1));
  // Onlookers watch from the raised terrace, so the planting before it stays below their chests.
  const w = (s: number) => clamp(plinth(s) - keep(s) - BEHIND - 0.36, 0.8, 3.6);
  const B = verge(f, {
    s0, s1, side: -1, w, wall: 0.4, plain: true,
    plant: (a, b, y, r0, r1) => {
      const cut = 224;
      // Low patchwork alone before the corner steps.
      if (r0 < OPEN) patchwork(f, r0, Math.min(r1, OPEN), -1, a, b, y, 0.72);
      if (r1 > OPEN && r0 < cut) {
        const c = Math.max(r0, OPEN), e = Math.min(r1, cut);
        patchwork(f, c, e, -1, a, split(a, b, 0.72), y, 0.78);
        // Taller shrubs along the back, as before the terrace.
        loose(f, c, e, -1, split(a, b, 0.68), b, y, 0.98, 'deep', 'green');
      }
      if (r1 > cut) {
        // Sparser clumps on turf toward the ramp.
        const c = Math.max(r0, cut);
        f.in().m(M.foliage, 0x56702e); fillStrip(f, c, r1, -1, a, b, y + 0.02, 0.9);
        grow(f, c, r1, -1, a, split(a, b, 0.3), y, 0.65, 'green');
        for (let s = c + 0.5; s < r1 - 2; s += f.rng.r(3, 4.5)) {
          const k = f.rng.r(0.3, 0.55), L = f.rng.r(2, 3.2);
          grow(f, s, Math.min(r1, s + L), -1, split(a, b, k), split(a, b, k + 0.42), y, f.rng.r(0.65, 0.9), f.rng.pick<Tone>(['lime', 'green', 'gold', 'green']));
        }
      }
    },
  });
  const y = B.y, at = (s: number, k: number) => f.route.out(s, -1, BEHIND + 0.2 + w(s) * k, y);
  // Young palms and broad leaves stand out of the low beds.
  for (const [s, k, sp] of [[157, 0.5, 'golden-cane-palm'], [172, 0.5, 'golden-cane-palm'], [185, 0.5, 'broadleaf-cluster'], [201, 0.5, 'golden-cane-palm'], [214, 0.5, 'broadleaf-cluster'], [226, 0.45, 'golden-cane-palm']] as const) f.veg.push({ species: sp, position: at(s, k), height: sp === 'golden-cane-palm' ? f.rng.r(2.2, 2.6) : 1.6, crown: 1.8 });
  // Surveyed cabinets and a hydrant.
  cabinet(f, inBed(f, 159, -1, 2.0, y, 0.6), 0.8, 1.15, 0.45, 0xb0b0aa, true);
  cabinet(f, inBed(f, 222, -1, 2.2, y, 0.6), 0.7, 1.2, 0.45, 0xb4b4ae, true);
  cabinet(f, inBed(f, 229.5, -1, 2.4, y, 0.6), 0.6, 1.1, 0.4, 0xa8aaa6);
  cabinet(f, inBed(f, 240, -1, 2.3, y, 0.7), 1.2, 1.25, 0.55, 0xb8b6ac, true);
  hydrant(f, inBed(f, 196, -1, 1.8, y, 0.3));
  // Small layered crowns where the city has no trees, clear of the corner steps.
  trees(f, 200, 236, -1, (s) => Math.max(2.4, BEHIND + 0.2 + w(s) * 0.7), y, 6, 'bucida', 8, 5.4);
  // One more in place of the tree that stood where the bus shelter is.
  tree(f, at(253, 0.6), 'young-street-tree', 6, 3.4, 4);
  accents(f, 160, 254, -1, (s) => BEHIND + 0.2 + w(s) * 0.6, y, 7, 1.35, ['broadleaf-cluster', 'ti-plant', 'broadleaf-cluster', 'heliconia']);
  // Four square bollards at the side road.
  for (let i = 0; i < 4; i++) postBollard(f, f.put(f.face(131.5, -1, 2.0 + i * 0.8), 0.2));

  // Open concrete ramp with two lines of handrails where the linkway is surveyed. It rises toward the south-west.
  const M0 = vAt(F, 56, 0), g = f.in(M0), L = 18, z0 = 2.6, z1 = 5.0, hi = 1.2, lo = 0.15;
  const Y = (x: number) => lo + ((hi - lo) * clamp(x, 0, L)) / L;
  clad(f, g, L, L + 3, 0.8, z1, -0.3, hi, 0x9a9892, true);
  g.m(M.concrete, 0x9a9892);
  g.quad([0, -0.3, z1], [L, -0.3, z1], [L, hi, z1], [0, lo, z1], 0.6, 0.95);
  g.quad([L, -0.3, z0], [0, -0.3, z0], [0, lo, z0], [L, hi, z0], 0.6, 0.95);
  g.quad([0, -0.3, z0], [0, -0.3, z1], [0, lo, z1], [0, lo, z0], 0.6, 0.95);
  g.m(M.paving, 0xa4a29c).quad([0, lo, z1], [L, hi, z1], [L, hi, z0], [0, lo, z0]);
  const run = (z: number) => Array.from({ length: 10 }, (_, i): V => { const x = (L * i) / 9; return M0.p(x, Y(x), z); });
  tubeRail(f.in(), [...run(z1 - 0.1), M0.p(L + 2.9, hi, z1 - 0.1), M0.p(L + 2.9, hi, 3.0), M0.p(L + 2.9, hi, 0.9)]);
  tubeRail(f.in(), run(z0 + 0.1));
  f.claim(f.ring(M0, -0.5, 0.8, L + 3.2, z1 + 0.3), true);
  f.hush.push(f.strip(s0, s1 - 2, -1, 1, (s) => plinth(s)));
  // Onlookers watch from the ramp and the raised terrace.
  gallery(f, M0, 4, L + 3, z1 - 0.6, Y, 1.3, 0.4);
  gallery(f, vAt(F, 8, 0), 0, 76, 0.15, () => 1.2, 1.4, 0.4);
  // The terrace edge has no railing of its own between the two ramps.
  const T = vAt(F, 35, 0.7);
  barRail(f.in(), Array.from({ length: 12 }, (_, i) => T.p(i * 2.45, 1.2, 0)), 0xa8aaac, 1.05, 0.2);
  gallery(f, T, 0, 27, -0.55, () => 1.2, 1.5, 0.4);
  f.tally('sites');
}

/** Stop 03129 before the north-east end of V on Shenton, joined to the building's own higher canopy. */
function stop03129(f: Fit, F: Xf) {
  const B = vAt(F, 66.5, 6.6);
  B.o[1] = f.w.ground(B.o[0], B.o[2]);
  f.claim(f.ring(B, -16, -4.5, 10, 4.5), false, true);
  shentonShelter(f, f.in(B), 15);
  // The building's canopy reaches 3.2 m out from its face, 4.6 m up.
  linkCanopy(f, f.in(B.at(2, 0, -2.6)), 7, 3.0, 3.75);
  for (let x = -7.5; x <= 7.5; x += 3) bollard(f, f.in(B), x, 1.9);
  stopPole(f, f.in(B.at(8.1, 0.04, 1.5, 0.9)), 0);
  bin(f, f.in(B), 8.2, -0.4);
  // The surveyed overpass sign stands beyond the shelter.
  signPost(f, f.put(f.oncoming(289, -1, 2.6, 30), 0.3), 'overpass', 0.7, 0.9, 2.3);
  // The crowd before the shelter gathers at its ends and under its roof.
  f.hush.push(f.strip(262, 286, -1, 0.5, 9));
  group(f, 261, -1, 22, 1.8, 4);
  group(f, 268, -1, 12, 1.8, 2);
  group(f, 276.5, -1, 40, 1.8, 4);
  for (let x = -6.5; x < 7; x += 1.1) f.who(B, x + f.rng.r(-0.2, 0.2), f.rng.r(0.9, 1.5), 0.4 + f.rng.r(-0.3, 0.3), f.rng.pick(POSES), { y: 0.04 });
  f.tally('sites');
}

/** Low yellow-green hedge along the entrance to Park Street (mapillary-904775302037809). */
function entrance(f: Fit) {
  verge(f, { s0: 320, s1: 341, side: 1, e0: 1.0, w: 0.9, wall: 0.45, plain: true, plant: (a, b, y, r0, r1) => loose(f, r0, r1, 1, a, b, y, 0.85, 'lime', 'gold') });
  f.tally('sites');
}

/** Shrubs on short stems growing through the median railing, their crowns meeting above it (kartaview-1880799337-f165). */
const throughRail = (f: Fit, h: number): Plant => (a, b, y, r0, r1) => {
  const r = f.rng, mix = (k: number) => split(a, b, k);
  grow(f, r0, r1, -1, mix(0.2), b, y, h * 0.6, 'green');
  for (let s = r0 + r.r(0, 0.4); s < r1 - 0.8;) {
    const L = Math.min(r1 - s, r.r(1.3, 2.4)), k = r.r(0, 0.12), top = h * r.r(0.95, 1.15), lift = h * 0.45;
    grow(f, s, s + L, -1, mix(k), mix(k + r.r(0.7, 0.85)), y + lift, top - lift, r.p(0.25) ? 'lime' : 'green');
    s += L + r.r(0.2, 0.9);
  }
};

/** Right of Park Street: the railed and hedged median, with stop 03549 behind it (kartaview-1880799337-f165). */
function median(f: Fit) {
  const s0 = 362, s1 = 524, wall = 0.5, w = f.bays ? 1.3 : 1.1, e0 = 2.7;
  const bays: [number, number][] = [[372, 376], [394, 400], [409, 413], [419.5, 425], [434, 439], [450, 454], [470, 474], [496, 500], [510, 524]];
  const B = lined(f, {
    s0, s1, side: -1, walk: e0, w, wall, plain: true,
    rail: [0.12, f.bays ? 1.2 : 1.3, GREEN], plant: throughRail(f, 1.15), near: throughRail(f, 1.05), bays, per: 1.6, lim: 4.0,
  });

  // Shelters behind the footway.
  const back = f.bays ? 0 : 0.4;
  const A = f.face(407, -1, 6.2 + back);
  f.claim(f.ring(A, -12, -2.5, 10, 2.6), true, true);
  parkShelter(f, f.in(A), 16);
  for (let x = -9.5; x <= 8; x += 3) bollard(f, f.in(A), x, 1.75);
  stopPole(f, f.in(A.at(8.5, 0.04, 1.3, 0.9)), 1);
  const T = f.face(429, -1, 6.8 + back);
  f.claim(f.ring(T, -6, -2.5, 6, 2.8), true, true);
  tallShelter(f, f.in(T));
  for (let x = -4; x <= 4; x += 2.7) bollard(f, f.in(T), x, 2.1);
  // Yellow-green shrubs and small trees before and beyond the shelters (kartaview-1880799241-f175).
  for (const [a, b] of [[372, 397], [417, 423], [436, 457], [462, 478], [492, 508]] as const) {
    const e = 6.2 + back;
    const V0 = verge(f, { s0: a, s1: b, side: -1, e0: e, w: 2.0, wall: 0.5, plain: true, plant: (p, q, y, r0, r1) => loose(f, r0, r1, -1, p, q, y, 1.0, 'lime', 'gold') });
    accents(f, a, b, -1, e + 1.4, V0.y, 6, 1.35, ['broadleaf-cluster', 'heliconia', 'ti-plant']);
    if (b - a > 10) trees(f, a + 3, b - 3, -1, e + 1.5, V0.y, 9, 'young-street-tree', 7, 3.6);
  }
  B.fill();
  f.tally('sites');
}

/** Left of Park Street before Asia Square, whose own beds and shelter stay. */
function square(f: Fit) {
  const Q = squareFrame(), r = f.rng, at = batch(400);
  // Mixed tropical planting in loose clumps over the landmark's beds, low enough to keep the frontage open (kartaview-1880799337-f121).
  for (const [x0, x1] of [[-52, -26], [6, 40]] as const) {
    f.bed(Q, x0 + 0.1, x1 - 0.1, 97.6, 99.1, 0.25, 0.85, 'green', at);
    const tones: Tone[] = ['lime', 'gold', 'green', 'plum', 'lime', 'green'];
    let t = 0;
    for (let x = x0 + 0.3; x < x1 - 1.5;) {
      const L = Math.min(x1 - 0.2 - x, r.r(1.2, 2.4)), z = r.r(98.6, 99.15);
      f.bed(Q, x, x + L, z - 1.0, z, 0.25, r.r(1.05, 1.3), tones[(t += 1 + r.i(2)) % 6], at);
      x += L + r.r(0.8, 2.4);
    }
    for (let x = x0 + 1.5; x < x1 - 1; x += r.r(3.5, 5.5)) {
      const p = Q.p(x, 0.3, r.r(97.8, 98.6));
      if (f.w.trunk(p[0], p[2], 0.6)) continue;
      const k = r.r(1.4, 1.8);
      f.veg.push({ species: r.pick(['ti-plant', 'broadleaf-cluster', 'heliconia', 'ti-plant']), position: p, height: k, crown: k * 0.85 });
    }
    f.hush.push(f.ring(Q, x0, 97.2, x1, 99.4));
  }
  // The landmark's trees stand 12 m apart; one more in each gap past the taxi stand.
  for (const x of [18, 29.5]) {
    f.veg.push({ species: 'young-street-tree', position: Q.p(x, 0.3, 98.0), height: r.r(6.5, 7.5), crown: 3.6 });
    f.tally('trees');
  }
  // Onlookers gather in the gap beyond the taxi stand and past the end of the beds.
  group(f, 420.3, 1, 9, FRONT, 3, true);
  group(f, 461, 1, 8, FRONT, 2, true);
  // Taxi stand B01 under the shelter the landmark models (kartaview-1880799433-f70).
  const g = f.in(Q.at(-10, 0.12, 96.5));
  plate(g, f.img('taxiroof', 0), 9, 3.33, 1.63, 1.9, 0.38, true);
  // The same board across the leading end of the roof, facing oncoming traffic.
  g.in(g.f.at(-12.03, 0, 0, -Math.PI / 2), () => plate(g, f.img('taxiroof', 0), 0, 3.33, 0, 1.9, 0.38, true));
  // Pairs of information boards between the posts.
  for (const x of [-8.25, 8.25]) for (const d of [-0.55, 0.55]) {
    cased(f, g, d < 0 ? 'taxiinfo' : 'map', 0, x + d, 1.1, -1.2, 0.95, 1.1, 0xc8c8c8);
    g.m(M.paint, 0x8a8c8e, 0, 0.45);
    for (const k of [-0.5, 0.5]) g.box(x + d + k, 0, -1.2, 0.05, 2.25, 0.05);
  }
  for (const x of [-8.25, 8.25]) bench(f, g, x, -0.6, 2.0, 0x5a78a8);
  for (let x = -10; x <= 10; x += 2.5) bollard(f, g, x, 2.2);
  f.who(g.f, -8.5, -0.55, 0, 'sitphone', { seat: 0.45, wait: true });
  f.who(g.f, 8, -0.55, 0, 'sit', { seat: 0.45, wait: true });
  f.who(g.f, 4, 0.8, -0.4, 'wait', { wait: true });
  // The cabinet that stands where stop 03541 is mapped.
  cabinet(f, f.put(Q.at(7.0, 0.3, 98.6), 0.5), 0.7, 1.2, 0.45, 0xa8aaa6, true);
  f.tally('sites');
}

/** Past the side road, toward the turn at the end of Park Street. */
function onward(f: Fit) {
  const B = verge(f, { s0: 490, s1: 534, side: 1, e0: 3.8, w: 1.6, wall: 0.4, plant: clipped(f, 1, 1.3) });
  trees(f, 494, 532, 1, 4.9, B.y, 7, 'young-street-tree', 8, 3.8);
  f.tally('sites');
}

export function layout(f: Fit, vY: number) {
  const F = vFrame(vY);
  f.seed(60); downtown(f, F);
  f.seed(80); park(f);
  f.seed(150); vOnShenton(f, F);
  f.seed(270); stop03129(f, F);
  f.seed(320); entrance(f);
  f.seed(400); median(f);
  f.seed(410); square(f);
  f.seed(500); onward(f);
}
