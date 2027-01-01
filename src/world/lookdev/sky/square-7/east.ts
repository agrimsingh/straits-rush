// East wing of Marina Square, laid out from the street photos on Raffles Avenue: a low white car-park deck
// with a finned mouth on the west half, and on the corner toward the start line the full-height white block
// with deep framed bays, a curved balcony, an upturned canopy and open zigzag stairs.
import { clipRing, pointInPoly } from '../../../buildings/core/geom';
import { ALL, B, F, L, R, T, at, edges, frame, slice, xz, type Frame, type LightFn, type Mesh, type V2, type V3 } from './mesh';
import { COOL, NEUTRAL, WARM, glass, glow, hedge, sign } from './parts';
import { C, G, K, SIGN, TENANTS, type Shape } from './plan';
import { EAST } from './site';

const STOREY = 4.3, GROUND = 4.5;
const white = (m: Mesh, k = 0.12, ao = 1) => m.use(K.render, C.white, 0, 0, 0, ao).light(glow(NEUTRAL, k));

/** Frontage of the low deck: an opening under a row of deep fins, closed by a short solid end. */
function deckFront(m: Mesh, f: Frame, H: number, a: number, b: number) {
  const mouth = H - 2.7, finTop = H - 1.3;
  white(m).rect(f, 0, -1.5, a, H); white(m).rect(f, b, -1.5, f.len, H); white(m).rect(f, a, finTop, b, H);
  const d = m.lod === 2 ? 0.05 : -3;
  m.light(0).panel(f, K.park, C.dark, a, 0, b, mouth, d);
  if (d < 0) {
    m.use(K.soffit, C.soffit, 3, 1).light(glow(COOL, 0.3)).reveal(f, a, 0, b, mouth, d, 0, B);
    m.use(K.floor, C.floor).light(glow(COOL, 0.45)).reveal(f, a, 0.03, b, mouth, d, 0, T);
    m.use(K.render, C.whiteDim).light(glow(COOL, 0.35)).reveal(f, a, 0, b, mouth, d, 0, L | R);
    m.light(0).panel(f, K.louvre, '#6a6c6e', a, mouth, b, finTop, -1.0, 0.12);
    m.use(K.render, C.whiteDim).light(glow(COOL, 0.3)).reveal(f, a, mouth, b, finTop, -1.0, 0, L | R | B | T);
    const n = Math.round((b - a) / (m.near ? 2.1 : 3));
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a - 0.4) * i) / n;
      m.use(K.render, C.white).light(glow(COOL, 0.25)).box(f, s, mouth, -1.0, s + 0.4, finTop, 0.05, F | L | R | B);
    }
    for (let s = a + 8; s < b - 4; s += 8) m.use(K.render, C.white).light(glow(COOL, 0.4)).box(f, s - 0.35, 0, -1.2, s + 0.35, mouth, -0.5, 15);
  } else m.use(K.render, C.whiteDim).rect(f, a, mouth, b, finTop, 0.05);
  m.light(0);
  sign(m, f, SIGN.park, 1, (a + b) / 2, mouth - 1.0, 11, 0.95, d < 0 ? -1.4 : 0.1);
  if (m.lod < 2) for (let i = 0; i < 3; i++) m.panel(f, K.louvre, C.louvre, b + 1 + i * 2.2, mouth + 0.2, b + 2.6 + i * 2.2, mouth + 1.0, 0.04);
  hedge(m, f, 0.5, f.len - 0.5, H, -2.2, -0.3, 1.0);
}

