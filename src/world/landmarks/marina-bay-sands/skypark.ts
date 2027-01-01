import { rng, smoothstep, type MeshBuilder } from '../_kit/kit';
import { BED_Y } from './garden';
import { ablock, DOWN, east, face, faceUV, north, patch, planUV, range, strip, UP } from './geo';
import { CORES, CORE_H, DECK, edgeE, edgeW, eIn, eOut, GARDEN_E, GARDEN_W, LEN, P, PAV_H, PAV_SW, PAVILIONS, POOL0, POOL1, POOL_IN, rotAt, S_LAND, S_LAUNCH, S_LAUNCH0, STRIP_W, hullDepth, stripD, TOWERS, wIn, wOut, type P3 } from './layout';
import { D as M, dressDeck } from './deckdress';
import { skinDeck } from './deckphoto';
import { rebuildDeck } from './mbs-day-rebuild';

const RIM = DECK + 0.6;

/** Squarish section: flat keel and rounded shoulders. Returns rise 0..1. */
const profile = (a: number) => (a < 0.62 ? 0.06 * (a / 0.62) ** 2 : 0.06 + 0.94 * (1 - Math.sqrt(Math.max(0, 1 - ((a - 0.62) / 0.38) ** 2.2))));

/** Hull cross-section at s; k in -1 (west rim) .. 1 (east rim). */
function hullPt(s: number, k: number): P3 {
  const w = edgeW(s), e = edgeE(s), c = (w + e) / 2, hw = (e - w) / 2;
  const a = Math.abs(k);
  const dep = hullDepth(s);
  let q = profile(a);
  if (s < 12) {
    // blend into the chamfered section of the stern
    const f = a <= 0.62 ? 0 : a <= 0.85 ? (0.3 * (a - 0.62)) / 0.23 : 0.3 + (0.7 * (a - 0.85)) / 0.15;
    q = f + (q - f) * smoothstep(4.5, 12, s);
  }
  return P(s, c + k * hw, hullTop(s) - dep * (1 - q));
}
const hullTop = (s: number) => rimY(s) - 0.8;
/** The kerb sinks flush with the deck where the drive route enters and leaves. */
const rimY = (s: number) => DECK + 0.6 * smoothstep(0, 6, s) * (1 - smoothstep(S_LAUNCH0 + 6, S_LAUNCH, s));

function stations(b: MeshBuilder): number[] {
  const n = b.pick(50, 28, 7);
  const st = range(9, 257, n);
  const head = [0, 1.5, 4.5, 7], tail = [264, 271, 278, 285, 292, 300, 306, 312, 316, 320, 323, 326, 329, 332, 335, 337, 338.6, 339.6, 340.3, LEN];
  if (b.lod === 2) return [0, 1.5, 4.5, ...st, 292, 312, 326, 335, LEN];
  return [...head, ...st, ...(b.lod ? tail.filter((_, i) => i % 2 || i > tail.length - 2) : tail)];
}

