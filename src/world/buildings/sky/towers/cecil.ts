// Towers on the north end of Robinson Road, seen across Lau Pa Sat and from the road itself: Robinson Suites,
// the Bank of East Asia Building, 80 Robinson Road and The Octagon behind them. Street-level frontages stay
// with the kits and sites that already draw them.
import type { FacadeSpec } from '../../core/facade';
import { orient, safeInset, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Part, Vec2, Vec3 } from '../../core/types';
import { glazing } from '../../kits/concrete/character';
import { calmContext } from '../../kits/concrete/night';
import { board, buildEastAsia } from '../../kits/concrete/sites/east-asia';
import type { Run } from '../../kits/concrete/sites/east-asia';
import { BOX, O, Pen, S, TH, TV, noise, plan2, ringIn } from '../../kits/concrete/sites/pen';
import { buildRobinson80 } from '../../kits/concrete/sites/robinson-80';
import { carPark } from '../../kits/concrete/sites/robinson-80-park';
import { estimateAspect } from '../../text/measure';
import { tower } from '../api';

const SUITES = 'w172915352', BEA = 'w172915367', R80 = 'w172024970', OCTAGON = 'w99347079';

// tones and light levels fitted to the photos
const TUNE = {
  // Robinson Suites
  sWhite: '#e8e8e2', sGlow: 0.1, sDark: '#4a4c50', sSide: '#7c7c7c', sRail: '#5a6670', sLit: 0.3, sLamp: 2.2, sWash: 0.5, sAo: 0.9, sDeep: 1.6, sPar: 1.1, sOut: 0.6,
  // 80 Robinson Road
  rWhite: '#c8cac8', rGlow: 0.12, rGlass: '#2e8498', rF0: 0.28, rRib: '#34829c', rRibF0: 0.28, rWin: 0.44, rFrame: '#8aa4ac', rGrid: '#7a98a4', rGridW: 0.12, rDim: 0.2, rLit: 0.22, rNb: 0.8, rGrad: 0.4, rPark: '#3a8aa0', rParkF0: 0.4,
  // Bank of East Asia
  bFin: '#b0b6c0', bGlow: 0.09, bUp: 0.16, bLit: 0.3, bDim: 0.5, bSign: 2.6, bTop: 63, bF0: 0.14, bPitch: 0.62, bHw: 0.085, bSignAt: 0.58, bWhite: '#a8a8a4',
  // The Octagon
  oStone: '#b4a290', oGlass: '#34685e', oFrame: '#7c8a86', oTop: 92, oGlow: 0.06, oF0: 0.14,
};
type Tune = typeof TUNE;

const roof = S('concrete', '#74746f', 'concrete');
const ringOf = (f: Frame) => (pts: Vec2[]) => orient(pts.map(([s, d]) => plan2(f, s, d)));
const FRONT_SIDES = F_FRONT | F_LEFT | F_RIGHT | F_BOTTOM;

/** Facade strip whose bays start at `s0`, shifted by `off` bays so neighbours light differently. */
function strip(P: Pen, f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d: number, vBase: number, off = 0, lo = 1, hi = lo) {
  const w = s1 - s0; if (w < 0.05 || h1 - h0 < 0.05) return;
  const k = (Math.max(1, Math.round(w / bay)) * bay) / w;
  P.g.facade(slot); P.g.rect(f, s0, h0, s1, h1, d, [off * bay - s0 * k, -vBase, k], lo, hi);
}

/** Wall rectangle with its own night glow at the foot and head. */
function lit(P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, g0: number, g1: number, a0 = 1, a1 = a0) {
  const g = P.g, A = at(f, s0, 0, d), B = at(f, s1, 0, d);
  g.glow(g0);
  const i = g.vtx(A[0], f.y + h0, A[2], f.nx, 0, f.nz, s0, h0, a0);
  g.vtx(B[0], f.y + h0, B[2], f.nx, 0, f.nz, s1, h0, a0);
  g.glow(g1);
  g.vtx(B[0], f.y + h1, B[2], f.nx, 0, f.nz, s1, h1, a1);
  g.vtx(A[0], f.y + h1, A[2], f.nx, 0, f.nz, s0, h1, a1);
  g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
}

/** Flat grid of glazing bars that still reads at a few hundred metres. */
function bars(P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, nx: number, ny: number, w: number, wh = w) {
  for (let i = 1; i < nx; i++) { const x = s0 + ((s1 - s0) * i) / nx; P.rect(f, x - w / 2, h0, x + w / 2, h1, d); }
  for (let j = 1; j < ny; j++) { const y = h0 + ((h1 - h0) * j) / ny; P.rect(f, s0, y - wh / 2, s1, y + wh / 2, d + 0.01); }
}

/** Draw some of this context's parts with the usual kit. */
function keep(ctx: BuildCtx, base: () => void, parts: Part[]) {
  const all = ctx.parts, add = ctx.addRoof;
  ctx.parts = parts; ctx.addRoof = () => {};
  try { base(); } finally { ctx.parts = all; ctx.addRoof = add; }
}

// ---------------------------------------------------------------- Robinson Suites