/** Open stair tower: stacked flights rising between rounded landings, each landing lit from its soffit. */
function stair(m: Mesh, f: Frame, c: number, y0: number, y1: number) {
  const w = 3.2, D = 3.0, fl = 3.4, n = Math.max(2, Math.floor((y1 - y0) / fl)), land = 2.0, th = 1.2, rise = 1.7;
  if (m.lod === 2) { white(m).box(f, c - w, y0, 0, c + w, y0 + n * fl, D, F | L | R | T); m.light(0); return; }
  const landing = (x: number, y: number) => {
    const p = at(f, x, 0, D - 1.0);
    white(m, 0.3).box(f, x - 1.0, y, 0, x + 1.0, y + th, D - 1.0, L | R | T | B);
    if (m.near) {
      m.cyl(p[0], p[2], 1.0, y, y + th, 12, 0, 0, true);
      m.use(K.soffit, C.soffit, 2, 1, 1).light(glow(WARM, 0.5));
      m.cap(Array.from({ length: 10 }, (_, k): V2 => [p[0] + Math.cos(k * 0.6283) * 0.98, p[2] + Math.sin(k * 0.6283) * 0.98]), y - 0.01, true);
      m.light(0).use(K.lamp, [1.2, 0.95, 0.65], 1.2).box(f, x - 0.14, y - 0.08, D - 0.94, x + 0.14, y - 0.02, D - 0.66, B | F | L | R);
    } else m.box(f, x - 1.0, y, 0, x + 1.0, y + th, D, F | L | R | T | B);
  };
  const xl = c - w + 1.0, xr = c + w - 1.0, a = c - w + land, b = c + w - land;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * fl;
    m.use(K.render, '#c2beb6', 0, 0, 0, 0.85).light((p) => glow(WARM, p[1] > y + 1 ? 0.7 : 0.3)).rect(f, c - w, y, c + w, y + fl, 0.05);
    landing(xl, y); landing(xr, y + rise);
    white(m, 0.32).ramp(f, a - 0.5, y, b + 0.5, y + rise, th, D - 0.9, D - 0.2);
    if (m.near) {
      m.use(K.soffit, C.soffit, 2, 0.8, 1).light(glow(WARM, 0.4)).face([at(f, a - 0.5, y - 0.02, D - 0.9), at(f, b + 0.5, y + rise - 0.02, D - 0.9), at(f, b + 0.5, y + rise - 0.02, D - 0.2), at(f, a - 0.5, y - 0.02, D - 0.2)], [0, -1, 0]);
      m.light(0).panel(f, K.door, '#7a7c7c', xr - 0.6, y + rise + 0.3, xr + 0.6, y + rise + 2.4, 0.08);
    }
    white(m, 0.16, 0.8).ramp(f, a - 0.5, y + fl, b + 0.5, y + rise, th * 0.8, 0.2, 1.1);
  }
  landing(xl, y0 + n * fl);
  m.light(0);
}

/** Uplight on the piers, strongest at their feet. */
const up = (y0: number): LightFn => (p) => glow(NEUTRAL, 0.1 + 0.32 * Math.max(0, 1 - (p[1] - y0) / 12));

/** Deep white frame around recessed bays; `bays` gives their relative widths. `runs` marks lit bays per storey. */
function framed(m: Mesh, f: Frame, s0: number, s1: number, y0: number, y1: number, seed: number, bays: number[], runs: string[] = ['1101', '0110', '1001'], D = 1.4) {
  const rows = Math.max(1, Math.round((y1 - y0) / STOREY)), h = (y1 - y0) / rows;
  const k = (s1 - s0) / bays.reduce((a, b) => a + b, 0);
  if (m.lod > 0) {
    m.use(K.grid, C.white, (s1 - s0) / bays.length, h, 0).light(glow(NEUTRAL, 0.14)).rect(f, s0, y0, s1, y1, 0.05, [0, 0, s1 - s0, y1 - y0]);
    m.light(0); return;
  }
  const pier = 0.45, sill = 1.0, head = 0.75;
  let a = s0;
  bays.forEach((p, i) => {
    const b = a + p * k, l = a + pier, r = b - pier;
    for (let j = 0; j < rows; j++) {
      const y = y0 + j * h, run = runs[j % runs.length], on = run[i % run.length] === '1';
      const lo = y + sill, hi = y + h - head;
      m.light(0); glass(m, f, G.window, l, lo, r, hi, 0.05, seed + i * 7 + j * 13, on ? 2 : 1);
      // spandrel in two courses with a shadow groove between
      m.use(K.render, C.white).light((q) => glow(NEUTRAL, q[1] > y + 0.1 ? 0.2 : 0.1)).box(f, l, y, 0, r, lo - 0.3, D - 0.2, F | T);
      m.use(K.render, '#8c8a86', 0, 0, 0, 0.6).light(glow(NEUTRAL, 0.05)).rect(f, l, lo - 0.3, r, lo - 0.12, D - 0.4);
      white(m, 0.17).box(f, l, lo - 0.12, 0, r, lo, D - 0.2, F | T | B);
      white(m, 0.1).box(f, l, hi, 0, r, y + h, D - 0.2, F | T);
      // light from the room spills over the reveal
      const spill: LightFn = (q) => { const o = (q[0] - f.o[0]) * f.n[0] + (q[2] - f.o[1]) * f.n[1]; return glow(WARM, on ? 0.75 - 0.4 * (o / D) : 0.06); };
      m.use(K.render, C.white, 0, 0, 0, 0.9).light(spill).reveal(f, l, lo, r, hi, 0.05, D - 0.2, L | R | T);
      m.use(K.soffit, C.soffit, 2.0, on ? 0.9 : 0.15).light(spill).reveal(f, l, lo, r, hi, 0.05, D - 0.2, B);
      // balustrade rails across the opening
      m.use(K.metal, '#a8aaa8', 0.4, 1).light(glow(WARM, on ? 0.3 : 0.08));
      for (const t of [0.22, 0.42, 0.62]) m.rect(f, l, lo + t, r, lo + t + 0.05, D - 0.35);
    }
    m.use(K.render, C.white).light(up(y0)).box(f, a - (i ? pier : 0), y0, 0, a + pier, y1, D, F | L | R | T);
    a = b;
  });
  m.use(K.render, C.white).light(up(y0)).box(f, s1 - pier, y0, 0, s1, y1, D, F | L | R | T);
  m.light(0);
}

