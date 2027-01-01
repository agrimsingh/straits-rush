// Where each fitted piece stands on skyline-glide, from the turn onto Central Boulevard to the end of the run.
// `e` is metres outside the edge of the race corridor; side +1 is left.
import { M, S, Xf, norm, scaleHex, sub, type V } from '../../../lookdev/stretch/dress/geo';
import type { BedSpec } from '../../../lookdev/stretches/straitsview/foliage';
import { stopRail } from '../central-bake/mend';
import { GRANITE, SOIL, beacon, bin, blades, board, bollard, cabinet, clad, handrail, planter, plate, quadTo, signPost, steps, stopPole, timberSeat } from './models';
import { HANDOVER } from './plan';
import type { Fit, Side } from './site';

export const S0 = HANDOVER, S1 = 4582;
const KERB = 0.16, UP: V = [0, 1, 0];
const POSES = ['cheer', 'clap', 'cheer', 'watch', 'cheer', 'photo', 'clap', 'cheer', 'look', 'clap'];

/** Frontage frame of Downtown MRT Exit E: x along the front, z toward the road. */
export function exitFrame(y: number): Xf {
  const dx = -59.8 + 1.7, dz = 384.7 - 422.6;
  return Xf.facing([-1.7, y, 422.6], -dz, dx);
}
/** Frame of the Central Boulevard towers landmark. */
export function towersFrame(): Xf {
  const c = Math.cos(-0.5719), s = Math.sin(-0.5719);
  return new Xf([c, 0, -s], UP, [s, 0, c], [-161.87, 4, 354.46]);
}
/** The mapped covered footway along Central Boulevard, drawn by the city as a freestanding linkway: [s, e]. */
export const LINKWAY: [number, number][] = [[4206, 3], [4217, 4.2], [4256, 4], [4279, 5.1], [4303, 6.8], [4317, 5.2], [4331, 4.3], [4345, 4], [4364, 2.2]];

/** Foliage is batched in long stretches to save draw calls. */
const batch = (s: number) => (s < 4200 ? 4150 : s < 4330 ? 4270 : s < 4470 ? 4390 : 4510);

interface Verge {
  s0: number; s1: number; side: Side;
  /** Front of the bed. */
  e0?: number;
  w: number | ((s: number) => number);
  h: number;
  kind: BedSpec['kind'];
  /** Second, looser row behind the first: [width, height]. */
  back?: [number, number];
  /** Height of the granite wall that holds the bed. */
  wall?: number;
  /** Draw the striped kerb where the kit's is gone. */
  kerb?: boolean;
  /** Grass between kerb and planting. */
  lawn?: number;
  /** Gaps [s0, s1]. */
  gaps?: [number, number][];
  /** Onlookers per metre behind the bed. */
  fans?: number;
}

/** Sweeps a profile of [offset, height] along the route; offsets are relative to `base(s)`. */
function ribbon(f: Fit, s0: number, s1: number, side: Side, base: (s: number) => number, prof: [number, number][], ao: number[] = [], step = 2.5, y0 = 0) {
  const R = f.route, g = f.in(), n = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, A = base(a), B = base(b);
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, h0] = prof[k]!, [o1, h1] = prof[k + 1]!, l = Math.hypot(o1 - o0, h1 - h0);
      const p = R.out(a, side, A + o0, h0 + y0), q = R.out(b, side, B + o0, h0 + y0), r = R.out(b, side, B + o1, h1 + y0), t = R.out(a, side, A + o1, h1 + y0);
      const k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
      if (side > 0) g.quadW(p, q, r, t, k0, k1, [a, acc, b, acc, b, acc + l, a, acc + l]);
      else g.quadW(q, p, t, r, k0, k1, [b, acc, a, acc, a, acc + l, b, acc + l]);
      acc += l;
    }
  }
}

function kerb(f: Fit, s0: number, s1: number, side: Side) {
  const n = Math.max(1, Math.round(s1 - s0));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    f.in().m(M.paint, scaleHex(i % 2 ? 0xb4b2ac : 0x2e2e2e, f.rng.r(0.9, 1.03)), 0, 0.75);
    ribbon(f, a, b, side, () => 0, [[0, -0.3], [0, KERB - 0.035], [0.035, KERB], [0.4, KERB], [0.42, -0.3]], [0.45, 0.9, 1, 0.95, 0.5], 2);
  }
}

