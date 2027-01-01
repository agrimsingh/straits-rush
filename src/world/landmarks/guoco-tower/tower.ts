import type { MeshBuilder, Surf } from '../_kit/kit';
import { cub, face, lid, sides, Side, type B4, type Skin } from './geom';
import { M } from './mats';
import { hw, LAUNCH, OF, RF, SLOT_IN, TOP, Y, ZS, ZO, zn, zo } from './plan';

const northBody = (y: number): B4 => ({ x0: -hw(y), x1: hw(y), z0: zn(y), z1: ZS });
const southBody = (y: number): B4 => ({ x0: -hw(y), x1: hw(y), z0: ZO, z1: zo(y) });
const slotBody = (y: number): B4 => ({ x0: -hw(y) + SLOT_IN, x1: hw(y) - SLOT_IN, z0: ZS, z1: ZO });

/** The office walls stop inside the podium so they stay out of its recessed lobby. */
const FOOT = 28.5;
const NX = 40, NZ_N = 13, NZ_S = 10;

/** Horizontal sun shade along a long face. */
function shade(s: Side, t0: number, t1: number, y: number, d = 0.9) {
  if (s.b.lod === 2) return;
  const t = s.b.lod === 0 ? 0.14 : 0.2;
  s.bx(M.shade, t0, t1, y - t, y + t, 0, d, s.b.lod === 0 ? 11 : 3);
  s.b.shade({ ao: 0.5 }, () => s.bx(M.shadeUnder, t0, t1, y - t, y + t, 0, d, 4));
}

function fins(s: Side, n: number, y0: number, y1: number, d = 0.6, w = 0.24, surf: Surf = M.fin) {
  if (s.b.lod === 2) return;
  const far = s.b.lod === 1, h = s.m((far ? w * 1.4 : w) / 2);
  for (let i = 1; i < n; i += far ? 2 : 1) s.bx(surf, i / n - h, i / n + h, y0, y1, 0, d, 9);
}
function edges(s: Side, y0: number, y1: number, w = 0.7, d = 0.55) {
  if (s.b.lod === 2) return;
  const t = s.m(w);
  s.bx(M.trim, 0, t, y0, y1, 0, d, 9); s.bx(M.trim, 1 - t, 1, y0, y1, 0, d, 9);
}
/** Mullion caps on every pane joint of a long face. */
function mullions(s: Side, t0: number, t1: number, y0: number, y1: number, n = NX, d = 0.16) {
  if (s.b.lod > 0) return;
  const h = s.m(0.04);
  for (let i = Math.ceil(t0 * n + 0.01); i < t1 * n - 0.01; i++) s.bx(M.mullion, i / n - h, i / n + h, y0, y1, 0, d, 9);
}
const longGlass = (b: MeshBuilder) => (b.lod < 2 ? M.offLong : M.offLongFar);
const endGlass = (b: MeshBuilder) => (b.lod < 2 ? M.offEnd : M.offEndFar);

function endWall(s: Side, n: number, y0: number, k: Skin) {
  const b = s.b;
  s.q(endGlass(b), 0, 1, y0, Y.plant, 0, k);
  edges(s, y0, Y.office);
  fins(s, n, y0, Y.office);
  const t = s.m(1.2);
  if (b.lod < 2) {
    s.q(endGlass(b), 0, t, Y.plant, Y.office, 0, k); s.q(endGlass(b), 1 - t, 1, Y.plant, Y.office, 0, k);
    s.q(M.louvre, t, 1 - t, Y.plant, Y.office);
  } else s.q(M.louvre, 0, 1, Y.plant, Y.office);
}