/** 42 storeys: a pool deck on level 7, eleven floors of staggered balconies, the open sky terrace on level 19. */
function suites(ctx: BuildCtx, base: () => void, T: Tune) {
  const pod = ctx.parts.find((q) => q.onGround), shaft = ctx.parts.find((q) => !q.onGround && q.area > 100);
  if (!shaft) { base(); return; }
  if (pod) keep(ctx, base, [pod]);
  const P = new Pen(ctx, shaft, 0.12), g = P.g;
  const f = frameBetween([-350.1, 243.9], [-338.2, 223.2], P.y), L = f.len, D = 13.1, ring = ringOf(f);
  const DECK = 21.6, FL = 3.35, LOW = 29, SKY = LOW + 11 * FL, UP = SKY + 9, NUP = 22, TOP = UP + NUP * FL, CROWN = 159;
  const deep = T.sDeep, edge = 0.5, W = (L - 2 * edge) / 10;

  const white = S('paint', T.sWhite, 'paint', { glow: T.sGlow });
  const soffit = S('paint', shadeHex(T.sWhite, 0.92), 'paint', { glow: T.sGlow * 0.7 });
  const dark = S('paint', T.sDark, 'panel', { glow: 0.03 });
  const rail = S('glass', T.sRail);
  const home: Partial<FacadeSpec> = { pattern: 'grid', mat: 'concrete', wall: '#44474c', trim: '#44474c', frame: '#44484c', glass: '#46505a', reflect: 0.9, bay: W * 2, floor: FL, win: [0.94, 0.84], sill: 0.08, recess: 0.05, split: [3, 1], interior: 'home', lit: T.sLit, emit: 0.8, warm: 0.8, blinds: 0.35, zone: 1, floorRun: 1, cluster: 0.2, duskDim: 0.5, wear: 0.1, seed: 50 };
  const door = P.spec(home);
  const flat = P.spec({ ...home, pattern: 'balcony', balustrade: 'solid', wall: '#55585c', trim: T.sWhite, win: [0.95, 0.85], sill: 0.1, recess: 1.6, bay: W * 2, strips: 0.5 });

  const body = ringIn(f, 0, -D, L, -deep);
  // rear and core
  const rear = P.sub(f, [L, -D], [0, -D]);
  strip(P, rear, flat, W * 2, 0, LOW, L, TOP, 0, LOW, 3);
  P.use(dark); P.rect(rear, 0, DECK, L, LOW);
  g.prism(ringIn(f, 1.8, -D - 3, 5.5, -D), P.y + DECK, P.y + TOP + 3);
  P.use(roof); g.cap(body, P.y + TOP);

  // side walls: plain slabs with small slot windows, running past the balconies
  for (const [w, flip] of [[P.sub(f, [0, -D], [0, 0.3]), false], [P.sub(f, [L, 0.3], [L, -D]), true]] as [Frame, boolean][]) {
    const n = w.len;
    P.use(flip ? S('paint', T.sSide, 'paint', { glow: T.sGlow * 0.5 }) : dark); P.rect(w, 0, DECK, n, CROWN - 2, 0, 0.85, 1);
    if (P.far) continue;
    P.use(S('paint', '#2a2e34', 'paint'));
    const rows = P.near ? 1 : 2;
    for (let j = 0; j < 11 + NUP; j += rows) {
      const y = j < 11 ? LOW + j * FL : UP + (j - 11) * FL;
      for (const x of [3.2, 8.4]) { const u = flip ? x : n - x - 1; P.rect(w, u, y + 1, u + 1, y + 2.4, 0.04); }
    }
  }
  P.use(dark);
  P.rect(f, 0, DECK, edge, CROWN - 2, 0.3); P.rect(f, L - edge, DECK, L, CROWN - 2, 0.3);
  P.quad(f, [edge, LOW, 0.3], [edge, LOW, -deep], [edge, TOP, -deep], [edge, TOP, 0.3], [0.9, 0.6, 0.6, 0.9]);
  P.quad(f, [L - edge, LOW, -deep], [L - edge, LOW, 0.3], [L - edge, TOP, 0.3], [L - edge, TOP, -deep], [0.6, 0.9, 0.9, 0.6]);

  // level 7: recessed glazing under a pale transfer beam, planting along the deck
  const back7 = -4.5;
  P.use(dark); P.rect(f, edge, DECK, L - edge, LOW, back7, 0.6, 0.5);
  strip(P, f, door, W * 2, 4, DECK + 0.3, L - 4, LOW - 2.4, back7 + 0.03, DECK, 7, 0.7, 0.5);
  P.ceil(f, edge, back7, L - edge, -0.3, LOW - 0.2, 0.5, 0.8);
  P.quad(f, [edge, DECK, 0.3], [edge, DECK, back7], [edge, LOW, back7], [edge, LOW, 0.3]);
  P.quad(f, [L - edge, DECK, back7], [L - edge, DECK, 0.3], [L - edge, LOW, 0.3], [L - edge, LOW, back7]);
  P.use(S('paint', '#8e9092', 'panel', { glow: 0.05 })); P.trim(f, 5.5, LOW - 2.3, -1.6, L - 5.5, LOW - 0.2, -0.9, FRONT_SIDES);
  if (!P.far) {
    P.use(dark);
    for (let i = 1; i < 5; i++) { const x = edge + i * 2 * W; P.trim(f, x - 0.3, DECK, -2.4, x + 0.3, LOW - 0.2, -1.8, TV); }
    P.use(S('foliage', '#3e5a30', 'foliage')); P.trim(f, -1, DECK, 0.6, L + 1, DECK + 1.6, 2.2, TV | F_TOP);
  }

  // balcony floors
  const floors = (h0: number, n: number, seed: number) => {
    const h1 = h0 + n * FL;
    if (P.far) { strip(P, f, flat, W * 2, edge, h0, L - edge, h1, -0.4, h0, seed); return; }
    strip(P, f, door, W * 2, edge, h0, L - edge, h1, -deep, h0, seed, T.sAo, T.sAo);
    const rich = P.near;
    // continuous slab edge behind the parapets
    P.use(soffit);
    for (let j = 0; j <= n; j++) {
      const y = h0 + j * FL;
      P.trim(f, edge, y - 0.28, -deep, L - edge, y + 0.06, -0.45, TH, 0.75);
    }
    // fins between pairs of bays
    P.use(white);
    for (let i = 2; i < 10; i += 2) { const x = edge + i * W; P.trim(f, x - 0.17, h0, -deep, x + 0.17, h1, -0.2, TV, 0.7); }
    // pairs of solid parapets straddle every other fin and swap sides each floor
    const solid = (i: number, j: number) => ((i + 1) >> 1) % 2 === j % 2;
    const out = T.sOut, par = T.sPar;
    for (let j = 0; j < n; j++) {
      const y = h0 + j * FL;
      for (let i = 0; i < 10; i++) {
        const x0 = edge + i * W, x1 = x0 + W, on = solid(i, j);
        const l = i === 0 || solid(i - 1, j) !== on, r = i === 9 || solid(i + 1, j) !== on;
        const ends = (l ? F_LEFT : 0) | (r ? F_RIGHT : 0);
        if (on) {
          P.use(white);
          P.trim(f, x0, y - 0.3, -deep, x1, y + par, -0.25, F_FRONT | F_BOTTOM | ends | (rich ? F_TOP : 0), 0.75);
          continue;
        }
        P.use(soffit); P.trim(f, x0, y - 0.28, -0.45, x1, y + 0.1, out, F_FRONT | F_BOTTOM | ends | (rich ? F_TOP : 0), 0.8);
        P.use(rail); P.rect(f, x0, y + 0.1, x1, y + par, out - 0.05, 0.9, 1);
        if (!rich) continue;
        if (l) P.quad(f, [x0 + 0.05, y + 0.1, -0.25], [x0 + 0.05, y + 0.1, out - 0.05], [x0 + 0.05, y + par, out - 0.05], [x0 + 0.05, y + par, -0.25]);
        if (r) P.quad(f, [x1 - 0.05, y + 0.1, out - 0.05], [x1 - 0.05, y + 0.1, -0.25], [x1 - 0.05, y + par, -0.25], [x1 - 0.05, y + par, out - 0.05]);
        P.use(white); P.rect(f, x0, y + par - 0.06, x1, y + par + 0.04, out - 0.03);
        // short solid cheeks close each glass balcony
        if (l) P.trim(f, x0, y + 0.1, -0.25, x0 + 0.4, y + par, out, F_FRONT | F_LEFT);
        if (r) P.trim(f, x1 - 0.4, y + 0.1, -0.25, x1, y + par, out, F_FRONT | F_RIGHT);
        if (noise(i, j, seed) < 0.1) { P.use(S('foliage', '#46603a', 'foliage')); P.trim(f, x0 + 0.6, y + 0.1, -0.5, x0 + 1.6, y + 1.4, 0, TV | F_TOP); }
      }
    }
  };
  floors(LOW, 11, 0);
  floors(UP, NUP, 11);

  // level 19: open sky terrace with five uplit columns
  const back = -8;
  P.use(S('paint', '#4a4640', 'paint'));
  lit(P, f, edge, SKY, L - edge, UP, back, T.sWash * 0.5, T.sWash * 0.15, 0.6, 0.45);
  P.use(dark);
  P.quad(f, [edge, SKY, 0.3], [edge, SKY, back], [edge, UP, back], [edge, UP, 0.3], [0.8, 0.5, 0.5, 0.8]);
  P.quad(f, [L - edge, SKY, back], [L - edge, SKY, 0.3], [L - edge, UP, 0.3], [L - edge, UP, back], [0.5, 0.8, 0.8, 0.5]);
  P.use(S('paint', '#5a544c', 'paint', { glow: T.sWash * 0.4 })); P.ceil(f, edge, back, L - edge, 0.4, UP - 0.6, 0.5, 0.8);
  P.use(dark); P.trim(f, edge, UP - 0.9, -deep, L - edge, UP - 0.3, 0.4, TH);
  P.use(S('foliage', '#3f5c30', 'foliage')); P.trim(f, edge, UP - 0.3, -0.2, L - edge, UP + 0.5, 0.6, TH | F_TOP);
  P.use(S('paint', '#6a6c6e', 'concrete')); P.floor(f, edge, back, L - edge, 0.4, SKY + 0.1);
  P.use(white); P.trim(f, edge, SKY - 0.4, -0.5, L - edge, SKY + 0.5, 0.5, TH);
  if (!P.far) {
    P.use(S('glass', '#6a8a90')); P.rect(f, edge, SKY + 0.5, L * 0.75, SKY + 1.6, 0.45);
    P.use(white); P.rect(f, L * 0.75, SKY + 0.5, L - edge, SKY + 1.6, 0.45);
    P.trim(f, L * 0.8, SKY, back, L * 0.93, SKY + 4, -4.5, TV);
  }
  for (let i = 0; i < 5; i++) {
    const x = edge + (i + 0.75) * ((L - 2 * edge) / 5.5);
    P.use(S('paint', '#c8c4bc', 'paint', { glow: T.sWash })); P.trim(f, x - 0.35, SKY, -2.2, x + 0.35, UP - 0.6, -1.5, TV);
    P.use(S('paint', '#d8c8b0', 'paint')); lit(P, f, x - 0.3, SKY + 1, x + 0.3, UP - 1, -1.46, T.sLamp, T.sLamp * 0.5);
    if (!P.far) { P.use(S('paint', '#6a5a48', 'paint')); lit(P, f, x - 1.6, SKY + 0.2, x + 1.6, UP - 1, back + 0.05, T.sWash, 0, 0.5, 0.4); }
  }

  // crown
  P.use(dark); g.walls(ring([[0, -D], [0, 0.3], [L, 0.3], [L, -D]]), P.y + TOP, P.y + TOP + 1.2);
  P.use(white); g.prism(ringIn(f, 3, -D + 2, L - 3, -3), P.y + TOP, P.y + CROWN);
}

