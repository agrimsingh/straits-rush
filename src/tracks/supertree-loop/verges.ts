// Edges, planting, lighting and wayfinding outside the stretches the lookdev team dresses.
import type { TrackPath, TrackSample } from '../../sim/track/types';
import { headingAlong, SPECIES, type SpeciesId } from '../../world/vegetation/api';
import { wobble } from './banks';
import { groundLight } from './clutter';
import { add, len, lift, mix, mul, norm, sub, type Mesh3, type V } from './mesh';
import { held, heldOn, newEdge, PERGOLA, schemeOf, type NewEdge } from './plan';
import { MAT } from './shading';
import { edgeDist, outDir, pt, walled, type Site } from './site';

interface St { o: V; out: V; v: number; q: TrackSample }
const CAP = 0x6e6b66, IRON = 0x2c2e30;
const P = (s: St, o: number, y: number): V => [s.o[0] + s.out[0] * o, s.o[1] + y, s.o[2] + s.out[2] * o];

function resample(st: St[], step: number): St[] {
  const a = st[0].v, L = st[st.length - 1].v - a, n = Math.max(1, Math.round(L / step)), out: St[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const v = a + (L * i) / n;
    while (j < st.length - 2 && st[j + 1].v < v) j++;
    const A = st[j], B = st[j + 1], t = Math.min(1, Math.max(0, (v - A.v) / Math.max(1e-6, B.v - A.v)));
    out.push({ o: mix(A.o, B.o, t), out: norm(mix(A.out, B.out, t)), v, q: t < 0.5 ? A.q : B.q });
  }
  return out;
}

/** Chamfered block along the edge line between two stations, rising `h` from `y`. */
function span(g: Mesh3, A: St, B: St, o: number, y: number, w: number, h: number, gap = 0, ch = 0.03) {
  const a = P(A, o, y), b = P(B, o, y), f = norm(sub(b, a));
  g.block(add(a, f, gap), add(b, f, -gap), w, h, ch, A.v);
}
/** Flat strip on the road-facing side between two stations. */
function strip(g: Mesh3, A: St, B: St, t0: number, t1: number, o: number, y: number, h: number) {
  const a = mix(P(A, o, y), P(B, o, y), t0), b = mix(P(A, o, y), P(B, o, y), t1);
  g.face(a, b, lift(b, h), lift(a, h), mul(A.out, -1));
}
const bend = (q: TrackSample) => Math.abs(q.curvature) > 0.014;

/** Slim steel rail that holds onlookers back. */
function crowdRail(g: Mesh3, s: St, n: St) {
  g.use(MAT.metal, IRON, 0.4);
  g.beam(P(s, 0.12, 0.1), P(s, 0.12, 1.0), 0.05);
  g.tube([P(s, 0.12, 1.0), P(n, 0.12, 1.0)], 0.03, 5);
  g.tube([P(s, 0.12, 0.55), P(n, 0.12, 0.55)], 0.015, 4);
}

/** Low kerb edging the open paths. Where onlookers stand, a slim steel rail holds them back. */
function kerb(S: Site, st: St[], path: number, side: number) {
  const ps = resample(st, S.rich ? 2 : 3), r = S.rnd;
  for (let i = 0; i < ps.length - 1; i++) {
    const s = ps[i], n = ps[i + 1], g = S.g(s.o); g.base = s.o[1];
    const b = P(s, 0.6, 0), foot = Math.max(-4, Math.min(-0.4, S.land(b[0], b[2]) - s.o[1] - 0.3));
    g.use(MAT.stone, CAP, 0, r()); span(g, s, n, 0.12 + r() * 0.01, foot, 0.24, 0.14 - foot + r() * 0.008, 0.008, S.rich ? 0.025 : 0);
    if (S.crowded(path, s.q.s, side, 2)) crowdRail(g, s, n);
    else if (bend(s.q) && i % 3 === 0) {
      g.use(MAT.glow, 0xffb870, 1.4); strip(g, s, n, 0, 0.25, -0.012, 0.05, 0.05);
    }
    // Marker posts stand in for the fence that used to line the inside of the carousel.
    if (s.q.style === 'carousel' && !S.crowded(path, s.q.s, side, 2) && i % Math.round(9 / (S.rich ? 2 : 3)) === 0) marker(g, P(s, 0.5, 0));
  }
}

