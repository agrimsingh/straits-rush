// Seven-storey podium: deep folded frames at the south-west end, a blue fin band over the colonnade.
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { AMBER, BACK, BOT, clipRect, clipSeg, coat, comb, painted, WARM, coated, DECK, family, FIN, FRONT, glint, GREYS, K, L0, LAMPS, LEDGE, LEFT, lerp, LOOK, M, NE, NW, pill, PLINTH, RIGHT, rng, SE, shift, shrub, SOFFIT, SW, tiled, tone, TOP, tree, turned, W, xz } from './kit';
import { lattice, OCH, OLOW, OU0, OU1, OV0, OV1 } from './office';
import { conduit, drain, prop } from './props';
import { cove, hexWall, lobby } from './rooms';
import { balustrade, colonnade, daylight, endFront, entrance, fascia, groundBay, passage, plinthFace, pots, STREET, UNDER_D, undercroft, vSign } from './street';
import { RV0, RV1 } from './tower';

const U0 = -82.5, U1 = 82, V0 = -15.8, V1 = 15.8, BAND1 = 12.8;
/** Where the long faces meet the office chamfers. */
const UE = OLOW - OCH;
const PIER = coat(LOOK.frame, 0.6, 0.02, { wear: 0.12, detail: 0.25, weather: 0.3, bounce: LOOK.lift, age: 0.2 });
const PIERS = family(PIER, 0.02, 5);
const PIER_FOOT = coat(LOOK.frame, 0.62, 0.02, { wear: 0.3, detail: 0.35, weather: 0.4, bounce: LOOK.lift, age: 0.4 });
/** Reveals of the folded frames, which the sun reaches only at a slant. */
const FLANK = coat(tone(LOOK.frame, 0.86), 0.62, 0.02, { wear: 0.12, detail: 0.25, weather: 0.3, bounce: LOOK.lift * 1.3, joints: [0, 1.75, 0.02, 0.4] });
const UNDER = coat(tone(LOOK.frame, 0.8), 0.65, 0.02, { wear: 0.1, detail: 0.2, bounce: LOOK.lift * 1.3 });
const JAMB = coat(tone(LOOK.frame, 0.95), 0.6, 0.02, { wear: 0.1, detail: 0.2, weather: 0.2, bounce: LOOK.lift * 1.3, joints: [1.5, 1.5, 0.02, 0.45] });
const FACET = coat(tone(LOOK.frame, 0.8), 0.6, 0.02, { wear: 0.1, detail: 0.2, bounce: LOOK.lift });
const FACET2 = coat(tone(LOOK.frame, 0.94), 0.6, 0.02, { wear: 0.1, detail: 0.2, bounce: LOOK.lift });
const JOINT = coat(tone(LOOK.frame, 0.8), 0.7, 0, { bounce: LOOK.lift });
/** The chamfered nose of each transom, jointed every panel. */
const NOSE = coat(tone(LOOK.frame, 1.15), 0.6, 0.02, { wear: 0.08, detail: 0.2, weather: 0.2, bounce: LOOK.lift * 1.3, joints: [1.3, 0, 0.025, 0.6] });
const SEAM = coat(tone(LOOK.bay, 0.62), 0.7, 0, { bounce: LOOK.lift });
const RECESS = family(coat(LOOK.bay, 0.58, 0.05, { wear: 0.2, detail: 0.4, bounce: LOOK.lift }), 0.05, 6);
const BAYS = ['bay', 'bay2'].map((tile) => tiled(tile, LOOK.bay, { bounce: LOOK.lift * 1.3, sculpt: { tile, recess: [0.35, 0.45] } }));
const CLAD = tiled('clad', LOOK.clad, { age: 0.3 });
/** Pleated cladding: facets facing up and down, in six strengths from the flat stretch to the folded one, which faces the low sun. */
const STEPS = 5;
const PLEAT = Array.from({ length: STEPS + 1 }, (_, i) => { const q = i / STEPS, base = lerp(1, 0.84, q); return [1, -1].map((g) => tiled('clad', tone(LOOK.clad, base * (1 + g * LOOK.pleat * (0.2 + 0.8 * q))), { age: 0.1, bounce: LOOK.bounce * (g > 0 ? 1 : 1.1) })); });
const BLADE = coat(tone(LOOK.rib, 0.95), 0.6, 0, { wear: 0.06, detail: 0.2, bounce: LOOK.bounce * 1.3 });
const RIB_FOLD = coat(tone(LOOK.rib, 0.82), 0.6, 0, { wear: 0.06, detail: 0.2, bounce: LOOK.bounce * 1.2 });
const CLAD_TONES = family(coat(LOOK.clad, 0.55, 0.05, { wear: 0.15, detail: 0.35, bounce: LOOK.bounce, age: 0.25, joints: [1.5, 2, 0.015, 0.35] }), 0.05, 6);
const cellFlank = (t: number, b: number) => coat(tone(LOOK.clad, t), 0.55, 0.05, { wear: 0.1, detail: 0.3, bounce: LOOK.bounce * b, joints: [1.5, 0, 0.015, 0.3] });
const CELL_FLANKS: [HeroSurface, HeroSurface] = [cellFlank(0.9, 1.2), cellFlank(1.04, 1.1)];
const CLAD_RIB = coat(LOOK.rib, 0.6, 0, { wear: 0.08, detail: 0.2, bounce: LOOK.bounce * 1.3 });
const STONES = family(M.stone, 0.04, 5);
const SOFFITS = family(M.soffit, 0.025, 4);
/** Car-park cladding on the rear, backlit warm at night. */
const GLOW_GREYS = family(coat('#9c9a98', 0.55, 0.08, { wear: 0.15, detail: 0.35, glow: 0.1, glowColor: AMBER }), 0.05, 6);
const GLOW_ROW = coat('#96938f', 0.6, 0.05, { detail: 0.35, glow: 0.35, glowColor: AMBER });
const PGLASS: Hex = '#323c44';

/** Section of a folded pier: a pointed front with softened arrises. */
const sect = (k: K, f: HeroFrame, s: number, h: number, w: number, d0: number, d1: number): Vec3[] =>
  (k.lod ? [[-w, d0], [-w, d1], [w, d1], [w, d0]] : [[-w, d0], [-w, d1 - 0.35], [-w + 0.04, d1 - 0.28], [-w * 0.65, d1 - 0.03], [-w * 0.65 + 0.07, d1], [w * 0.65 - 0.07, d1], [w * 0.65, d1 - 0.03], [w - 0.04, d1 - 0.28], [w, d1 - 0.35], [w, d0]]).map(([a, d]) => k.p(f, s + a, h, d));

/** Kinked pier through stations [s, h, half width], clad in jointed panels. */
function pier(k: K, f: HeroFrame, st: [number, number, number][], d0: number, d1: number) {
  const r = rng(`pier${Math.round(st[0][0] * 10 + f.o[0])}`);
  for (let i = 0; i < st.length - 1; i++) {
    const [sa, ha, wa] = st[i], [sb, hb, wb] = st[i + 1];
    const n = k.lod ? 1 : Math.max(1, Math.round((hb - ha) / (ha > 10 ? 2.3 : 1.5))), gap = k.lod ? 0 : 0.02 / (hb - ha);
    const at = (t: number, g = 0) => sect(k, f, lerp(sa, sb, t), lerp(ha, hb, t), lerp(wa, wb, t) + g, d0, d1 + g);
    for (let j = 0; j < n; j++) {
      const foot = !k.lod && !i && !j && ha <= PLINTH;
      k.use(k.lod ? PIER : foot ? PIER_FOOT : r.pick(PIERS)).loft(at(j / n), at((j + 1) / n - gap));
      if (gap) k.use(JOINT).loft(at((j + 1) / n - gap, -0.012), at((j + 1) / n, -0.012));
    }
  }
}

