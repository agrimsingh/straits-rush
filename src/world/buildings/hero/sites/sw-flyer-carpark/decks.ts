// The two open parking decks: parapet bands, railings, columns, beams and the lit interior.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { art, band, C, lit, litBand, M, NIGHT, paint } from './look';
import { batten, car, railing, rngAt, wallPack, xz } from './parts';
import { B0, B1, C0, C1, D, E, EDGE, F as frame, G0, GATES, KERB, L, L1, MIDC, NE, NEDGE, NW, R0, rectR, ROOF, RU0, RU1, RV0, RV1, SE, sides, SW, TOP, TU0, TU1 } from './plan';

interface Face {
  f: HeroFrame; s0: number; s1: number;
  /** 2 main front, 1 side, 0 rear. */
  q: 0 | 1 | 2;
  /** Solid upstands without railings, as on the north end. */
  solid?: boolean;
  /** Depth of the modelled interior. */
  deep: number;
  /** Stretches where the upper deck is missing. */
  gaps?: [number, number][];
  /** Stretches left open at ground level. */
  open?: [number, number][];
  seed: number;
  bay?: number;
}

const TONES: Hex[] = [C.cool, C.cool, C.neutral, '#d4e2f0'];
const LEVELS = [0.65, 0.85, 1.0, 0.8];
const K = NIGHT.deck;
/** Fittings in an 8 x 8 m bay: across, inward. Matches LAMPS in the tile script. */
const LAMPS = [[2, 2.6], [6, 2.6], [4, 6.2]];

/** Slab edge with a chamfered lower arris. */
function edge(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, face: HeroSurface, rich: boolean, back = 0.3) {
  k.use(face);
  if (k.near && rich) {
    k.rect(f, s0, h0 + 0.05, s1, h1, 0);
    k.use(M.white); k.quad(k.p(f, s0, h0, -0.05), k.p(f, s1, h0, -0.05), k.p(f, s1, h0 + 0.05, 0), k.p(f, s0, h0 + 0.05, 0));
    k.use({ ...M.white, glow: 0.06, glowColor: C.cool }); k.floor(f, s0, -back, s1, -0.05, h0, true);
  } else {
    k.rect(f, s0, h0, s1, h1, 0);
    if (!k.far) { k.use(M.white); k.floor(f, s0, -back, s1, 0, h0, true); }
  }
  if (k.far) return;
  k.use(M.white); k.floor(f, s0, -back, s1, 0, h1);
  k.use(rich && k.near ? { ...M.inner, glow: 0.12, glowColor: C.cool } : M.inner); k.box(f, s0, h0, -back, s1, h1, 0, 2);
}

/** Vertical quad across the frame at s, from the outer depth d1 inward to d0. */
function cross(k: Kit, f: HeroFrame, s: number, d0: number, d1: number, h0: number, h1: number, dir: number) {
  const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
  k.quad(k.p(f, s, h0, a), k.p(f, s, h0, b), k.p(f, s, h1, b), k.p(f, s, h1, a));
}

function column(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, d: number, rich: boolean, inside = false) {
  const w = 0.32;
  if (!k.near || !rich) { k.use(inside ? M.inner : M.col); k.box(f, s - w, h0, d - 0.64, s + w, h1, d, k.near ? 15 : 13); return; }
  const side = lit('colside', inside ? '#70716e' : '#9a9c9a', (inside ? 0.45 : 0.36) * K, C.cool, { ao: inside ? 0.7 : 0.85 });
  k.use(side); cross(k, f, s + w, d - 0.64, d - 0.05, h0, h1, 1); cross(k, f, s - w, d - 0.64, d - 0.05, h0, h1, -1);
  if (inside) k.rect(f, s - w + 0.05, h0, s + w - 0.05, h1, d);
  else { k.use(M.col); k.rect(f, s - w + 0.05, h0, s + w - 0.05, h1, d); }
  k.use(inside ? M.inner : M.col);
  k.quad(k.p(f, s - w, h0, d - 0.05), k.p(f, s - w + 0.05, h0, d), k.p(f, s - w + 0.05, h1, d), k.p(f, s - w, h1, d - 0.05));
  k.quad(k.p(f, s + w - 0.05, h0, d), k.p(f, s + w, h0, d - 0.05), k.p(f, s + w, h1, d - 0.05), k.p(f, s + w - 0.05, h1, d));
  k.box(f, s - w, h0, d - 0.64, s + w, h1, d, 2);
}