/** Slim marker post with a reflective band, as temporary race hardware on open edges. */
function marker(g: Mesh3, o: V, h = 0.75) {
  g.use(MAT.rubber, 0x2a2b2c, 0, 0.5).lathe(o, [[0.07, -0.1], [0.05, 0.05], [0.04, h], [0.005, h + 0.02]], 6);
  g.use(MAT.signal, 0xffb060, 2.4, 0.5).lathe(o, [[0.06, h - 0.24], [0.058, h - 0.04]], 6);
}

/** Concrete meets lawn flush. A thin edging strip and spaced markers keep the line of the path clear. */
function flush(S: Site, st: St[], path: number, side: number) {
  const ps = resample(st, S.rich ? 2.5 : 4);
  for (let i = 0; i < ps.length - 1; i++) {
    const s = ps[i], n = ps[i + 1], g = S.g(s.o); g.base = s.o[1];
    const drop = (q: St) => { const b = P(q, 0.8, 0); return q.o[1] - S.land(b[0], b[2]); };
    const gap = Math.max(drop(s), drop(n));
    if (gap > 0.2) {
      // Over water or a drop the edge becomes a low kerb.
      g.use(MAT.stone, CAP, 0, S.rnd()); span(g, s, n, 0.12, -Math.min(5, gap + 0.3), 0.24, Math.min(5, gap + 0.3) + 0.12, 0.008, 0);
    } else {
      g.use(MAT.stone, 0x77746e, 0, 0.5).sweep([s, n], [[-0.02, -0.4], [-0.02, 0.016], [0.1, 0.016], [0.1, -0.4]]);
    }
    if (S.crowded(path, s.q.s, side, 2)) crowdRail(g, s, n);
    else if (i % Math.round((bend(s.q) ? 8 : 14) / (S.rich ? 2.5 : 4)) === 0) { const m = P(s, 0.45, 0); marker(g, [m[0], Math.min(m[1], S.land(m[0], m[2])), m[2]]); }
  }
}

/** Unrailed boardwalk: a low timber wheel stop with inset lights, and spaced marker posts. */
function deck(S: Site, st: St[], _path: number, _side: number) {
  const ps = resample(st, 2.5), r = S.rnd;
  for (let i = 0; i < ps.length - 1; i++) {
    const s = ps[i], n = ps[i + 1], g = S.g(s.o); g.base = s.o[1];
    g.use(MAT.wood, 0x6a5244, 0, r()); span(g, s, n, 0.02, 0.06, 0.2, 0.14, 0.02, S.rich ? 0.02 : 0);
    if (S.rich) { g.use(MAT.wood, 0x54402f, 0, r()); span(g, s, { ...s, o: mix(s.o, n.o, 0.15) }, 0.02, -0.02, 0.16, 0.08, 0, 0); }
    // Fascia board closing the deck edge.
    g.use(MAT.wood, 0x5a463a, 0, r()); span(g, s, n, 0.06, -0.4, 0.08, 0.41, 0, 0);
    g.use(MAT.glow, bend(s.q) ? 0xffb870 : 0xffdcb0, 3, 0.5); strip(g, s, n, 0.15, 0.85, -0.09, 0.09, 0.08);
    // The fitting wraps onto the top so it reads at a shallow angle.
    const m = (t: number, o: number) => mix(P(s, o, 0.225), P(n, o, 0.225), t);
    g.face(m(0.15, -0.07), m(0.85, -0.07), m(0.85, 0.02), m(0.15, 0.02), [0, 1, 0]);
    if (i % (bend(s.q) ? 3 : 5) === 0) marker(g, P(s, 0.02, 0.15), 0.8);
  }
}

function runsOf(p: TrackPath, side: number, kind: NewEdge, fn: (st: St[]) => void) {
  const S = p.samples, n = p.closed ? S.length : S.length - 1;
  let cur = false, run: St[] = [];
  const stOf = (i: number, v: number): St => { const q = S[i % S.length]; return { o: pt(q, side * edgeDist(q, side), 0.02), out: outDir(q, side), v, q }; };
  const flush = (i: number) => { if (cur && run.length) { run.push(stOf(i, i * p.spacing)); fn(run); } run = []; };
  for (let i = 0; i < n; i++) {
    const q = S[i], key = walled(q, side) && !heldOn(p, q) && newEdge(q, side) === kind;
    if (cur && (key !== cur || run.length * p.spacing > 120 || q.style !== run[0].q.style)) flush(i);
    cur = key;
    if (cur) run.push(stOf(i, i * p.spacing));
  }
  flush(n);
}