/** V column carrying a sign panel that floats between its arms. */
function vcol(k: K, f: HeroFrame, s: number, h0: number, h1: number, spread: number, sign?: string) {
  for (const g of [-1, 1]) pier(k, f, [[s + g * 0.55, h0, 0.85], [s + g * spread, h1, 0.85]], -1.8, -0.4);
  const t = 0.7, hm = lerp(h0, h1, t), gap = sign ? 1.15 : 0.6, wm = lerp(0.55, spread, t) - gap, wt = spread - gap, ht = sign ? h1 - 0.25 : h1;
  k.use(PIER).ext(f, [[s - wm + 0.3, hm], [s + wm - 0.3, hm], [s + wm + 0.15, hm + 0.4], [s + wt, ht], [s - wt, ht], [s - wm - 0.15, hm + 0.4]], -1.3, -0.9, !k.lod);
  if (!k.lod) { k.use(JOINT); for (let x = s - wm + 0.6; x < s + wm - 0.3; x += 1.2) k.rect(f, x, hm + 0.1, x + 0.02, ht, -0.89); }
  if (sign) vSign(k, f, s, hm, ht, -0.87);
}

/** One continuous sheet of podium glazing with filtered mullions. */
function sheet(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, d: number, seed: number, o: Partial<HeroWindow> = {}) {
  const r = rng('sheet' + seed), w = b - a;
  const win: HeroWindow = { room: r.pick(['office', 'meeting', 'office-open'] as const), tint: PGLASS, reflect: 0.55, see: 0.9, lit: r.chance(0.65) ? 0.45 : 0, kelvin: r.pick([3000, 3500, 4000]), blind: 0, seed, depth: 7,
    bars: [Math.max(1, Math.round(w / 1.5)), 1], frameColor: '#343c40', grade: { gain: LOOK.glass, chroma: 0.15, steady: 0.2, bar: 0.05 }, ...o };
  k.pane(f, a, h0, b, h1, d, daylight(win));
  if (!k.lod) k.use(M.frame).box(f, a, h0, d, b, h0 + 0.1, d + 0.06, FRONT | TOP);
}

const ROWS = [PLINTH, 4.6, 7.3, 10, 12.8, 15.6, 18.4, 21.2, DECK], G0 = 4.6, G1 = 10;
/** Folded pier: a flat front between two raked cheeks, opening into a diamond at each `node`. */
function folded(k: K, f: HeroFrame, st: [number, number, number][], node: (i: number) => boolean, d0: number, d1: number) {
  const r = rng(`fold${Math.round(st[0][0] * 10 + f.o[0])}`), dm = d1 - Math.min(0.3, (d1 - d0) * 0.4), L = 1.2, FR = 0.6;
  // station: [s, h, half width, half width of the opened diamond]
  const S: [number, number, number, number][] = [];
  st.forEach(([s, h, w], i) => {
    const open = !k.lod && node(i);
    const mid = (j: number): [number, number, number, number] => { const o = st[j], t = Math.min(0.45, L / Math.abs(o[1] - h)); return [lerp(s, o[0], t), lerp(h, o[1], t), lerp(w, o[2], t), 0]; };
    if (open && i > 0) S.push(mid(i - 1));
    S.push([s, h, open ? w + 0.18 : w, open ? w * 0.5 : 0]);
    if (open && i < st.length - 1) S.push(mid(i + 1));
  });
  const sect = ([s, h, w]: [number, number, number, number]): Vec3[] =>
    (k.lod ? [[-w, d0], [-w, d1], [w, d1], [w, d0]] : [[-w, d0], [-w, dm], [-w * FR, d1], [w * FR, d1], [w, dm], [w, d0]]).map(([a, d]) => k.p(f, s + a, h, d));
  for (let i = 0; i < S.length - 1; i++) {
    const A = sect(S[i]), B = sect(S[i + 1]);
    if (k.lod) { k.use(PIER).loft(A, B); continue; }
    const front = r.pick(PIERS), mid = k.p(f, (S[i][0] + S[i + 1][0]) / 2, (S[i][1] + S[i + 1][1]) / 2, (d0 + d1) / 2);
    for (let j = 0; j < 5; j++) {
      const q = [A[j], A[j + 1], B[j + 1], B[j]];
      k.use(j === 0 || j === 4 ? FLANK : j === 2 ? front : FACET2).face(q, [(q[0][0] + q[2][0]) / 2 - mid[0], 0, (q[0][2] + q[2][2]) / 2 - mid[2]]);
    }
    const [sa, ha, wa, ca] = S[i], [sb, hb, wb, cb] = S[i + 1];
    if (ca > 0 || cb > 0) {
      // recessed diamond inside the opened node
      const a = Math.max(0, ca - 0.1), b = Math.max(0, cb - 0.1), ia = ca > 0 ? 0 : 0.25, ib = cb > 0 ? 0 : 0.25;
      k.use(FACET).poly(f, [[sa - a, ha + ia], [sa + a, ha + ia], [sb + b, hb - ib], [sb - b, hb - ib]], d1 + 0.012);
    } else if (hb - ha > 1.2) {
      const s = (sa + sb) / 2, h = (ha + hb) / 2, w = ((wa + wb) / 2) * FR;
      k.use(JOINT).rect(f, s - w, h, s + w, h + 0.025, d1 + 0.01);
    }
  }
}
/** Transom: a ledge with a pale jointed nose, chamfered above and below, tapering into the piers. */
function transom(k: K, f: HeroFrame, a: number, b: number, h: number, d0: number, d1: number, heavy: boolean, taper: [number, number] = [0, 0], t = 1) {
  if (!heavy) { k.box(f, a, h - 0.08, d0, b, h + 0.08, d1 - 0.2, LEDGE); return; }
  if (k.lod) { k.box(f, a, h - 0.22 * t, d0, b, h + 0.22 * t, d1 - 0.1, LEDGE); return; }
  const e = d1 - 0.1, front = k.m.current;
  // [y, d] around the section, from the wall below to the wall above
  const S: Vec2[] = [[-0.3 * t, d0], [-0.26 * t, e - 0.18], [-0.13 * t, e], [0.1 * t, e], [0.26 * t, e - 0.26], [0.3 * t, d0]];
  const st: [number, number][] = [[a, taper[0] ? 0.5 : 1], [a + taper[0], 1], [b - taper[1], 1], [b, taper[1] ? 0.5 : 1]];
  const P = (i: number, j: number) => { const [s, q] = st[i], [y, d] = S[j]; return k.p(f, s, h + y * (0.5 + 0.5 * q), d0 + (d - d0) * q); };
  const surf = [UNDER, NOSE, NOSE, front, front];
  for (let j = 0; j < 5; j++) {
    k.use(surf[j]);
    for (let i = 0; i < 3; i++) if (st[i + 1][0] - st[i][0] > 1e-3) k.m.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), [st[i][0], h + S[j][0]]);
  }
}