// ---------------------------------------------------------------- 80 Robinson Road

function robinson80(P: Pen, f: Frame, T: Tune) {
  const g = P.g, ring = ringOf(f);
  const DECK = 10.3, PARK = 3, PARKS = 6, OFF0 = DECK + PARK * PARKS, FLOOR = 3.75, TOP = OFF0 + FLOOR * 20;
  const A0 = 32.2, C = 62.5, FRONT = -1.3, REC = -4.4, REAR = -27.6;
  const hc = 8.4, hn = 9.4, hf = 15.6, hs = 28.5, dc = FRONT - 0.8, df = dc - 2.2, ds = df - 16, dr = REAR + 0.3;
  const X = (s: number, d: number): Vec2 => [C + s, d];
  type Kind = 'rib' | 'glass' | 'notch' | 'blank' | 'rear';
  const pts: Vec2[] = [X(-hs + 2.4, dr), X(-hs, dr + 2.4), X(-hs, ds), X(-hf, df), X(-hn, df), X(-hc - 0.5, df - 0.7), X(-hc, df), X(-hc, dc), X(hc, dc), X(hc, df), X(hc + 0.5, df - 0.7), X(hn, df), X(hf, df), X(hs, ds), X(hs, dr + 2.4), X(hs - 2.4, dr)];
  const kinds: Kind[] = ['rib', 'blank', 'rib', 'rib', 'notch', 'notch', 'glass', 'glass', 'glass', 'notch', 'notch', 'rib', 'rib', 'blank', 'rib', 'rear'];

  const base: Partial<FacadeSpec> = { mat: 'metal', wall: '#24343a', trim: '#24343a', frame: T.rFrame, frameW: 0.8, recess: 0.05, interior: 'office', emit: 0.6, warm: 0.4, blinds: 0.04, wobble: 0.35, grime: 0.3, wear: 0.08, panelVar: 0.5, seed: 80, neighbours: T.rNb, duskDim: T.rDim, gradient: T.rGrad };
  const full: Partial<FacadeSpec> = { ...base, pattern: 'mullion', win: [0.98, 0.97], sill: 0.015, glassSpandrel: true, frit: 0 };
  const cur: Partial<FacadeSpec> = { ...full, ...glazing(T.rGlass, T.rF0, true), bay: 1.4, floor: FLOOR, win: [0.96, 0.84], sill: 0.08, split: [1, 2], frameW: 1.2 };
  const curtain = P.spec({ ...cur, lit: T.rLit }), crownG = P.spec({ ...cur, lit: 0 });
  const grid = S('paint', T.rGrid, 'paint', { glow: T.rGlow * 0.6 });
  /** Glazing bars over the curtain wall, three rows to a floor. */
  const glazingBars = (w: Frame, h0: number, h1: number) => {
    if (P.far) return;
    P.use(grid);
    const rows = Math.round(((h1 - h0) / FLOOR) * (P.near ? 3 : 1));
    bars(P, w, 0, h0, w.len, h1, 0.05, Math.max(1, Math.round(w.len / 1.4)), rows, T.rGridW, T.rGridW * 0.8);
  };
  const ribbon = P.spec({ ...base, pattern: 'ribbon', wall: T.rWhite, trim: T.rWhite, scan: 'panel', ...glazing(T.rRib, T.rRibF0, true), frame: '#5a7078', bay: 2.4, floor: FLOOR, win: [0.99, T.rWin], sill: (1 - T.rWin) / 2, recess: 0.06, split: [2, 1], lit: T.rLit });
  const park = P.spec({ ...full, ...glazing(T.rPark, T.rParkF0, true), frame: '#5a7078', bay: 1.5, floor: PARK, win: [0.97, 0.97], lit: 0, duskDim: 0.1, gradient: 0 });
  const notch = P.spec({ ...full, ...glazing('#2a4a5c', 0.16, true), frame: '#3a4a54', bay: 1.2, floor: FLOOR, lit: 0, duskDim: 0.6 });
  const clad = (k = 1) => P.use(S('paint', shadeHex(T.rWhite, k), 'panel', { glow: T.rGlow }));

  /** Six car park floors: paired strips of glass and white, or glass under one pale band on the centre. */
  const carpark = (w: Frame, k: number, centre: boolean) => {
    const L = w.len;
    if (P.far) { strip(P, w, centre ? curtain : ribbon, centre ? 1.4 : 2.4, 0, DECK, L, OFF0, 0, OFF0); return; }
    if (!centre) { carPark(P, w, park, 0, L, DECK, PARKS, k); return; }
    strip(P, w, park, 1.5, 0, DECK, L, OFF0, -0.12, DECK, 0, 0.95);
    for (let i = 0; i < PARKS; i++) {
      const y = DECK + i * PARK;
      P.use(S('paint', shadeHex('#b0b4b6', k), 'panel', { glow: T.rGlow })); P.trim(w, 0, y + 2.0, -0.12, L, y + 2.95, -0.06, TH);
      if (P.near) {
        P.use(S('paint', shadeHex('#9aa0a4', k), 'paint', { glow: T.rGlow })); for (let h = y + 2.2; h < y + 2.9; h += 0.25) P.rect(w, 0, h, L, h + 0.04, -0.05);
        P.use(S('paint', shadeHex('#8a9aa2', k), 'paint', { glow: T.rGlow })); bars(P, w, 0, y, L, y + 2.0, -0.08, Math.max(1, Math.round(L / 1.5)), 2, 0.07);
      }
    }
  };

  // car park block: the bands of the wing turn round a chamfer over the podium and run on into the tower
  const bd = REC - 0.4, bc = A0 - bd * 0.6, be = C - hf - ((df - bd) * (hs - hf)) / (df - ds);
  const block: Vec2[] = [[A0, 0], [bc, bd], [be, bd], [C - hs, ds], [C - hs, dr + 2.4], [C - hs + 2.4, dr], [A0, dr]];
  P.use(roof); g.cap(ring(block), P.y + OFF0); g.cap(ring(pts), P.y + TOP);
  for (const [a, b, k] of [[block[0], block[1], 1.06], [block[1], block[2], 1]] as [Vec2, Vec2, number][]) {
    const bw = P.sub(f, a, b);
    carpark(bw, k, false);
    if (!P.far) { clad(1); P.trim(bw, 0, OFF0 - 0.2, -0.3, bw.len, OFF0 + 1.1, 0.12, TH); }
  }

  const CR = TOP + FLOOR * 2.5, SH = TOP + FLOOR * 1.1;
  pts.forEach((p, i) => {
    const w = P.sub(f, p, pts[(i + 1) % pts.length]), L = w.len, kind = kinds[i];
    const to = -(w.nx * f.tx + w.nz * f.tz), k = to > 0.05 ? 1 - 0.22 * to : 1;
    if (kind === 'rear') {
      if (P.far) { strip(P, w, ribbon, 2.4, 0, DECK, L, TOP, 0, OFF0); return; }
      const c0 = L * 0.22, c1 = L * 0.78;
      for (const [a, b] of [[0, c0], [c1, L]]) strip(P, w, ribbon, 2.4, a, OFF0, b, TOP, 0, OFF0);
      clad(0.9); P.rect(w, c0, OFF0, c1, TOP);
      P.use(S('paint', '#3a4046')); for (const x of [0.35, 0.5, 0.65]) P.rect(w, L * x - 0.6, OFF0 + 1, L * x + 0.6, TOP - 2, 0.04);
      return;
    }
    if (kind === 'blank') {
      clad(k); P.rect(w, 0, DECK, L, TOP, 0, 0.9, 1);
      if (!P.far) strip(P, w, notch, 1.2, L * 0.5 - 0.6, OFF0, L * 0.5 + 0.6, TOP - 1.5, 0.03, OFF0);
      return;
    }
    if (kind === 'notch') { strip(P, w, notch, 1.2, 0, DECK, L, TOP, 0, OFF0, 0, 0.7, 0.8); return; }
    if (kind === 'glass') {
      carpark(w, k, true);
      strip(P, w, curtain, 1.4, 0, OFF0, L, TOP, 0, OFF0, i * 3);
      strip(P, w, crownG, 1.4, 0, TOP, L, CR, 0, OFF0, i * 3);
      glazingBars(w, OFF0, CR);
      return;
    }
    carpark(w, k, false);
    strip(P, w, ribbon, 2.4, 0, OFF0, L, TOP, 0, OFF0, i * 5);
    if (P.far) return;
    // spandrels stand just proud of the glass
    clad(k);
    const sp = (FLOOR * (1 - T.rWin)) / 2, rows = P.near ? 20 : 8;
    for (let j = 0; j <= rows; j++) {
      const y = OFF0 + j * FLOOR;
      P.trim(w, 0, Math.max(OFF0, y - sp), 0, L, Math.min(TOP, y + sp), 0.12, F_FRONT | F_BOTTOM | (j < 6 ? F_TOP : 0));
    }
    P.trim(w, 0, TOP, -0.3, L, TOP + 0.5, 0.12, TH);
  });

  // stepped glass crown: the centre rises highest, shoulders one storey lower run out over the wings
  const cb = df - 12, sh = hf - 1;
  const wallG = (a: Vec2, b: Vec2, h0: number, h1: number) => { const w = P.sub(f, a, b); strip(P, w, crownG, 1.4, 0, h0, w.len, h1, 0, OFF0); };
  wallG(X(-hc, cb), X(-hc, df), TOP, CR); wallG(X(hc, df), X(hc, cb), TOP, CR); wallG(X(hc, cb), X(-hc, cb), TOP, CR);
  const sd = df - 1.2, se = cb + 2;
  for (const m of [-1, 1]) {
    const q: Vec2[] = m < 0 ? [X(-sh, se), X(-sh, sd - 2), X(-sh + 2, sd), X(-hc, sd)] : [X(hc, sd), X(sh - 2, sd), X(sh, sd - 2), X(sh, se)];
    for (let i = 0; i + 1 < q.length; i++) wallG(q[i], q[i + 1], TOP, SH);
    if (m < 0) wallG(X(-hc, se), X(-sh, se), TOP, SH); else wallG(X(sh, se), X(hc, se), TOP, SH);
    P.use(roof); g.cap(ring(m < 0 ? [...q, X(-hc, se)] : [...q, X(hc, se)]), P.y + SH);
    // sloped glazing from the shoulder up to the centre
    const a = X(m * (sh - 2), sd - 1), b = X(m * hc, sd - 1), c = X(m * hc, se + 1), d = X(m * (sh - 2), se + 1);
    const V = (p: Vec2, h: number): Vec3 => [p[0], h, p[1]];
    P.use(S('glass', T.rGlass));
    if (m > 0) { P.quad(f, V(b, CR - 1), V(a, SH), V(d, SH), V(c, CR - 1)); P.tri(f, V(b, SH), V(a, SH), V(b, CR - 1)); P.tri(f, V(d, SH), V(c, SH), V(c, CR - 1)); }
    else { P.quad(f, V(a, SH), V(b, CR - 1), V(c, CR - 1), V(d, SH)); P.tri(f, V(a, SH), V(b, SH), V(b, CR - 1)); P.tri(f, V(c, SH), V(d, SH), V(c, CR - 1)); }
  }
  P.use(roof); g.cap(ring([X(-hc, cb), X(-hc, dc), X(hc, dc), X(hc, cb)]), P.y + CR);
  // gabled plant house behind
  const pw = P.sub(f, X(4, cb - 0.5), X(4, dr + 1)), pl = pw.len;
  clad(0.9);
  const prof: Vec2[] = [[0, TOP], [pl, TOP], [pl, CR - 2], [pl / 2, CR + 1.5], [0, CR - 2]];
  g.extrude(pw, prof, -10, 0);
  const pb = P.sub(f, X(-6, dr + 1), X(-6, cb - 0.5)); g.shape(pb, prof, 0);
}