/** Local frame on the ground: x along the road, z away from it. */
function frame(o: V, f: V, out: V) { return (x: number, y: number, z: number): V => add(lift(add(o, f, x), y), out, z); }
type F = ReturnType<typeof frame>;

/** Dark wayfinding post of the Gardens: stacked direction blades on two slim posts, lettered in light. */
function sign(g: Mesh3, L: F, rich: boolean) {
  g.use(MAT.metal, 0x2a2430, 0.3, 0.5);
  for (const z of [-0.42, 0.42]) g.beam(L(0, -0.2, z), L(0, 2.75, z), 0.08);
  for (let k = 0; k < 5; k++) {
    const y = 2.6 - k * 0.2;
    g.use(MAT.metal, 0x332a3c, 0.2, 0.3 + k * 0.1).beam(L(0, y, -0.46), L(0, y, 0.46), 0.1, 0.18);
    // Lines of lettering and an arrow on the face toward oncoming karts.
    g.use(MAT.glow, 0xe8ecf4, 0.9, 0.5);
    const len = 0.3 + ((k * 37) % 5) * 0.06;
    const bar = (z0: number, z1: number, h: number) => g.face(L(-0.055, y - h, z0), L(-0.055, y - h, z1), L(-0.055, y + h, z1), L(-0.055, y + h, z0), sub(L(-1, 0, 0), L(0, 0, 0)));
    if (rich) for (let m = 0; m < len; m += 0.13) bar(-0.34 + m, -0.34 + m + 0.1, 0.025);
    else bar(-0.34, -0.34 + len, 0.022);
    bar(0.3, 0.38, 0.035);
  }
}

function uplight(g: Mesh3, o: V) {
  g.use(MAT.metal, IRON, 0.4).lathe(o, [[0.04, -0.05], [0.05, 0.12], [0.12, 0.16], [0.12, 0.3]], 6);
  g.use(MAT.glow, 0xffe2c0, 2.2).lathe(lift(o, 0.3), [[0.1, 0], [0.01, 0.02]], 6);
}

/** Warm uplight thrown into the crown of a tree or palm standing at `base`, from a fitting at `o`. */
export function treeLight(S: Site, o: V, base: V, h: number, color = 0xffd2a0, real = true) {
  const g = S.g(o); g.base = o[1];
  uplight(g, o);
  S.uplights.push(o);
  S.glow(lift(o, 0.8), color, 4, 7);
  if (!real) return;
  const dx = base[0] - o[0], dz = base[2] - o[2], dy = h * 0.55, l = Math.hypot(dx, dy, dz);
  // The source starts above the trunk's foot so the light lands in the crown.
  S.lights.push({ position: { x: o[0], y: o[1] + h * 0.3, z: o[2] }, preset: 'shop', color, intensity: 0.8 * h * h, range: h * 1.5, direction: { x: dx / l, y: dy / l, z: dz / l }, cone: 0.8, mode: 'night' });
  S.lampLights.add(S.lights[S.lights.length - 1]);
}

/** Wayfinding posts at the junctions and garden entrances, on every tier. */
export function buildSigns(S: Site) {
  const A = S.t.data.paths[0].anchors;
  const spots: [number, number][] = [[A.cf - 44, -1], [A.fork - 30, -1], [A.east - 12, 1], [A.south + 10, -1], [A.w2 + 12, -1], [A.silver + 22, -1], [A.nw + 30, -1]];
  for (const [s0, side] of spots) for (const ds of [0, 4, -4, 8]) {
    const s = s0 + ds, q = S.t.sampleAt(0, s), e = S.beside(0, s, side, 1.5);
    if (held(s, 6) || !walled(q, side) || !S.free(e[0], e[2], 1, e[1]) || S.isTaken(e[0], e[2], 0.8)) continue;
    const o: V = [e[0], S.land(e[0], e[2]), e[2]], g = S.g(o); g.base = o[1];
    sign(g, frame(o, S.fwd(0, s), mul(S.left(0, s), side)), S.rich);
    S.shade(o, 0.7, 0.3, S.fwd(0, s));
    S.take(o[0], o[2], 1.3);
    break;
  }
}