interface FoldOpts { seed: number; /** which end wraps around an open corner */ wrap?: 'left' | 'right'; phase?: number; /** [bay, course] where a transom is left out for a double-height cell */ skip?: [number, number][]; /** bays glazed down to the plinth */ tall?: number[] }
/** Folded frames from the plinth to the deck: five courses of grey panels above, glazing below that reaches the plinth in some bays. */
function folds(k: K, f: HeroFrame, s0: number, s1: number, widths: number[], o: FoldOpts) {
  const n = widths.length, tot = widths.reduce((a, b) => a + b, 0), X = [s0];
  for (const w of widths) X.push(X[X.length - 1] + (w / tot) * (s1 - s0));
  const D = -STREET.deep, F1 = 0.2, ph = o.phase ?? 0, last = ROWS.length - 1;
  const open = (i: number) => (i === 0 && o.wrap === 'left') || (i === n && o.wrap === 'right');
  // +1 when pier i leans right at row r
  const lean = (i: number, r: number) => ((i + r + ph) & 1 ? 1 : -1);
  const kx = (i: number, r: number) => open(i) ? X[i] : X[i] + lean(i, r) * (i === 0 || i === n ? 0.15 : 0.4) + (i === 0 ? 0.6 : i === n ? -0.6 : 0);
  const wide = (i: number, r: number) => lean(i, r) < 0;
  const half = (r: number) => (r === 0 ? 1.05 : r < 3 ? 0.98 : 0.9) * LOOK.slim * (r < 3 ? STREET.slim : 1);
  const heavy = (i: number, r: number) => r === 3 || r === last || !o.skip?.some(([b, c]) => b === i && c === r);
  if (k.lod === 2) {
    k.use(RECESS[0]).rect(f, s0, G1, s1, DECK, -0.3);
    k.pane(f, s0, G0, s1, G1, -0.3, coated(PGLASS, 0.6, o.seed));
    k.use(PIER); for (let i = 0; i <= n; i++) if (!open(i)) k.rect(f, X[i] - 0.6, 0, X[i] + 0.6, DECK, -0.1);
    for (let r = 3; r < ROWS.length; r++) k.rect(f, s0, ROWS[r] - 0.4, s1, ROWS[r], -0.15);
    return;
  }
  for (let i = 0; i <= n; i++) if (!open(i)) folded(k, f, ROWS.map((h, r) => [kx(i, r), h, half(r)] as [number, number, number]), (r) => r >= 3 && r < last && (r + i) % 2 === 1, D - 0.1, F1);
  const g = rng('folds' + o.seed);
  for (let i = 0; i < n; i++) {
    const corner = open(i) || open(i + 1), d = corner ? Math.max(D, -0.6) : D, tall = !!o.tall?.includes(i) && !(STREET.arcade && o.wrap === 'right');
    const a = X[i] + (open(i) ? -d : 0), b = X[i + 1] - (open(i + 1) ? -d : 0);
    const taper: [number, number] = [open(i) ? 0 : 0.4, open(i + 1) ? 0 : 0.4];
    for (let r = 1; r <= last; r++) {
      const p = kx(i, r) + (open(i) ? -0.1 : r > 2 ? half(r) * 0.5 : 0), q = kx(i + 1, r) - (open(i + 1) ? -0.1 : r > 2 ? half(r) * 0.5 : 0);
      k.use(k.lod ? PIER : g.pick(PIERS));
      if (r < 3) { if (wide(i, r) || (r === 1 && (corner || !tall))) transom(k, f, p, q, ROWS[r], d, F1, false); continue; }
      if (heavy(i, r)) transom(k, f, p, q, r === last ? DECK - 0.35 : ROWS[r], d, F1, true, taper, r === 3 ? 1.4 : 1);
      else if (!k.lod) k.use(SEAM).rect(f, a, ROWS[r] - 0.03, b, ROWS[r] + 0.03, d + 0.015);
    }
    if (k.lod) k.use(RECESS[0]).rect(f, a, G1, b, DECK, d);
    else for (let r = 3; r < last; r++) k.use(g.pick(BAYS)).rect(f, a, ROWS[r], b, ROWS[r + 1], d);
    if (STREET.arcade && !corner) { if (tall) groundBay(k, f, a, b, d, 1.2, 700 + o.seed * 20 + i); else fascia(k, f, a, b, d - 0.2, d + 0.03); }
    else if (tall && !k.lod) k.use(FLANK).box(f, a - 0.05, PLINTH, d - 4, a + 0.05, G0, d, LEFT | RIGHT).box(f, b - 0.05, PLINTH, d - 4, b + 0.05, G0, d, LEFT | RIGHT);
    sheet(k, f, a, b, STREET.arcade && !corner ? G0 + 0.4 : tall ? PLINTH : G0, G1, d, o.seed * 20 + i, corner
      ? { reflect: 0.55, see: 0.7, tint: '#36424c', grade: { gain: LOOK.glass * (STREET.arcade ? 0.75 : 0.85), chroma: 0.1, steady: 0.4, bar: 0.05 } }
      : { reflect: 0.45, see: 1.0, grade: { gain: LOOK.glass, chroma: 0.1, steady: 0.6, bar: 0.06, recess: [0.6, 0.6] } });
  }
  k.use(PIER);
  if (o.wrap !== 'left') k.box(f, s0, G0, D, s0 + 0.1, DECK, 0, LEFT);
  if (o.wrap !== 'right') k.box(f, s1 - 0.1, G0, D, s1, DECK, 0, RIGHT);
}

/** Deep white frames over recessed panels, running from the plinth to the deck. */
function frames(k: K, f: HeroFrame, s0: number, s1: number, n: number, fill: (i: number, a: number, b: number) => void, seed: number, lit = false, glazed = (_i: number) => false) {
  const w = (s1 - s0) / n, rows = [PLINTH, 5.4, 10, 14.7, 19.4, DECK];
  const kx = (i: number, r: number) => s0 + i * w + (i === 0 ? 0.7 : i === n ? -0.7 : ((i + r) & 1 ? 0.7 : -0.7));
  if (k.lod === 2) {
    k.use(M.grey).rect(f, s0, 10, s1, DECK, -0.3);
    k.use(M.white); for (let i = 0; i <= n; i++) k.rect(f, s0 + i * w - 0.6, 0, s0 + i * w + 0.6, DECK, -0.1);
  } else {
    for (let i = 0; i <= n; i++) pier(k, f, rows.map((h, r) => [kx(i, r), h, 0.6] as [number, number, number]), -1.6, 0.2);
    const g = rng('frames' + seed);
    for (let i = 0; i < n; i++) for (let r = 1; r < rows.length; r++) {
      const h = rows[r] - (r === rows.length - 1 ? 0.5 : 0) - (r < 5 && (i & 1) ? (r === 1 ? -0.8 : 1.2) : 0);
      k.use(g.pick(PIERS)).bev(f, kx(i, r), h - (r === 1 ? 0.18 : 0.3), -1.6, kx(i + 1, r), h + (r === 1 ? 0.18 : 0.32), r === 1 ? -0.6 : 0, LEDGE, 0.07);
    }
  }
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w, b = a + w;
    if (k.lod < 2) {
      const r0 = glazed(i) ? 3 : 2, gt = i & 1 ? 13.5 : 14.7;
      if (r0 === 3) { upperGlass(k, f, a, b, 10, gt, seed * 50 + i); if (gt < 14.7) k.use(lit ? GLOW_GREYS[0] : RECESS[0]).rect(f, a, gt, b, 14.7, -1.45); }
      if (k.lod) k.use(lit ? GLOW_GREYS[0] : M.grey).rect(f, a, rows[r0], b, DECK, -1.4);
      else {
        const g = rng(`rec${seed}-${i}`);
        k.use(M.greyDark).rect(f, a, rows[r0], b, DECK, -1.53);
        for (let r = r0; r < 5; r++) for (let j = 0; j < 5; j++) for (let m = 0; m < 2; m++) {
          const hh = (rows[r + 1] - rows[r]) / 2, y = rows[r] + m * hh;
          k.use(lit ? (m ? g.pick(GLOW_GREYS) : GLOW_ROW) : g.pick(RECESS)).panel(f, a + (j * w) / 5 + 0.012, y + 0.012, a + ((j + 1) * w) / 5 - 0.012, y + hh - 0.012, -1.5, g);
        }
      }
    }
    fill(i, a, b);
  }
}

function upperGlass(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, seed: number, d = -1.5) {
  const r = rng('ug' + seed);
  const room = r.pick(['office', 'meeting', 'office-open'] as const), lit = r.chance(0.5) ? 0.45 : 0, kelvin = r.pick([3000, 3500, 4000]), blind = r.chance(0.12) ? 0.4 : 0;
  const n = Math.max(1, Math.round((b - a) / 1.6)), w = (b - a) / n;
  const win = { room, tint: PGLASS, reflect: 0.85, lit, kelvin, blind, seed, depth: 6, frameColor: '#4a4d50' as const };
  if (k.lod) { k.pane(f, a, h0, b, h1, d, { ...win, bars: [n, 1] }); return; }
  // one room behind individually set panes and modelled mullions
  for (let i = 0; i < n; i++) k.pane(f, a + i * w, h0, a + (i + 1) * w, h1, d, { ...win, ...glint(PGLASS, 0.85, r) });
  k.use(M.frame);
  for (let i = 0; i <= n; i++) k.box(f, a + i * w - 0.03, h0, d, a + i * w + 0.03, h1, d + 0.08, FIN);
  k.box(f, a, h0, d, b, h0 + 0.12, d + 0.1, FRONT | TOP).box(f, a, h1 - 0.1, d, b, h1, d + 0.08, FRONT | BOT);
}

