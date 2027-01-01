// Modelled kerbside geometry for the Fullerton stretch: jointed bevelled kerb stones, recessed inlets
// with barred grates, slab-covered drains, laid granite paving, bed edging and concrete bus-lane bays.
import { alongFullerton, isFitted } from '../kit/fullerton';
import { LAID, laidBand, sectionAt, spanBetween, stationOf, stretchSide } from '../kit/fullerton-sections';
import { clamp, hash, lerp } from '../kit/geom';
import { occupied } from '../kit/occupied';
import { SURFACE_ID } from '../kit/surfaces';
import type { Rect } from '../kit/types';
import { convex, ringBox, sampleRing, widen, type Ring } from './clip';
import { COVER_TOP, drainsOn, hasModelledKerbs, INLET_HALF, PIT_HALF, PIT_IN, PIT_OUT, type Drain } from './drains';
import { noise, optional, STRIPED } from './emit';
import type { KerbRun, Scene } from './gen';
import { KEEP_UP, raised, type Model } from './layout';
import { newAt, rankOf, stripAt, type Strip } from './net';
import { F_COVERED, F_FRONT, F_MEDIAN, F_SOFT, K_DECK, K_PAINT, topAt, type Layer, type Piece } from './pieces';
import { G_BLOB, G_EDGE, G_RING } from './grime';
import { askew, block, cellUV, cover, iron, dirOf, DOWN, Sculpt, stud, UP, type Map3, type V } from './sculpt';
import { siteSide } from './sites';
import { baseOut } from './style';
import { sideAt, WALK } from './verge';

const KERB_STONE = optional('kerbStone'), STONE = KERB_STONE >= 0 ? KERB_STONE : SURFACE_ID.kerb;
const TACTILE = optional('tactileDark', 'graniteDark');
const BAY = optional('concreteBay');
/** Width of the kerb top and how far it stands proud of the paving. */
export const KW = 0.2;
const PROUD = 0.02;
/** How far the bedding under modelled slabs is sunk. */
export const SINK = 0.03;

// ---------------------------------------------------------------- holes

export interface Hole { r: Ring; b: Rect; d: Drain }

function frame(d: Drain): Map3 { return (u, o, h) => [d.x + d.ux * u + d.ox * o, d.y + d.slope * u + h, d.z + d.uz * u + d.oz * o]; }

/** Openings to cut in the paving for the inlets near rect r. */
export function inletHoles(mod: Model, r: Rect, roads: Layer<Piece>, verges: Layer<Piece>, clear: (x: number, z: number, y: number) => boolean, sparse = false): Hole[] {
  const out: Hole[] = [];
  for (const e of mod.city.edgesIn(r, 30)) if (!sparse || isFitted(e) || rankOf(e) >= 3 || siteSide(e, 1) || siteSide(e, -1)) for (const d of drainsOn(mod, e.id, r, (x, z, y) => topAt(roads, x, z, y))) {
    if (!clear(d.x, d.z, d.y) || (sparse && !isFitted(e) && !d.fitted && d.seed > 0.5)) continue;
    if (!isFitted(e)) {
      // the whole chamber must sit in this edge's own footway
      let ok = true;
      for (const [u, o] of [[-0.7, 0.4], [0.7, 0.4], [-0.7, 1.05], [0.7, 1.05], [0, 1.0]]) {
        const x = d.x + d.ux * u + d.ox * o, z = d.z + d.uz * u + d.oz * o, p = topAt(verges, x, z, d.y);
        if (!p || p.edge !== e.id || p.f & F_MEDIAN || (p.f & F_FRONT && mod.city.buildingAt(x, z))) { ok = false; break; }
      }
      if (!ok || occupied(mod.city, d.x + d.ox * 0.55, d.z + d.oz * 0.55, 0.6)) continue;
    }
    const P = frame(d), ring: number[] = [];
    d.inline = !isFitted(e) && !!((topAt(verges, d.x + d.ox * 0.45, d.z + d.oz * 0.45, d.y)?.f ?? 0) & F_COVERED);
    const end = d.inline ? 0.75 : PIT_OUT;
    for (const [u, o] of [[-INLET_HALF, -0.05], [INLET_HALF, -0.05], [INLET_HALF, end], [-INLET_HALF, end]]) { const p = P(u, o, 0); ring.push(p[0], p[2]); }
    const c = convex(widen(ring))!;
    out.push({ r: c, b: ringBox(c), d });
  }
  return out;
}

// ---------------------------------------------------------------- kerb stones

/** Whether a kerb run is built from modelled stones. */
export const modelledKerb = (sc: Scene, r: KerbRun) => r.k.edge >= 0 && !(r.k.style & K_DECK) && hasModelledKerbs(sc.ctx.city.data.edges[r.k.edge]);