function office(b: MeshBuilder) {
  const N = sides(b, northBody, 100, NX * 1.5, NZ_N * 1.72), O = sides(b, southBody, 100, NX * 1.5, NZ_S * 1.72);
  const C = sides(b, slotBody, 100, 0, 9.6);
  const k0 = { v0: Y.base }, k1 = { v0: Y.mid1 };

  // north face with the recessed mid-level band
  const n = N.n, a = n.m(3.2), c = 1 - n.m(3.2);
  n.q(longGlass(b), 0, 1, FOOT, Y.mid0, 0, k0);
  n.q(longGlass(b), 0, 1, Y.mid1, Y.plant, 0, k1);
  n.q(M.spandrel, 0, 1, Y.plant, Y.office, 0, k1);
  n.q(longGlass(b), 0, a, Y.mid0, Y.mid1, 0, k0); n.q(longGlass(b), c, 1, Y.mid0, Y.mid1, 0, k0);
  n.recess(M.terrace, M.reveal, a, c, Y.mid0, Y.mid1, 4.5, { v0: Y.mid0 }, M.bandSoffit);
  for (let i = 1; i < 6; i++) { const t = a + ((c - a) * i) / 6; n.bx(M.column, t - 0.012, t + 0.012, Y.mid0, Y.mid1, -2.2, -0.9, b.lod < 2 ? 9 : 1); }
  mullions(n, 0, 1, FOOT, Y.mid0); mullions(n, 0, 1, Y.mid1, Y.office);
  if (b.lod < 2) {
    for (let i = 1; i <= 18; i++) shade(n, 0, 1, Y.base + i * OF);
    for (let i = 0; i <= 13; i++) shade(n, 0.01, 0.99, Y.mid1 + i * OF);
  }
  endWall(N.e, NZ_N, FOOT, k0); endWall(N.w, NZ_N, FOOT, k0);

  // recessed slot between the two office blocks, with the exposed flanks of each block
  b.shade({ ao: 0.6 }, () => {
    const w = SLOT_IN / N.s.len;
    for (const cs of [C.e, C.w]) cs.q(M.slot, 0, 1, FOOT, Y.office, 0, k0);
    for (const sd of [N.s, O.n]) { sd.q(M.offEnd, 0, w, FOOT, Y.office, 0, k0); sd.q(M.offEnd, 1 - w, 1, FOOT, Y.office, 0, k0); }
  });
  lid(b, M.roof, slotBody(Y.office), Y.office);

  // south office block
  endWall(O.e, NZ_S, FOOT, k0); endWall(O.w, NZ_S, FOOT, k0);
  const s = O.s, ys = 30 + 30 * OF; // top of glazing
  s.q(longGlass(b), 0, 1, FOOT, ys, 0, k0);
  mullions(s, 0, 1, FOOT, ys);
  if (b.lod < 2) for (let i = 0; i <= 30; i++) shade(s, 0, 1, Y.base + i * OF, 1);
  // top storeys: glazing between two louvred ends
  s.q(M.louvre, 0, 0.12, ys, Y.office); s.q(M.louvre, 0.88, 1, ys, Y.office);
  s.recess(M.terrace, M.reveal, 0.12, 0.88, ys, Y.office - 2, 3, { v0: ys }, M.bandSoffit);
  s.q(M.spandrel, 0.12, 0.88, Y.office - 2, Y.office, 0, k0);
  lid(b, M.lawn, southBody(Y.office), Y.office);
  pergola(b, O.e, O.w, O.s);
}

/** Open frame over the sky garden on the office roof. */
function pergola(b: MeshBuilder, e: Side, w: Side, s: Side) {
  const y0 = Y.office, y1 = Y.pergola, r = southBody(y1);
  if (b.lod === 2) {
    e.q(M.pergolaFar, 0, 1, y0, y1); w.q(M.pergolaFar, 0, 1, y0, y1); s.q(M.pergolaFar, 0, 1, y1 - 2.2, y1);
    cub(b, M.pergolaFar, r.x0, y1, r.z0 + 4, r.x1, y1, r.z1, 16 | 32);
    return;
  }
  const g = M.pergola;
  for (const sd of [e, w]) {
    const h = sd.m(b.lod === 0 ? 0.14 : 0.25);
    for (let i = 0; i <= NZ_S; i += b.lod + 1) sd.bx(g, i / NZ_S - h, i / NZ_S + h, y0, y1, -0.2, 0.4, 9);
    sd.bx(g, 0, 1, y1 - 0.5, y1, -0.2, 0.4); sd.bx(g, 0, 1, y0 + 2.6, y0 + 2.85, -0.1, 0.3, 5);
  }
  const step = b.lod === 0 ? 1.5 : 3, hh = b.lod === 0 ? 0.1 : 0.18;
  for (let x = r.x0; x <= r.x1 + 0.01; x += step) cub(b, g, x - hh, y1 - 0.45, r.z0 + 4, x + hh, y1, r.z1, 4 | 8 | 16 | 32);
  for (const z of [r.z0 + 4, (r.z0 + 4 + r.z1) / 2, r.z1]) cub(b, g, r.x0, y1 - 0.6, z - 0.2, r.x1, y1, z + 0.2, 1 | 2 | 16 | 32);
  for (let i = 0; i <= 6; i++) for (const z of [r.z0 + 4, r.z1 - 0.2]) {
    const x = r.x0 + 0.3 + ((r.x1 - r.x0 - 0.6) * i) / 6;
    cub(b, g, x - 0.25, y0, z - 0.25, x + 0.25, y1 - 0.4, z + 0.25, 15);
  }
  cub(b, M.deckWood, r.x0 + 3, y0, r.z0 + 5, r.x1 - 3, y0 + 0.15, r.z1 - 3);
}