/** Interior of one bay on one level. */
function interior(k: Kit, F: Face, a: number, b: number, lvl: number, i: number, clear = false) {
  const { f, q, deep } = F, fl = lvl ? L1 : G0, ce = lvl ? C1 : C0, r = rngAt(F.seed * 100 + i, lvl);
  const tone = r.pick(TONES), g = r.pick(LEVELS) * (r.chance(0.06) ? 0.45 : 1), w = b - a;
  if (!k.near) {
    k.use(k.far ? { mat: 'paint', tint: '#2e2e2c', glow: 0.5 * K, glowColor: C.cool } : art('bayfar', 0.6 * g * K, tone, { tint: '#2e2e2c', bounce: 0 }));
    k.rect(f, a, fl, b, ce, k.far ? -0.3 : -Math.min(deep, 3));
    return;
  }
  const rows = Math.max(1, Math.round(deep / 8)), rd = deep / rows;
  for (let j = 0; j < rows; j++) {
    const d1 = -j * rd, d0 = d1 - rd, gj = g * K * (j ? 0.75 : 1);
    k.use(lit('soffit', j ? '#66676a' : '#80817f', 0.5 * gj, tone)); k.floor(f, a, d0, b, d1, ce, true);
    k.use(art('lots', 0.45 * gj, tone, { tint: '#4c4b48', bounce: 0.08, ao: 0.8 })); k.floor(f, a, d0, b, d1, fl);
    if (q > 0 || j === 0) for (const [x, y] of LAMPS) batten(k, f, a + (w * x) / 8, ce, d1 - (rd * y) / 8, tone);
    if (j === 0 && q > 0) k.light(k.p(f, a + w * 0.5, ce - 0.5, d1 - 3), tone, 0.35 * g, 7);
    // Downstand beam along the column line.
    if (q > 0) {
      k.use(lit('beamside', '#66676a', 0.45 * gj, tone));
      cross(k, f, a + 0.2, d0, d1 - (j ? 0 : 0.3), ce - 0.45, ce, 1); cross(k, f, a - 0.2, d0, d1 - (j ? 0 : 0.3), ce - 0.45, ce, -1);
      k.use(M.beam); k.box(f, a - 0.2, ce - 0.45, d0, a + 0.2, ce, d1 - (j ? 0 : 0.3), 32);
    }
    // Parked cars.
    if (q > 0 && !clear) for (let c = 0; c < 3; c++) {
      if (!r.chance(j ? 0.3 : 0.32)) continue;
      car(k, f, a + w * ((0.3 + 7.4 * (c + 0.5) / 3) / 8), fl, d1 - rd * 0.36, r, r.chance(0.6) ? Math.PI : 0);
    }
  }
  if (q === 2) {
    if (i > 0) column(k, f, a, fl, ce - 0.45, -rd + 0.3, true, true);
  }
}

function face(k: Kit, F: Face) {
  const { f, s0, s1, q, solid } = F, rich = q === 2;
  const n = Math.max(1, Math.round((s1 - s0) / (F.bay ?? 8.1))), w = (s1 - s0) / n;
  const up = solid ? 0.55 : 0, kerb = solid ? 1.0 : KERB;
  const inGap = (x: number) => !!F.gaps?.some(([a, b]) => x > a && x < b);
  const isOpen = (x: number) => !!F.open?.some(([a, b]) => x > a && x < b);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w, c = a + w / 2, r = rngAt(F.seed, i), tone = [0.98, 1, 1.01][r.int(0, 2)];
    const lit1 = (q === 2 && F.seed === 1) || (q > 0 && (i % 2 === F.seed % 2 || n === 1));
    edge(k, f, a, b, R0, TOP, lit1 ? litBand() : band('par', tone), rich);
    if (lit1) wallPack(k, f, c, TOP - 0.5);
    edge(k, f, a, b, B0, B1 + up, band('mid', tone), rich);
    if (!isOpen(c)) {
      k.use(band('kerb', tone * 0.95)); k.rect(f, a, -0.3, b, kerb);
      if (!k.far) { k.use(M.white); k.floor(f, a, -0.25, b, 0, kerb); k.use(M.inner); k.box(f, a, 0, -0.25, b, kerb, 0, 2); }
      if (!solid && q > 0) railing(k, f, a, b, kerb, 0.06, 0.75, rich);
    }
    if (!solid && q > 0) railing(k, f, a, b, B1, 0.06, 0.85, rich);
    if (q > 0) railing(k, f, a, b, TOP, -0.12, 0.7, false);
    interior(k, F, a, b, 0, i, isOpen(c));
    if (!inGap(c)) interior(k, F, a, b, 1, i);
    else if (k.near) {
      for (const [d0, d1] of [[-F.deep / 2, 0], [-F.deep, -F.deep / 2]]) {
        k.use(lit('soffit', '#80817f', 0.5 * K, C.cool)); k.floor(f, a, d0, b, d1, C1, true);
        for (const [x, y] of LAMPS) batten(k, f, a + (w * x) / 8, C1, d1 - ((d1 - d0) * y) / 8);
      }
      k.light(k.p(f, c, C1 - 0.6, -3), C.cool, 0.5, 8);
    }
    if (i > 0 && !k.far) { column(k, f, a, G0, C0, -0.25, rich); column(k, f, a, L1, C1, -0.25, rich); }
  }
  if (k.lod === 1) {
    // Close the shallow recess of the mid LOD.
    k.use(M.soffit); k.floor(f, s0, -3, s1, 0, C0, true); k.floor(f, s0, -3, s1, 0, C1, true);
    k.use(M.floor); k.floor(f, s0, -3, s1, 0, G0); k.floor(f, s0, -3, s1, 0, L1);
  }
}