export function buildSkyPark(b: MeshBuilder) {
  const st = stations(b);
  const ks = b.pick([-1, -0.99, -0.96, -0.91, -0.85, -0.78, -0.7, -0.62, -0.45, -0.25, 0], [-1, -0.97, -0.92, -0.85, -0.74, -0.62, 0], [-1, -0.85, -0.62, 0]);
  const K = [...ks, ...ks.slice(0, -1).reverse().map((k) => -k)];
  const across = new Map<number, number>();
  let acc = 0;
  K.forEach((k, i) => { if (i) { const p = hullPt(150, K[i - 1]), q = hullPt(150, k); acc += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } across.set(k, acc); });
  const wash = (s: number) => Math.max(0.28, ...TOWERS.map((t) => 1.35 * Math.exp(-((Math.max(0, Math.abs(t.s - s) - 15) / 38) ** 2))));
  const o = P(0, 0, 0), n0 = north(0);
  const sAt = (x: number, z: number) => (x - o[0]) * n0[0] + (z - o[2]) * n0[2];
  const mid = st.filter((s) => s >= 4.5);
  b.shade({ ao: (_x, y) => 0.86 + 0.14 * Math.min(1, Math.max(0, (y - (DECK - 10)) / 8)), }, () => {
    patch(b, M.hull, mid, K, hullPt, (s, k) => [s, (across.get(k)! / acc) * 50], DOWN);
    // faceted stern: raked, flat-shaded panels closing the south end
    const head = st.filter((s) => s <= 4.5);
    const fk = [-1, -0.85, -0.62, 0, 0.62, 0.85, 1];
    const back = north(0, -1), f: P3 = [back[0], -1, back[2]];
    const uvF = (s: number, k: number): [number, number] => [s * 1.5 + 400, 25 + k * 20];
    for (let i = 0; i < head.length - 1; i++) for (let j = 0; j < fk.length - 1; j++) {
      const q: [number, number][] = [[head[i], fk[j]], [head[i], fk[j + 1]], [head[i + 1], fk[j + 1]], [head[i + 1], fk[j]]];
      faceUV(b, M.hull, q.map(([s, k]) => hullPt(s, k)) as [P3, P3, P3, P3], q.map(([s, k]) => uvF(s, k)) as [[number, number], [number, number], [number, number], [number, number]], f);
    }
    for (const [s, sg] of [[0, -1], [LEN, 1]]) patch(b, M.hull, sg < 0 ? fk : K, [0, 1], (k, v) => { const p = hullPt(s, k); return v ? p : [p[0], hullTop(s) + 0.01, p[2]]; },
      (k, v) => [k * 12, 30 + v * 10], north(s, sg));
  });
  // fascia
  for (const sg of [-1, 1]) {
    const ef = sg < 0 ? edgeW : edgeE;
    patch(b, M.rim, st, [0, 1], (s, v) => P(s, ef(s) + sg * 0.03, v ? rimY(s) : hullTop(s) - 0.1), (s, v) => [s, v * 0.8 + 0.1], east(150, sg));
    if (b.lod < 2) b.shade({ glow: (x, _y, z) => 0.2 + 0.3 * wash(Math.max(0, sAt(x, z) * 1.06)) }, () =>
      patch(b, M.tLed, st, [DECK - 0.45, DECK - 0.25], (s, y) => P(s, ef(s) + sg * 0.08, y + (rimY(s) - RIM)), (s, y) => [s, y], east(150, sg)));
  }
  for (const [s, sg] of [[0, -1], [LEN, 1]]) face(b, M.kerb, P(s, edgeW(s), hullTop(s) - 0.05), P(s, edgeE(s), hullTop(s) - 0.05), P(s, edgeE(s), rimY(s)), P(s, edgeW(s), rimY(s)), north(s, sg));
  rebuildDeck(b, st, () => { skinDeck(b, () => deck(b, st)); dressDeck(b); });
}