type Span = readonly [number, number];
const SOUTH_STACKS: Span[] = [[0.03, 0.2], [0.33, 0.43], [0.56, 0.65], [0.79, 0.97]];
const SOUTH_UPPER: Span[] = [[0.04, 0.2], [0.34, 0.43], [0.56, 0.65], [0.83, 0.97]];
const NORTH_STACKS: Span[] = [[0.12, 0.24], [0.4, 0.49], [0.59, 0.68], [0.82, 0.94]];

function balcony(s: Side, t0: number, t1: number, y: number, d: number, slab: Surf = M.slab) {
  const b = s.b;
  s.bx(slab, t0, t1, y - 0.35, y + 0.15, 0, d, 11);
  b.shade({ ao: 0.55 }, () => s.bx(M.soffit, t0, t1, y - 0.35, y, 0, d, 4));
  if (b.lod === 0) {
    s.bx(M.railClear, t0, t1, y + 0.15, y + 1.25, 0, d, 9);
    s.bx(M.reveal, t0, t1, y + 1.25, y + 1.32, d - 0.06, d, 3);
  } else s.bx(M.rail, t0, t1, y + 0.15, y + 1.1, 0, d, 9);
}

function stack(s: Side, [t0, t1]: Span, y0: number, n: number, d: number, slab?: Surf) {
  const b = s.b;
  if (b.lod === 2) {
    s.q(M.balcFar, t0, t1, y0, y0 + n * RF, d * 0.6, { v0: y0 - 0.5, fit: Math.round(s.len / 3.2) * 3.2 });
    s.bx(M.rail, t0, t1, y0, y0 + n * RF, 0, d * 0.6, 14);
    return;
  }
  for (let i = 0; i < n; i++) balcony(s, t0, t1, y0 + i * RF, d, slab);
}

function resEnd(s: Side) {
  const b = s.b, k = { v0: Y.res0 };
  // 13 bays; a two-bay dark recess sits slightly north of centre
  const c0 = s.dir === 'e' ? 6 / 13 : 5 / 13, c1 = c0 + 2 / 13;
  s.q(M.resEnd, 0, 1, Y.office, Y.res0, 0, k);
  s.q(M.resEnd, 0, c0, Y.res0, Y.res1, 0, k); s.q(M.resEnd, c1, 1, Y.res0, Y.res1, 0, k);
  s.recess(M.slit, M.reveal, c0, c1, Y.res0, Y.res1, 1.8, k);
  if (b.lod === 0) {
    const h = s.m(0.07);
    for (let i = 0; i <= 21; i++) {
      const y = Y.res0 + i * RF;
      if (y > Y.res1) break;
      s.bx(M.trim, 0, c0, y - 0.08, y + 0.08, 0, 0.15, 5); s.bx(M.trim, c1, 1, y - 0.08, y + 0.08, 0, 0.15, 5);
    }
    for (let i = 1; i < 13; i++) if (i / 13 <= c0 + 1e-6 || i / 13 >= c1 - 1e-6) s.bx(M.trim, i / 13 - h, i / 13 + h, Y.res0, Y.res1, 0, 0.3, 9);
  }
  edges(s, Y.office, TOP, 0.5, 0.3);
  fins(s, NZ_N, Y.office, Y.res0, 0.4);

  // crown end with the cantilevered terrace
  const d0 = 2 / 13, d1 = 11 / 13, a = Y.deck, c = Y.deck + 4.6, kc = { v0: Y.deck };
  if (s.dir === 'w') { s.q(M.crownEnd, 0, 1, Y.res1, TOP, 0, kc); return; }
  s.q(M.crownEnd, 0, 1, Y.res1, a, 0, kc); s.q(M.crownEnd, 0, 1, c, TOP, 0, kc);
  s.q(M.crownEnd, 0, d0, a, c, 0, kc); s.q(M.crownEnd, d1, 1, a, c, 0, kc);
  s.recess(M.terrace, M.reveal, d0, d1, a, c, 2.5, { v0: a }, M.bandSoffit);
  if (b.lod === 2) { s.bx(M.slab, d0, d1, a - 1, a, 0, 4, 15); return; }
  s.bx(M.slab, d0 + 0.03, d1 - 0.03, a - 1.1, a, 0, 4.2, 11);
  b.shade({ ao: 0.55 }, () => s.bx(M.soffit, d0 + 0.03, d1 - 0.03, a - 1.1, a, 0, 4.2, 4));
  s.bx(b.lod === 0 ? M.railClear : M.rail, d0 + 0.03, d1 - 0.03, a, a + 1.2, 0, 4.2, 9);
}