const near = (S: Site, p: V, h = -0.04): V => [p[0], S.land(p[0], p[2]) + h, p[2]];

/** Continuous, low beds at real scale behind the kerbs, planted to each garden's scheme. */
function verges(S: Site, p: TrackPath, side: number) {
  const r = S.rnd, pi = p.index;
  const memo = new Map<number, boolean>();
  const open = (s: number, out = 1.6) => {
    const key = Math.round(s * 2) * 16 + Math.round(out);
    let v = memo.get(key);
    if (v === undefined) memo.set(key, (v = probe(s, out)));
    return v;
  };
  const probe = (s: number, out: number) => {
    const q = S.t.sampleAt(pi, s), e = newEdge(q, side);
    if (heldOn(p, q)) return false;
    if ((e !== 'bed' && e !== 'kerb') || !walled(q, side) || S.crowded(pi, s, side, 2)) return false;
    const c = S.beside(pi, s, side, out), drop = c[1] - S.land(c[0], c[2]);
    return drop > -1.2 && drop < 0.9 && S.free(c[0], c[2], Math.min(1, out * 0.7), c[1]) && !S.isTaken(c[0], c[2], 0.4);
  };
  const pick = <T,>(l: T[]) => l[Math.floor(r() * l.length)];
  const scale = () => 0.85 + r() * 0.3;
  const SEG = 3.6;
  for (let s = 2, k = 0; s < p.length - 2; s += SEG, k++) {
    const q = S.t.sampleAt(pi, s), sc = schemeOf(q);
    if (!sc || !open(s)) continue;
    const drift = Math.floor(s / 18 + (side > 0 ? 0 : 2)), gap = sc.open ? wobble(s * 1.3, side * 40) < sc.open + 0.1 : false;
    const [bed, variant] = sc.beds.length ? sc.beds[drift % sc.beds.length] : ['', 0];
    const planted = !!bed && !gap && open(s - 1.6) && open(s + 1.6);
    if (planted) {
      const info = SPECIES[bed as SpeciesId], f = S.fwd(pi, s), c = near(S, S.beside(pi, s, side, 0.35 + info.crown / 2), -0.06);
      // Segments face left of their own axis, so turn that face to the road.
      S.plant(bed, c, SEG / info.length + 0.04, headingAlong(f[0], f[2]) + (side > 0 ? Math.PI : 0), variant);
    }
    // Loose clumps soften the front of the bed and fill the gaps.
    const nF = planted ? [0, 1, 2, 3, 3][S.level] : [1, 2, 3, 4, 4][S.level];
    for (let i = 0; i < nF; i++) {
      const sp = r() < 0.7 ? sc.front[drift % sc.front.length] : pick(sc.front);
      S.plant(sp, near(S, S.beside(pi, s + (r() - 0.5) * SEG, side, planted ? 0.7 + r() * 0.3 : 1.1 + r() * 1.6)), scale());
    }
    const nB = [0, 1, 2, 3, 3][S.level];
    for (let i = 0; i < nB; i++) {
      const o = 3.0 + r() * 1.8, ss = s + (r() - 0.5) * SEG;
      if (!open(ss, o)) continue;
      const sp = r() < 0.7 ? sc.back[drift % sc.back.length] : pick(sc.back);
      S.plant(sp, near(S, S.beside(pi, ss, side, o)), scale());
    }
    // A ground fitting now and then so the planting reads after dark.
    if (k % (S.rich ? 6 : 8) === 2) groundLight(S, near(S, S.beside(pi, s, side, 0.6), 0), k % 12 === 2);
  }
  if (pi !== 0) return;
  // Palms and small trees behind the beds, every other one uplit.
  const gapT = [30, 22, 15, 12, 11][S.level];
  for (let s = 10 + r() * 8, k = 0; s < p.length; s += gapT * (0.8 + r() * 0.4), k++) {
    const q = S.t.sampleAt(0, s), sc = schemeOf(q);
    if (!sc?.tall.length || q.style === 'silverpath' || held(s, 8) || S.crowded(0, s, side, 10)) continue;
    const o = 5.5 + r() * 3.5, e = S.beside(0, s, side, o);
    if (!S.free(e[0], e[2], 4.5, e[1]) || S.isTaken(e[0], e[2], 2.5)) continue;
    const sp = pick(sc.tall), c = near(S, e, -0.1), k2 = 0.85 + r() * 0.25;
    S.plant(sp, c, k2);
    if (S.level > 0) for (let i = 0; i < 3; i++) {
      const a = r() * 6.28;
      S.plant(pick(sc.front), near(S, [c[0] + Math.cos(a) * 1.4, 0, c[2] + Math.sin(a) * 1.4]), scale());
    }
    if (k % 2 === 0) treeLight(S, near(S, S.beside(0, s - 1, side, o - 2), 0), c, SPECIES[sp as SpeciesId].height * k2);
  }
}