/** A planted verge in a raised granite bed behind the kerb, which also marks the edge of the track. */
function verge(f: Fit, v: Verge) {
  const R = f.route, e0 = v.e0 ?? 0.3, side = v.side, wall = (v.wall ?? 0.45) + (f.guarded ? 0.1 : 0), lawn = v.lawn ?? 0.1, h = v.h * (f.guarded ? 0.85 : 1);
  const width = (s: number) => (typeof v.w === 'number' ? v.w : v.w(s));
  const total = (s: number) => lawn + width(s) + (v.back?.[0] ?? 0);
  const ok = (s: number) => !v.gaps?.some(([a, b]) => s > a && s < b);
  const runs: [number, number][] = [];
  let a: number | null = null;
  for (let s = v.s0; s <= v.s1 + 0.01; s += 1) {
    const on = s < v.s1 && ok(s + 0.5);
    if (on && a === null) a = s;
    if (!on && a !== null) { if (s - a >= 3) runs.push([a, s]); a = null; }
  }
  if (v.kerb) kerb(f, v.s0, v.s1, side);
  const top = KERB + wall, soil = top - 0.06, front = e0 + 0.2, stone = f.guarded ? 0xb0aca4 : 0xa4a098;
  for (const [r0, r1] of runs) {
    const g = f.in(), rear = (s: number) => front + total(s);
    g.m(M.soil, SOIL);
    fillStrip(f, r0, r1, side, () => front, rear, soil);
    // Jointed granite wall with an overhanging coping.
    const g2 = f.in(), n0 = Math.max(1, Math.round((r1 - r0) / 1.5)), L0 = (r1 - r0) / n0;
    for (let i = 0; i < n0; i++) {
      const s = r0 + i * L0;
      g2.m(M.granite, scaleHex(stone, f.rng.r(0.92, 1.05)));
      ribbon(f, s + 0.008, s + L0 - 0.008, side, () => e0, [[0, -0.3], [0, top - 0.1], [-0.025, top - 0.1], [-0.025, top], [0.22, top], [0.22, soil]], [0.55, 0.95, 0.6, 1, 1, 0.6], 2);
    }
    g2.m(M.granite, scaleHex(stone, 0.6)); ribbon(f, r0, r1, side, () => e0 + 0.02, [[0, -0.3], [0, top - 0.01]]);
    g2.m(M.granite, stone); ribbon(f, r0, r1, side, rear, [[0, soil], [0, top], [0.16, top], [0.16, -0.3]], [0.6, 1, 1, 0.5]);
    for (const [s, dir] of [[r0, -1], [r1, 1]] as const) {
      const t = sub(R.out(s + dir, side, 0), R.out(s, side, 0)), b = rear(s) + 0.14;
      g2.m(M.granite, stone);
      quadTo(g2, R.out(s, side, e0, -0.3), R.out(s, side, b, -0.3), R.out(s, side, b, top), R.out(s, side, e0, top), t, 0.5, 1);
    }
    // Planting.
    const n = Math.max(1, Math.ceil((r1 - r0) / 2)), at = batch(r0);
    const line = (off: (s: number) => number) => Array.from({ length: n + 1 }, (_, i) => R.out(r0 + 0.1 + ((r1 - r0 - 0.2) * i) / n, side, off(r0 + ((r1 - r0) * i) / n), soil - 0.03));
    const i0 = () => front + lawn, i1 = (s: number) => front + lawn + width(s);
    if (v.kind === 'broad' && !f.guarded) loose(f, r0, r1, side, i0, i1, soil, h, at, 0.85);
    else f.beds.push({ kind: 'hedge', height: h, inner: line(i0), outer: line(i1), at });
    if (v.back) loose(f, r0, r1, side, (s) => i1(s) - 0.1, rear, soil, v.back[1] * (f.guarded ? 0.85 : 1), at);
    f.tally('vergeM', Math.round(r1 - r0));
    const mid = (r0 + r1) / 2, depth = front + total(mid);
    f.claim(f.strip(r0, r1, side, 0, depth + 0.3));
    if (v.fans) crowd(f, r0, r1, side, (s) => rear(s) + 0.5, v.fans);
  }
}