/** Ground storey: recessed glazing between white piers under a lit soffit. `mix` gives l(obby) or s(hop) per bay. */
function arcade(m: Mesh, f: Frame, s0: number, s1: number, seed: number, mix = 'lss', pitch = 7, depth = 2.6) {
  const len = s1 - s0, n = Math.max(1, Math.round(len / pitch)), w = len / n, d = m.lod === 2 ? 0.05 : -depth, y = GROUND - 0.3;
  m.light(0);
  for (let i = 0; i < n; i++) {
    const shop = mix[i % mix.length] === 's';
    glass(m, f, shop ? G.shop : G.lobby, s0 + i * w, 0, s0 + (i + 1) * w, shop ? y - 0.7 : y, d, seed + i * 3, 2);
    if (shop) {
      m.use(K.metal, C.dark).rect(f, s0 + i * w, y - 0.7, s0 + (i + 1) * w, y, d);
      if (m.lod < 2) sign(m, f, SIGN.tenants + ((i * 3 + seed) % TENANTS.length), 3, s0 + (i + 0.5) * w, y - 0.65, Math.min(w * 0.7, 5.5), 0.6, d + 0.04);
    }
  }
  if (d < 0) {
    m.use(K.soffit, C.soffit, 2.6, 0.8).light(glow(WARM, 0.25)).reveal(f, s0, 0, s1, y, d, 0, B);
    m.use(K.floor, C.floor).light((p) => { const o = -((p[0] - f.o[0]) * f.n[0] + (p[2] - f.o[1]) * f.n[1]) / -d; return glow(WARM, 0.2 + 0.5 * o); }).reveal(f, s0, 0.03, s1, y, d, 0, T);
    m.use(K.render, '#6e6a64').light(glow(WARM, 0.3)).reveal(f, s0, 0, s1, y, d, 0, L | R);
    for (let i = 0; i <= n; i++) {
      const s = Math.min(Math.max(s0 + i * w, s0 + 0.45), s1 - 0.45);
      m.use(K.render, C.white).light((p) => glow(WARM, 0.15 + 0.3 * Math.max(p[1], 0) / GROUND)).box(f, s - 0.45, -1, -0.8, s + 0.45, y, 0.3, 15);
    }
  }
  white(m, 0.2).box(f, s0, y, 0, s1, GROUND + 0.3, m.lod === 2 ? 0.1 : 1.2, F | T | L | R);
  if (m.lod < 2) m.use(K.soffit, C.soffit, 2.6, 0.7).light(glow(WARM, 0.2)).box(f, s0, y, 0, s1, GROUND + 0.3, 1.2, B);
  m.light(0);
}