/** Uplit trees along the lake banks. */
function lakeside(S: Site) {
  const water = S.info?.waterAt;
  if (!water) return;
  const r = S.rnd, lit: V[] = [];
  for (let s = 1000; s < 1500; s += 6) if (!held(s)) for (const side of [1, -1]) for (let o = 6; o < 60; o += 3) {
    const e = S.beside(0, s, side, o), b = S.beside(0, s, side, o + 5);
    if ((water(e[0], e[2]) != null) === (water(b[0], b[2]) != null)) continue;
    const land = water(e[0], e[2]) != null ? S.beside(0, s, side, o + 8) : S.beside(0, s, side, o - 2);
    if (!S.free(land[0], land[2], 4, land[1]) || S.inHeld(land[0], land[2]) || S.isTaken(land[0], land[2], 2) || lit.some((c) => Math.hypot(c[0] - land[0], c[2] - land[2]) < (S.rich ? 16 : 26))) continue;
    if (S.crowds.some((c) => c.rows.some((w) => w.points.some((q) => Math.hypot(q.x - land[0], q.z - land[2]) < 8)))) continue;
    const c = near(S, land, -0.1), sp: SpeciesId = (['foxtail-palm', 'sea-almond', 'alexandra-palm', 'bucida'] as const)[lit.length % 4], k = 0.85 + r() * 0.2;
    S.plant(sp, c, k);
    const toward = norm([e[0] - b[0], 0, e[2] - b[2]]), sgn = water(e[0], e[2]) != null ? 1 : -1;
    treeLight(S, near(S, add(c, toward, sgn * 2.2), 0), c, Math.min(14, SPECIES[sp].height * k));
    lit.push(c);
    break;
  }
}

const STEM = 0x2e3033;
const LIT = new Set(['gardenpath', 'shore', 'carousel', 'silverpath']);

function curve(a: V, b: V, c: V, n: number): V[] {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return mix(mix(a, b, t), mix(b, c, t), t); });
}

