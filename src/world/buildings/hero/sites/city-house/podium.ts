// Podium of City House: slotted granite band over a recessed glazed mezzanine and sloped canopy.
import { acModule, at, cross3, dot3, behindGlass, C, cafeModule, E, face, facePoly, farGlass, flat, frontage, glaze, hash, holed, letters, LOCAL, M, norm3, officeRoom, out3, Path, pipe, post, rail, S, side, steps, sub, sub3, tiledCap } from './kit';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow, Lod, Vec2, Vec3 } from './kit';
import { cafe, lobby, mezzanine } from './inside';
import { BAY, bbox3, CAN0, CAN1, CAN2, CANOPY, CANOPY_TILE, CHAM, CL, clad, cladHoled, COLS, column, EU, ECH, fit, FLR, FV, G, GLASS, GRADE, K, NBAY, PH, PIER, POD, PODIUM, cellUV, quadTile, RV, SL0, SL1, SOF, STONE, TRV, TU0, TU1, WALK, WCH, WU } from './look';
import { aframeModule, banner, binModule, cctvModule, conduit, coneModule, emblem, hoseModule, lampModule, parasolModule, put, shield, spiderModule } from './props';

const F = (a: Vec2, b: Vec2) => G.F(a[0], a[1], b[0], b[1]);
const REC = 3.6, EREC = 3.0;
/** Glazing line under the overhang. */
const IN = { w: WU + REC, e: EU - EREC, f: FV + REC };
// inner corners, offset from the outer chamfers
const IW0: Vec2 = [TU0 + 3.0, FV + 2.6], IW1: Vec2 = [IN.w, -2.6], IW2: Vec2 = [IN.w, RV - 0.5];
const IE0: Vec2 = [IN.e, RV], IE1: Vec2 = [IN.e, -1.6], IE2: Vec2 = [TU1 - 1.3, IN.f + 0.4];
const OW0: Vec2 = [TU0, FV], OW1: Vec2 = [WU, WCH], OW2: Vec2 = [WU, RV - 0.3];
const OE1: Vec2 = [EU, ECH], OE2: Vec2 = [TU1, FV];

const FRONT = F([TU1, FV], [TU0, FV]);
const WEST = F(OW1, [WU, RV]), EAST = F([EU, RV], OE1), WCHF = F(OW0, OW1), ECHF = F(OE1, OE2);
const A = PIER, B = FRONT.len - PIER;
const col = (i: number) => A + COLS[i] * BAY;
const DECK = POD - 1.3;

export function podium(m: HeroMesh, lod: Lod) {
  band(m, lod);
  ground(m, lod);
  crossStreet(m, lod);
  westEnd(m, lod);
  eastEnd(m, lod);
  rear(m, lod);
  if (lod === 0) clutter(m);
}

// ---------- slotted band ----------
function slotModule(m: HeroMesh, w: number, key: string, open: boolean) {
  return m.module(`${key}${open ? 'o' : ''}`, (q) => {
    const H = SL1 - SL0, R = 0.8, fin = 0.11, rise = 0.3;
    // fin between slots, with softened arrises
    q.use(K.edge);
    for (const [s, k] of [[0, 1], [w, -1]] as const) {
      const x0 = s, x1 = s + k * (fin - 0.03), x2 = s + k * fin;
      q.rect(LOCAL, Math.min(x0, x1), 0, Math.max(x0, x1), H);
      face(q, at(LOCAL, x1, 0, 0), at(LOCAL, x2, 0, -0.03), at(LOCAL, x2, H, -0.03), at(LOCAL, x1, H, 0), [k, 0, 1]);
      side(q, LOCAL, x2, 0, H, -R, -0.03, k);
    }
    q.use(K.sill); q.quad(at(LOCAL, fin, 0, 0), at(LOCAL, w - fin, 0, 0), at(LOCAL, w - fin, rise, -R), at(LOCAL, fin, rise, -R));
    q.use(K.reveal); flat(q, LOCAL, fin, w - fin, -R, 0, H, true);
    q.use(K.mull); q.box(LOCAL, fin, rise, -R, w - fin, rise + 0.07, -R + 0.06, 17);
    if (open) { q.use(S('glass-clear', '#7a8a8a')); q.rect(LOCAL, fin, rise, w - fin, H, -R); }
    else q.pane(LOCAL, fin, rise, w - fin, H, -R, { room: 'office', lit: 0 });
  });
}

function slotWin(i: number, sd: number): HeroWindow {
  const g = Math.floor(i / 4), on = hash(g, sd, 77) < 0.7;
  return { room: 'office-open', tint: '#2a3236', lit: on ? +(0.35 + hash(g, sd, 78) * 0.2).toFixed(2) : 0.05, kelvin: [5200, 5800, 4800, 6200][Math.floor(hash(g, sd) * 4)], depth: 6, seed: sd * 100 + g, reflect: 0.3, grade: GRADE.slot, mullion: false, blind: !on && hash(i >> 1, sd, 5) < 0.15 ? 0.5 : 0 };
}