/** Plan outline of a balcony with rounded ends, in (s, d). */
function bow(c: number, hw: number, depth: number, n: number): V2[] {
  const r = Math.min(depth * 0.9, hw * 0.8), out: V2[] = [[c - hw, 0]];
  for (let i = 0; i <= n; i++) { const a = Math.PI - (i / n) * Math.PI * 0.5; out.push([c - hw + r + Math.cos(a) * r, depth - r + Math.sin(a) * r]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI * 0.5 - (i / n) * Math.PI * 0.5; out.push([c + hw - r + Math.cos(a) * r, depth - r + Math.sin(a) * r]); }
  out.push([c + hw, 0]);
  return out;
}

/** Curved balcony with a stepped underside and downlights. */
function balcony(m: Mesh, f: Frame, c: number, hw: number, depth: number, y: number) {
  const n = m.near ? 6 : 2;
  const world = (o: V2[]) => o.map(([s, d]) => xz(at(f, s, 0, d)));
  const slab = (o: V2[], y0: number, y1: number, k: number, under: boolean, deck = false) => {
    const ring = world(o);
    for (let i = 0; i < ring.length - 1; i++) { const e = frame(ring[i], ring[i + 1]); white(m, k).rect(e, 0, y0, e.len, y1); }
    if (deck) m.use(K.floor, C.floor).light(glow(WARM, 0.35)).cap(ring, y1);
    if (under) m.use(K.soffit, C.soffit, 1.7, 1.1).light(glow(WARM, 0.4)).cap(ring, y0, true);
    else white(m, k * 1.3, 0.8).cap(ring, y0, true);
  };
  slab(bow(c, hw, depth, n), y, y + 1.3, 0.28, m.lod === 2, true);
  if (m.lod < 2) {
    slab(bow(c, hw - 0.35, depth - 0.35, n), y - 0.35, y, 0.36, !m.near);
    if (m.near) slab(bow(c, hw - 0.7, depth - 0.7, n), y - 0.65, y - 0.35, 0.45, true);
  }
  if (m.near) {
    const r = world(bow(c, hw - 0.15, depth - 0.15, n));
    m.use(K.metal, '#b8b8b4', 0.4, 1).light(glow(WARM, 0.4));
    for (let i = 0; i < r.length - 1; i++) {
      const e = frame(r[i], r[i + 1]);
      for (const h of [0.3, 0.65]) m.box(e, 0, y + 1.3 + h, -0.04, e.len, y + 1.38 + h, 0, F | 2);
      m.box(e, 0, y + 1.3, -0.05, Math.min(0.06, e.len), y + 2.1, 0, F | 2 | L);
    }
  }
  m.light(0);
}

/** Cantilevered concrete canopy whose tip sweeps upward. */
function swoop(m: Mesh, f: Frame, s0: number, s1: number, reach: number, y: number) {
  const n = m.near ? 10 : 4, rise = 2.0;
  const lo = (t: number) => y + rise * t ** 2.6;
  const hi = (t: number) => y + 1.5 + (rise - 1.15) * t ** 2.2;
  const P = (s: number, t: number, up: boolean) => at(f, s, up ? hi(t) : lo(t), t * reach);
  const out: V3 = [f.n[0], 0, f.n[1]], side: V3 = [f.t[0], 0, f.t[1]];
  const T_ = (q: V3) => Math.min(1, Math.max(0, ((q[0] - f.o[0]) * f.n[0] + (q[2] - f.o[1]) * f.n[1]) / reach));
  // light bounced up from the balcony fades toward the tip
  const bounce: LightFn = (q) => glow(WARM, 0.1 + 0.55 * (1 - T_(q)) ** 1.6);
  const flank: LightFn = (q) => glow(NEUTRAL, 0.42 - 0.2 * T_(q));
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n;
    white(m, 0.12).face([P(s0, a, true), P(s1, a, true), P(s1, b, true), P(s0, b, true)], [0, 1, 0]);
    m.use(K.soffit, C.soffit, 3, 0.3, 1).light(bounce).face([P(s0, a, false), P(s1, a, false), P(s1, b, false), P(s0, b, false)], [out[0] * 0.3, -1, out[2] * 0.3], [s0, a * reach, s1, b * reach]);
    m.use(K.render, C.white).light(flank);
    m.face([P(s0, a, false), P(s0, b, false), P(s0, b, true), P(s0, a, true)], [-side[0], 0, -side[2]]);
    m.face([P(s1, a, false), P(s1, b, false), P(s1, b, true), P(s1, a, true)], side);
  }
  white(m, 0.25).face([P(s0, 1, false), P(s1, 1, false), P(s1, 1, true), P(s0, 1, true)], out);
  if (m.near) for (const t of [0.2, 0.45]) for (let i = 0; i < 4; i++) {
    const s = s0 + ((i + 0.5) / 4) * (s1 - s0);
    m.light(0).use(K.lamp, [1.2, 0.95, 0.65], 1.1).box(f, s - 0.1, lo(t) - 0.08, t * reach - 0.1, s + 0.1, lo(t), t * reach + 0.1, B | F | L | R);
  }
  m.light(0);
}