/** Profile of a kerb stone with a worn, rounded arris: [out, height above the top, ao]. */
const PROFILE: V[] = [[-0.03, -0.22, 0.5], [-0.02, -0.06, 0.85], [-0.01, -0.024, 0.95], [0.01, -0.005, 1], [0.04, 0, 1], [KW - 0.01, 0, 1], [KW, -0.05, 0.7]];
/** Smoothed normals [out, up] at each profile point. */
const ROUND: V[] = PROFILE.map((_, i) => {
  const p = PROFILE[Math.max(0, i - 1)], q = PROFILE[Math.min(PROFILE.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  return i >= 4 && i <= 5 ? [0, 1] : [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
});

/** Stretches of a kerb run left between inlet openings. */
export function kerbSpans(r: KerbRun, holes: Layer<Hole>): V[] {
  const dx = (r.bx - r.ax) / r.len, dz = (r.bz - r.az) / r.len;
  let spans: V[] = [[0, r.len]];
  for (const { d } of holes.query(r.k.b)) {
    const u = (d.x - r.ax) * dx + (d.z - r.az) * dz, o = (d.x - r.ax) * dz - (d.z - r.az) * dx;
    if (Math.abs(o) > 0.2 || u < -1 || u > r.len + 1 || Math.abs(d.y - r.ay) > 1.5) continue;
    d.painted = !!(r.k.style & K_PAINT);
    const a = u - INLET_HALF, b = u + INLET_HALF;
    spans = spans.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q - p > 0.01)));
  }
  return spans;
}

export function kerbStones(sc: Scene, r: KerbRun, spans: V[]) {
  const S = new Sculpt(sc.fine!.m), painted = !!(r.k.style & K_PAINT);
  const P: Map3 = (u, o, h) => {
    const t = u / r.len;
    return [lerp(r.ax, r.bx, t) + lerp(r.oax, r.obx, t) * o, lerp(r.ay, r.by, t) + h, lerp(r.az, r.bz, t) + lerp(r.oaz, r.obz, t) * o];
  };
  // stones follow the corridor so joints and stripes stay in step across runs
  const u0 = alongFullerton(r.ax, r.az), u1 = alongFullerton(r.bx, r.bz), rate = (u1 - u0) / r.len;
  const straight = Math.abs(rate) > 0.8, phase = straight ? u0 / rate : r.s, UNIT = 0.75;
  const top = KEEP_UP + PROUD;
  const ox = lerp(r.oax, r.obx, 0.5), oz = lerp(r.oaz, r.obz, 0.5), N = ROUND.map(([o, h]) => [ox * o, h, oz * o]);
  const sweep = (a: number, b: number, inset: number, lift: number, from = 0, to = PROFILE.length - 1, dark = 1, tilt = 0, out = 0, soil = 0) => {
    let acc = -0.02;
    for (let i = 0; i < PROFILE.length - 1; i++) {
      const [oa, ha, aa] = PROFILE[i], [ob, hb, ab] = PROFILE[i + 1], L = Math.hypot(ob - oa, hb - ha);
      if (i >= from && i < to) {
        const ka = (i < 4 ? inset : i > 5 ? -inset : 0) + out, kb = (i + 1 < 4 ? inset : i + 1 > 5 ? -inset : 0) + out;
        const ya = ha + (i ? lift - inset : 0), yb = hb + lift - inset, ta = i ? tilt : 0;
        const v0 = clamp(acc, 0, 0.4), v1 = clamp(acc + L, 0.02, 0.4), s0 = phase + a, s1 = phase + b;
        const sa = aa * dark * (i === 0 ? 1 - soil : 1), sb = ab * dark * (i === 0 ? 1 - soil * 0.6 : i === 1 ? 1 - soil * 0.25 : 1);
        S.smooth(P(a, oa + ka, top + ya - ta), P(b, oa + ka, top + ya + ta), P(b, ob + kb, top + yb + tilt), P(a, ob + kb, top + yb - tilt), N[i], N[i + 1], [v0, s0, v0, s1, v1, s1, v1, s0], [sa, sa, sb, sb]);
      }
      acc += L;
    }
  };
  const J = 0.006;
  for (const [a, b] of spans) {
    let s = a;
    while (s < b - 1e-3) {
      const k = Math.floor((phase + s) / UNIT + 1e-4);
      let e = Math.min(b, (k + 1) * UNIT - phase);
      if (b - e < 0.12) e = b;
      const h = hash(k, 17), lift = (hash(k, 23) - 0.5) * 0.009, warm = (hash(k, 24) - 0.5) * 0.05;
      if (painted) { const w = k & 1 ? 0.08 + 0.03 * h : 0.95 * (0.88 + 0.15 * h); S.use(SURFACE_ID.paintWorn, w, w * 0.99, w * 0.95); }
      else if (KERB_STONE >= 0) { const w = 0.88 + 0.22 * h; S.use(STONE, w * (1 + warm), w, w * (1 - warm)); }
      else { const w = 0.62 + 0.16 * h; S.use(STONE, w * 1.1, w, w * 0.88); }
      const ja = s > a + 1e-3 || (straight && Math.abs((phase + s) / UNIT - k) < 1e-3) ? J : 0, jb = e < b - 1e-3 ? J : 0;
      sweep(s + ja, e - jb, 0, lift, 0, PROFILE.length - 1, 1, (hash(k, 25) - 0.5) * 0.005, (hash(k, 26) - 0.5) * 0.008, 0.1 + 0.25 * hash(k, 27));
      // recessed mortar joint
      if (jb) { S.use(SURFACE_ID.concreteWeathered, 0.3); sweep(e - jb - 0.004, e + J + 0.004, 0.014, 0, 0, 5, 0.5); }
      if (ja && s === a) { S.use(SURFACE_ID.concreteWeathered, 0.3); sweep(a, a + J + 0.004, 0.014, 0, 0, 5, 0.5); }
      s = e;
    }
  }
  // concrete channel at the foot of the kerb
  S.use(SURFACE_ID.concreteWeathered, 0.42, 0.4, 0.37);
  S.q(P(0, -0.24, 0.008), P(r.len, -0.24, 0.008), P(r.len, -0.01, 0.004), P(0, -0.01, 0.004), UP, [phase, 0.5, phase + r.len, 0.5, phase + r.len, 0.75, phase, 0.75], [1, 1, 0.55, 0.55]);
  sc.grime?.quad(G_EDGE, P(0, 0, 0), P(0, -0.5, 0), P(r.len, -0.5, 0), P(r.len, 0, 0), 0.7, phase, phase + r.len, 0.3);
  S.m.ao = 1;
}