function fillStrip(f: Fit, s0: number, s1: number, side: Side, a: (s: number) => number, b: (s: number) => number, h: number, ao = 0.7) {
  const R = f.route, g = f.pen, n = Math.max(1, Math.ceil((s1 - s0) / 2.5));
  for (let i = 0; i < n; i++) {
    const u = s0 + ((s1 - s0) * i) / n, w = s0 + ((s1 - s0) * (i + 1)) / n;
    quadTo(g, R.out(u, side, a(u), h), R.out(w, side, a(w), h), R.out(w, side, b(w), h), R.out(u, side, b(u), h), UP, ao, ao, [u, a(u), w, a(w), w, b(w), u, b(u)]);
  }
}

/** Loose shrubs: clumps of uneven height over a low continuous base. */
function loose(f: Fit, s0: number, s1: number, side: Side, a: (s: number) => number, b: (s: number) => number, y: number, h: number, at: number, base = 0.75) {
  const R = f.route, r = f.rng;
  const seg = (u: number, w: number, k0: number, k1: number, hh: number) => {
    const n = Math.max(1, Math.ceil((w - u) / 2)), inner: V[] = [], outer: V[] = [];
    for (let i = 0; i <= n; i++) {
      const s = u + ((w - u) * i) / n, A = a(s), B = b(s);
      inner.push(R.out(s, side, A + (B - A) * k0, y - 0.03)); outer.push(R.out(s, side, A + (B - A) * k1, y - 0.03));
    }
    f.beds.push({ kind: 'hedge', height: hh, inner, outer, at });
  };
  seg(s0 + 0.1, s1 - 0.1, 0, 1, h * base);
  for (let s = s0 + 0.3; s < s1 - 1.5;) {
    const L = Math.min(s1 - 0.2 - s, r.r(2, 4.5)), k = r.r(0.05, 0.3);
    seg(s, s + L, k, k + r.r(0.55, 0.7), h * r.r(1.0, 1.25));
    s += L + r.r(0.5, 3);
  }
}

/**
 * Onlookers the race derives per 10 m from s 4120, counted at medium. A placed group clears them within 4 m,
 * so wherever one stands it holds at least as many.
 */
const DERIVED: Record<Side, number[]> = {
  1: [26, 35, 8, 0, 0, 0, 3, 0, 3, 8, 7, 11, 8, 18, 1, 1, 3, 4, 12, 9, 9, 4, 0, 14, 15, 24, 13, 0, 15, 11, 1, 11, 5, 12, 10, 0, 4],
  [-1]: [30, 53, 30, 1, 0, 0, 0, 2, 3, 2, 2, 3, 1, 0, 4, 0, 3, 6, 13, 9, 10, 0, 1, 2, 42, 83, 27, 4, 16, 36, 41, 36, 11, 16, 7, 0, 4],
};
const derived = (s: number, side: Side) => (DERIVED[side][Math.floor((s - 4120) / 10)] ?? 0) / 10;
/** The overpass at s 4300–4325 reads as a building, though people stand under it. */
const under = (s: number) => s > 4298 && s < 4328;