function deck(b: MeshBuilder, st: number[]) {
  const base = b.lod === 2 ? M.roofGrey : M.tDeckWood;
  patch(b, base, st, [0, 1], (s, u) => P(s, u ? edgeE(s) : edgeW(s), DECK - 0.04), (s, u) => [s, u ? edgeE(s) : edgeW(s)], UP);
  const ks = st.filter((s) => s >= 4.5 && s <= 323);
  if (b.lod < 2) for (const sg of [-1, 1]) {
    const ef = sg < 0 ? edgeW : edgeE;
    patch(b, M.kerb, ks, [0, 0.5], (s, u) => P(s, ef(s) - sg * u, rimY(s)), planUV, UP);
    patch(b, M.kerb, ks, [0, 1], (s, v) => P(s, ef(s) - sg * 0.5, v ? rimY(s) : DECK - 0.1), (s, v) => [s, v], east(150, -sg));
    for (const [s, q] of [[ks[0], -1], [ks[ks.length - 1], 1]]) face(b, M.kerb, P(s, ef(s), DECK - 0.1), P(s, ef(s) - sg * 0.5, DECK - 0.1), P(s, ef(s) - sg * 0.5, rimY(s)), P(s, ef(s), rimY(s)), north(s, q));
    if (b.near) {
      const rs = st.filter((s) => s > S_LAND - 1.5 && s < 313);
      patch(b, M.rail, rs, [0, 1], (s, v) => P(s, ef(s) - sg * 0.25, rimY(s) + v * 1.2), (s, v) => [s, v], east(150, sg));
      b.tube(M.metal, rs.map((s) => P(s, ef(s) - sg * 0.25, rimY(s) + 1.2)), 0.05, { radial: 4, caps: false });
    }
  }

  // infinity pool in three basins
  const len = (POOL1 - POOL0) / 3;
  for (let i = 0; i < 3; i++) {
    const a = POOL0 + i * len, c = a + len - (i < 2 ? 1.2 : 0), n = b.pick(8, 4, 2);
    strip(b, M.pool, a, c, DECK + 0.08, -18.45, POOL_IN, n);
    if (b.near) strip(b, M.poolEdge, a, c, DECK + 0.02, POOL_IN, POOL_IN + 0.5, n);
  }
  if (b.lod < 2) strip(b, M.tDeckStone, POOL0 - 1, POOL1 + 1, DECK - 0.015, POOL_IN, (s) => stripD(s) - 5.5, b.pick(24, 8));

  // cleared drive strip in timber and stone
  const hw = STRIP_W / 2;
  const sst = [0, ...range(4, LEN - 40, b.pick(60, 24, 8)), ...st.filter((s) => s > LEN - 39)];
  const off = (s: number, u: number) => Math.min(edgeE(s) - 0.05, Math.max(edgeW(s) + 0.05, stripD(s) + u)) - stripD(s);
  patch(b, M.strip, sst, [-hw, hw], (s, u) => P(s, stripD(s) + off(s, u), DECK), (s, u) => [s, off(s, u)], UP);
  if (b.lod < 2) {
    const ls = range(4, 330, b.pick(60, 24));
    for (const sg of [-1, 1]) b.shade({ glow: 0.45 }, () => patch(b, M.ledCool, ls, [-0.05, 0.05], (s, u) => P(s, stripD(s) + off(s, sg * 4.6 + u), DECK + 0.02), (s, u) => [s, u], UP));
    if (b.near) for (let s = S_LAUNCH0 - 4; s < S_LAUNCH; s += 4) for (const sg of [-1, 1]) {
      const c = stripD(s + 3), e = stripD(s) + sg * 3.8;
      b.shade({ glow: 0.3 }, () => face(b, M.ledCool, P(s, e, DECK + 0.02), P(s + 0.6, e, DECK + 0.02), P(s + 3.1, c, DECK + 0.02), P(s + 2.5, c, DECK + 0.02), UP));
    }
  }
  rooftop(b);
}

type F = (s: number) => number;