function breakBand(s: Side, t0: number, t1: number, y0: number, y1: number, wall: Surf, k: Skin) {
  const b = s.b;
  s.q(wall, 0, t0, y0, y1, 0, k); s.q(wall, t1, 1, y0, y1, 0, k);
  const top = y1 - 1.3, bot = y0 + 0.6;
  s.q(wall, t0, t1, top, y1, 0, k); s.q(wall, t0, t1, y0, bot, 0, k);
  s.recess(M.terrace, M.reveal, t0, t1, bot, top, 2.8, { v0: bot - 1 }, M.bandSoffit);
  if (b.lod === 2) return;
  const n = 8;
  for (let i = 1; i < n; i++) { const t = t0 + ((t1 - t0) * i) / n; s.bx(M.column, t - 0.009, t + 0.009, bot, top, -1.4, -0.4, 9); }
}

/** Long residential wall. Up close each bay between the stacks holds a recessed balcony door. */
function homeWall(s: Side, wall: Surf, y0: number, n: number, stacks: Span[], k: Skin) {
  const b = s.b, y1 = y0 + n * RF;
  if (b.lod > 0) {
    s.q(wall, 0, 1, y0, y1, 0, k);
    // cheeks flanking each balcony stack
    if (b.lod === 1) for (const sp of stacks) for (const t of sp) s.bx(M.slabDark, t - 0.004, t + 0.004, y0, y1, 0, 1.2, 9);
    return;
  }
  const cuts = [0, ...stacks.flat(), 1];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], c = cuts[i + 1];
    if (c - a < 1e-4) continue;
    const bays = Math.round((c - a) / s.m(6.4));
    if (i % 2 === 1 || bays < 1) {
      s.q(wall, a, c, y0, y1, 0, k);
      if (i % 2 === 1) for (const t of [a, c]) s.bx(M.slabDark, t - 0.004, t + 0.004, y0, y1, 0, 1.2, 9);
      if (i % 2 === 1) for (let j = 0; j < n; j++) {
        const y = y0 + j * RF, m = (a + c) / 2;
        s.bx(M.mullion, m - 0.001, m + 0.001, y, y + RF, 0, 0.1, 9);
        s.bx(M.mullion, a, c, y + 2.7, y + 2.78, 0, 0.08, 5);
      }
      continue;
    }
    const w = (c - a) / bays;
    for (let j = 0; j < bays; j++) {
      const l = a + j * w, r = l + w, d0 = l + w * 0.25, d1 = r - w * 0.25;
      s.q(wall, l, d0, y0, y1, 0, k); s.q(wall, d1, r, y0, y1, 0, k);
      for (const t of [l, d0, d1]) s.bx(M.mullion, t - 0.0007, t + 0.0007, y0, y1, 0, 0.08, 9);
      for (let f = 0; f < n; f++) {
        const y = y0 + f * RF, lo = y + 0.2, hi = y + 2.9;
        s.q(wall, d0, d1, y, lo, 0, k); s.q(wall, d0, d1, hi, y + RF, 0, k);
        s.recess(M.door, M.reveal, d0, d1, lo, hi, 0.7, k);
        s.bx(M.rail, d0, d1, lo, lo + 1.05, -0.1, -0.05, 3);
        s.bx(M.mullion, d0, d1, lo + 1.05, lo + 1.1, -0.12, -0.03, 3);
        const m = (d0 + d1) / 2;
        s.bx(M.mullion, m - 0.0008, m + 0.0008, lo, hi, -0.7, -0.62, 9);
      }
    }
  }
}