// ---------------------------------------------------------------- Bank of East Asia

/** Fifteen storeys behind a curved screen of fins that runs on above the roof. */
function eastAsia(P: Pen, F: Frame, R: Run, T: Tune) {
  const g = P.g, W = ringOf(F);
  const CORE = 7, CORE_IN = -1.3, BACK = -27.2, END = -24.4, RIGHT = 26.9, MEZ = 7.6, FIN = 0.45;
  const ROWS = 12, TOP = T.bTop - 5.5, FLOOR = (TOP - MEZ) / ROWS, CROWN = T.bTop, PENT = CROWN + 4.5;
  const seg = (u0: number, u1: number, out = 0) => P.sub(F, R.p(u0, out), R.p(u1, out));
  const each = (u0: number, u1: number, step: number, out: number, fn: (f: Frame, u: number, i: number) => void) => {
    const n = Math.max(1, Math.round((u1 - u0) / step)), w = (u1 - u0) / n;
    for (let i = 0; i < n; i++) fn(seg(u0 + i * w, u0 + (i + 1) * w, out), u0 + i * w, i);
  };
  const core = S('granite', '#4a4a4e', 'granite'), white = S('paint', T.bWhite, 'panel', { glow: 0.06 }), black = S('granite', '#26272a', 'granite-polished');
  const silver = S('metal', T.bFin, 'aluminium', { glow: T.bGlow });
  const glass: Partial<FacadeSpec> = { pattern: 'mullion', mat: 'metal', wall: '#262a30', trim: '#30343a', ...glazing('#343c4c', T.bF0, true), frame: '#2c3036', frameW: 0.5, bay: 1.5, floor: FLOOR, win: [0.97, 0.86], sill: 0.07, recess: 0.05, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0.05, interior: 'office', lit: T.bLit, emit: 0.7, warm: 0.55, neighbours: 0.6, duskDim: T.bDim, wobble: 0.2, grime: 0.3, wear: 0.1, panelVar: 0.25, seed: 60 };
  const slot = P.spec(glass);
  // the screen steps down toward the core on Boon Tat Street
  const STEP = 8, topAt = (u: number) => (u < STEP ? CROWN - 2 * FLOOR : CROWN);
  const body = W([...R.pts.map((_, i) => R.p(R.len[i], -FIN)), [RIGHT, BACK], [0, BACK], [0, CORE_IN], [CORE, CORE_IN]]);
  P.use(roof); g.cap(body, P.y + TOP - 2 * FLOOR);
  const rear = P.sub(F, [RIGHT, BACK], [0, BACK]);
  strip(P, rear, slot, 1.5, 0, 18, rear.len, TOP - 2 * FLOOR, 0, MEZ);
  P.use(core); P.rect(rear, 0, -3, rear.len, 18);

  // white penthouse with a row of tall openings, set back behind the open screen
  const LOW = TOP - 2 * FLOOR, p0 = 12, p1 = RIGHT - 4, q0 = BACK + 1, q1 = -12;
  P.use(white); g.prism(ringIn(F, p0, q0, p1, q1), P.y + LOW, P.y + PENT);
  if (!P.far) for (const w of [P.sub(F, [p0, q1], [p1, q1]), P.sub(F, [p1, q1], [p1, q0])]) {
    const n = 4, bw = (w.len - 1.6) / n;
    for (let i = 0; i < n; i++) {
      const x = 0.8 + i * bw;
      P.use(S('paint', '#4a4446', 'paint')); P.rect(w, x + 0.35, CROWN - 3, x + bw - 0.35, PENT - 2.4, 0.04, 0.9, 0.6);
      P.use(S('paint', '#8a6a68', 'paint')); P.rect(w, x + 0.35, CROWN - 3, x + bw - 0.35, CROWN + 0.4, 0.06);
    }
  }
  // upper two storeys behind the taller part of the screen
  const upper = W([...R.len.filter((u) => u > STEP).map((u) => R.p(u, -FIN)), [RIGHT, BACK], [CORE + STEP, BACK], [CORE + STEP, -FIN]]);
  P.use(roof); g.cap(upper, P.y + TOP);
  P.use(core); P.rect(P.sub(F, [CORE + STEP, BACK], [CORE + STEP, -FIN]), 0, LOW, -FIN - BACK, TOP);
  P.rect(P.sub(F, [RIGHT, BACK], [CORE + STEP, BACK]), 0, LOW, RIGHT - CORE - STEP, TOP);

  // crown sign, each character set on the curve in front of the fins
  const sh = TOP - 0.6, H = 2.5;
  const chars = ['B', 'E', 'A', '东', '亚', '银', '行'], ws = chars.map((c) => Math.max(0.75, estimateAspect(c, undefined, 'bold')) * H);
  const total = H + 0.6 + ws.reduce((a, b) => a + b + 0.25, 0.6);
  let u = Math.min(R.L - total - 0.5, R.L * T.bSignAt - total / 2);
  const logo = seg(u, u + H, 0.35);
  P.use(S('paint', '#d8242c', 'paint', { glow: 1.6 }));
  for (let k = 0; k < 4; k++) { const a = 0.15 + k * 0.56; P.rect(logo, a, sh - 1.05, a + 0.36, sh + 1.05 - (k % 2) * 0.65, 0); }
  P.rect(logo, 0.15, sh - 1.05, H - 0.3, sh - 0.7, 0.01);
  u += H + 0.6;
  chars.forEach((c, i) => {
    if (i === 3) u += 0.6;
    const f = seg(u, u + ws[i], 0.35);
    g.sign(f, 0, sh - H / 2, f.len, sh + H / 2, 0, { text: c, fg: '#e03430', face: 'bold', cutout: true, glow: T.bSign, far: true });
    u += ws[i] + 0.25;
  });

  if (P.far) {
    const farSlot = P.spec({ ...glass, pattern: 'fins', wall: '#2a2e34', trim: T.bFin, frame: T.bFin, win: [0.7, 0.95], sill: 0.02 });
    each(0, R.L, 6, 0, (f, u) => strip(P, f, farSlot, 1.5, 0, MEZ, f.len, topAt(u + 1), 0, MEZ));
    P.use(core); P.rect(F, 0, -3, CORE, LOW, CORE_IN); P.rect(P.sub(F, [0, BACK], [0, CORE_IN]), 0, -3, CORE_IN - BACK, LOW);
    P.use(white); P.rect(P.sub(F, [RIGHT, END], [RIGHT, BACK]), 0, -3, END - BACK, CROWN + 1);
    return;
  }

  // curtain wall
  const cuts = [...new Set([...R.len, STEP])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const f = seg(cuts[i], cuts[i + 1], -FIN);
    g.facade(slot); g.rect(f, -0.03, MEZ, f.len + 0.03, cuts[i] < STEP ? LOW : TOP, 0, [cuts[i], -MEZ], 0.8, 0.9);
  }
  // backing behind the open crown screen
  P.use(S('concrete', '#6a6c70', 'concrete'));
  each(STEP, R.L, 4, -3, (f) => P.rect(f, -0.2, TOP, f.len + 0.2, TOP + 1.6));

  const pitch = P.near ? T.bPitch : 1.1, n = Math.round(R.L / pitch), w = R.L / n, hw = P.near ? T.bHw : 0.14;
  // openings in the screen where a fin stops short
  const gaps: [number, number, number][] = [[0.1, 0, 2], [0.2, 5, 7], [0.33, 1, 3], [0.42, 6, 9], [0.52, 0, 1.5], [0.6, 3.5, 6], [0.7, 7, 10], [0.8, 4.5, 6.5], [0.9, 7.5, 9.5]];
  P.use(silver);
  const reach = 8;
  for (let i = 0; i <= n; i++) {
    const u = Math.min(R.L - 0.1, Math.max(0.1, i * w)), f = seg(u - 0.1, u + 0.1), top = topAt(u);
    const gap = gaps.find(([q]) => Math.round(q * n) === i);
    const spans: [number, number][] = gap ? [[MEZ, MEZ + gap[1] * FLOOR], [MEZ + gap[2] * FLOOR, top]] : [[MEZ, top]];
    const wash = i % 2 ? 0.55 : 1, glowAt = (h: number) => T.bGlow + T.bUp * wash * Math.max(0, 1 - (h - MEZ) / reach) ** 2;
    const face = (a: Vec2, b: Vec2, nx: number, nz: number, ka: number, kb: number, lo: number, hi: number) => {
      const A = at(f, a[0], 0, a[1]), B = at(f, b[0], 0, b[1]);
      const v = (q: Vec3, h: number, k: number, t: number) => { g.color(shadeHex(T.bFin, k)); g.glow(glowAt(h) * k); return g.vtx(q[0], f.y + h, q[2], nx, 0, nz, t, h, 1); };
      const j = v(A, lo, ka, 0); v(B, lo, kb, 0.4); v(B, hi, kb, 0.4); v(A, hi, ka, 0);
      g.tri(j, j + 1, j + 2); g.tri(j, j + 2, j + 3);
    };
    for (const [h0, h1] of spans) {
      if (h1 - h0 < 0.1) continue;
      const rows = [h0, ...[MEZ + 2.5, MEZ + reach].filter((h) => h > h0 + 0.1 && h < h1 - 0.1), h1];
      for (let r = 0; r + 1 < rows.length; r++) {
        const lo = rows[r], hi = rows[r + 1];
        face([0.1 - hw, 0], [0.1 + hw, 0], f.nx, f.nz, 1.1, 1.1, lo, hi);
        face([0.1 - hw, -FIN], [0.1 - hw, 0], -f.tx, -f.tz, 0.55, 0.9, lo, hi);
        face([0.1 + hw, 0], [0.1 + hw, -FIN], f.tx, f.tz, 0.75, 0.48, lo, hi);
      }
    }
  }
  // rails: foot, the bands framing the sign, the head and short bars closing the gaps
  const railAt = (u0: number, u1: number, h: number, t: number) => each(u0, u1, 2.5, 0, (f) => { P.use(silver); P.trim(f, -0.02, h - t / 2, -0.25, f.len + 0.02, h + t / 2, 0.04, TH); });
  railAt(0, R.L, MEZ, 0.16); railAt(0, STEP, LOW + 5.4, 0.16); railAt(STEP, R.L, CROWN - 0.1, 0.18);
  railAt(STEP, R.L, sh - 2.1, 0.4); railAt(STEP, R.L, sh + 2.1, 0.4); railAt(STEP, R.L, sh - 2.1 - FLOOR, 0.3);
  for (const [q, , e] of gaps) railAt(Math.max(0, q * R.L - 1.2), Math.min(R.L, q * R.L + 2.4), MEZ + e * FLOOR, 0.35);

  board(P, seg(2.5, 11.3, 0.1));
  const b0 = R.L - 14.5;
  board(P, seg(b0, b0 + 10.5, 0.45));

  // dark stone core with staggered slot windows
  const front = P.sub(F, [0, CORE_IN], [CORE, CORE_IN]), side = P.sub(F, [0, BACK], [0, CORE_IN]), ret = P.sub(F, [CORE, CORE_IN], [CORE, 0]);
  P.use(core); P.rect(ret, 0, MEZ, ret.len, LOW + 5.5);
  P.rect(side, 0, -3, side.len, LOW, 0, 0.8, 1);
  P.rect(front, 0, -3, CORE, MEZ, 0, 0.8, 0.9);
  const holes: [number, number, boolean][] = [];
  for (let r = 0; r < ROWS - 2; r++) holes.push([r % 2 ? 4.4 : 2.2, MEZ + r * FLOOR + 0.8, noise(r, 7) < 0.6]);
  P.wall(front, 0, MEZ, CORE, LOW, holes.map(([x, y]) => O(x - 0.5, y, x + 0.5, y + 2)));
  for (const [x, y, on] of holes) {
    P.use(core); P.reveal(front, O(x - 0.5, y, x + 0.5, y + 2), 0, 0.3);
    if (on) g.light('#dce6ff', 1.1); else P.use(S('glass', '#20242a'));
    P.rect(front, x - 0.5, y, x + 0.5, y + 2, -0.3);
  }
  g.light('#dce6ff', 0.9);
  for (let r = 0; r < ROWS - 2; r += 2) P.rect(side, side.len - 5, MEZ + r * FLOOR + 0.8, side.len - 4, MEZ + r * FLOOR + 2.6, 0.05);
  P.use(S('metal', '#3a3c40', 'steel-dark')); g.box(front, 1.5, 0.12, 0, 3.5, 2.6, 0.06, TV);

  // white blade at the Robinson Suites end, rising to the penthouse, with small balconies beside it
  const blade = P.sub(F, [RIGHT, END], [RIGHT, BACK]);
  P.use(white); g.box(blade, 1.6, -3, -2.5, blade.len, CROWN + 1, 0.1, TV | F_TOP);
  P.use(black); P.rect(blade, 0, -3, 1.6, TOP, -1.2, 0.7, 0.8);
  P.use(white); P.quad(blade, [1.6, -3, 0.1], [1.6, -3, -1.2], [1.6, TOP, -1.2], [1.6, TOP, 0.1], [0.9, 0.6, 0.6, 0.9]);
  P.quad(blade, [0, MEZ, -1.2], [0, MEZ, -FIN], [0, TOP, -FIN], [0, TOP, -1.2]);
  for (let r = 0; r <= ROWS; r += 2) g.box(blade, 0, MEZ + r * FLOOR - 0.5, -1.2, 1.6, MEZ + r * FLOOR, 0.05, BOX);
}