/** Dark reflective glazing closing the ground floor behind the frames. */
function groundGlass(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, d: number, seed: number) {
  const n = Math.max(1, Math.round((b - a) / 6)), w = (b - a) / n, r = rng('gg' + seed);
  for (let i = 0; i < n; i++) {
    const x = a + i * w, lit = r.chance(0.6) ? 0.6 : 0;
    // 'lobby' rooms glow by day, so these take a darker interior set
    const win = { room: 'meeting' as const, tint: '#34464a' as Hex, reflect: 0.4, lit, kelvin: 3200, seed: seed * 10 + i, depth: 6, bars: [Math.max(1, Math.round(w / 1.8)), 1] as [number, number], frameColor: '#30353a' as Hex };
    if (k.lod) { k.pane(f, x, h0, x + w, h1, d, win); continue; }
    k.pane(f, x, h0, x + w, h1, d, { ...win, ...glint('#34464a', 0.4, r), bars: undefined });
    k.use(M.frame);
    const m = Math.max(1, Math.round(w / 1.8));
    for (let j = 0; j < m; j++) k.box(f, x + (j * w) / m - 0.03, h0, d, x + (j * w) / m + 0.03, h1, d + 0.08, FIN);
    k.box(f, x, h0 + 2.8, d, x + w, h0 + 2.88, d + 0.08, LEDGE);
  }
}

/** Raked glass apron hanging over a car-park entrance. */
function apron(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, seed: number) {
  const d0 = -2.6, d1 = -1.2, P = (s: number, t: number, o = 0) => k.p(f, s, lerp(h0, h1, t), lerp(d0, d1, t) + o);
  k.m.window(P(a, 0), P(b, 0), P(b, 1), P(a, 1), coated(PGLASS, 0.85, seed));
  if (k.lod) return;
  k.use(M.frame); for (let s = a + 1.5; s < b - 0.5; s += 1.5) k.bar(P(s, 0, 0.03), P(s, 1, 0.03), 0.06, 3);
}

const disc = (s: number, h: number, r: number): Vec2[] => Array.from({ length: 12 }, (_, i): Vec2 => [s + Math.cos((i / 12) * Math.PI * 2) * r, h + Math.sin((i / 12) * Math.PI * 2) * r]);
function carpark(k: K, f: HeroFrame, a: number, b: number, h1: number, label: string) {
  const d = -1.8;
  k.use(M.grey).rect(f, a - 0.6, 0, a + 0.5, h1, d).rect(f, b - 0.5, 0, b + 0.6, h1, d);
  if (k.lod) { k.use(M.dark).rect(f, a + 0.5, 0, b - 0.5, h1, d); return; }
  k.use(M.dark).reveal(f, a + 0.5, 0, b - 0.5, h1, -9, d).rect(f, a + 0.5, 0, b - 0.5, h1, -9);
  k.use(M.asphalt).box(f, a, 0, -9, b, 0.05, 1.5, TOP);
  k.use(M.lampCool); for (const q of [-3, -6]) k.box(f, a + 2, h1 - 0.1, q, b - 2, h1 - 0.05, q + 0.15, BOT);
  for (let s = a + 1.4, i = 0; s < b - 1.6; s += 0.6, i++) k.use(coat(i & 1 ? '#d0cec8' : '#9a4a42', 0.55, 0)).box(f, s, 0.95, -3.2, Math.min(s + 0.6, b - 1.5), 1.05, -3.1, LEDGE);
  k.use(M.grey).bev(f, a + 1, 0, -3.4, a + 1.4, 1.1, -2.9, FIN | TOP, 0.03);
  const sx = b - 0.2;
  k.use(coat('#2f4f8a', 0.55, 0)).box(f, sx - 0.5, 2.4, -0.3, sx + 0.5, 2.95, -0.12, FIN);
  k.sign(f, sx - 0.42, 2.5, sx + 0.42, 2.85, -0.1, { text: label, color: '#eeeeea', glow: 0.7, weight: 700 });
  if (label === 'OUT') { k.use(coat('#a8322c', 0.5, 0)).ext(f, disc(a + 0.1, 2.7, 0.38), -0.3, -0.12); k.use(M.white).rect(f, a - 0.14, 2.63, a + 0.34, 2.77, -0.11); }
  k.use(M.dark).box(f, a + 2, h1 - 0.7, -3.6, b - 2, h1 - 0.3, -3.5, FRONT | BOT);
  k.sign(f, a + 2.5, h1 - 0.65, b - 2.5, h1 - 0.35, -3.48, { text: 'L3 - L7', color: '#d8d8d4', glow: 0.6, weight: 600 });
  k.use(coat('#c8c6c0', 0.8, 0, { wear: 0.5 })).box(f, a + 1.8, 0.05, -8, a + 1.92, 0.06, 1, TOP).box(f, b - 1.92, 0.05, -8, b - 1.8, 0.06, 1, TOP);
  k.use(M.concrete); for (const q of [-4.5, -7.5]) k.box(f, a + 0.5, h1 - 0.6, q, b - 0.5, h1, q + 0.5, FRONT | BOT);
  conduit(k, f, a + 0.5, b - 0.5, h1 - 0.4, -5.5); drain(k, f, a + 0.6, b - 0.6, 0.05, -1.2);
  k.light(k.p(f, (a + b) / 2, h1 - 0.8, -4), '#dfe8ff', 0.7, 8, { spill: false });
}

/** Dense blue fins drawn as a filtered tile, so the band stays clean at a grazing angle. */
const FINS = painted('fins', LOOK.blue, { bounce: LOOK.blueLift, glow: 0.65, glowColor: WARM });
const RISER = painted('riser', '#1c2c48', { bounce: 0.2, glow: 0.5, glowColor: WARM });
const EDGING = coat(tone(LOOK.clad, 1.0), 0.6, 0, { wear: 0.08, detail: 0.2, bounce: LOOK.bounce * 1.2 });
const FINS2 = painted('fins2', LOOK.blue, { bounce: LOOK.blueLift, glow: 0.5, glowColor: WARM });
/** Field of blue fins filling a convex facade polygon. */
function finField(k: K, f: HeroFrame, pts: Vec2[], d: number, base: number) {
  if (k.lod === 2) { k.use(M.blueBack).poly(f, pts, d); return; }
  let area = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const P = area < 0 ? pts.slice().reverse() : pts, idx: number[] = [];
  for (let i = 1; i < P.length - 1; i++) idx.push(i, i + 1, 0);
  const n: Vec3 = [f.n[0], 0, f.n[1]];
  k.use(FINS2).m.raw(P.map(([s, h]) => k.p(f, s, h, d)), P.map(() => n), P.map(([s, h]) => [s, Math.min(1, Math.max(0, (h - base) / 8.5))] as Vec2), idx);
}
/** Blue fin band following a centre path; `wd` is its width. */
function blueBand(k: K, f: HeroFrame, path: Vec2[], wd: number, riser = 0) {
  if (k.lod === 2) { k.use(M.blueBack).ribbon(f, path, wd, -0.6, 0.1, true); return; }
  k.use(M.blueBack).ribbon(f, path, wd, -0.6, -0.12, true);
  const cut = riser ? path.length - riser : path.length;
  k.use(FINS).sweep(f, path.slice(0, cut), wd - 0.1, -0.08);
  // the fins that climb beside the frames sit deeper and read darker
  if (riser) k.use(RISER).sweep(f, path.slice(cut - 1), wd - 0.1, -0.08);
  // pale edging on both sides
  const edge = (o: number): Vec2[] => path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [p[0] - ((b[1] - a[1]) / l) * o, p[1] + ((b[0] - a[0]) / l) * o];
  });
  k.use(EDGING).ribbon(f, edge(wd / 2), 0.16, -0.6, 0.05, !k.lod).ribbon(f, edge(-wd / 2), 0.24, -0.8, 0.1, !k.lod);
}
const curve = (cs: number, ch: number, r: number, a0: number, a1: number, n = 8): Vec2[] => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cs + Math.cos(a) * r, ch + Math.sin(a) * r]; });