/** Vehicle ramp behind the northern bays. */
function ramp(k: Kit) {
  if (k.far) return;
  const f = E, d0 = -RV1, d1 = -RV0, H = (u: number) => L1 + ((G0 - L1) * (u - RU0)) / (RU1 - RU0);
  const n = k.near ? 8 : 2;
  for (let i = 0; i < n; i++) {
    const a = RU0 + ((RU1 - RU0) * i) / n, b = RU0 + ((RU1 - RU0) * (i + 1)) / n, ha = H(a), hb = H(b);
    k.use(lit('pool', '#6a6966', 0.4 * K, C.cool)); k.quad(k.p(f, a, ha, d1), k.p(f, b, hb, d1), k.p(f, b, hb, d0), k.p(f, a, ha, d0));
    k.use(M.soffit); k.quad(k.p(f, a, ha - 0.4, d0), k.p(f, b, hb - 0.4, d0), k.p(f, b, hb - 0.4, d1), k.p(f, a, ha - 0.4, d1));
    k.use(lit('rampside', '#8e9090', (i % 2 ? 0.25 : 0.4) * K, C.cool, { ao: 0.85, bounce: 0.15 }));
    k.quad(k.p(f, a, ha - 0.4, d1), k.p(f, b, hb - 0.4, d1), k.p(f, b, hb + 0.8, d1), k.p(f, a, ha + 0.8, d1));
    k.quad(k.p(f, a, ha + 0.8, d1), k.p(f, b, hb + 0.8, d1), k.p(f, b, hb + 0.8, d1 - 0.25), k.p(f, a, ha + 0.8, d1 - 0.25));
    k.quad(k.p(f, b, hb, d1 - 0.25), k.p(f, a, ha, d1 - 0.25), k.p(f, a, ha + 0.8, d1 - 0.25), k.p(f, b, hb + 0.8, d1 - 0.25));
    k.quad(k.p(f, a, ha - 0.4, d0), k.p(f, b, hb - 0.4, d0), k.p(f, b, hb + 1, d0), k.p(f, a, ha + 1, d0));
    if (k.near) { k.use(M.rail); k.stick(f, [a, ha + 1.1, d1 - 0.12], [b, hb + 1.1, d1 - 0.12], 0.03, 4); k.box(f, a, ha + 0.8, d1 - 0.15, a + 0.05, ha + 1.1, d1 - 0.1, 13); }
  }
  // Landing from the tower side.
  k.use(M.col); k.box(f, TU1, L1 - 0.4, d0, RU0, L1 + 0.8, d1, 49);
}

function gate(k: Kit, f: HeroFrame, c: number) {
  if (k.far) return;
  k.use(art('entry', 0.5)); k.rect(f, c - 1.5, B0 + 0.12, c + 1.5, B0 + 0.72, 0.03);
  if (!k.near) return;
  k.use(art('hazard', 0)); k.box(f, c - 3, 2.3, -1.3, c + 3, 2.55, -1.2, 63);
  k.use(M.dark); for (const x of [c - 2.5, c + 2.5]) k.box(f, x, 2.55, -1.27, x + 0.03, C0, -1.23, 15);
  k.use(M.step); k.box(f, c - 0.4, G0, -6, c + 0.4, G0 + 0.15, -2, 31);
  k.use(paint('#b89a40')); k.box(f, c - 0.18, G0, -3.2, c + 0.18, 1.2, -2.8, 31);
  k.use(paint('#b04a40')); k.box(f, c + 0.18, 1.0, -3.03, c + 3.2, 1.08, -2.97, 63);
  k.spill(k.p(f, c, 2.8, -1), C.cool, 1.2, 9);
}