/** Raised, furnished pavilion running along the arc. `side` is the direction toward the strip. */
function pavilion(b: MeshBuilder, s0: number, s1: number, d0: F, d1: F, h: number, solar: boolean, side: number) {
  const n = Math.max(1, Math.round((s1 - s0) / b.pick(6, 14, 40)));
  const ss = range(s0, s1, n), y1 = DECK + h, sm = (s0 + s1) / 2;
  const len = Math.max(1, Math.round((s1 - s0) / 6)) * 6;
  const inner = side < 0 ? d0 : d1, outer = side < 0 ? d1 : d0;
  for (const [f, sg] of [[d0, -1], [d1, 1]] as [F, number][])
    patch(b, M.cafe, ss, [DECK - 0.05, y1], (s, y) => P(s, f(s), y), (s, y) => [((s - s0) / (s1 - s0)) * len + s0 * 6, Math.max(0, y - DECK)], east(sm, sg));
  for (const [s, sg] of [[s0, -1], [s1, 1]]) {
    const w = Math.max(1, Math.round((d1(s) - d0(s)) / 6)) * 6;
    patch(b, M.cafe, [0, 1], [DECK - 0.05, y1], (u, y) => P(s, d0(s) + (d1(s) - d0(s)) * u, y), (u, y) => [u * w + 600 + s, Math.max(0, y - DECK)], north(s, sg));
  }
  // overhanging roof slab
  const ov = b.lod === 2 ? 0 : 1.2;
  const rs = [s0 - 0.5, ...ss.slice(1, -1), s1 + 0.5];
  const r0 = (s: number) => d0(s) - (side < 0 ? ov : 0.2), r1 = (s: number) => d1(s) + (side > 0 ? ov : 0.2);
  const top = y1 + 0.45;
  strip(b, M.roofGrey, rs[0], rs[rs.length - 1], top, r0, r1, n);
  if (b.lod < 2) {
    patch(b, M.tSoffit, rs, [0, 1], (s, u) => P(s, u ? r1(s) : r0(s), y1), (s, u) => [s, u * 8], DOWN);
    for (const [f, sg] of [[r0, -1], [r1, 1]] as [F, number][]) patch(b, M.cladding, rs, [y1, top], (s, y) => P(s, f(s), y), (s, y) => [s, y], east(sm, sg));
    for (const [s, sg] of [[rs[0], -1], [rs[rs.length - 1], 1]]) face(b, M.cladding, P(s, r0(s), y1), P(s, r1(s), y1), P(s, r1(s), top), P(s, r0(s), top), north(s, sg));
  }
  if (solar) strip(b, M.solar, s0 + 2, s1 - 2, top + 0.12, (s) => d0(s) + 0.8, (s) => d1(s) - 0.8, n);
  else if (b.lod < 2) strip(b, M.lawn, s0 + 1, s1 - 1, top + 0.1, (s) => d0(s) + 0.8, (s) => d1(s) - 0.8, n);
  if (b.lod === 2) return;
  const bays = Math.round(len / 6);
  for (let i = 0; i <= bays; i++) {
    const s = s0 + ((s1 - s0) * i) / bays;
    ablock(b, M.cladding, s, inner(s) + side * 0.15, DECK - 0.05, 0.35, h, 0.35);
  }
  // stone plinth, cove light and timber screen bays
  patch(b, M.stone, ss, [DECK - 0.05, DECK + 0.45], (s, y) => P(s, inner(s) + side * 0.08, y), (s, y) => [s, y], east(sm, side));
  patch(b, M.timber, ss, [DECK, y1], (s, y) => P(s, outer(s) - side * 0.05, y), (s, y) => [s, y], east(sm, -side));
  if (!b.near) return;
  patch(b, M.tLed, ss, [y1 - 0.12, y1 - 0.04], (s, y) => P(s, inner(s) + side * 0.08, y), (s, y) => [s, y], east(sm, side));
  for (let i = 0; i < bays; i++) {
    const a = s0 + ((s1 - s0) * i) / bays, c = s0 + ((s1 - s0) * (i + 1)) / bays, m = (a + c) / 2;
    if (i % 3 === 1) {
      // louvred bay
      for (let s = a + 0.5; s < c - 0.3; s += 0.45) ablock(b, M.timber, s, inner(s) + side * 0.3, DECK, 0.3, h, 0.1, { top: false });
      const p = P(m, inner(m) + side * 0.8, DECK);
      b.at(p[0], DECK, p[2], rotAt(m), () => {
        b.block(M.stone, 0, 0, 0, 0.6, 0.5, c - a - 1.5, { top: M.lawn });
      });
      b.at(p[0], DECK, p[2], rotAt(m), () => b.block(M.leaf, 0, 0.45, 0, 0.5, 0.3, c - a - 1.7, { bevel: 0.12 }));
    } else {
      // mullions and an awning with cafe tables under it
      for (const k of [0.25, 0.5, 0.75]) { const s = a + (c - a) * k; face(b, M.dark, P(s - 0.05, inner(s) + side * 0.05, DECK), P(s + 0.05, inner(s) + side * 0.05, DECK), P(s + 0.05, inner(s) + side * 0.05, y1), P(s - 0.05, inner(s) + side * 0.05, y1), east(s, side)); }
      for (const o of [-1.4, 1.4]) table(b, m + o, inner(m + o) + side * 0.65);
    }
  }
}

function table(b: MeshBuilder, s: number, d: number) {
  const p = P(s, d, DECK);
  b.cylinder(M.dark, p[0], DECK, p[2], 0.05, 0.72, 4, { top: false });
  b.cylinder(M.timber, p[0], DECK + 0.72, p[2], 0.4, 0.05, 8, { bottom: true });
  for (const o of [-0.7, 0.7]) {
    const q = P(s + o, d, DECK);
    b.at(q[0], DECK, q[2], rotAt(s), () => {
      b.block(M.cushion, 0, 0.4, 0, 0.45, 0.1, 0.45, { bottom: true });
      b.block(M.timber, 0, 0, 0, 0.3, 0.4, 0.3, { top: false });
      b.block(M.timber, 0, 0.5, o > 0 ? -0.22 : 0.22, 0.45, 0.4, 0.06);
    });
  }
}