/** Raked descent of the blue band into the plinth, with a deep jamb on its inner side. Returns the centre path and the inner edge. */
function descent(s: number, mid: number, wd: number, foot: number, rake: number, R = 4.5) {
  const a = (rake * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
  const bend = curve(s, mid - R, R, Math.PI / 2 + a, Math.PI / 2, 8);
  const run = (bend[0][1] - foot) / dy;
  const path: Vec2[] = [[bend[0][0] - dx * run, foot], ...bend];
  const o = wd / 2;
  const inner: Vec2[] = path.map((p, i) => {
    if (!i) return [p[0] + o / dy, foot];
    const t = Math.PI / 2 + a * (1 - (i - 1) / 8);
    return [p[0] - Math.cos(t) * o, p[1] - Math.sin(t) * o];
  });
  return { path, inner };
}

interface CladOpts { lit?: boolean; fold?: (s: number) => boolean; a?: number; c?: number}
/** Grey cladding in a grid of mixed-tone panels under white honeycomb ribs, folded into facets toward the north-east. */
function clad(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, origin: number, o: CladOpts = {}) {
  const tones = o.lit ? GLOW_GREYS : CLAD_TONES;
  if (!o.lit) k.use(k.lod === 2 ? CLAD_TONES[0] : CLAD).rect(f, s0, h0, s1, h1, -0.1);
  else if (k.lod) k.use(tones[0]).rect(f, s0, h0, s1, h1, -0.1);
  else {
    k.use(JOINT).rect(f, s0, h0, s1, h1, -0.13);
    const r = rng(`clad${s0}-${h0}-${origin}`), nx = Math.max(1, Math.round((s1 - s0) / 1.5)), ny = Math.max(1, Math.round((h1 - h0) / 2)), w = (s1 - s0) / nx, h = (h1 - h0) / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const sf = j % 2 === 0 ? GLOW_ROW : r.pick(tones), a = s0 + i * w, y = h0 + j * h;
      k.use(j ? sf : { ...sf, wear: 0.4 }).panel(f, a + 0.012, y + 0.012, a + w - 0.012, y + h - 0.012, -0.1, r, 0.015);
    }
  }
  lattice(k, f, s0, h0, s1, h1, { origin, w: 0.15, d0: -0.1, d1: 0.08, a: o.a, c: o.c, fold: o.fold ? (o.lit ? 0.3 : LOOK.cell) : 0, foldAt: o.fold, tone: tones, rib: o.lit ? undefined : CLAD_RIB, flank: o.lit ? undefined : CELL_FLANKS });
}

/** Interlocking honeycomb along the Shenton Way cladding, from the north-east. Tight folded cells under the office stretch and flatten toward the homes. */
const CH_B = (DECK - BAND1) / 8;
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const COMB = comb(4, 150, BAND1, CH_B, 1.0, (s) => lerp(2.8, 6.5, ease((s - 68) / 48)));
/** 1 where the cladding folds fully, 0 where it lies flat. */
const foldAt = (s: number) => 1 - ease((s - 70) / 34);