/** Run of slots between s0 and s1 in a clad wall. */
function slots(m: HeroMesh, lod: Lod, f: HeroFrame, w0: number, w1: number, s0: number, s1: number, n: number, key: string, sd: number, open: (i: number) => boolean = () => false) {
  const o = fit(w0, w1, CHAM, POD, { ph: 1.0 });
  const worn = (s: number, h: number) => (h < SL0 && s > s0 && s < s1 ? 0.3 : 0.05);
  cladHoled(m, lod, f, w0, CHAM, w1, POD, 0, [[s0, SL0, s1, SL1]], CL.out, { ...o, worn });
  const w = (s1 - s0) / n;
  if (lod === 2) { m.pane(f, s0, SL0, s1, SL1, -0.3, { room: 'office-open', tint: GLASS, lit: 0.3, litShare: 0.3, kelvin: 4500, cell: [w, 3], frame: [0.2, 0.15], frameColor: STONE, seed: sd }); m.use(K.edge); m.reveal(f, s0, SL0, s1, SL1, -0.3, 0); return; }
  if (lod === 1) {
    m.use(K.edge); m.reveal(f, s0, SL0, s1, SL1, -0.6, 0);
    for (let i = 0; i < n; i += 4) {
      const c = Math.min(4, n - i);
      m.pane(f, s0 + i * w, SL0, s0 + (i + c) * w, SL1, -0.6, { ...slotWin(i, sd), cell: [w, 3], litShare: 1, lit: slotWin(i, sd).lit, frame: [0.18, 0.15], frameColor: STONE });
    }
    return;
  }
  for (let i = 0; i < n; i++) m.place(slotModule(m, w, key, open(i)), f, s0 + i * w, SL0, 0, { win: slotWin(i, sd) });
}

/** Weathered chamfer under the band. */
function chamfer(m: HeroMesh, lod: Lod, path: Path) {
  if (lod) { m.use(CL.soffit.base); path.sweep(m, [[-0.6, SOF], [0, CHAM]]); return; }
  for (let i = 0; i + 1 < path.nodes.length; i++) {
    const a = path.nodes[i].s, b = path.nodes[i + 1].s, n = Math.round((b - a) / 0.8);
    for (let k = 0; k < n; k++) {
      const s0 = a + ((b - a) * k) / n, s1 = a + ((b - a) * (k + 1)) / n, r = hash(i, k, 31);
      m.use(CL.soffit.set[0]);
      const c = Math.floor(r * 8), w = k & 1, U = (x: number, y: number) => cellUV(CL.soffit, c, w, x, y);
      quadTile(m, path.at(s0, SOF, -0.6), path.at(s1, SOF, -0.6), path.at(s1, CHAM, 0), path.at(s0, CHAM, 0), [U(0, 0), U(1, 0), U(1, 1), U(0, 1)]);
    }
  }
}

/** Quad in a tile sheet, wound to face `toward`. */
function tile(m: HeroMesh, p: Vec3[], uv: Vec2[], toward: Vec3) {
  const flip = dot3(cross3(sub3(p[1], p[0]), sub3(p[3], p[0])), toward) < 0, o = flip ? [1, 0, 3, 2] : [0, 1, 2, 3];
  quadTile(m, p[o[0]], p[o[1]], p[o[2]], p[o[3]], o.map((i) => uv[i]));
}
const FULL: Vec2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Ribbed soffit with the ribs running out from the glazing. */
function soffit(m: HeroMesh, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number) {
  const n = Math.max(1, Math.round((s1 - s0) / 4.8));
  m.use(K.soffitRib);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    tile(m, [at(f, a, h, d0), at(f, b, h, d0), at(f, b, h, d1), at(f, a, h, d1)], FULL, [0, -1, 0]);
  }
}

function band(m: HeroMesh, lod: Lod) {
  // Cross Street: one slot per curtain-wall bay
  const openFront = (i: number) => i >= 4 && i < 12;
  slots(m, lod, FRONT, A, B, A, B, NBAY, 'slotF', 1, openFront);
  chamfer(m, lod, new Path(G.ring([[TU1 - PIER, FV], [TU0 + PIER, FV]])));
  if (lod === 0) behindGlass(m, 0.5, 0.5, '#ffd8a8', () => officeRoom(m, FRONT, A + 4 * BAY, A + 12 * BAY, SL0 - 0.6, -0.8, 5, 2.8, '#ffd8a8'));

  // ends: eight slots each
  for (const [f, key, sd, m0, m1] of [[WEST, 'slotW', 2, 1.4, 1.3], [EAST, 'slotE', 3, 2.1, 1.6]] as const) {
    const w = (f.len - m0 - m1) / 8;
    slots(m, lod, f, 0, f.len, m0, f.len - m1, 8, key, sd, (i) => sd === 3 && i >= 4);
    if (lod === 0 && sd === 3) behindGlass(m, 0.5, 0.5, '#ffd8a8', () => officeRoom(m, f, m0 + 4 * w, f.len - m1, SL0 - 0.6, -0.8, 4.5, 2.8, '#ffd8a8'));
  }
  for (const f of [WCHF, ECHF]) {
    clad(m, lod, f, 0, CHAM, f.len, POD, 0, CL.out, { ...fit(0, f.len, CHAM, POD, { ph: 1.0 }), worn: (_s, h) => (h < CHAM + 1 ? 0.2 : 0.04) });
    shield(m, lod, f, f.len / 2, (CHAM + POD) / 2 + 0.05, 1.25, false);
  }
  const westP = new Path(G.ring([OW0, OW1, [WU, RV], [TU0, RV]])), eastP = new Path(G.ring([[TU1, RV], [EU, RV], OE1, OE2]));
  chamfer(m, lod, westP); chamfer(m, lod, eastP);
  // rear returns of the wings
  for (const f of [F([WU, RV], [TU0, RV]), F([TU1, RV], [EU, RV])]) clad(m, lod, f, 0, CHAM, f.len, POD, 0, CL.out, fit(0, f.len, CHAM, POD, { ph: 1.0 }));

  // terrace on each wing
  for (const [p, ring] of [[westP, [[TU0 + 5, FV], [WU, WCH], [WU, RV], [TU0 + 5, RV]]], [eastP, [[TU1 - 5, RV], [EU, RV], [EU, ECH], [TU1 - 5, FV]]]] as [Path, Vec2[]][]) {
    m.use(K.coping); p.sweep(m, [[0, POD], [0.03, POD + 0.06], [-0.35, POD + 0.06]]);
    m.use(K.deck); p.sweep(m, [[-0.35, POD + 0.06], [-0.35, DECK]]);
    m.use(M.roof); m.cap(G.ring(ring), DECK);
  }
  // soffit
  const ring = new Path(G.ring(PODIUM), true).ringAt(-0.6);
  m.use(K.soffit); if (lod === 0) tiledCap(m, ring, SOF, 2.5, true); else m.cap(ring, SOF, true);
  if (lod === 0) {
    soffit(m, FRONT, A, B, -REC, -0.6, SOF - 0.01);
    soffit(m, WEST, 0, WEST.len - 0.6, -REC, -0.6, SOF - 0.01); soffit(m, EAST, 0.6, EAST.len, -EREC, -0.6, SOF - 0.01);
    const lamp = lampModule(m);
    for (let s = A + 2.5; s < B; s += 3.8) m.place(lamp, FRONT, s, SOF - 0.01, -1.8);
    for (const f of [WEST, EAST, WCHF, ECHF]) for (let s = 2; s < f.len - 1; s += 3.5) m.place(lamp, f, s, SOF - 0.01, -1.7);
  }
}