/** Onlookers in rows behind the planting: `per` a metre, or more where the race already gathers a crowd. `deep` limits the rows. */
function crowd(f: Fit, s0: number, s1: number, side: Side, e: (s: number) => number, per: number, deep = 4) {
  const r = f.rng, gap = 0.68;
  let owed = r.r(0, 1), party = 0, rows = 1;
  for (let s = s0 + 0.4; s < s1 - 0.3; s += gap) {
    const was = Math.max(derived(s, side), 0.6 * Math.max(derived(s - 6, side), derived(s + 6, side))) * 1.4;
    owed += Math.max(per * 1.6, was) * gap;
    // Sparse stretches gather in small parties.
    if (party <= 0 && was < 1.2) { if (owed < 3 && s < s1 - 4) continue; party = Math.round(r.r(4, 8)); rows = deep > 1 && r.p(0.5) ? 2 : 1; }
    for (let row = 0; owed >= 1 && row < (was < 1.2 ? rows : deep); row++) {
      const q = s + (row % 2) * gap * 0.5 + r.r(-0.12, 0.12), d = e(q) + row * 0.62 + r.r(0, 0.22);
      const fr = f.face(q, side, d), [x, , z] = fr.o;
      if (f.w.taken(x, z, 0.1) || f.w.trunk(x, z, 0.4)) continue;
      if (!under(q) && f.w.solid(x, z, 0.1)) break;
      f.who(fr, 0, 0, -side * 0.35 + r.r(-0.35, 0.35), r.pick(POSES));
      owed--; party--;
    }
    owed = Math.min(owed, was < 1.2 ? 8 : 3);
  }
}

// ---------------------------------------------------------------- sites

/** Downtown MRT Exit E and bus stop 03529. */
function exitE(f: Fit, y: number) {
  const R = f.route, E = exitFrame(y);
  // Distance from the corridor edge to the station's frontage line.
  const toFront = (s: number, d: number) => {
    const p = R.out(s, 1, 0), q = norm(sub(R.out(s, 1, 1), p)), o = E.p(0, 0, d);
    return Math.max(0, dotXZ(sub(p, o), E.z) / Math.max(0.3, -dotXZ(q, E.z)));
  };
  if (!f.guarded) {
    // Shrub bed in front of the vent block (kartaview-1880795977-f274).
    const w = (s: number) => Math.max(0.8, Math.min(1.1, toFront(s, 0.6) - 1.4));
    verge(f, { s0: HANDOVER, s1: 4146, side: 1, e0: 0.12, w, h: 0.5, kind: 'hedge', kerb: true, wall: 0.5 });
    f.hush.push(f.strip(HANDOVER, 4146, 1, 0, 6));
    for (let s = HANDOVER + 0.5; s < 4146; s += f.rng.r(0.58, 0.7)) for (let row = 0; row < 3; row++) {
      const q = s + (row % 2) * 0.3, e = w(q) + 0.95 + row * 0.6 + f.rng.r(0, 0.15);
      if (e > toFront(q, -1.2) || (row && f.rng.p(0.12))) continue;
      const fr = f.face(q, 1, e);
      if (f.w.trunk(fr.o[0], fr.o[2], 0.3)) continue;
      fr.o[1] = Math.max(fr.o[1], y + 0.15);
      f.who(fr, 0, 0, -0.5 + f.rng.r(-0.3, 0.3), f.rng.pick(POSES));
    }
    // Paved boarding area in front of the shelter the station already models.
    kerb(f, 4146, 4150, 1);
    f.in().m(M.paving, 0x8e8c88); fillStrip(f, 4146, 4150, 1, () => 0.4, (s) => toFront(s, 0.6), KERB - 0.01, 0.95);
    for (const s of [4147.2, 4148.8]) bollard(f, f.in(f.face(s, 1, 0.75)));
    bin(f, f.in(f.face(4146.6, 1, 1.7)));
  }
  f.cuts.push([4149, 4191, 1]);
  f.claim(f.strip(4146, 4191, 1, 0, 2.6));
  for (const s of [4150.6, 4152.4, 4154.2, 4156]) bollard(f, f.in(f.face(s, 1, 0.75)));
  stopPole(f, f.in(f.oncoming(4157, 1, 1.0, 14)));
  if (f.mended && !f.guarded) stopRail(f, 4146, 4158, 0.75, [4147.2, 4148.8, 4150.6, 4152.4, 4154.2, 4156]);
  // Name board on the shelter's fascia.
  plate(f.in(E), f.img('fascia', 0), 33.85, 3.9, 0.75, 3.8, 0.53);
  // Commuters on the benches and waiting at the kerb.
  const W = E.at(0, 0.15, 0);
  [[31.0, 'sit'], [31.9, 'sitphone'], [35.0, 'sit'], [35.9, 'sitCheer']].forEach(([x, p]) => f.who(W, x as number, 0.12, 0, p as string, { seat: 0.48, wait: true }));
  [[30.0, 1.3, 'wait'], [32.8, 1.5, 'phone'], [33.6, 1.1, 'cheer'], [36.8, 1.4, 'wait'], [37.9, 1.0, 'clap'], [34.4, 1.7, 'watch']].forEach(([x, z, p], i) => f.who(W, x as number, z as number, -0.3 + i * 0.1, p as string, { wait: true }));

  // Planted strip along the glazed hall, leaving a walkway under the canopy (commons-100059939).
  verge(f, { s0: 4158, s1: 4180, side: 1, w: 1.1, h: 0.45, kind: 'broad', lawn: 0.08, wall: 0.35 });
  signPost(f, f.in(f.oncoming(4164, 1, 1.0)), 'nowalk', 0.6, 0.6, 2.2, 'plate');
  for (let x = 41; x < 61; x += 3.4) f.veg.push({ species: 'golden-cane-palm', position: E.p(x + f.rng.r(-0.5, 0.5), 0.4, 1.4), height: f.rng.r(1.0, 1.3), crown: 1.1 });
  for (let x = 40; x < 62; x += f.rng.r(0.75, 1.3)) f.who(W, x, f.rng.r(-0.6, 0.2), -0.4 + f.rng.r(-0.3, 0.3), f.rng.pick(POSES));
  beacon(f, f.in(f.face(4180.4, 1, 1.0)));
  // Open forecourt at the entrance.
  for (const s of [4182, 4184, 4186]) bollard(f, f.in(f.face(s, 1, 0.8)));
  tactile(f, f.face(4187.5, 1, 1.1), 2.4);
  [[63.6, 0.2, 'watch'], [65.4, -0.4, 'cheer'], [66.6, 0.6, 'photo'], [61.5, 0.0, 'clap'], [67.8, 0.9, 'cheer'], [64.5, 0.8, 'cheer'], [66.0, -1.2, 'clap'], [67.2, -0.3, 'cheer'], [68.6, 0.2, 'watch']].forEach(([x, z, p]) => f.who(W, x as number, z as number, -0.5, p as string));
  // Taller shrubs wrapping the end of the station.
  const end = E.at(70.4, 0, -4.2, Math.PI / 2), eg = f.in(end);
  planter(f, eg, -3.5, 3.5, -1.0, 1.0, 0.1, 0.3, { green: 0.8, at: batch(4188) });
  for (let x = -2.8; x < 3; x += 1.4) f.veg.push({ species: 'golden-cane-palm', position: end.p(x, 0.35, 0), height: f.rng.r(1.5, 2.0), crown: 1.5 });
  f.claim(f.ring(end, -3.6, -1.1, 3.6, 1.1));
  f.tally('sites');
}
const dotXZ = (a: V, b: V) => a[0] * b[0] + a[2] * b[2];