function parasol(b: MeshBuilder, s: number, d: number) {
  const p = P(s, d, DECK);
  b.cylinder(M.red, p[0], DECK + 2.5, p[2], 1.9, 0.7, b.pick(8, 6), { rTop: 0.1, flat: b.near });
  if (b.near) {
    b.shade({ ao: 0.7 }, () => b.cylinder(M.red, p[0], DECK + 2.48, p[2], 1.9, 0.02, 8, { bottom: true, top: false }));
    b.strut(M.dark, [p[0], DECK, p[2]], [p[0], DECK + 3.1, p[2]], 0.05, 4);
    b.cylinder(M.timber, p[0], DECK + 0.7, p[2], 0.55, 0.06, 8, { bottom: true });
  }
}

function core(b: MeshBuilder, s: number, d: number) {
  const p = P(s, d, DECK);
  b.at(p[0], DECK, p[2], rotAt(s), () => {
    if (b.lod === 2) { b.box(M.coreBox, [-4.5, -0.1, -10], [4.5, CORE_H, 10], { top: M.roofGrey }); return; }
    // glazed base under a panelled lift overrun
    b.box(M.cafe, [-4, -0.1, -9.5], [4, 3.6, 9.5], { top: false, fit: true });
    const ch = (x: number, z: number, c: number): [number, number][] => [[-x + c, -z], [x - c, -z], [x, -z + c], [x, z - c], [x - c, z], [-x + c, z], [-x, z - c], [-x, -z + c]];
    b.shade({ glow: (_x, y) => Math.max(0.3, 1.6 - (y - 3.6) / 5) }, () => b.extrude(M.coreBox, ch(4.5, 10, 0.3), 3.6, CORE_H, { top: M.roofGrey, bottom: M.tSoffit, smooth: 0, rows: 3 }));
    b.extrude(M.coreBox, ch(5.6, 11, 0.4), 3.4, 3.8, { bottom: M.tSoffit, smooth: 0 });
    if (!b.near) return;
    b.extrude(M.metal, ch(4.55, 10.05, 0.3), CORE_H - 0.15, CORE_H + 0.1, { top: false, bottom: true, smooth: 0 });
    for (let z = -7.5; z <= 7.6; z += 2.5) b.block(M.coreBox, 4.55, 3.8, z, 0.2, CORE_H - 4, 0.18);
    b.block(M.tPlant, 0, CORE_H, 3, 4, 0.8, 6);
    b.block(M.metal, 1.5, CORE_H, -5, 2, 1.2, 3);
    for (const x of [-4, 4]) for (let z = -9.5; z <= 9.6; z += 3.8) b.block(M.dark, x, 0, z, 0.25, 3.4, 0.25);
    b.box(M.tLed, [4.8, 3.3, -10], [5, 3.4, 10], { bottom: true, top: false });
    // door surround
    for (const z of [-3, 3]) b.block(M.bronze, 4.05, 0, z, 0.15, 3, 0.2);
    b.box(M.bronze, [4, 3, -3], [4.2, 3.2, 3]);
  });
}

function bed(b: MeshBuilder, a: number, c: number, d0: F, d1: F) {
  const n = Math.max(1, Math.round((c - a) / b.pick(8, 16, 60)));
  strip(b, M.lawn, a, c, BED_Y, d0, d1, n);
  if (b.lod === 2) return;
  const ss = range(a, c, n);
  for (const [f, sg] of [[d0, -1], [d1, 1]] as [F, number][]) {
    patch(b, M.curb, ss, [DECK - 0.05, BED_Y + 0.05], (s, y) => P(s, f(s), y), (s, y) => [s, y], east((a + c) / 2, sg));
    strip(b, M.curb, a, c, BED_Y + 0.05, (s) => f(s) - sg * 0.25, f, n);
  }
  for (const [s, sg] of [[a, -1], [c, 1]]) face(b, M.curb, P(s, d0(s), DECK - 0.05), P(s, d1(s), DECK - 0.05), P(s, d1(s), BED_Y + 0.05), P(s, d0(s), BED_Y + 0.05), north(s, sg));
}