// ---------- ground ----------
function ground(m: HeroMesh, lod: Lod) {
  const ring = G.ring(PODIUM);
  m.use(K.paving);
  if (lod === 0) tiledCap(m, ring, WALK, 2.5); else m.cap(ring, WALK);
  m.use(K.plinth); new Path(ring, true).wall(m, -0.6, WALK);
  if (lod === 0) {
    // the walking line along Cross Street is worn smoother
    m.use(K.pavingWorn); flat(m, FRONT, A, B, -2.0, -0.7, WALK + 0.008);
    m.use(M.dark); flat(m, FRONT, A, B, -0.35, -0.2, WALK + 0.01);
  }
}

/** Smoothly shaded strip swept along a profile of [share of depth, height]. */
function rounded(m: HeroMesh, surf: HeroSurface, prof: Vec2[], ends: (k: number, h: number) => [Vec3, Vec3], u0: number, u1: number, up: Vec3) {
  const E2 = prof.map(([k, h]) => ends(k, h));
  const flip = dot3(cross3(sub3(E2[0][1], E2[0][0]), sub3(E2[1][0], E2[0][0])), up) < 0;
  const rows = E2.map(([a, b]) => (flip ? [b, a] : [a, b]));
  const seg = rows.slice(1).map((r, i) => norm3(cross3(sub3(rows[i][1], rows[i][0]), sub3(r[0], rows[i][0]))));
  const len = [0];
  for (let i = 1; i < rows.length; i++) len.push(len[i - 1] + Math.hypot(...sub3(rows[i][0], rows[i - 1][0])));
  const pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  rows.forEach((r, i) => {
    const p = seg[Math.max(0, i - 1)], q = seg[Math.min(seg.length - 1, i)], n = norm3([p[0] + q[0], p[1] + q[1], p[2] + q[2]]), v = len[i] / len[len.length - 1];
    pos.push(r[0], r[1]); nrm.push(n, n); uv.push([u0, v], [u1, v]);
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i);
  });
  m.use(surf); m.raw(pos, nrm, uv, idx);
}