/** White vent cylinder with a slanted top. */
function vent(m: Mesh, p: V3, r: number, h: number, lean: number) {
  const n = m.near ? 16 : 8;
  white(m, 0.2).cyl(p[0], p[2], r, p[1] - 0.5, p[1] + h, n, r * 1.1, lean, false);
  m.use(K.louvre, '#55585a', 4, 4, 0).light(0);
  for (let i = 0; i < n; i++) {
    const P = (k: number): V3 => { const a = (k / n) * Math.PI * 2; return [p[0] + Math.cos(a) * r * 0.97, p[1] + h - r * 1.1 * (0.5 + 0.5 * Math.cos(a - lean)) - 0.05, p[2] - Math.sin(a) * r * 0.97]; };
    m.tri([p[0], p[1] + h - r * 0.55 - 0.05, p[2]], P(i), P(i + 1), [0, 1, 0]);
  }
}

/** Wall of the block, washed from below. */
function wall(m: Mesh, f: Frame, y0: number, y1: number, cones = 0) {
  const wash: LightFn = (p) => glow(NEUTRAL, 0.06 + 0.16 * Math.exp(-Math.max(p[1] - y0, 0) / 6));
  const n = m.near ? 4 : 1, h = (y1 - y0) / n;
  const pitch = cones ? f.len / Math.max(1, Math.round(f.len / cones)) : 0;
  for (let i = 0; i < n; i++) m.use(K.render, C.white, pitch, y0 + 0.3, 2).light(wash).rect(f, 0, y0 + i * h, f.len, y0 + (i + 1) * h);
  m.light(0);
}