export function decks(k: Kit) {
  const [, N, W, S] = sides(0, 0, L, D);
  const east = (v: number): HeroFrame => ({ ...E, o: xz(E, 0, -v) });
  const deepE = 16;
  face(k, { f: east(EDGE), s0: SE[2], s1: MIDC[0], q: 2, deep: deepE, seed: 1, open: [[22, 30]] });
  face(k, { f: east(EDGE), s0: MIDC[2], s1: TU0, q: 2, deep: deepE, seed: 2 });
  face(k, { f: east(NEDGE), s0: TU1, s1: NE[0], q: 2, deep: 14, seed: 3, gaps: [[TU1, 114]], open: [[TU1, 96]] });
  face(k, { f: N, s0: NE[3], s1: NW[1], q: 1, solid: true, deep: 7, seed: 4, bay: 13 });
  // West face: s = L - u.
  const ws = (u: number) => L - u;
  const wn = Math.round((NW[0] - SW) / 8.1), ww = (NW[0] - SW) / wn;
  const gates = GATES.map((g) => ws(NW[0]) + (Math.floor((NW[0] - g) / ww) + 0.5) * ww);
  face(k, { f: W, s0: ws(NW[0]), s1: ws(SW), q: 0, deep: 8, seed: 5, open: gates.map((g) => [g - 1, g + 1]) });
  for (const g of gates) gate(k, W, g);
  // South face: s = D - v.
  face(k, { f: S, s0: D - 11.5, s1: D - SE[3], q: 1, deep: 8, seed: 6 });
  face(k, { f: { ...S, o: [S.o[0] - S.n[0] * SW, S.o[1] - S.n[1] * SW] }, s0: 0, s1: D - 32, q: 0, deep: 6, seed: 7 });
  ramp(k);

  // Core of the decks, closed behind the modelled rows.
  if (k.near) {
    const core = sides(8, EDGE + deepE, L - 7, D - 8);
    core.forEach((f, i) => {
      const n = Math.max(1, Math.round(f.len / 8)), w = f.len / n;
      for (let j = 0; j < n; j++) for (const [a, b] of [[G0, C0], [L1, C1]]) {
        k.use(art('inner', (i === 0 ? 0.5 : 0.35) * K * LEVELS[(j + (a > 1 ? 1 : 0)) % 4], TONES[j % 4], { tint: '#444444', bounce: 0.1, ao: 0.7 })); k.rect(f, j * w, a, (j + 1) * w, b);
        if (i === 0 && j > 0) column(k, f, j * w, a, b, 0.5, true, true);
      }
    });
    // Close the view along the decks past the ends of the inner block.
    const end = frame(9.6, EDGE + 0.3, 9.6, EDGE + deepE);
    for (const [a, b] of [[G0, C0], [L1, C1]]) {
      for (let j = 0; j < 2; j++) {
        k.use(art('inner', (j ? 0.4 : 0.5) * K, TONES[j], { tint: '#444444', bounce: 0.1, ao: 0.7 })); k.rect(end, (j * end.len) / 2, a, ((j + 1) * end.len) / 2, b);
      }
      column(k, end, end.len / 2, a, b, 0.6, true, true);
      for (const s of a > 1 ? [3.5, 10.5] : [4.2, 12.5]) car(k, end, s, a, 2.9, rngAt(77 + s, a), s > 8 ? Math.PI : 0);
    }
    // Fill the strips behind the cores.
    k.use(M.soffit); k.cap(rectR(0.3, NEDGE + 0.3, L - 0.3, D - 0.3), C1 + 0.05, true);
    k.use(M.floor); k.cap(rectR(0.3, NEDGE + 0.3, L - 0.3, D - 0.3), G0 - 0.03);
    k.use(M.inner); k.prism(rectR(SW + 0.3, 11.5, 9.5, 32), -0.3, C1);
  } else if (k.far) {
    k.use(M.white); k.cap(rectR(0, EDGE, L, D), ROOF - 0.05);
  }
  // End walls where the northern deck steps back.
  if (!k.far) {
    k.use(M.white);
    k.box(E, NE[0] - 0.3, -0.3, -NEDGE - 0.3, NE[0], TOP, -NEDGE, 13);
  }
}