function tactile(f: Fit, fr: Xf, w: number) {
  const g = f.in(fr); g.img(f.img('tactile', 0), 0, S.atlas, 0xc8c8c8);
  for (let x = -w / 2; x < w / 2 - 0.01; x += 0.6) g.top(x, -0.3, x + 0.6, 0.3, 0.02);
}

/** Marina View junction. */
function junction(f: Fit) {
  const R = f.route;
  // Find the real kerb on the right, where city asphalt lies beside the corridor.
  const kerbAt = (s: number) => { for (let e = 0.5; e < 9; e += 0.25) { const p = R.out(s, -1, e); if (!f.w.road(p[0], p[2])) return e; } return 9; };
  f.cuts.push([4149.5, 4167, -1]);
  verge(f, { s0: 4150, s1: 4167, side: -1, w: 1.5, h: 0.55, kind: 'hedge', back: [0.8, 0.55] });
  crowd(f, 4153, 4167, -1, () => 3.4, 0.7);
  // Planted corner across the junction, behind the branch railing.
  verge(f, { s0: 4209, s1: 4226, side: -1, e0: 3.3, w: 1.5, h: 0.6, kind: 'hedge', back: [1.0, 0.6], wall: 0.35 });
  // Across the junction: one-way sign, street blades and bollards (kartaview-1881244681-f311).
  const k = kerbAt(4208);
  signPost(f, f.in(f.oncoming(4207, -1, k + 0.9, 30)), 'oneway', 0.75, 0.75, 2.3);
  blades(f, f.in(f.face(4211, -1, k + 2.2, 0.5)), 1, 0);
  tactile(f, f.face(4206.5, -1, kerbAt(4206.5) + 0.6), 2.4);
  for (let i = 0; i < 4; i++) bollard(f, f.in(f.face(4207.5, -1, k + 3.2 + i * 1.5)));
  for (let i = 0; i < 3; i++) bollard(f, f.in(f.face(4205 + i * 1.7, 1, 1.0)));
  tactile(f, f.face(4206.7, 1, 2.0), 2.4);
  f.claim(f.strip(4204, 4210, 1, 0, 3));
  crowd(f, 4204, 4211, 1, () => 3.2, 0.8);
  board(f, f.in(f.oncoming(4216, 1, 1.5, 40)), 'dir', 1.9, 1.05, 2.1);
  crowd(f, 4208, 4226, -1, () => 6.9, 0.9);
  f.tally('sites');
}