// ---------------------------------------------------------------- inlets

/** `S` takes the chamber and lintel, `G` the grate and `F` its distant stand-in. */
function inlet(S: Sculpt, G: Sculpt, F: Sculpt, d: Drain, painted: boolean, soft: boolean, lean: boolean, rich: boolean) {
  const key = Math.round(d.x * 10) * 17 + Math.round(d.z * 10), vary = (q: number) => hash(key, q);
  const P = frame(d), top = KEEP_UP + (lean ? COVER_TOP + 0.004 : PROUD), H = INLET_HALF, floor = -0.035, mouth = 0.115, back = d.inline ? 0.75 : PIT_OUT;
  const toRoad = dirOf(P, 0, -1), fwd = dirOf(P, 1, 0), bwd = dirOf(P, -1, 0), out = dirOf(P, 0, 1);
  const wall = (u0: number, o0: number, u1: number, o1: number, h0: number, h1: number, n: V, a0: number, a1: number) =>
    S.q(P(u0, o0, h0), P(u1, o1, h0), P(u1, o1, h1), P(u0, o0, h1), n, [0.3, 0.3, 1.3, 0.3, 1.3, 0.5, 0.3, 0.5], [a0, a0, a1, a1]);
  const flat = (u0: number, u1: number, o0: number, o1: number, h: number, n: V = UP, ao = 1) =>
    S.q(P(u0, o0, h), P(u1, o0, h), P(u1, o1, h), P(u0, o1, h), n, [0.4, 0.4, 1.4, 0.4, 1.4, 1.2, 0.4, 1.2], ao);
  // chamber
  S.use(SURFACE_ID.concreteWeathered, 0.16);
  flat(-H, H, -0.02, back, floor, UP, 0.25);
  wall(-H, back, H, back, floor, top, toRoad, 0.2, 0.45);
  wall(-H, -0.02, -H, back, floor, top - 0.01, fwd, 0.2, 0.45);
  wall(H, -0.02, H, back, floor, top - 0.01, bwd, 0.2, 0.45);
  // sill sloping into the chamber
  S.use(SURFACE_ID.concreteWeathered, 0.4);
  S.q(P(-H, -0.24, 0.009), P(H, -0.24, 0.009), P(H, 0.02, 0.006), P(-H, 0.02, 0.006), UP, [0.5, 0.5, 1.5, 0.5, 1.5, 0.75, 0.5, 0.75], [1, 1, 0.6, 0.6]);
  S.q(P(-H, 0.02, 0.006), P(H, 0.02, 0.006), P(H, 0.14, floor), P(-H, 0.14, floor), [out[0], 1, out[2]], undefined, [0.6, 0.6, 0.3, 0.3]);
  // precast lintel over the mouth
  const lt = 0.62 + 0.14 * vary(1), ct = d.fitted ? 2.6 : 0.58 + 0.14 * vary(1);
  // on striped kerbs the lintel takes the same weathered paint as the stones beside it
  const banded = painted && lean && STRIPED >= 0, lid = banded ? STRIPED : SURFACE_ID.paintWorn, lk = banded ? 1.3 : 1;
  if (painted) S.use(lid, lt * lk, lt * lk * 0.99, lt * lk * 0.95); else S.use(SURFACE_ID.concreteWeathered, ct, ct * 0.97, ct * 0.93);
  block(S, P, -H, H, -0.018, PIT_IN, top, mouth, 0.016, banded ? [0.04, 0.1, 0.42, 0.1] : [0.6, 0.6, 1, 0.3], true, banded);
  flat(-H, H, -0.018, PIT_IN, mouth, DOWN, 0.4);
  // galvanised bars across the mouth
  for (let i = 1; i < 6; i++) {
    const u = -H + (i * 2 * H) / 6, bend = (vary(10 + i) - 0.5) * 0.012, bt = 1.1 + 0.5 * vary(20 + i);
    G.use(SURFACE_ID.steelDark, bt * 1.05, bt, bt * 0.95).q(P(u - 0.012, 0.04, floor), P(u + 0.012, 0.04, floor), P(u + 0.012 + bend, 0.04, mouth), P(u - 0.012 + bend, 0.04, mouth), toRoad, undefined, [0.5, 0.5, 1, 1]);
  }
  // frame and grate over the chamber
  const g = top - (lean ? 0.004 : 0.012), W = 0.05, cast = soft || !!d.inline, frameSid = cast ? SURFACE_ID.concreteWeathered : SURFACE_ID.graniteDark;
  const ft = d.fitted && cast ? 2.4 : (cast ? 0.72 : 1.2) * (0.9 + 0.2 * vary(4));
  S.use(frameSid, ft, ft, ft * 0.97);
  const bev = lean && !rich ? 0 : 0.008;
  block(S, P, -H, -PIT_HALF, PIT_IN, back, top, g - 0.04, bev, cellUV(1));
  block(S, P, PIT_HALF, H, PIT_IN, back, top, g - 0.04, bev, cellUV(2));
  if (soft && !d.inline) for (const [a, b, c, e] of [[-H - 0.12, -H, KW, back + 0.12], [H, H + 0.12, KW, back + 0.12], [-H, H, back, back + 0.12]]) block(S, P, a, b, c, e, top - 0.004, top - 0.05, 0, [0.5, 0.5, 0.8, 0.3]);
  const o0 = PIT_IN, o1 = back;
  if (lean) {
    // distant stand-in closing the opening
    const q = (a: number, b: number, c: number, e: number, h: number) => F.q(P(a, c, h), P(b, c, h), P(b, e, h), P(a, e, h), UP, [0.4, 0.4, 1.4, 0.4, 1.4, 1.2, 0.4, 1.2]);
    const face = (h0: number, h1: number, o: number) => F.q(P(-H, o, h0), P(H, o, h0), P(H, o, h1), P(-H, o, h1), toRoad, [0.3, 0.3, 1.3, 0.3, 1.3, 0.5, 0.3, 0.5]);
    F.use(SURFACE_ID.concreteWeathered, 0.16); face(-0.02, mouth, 0.03);
    if (painted) F.use(lid, lt * lk, lt * lk * 0.99, lt * lk * 0.95); else F.use(SURFACE_ID.concreteWeathered, ct, ct * 0.97, ct * 0.93);
    if (banded) {
      F.q(P(-H, -0.018, mouth), P(H, -0.018, mouth), P(H, -0.018, top), P(-H, -0.018, top), toRoad, [0.1, 0.04, 0.1, 0.46, 0.15, 0.46, 0.15, 0.04]);
      F.q(P(-H, -0.018, top), P(H, -0.018, top), P(H, o0, top), P(-H, o0, top), UP, [0.1, 0.04, 0.1, 0.46, 0.2, 0.46, 0.2, 0.04]);
    } else { face(mouth, top, -0.018); q(-H, H, -0.018, o0, top); }
    F.use(frameSid, ft, ft, ft * 0.97);
    q(-H, -PIT_HALF, o0, o1, top); q(PIT_HALF, H, o0, o1, top);
  }
  F.use(SURFACE_ID.grate).q(P(-PIT_HALF, o0, g), P(PIT_HALF, o0, g), P(PIT_HALF, o1, g), P(-PIT_HALF, o1, g), UP, [0, 0, 0.9, 0, 0.9, 0.5, 0, 0.5]);
  // the casting sits a little loose in its frame
  const Q = lean ? P : askew(P, 0, (o0 + o1) / 2, key, 0.008, 0.003, 0.006), gb = lean && !rich ? 0 : 0.008;
  iron(G, 1.4, key);
  block(G, Q, -PIT_HALF, PIT_HALF, o0, o0 + W, g, g - 0.04, gb, [0, 0, 0.9, 0.05]);
  block(G, Q, -PIT_HALF, PIT_HALF, o1 - W, o1, g, g - 0.04, gb, [0, 0, 0.9, 0.05]);
  block(G, Q, -PIT_HALF, PIT_HALF, (o0 + o1) / 2 - 0.012, (o0 + o1) / 2 + 0.012, g - 0.004, g - 0.035, 0, [0, 0, 0.9, 0.03]);
  const n = lean ? 8 : 12, pitch = (2 * PIT_HALF) / n, w = lean ? 0.02 : 0.015, a = o0 + W, b = o1 - W;
  for (let i = 0; i < n; i++) {
    const u = -PIT_HALF + (i + 0.5) * pitch;
    iron(G, 1.3 + 0.4 * vary(40 + i), key);
    G.q(Q(u - w, a, g), Q(u + w, a, g), Q(u + w, b, g), Q(u - w, b, g), UP, [0, 0, 0.03, 0, 0.03, 0.4, 0, 0.4]);
    for (const k of [-1, 1]) G.q(Q(u + k * w, a, g - 0.035), Q(u + k * w, b, g - 0.035), Q(u + k * w, b, g), Q(u + k * w, a, g), k > 0 ? fwd : bwd, undefined, [0.5, 0.5, 0.9, 0.9]);
  }
}