/** Sloped glazed canopy from an outer edge to an inner edge, split into `n` bays with stone ribs. */
function canopy(m: HeroMesh, lod: Lod, o0: Vec2, o1: Vec2, i0: Vec2, i1: Vec2, cuts: number[], seed: number, ribs: [boolean, boolean] = [true, true], pitch = 1.5) {
  const n = cuts.length - 1;
  const L = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const P = (t: number, k: number, h: number): Vec3 => { const p = L(L(o0, o1, t), L(i0, i1, t), k); return G.W(p[0], h, p[1]); };
  const f = F(o0, o1), len = f.len, up: Vec3 = [f.n[0], 1.5, f.n[1]];
  clad(m, lod, f, 0, CAN0, len, CAN1, 0, CL.out, { ...fit(0, len, CAN0, CAN1, { ph: 0.8 }), worn: () => 0.15 });
  if (lod === 0) {
    const q = Math.max(1, Math.round(len / 4.8));
    m.use(K.soffitRib);
    for (let i = 0; i < q; i++) tile(m, [P(i / q, 0, CAN0), P((i + 1) / q, 0, CAN0), P((i + 1) / q, 1, CAN0), P(i / q, 1, CAN0)], FULL, [0, -1, 0]);
  } else { m.use(K.soffit); face(m, P(0, 0, CAN0), P(1, 0, CAN0), P(1, 1, CAN0), P(0, 1, CAN0), [0, -1, 0]); }
  m.use(K.sill); face(m, P(0, 0, CAN1), P(1, 0, CAN1), P(1, 0.04, CAN1), P(0, 0.04, CAN1), [0, 1, 0]);
  const rw = 0.3 / len;
  // the glazing rolls over a rounded nose before it climbs to the mezzanine
  const prof: Vec2[] = lod === 0 ? [[0.04, CAN1], [0.065, CAN1 + 0.14], [0.11, CAN1 + 0.26], [0.18, CAN1 + 0.34], [1, CAN2]] : [[0.04, CAN1], [1, CAN2]];
  for (let i = 0; i < n; i++) {
    const t0 = cuts[i] + (i > 0 || ribs[0] ? rw : 0), t1 = cuts[i + 1] - (i < n - 1 || ribs[1] ? rw : 0);
    if (lod) {
      m.use(CANOPY[Math.floor(hash(seed + i, 1, 1) * 4)]);
      face(m, P(t0, 0.04, CAN1), P(t1, 0.04, CAN1), P(t1, 1, CAN2), P(t0, 1, CAN2), up);
      continue;
    }
    const cols = Math.max(1, Math.round(((t1 - t0) * len) / pitch)), groups = Math.ceil(cols / 4);
    let c = 0;
    for (let g = 0; g < groups; g++) {
      const cnt = Math.min(4, cols - c), a = t0 + ((t1 - t0) * c) / cols, b = t0 + ((t1 - t0) * (c + cnt)) / cols;
      c += cnt;
      const u0 = Math.floor(hash(seed + i, g, 7) * (5 - cnt)) / 4, u1 = u0 + cnt / 4;
      rounded(m, CANOPY_TILE, prof, (k, h) => [P(a, k, h), P(b, k, h)], u0, u1, up);
    }
  }
  m.use(K.sill);
  for (let i = 0; i <= n; i++) {
    if ((i === 0 && !ribs[0]) || (i === n && !ribs[1])) continue;
    const a = Math.max(0, cuts[i] - rw), b = Math.min(1, cuts[i] + rw), e = 0.1;
    face(m, P(a, 0.04, CAN1 + e + 0.12), P(b, 0.04, CAN1 + e + 0.12), P(b, 1, CAN2 + e), P(a, 1, CAN2 + e), up);
    const t: Vec3 = [f.t[0], 0, f.t[1]];
    face(m, P(a, 0.04, CAN1), P(a, 1, CAN2), P(a, 1, CAN2 + e), P(a, 0.04, CAN1 + e + 0.12), [-t[0], 0, -t[2]]);
    face(m, P(b, 0.04, CAN1), P(b, 1, CAN2), P(b, 1, CAN2 + e), P(b, 0.04, CAN1 + e + 0.12), t);
    face(m, P(a, 0.04, CAN1), P(b, 0.04, CAN1), P(b, 0.04, CAN1 + e + 0.12), P(a, 0.04, CAN1 + e + 0.12), out3(f));
  }
  if (lod === 0) {
    const lamp = lampModule(m), k = Math.max(1, Math.round(len / 3.2));
    for (let i = 0; i < k; i++) { const p = P((i + 0.5) / k, 0.5, CAN0); m.place(lamp, { ...f, o: [p[0], p[2]] }, 0, CAN0, 0); }
  }
}

const mezzWin = (seed: number, lit = 0.35): HeroWindow => ({ room: 'office-open', tint: '#2c3638', lit, kelvin: 3000, depth: 7, seed, reflect: 0.2, grade: GRADE.shade, mullion: false });

function mezzGlass(m: HeroMesh, lod: Lod, f: HeroFrame, s0: number, s1: number, h0: number, seed: number, open = true, h1 = SOF) {
  if (lod === 0 && open) { glaze(m, f, s0, s1, h0, h1, 0, { pitch: 1.5, rows: [h0 + (h1 - h0) * 0.62], frame: K.mull, w: 0.05, dep: 0.04, glass: S('glass-clear', '#6a8a8c') }); return; }
  farGlass(m, f, s0, h0, s1, h1, 0, { ...mezzWin(seed), bars: [Math.max(1, Math.round((s1 - s0) / 1.5)), 2], frameColor: '#3b3e40' });
}

// ---------- Cross Street ----------
const PLINTH = 0.7;