const approach = (s: number) => 1.4 - Math.max(0, Math.min(0.5, (s - 4346) * 0.06));

/** Central Boulevard between Marina View and the turn onto Raffles Quay. */
function boulevard(f: Fit) {
  f.cuts.push([4200, 4387, 1], [4225, 4340, -1]);
  // Left: loose shrubs of the 2026 planting in front of the towers.
  // Narrower into the corner, where the crowd gathers.
  verge(f, { s0: 4210, s1: 4376, side: 1, w: approach, h: 0.42, kind: 'broad', gaps: [[4260, 4266]], fans: 0.6 });
  // Right: clipped hedge under the trees of the Marina Bay Suites frontage.
  verge(f, { s0: 4226, s1: 4340, side: -1, w: 1.4, h: 0.55, kind: 'hedge', gaps: f.mended ? [] : [[4311, 4321]], fans: 0.6 });
  // Surveyed cabinet and signs near s 4256.
  cabinet(f, f.in(f.face(4262.2, 1, 1.6)), 1.0, 1.25);
  cabinet(f, f.in(f.face(4263.6, 1, 1.7)), 0.55, 0.95, 0.4, 0xb4b2a8, true);
  signPost(f, f.in(f.oncoming(4253, 1, 1.1)), 'nowalk', 0.6, 0.6, 2.3, 'plate');
  signPost(f, f.in(f.oncoming(4324, -1, 1.2)), 'nowalk', 0.6, 0.6, 2.3, 'plate');
  signPost(f, f.in(f.oncoming(4326, 1, 1.1)), 'nowalk', 0.6, 0.6, 2.3, 'plate');
  bin(f, f.in(f.face(4264.5, 1, 2.6)));
  crowd(f, 4260, 4266, 1, () => 3.2, 0.6);
  if (!f.mended) crowd(f, 4311, 4321, -1, () => 2.4, 0.6);
  f.tally('sites');
}