// ---------------------------------------------------------------- paving

/** Frame along the left kerb of a strip, addressed in corridor u. */
function along(sc: Scene, st: Strip, u0: number, u1: number) {
  const mod = sc.mod, s0 = stationOf(st.e, u0), s1 = stationOf(st.e, u1), a = newAt();
  const P: Map3 = (u, o, h) => {
    stripAt(st, lerp(s0, s1, (u - u0) / (u1 - u0)), a);
    const kx = a.x + a.lx * a.h, kz = a.z + a.lz * a.h, y = mod.net.height(kx, kz, a.y), x = kx + a.lx * o, z = kz + a.lz * o;
    // follow the emitted paving exactly
    const p = topAt(sc.verges, x, z, y);
    if (!p) return [x, baseOut(mod.city, st, y, kx, kz, x, z, o) + h, z];
    let b = sampleRing(p.r, x, z, 2);
    const w = 1 - sampleRing(p.r, x, z, 6) / 2;
    if (w > 0 && mod.net.varies(p.cx, p.cz)) b = lerp(b, mod.net.height(x, z, b), w);
    return [x, b + h, z];
  };
  return { P, s: (u: number) => lerp(s0, s1, (u - u0) / (u1 - u0)) };
}

export function modelled(sc: Scene, holes: Hole[]) {
  const { ctx, mod } = sc, S = new Sculpt(sc.fine!.m), base = new Sculpt(sc.em.m), far = new Sculpt(sc.coarse!.m);
  const clear = (x: number, z: number, y: number, r = 0.5) => ctx.clear.empty || !(ctx.clear.blocked('cut', x, z, r, y, y + 0.3) || ctx.clear.blocked('edges', x, z, r, y, y + 0.3));
  for (const { d } of holes) {
    if (!ctx.owns(d.x, d.z)) continue;
    const back = topAt(sc.verges, d.x + d.ox * 1.0, d.z + d.oz * 1.0, d.y);
    if (!back) continue;
    const e = ctx.city.data.edges[d.edge], lean = !isFitted(e);
    inlet(lean ? S : base, S, far, d, lean ? !!d.painted : sectionAt(stretchSide(e)!, d.x, d.z).striped, !!(back.f & F_SOFT), lean, !!sc.grime);
    if (sc.grime) {
      // water carries silt along the gutter to the inlet, and grime gathers round the pit
      const P = frame(d), s = hash(Math.round(d.x), 91);
      sc.grime.patch(G_BLOB, P, -1.6 - s, 1.4 + s, -0.9, 0.15, 0, 0.85, 0.6);
      sc.grime.patch(G_RING, P, -0.8, 0.8, 0.12, 1.0, KEEP_UP, d.inline ? 0.35 : 0.65, 0.7);
    }
  }

  for (const e of ctx.city.edgesIn(ctx.rect, 20)) {
    const side = stretchSide(e);
    if (side !== 'east' && side !== 'west') continue;
    const v = mod.verges.get(e.id), st = v.st, sd = v.sides[0], drains = drainsOn(mod, e.id);
    const k = e.pts.length - 3, ua = alongFullerton(e.pts[0], e.pts[2]), ub = alongFullerton(e.pts[k], e.pts[k + 2]);
    const lo = Math.min(ua, ub), hi = Math.max(ua, ub);
    const { P, s: sOf } = along(sc, st, lo, hi);
    const nearDrain = (u: number, m: number) => drains.some((d) => Math.abs(alongFullerton(d.x, d.z) - u) < m);
    /** the paving at (u, o) belongs to this edge and is open */
    const open = (u: number, o: number, soft = false) => {
      const [x, y, z] = P(u, o, 0), p = topAt(sc.verges, x, z, y);
      return !!p && p.edge === e.id && !!(p.f & F_SOFT) === soft && !(p.f & F_MEDIAN) && !topAt(sc.roads, x, z, y) && clear(x, z, y, 0.3) && !(p.f & F_FRONT && ctx.city.buildingAt(x, z));
    };
    const mine = (u: number, o: number) => { const [x, , z] = P(u, o, 0); return ctx.owns(x, z); };
    const sec = (u: number) => { const [x, , z] = P(u, 0, 0); return sectionAt(side, x, z); };

    if (side === 'west') {
      // covered drain: two rows of precast slabs
      const L = 0.6;
      for (let i = Math.floor(Math.max(lo, 72) / L); i * L < Math.min(hi, 160); i++) {
        const u = (i + 0.5) * L;
        if (u < lo || u >= hi || !sec(u).slabs || !mine(u, 0.5) || !open(u, 0.5)) continue;
        const stop = u > 136 && u < 160;
        for (let r = 0; r < 2; r++) {
          const o0 = KW + 0.01 + r * 0.345, o1 = o0 + 0.335, key = i * 2 + r, h = hash(key, 31);
          if (nearDrain(u, INLET_HALF + L / 2 - 0.05)) continue;
          if (stop) S.use(r ? TACTILE : SURFACE_ID.graniteDark, 1.0 + 0.2 * h);
          else S.use(SURFACE_ID.graniteDark, 1.3 + 0.3 * h);
          const y = KEEP_UP + 0.004 + (hash(key, 32) - 0.5) * 0.006;
          block(S, P, u - L / 2 + 0.008, u + L / 2 - 0.008, o0, o1, y, KEEP_UP - SINK, 0.012, cellUV(key), false);
          if (!stop) {
            // lifting holes
            S.use(SURFACE_ID.rubber, 0.6);
            for (const q of [-0.15, 0.15]) { const c = (o0 + o1) / 2; S.q(P(u + q - 0.018, c - 0.018, y + 0.002), P(u + q + 0.018, c - 0.018, y + 0.002), P(u + q + 0.018, c + 0.018, y + 0.002), P(u + q - 0.018, c + 0.018, y + 0.002), UP, undefined, 0.5); }
          }
        }
        // fill beside the inlets
        for (const d of drains) {
          const du = alongFullerton(d.x, d.z);
          if (Math.abs(du - u) >= INLET_HALF + L / 2 - 0.05) continue;
          const a = u - L / 2 + 0.008, b = u + L / 2 - 0.008, gap = du > u ? [a, du - INLET_HALF] : [du + INLET_HALF, b];
          S.use(SURFACE_ID.graniteDark, stop ? 1.1 : 1.45);
          if (gap[1] - gap[0] > 0.04) block(S, P, gap[0], gap[1], KW + 0.01, 0.89, KEEP_UP + 0.004, KEEP_UP - SINK, 0.008, cellUV(i), false);
        }
      }
      // laid granite: fields of 0.6 m tan slabs framed by grey bands every 7.2 m
      const R = 0.6, rows = Math.round((LAID - 0.9) / R);
      for (let r = 0; r < rows; r++) {
        const o0 = 0.9 + r * R, off = 0;
        for (let i = Math.floor((Math.max(lo, 72) - off) / L); i * L + off < Math.min(hi, 160); i++) {
          const a0 = Math.max(72, i * L + off), a1 = Math.min(160, (i + 1) * L + off), u = (a0 + a1) / 2;
          if (a1 - a0 < 0.1 || u < lo || u >= hi || !sec(u).slabs || !mine(u, o0) || !open(u, o0 + 0.15)) continue;
          const key = i * 31 + r, band = r === 0 || i % 12 === 0, t = worn(u, o0 + R / 2, 2.7, key, 42), warm = (hash(key, 44) - 0.5) * 0.07;
          if (band) S.use(SURFACE_ID.graniteDark, 1.4 * t);
          else S.use(SURFACE_ID.graniteBuff, t * (1 + warm), t, t * (1 - warm));
          const y = KEEP_UP + 0.003 + (hash(key, 43) - 0.5) * 0.004;
          block(S, P, a0 + 0.005, a1 - 0.005, o0 + 0.005, o0 + R - 0.005, y, KEEP_UP - SINK, 0.008, cellUV(key), false);
        }
      }
      // closing course along the outer edge of the laid paving
      for (let u = Math.ceil(Math.max(lo, 72) / 1.2) * 1.2; u < Math.min(hi, 160); u += 1.2) {
        if (!sec(u).slabs || !mine(u, LAID) || !open(u, LAID + 0.15)) continue;
        S.use(SURFACE_ID.graniteDark, 1.4);
        block(S, P, u - 0.595, u + 0.595, LAID, LAID + 0.3, KEEP_UP + 0.006, KEEP_UP - SINK, 0.01, cellUV(Math.round(u)), false);
      }
      // concrete bays in the bus lane
      busBays(base, sc, st, 100, 156);
    }

    if (side === 'east') {
      // large grey slabs along the One Fullerton footway, with a run of access covers
      const L = 0.9, R = 0.45;
      for (let r = 0; r < 4; r++) for (let i = Math.floor(Math.max(lo, 90) / L) - 1; i * L < Math.min(hi, 140); i++) {
        const u = (i + 0.5 + (r & 1) * 0.5) * L;
        if (u < lo || u >= hi) continue;
        const b = laidBand(side, sec(u));
        if (!b) continue;
        const o0 = b[0] + 0.05 + r * R, key = i * 17 + r;
        if (!mine(u, o0) || !open(u, o0 + R / 2)) continue;
        const a0 = Math.max(90, u - L / 2 + 0.006), a1 = Math.min(140, u + L / 2 - 0.006);
        if (a1 - a0 < 0.1) continue;
        const t = worn(u, (r + 0.5) * R, 1.1, key, 71);
        S.use(r === 0 ? SURFACE_ID.graniteDark : SURFACE_ID.graniteBuff, r === 0 ? 1.6 * t : t * 0.65, r === 0 ? 1.6 * t : t * 0.91, r === 0 ? 1.6 * t : t * 1.43);
        block(S, P, a0, a1, o0 + 0.006, o0 + R - 0.006, KEEP_UP + 0.003 + (hash(key, 72) - 0.5) * 0.004, KEEP_UP - SINK, 0.01, cellUV(key), false);
      }
      for (const u of [97, 108, 117, 126]) {
        if (u < lo || u >= hi || !mine(u, 5) || !open(u, 5)) continue;
        cover(S, (a, b, h) => P(u + a * 1.4, 5.2 + b, h), KEEP_UP + 0.004, 0.36);
      }
    }

    // edging between planted beds and paving, and across the ends of beds
    for (let u = Math.ceil(lo); u < hi; u += 1) {
      const c = sideAt(sd, sOf(u)), q = sec(u);
      if (c.kind !== WALK || c.g <= 0 || !q.bed || !mine(u, q.bed) || !open(u, q.bed - 0.2, true) || !open(u, q.bed + 0.2)) continue;
      const h = hash(Math.round(u), side === 'east' ? 51 : 52);
      const t = 0.76 + 0.2 * h;
      S.use(SURFACE_ID.concreteWeathered, t * 1.01, t, t * 0.97);
      block(S, P, u - 0.495, u + 0.495, q.bed - 0.1, q.bed + 0.03, KEEP_UP + 0.05 + (h - 0.5) * 0.01, KEEP_UP - 0.02, 0.015, [0.5 + h, 0.5, 1, 0.13]);
      sc.grime?.quad(G_EDGE, P(u - 0.5, q.bed + 0.03, KEEP_UP), P(u - 0.5, q.bed + 0.4, KEEP_UP), P(u + 0.5, q.bed + 0.4, KEEP_UP), P(u + 0.5, q.bed + 0.03, KEEP_UP), 0.45, u, u + 1, 0.8);
    }
    for (const u of side === 'east' ? [74, 90, 140, 186, 219, 228] : [160, 210]) {
      if (u <= lo + 0.5 || u >= hi - 0.5 || !mine(u, 1)) continue;
      const A = sec(u - 1), B = sec(u + 1), bed = Math.max(A.bed, B.bed);
      if (!bed || (A.bed && B.bed) || !open(u + (A.bed ? -1 : 1), 1, true)) continue;
      for (let o = KW; o < bed - 0.1; o += 0.8) {
        S.use(SURFACE_ID.concreteWeathered, 0.78 + 0.14 * hash(Math.round(o * 10), u));
        block(S, P, u - 0.07, u + 0.07, o + 0.005, Math.min(bed, o + 0.8) - 0.005, KEEP_UP + 0.05, KEEP_UP - 0.02, 0.015, [0.5, 0.5, 0.8, 0.14]);
      }
    }

    // access covers in the paving
    for (let u = Math.ceil(lo / 23) * 23 + (side === 'east' ? 5 : 11); u < hi - 1; u += 23) {
      if (side === 'east' && u > 90 && u < 140) continue;
      const q = sec(u), o = q.bed ? q.bed + 1.3 : 2.4 + hash(u, 61) * 1.5;
      const [x, y, z] = P(u, o, 0);
      if (!ctx.owns(x, z) || !open(u, o) || !open(u, o + 0.5) || mod.lift(x, z, y) < 1) continue;
      cover(S, (a, b, h) => P(u + a, o + b, h), KEEP_UP + 0.004);
    }
  }
  // raised studs on the tactile paving at crossings
  for (const d of sc.drops) {
    if (!d.tactile || d.edge < 0 || !stretchSide(ctx.city.data.edges[d.edge])) continue;
    S.use(SURFACE_ID.tactile, 0.95, 1.0, 1.9);
    for (const sg of [1, -1]) {
      const k = sg > 0 ? d.kl : d.kr;
      for (let u = -d.half + 0.06; u < d.half - 0.03; u += 0.1) for (let o = 0.35; o < 0.88; o += 0.1) {
        const l = sg * (k + o), x = d.x + d.dx * u + d.dz * l, z = d.z + d.dz * u - d.dx * l;
        if (!ctx.owns(x, z)) continue;
        const p = topAt(sc.verges, x, z, d.y);
        if (!p || topAt(sc.roads, x, z, d.y) || !clear(x, z, d.y, 0.1)) continue;
        let b = sampleRing(p.r, x, z, 2);
        const w = 1 - sampleRing(p.r, x, z, 6) / 2;
        if (w > 0 && mod.net.varies(p.cx, p.cz)) b = lerp(b, mod.net.height(x, z, b), w);
        const y = b + raised(mod.lift(x, z, b));
        stud(S.m, x, y, z, d.dx * 0.022, d.dz * 0.022, d.dz * 0.022, -d.dx * 0.022, 0.01);
      }
    }
  }
  sc.em.m.ao = S.m.ao = far.m.ao = 1;
}