function rooftop(b: MeshBuilder) {
  const R = rng('skypark');
  for (const c of CORES) core(b, c.s, c.d);
  pavilion(b, PAV_SW[0], PAV_SW[1], wOut, (s) => wIn(s) - 1.2, 4, false, 1);
  for (const [a, c, sol] of PAVILIONS) pavilion(b, a, c, (s) => eIn(s) + 1.2, eOut, PAV_H, sol, -1);

  bed(b, GARDEN_E[0], GARDEN_E[1], eIn, eOut);
  bed(b, POOL1 + 1.5, CORES[1].s - 10.5, (s) => wOut(s) - 0.5, wIn);
  bed(b, GARDEN_W[0], GARDEN_W[1], wOut, wIn);
  bed(b, 57.8, POOL0 - 1, () => -17.8, wIn);
  for (const c of CORES) bed(b, c.s - 10.5, c.s + 10.5, () => -18.4, () => -16.6);
  for (const c of [84, 112, 150, 171, 203]) bed(b, c - 1.5, c + 9.5, () => POOL_IN + 1.9, () => POOL_IN + 3.3);

  // low continuous hedge tying the eastern garden together; real shrubs cover it up close
  const mound = !b.near;
  const hs = range(GARDEN_E[0] + 1, GARDEN_E[1] - 1, b.pick(60, 24, 10));
  const hh = (s: number) => (1.6 + 0.4 * Math.sin(s * 0.7)) * Math.min(1, (s - GARDEN_E[0]) / 6, (GARDEN_E[1] - s) / 6);
  if (mound) b.shade({ ao: 0.8 }, () => patch(b, M.leaf, hs, [0, 0.25, 0.5, 0.75, 1], (s, u) => P(s, eIn(s) + 3 + (eOut(s) - eIn(s) - 3.5) * u, BED_Y - 0.1 + Math.sin(Math.PI * u) * hh(s)), (s, u) => [s, u * 8], UP));

  // mound under each western grove
  for (const [a, c] of mound ? [[58, POOL0 - 1], [POOL1 + 1.5, CORES[1].s - 10.5], GARDEN_W] : [])
    b.shade({ ao: 0.8 }, () => patch(b, M.leaf, range(a + 0.5, c - 0.5, b.pick(10, 5, 2)), [0, 0.25, 0.5, 0.75, 1],
      (s, u) => P(s, wOut(s) + 0.3 + (wIn(s) - wOut(s) - 0.8) * u, BED_Y - 0.1 + Math.sin(Math.PI * u) * (2 + 0.5 * Math.sin(s)) * Math.min(1, (s - a) / 4, (c - s) / 4)), (s, u) => [s, u * 8], UP));
  // Palms, trees and shrubs come from planting.ts.

  if (b.lod === 2) return;
  for (let i = 0; i < 6; i++) { const s = 291 + i * 3.4; parasol(b, s, Math.min(wIn(s) - 0.5, (wIn(s) + wOut(s)) / 2 - (i % 2))); }
  for (const s of [100, 126, 131, 186, 191]) parasol(b, s, POOL_IN + 2.8);
  if (!b.near) return;
  // loungers along the pool
  for (let s = POOL0 + 8; s < POOL1 - 4; s += 1.7) {
    if (Math.abs(((s - POOL0) % 48.7) - 24) > 16) continue;
    const p = P(s, POOL_IN + 1.15, DECK), v = R();
    b.at(p[0], DECK, p[2], rotAt(s), () => {
      const w = v < 0.15 ? M.red : M.cushion;
      b.block(M.timber, 0, 0.15, 0, 1.3, 0.15, 0.65);
      b.block(w, -0.1, 0.3, 0, 1.1, 0.1, 0.65);
      face(b, w, [0.45, 0.38, -0.32], [0.45, 0.38, 0.32], [0.75, 0.85, 0.32], [0.75, 0.85, -0.32], [-1, 0.5, 0]);
      face(b, M.timber, [0.5, 0.3, -0.32], [0.5, 0.3, 0.32], [0.77, 0.85, 0.32], [0.77, 0.85, -0.32], [1, -0.5, 0]);
    });
  }
  // bollard lights along both sides of the strip
  for (let s = 12; s < 304; s += 8) for (const sg of [-1, 1]) {
    const p = P(s, stripD(s) + sg * (STRIP_W / 2 + 1), DECK);
    b.cylinder(M.dark, p[0], DECK - 0.05, p[2], 0.12, 0.8, 6);
    b.cylinder(M.tLed, p[0], DECK + 0.55, p[2], 0.13, 0.12, 6, { top: false });
  }
}