function crossStreet(m: HeroMesh, lod: Lod) {
  const f = FRONT;
  const worn = (_s: number, h: number) => (h < 1.2 ? 0.5 : h < 2.4 ? 0.12 : 0.02);
  // the great piers: a front slab with a return wall running back to the glazing
  for (const [s0, s1, r0, r1, back, low] of [[0, A, 1.3, A, REC + 0.4, CAN0 + 0.2], [B, f.len, B, B + PIER - 3.0, REC, 0]] as const) {
    column(m, lod, f, s0, s1, -1.5, 0, 0, POD, CL.out, 0.06, { worn });
    m.use(K.coping); flat(m, f, s0, s1, -1.5, 0, POD);
    column(m, lod, f, r0, r1, -back - 0.3, -1.4, low, SOF, low > 0 ? CL.in : CL.wall, 0.04, { worn });
    // on Robinson Road a passage runs under the deep pier
    if (low > 0) { m.use(K.soffit); flat(m, f, r0, r1, -back - 0.3, -1.4, low, true); }
  }
  const u = (s: number) => TU1 - s;
  canopy(m, lod, [u(A), FV], [u(B), FV], [u(A), IN.f], [u(B), IN.f], COLS.map((c) => c / NBAY), 10, [false, false], BAY * 0.93);

  const g = sub(f, 0, -REC);
  const last = COLS.length - 1;
  for (let i = 1; i < last; i++) {
    const s = col(i);
    column(m, lod, g, s - 0.38, s + 0.38, -0.5, 0.3, WALK, SOF, CL.in, 0.04, { worn: (_s, h) => (h < 1.2 ? 0.4 : 0) });
    if (lod === 0) banner(m, g, s, 0.75, 0.6, 2.25, 0.3, i === 3 ? 'tall1' : 'tall0', i);
  }
  for (let i = 0; i < last; i++) {
    const s0 = col(i) + (i ? 0.38 : 0), s1 = col(i + 1) - (i < last - 1 ? 0.38 : 0);
    mezzGlass(m, lod, g, s0, s1, CAN2, 40 + i, i > 0 && i < 4);
    if (lod === 0) m.light({ pos: at(f, (s0 + s1) / 2, CAN0 - 0.4, -1.6), color: '#ffdcb0', intensity: 0.55 + hash(i, 8) * 0.15, range: 6.5, live: i === 1 || i === 4 });
    if (i === 4) {
      // white enclosure with a dark door at its left
      const door = [s0 + 0.7, WALK, s0 + 1.7, 2.3];
      m.use(K.whiteIn); holed(m, g, s0, WALK, s1, CAN0, 0.1, lod ? [] : [door]);
      if (lod === 0) {
        m.reveal(g, door[0], door[1], door[2], door[3], -0.05, 0.1);
        m.use(M.black); m.rect(g, door[0], door[1], door[2], door[3], -0.05);
        m.use(M.steel); m.box(g, door[2] - 0.15, 1.0, -0.05, door[2] - 0.1, 1.2, 0, 29);
      }
      continue;
    }
    m.use(K.plinth);
    if (lod === 0) bbox3(m, g, s0, WALK, -0.3, s1, PLINTH, 0.12, 0.03, 28); else m.rect(g, s0, 0, s1, PLINTH, 0.1);
    if (i === last - 1) { farGlass(m, g, s0, PLINTH, s1, CAN0, 0, { room: 'dark', tint: '#2e3638', lit: 0, reflect: 0.4, bars: [4, 1], frameColor: '#2a2c2e', mullion: false }); continue; }
    if (lod || i === 0) { m.use(S('paint', '#34484a', { rough: 0.4, detail: 0, glow: 0.08, glowColor: '#d8e4e0' })); m.rect(g, s0, PLINTH, s1, CAN0, 0); continue; }
    // point-fixed frosted glass
    const n = Math.round((s1 - s0) / 1.4), w = (s1 - s0) / n, sp = spiderModule(m);
    m.use(K.frost);
    for (let k = 0; k < n; k++) { const c = Math.floor(hash(i, k, 3) * 4) / 4; tile(m, [at(g, s0 + k * w, PLINTH), at(g, s0 + (k + 1) * w, PLINTH), at(g, s0 + (k + 1) * w, CAN0), at(g, s0 + k * w, CAN0)], [[c, 0], [c + 0.25, 0], [c + 0.25, 1], [c, 1]], out3(g)); }
    for (let k = 1; k < n; k++) for (const h of [0.9, 2.9]) m.place(sp, g, s0 + k * w, h, 0);
  }
  if (lod === 0) {
    behindGlass(m, 0.3, 0.85, '#ffe2c0', () => mezzanine(m, [[u(col(1)), IN.f], [u(col(1)), IN.f + 6], [u(col(4)), IN.f + 6], [u(col(4)), IN.f]], CAN2 - 0.6, [0, 1, 2], 1));
    banner(m, f, A / 2, 1.9, PIER - 0.1, 1.9, 0, 'banner', 3);
  }
}