/** Inside corner onto Raffles Quay: cabinets in a shrub bed, a bin and a shared-path sign (mapillary-1620584349288313). */
function corner(f: Fit) {
  f.cuts.push([f.mended ? 4386 : 4390, 4466, 1]);
  verge(f, { s0: 4390, s1: 4404, side: 1, w: 1.8, h: 0.42, kind: 'broad', wall: 0.4 });
  const at = (s: number, e: number, yaw = 0) => { const fr = f.face(s, 1, e, yaw); fr.o[1] = f.route.out(s, 1, e, KERB + 0.3)[1]; return f.in(fr); };
  cabinet(f, at(4393, 1.5), 0.6, 1.0, 0.4, 0xb8b6ac, true);
  cabinet(f, at(4394.2, 1.6), 0.6, 1.2, 0.45, 0xa4a6a6);
  cabinet(f, at(4398.5, 1.8), 1.2, 1.15, 0.6, 0x84888c);
  cabinet(f, at(4399.8, 1.9), 0.5, 0.95, 0.4, 0x84888c);
  signPost(f, at(4396.5, 1.0, -1.0), 'noturn', 0.6, 0.6, 2.0);
  // Direction board on the inside of the turn (mapillary-1281762667111430).
  board(f, f.in(f.oncoming(4380, 1, 1.5, 14)), 'dir', 1.9, 1.05, 2.1);
  blades(f, f.in(f.face(4386, 1, 1.4, 0.3)), 0, 2);
  bin(f, f.in(f.face(4383.5, 1, 1.4)));
  if (f.mended) verge(f, { s0: 4376, s1: 4390, side: 1, w: 0.9, h: 0.42, kind: 'broad', wall: 0.42 });
  else for (let s = 4377; s < 4390; s += 1.6) bollard(f, f.in(f.face(s, 1, 0.8)));
  f.claim(f.strip(4376, 4391, 1, 0, 2.2));
  crowd(f, 4376, 4390, 1, () => 2.2, 2.2);
  crowd(f, 4390, 4404, 1, () => 3.1, 1.2);
  f.tally('sites');
}

/** Stepped granite terrace before the west colonnade of the towers (mapillary-1224895779156137, mapillary-2728556557593757). */
function terrace(f: Fit) {
  const T = towersFrame().at(-84.8, 0, 12, -Math.PI / 2), at = batch(4440);
  // T.x runs with the route from s 4442; T.z points at the road. The landmark's own planters lie at z -2..-0.2.
  // Clipped hedge along the kerb.
  verge(f, { s0: 4404, s1: 4465, side: 1, w: 0.9, h: 0.4, kind: 'hedge', wall: 0.35 });
  const g = f.in(T), D = 1.05, E0 = 1.0, F = 3.9, B = -4.6;
  const x0 = -30, x1 = 21;
  f.claim(f.ring(T, x0 - 1.8, B - 0.5, x1 + 1.8, F), true);
  // Upper deck.
  clad(f, g, x0, x1, B, E0, -0.3, D, GRANITE, true);
  const stand = (a: number, b: number, z: number, y: number, gap = 1.1) => {
    for (let x = a + 0.5; x < b - 0.3; x += gap * f.rng.r(0.8, 1.3)) f.who(T, x, z - f.rng.r(0, 0.5), -0.35 + f.rng.r(-0.3, 0.3), f.rng.pick(POSES), { y });
  };
  // Bays: [from, to, kind].
  const bays: [number, number, 'seat' | 'stair' | 'bed'][] = [[-30, -22, 'seat'], [-22, -20.6, 'bed'], [-20.6, -16, 'stair'], [-16, -8, 'seat'], [-8, -6.6, 'bed'], [-6.6, -2.4, 'stair'], [-2.4, 5.6, 'seat'], [5.6, 7, 'bed'], [7, 11.5, 'stair'], [11.5, 18, 'seat'], [18, 21, 'stair']];
  for (const [a, b, kind] of bays) {
    if (kind === 'stair') {
      const foot = E0 + 7 * 0.34;
      steps(f, g, a, b, foot, 0, 7, D / 7, 0.34);
      for (const x of b - a > 4 ? [a + 1.2, b - 1.2] : [(a + b) / 2]) handrail(g, [[x, 0, foot + 0.2], [x, D / 7, foot - 0.15], [x, D, E0 + 0.2], [x, D, E0 - 0.2]]);
      stand(a, b, E0 - 0.6, D, 0.95);
    } else if (kind === 'bed') {
      planter(f, g, a, b, E0 - 2, F, 0, D + 0.6, { green: 0.6, at, hex: 0xa29e96 });
    } else {
      clad(f, g, a, b, E0, F - 0.3, -0.3, D / 2, scaleHex(GRANITE, 0.96), true);
      const m = (a + b) / 2, L = Math.min(6, b - a - 1.2);
      timberSeat(g, m - L / 2, m + L / 2, F - 0.3, D / 2, 0.55, 0.05, 3);
      timberSeat(g, m - L / 2 + 0.8, m + L / 2 + 0.4, E0, D, 0.55, 0.05, 3);
      for (let i = 0; i < 3; i++) f.who(T, m - L / 2 + 0.6 + i * 1.6, F - 0.55, 0, i % 2 ? 'sitphone' : 'sitCheer', { seat: D / 2 + 0.05 });
      stand(a, b, E0 - 0.9, D, 0.9);
      stand(a, b, E0 + 1.4, D / 2, 1.3);
    }
  }
  stand(x0, x1, -1.4, D, 1.2);
  // Planters along the back of the deck, each with a small tree.
  for (const [a, b] of [[-28, -20], [-16, -7], [-3, 6], [9, 19]] as const) {
    planter(f, g, a, b, B + 0.2, B + 2.0, D, 0.55, { green: 0.6, kind: 'hedge', at });
    for (const x of [a + 2, b - 2]) f.veg.push({ species: 'bucida', position: T.p(x, D + 0.45, B + 1.1), height: f.rng.r(6.5, 8), crown: 4.6 });
  }
  // End walls.
  planter(f, g, x1, x1 + 1.6, B, E0 + 0.6, 0, D + 0.5, { green: 0.55, at });
  f.veg.push({ species: 'bucida', position: T.p(x1 + 0.8, D + 0.45, -1.5), height: 6, crown: 4 });
  planter(f, g, x0 - 1.6, x0, B, F, 0, D + 0.5, { green: 0.6, at });
  f.veg.push({ species: 'bucida', position: T.p(x0 - 0.8, D + 0.45, 0.5), height: 6.5, crown: 4.2 });
  crowd(f, 4411, 4446, 1, () => 2.15, 0.7, 2);
  crowd(f, 4446, 4462, 1, () => 2.1, 0.7, 1);
  signPost(f, f.in(f.oncoming(4461, 1, 1.2, 15)), 'watch', 0.7, 0.7, 1.9);
  signPost(f, f.in(f.oncoming(4412, 1, 1.1, 25)), 'buslane', 0.6, 0.96, 2.0);
  blades(f, f.in(f.face(4465, 1, 2.2, 0.4)), 2, 4);
  crowd(f, 4404, 4411, 1, () => 2.3, 1.2);
  f.tally('sites');
}