export function buildNewLights(S: Site) {
  const A = S.t.data.paths[0].anchors;
  /** Curved low bollard of the kind that lights the Gardens' paths. */
  const bollard = (path: number, s: number, sg: number, real: boolean, lux = 0.9) => {
    const b = S.beside(path, s, sg, 0.7), y = b[1], gy = Math.max(y - 4, Math.min(y, S.land(b[0], b[2])));
    const at = (o: number, h: number): V => { const p = S.beside(path, s, sg, o); return [p[0], y + h, p[2]]; };
    const g = S.g(b); g.base = gy;
    S.pathLamp(g, path, () => {
    g.use(MAT.metal, STEM, 0.4).tube([[b[0], gy - 0.3, b[2]], ...curve(at(0.7, 0.5), at(0.7, 1.15), at(0.4, 1.1), S.rich ? 6 : 3)], 0.06, S.rich ? 8 : 5);
    g.use(MAT.glow, 0xffe0bc, 2.6).lathe(at(0.42, 0.98), [[0.01, 0], [0.07, 0.04], [0.06, 0.1]], 6);
    // The source sits just above the head, so each bollard throws its own pool.
    S.lamp(at(0.3, 1.4), S.beside(path, s, sg, -2.6), 0xfff0e0, lux, 11, real);
    });
    S.take(b[0], b[2], 0.6);
  };
  /** Slim dark pole set back in the planting, with a spot aimed across the path. */
  const mast = (s: number, sg: number, real: boolean, lux = 1.0) => {
    const b = S.beside(0, s, sg, 3.2);
    if (!S.free(b[0], b[2], 2, b[1])) return;
    const gy = Math.min(b[1], S.land(b[0], b[2])), top: V = [b[0], b[1] + 8, b[2]], g = S.g(b); g.base = gy;
    S.pathLamp(g, 0, () => {
    g.use(MAT.metal, STEM, 0.4).tube([[b[0], gy - 0.3, b[2]], top], (k) => (k ? 0.06 : 0.11), 6);
    const head = S.beside(0, s, sg, 2.8, 7.9);
    g.tube([top, head], 0.04, 4);
    g.use(MAT.glow, 0xfff0e0, 3).lathe(lift(head, -0.15), [[0.01, 0], [0.14, 0.08], [0.1, 0.2]], 6);
    S.lamp(lift(head, -0.2), S.at(0, s, sg * 2), 0xfff2e6, lux, 24, real);
    });
    S.shade([b[0], gy, b[2]], 0.5);
  };
  // Extra light outside the Cloud Forest bend, which read weakly.
  for (let s = A.cf - 30, i = 0; s <= A.cf + 60; s += 15, i++) if (walled(S.t.sampleAt(0, s), 1)) bollard(0, s, 1, i % 3 === 0, 0.75);
  for (const s of [A.cf - 5, A.cf + 40]) mast(s, 1, false, 0.7);
  const firmed = (path: number, s: number, side: number) => path === 0 && side === 1 && s > A.cf - 35 && s < A.cf + 65;

  for (const p of S.t.data.paths) {
    let i = 0;
    for (let s = 8; s < p.length - 4; s += p.index ? 14 : 11, i++) {
      const q = S.t.sampleAt(p.index, s);
      if (heldOn(p, q) || held(q.mainS, 6)) continue;
      if (q.style === 'lakecross') {
        // Light from the inset fittings of the boardwalk's wheel stops.
        const sg = i % 2 ? 1 : -1;
        if (walled(q, sg)) S.lamp(S.beside(0, s, sg, -0.3, 2.2), S.beside(0, s, sg, -4.5), 0xffe2c0, 1.4, 17, i % 3 === 0, 0.6);
        continue;
      }
      if (!LIT.has(q.style) || q.overlap) continue;
      const covered = p.index === 0 && s > A.sw + PERGOLA.from.plus - 4 && s < A.w2 + PERGOLA.to.plus + 4;
      const sg = i % 2 ? 1 : -1, side = q.style === 'shore' ? -1 : walled(q, sg) ? sg : -sg;
      if (!walled(q, side)) continue;
      if (q.style === 'shore') { if (i % 2 === 0) mast(s, -1, i % 4 === 0); continue; }
      if (!firmed(p.index, s, side)) bollard(p.index, s, side, i % 6 === 0);
      if (p.index === 0 && i % 3 === 1 && !covered) mast(s + 5, -side, i % 6 === 1);
    }
  }
}

export function buildVerges(S: Site) {
  // Leave the kit's chevron boards clear.
  for (const c of S.t.data.corners) {
    if (c.turnDeg <= 40 || c.radius >= 110) continue;
    const n = Math.min(7, Math.max(2, Math.round(c.length / 18)));
    for (let j = 0; j < n; j++) { const b = S.beside(c.path, c.s0 + c.length * (0.25 + (0.6 * j) / (n - 1)), -c.dir, 1.7); S.take(b[0], b[2], 1.2); }
  }
  for (const p of S.t.data.paths) for (const side of [1, -1]) {
    for (const [kind, fn] of [['kerb', kerb], ['flush', flush], ['deck', deck]] as const) runsOf(p, side, kind, (st) => { if (len(sub(st[0].o, st[st.length - 1].o)) >= 1) fn(S, st, p.index, side); });
  }
  for (const p of S.t.data.paths) if (p.id !== 'cut') for (const side of [1, -1]) verges(S, p, side);
  lakeside(S);
}