// ---------- Cecil Street ----------
function westEnd(m: HeroMesh, lod: Lod) {
  canopy(m, lod, OW0, OW1, IW0, IW1, [0, 1], 20, [false, true], 1.3);
  canopy(m, lod, OW1, OW2, IW1, IW2, [0, 0.47, 1], 21, [true, true], 1.3);
  const fc = F(IW0, IW1), fw = F(IW1, IW2), L = fw.len, mid = L * 0.47, core = mid + (L - mid) * 0.5;
  const cap = F(OW2, IW2);
  clad(m, lod, cap, 0, CAN0, cap.len, CAN1, 0, CL.out, fit(0, cap.len, CAN0, CAN1, { ph: 0.8 }));
  m.use(K.edgeIn); facePoly(m, [at(cap, 0, CAN1), at(cap, cap.len, CAN1), at(cap, cap.len, CAN2)], out3(cap));
  for (const s of [0, mid]) column(m, lod, fw, s - 0.4, s + 0.4, -0.5, 0.35, WALK, SOF, CL.in, 0.04);
  column(m, lod, fc, -0.3, 0.35, -0.5, 0.25, WALK, SOF, CL.wall, 0.04);
  mezzGlass(m, lod, fc, 0.35, fc.len - 0.4, CAN2, 70);
  mezzGlass(m, lod, fw, 0.4, mid - 0.4, CAN2, 71);
  mezzGlass(m, lod, fw, mid + 0.4, core, CAN2, 72);
  // solid core at the rear with a narrow slot window
  const slot = [L - 1.1, CAN2 + 0.1, L - 0.7, CAN2 + 1.5];
  cladHoled(m, lod, fw, core, WALK, L, SOF, 0.15, [slot], CL.wall, fit(core, L, 0, 1.1));
  m.use(K.edgeIn); side(m, fw, core, WALK, SOF, -0.3, 0.15, -1); m.reveal(fw, slot[0], slot[1], slot[2], slot[3], -0.1, 0.15);
  m.use(M.void); m.rect(fw, slot[0], slot[1], slot[2], slot[3], -0.1);
  // grey return wall toward the lane
  const rf = F(IW2, [TU0, IW2[1]]);
  m.use(K.grey); m.rect(rf, 0, 0, rf.len, SOF); side(m, rf, rf.len, 0, SOF, 0, TRV - IW2[1], -1);

  const door = fc.len * 0.62;
  if (lod) {
    farGlass(m, fc, 0, FLR, fc.len, CAN0, 0, { room: 'cafe', lit: 0.7, bars: [4, 1], frameColor: '#34363a' });
    farGlass(m, fw, 0.4, FLR, core, CAN0, 0, { room: 'cafe', lit: 0.7, bars: [5, 1], frameColor: '#34363a' });
    m.use(K.plinth); m.rect(fc, 0, 0, fc.len, FLR); m.rect(fw, 0, 0, core, FLR);
    return;
  }
  letters(m, lod, fc, door, CAN0 - 0.42, 2.6, 0.28, 0.1, 'STARBUCKS COFFEE', '#eef2ee', { glow: 0.9, weight: 700 });
  emblem(m, fc, 1.3, 2.45, 0.45, 0.2);
  emblem(m, fw, mid, 2.3, 0.32, 0.45);
  const cc = (core + L) / 2 - 0.2;
  m.sign(fw, cc - 0.9, 2.2, cc + 0.9, 2.65, 0.18, { text: 'City House', color: '#3a3836', glow: 0.1, font: 'serif', weight: 600 });
  m.sign(fw, cc - 0.4, 1.75, cc + 0.4, 2.15, 0.18, { text: '36', color: '#3a3836', glow: 0.1, font: 'serif', weight: 600 });
  m.sign(fw, cc - 0.8, 1.5, cc + 0.8, 1.7, 0.18, { text: 'ROBINSON ROAD', color: '#3a3836', glow: 0.1, weight: 500 });
  for (const [f, s0, s1] of [[fc, 0.35, fc.len - 0.4], [fw, 0.4, mid - 0.4], [fw, mid + 0.4, core]] as const) {
    m.use(K.plinth); m.box(f, s0, WALK, -0.2, s1, FLR, 0.05, 17);
    frontage(m, f, s0, s1, FLR, CAN0, 0, f === fc ? [door] : [], { pitch: 1.6, rows: [], dw: 2.0, dh: 2.3 });
  }
  steps(m, fc, door - 1.6, door + 1.6, 1.1, WALK, FLR, 3, 0.35, K.plinth);
  rail(m, at(fc, door, WALK, 1.0), at(fc, door, FLR, 0.1), 0.9);
  const cv = IW1[1] + core, bu = IW0[0] + 2.5;
  const plan: Vec2[] = [IW0, [bu, IW0[1]], [bu, cv], [IN.w, cv], IW1];
  behindGlass(m, 0.55, 0.4, '#ffc080', () => cafe(m, plan, fc, fw));
  behindGlass(m, 0.16, 0.4, '#ffd09a', () => mezzanine(m, plan, CAN2 - 0.6, [0, 1, 2], 2));
  // terrace seating: black bistro sets under two green parasols near the corner
  const set = cafeModule(m, 'outset', C('#2a2a2a'), C('#2c2c2c'), M.black), par = parasolModule(m);
  for (let i = 0; i < 4; i++) put(m, set, fw, -0.4 + i * 1.8, WALK, 2.0 + (i % 2) * 0.3, i * 0.9);
  put(m, set, fc, fc.len - 0.2, WALK, 2.3, 0.4);
  put(m, par, fw, -0.6, WALK, 2.2, 0.2); put(m, par, fw, 2.5, WALK, 2.1, 0.6);
  put(m, aframeModule(m), fc, door - 2.4, WALK, 1.2, 0.4);
  m.light({ pos: at(fc, fc.len / 2, CAN0 - 0.4, 1.6), color: '#ffd6a0', intensity: 0.8, range: 8, live: true });
  m.light({ pos: at(fw, mid, CAN0 - 0.4, 1.6), color: '#ffd6a0', intensity: 0.7, range: 8 });
}