function residences(b: MeshBuilder) {
  const R = sides(b, northBody, 220, NX * 1.6, NZ_N * 1.7);
  const k = { v0: Y.res0 }, k2 = { v0: Y.brk1 };
  resEnd(R.e); resEnd(R.w);
  for (const s of [R.n, R.s]) {
    const wall = s.dir === 'n' ? M.resLong : M.resLongS, north = s.dir === 'n';
    breakBand(s, 0.05, 0.95, Y.office, Y.res0, wall, k);
    const lower = north ? NORTH_STACKS : SOUTH_STACKS, upper = north ? NORTH_STACKS : SOUTH_UPPER;
    homeWall(s, wall, Y.res0, 12, lower, k);
    breakBand(s, 0.05, 0.95, Y.brk0, Y.brk1, wall, k);
    homeWall(s, wall, Y.brk1, 9, upper, k2);
    const d = north ? 2.4 : 3.0;
    for (const sp of lower) stack(s, sp, Y.res0, 12, d, north ? M.slabDark : M.slab);
    for (const sp of upper) stack(s, sp, Y.brk1, 9, d, north ? M.slabDark : M.slab);
    if (north) {
      // wrap-around corner balconies and continuous slab lines
      for (const sp of [[-0.005, 0.045], [0.965, 1.03]] as Span[]) { stack(s, sp, Y.res0 + RF, 10, 2.0, M.slabDark); stack(s, sp, Y.brk1, 8, 2.0, M.slabDark); }
      if (b.lod < 2) for (const [y0, n] of [[Y.res0, 12], [Y.brk1, 9]]) for (let i = 0; i < n; i++) s.bx(M.slabDark, 0.04, 0.97, y0 + i * RF - 0.25, y0 + i * RF + 0.1, 0, 0.6, 5);
    }
    crownFace(s);
  }
  roofDeck(b);
}

/** Crown: eight glazed piers over angled bays. */
function crownFace(s: Side) {
  const b = s.b, kc = { v0: Y.res1 }, north = s.dir === 'n';
  const n = 8, pitch = 1 / n, pierW = pitch * 0.22;
  const far = b.lod === 2, emblemBay = north ? 6 : 1;
  const bayUV = (y: number): [number, number][] => [[0, 0], [1, 0], [1, y - Y.res1], [0, y - Y.res1]];
  if (far) {
    s.q(M.crownGlass, 0, 1, Y.res1, TOP - 1.5, 0, kc);
    for (let i = 0; i < n - 1; i++) {
      if (i === emblemBay) continue;
      const a = i * pitch + 0.05, c = a + pitch * 0.55;
      face(b, M.crownBay, [s.p(a, Y.res1 + 2, 0.5), s.p(c, Y.res1 + 2, 0.5), s.p(c, TOP - 1.5, 0.5), s.p(a, TOP - 1.5, 0.5)], bayUV(TOP - 1.5));
    }
  } else {
    b.shade({ ao: 0.6 }, () => s.q(M.pierGlass, 0, 1, Y.res1, TOP - 1.2, -1.6, kc));
    for (let i = 0; i < n; i++) {
      const t0 = i === n - 1 ? 1 - pierW : i * pitch + (i === 0 ? 0 : pitch * 0.12), t1 = t0 + pierW;
      s.bx(M.pier, t0, t1, Y.res1, TOP - 0.8, -1.6, 0.5, 11);
      if (b.lod === 0) for (let y = Y.res1 + 3.6; y < TOP - 1; y += 3.6) s.q(M.reveal, t0, t1, y, y + 0.08, 0.54);
      if (i < n - 1) {
        // faceted bay between piers; the broad facet carries the white wash
        const a = t1, c = i === n - 2 ? 1 - pierW : (i + 1) * pitch + pitch * 0.12, m = a + (c - a) * 0.62;
        const P0 = s.p(a, Y.res1, -1.2), P1 = s.p(m, Y.res1, 0.3), P2 = s.p(c, Y.res1, -1.6);
        const hi = (t: number, o: number, y: number) => s.p(t, y, o);
        const q0 = hi(a, -1.2, TOP - 1.4), q1 = hi(m, 0.3, TOP), q2 = hi(c, -1.6, TOP - 1.4);
        if (i === emblemBay) face(b, M.crownGlass, [P0, P1, q1, q0], [[i * 7, 0], [i * 7 + 3.5, 0], [i * 7 + 3.5, TOP - Y.res1], [i * 7, TOP - 1.4 - Y.res1]]);
        else face(b, M.crownBay, [P0, P1, q1, q0], [[0, 0], [1, 0], [1, TOP - Y.res1], [0, TOP - 1.4 - Y.res1]]);
        face(b, M.crownGlass, [P1, P2, q2, q1], [[i * 7 + 3.5, 0], [i * 7 + 5.25, 0], [i * 7 + 5.25, TOP - 1.4 - Y.res1], [i * 7 + 3.5, TOP - Y.res1]]);
        if (north && i % 2 === 1) {
          // gabled skylights over the terrace
          const l = s.p(a - pitch * 0.2, Y.res1, 2.4), r = s.p(c + pitch * 0.2, Y.res1, 2.4), mid = (a + c) / 2;
          const A2 = hi(a - pitch * 0.2, 2.4, Y.res1 + 3), C2 = hi(c + pitch * 0.2, 2.4, Y.res1 + 3), top = hi(mid, 2.4, Y.res1 + 4.6), back = hi(mid, 0, Y.res1 + 4.6);
          face(b, M.rail, [l, r, C2, top, A2]);
          face(b, M.rail, [A2, top, back, hi(a - pitch * 0.2, 0, Y.res1 + 3)]);
          face(b, M.rail, [top, C2, hi(c + pitch * 0.2, 0, Y.res1 + 3), back]);
        }
      }
    }
    if (north) {
      s.bx(M.slabDark, 0.05, 0.92, Y.res1 - 0.5, Y.res1 + 0.1, 0, 2.6);
      s.bx(M.rail, 0.05, 0.92, Y.res1 + 0.1, Y.res1 + 3, 0, 2.3, 11);
    }
  }
  // plain red plaque standing in for the crown emblem at the west end
  const tc = north ? 0.865 : 0.13, yc = 273.5;
  const disc = (r: number, o: number, surf: Surf) => face(b, surf, Array.from({ length: b.pick(20, 12, 8) }, (_, i) => {
    const a = (i / b.pick(20, 12, 8)) * Math.PI * 2;
    return s.p(tc + s.m(Math.cos(a) * r), yc + Math.sin(a) * r, o);
  }));
  disc(3.2, 1.1, M.emblem);
}