export function eastWing(m: Mesh, S: Shape) {
  m.zone = 1;
  const H = S.deck, top = S.block, crown = top - 1.6;
  const P = (f: Frame, s: number, d: number) => xz(at(f, s, 0, d));
  // ring[2]→ring[3] is the long front toward Raffles Avenue; ring[4]→ring[5] faces east.
  // Street photos show the car-park front opening toward the approach, so its west end swings out.
  const E = EAST.ring, mapped = frame(E[2], E[3]);
  const ring: V2[] = [E[0], P(mapped, -1, S.swing), P(mapped, 0, S.swing), E[3], E[4], E[5], E[6]];
  const front = frame(ring[2], ring[3]), east = frame(ring[4], ring[5]), rear = frame(ring[5], ring[6]);
  const west = frame(ring[0], ring[1]), jog = frame(ring[1], ring[2]), hot = frame(ring[6], ring[0]);

  // Low car-park deck on the west half.
  const cut = S.cut, inset = 2.5;
  deckFront(m, slice(front, 0, cut), H, 2, cut - 8);
  white(m).rect(west, 0, -1.5, west.len, H); white(m).rect(jog, 0, -1.5, jog.len, H);
  m.light(0); glass(m, west, G.lobby, 3, 0, west.len - 3, 3.8, 0.05, 4);
  if (m.lod < 2) { white(m, 0.15).box(west, 1, 4.2, 0, west.len - 3, 4.9, 3, F | L | R | T); m.use(K.soffit, C.soffit, 3, 1).box(west, 1, 4.2, 0, west.len - 3, 4.9, 3, B); }
  const o = P(front, cut, 0);
  const low = clipRing(ring, o[0], o[1], -front.t[0], -front.t[1]) as V2[];
  for (const f of edges(low)) if (f.n[1] < 0.3 && f.n[0] < 0.5) white(m).rect(f, 0, -1.5, f.len, H);
  m.light(0).use(K.roof, '#5f5d5a').cap(low, H);

  // Terrace against the hotel, level with its podium.
  const T0 = 10.2, tw = 12, t0 = P(hot, 0, -tw);
  const terr = clipRing(ring, t0[0], t0[1], hot.n[0], hot.n[1]) as V2[];
  for (const f of edges(terr)) wall(m, f, H - 0.2, T0);
  m.use(K.leaf, C.leaf).cap(terr, T0);

  // The tall block. Its entrance bay turns a little off the front, so the canopy shows its swept profile to the approach.
  const ang = (S.turn * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const tt: V2 = [front.t[0] * ca - front.n[0] * sa, front.t[1] * ca - front.n[1] * sa];
  const bay = 13, c0 = P(front, front.len - S.chamfer, -inset), c1: V2 = [c0[0] + tt[0] * bay, c0[1] + tt[1] * bay];
  const c2 = P(east, S.chamfer * 0.9, -inset);
  // where the back face meets the terrace edge
  const q0 = P(front, 0, -S.setback), gap = (q0[0] - t0[0]) * hot.n[0] + (q0[1] - t0[1]) * hot.n[1];
  const along = Math.min(cut - 6, -(gap + 0.5) / (front.t[0] * hot.n[0] + front.t[1] * hot.n[1]));
  const blk: V2[] = [P(front, along, -S.setback), P(front, cut, -S.setback), P(front, cut, S.fore - inset), c0, c1, c2, P(east, east.len - 8, -inset), P(rear, rear.len - tw - 0.5, -6)];
  const faces = blk.map((q, i) => frame(q, blk[(i + 1) % blk.length]));
  const [fBack, fStep, fFore, fBay, fCorner, fEast, fRear, fSide] = faces;

  // Behind the deck: plain wall with two stairs.
  wall(m, fBack, H, top, 8);
  if (fBack.len > 20) stair(m, fBack, fBack.len - 5, H, top);
  if (fBack.len > 9) stair(m, fBack, 6, H, top);
  wall(m, fStep, H, top);
  white(m).rect(fStep, 0, -1.5, fStep.len, H);

  const nb = (len: number) => { const n = Math.max(1, Math.round(len / 5.5)); return Array.from({ length: n }, (_, i) => (i % 3 === 2 ? 1.5 : 1)); };
  if (fFore.len > 14) {
    // the zigzag stair stands where the framed bays begin
    wall(m, fFore, GROUND - 0.3, top); white(m).rect(fFore, 0, -1.5, 8, GROUND);
    stair(m, fFore, 4, 0, top);
    arcade(m, fFore, 8, fFore.len, 5, 'lsl', 5.5, 1.2);
    framed(m, fFore, 8, fFore.len, GROUND + 0.3, crown, 3, [1, 1, 1.7], ['011', '110', '101'], 0.9);
  } else if (fFore.len > 4) {
    arcade(m, fFore, 0, fFore.len, 5, 'll');
    wall(m, fFore, GROUND - 0.3, top);
    framed(m, fFore, 0, fFore.len, GROUND + 0.3, crown, 3, nb(fFore.len));
  } else wall(m, fFore, -1.5, top);

  // Entrance bay: a heavy pier on the left carries the swept canopy over the curved balcony and the glazed doors.
  const cy = S.canopy, pw = 1.6;
  wall(m, fBay, GROUND - 0.3, top);
  arcade(m, fBay, pw, bay, 9, 'l', 14, 1.0);
  white(m, 0.2).rect(fBay, 0, -1.5, pw, GROUND);
  m.light(0);
  glass(m, fBay, G.lobby, pw + 0.2, GROUND + 0.6, bay - 0.8, cy - 0.1, 0.06, 8, 2);
  balcony(m, fBay, (bay + pw) / 2, (bay - pw) / 2, 5.0, GROUND - 0.1);
  swoop(m, fBay, 0, bay + 0.6, S.reach, cy);
  white(m, 0.26).box(fBay, 0, -1, -0.5, pw, cy + 0.8, m.lod === 2 ? 0.2 : 1.6, F | L | R | T);
  // slim column under the open end of the balcony
  m.use(K.render, C.white).light((p) => glow(WARM, 0.2 + 0.3 * Math.max(p[1], 0) / GROUND)).box(fBay, bay - 3.2, -1, 2.6, bay - 2.3, GROUND - 0.5, 3.5, 15);
  if (m.lod < 2) {
    white(m, 0.14).rect(fBay, 0, cy + 1.4, bay, cy + 2.6, 0.3);
    framed(m, fBay, 0, bay, cy + 2.6, crown, 17, [1, 1.6], ['01']);
  }
  m.light(0);

  arcade(m, fCorner, 0, fCorner.len, 21, 's');
  wall(m, fCorner, GROUND - 0.3, top);
  framed(m, fCorner, 0, fCorner.len, GROUND + 0.3, crown, 21, nb(fCorner.len), ['10', '11', '01']);

  arcade(m, fEast, 0, fEast.len, 13, 'slss');
  wall(m, fEast, GROUND - 0.3, top);
  framed(m, fEast, 0, 26, GROUND + 0.3, crown, 41, nb(26), ['01101', '10010', '00110']);
  stair(m, fEast, 31, 0, top);
  if (fEast.len > 42) framed(m, fEast, 36, fEast.len - 1, GROUND + 0.3, crown, 52, nb(fEast.len - 37));
  for (const f of [fRear, fSide]) {
    wall(m, f, f === fRear ? -1.5 : H - 0.2, top);
    m.use(K.grid, C.white, 6.5, 4.2, 2).light(glow(NEUTRAL, 0.1)).rect(f, 2, T0 + 0.5, f.len - 2, crown, 0.05, [0, 0, f.len - 4, crown - T0 - 0.5]);
    m.light(0);
  }
  if (m.lod < 2) stair(m, fRear, fRear.len * 0.5, T0, top);

  for (const f of faces) {
    if (m.lod < 2) {
      if (f !== fBay) white(m, 0.14).box(f, 0, crown, 0, f.len, crown + 0.5, f === fBack || f === fRear || f === fSide || f === fStep ? 0.4 : 1.4, F | T | B | L | R);
      white(m, 0.12).box(f, 0, top - 0.3, -0.3, f.len, top + 0.4, 0.3, F | T | B | 2);
    }
    m.light(0);
    if (f !== fSide) hedge(m, f, 0.5, f.len - 0.5, top, -3, -0.6, 1.3);
  }
  m.light(0).use(K.leaf, C.leaf).cap(blk, top);

  if (m.lod < 2) {
    // Roof garden, a solar canopy over the deck and a vent stack on the forecourt.
    if (m.near) for (const [s, d] of [[cut + 6, -10], [cut + 14, -18], [cut - 6, -S.setback - 8], [cut + 10, -30]] as const) {
      const p = at(front, s, top, d);
      if (!pointInPoly(p[0], p[2], blk)) continue;
      m.use(K.timber, C.timber).light(0).box(front, s - 0.2, top, d - 0.2, s + 0.2, top + 3, d + 0.2, 15);
      m.use(K.leaf, C.leaf2).light(glow(WARM, 0.12)).blob(p[0], top + 3.4, p[2], 2.6, 2.2, s, 7);
    }
    m.light(0);
    m.use(K.metal, C.white).box(front, 4, H + 2.8, -8, cut - 4, H + 3.05, -3.5, F | 2 | L | R | B);
    m.use(K.solar, C.dark).box(front, 4, H + 2.8, -8, cut - 4, H + 3.05, -3.5, T);
    m.light(0);
    vent(m, at(fFore, 7, 0, 6), 1.4, 4.2, Math.atan2(-front.n[1], front.n[0]) - 0.9);
  }
  m.zone = 0; m.light(0);
}