// ---------- Robinson Road entrance ----------
function eastEnd(m: HeroMesh, lod: Lod) {
  const fe = F(IE0, IE1), fc = F(IE1, IE2), L = fe.len;
  const G0 = 3.2, C1 = L - 3.6, C2 = L - 0.2; // end of the dark granite, then the two stone columns
  const E0 = 3.5, E1 = 4.3, MB0 = 5.6, MB1 = 6.4, Y = 0.2;
  // dark polished granite against the neighbour
  m.use(K.darkStone); m.box(fe, 0, 0, -1.0, G0, SOF, 0.35, 13);
  if (lod === 0) {
    m.use(M.void); m.rect(fe, 0.9, MB0 - 0.2, 1.5, SOF - 0.3, 0.37);
    m.use(C('#4a4846')); m.box(fe, 1.2, 0.6, 0.35, 2.3, 1.2, 0.4, 29);
  }
  for (const s of [C1, C2]) column(m, lod, fe, s - 0.38, s + 0.38, -0.5, 0.4, WALK, SOF, CL.in, 0.04, { worn: (_s, h) => (h < 1.2 ? 0.4 : 0) });
  // three projecting canopy blocks
  for (const [b0, b1] of [[0.2, G0 + 0.2], [C1 - 3.2, C1 + 0.2], [C2 - 2.2, C2 + 0.5]]) {
    if (lod === 0) {
      clad(m, 0, fe, b0, E0, b1, E1, 2.0, CL.out, fit(b0, b1, E0, E1, { ph: 0.8 }));
      m.use(K.edgeIn); m.box(fe, b0, E0, 0.3, b1, E1, 2.0, 60);
    } else { m.use(K.stone); m.box(fe, b0, E0, 0.3, b1, E1, 2.0, 61); }
  }
  // mid band
  for (const [f, s0] of [[fe, 0.6], [fc, 0]] as const) {
    const d = f === fe ? 0.42 : 0.25;
    clad(m, lod, f, s0, MB0, f.len, MB1, d, CL.in, fit(s0, f.len, MB0, MB1, { ph: 0.8, pw: 1.0 }));
    m.use(K.edgeIn); flat(m, f, s0, f.len, 0, d, MB0, true); flat(m, f, s0, f.len, 0, d, MB1);
  }
  const dc = (G0 + C1) / 2;
  letters(m, lod, fe, dc + 0.3, MB0 + 0.08, 3.6, 0.7, 0.42, 'wework', '#b4b2ae', { glow: 1.2, weight: 700, back: '#2a2a2a' });

  // glass canopy on steel arms
  const GH = E0 + 0.45, D = 2.6, frame = C('#8a8c8c', { rough: 0.5, metal: 0.2, detail: 0.2 });
  for (const [f, s0, s1] of [[fe, G0, fe.len], [fc, -0.6, fc.len + 1.2]] as const) {
    const n = Math.round((s1 - s0) / 1.4), w = (s1 - s0) / n;
    m.use(frame);
    for (let i = 0; i <= n; i++) m.box(f, s0 + i * w - 0.03, GH, 0, s0 + i * w + 0.03, GH + 0.1, D, 45);
    m.box(f, s0, GH, D - 0.08, s1, GH + 0.12, D, 51);
    m.use(lod === 0 ? S('glass-clear', '#a8b8b4') : CANOPY[0]);
    flat(m, f, s0, s1, 0, D, GH + 0.11); flat(m, f, s0, s1, 0, D, GH + 0.09, true);
  }
  const lc = fc.len / 2;
  m.use(frame); m.box(fc, lc - 2.4, GH - 0.1, D - 0.3, lc + 2.4, GH + 0.16, D + 0.08, 63);
  letters(m, lod, fc, lc, GH + 0.18, 3.9, 0.48, D - 0.1, 'CITY HOUSE', '#a0a09c', { glow: 1.3, weight: 600, back: '#3a3a3a' });

  for (const [f, s0, s1, sd] of [[fe, G0, C1 - 0.38, 80], [fe, C1 + 0.38, C2 - 0.38, 82], [fc, 0.3, fc.len, 81]] as const) {
    mezzGlass(m, lod, f, s0, s1, MB1, sd);
    mezzGlass(m, lod, f, s0, s1, E1, sd + 5, true, MB0);
  }
  if (lod) {
    for (const [f, s0] of [[fe, G0], [fc, 0]] as const) farGlass(m, f, s0, Y, f.len, E1, 0, { room: 'lobby', lit: 0.7, kelvin: 3200, bars: [Math.round(f.len / 1.5), 1], frameColor: '#34363a' });
    return;
  }
  frontage(m, fe, G0, C1 - 0.38, Y, E1, 0, [dc + 0.4], { pitch: 1.5, rows: [Y + 3.0], frame: M.steel });
  for (const [f, s0, s1] of [[fe, C1 + 0.38, C2 - 0.38], [fc, 0.3, fc.len]] as const) {
    m.use(K.plinth); m.box(f, s0, WALK, -0.2, s1, 0.6, 0.08, 17);
    glaze(m, f, s0, s1, 0.6, E1, 0, { pitch: 1.5, rows: [Y + 3.0] });
  }
  m.use(K.paving); m.box(fe, G0, WALK, 0, C1, Y, 0.8, 29);
  m.use(S('fabric', '#3a3a3a')); flat(m, fe, dc - 0.8, dc + 1.6, 0.05, 0.75, Y + 0.01);
  m.sign(fe, C2 - 0.34, 1.85, C2 + 0.34, 2.05, 0.43, { text: 'CITY', color: '#eeeeea', glow: 0.6 });
  m.sign(fe, C2 - 0.34, 1.63, C2 + 0.34, 1.83, 0.43, { text: 'HOUSE', color: '#eeeeea', glow: 0.6 });
  banner(m, fe, C1, 0.8, 0.7, 2.3, 0.4, 'tall2', 7);
  put(m, binModule(m), fe, 0.6, WALK, 1.0);
  const bu = TU1 - 8.5, bv = RV - G0 + 0.5;
  // wall of the lobby along the passage
  const pw = F([bu, IE2[1] - 0.05], [IE2[0], IE2[1] - 0.05]);
  clad(m, 0, pw, 0, 0, pw.len, E1, 0, CL.in, fit(0, pw.len, 0, PH));
  const plan: Vec2[] = [IE2, [bu, IE2[1]], [bu, bv], [IN.e, bv], IE1];
  behindGlass(m, 0.4, 0.55, '#ffdcb4', () => lobby(m, plan, Y, E1 - 0.05, fe, fc));
  behindGlass(m, 0.45, 0.4, '#ffe0bc', () => mezzanine(m, plan, E1, [0, 1, 2], 3));
  m.light({ pos: at(fe, dc, E0 - 0.2, 1.4), color: '#ffdcb0', intensity: 0.9, range: 9, live: true });
  m.light({ pos: at(fc, lc, E0 - 0.2, 1.4), color: '#ffdcb0', intensity: 0.8, range: 8, live: true });
}