/** Tone of one paving slab: each differs a little, and feet soil a wandering line about `line` metres out. */
function worn(u: number, o: number, line: number, key: number, seed: number) {
  const d = o - line - (noise(u / 14, seed, 5) - 0.5) * 1.2, walk = Math.exp(-(d * d) / 0.5) * (0.5 + noise(u / 8, seed, 6));
  return 0.93 + 0.17 * hash(key, seed) - 0.11 * walk;
}

/** Cast concrete bays under the bus lane, with sealed joints. */
function busBays(S: Sculpt, sc: Scene, st: Strip, u0: number, u1: number) {
  const e = st.e, sp = spanBetween(e, u0, u1);
  if (!sp) return;
  const a = newAt(), inner = e.split + (e.fwd.length - 1) * e.laneWidth + 0.45;
  const P = (s: number, l: number, h: number) => {
    stripAt(st, s, a);
    const lat = Math.min(l, a.h - 0.22), x = a.x + a.lx * lat, z = a.z + a.lz * lat, p = topAt(sc.roads, x, z, a.y);
    return [x, (p ? sampleRing(p.r, x, z, 2) : a.y) + h, z];
  };
  const n = Math.max(1, Math.round((sp[1] - sp[0]) / 4.5)), L = (sp[1] - sp[0]) / n, W = e.width / 2 - 0.22 - inner;
  const strip = (s0: number, s1: number, l0: number, l1: number, h: number) => S.q(P(s0, l0, h), P(s1, l0, h), P(s1, l1, h), P(s0, l1, h), UP, [s0, l0, s1, l0, s1, l1, s0, l1]);
  const J = 0.012, SEAL = 0.03;
  for (let i = 0; i < n; i++) {
    const s0 = sp[0] + i * L, s1 = s0 + L, c = P(s0 + L / 2, inner + W / 2, 0);
    if (!sc.ctx.owns(c[0], c[2])) continue;
    if (!sc.ctx.clear.empty && sc.ctx.clear.blocked('cut', c[0], c[2], 3, c[1], c[1] + 0.2)) continue;
    // one even slab per bay, lifted clear of the asphalt so its edge stays crisp
    S.use(BAY, 0.93 + 0.12 * hash(i, e.id));
    strip(s0 + J, s1 - J, inner, inner + W, 0.014);
    // straight transverse joints and a sealed edge against the asphalt
    S.use(SURFACE_ID.rubber, 0.7);
    strip(s1 - J, s1 + J, inner - SEAL, inner + W, 0.013);
    if (i === 0) strip(s0 - J, s0 + J, inner - SEAL, inner + W, 0.013);
    strip(s0 + J, s1 - J, inner - SEAL, inner, 0.013);
  }
}