// ---------------------------------------------------------------- The Octagon

/** Stone piers at the corners, a field of green glazing on each face and an open round arch over every face. */
function octagon(ctx: BuildCtx, part: Part, base: () => void, T: Tune) {
  const FOOT = 8;
  if (ctx.lod < 2) keep(ctx, base, [{ ...part, top: FOOT, y1: ctx.b.groundY + FOOT, p: { ...part.p, floors: 2, roofline: 'flat', roofH: 0, top: 'none' } }]);
  const P = new Pen(calmContext(ctx), part, 0.25), g = P.g;
  const TOP = T.oTop, FL = 3.2, ROOF = FOOT + Math.floor((TOP - 10 - FOOT) / FL) * FL, SPRING = ROOF + 2;
  const stone = S('stone', T.oStone, 'limestone', { glow: T.oGlow });
  const inner = S('stone', shadeHex(T.oStone, 0.85), 'limestone', { glow: T.oGlow });
  const slot = P.spec({ pattern: 'grid', mat: 'metal', wall: T.oFrame, trim: T.oFrame, frame: T.oFrame, frameW: 1.4, ...glazing(T.oGlass, T.oF0, true), bay: 1.3, floor: FL, win: [0.9, 0.86], sill: 0.07, recess: 0.08, split: [1, 2], interior: 'office', lit: 0.18, emit: 0.6, warm: 0.4, blinds: 0.15, duskDim: 0.5, neighbours: 0.5, seed: 105, glassSpandrel: false, panelVar: 0.5 });
  const rec = 0.6, th = 1.2, frame = S('paint', T.oFrame, 'paint', { glow: T.oGlow });
  P.use(roof); g.cap(part.poly, P.y + ROOF);
  P.use(S('louvre', '#7a7a78', 'louvre')); g.prism(safeInset(part.poly, 7), P.y + ROOF, P.y + ROOF + 4);
  for (const e of part.edges) {
    const w = frameOf(e, P.y), L = w.len, pier = Math.min(3.2, L * 0.24), a = pier, b = L - pier, r = (b - a) / 2, c = L / 2;
    if (P.far) { P.use(stone); P.rect(w, 0, -3, L, FOOT); }
    // piers
    P.use(stone); P.rect(w, 0, FOOT, a, SPRING, 0, 0.9, 1); P.rect(w, b, FOOT, L, SPRING, 0, 0.9, 1);
    P.rect(w, a, FOOT, b, FOOT + 1);
    strip(P, w, slot, 1.3, a, FOOT + 1, b, ROOF, P.far ? 0 : -rec, FOOT + 1, e.i * 7);
    if (!P.far) {
      P.use(inner);
      P.quad(w, [a, FOOT, 0], [a, FOOT, -th], [a, SPRING, -th], [a, SPRING, 0], [0.9, 0.7, 0.7, 0.9]);
      P.quad(w, [b, FOOT, -th], [b, FOOT, 0], [b, SPRING, 0], [b, SPRING, -th], [0.7, 0.9, 0.9, 0.7]);
      P.floor(w, a, -th, b, 0, FOOT + 1);
      P.use(frame);
      const nf = Math.round((ROOF - FOOT - 1) / FL);
      bars(P, w, a, FOOT + 1, b, ROOF, -rec + 0.05, Math.max(2, Math.round((b - a) / 1.3)), nf, 0.14, 0.3);
    }
    // arch head
    const n = P.far ? 6 : 12, arc: Vec2[] = [];
    for (let i = 0; i <= n; i++) { const t = Math.PI * (1 - i / n); arc.push([c + r * Math.cos(t), SPRING + r * Math.sin(t)]); }
    const head: Vec2[] = [[0, SPRING], ...arc, [L, SPRING], [L, TOP], [0, TOP]];
    P.use(stone); g.shape(w, head, 0);
    const bk = frameBetween(e.b, e.a, P.y);
    P.use(inner); g.shape(bk, head.map(([s, h]) => [L - s, h] as Vec2), -th);
    g.shape(bk, [[0, ROOF], [a, ROOF], [a, SPRING], [0, SPRING]], -th); g.shape(bk, [[b, ROOF], [L, ROOF], [L, SPRING], [b, SPRING]], -th);
    P.floor(w, 0, -th, L, 0, TOP);
    if (!P.far) {
      for (let i = 0; i < n; i++) { const [s0, h0] = arc[i], [s1, h1] = arc[i + 1]; P.quad(w, [s0, h0, -th], [s1, h1, -th], [s1, h1, 0], [s0, h0, 0], [0.7, 0.7, 0.9, 0.9]); }
      // pale screen closing the arch
      P.use(S('paint', '#a0a4a4', 'paint', { glow: T.oGlow }));
      g.shape(w, [[a, ROOF], [b, ROOF], ...[...arc].reverse()], -th + 0.1);
      P.use(frame); bars(P, w, a, ROOF, b, SPRING + 0.5, -th + 0.15, Math.max(2, Math.round((b - a) / 1.3)), 4, 0.2);
      P.use(S('metal', '#8a8c8a', 'aluminium'));
      P.trim(w, a, SPRING - 0.15, -0.8, b, SPRING + 0.15, -0.5, TH);
    }
  }
}

export default tower({
  ids: [SUITES, BEA, R80, OCTAGON],
  build(ctx, base) {
    const T = TUNE, id = ctx.b.id, part = ctx.parts[0];
    if (id === SUITES) { suites(ctx, base, T); return; }
    if (ctx.parts.length !== 1 || part !== ctx.b.parts[part.index]) { base(); return; }
    if (id === R80) buildRobinson80(calmContext(ctx), part, (P, f) => robinson80(P, f, T));
    else if (id === BEA) buildEastAsia(calmContext(ctx), part, (P, F, R) => eastAsia(P, F, R, T));
    else octagon(ctx, part, base, T);
  },
});