// ---------- rear lane ----------
function rear(m: HeroMesh, lod: Lod) {
  const f = F([TU0, TRV], [TU1, TRV]), L = f.len, w = L / 8;
  // the eastern half is hidden by the neighbouring podium
  const vis = 5.2 - TU0, P0 = 2.7, G0 = 5.0, G1 = 9.9;
  m.use(K.white);
  m.rect(f, vis, 0, L, POD);
  const holes = [[0.4, SL0, vis - 0.4, SL1]];
  for (let i = 0; i * w + 1.5 < vis; i++) holes.push([i * w + 0.35, G0, Math.min((i + 1) * w - 0.35, vis - 0.3), G1]);
  holed(m, f, 0, P0, vis, POD, 0, holes);
  const n = Math.round((vis - 0.8) / 1.3);
  if (lod === 0) for (let i = 0; i < n; i++) m.place(slotModule(m, (vis - 0.8) / n, 'slotR', false), f, 0.4 + (i * (vis - 0.8)) / n, SL0, 0, { win: slotWin(i, 4) });
  else {
    m.pane(f, 0.4, SL0, vis - 0.4, SL1, lod === 2 ? 0.02 : -0.4, { room: 'office-open', tint: GLASS, lit: 0.5, litShare: 0.3, kelvin: 3200, cell: [(vis - 0.8) / n, 3], frame: [0.2, 0], frameColor: '#cfd0cf', seed: 9, mullion: false });
    if (lod < 2) { m.use(K.white); m.reveal(f, 0.4, SL0, vis - 0.4, SL1, -0.4, 0); }
  }
  for (const [s0, h0, s1, h1] of holes.slice(1)) {
    if (lod < 2) { m.use(K.white); m.reveal(f, s0, h0, s1, h1, -0.25, 0); }
    m.pane(f, s0, h0, s1, h1, lod < 2 ? -0.25 : 0.02, { ...mezzWin(Math.round(s0), hash(s0, 2) < 0.5 ? 0.4 : 0), bars: [Math.max(1, Math.round((s1 - s0) / 1.4)), 4], frameColor: '#3b3e40' });
  }
  // open parking under the deep fascia
  const D = 6;
  if (lod === 2) { m.use(M.void); m.rect(f, 0, 0, vis, P0, -1); return; }
  m.use(K.white); m.box(f, 0, G0 - 0.5, 0, vis, G0, 0.12, 49);
  m.use(K.whiteIn); flat(m, f, 0, vis, -D, 0, P0, true); m.rect(f, 0, 0, vis, P0, -D);
  side(m, f, 0, 0, P0, -D, 0, 1); side(m, f, vis, 0, P0, -D, 0, -1);
  for (let i = 0; i * w < vis - 1; i++) {
    const s = Math.max(0.4, i * w);
    m.use(K.whiteIn); post(m, f, s, -0.4, 0.7, 0.7, 0, P0, 0.04);
    m.use(C('#a8a070', { indoor: 0.12, wear: 0.4 })); post(m, f, s, -0.4, 0.72, 0.72, 0, 1.0, 0.04);
    if (lod === 0 && (i + 1) * w < vis + 1) {
      m.use(E('#eef0ff', 1.2, '#e0e0e0', { indoor: 0.6 })); flat(m, f, s + w / 2 - 0.6, s + w / 2 + 0.6, -3.1, -2.9, P0 - 0.03, true);
      m.use(C('#c8c8c0', { wear: 0.4 })); for (const k of [2.0, 4.4]) flat(m, f, s + k, s + k + 0.1, -D + 0.3, -1.2, WALK + 0.01);
      if (i % 2 === 0) m.light({ pos: at(f, s + w / 2, 2.4, -3), color: '#e8ecff', intensity: 0.6, range: 9 });
    }
  }
  if (lod) return;
  m.use(C('#d0b030')); m.box(f, 1.0, P0 + 0.05, 0, 2.4, P0 + 0.75, 0.04, 29);
  m.sign(f, 1.05, P0 + 0.4, 2.35, P0 + 0.7, 0.07, { text: 'SERVICE LIFT', color: '#202020', glow: 0, weight: 700 });
  m.sign(f, 1.05, P0 + 0.12, 2.35, P0 + 0.36, 0.07, { text: 'Max Height 2.1M', color: '#202020', glow: 0 });
  m.use(M.door); m.rect(f, 8, 0, 10, 2.2, -D + 0.03);
  put(m, hoseModule(m), f, 12, 0.6, -D);
  conduit(m, [at(f, 1, 2.5, -D + 0.06), at(f, vis - 1, 2.5, -D + 0.06)], 0.04, C('#8a3a30', { indoor: 0.25 }));
  put(m, coneModule(m), f, 3, WALK, -0.6); put(m, coneModule(m), f, 15, WALK, -0.9, 0.5);
  const ac = acModule(m);
  put(m, ac, f, vis - 0.8, G0 + 0.6, 0); put(m, ac, f, vis - 0.8, G0 + 1.4, 0);
  pipe(m, f, vis - 0.15, P0, POD, 0.07, M.plantDark);
}

// ---------- small things ----------
function clutter(m: HeroMesh) {
  const f = FRONT, cam = cctvModule(m);
  for (let i = 0; i < 6; i += 2) m.place(cam, f, col(i) + 1.0, CAN0, -2.8);
  m.place(cam, EAST, 5, SOF - 0.01, -2.2); m.place(cam, WEST, 6, CAN0, -2.8);
  put(m, binModule(m), f, col(2) + 1.2, WALK, -3.0);
  conduit(m, [at(f, A + 0.5, CAN0 - 0.06, -REC + 0.5), at(f, B - 0.5, CAN0 - 0.06, -REC + 0.5)], 0.02, M.plantDark);
}