function roofDeck(b: MeshBuilder) {
  const r = northBody(TOP), y = Y.roof;
  lid(b, M.roof, r, y);
  if (b.lod === 2) return;
  // inner faces of the crown parapet
  const i = 1.7;
  const inner: B4 = { x0: r.x0 + i, x1: r.x1 - i, z0: r.z0 + i, z1: r.z1 - i };
  b.shade({ ao: 0.7 }, () => {
    face(b, M.reveal, [[inner.x0, y, inner.z0], [inner.x1, y, inner.z0], [inner.x1, TOP - 1.2, inner.z0], [inner.x0, TOP - 1.2, inner.z0]]);
    face(b, M.reveal, [[inner.x1, y, inner.z1], [inner.x0, y, inner.z1], [inner.x0, TOP - 1.2, inner.z1], [inner.x1, TOP - 1.2, inner.z1]]);
    face(b, M.reveal, [[inner.x0, y, inner.z1], [inner.x0, y, inner.z0], [inner.x0, TOP, inner.z0], [inner.x0, TOP, inner.z1]]);
    face(b, M.reveal, [[inner.x1, y, inner.z0], [inner.x1, y, inner.z1], [inner.x1, TOP, inner.z1], [inner.x1, TOP, inner.z0]]);
  });
  // sloped launch strip rising over the east parapet
  const { x0, x1, z, half, y1 } = LAUNCH;
  face(b, M.plant, [[x0, y + 0.05, z + half], [x1, y1, z + half], [x1, y1, z - half], [x0, y + 0.05, z - half]]);
  face(b, M.reveal, [[x0, y, z + half], [x1, y, z + half], [x1, y1, z + half]]);
  face(b, M.reveal, [[x1, y, z - half], [x0, y, z - half], [x1, y1, z - half]]);
  for (const z0 of [z - 6, z + 1]) cub(b, M.plant, -27.5, y, z0, -24, y + 1.8, z0 + 5);
  // plant kept low and clear of the launch strip
  for (let i = 0; i < 6; i++) {
    const x = -18 + i * 8;
    cub(b, M.plant, x, y, z - 8.6, x + 3, y + 1.4, z - 6.2);
    cub(b, M.plant, x + 2, y, z + 6.2, x + 4.5, y + 1.2, z + 8);
    if (b.lod === 0) b.cylinder(M.reveal, x + 1.5, y + 1.4, z - 7.4, 0.8, 0.3, 10);
  }
}

export function tower(b: MeshBuilder) { office(b); residences(b); }