/** Pleated honeycomb cladding: each half cell tilts up or down in turn, and pale blades trace the diagonals. */
function chainClad(k: K, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, limit?: (h: number) => number, back = true) {
  if (k.lod === 2) { if (back) k.use(CLAD_TONES[0]).rect(f, s0, h0, s1, h1, -0.1); return; }
  const d0 = -0.1, w = k.lod ? 0.17 : 0.11;
  // depth depends on height alone, so neighbouring facets meet without gaps
  const dep = (s: number, h: number) => { const r = Math.round((h - BAND1) / CH_B); return d0 + (r & 1 ? 0 : LOOK.cell * foldAt(s)); };
  const right = (h: number) => (limit ? Math.min(s1, limit(h)) : s1);
  const rib = (a: Vec2, b: Vec2, diag: boolean) => {
    const g = clipSeg(a, b, s0, h0, right(Math.min(a[1], b[1])), h1); if (!g) return;
    const [p, q] = g, dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), fold = foldAt((p[0] + q[0]) / 2);
    const ww = diag ? w * (1 + 0.4 * fold) : w * (1 - 0.2 * fold), nx = (-dy / l) * ww / 2, ny = (dx / l) * ww / 2, ex = (dx / l) * 0.04, ey = (dy / l) * 0.04;
    const da = dep(a[0], a[1]), db = dep(b[0], b[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const D = (v: Vec2) => lerp(da, db, Math.hypot(v[0] - a[0], v[1] - a[1]) / L) + 0.03;
    const P = (v: Vec2, sg: number, t: number): Vec3 => [v[0] + nx * sg + ex * t, v[1] + ny * sg + ey * t, D(v)];
    k.use(fold > 0.4 ? (diag ? BLADE : RIB_FOLD) : CLAD_RIB).skin(f, [P(p, -1, -1), P(q, -1, 1), P(q, 1, 1), P(p, 1, -1)]);
  };
  for (const c of COMB.cells(h0 - CH_B, h1 + CH_B)) {
    const T = c.T;
    if (T[2][0] < s0 || T[5][0] > s1) continue;
    if (back) {
      const fold = foldAt(c.s), set = PLEAT[Math.round(fold * STEPS)];
      const dm = dep(c.s, c.h), de = dep(c.s, c.h + CH_B);
      for (const [half, top] of [[[T[5], T[2], T[3], T[4]], c.h + CH_B], [[T[0], T[1], T[2], T[5]], c.h - CH_B]] as [Vec2[], number][]) {
        const P = clipRect(half, s0, h0, s1, h1); if (!P.length) continue;
        const up = de < dm ? top > c.h : top < c.h;
        k.use(set[up ? 0 : 1]).skin(f, P.map(([s, h]) => [s, h, lerp(dm, de, Math.abs(h - c.h) / CH_B)] as Vec3));
      }
    }
    rib(T[0], T[1], false); rib(T[1], T[2], true); rib(T[5], T[0], true);
  }
}

function soffit(k: K, f: HeroFrame, s0: number, s1: number, h: number, depth: number, lit = true) {
  if (k.lod) { k.use(M.soffit).box(f, s0, h, -depth, s1, h + 0.1, -0.1, BOT); return; }
  const r = rng(`soffit${Math.round(s0 + f.o[0])}`), n = Math.max(1, Math.round((s1 - s0) / 3)), w = (s1 - s0) / n;
  k.use(M.soffitJoint).box(f, s0, h + 0.03, -depth, s1, h + 0.1, -0.1, BOT);
  for (let i = 0; i < n; i++) {
    const s = s0 + i * w;
    k.use(r.pick(SOFFITS)).box(f, s + 0.015, h, -depth, s + w - 0.015, h + 0.1, -0.1, BOT);
    if (i % 4 === 2) k.use(M.louvre).box(f, s + 0.6, h - 0.02, -depth + 0.6, s + 2.2, h, -depth + 1.0, BOT);
    if (i % 5 === 1) prop(k, 'camera', f, s + 0.5, h, -1.0);
    if (lit) for (let d = -1.5; d > -depth + 0.5; d -= 2.5) k.use(r.pick(LAMPS)).box(f, s + w / 2, h - 0.03, d, s + w / 2 + 0.22, h, d + 0.22, BOT);
  }
  if (lit) for (let s = s0 + 6; s < s1 - 3; s += 14) k.light(k.p(f, s, h - 1.2, -depth / 2), '#ffe8d0', 0.45, 13);
}

function railing(k: K, f: HeroFrame, s0: number, s1: number, h: number, d: number, h1 = h, bars = false) {
  if (k.lod) return;
  k.use(M.steel);
  const H = (s: number) => lerp(h, h1, (s - s0) / (s1 - s0));
  k.bar(k.p(f, s0, h + 1.05, d), k.p(f, s1, h1 + 1.05, d), 0.05, 3);
  const n = Math.max(1, Math.round((s1 - s0) / 2.4));
  for (let i = 0; i <= n; i++) { const s = lerp(s0, s1, i / n); k.box(f, s - 0.025, H(s), d - 0.025, s + 0.025, H(s) + 1.05, d + 0.025, FIN); }
  if (!bars) {
    // horizontal rails along Shenton Way and the ramps
    for (const o of [0.3, 0.55, 0.8]) k.bar(k.p(f, s0, h + o, d), k.p(f, s1, h1 + o, d), 0.03, 3);
    return;
  }
  k.bar(k.p(f, s0, h + 0.12, d), k.p(f, s1, h1 + 0.12, d), 0.035, 3);
  // balusters, drawn as a shared strip
  const len = (s1 - s0) / n, strip = k.mod('balusters' + len.toFixed(2), (q) => { q.use(M.steel); for (let s = 0.2; s < len - 0.1; s += 0.2) q.box(L0, s - 0.012, 0.12, -0.012, s + 0.012, 1.05, 0.012, FRONT | BACK); });
  for (let i = 0; i < n; i++) k.place(strip, f, s0 + i * len, h, d);
}

function steps(k: K, f: HeroFrame, s0: number, s1: number, d: number) {
  const n = 8, run = 0.36, r = rng('steps' + s0);
  if (k.lod) { k.use(M.stone).box(f, s0, -0.3, d, s1, PLINTH * 0.6, d + 2, FIN | TOP); return; }
  for (let i = 0; i < n; i++) {
    const top = PLINTH - (i * PLINTH) / n;
    k.use(r.pick(STONES)).bev(f, s0, -0.3, d + i * run, s1, top, d + (i + 1) * run, FIN | TOP, 0.02);
    k.use(M.greyDark).box(f, s0 + 0.1, top, d + (i + 1) * run - 0.1, s1 - 0.1, top + 0.005, d + (i + 1) * run - 0.05, TOP);
  }
  k.use(M.steel);
  for (let s = s0 + 2; s < s1 - 1; s += 5) { k.bar(k.p(f, s, PLINTH + 0.95, d), k.p(f, s, 1.1, d + n * run), 0.05, 3); for (const t of [0.05, 0.95]) k.box(f, s - 0.025, lerp(PLINTH, 0.15, t) - 0.1, d + t * n * run, s + 0.025, lerp(PLINTH + 0.95, 1.1, t), d + t * n * run + 0.05, FIN); }
}

/** Ramp running along the facade from s0 (top) to s1 (ground). */
function ramp(k: K, f: HeroFrame, s0: number, s1: number, d0: number, d1: number) {
  const P = (s: number, h: number, d: number) => k.p(f, s, h, d);
  k.use(M.paving).face([P(s0, PLINTH, d0), P(s1, 0.02, d0), P(s1, 0.02, d1), P(s0, PLINTH, d1)], [0, 1, 0]);
  k.use(M.stone).face([P(s0, -0.3, d1), P(s1, -0.3, d1), P(s1, 0.02, d1), P(s0, PLINTH, d1)], [f.n[0], 0, f.n[1]]);
  railing(k, f, Math.min(s0, s1), Math.max(s0, s1), s0 < s1 ? PLINTH : 0, d1 - 0.1, s0 < s1 ? 0 : PLINTH);
}

/** Twisting steel loop standing in the passage. */
function sculpture(k: K, u: number, v: number) {
  const n = k.lod ? 12 : 40, P = (i: number, o: number): Vec3 => {
    const t = (i / n) * Math.PI * 2, tw = t * 1.5, r = 1.5 + 0.4 * Math.sin(2 * t);
    return k.w(u + Math.cos(t) * r + Math.cos(tw) * o, PLINTH + 2.6 + Math.sin(t) * 2.4 + Math.sin(tw) * o * 0.5, v + Math.sin(2 * t) * 0.8 + Math.sin(tw) * o);
  };
  k.use({ ...M.steel, rough: 0.3 });
  for (let i = 0; i < n; i++) { const q = [P(i, -0.22), P(i + 1, -0.22), P(i + 1, 0.22), P(i, 0.22)]; k.face(q, [0.3, 0.2, 1]).face(q, [-0.3, -0.2, -1]); }
  k.use(M.stoneDark).cyl(W(u, v), 0.8, PLINTH, PLINTH + 0.25, 12);
}

/** Stylised UIC mark on a dark plinth at the drop-off. */
function uicSign(k: K, f: HeroFrame, s: number, h: number, d: number) {
  k.use(M.stoneDark).bev(f, s, h, d - 0.5, s + 4.6, h + 1.5, d, FIN | TOP | BACK, 0.04);
  if (k.lod === 2) return;
  const m: HeroSurface = { mat: 'emissive', tint: '#dfe4ec', glow: 1.0, glowColor: '#c8d8ff' }, x = s + 0.5, y = h + 0.5, q = d + 0.06;
  k.use(m).ribbon(f, [[x, y + 1.3], [x, y + 0.3], [x + 0.25, y], [x + 0.65, y], [x + 0.9, y + 0.3], [x + 0.9, y + 1.3]], 0.14, d, q)
    .strut(f, [x + 1.25, y], [x + 1.25, y + 2.3], 0.14, d, q)
    .ribbon(f, [[x + 2.3, y + 2.3], [x + 1.85, y + 2.3], [x + 1.6, y + 2.0], [x + 1.6, y + 0.3], [x + 1.85, y], [x + 2.3, y]], 0.14, d, q);
  k.sign(f, x + 2.45, y + 0.15, s + 4.45, y + 0.7, d + 0.03, { text: 'Building', color: '#e4e8f0', glow: 1.0, weight: 500 });
}

export function podium(k: K) {
  const nw = NW(U0, U1, V0), se = SE(U0, U1, V1), sw = SW(U0, V0, V1), ne = NE(OLOW, OV0 + OCH, OV1 - OCH);
  const N = (u: number) => U1 - u, S = (u: number) => u - U0; // site u -> s on each long face
  const DEEP = 7;

  // ---------- south-west block of folded frames ----------
  const glazedAbove = (f: HeroFrame, base: number) => (i: number, a: number, b: number) => upperGlass(k, f, a, b, 5.4, 10, base + i);
  folds(k, nw, N(-50), N(U0), [0.9, 1.05, 1.05, 0.75], { seed: 1, wrap: 'right', skip: [[0, 5], [2, 6]], tall: [0, 2] });
  folds(k, sw, 0, sw.len, [0.8, 1.1, 1.2, 1.0], { seed: 2, wrap: 'left', phase: 1, skip: [[2, 5]], tall: [1, 3] });
  frames(k, se, 0, S(-49), 4, glazedAbove(se, 120), 3, true, (i) => i > 0);
  // open ground floor under the glazing
  const IN = UNDER_D;
  undercroft(k, DEEP, (f, pts, d, base) => finField(k, f, pts, d, base));
  k.use(M.soffit).flat(U0 + 0.3, V1 - DEEP, -49, V1 - 0.3, 5.4, true);
  groundGlass(k, se, DEEP, S(-49), PLINTH, 5.4, -DEEP, 2);
  k.use(M.greyDark).box(sw, sw.len - DEEP, PLINTH, -IN, sw.len - DEEP + 0.1, 5.4, -1, LEFT).rect(sw, sw.len - DEEP, G0, sw.len, 5.4, -1);

  // plinth, cut away for the rear car-park entrances and the drop-off
  const RB = 8.7, c0 = -42.8 + RB, c1 = c0 + 2 * RB, c2 = -8, c3 = 44;
  for (const [a, b, c, d] of [[U0 - 0.6, V0 - 0.8, c0, V1 + 0.3], [c0, V0 - 0.8, c1, V1 - 9], [c1, V0 - 0.8, c2, V1 + 0.3], [c2, V0 - 0.8, c3, V1 - 7], [c3, V0 - 0.8, UE - 1, V1 + 0.3]]) {
    k.use(M.paving).flat(a, b, c, d, PLINTH); k.use(M.stone).block(a, b, c, d, -0.5, PLINTH, FIN | BACK);
    plinthFace(k, a, c);
  }
  steps(k, nw, N(-74), N(U0) + 0.6, 0.8); steps(k, sw, -0.8, 8, 0.6);
  ramp(k, nw, N(-56), N(-73.5), 0.8, 2.8);
  balustrade(k, nw, N(UE - 1), N(-50), PLINTH, 0.7); balustrade(k, nw, N(-50), N(-74), PLINTH, 0.7, true); railing(k, sw, 8, sw.len, PLINTH, 0.5, PLINTH, true);
  ramp(k, sw, 8, 30, 0.6, 2.6);
  ramp(k, nw, N(8), N(24), 0.8, 2.6);

  // ---------- Shenton Way colonnade ----------
  const mid = (SOFFIT + BAND1) / 2, bw = BAND1 - SOFFIT;
  const drop = descent(N(46), mid, bw, 0.6, 62), GD = -3.2, edge = drop.inner, foot = drop.path[0][0];
  blueBand(k, nw, [...drop.path, ...curve(N(-46), mid + 4, 4, -Math.PI / 2, 0), [N(-46) + 4, DECK]], bw, 2);
  const out0 = foot - 1.5;
  chainClad(k, nw, N(46), BAND1, N(-46), DECK);
  chainClad(k, nw, out0, BAND1, N(46), DECK);
  chainClad(k, nw, N(UE), 5.6, out0, DECK);
  k.use(k.lod === 2 ? CLAD_TONES[0] : CLAD).rect(nw, N(-46), SOFFIT, N(-50), DECK, -0.3);
  // cladding outside the descent and the jamb inside it
  k.use(CLAD_TONES[1]).shape(nw, [[out0 - 0.4, 0], [foot, 0], ...drop.path, [N(46), BAND1 + 0.4], [out0 - 0.4, BAND1 + 0.4]], -0.15);
  chainClad(k, nw, out0, 5.6, N(46), BAND1, (h) => foot + (h - 0.6) / Math.tan((62 * Math.PI) / 180), false);
  // the jamb stops short of the glazing, which runs on behind it
  k.use(JAMB);
  for (let i = 0; i < edge.length - 1; i++) {
    const [a, b] = [edge[i], edge[i + 1]];
    k.face([k.p(nw, a[0], a[1], -1.1), k.p(nw, a[0], a[1], 0.2), k.p(nw, b[0], b[1], 0.2), k.p(nw, b[0], b[1], -1.1)], [nw.t[0], -0.5, nw.t[1]]);
  }
  k.use(M.soffit).box(nw, out0, SOFFIT, GD - 0.3, N(46), SOFFIT + 0.1, -0.4, BOT);
  k.use(M.greyDark).box(nw, out0 - 0.1, 0, GD - 0.3, out0, SOFFIT, -0.3, RIGHT);
  if (k.lod < 2) k.use(PIER).ribbon(nw, edge.map(([s, h]) => [s + 0.15, h - 0.1] as Vec2), 0.55, -0.8, 0.3, !k.lod, false, 0.06);
  soffit(k, nw, N(46), N(-50), SOFFIT, DEEP);
  colonnade(k, (st, d0, d1) => folded(k, nw, st, () => false, d0, d1));
  if (!k.lod) for (const s of [N(-22), N(-38)]) k.light(k.p(nw, s, PLINTH + 2.6, 1), '#ffe0c0', 0.6, 10, { spill: false });
  // V columns and office lobby; only the north-east column carries a tenant sign
  vcol(k, nw, N(19), PLINTH, SOFFIT, 3.8); vcol(k, nw, N(36), PLINTH, SOFFIT, 3.8, 'NATIXIS');
  entrance(k, out0, N(6), N(28), GD);
  pots(k);
  drain(k, nw, N(52), N(-45), PLINTH, 0.45);
  prop(k, 'hydrant', nw, N(22), 0, 3.2);
  // north-east stretch: canopy over the walkway
  soffit(k, nw, N(UE), out0, 5.6, 5, true);
  k.use(M.greyDark).box(nw, out0 - 0.1, 0, -5, out0, 5.6, -0.3, LEFT);
  endFront(k, N(UE), out0, foot, drop.path, bw);

  // ---------- passage through the podium ----------
  const pa = -8, pb = 6;
  k.use(M.soffit).flat(pa, V0 + 7, pb, V1 - 7, SOFFIT, true);
  passage(k, pa, pb, GD);
  if (k.lod < 2) sculpture(k, -1, -6);

  // ---------- rear ----------
  const oSE = S((OU0 + OU1 - OCH) / 2), gSE: CladOpts = { a: 3.4, c: 1.3, lit: true, fold: (s) => s > S(5) };
  blueBand(k, se, [[S(-46.8), DECK], ...curve(S(-42.8), mid + 4, 4, Math.PI, Math.PI * 1.5), ...curve(S(44), mid - 4, 4, Math.PI / 2, 0), [S(48), 3.2]], bw);
  clad(k, se, S(-42.8), BAND1, S(44), DECK, oSE, gSE);
  k.use(M.grey).rect(se, S(-49), SOFFIT, S(-42.8), DECK, -0.3).rect(se, S(44), 0, S(50), DECK, -0.3);
  // the blue band carries on down to the plinth between the frames and the entrance bay
  finField(k, se, [[S(-49), 0], [S(-42.8), 0], [S(-42.8), SOFFIT], [S(-49), SOFFIT]], -1.4, 0);
  k.use(M.greyDark).box(se, S(-49), 0, -DEEP, S(-49) + 0.1, 5.4, -1.4, LEFT);
  clad(k, se, S(50), 5.6, S(UE), DECK, oSE, gSE);
  soffit(k, se, S(-42.8), S(44), SOFFIT, 7);
  k.use(GREYS[2]).box(se, S(44), 0, -7, S(44) + 0.3, SOFFIT, -0.3, LEFT).box(se, S(-42.8) - 0.3, 0, -7, S(-42.8), SOFFIT, -0.3, RIGHT);
  // solid core between the two lobbies
  k.use(M.dark).block(6.3, -0.2, 44, 0.7, 0, SOFFIT, FIN | BACK);
  for (let i = 0; i <= 4; i++) { const s = S(-42.8) + i * RB, g = i & 1 ? 0.6 : -0.6; pier(k, se, [[s, i > 0 && i < 4 ? 0 : PLINTH, 0.9], [s + g, 5.3, 0.95], [s, SOFFIT, 0.85]], -2.0, -0.2); }
  for (let i = 0; i < 4; i++) {
    const a = S(-42.8) + i * RB, b = a + RB, h = i === 1 ? 6.6 : 5.4;
    k.use(PIER).bev(se, a, h - 0.15, -3.5, b, h + 0.15, -0.6, LEDGE, 0.05);
    upperGlass(k, se, a, b, h, SOFFIT, 175 + i, -1.2);
    if (i === 1 || i === 2) {
      const o = i === 1 ? 4.0 : h - 0.1;
      carpark(k, se, a, b, o, i === 1 ? 'OUT' : 'IN');
      if (i === 1) apron(k, se, a, b, o, h, 190);
    } else {
      groundGlass(k, se, a, b, PLINTH, h, -3.5, 10 + i);
      if (i === 0) {
        hexWall(k, se, b - 3.2, b, PLINTH, h, -3.4);
        // steps rising inside the bay
        if (!k.lod) for (let j = 0; j < 6; j++) k.use(M.stone).box(se, a + 1.5, PLINTH, -3.4, b - 3.4, PLINTH + 0.9 - j * 0.15, -3.2 + j * 0.3, FIN | TOP);
      }
    }
  }
  // drop-off at road level
  k.use(M.asphalt).flat(c2, V1 - 7, c3, V1 + 1.5, 0.04);
  [10, 30].forEach((u) => vcol(k, se, S(u), 0, SOFFIT, 3.8));
  lobby(k, se, S(6), S(44), 0, SOFFIT, -6.5, 8.5, 180);
  uicSign(k, se, S(3.6), 0, -1.0);
  if (k.lod < 2) for (const u of [-6, -2.5, 1]) {
    k.use(M.stoneDark).bev(se, S(u) - 0.5, 0, -2.6, S(u) + 0.5, 0.9, -1.6, FIN | TOP | BACK, 0.04);
    shrub(k, xz(se, S(u), -2.1), 0.8, 0.95);
  }
  if (!k.lod) {
    cove(k, se, S(2), -6, S(42), -1.2, 2.2, SOFFIT - 0.04, 0.12, M.lampCool);
    for (let u = 18; u < 42; u += 2.5) if (Math.abs(u - 30) > 2.5) prop(k, 'bollard', se, S(u), 0.04, -5);
  }
  soffit(k, se, S(50), S(UE), 5.6, 5, false);
  upperGlass(k, se, S(50), S(UE), PLINTH, 5.6, 185, -5);
  k.use(M.greyDark).box(se, S(50), 5.4, -0.4, S(UE), 5.7, 0.1, LEDGE);

  // ---------- Park Street end ----------
  clad(k, ne, 0, 5.6, ne.len, DECK, ne.len / 2, { a: 2.8, c: 1.4, fold: () => true });
  // returns from the long faces to the chamfers
  k.use(M.grey).rect(NE(UE, V0, OV0), 0, 5.6, OV0 - V0, DECK).rect(NE(UE, OV1, V1), 0, 5.6, V1 - OV1, DECK);
  const endRing: Vec2[] = [[UE, V0], [UE, OV0], [OLOW, OV0 + OCH], [OLOW, OV1 - OCH], [UE, OV1], [UE, V1]];
  k.use(M.soffit).cap(endRing, 5.6, true).flat(UE - 1, V0 + 5, UE, V1 - 5, 5.6, true);
  k.use(M.paving).flat(UE - 1, V0, OLOW + 2, V1, 0.03);
  const end = shift(ne, 0, -5);
  k.use(M.dark).rect(end, -2, 0, end.len + 2, 5.6, 0);
  k.use(M.greyDark).block(UE, V0 + 5, UE + 0.2, OV0 + OCH - 2, 0, 5.6, FIN | BACK).block(UE, OV1 - OCH + 2, UE + 0.2, V1 - 5, 0, 5.6, FIN | BACK).block(UE, OV0 + OCH - 2, OLOW - 5, OV0 + OCH - 1.8, 0, 5.6, FIN | BACK).block(UE, OV1 - OCH + 1.8, OLOW - 5, OV1 - OCH + 2, 0, 5.6, FIN | BACK);
  k.pane(end, 2, PLINTH, 9, PLINTH + 3.2, 0.03, { room: 'lobby', tint: '#4a5658', lit: 0.6, kelvin: 4200, reflect: 0.45, seed: 12, bars: [4, 1], frameColor: '#2a2c30' });
  // raised plinth carrying a low dark sign wall, with rails beside it
  const pl = shift(ne, 0, -1.2);
  k.use(M.stone).box(pl, -2, 0, -3.8, pl.len + 2, PLINTH, 0, FIN | TOP);
  k.use(M.stoneDark).bev(pl, 9.5, PLINTH, -0.4, pl.len + 1.5, PLINTH + 1.8, 0, FIN | TOP | BACK, 0.04);
  k.sign(pl, 10.2, PLINTH + 0.4, pl.len + 0.8, PLINTH + 1.4, 0.03, { text: 'UIC Building', color: '#d8d8d6', glow: 1.0, font: 'sans', weight: 500 });
  railing(k, pl, -1.8, 9.3, PLINTH, -0.15);
  k.use(M.stone).box(pl, 0, 0, 0, pl.len + 2, 0.6, 1.2, FIN | TOP);
  if (!k.lod) {
    for (let s = 0.5; s < pl.len + 1.5; s += 1.3) shrub(k, xz(pl, s, 0.6), 0.5, 0.4);
    const g = rng('endlamps'); for (let v = OV0 + OCH + 1; v < OV1 - OCH; v += 3) for (const u of [OLOW - 3.5, OLOW - 1.2]) k.use(g.pick(LAMPS)).flat(u, v, u + 0.25, v + 0.25, 5.57, true);
    k.light(k.w(OLOW - 2, 4.6, -5), '#ffe8d0', 1.1, 12, { live: true }).light(k.w(OLOW - 2, 4.6, 5), '#ffe8d0', 1.0, 12);
    k.light(k.w(29, 7.5, V0 + 4), '#ffe8d0', 0.6, 11, { live: true }).light(k.w(-30, 7.5, V0 + 2), '#ffe8d0', 0.7, 13, { live: true });
  }

  // ---------- level 8 deck ----------
  k.use(M.paving).flat(U0, V0, UE, V1, DECK).cap(endRing, DECK);
  for (const [f, a, b] of [[nw, N(UE), nw.len], [se, 0, S(UE)], [sw, 0, sw.len]] as [HeroFrame, number, number][]) {
    k.use(CLAD_TONES[2]).bev(f, a, DECK - 0.2, -0.4, b, DECK + 0.5, 0.15, LEDGE | BACK, 0.06);
    if (!k.lod) { k.use(M.rail).rect(f, a + 0.2, DECK + 0.5, b - 0.2, DECK + 1.3, -0.2); k.use(M.alu).box(f, a + 0.2, DECK + 1.3, -0.25, b - 0.2, DECK + 1.36, -0.15, LEDGE); }
  }
  deck(k);
}

/** Level 8 facilities: main and lap pools along the south-east, junior pool to the north-west, putting green at the south-west. */
function deck(k: K) {
  const pool = (p: Vec2[]) => { k.use(M.white).prism(p, DECK, DECK + 0.3, false); k.use(M.water).cap(p, DECK + 0.25); };
  k.use(M.deckWood).flat(-18, -14, 60, 14.5, DECK + 0.05);
  pool([[-17, 13.8], [12, 13.8], [16, 9], [10, 4.5], [-6, 3], [-17, 8]]);
  pool([[14, 8.5], [56, 8.5], [56, 12.5], [14, 12.5]]);
  pool([[-10, -12], [2, -12], [4, -6], [-4, -3], [-11, -6]]);
  pool([[-74, -15], [-56, -15], [-56, -12.6], [-74, -12.6]]);
  // putting green and dining terrace
  k.use(M.lawn).cap(pill(-46, -15, -30, -12.6, 1.2), DECK + 0.1).flat(-82, -12, -79, 12, DECK + 0.1);
  k.use(M.deckWood).flat(-82, 12.5, -60, 15.3, DECK + 0.06);
  if (k.lod === 2) return;
  if (!k.lod) {
    const g = rng('loungers'), base = Math.atan2(-0.84783, 0.530268) + Math.PI / 2;
    for (let u = 18; u < 54; u += 3.2) {
      const L = turned(W(u + g.range(-0.2, 0.2), 6.5), base + g.range(-0.1, 0.1));
      k.use({ mat: 'fabric', tint: g.pick<Hex>(['#cfcac0', '#c4beb2', '#b9b4aa']) }).box(L, -0.9, DECK + 0.2, -0.35, 0.9, DECK + 0.42, 0.35, 31).box(L, 0.6, DECK + 0.42, -0.35, 0.95, DECK + 0.8, 0.35, 31);
    }
    for (let u = -78; u < -62; u += 4) k.use(M.white).cyl(W(u, 14.2), 0.6, DECK + 0.7, DECK + 0.76, 8).cyl(W(u, 14.2), 0.05, DECK, DECK + 0.7, 4, 0.05, false);
  }
  const r = rng('deck');
  for (const [u, v] of [[-15, 0], [-14, -9], [5, 0], [-2, 0.5], [6, -11], [-16, -4]]) tree(k, W(u, v), DECK, r.range(4.5, 6));
  for (let u = U0 + 6; u < -20; u += r.range(14, 22)) tree(k, W(u, V1 - 1.3), DECK, r.range(4, 5.5));
  for (let v = RV0 + 4; v < RV1 - 2; v += 9) tree(k, W(U0 + 2, v), DECK, r.range(4, 5));
  if (!k.lod) for (let u = U0 + 2; u < OU0; u += r.range(6, 11)) shrub(k, W(u, V1 - 0.9), DECK, r.range(0.6, 0.9));
}