/** Lau Pa Sat side of Raffles Quay: an open kerb with taxi stop E36. The railing and the crowd behind it stay. */
function lauPaSat(f: Fit) {
  signPost(f, f.in(f.oncoming(4449, -1, 1.0, 20)), 'taxi', 0.6, 0.84, 2.0);
  signPost(f, f.in(f.oncoming(4441, -1, 1.0)), 'noturn', 0.6, 0.6, 2.3);
  f.tally('sites');
}

/** Shenton Way past the finish. */
function shenton(f: Fit) {
  f.cuts.push([4482, 4577, 1], [4493, 4583, -1]);
  verge(f, { s0: 4484, s1: 4576, side: 1, w: 1.1, h: 0.45, kind: 'broad', back: [1.0, 0.8], gaps: [[4488, 4492]], fans: 0.3 });
  verge(f, { s0: 4494, s1: 4582, side: -1, w: 1.4, h: 0.55, kind: 'hedge', fans: 0.3 });
  board(f, f.in(f.oncoming(4503, 1, 1.4, 35)), 'info', 1.8, 1.08, 2.1);
  blades(f, f.in(f.face(4486, 1, 3.6, 0.3)), 3, 4);
  signPost(f, f.in(f.oncoming(4510, -1, 1.1)), 'noturn', 0.6, 0.6, 2.3);
  signPost(f, f.in(f.oncoming(4534, 1, 1.0)), 'nowalk', 0.6, 0.6, 2.3, 'plate');
  signPost(f, f.in(f.oncoming(4532, -1, 1.0)), 'nowalk', 0.6, 0.6, 2.3, 'plate');
  f.tally('sites');
}

export function layout(f: Fit, exitY: number) {
  f.seed(4150); exitE(f, exitY);
  f.seed(4200); junction(f);
  f.seed(4300); boulevard(f);
  f.seed(4380); corner(f);
  f.seed(4440); terrace(f);
  f.seed(4449); lauPaSat(f);
  f.seed(4500); shenton(f);
}
