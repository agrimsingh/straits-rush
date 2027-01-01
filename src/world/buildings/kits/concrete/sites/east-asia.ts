// Bank of East Asia Building, 60 Robinson Road. A curved screen of close-set silver fins over dark glass,
// between a dark stone core on Boon Tat Street and a white blade wall against Robinson Suites. Below the
// screen a glazed mezzanine sits over a thin canopy and the dark restaurant front seen in November 2026.
import { orient, shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import { F_BOTTOM, at, frameBetween } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Hex, Part, Vec2 } from '../../../core/types';
import type { RoomId } from '../../../rooms/catalog';
import { glazing } from '../character';
import { BOX, O, POST, Pen, S, TH, TV, noise, plan2, ringIn } from './pen';
import type { Grade } from './pen';

const K = { fin: '#a4a8ae', finGlow: 0.07, up: 0.16, lit: 0.3, dim: 0.5, f0: 0.15, room: 0.8, soffit: 0.22, sign: 0.3, pitch: 0.75 };

// s runs south-east along Boon Tat Street from the west corner; d points out to that street.
const CORE = 7, CORE_IN = -1.3, BACK = -27.2, END = -24.4, RIGHT = 26.9;
const FL = 0.12, CAN = 4.2, CAN1 = 4.5, MEZ = 7.6, FLOOR = 3.6, ROWS = 22, TOP = MEZ + ROWS * FLOOR, CROWN = 91;
const FIN = 0.45, SIGN = MEZ + 3 * FLOOR;
const NAME = 'BEA 东亚银行';

/** The screen line in plan, sampled along its length. */
export class Run {
  pts: Vec2[]; len: number[] = [0];
  constructor(pts: Vec2[]) { this.pts = pts; for (let i = 1; i < pts.length; i++) this.len.push(this.len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); }
  get L() { return this.len[this.len.length - 1]; }
  /** Point at u along the run, moved `out` metres outward. */
  p(u: number, out = 0): Vec2 {
    u = Math.max(0, Math.min(this.L, u));
    let i = 0; while (i < this.pts.length - 2 && this.len[i + 1] < u) i++;
    const a = this.pts[i], b = this.pts[i + 1], l = this.len[i + 1] - this.len[i], k = (u - this.len[i]) / l;
    const tx = (b[0] - a[0]) / l, td = (b[1] - a[1]) / l;
    return [a[0] + (b[0] - a[0]) * k - td * out, a[1] + (b[1] - a[1]) * k + tx * out];
  }
}

function screenLine(n: number): Run {
  // straight on Boon Tat, then a quarter ellipse that eases into the Robinson Road front
  const s0 = 17.5, rs = RIGHT - s0, rd = 17;
  const pts: Vec2[] = [[CORE, 0], [s0, 0]];
  for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push([s0 + rs * Math.sin(a), -rd + rd * Math.cos(a)]); }
  pts.push([RIGHT, END]);
  return new Run(pts);
}

const core = S('granite', '#4a4a4e', 'granite');
const white = S('paint', '#b8b8b4', 'panel', { glow: 0.06 });
const black = S('granite', '#26272a', 'granite-polished');
const silver = S('metal', '#a8acb0', 'aluminium', { glow: 0.08 });
const grade = (tint: Hex, night: number, day = 1.6): Grade => ({ tint, day, night: night * K.room });

/** `upper` draws everything above the mezzanine in place of this file's own shaft. */
export function buildEastAsia(ctx: BuildCtx, part: Part, upper?: (P: Pen, F: Frame, R: Run) => void) {
  const P = new Pen(ctx, part, 0.15), g = P.g;
  const F = frameBetween([-387.1, 258.1], [-369.2, 268.7], P.y);
  const R = screenLine(P.far ? 4 : 14);
  const W = (q: Vec2[]) => orient(q.map(([s, d]) => plan2(F, s, d)));
  const seg = (u0: number, u1: number, out = 0) => P.sub(F, R.p(u0, out), R.p(u1, out));
  /** Walk the run in pieces no longer than `step`. */
  const each = (u0: number, u1: number, step: number, out: number, fn: (f: Frame, u: number, i: number) => void) => {
    const n = Math.max(1, Math.round((u1 - u0) / step)), w = (u1 - u0) / n;
    for (let i = 0; i < n; i++) fn(seg(u0 + i * w, u0 + (i + 1) * w, out), u0 + i * w, i);
  };
  const body = W([...R.pts.map((_, i) => R.p(R.len[i], -FIN)), [RIGHT, BACK], [0, BACK], [0, CORE_IN], [CORE, CORE_IN]]);

  const glass = (lit: number, seed: number) => P.spec({ pattern: 'mullion', mat: 'metal', wall: '#262a30', trim: '#30343a', ...glazing('#343a44', K.f0, true), frame: '#2c3036', frameW: 0.5, bay: 1.5, floor: FLOOR, win: [0.97, 0.86], sill: 0.07, recess: 0.05, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0.05, interior: 'office', lit, emit: 0.7, warm: 0.55, neighbours: 0.6, duskDim: K.dim, wobble: 0.2, grime: 0.3, wear: 0.1, panelVar: 0.25, seed });
  const slot = glass(K.lit, 60);

  if (upper) {
    upper(P, F, R);
    if (P.far) { each(0, R.L, 6, 0, (f) => { P.use(black); P.rect(f, 0, -3, f.len, MEZ, -0.5); }); return; }
  } else shaft(P, F, R, W, seg, each, body, slot);
  if (P.far) return;
  ground(P, F, R, W, seg, each, !!upper);
}

type Each = (u0: number, u1: number, step: number, out: number, fn: (f: Frame, u: number, i: number) => void) => void;

function shaft(P: Pen, F: Frame, R: Run, W: (q: Vec2[]) => Vec2[], seg: (u0: number, u1: number, out?: number) => Frame, each: Each, body: Vec2[], slot: number) {
  const g = P.g;
  // roof and rear
  P.use(S('concrete', '#6e6e6c', 'concrete')); g.cap(body, P.y + TOP);
  const rear = P.sub(F, [RIGHT, BACK], [0, BACK]);
  g.facadeRect(rear, slot, 1.5, 0, 18, rear.len, TOP, 0, MEZ);
  P.use(core); P.rect(rear, 0, -3, rear.len, 18);

  if (P.far) {
    const farSlot = P.spec({ pattern: 'fins', mat: 'metal', wall: '#2a2e34', trim: K.fin, ...glazing('#343a44', K.f0, true), frame: K.fin, bay: 1.5, floor: FLOOR, win: [0.7, 0.95], sill: 0.02, interior: 'office', lit: K.lit, emit: 0.7, warm: 0.55, duskDim: K.dim, seed: 60 });
    each(0, R.L, 6, 0, (f) => { g.facadeRect(f, farSlot, 1.5, 0, MEZ, f.len, CROWN, 0, MEZ); P.use(black); P.rect(f, 0, -3, f.len, MEZ, -0.5); });
    P.use(core); P.rect(F, 0, -3, CORE, CROWN, CORE_IN); P.rect(P.sub(F, [0, BACK], [0, CORE_IN]), 0, -3, CORE_IN - BACK, CROWN);
    P.use(white); P.rect(P.sub(F, [RIGHT, END], [RIGHT, BACK]), 0, -3, END - BACK, CROWN);
    g.light('#e0202a', 2); P.rect(P.sub(F, R.p(22), R.p(34)), 2, TOP + 0.8, 11, TOP + 3, 0.3);
    return;
  }

  // ---- curtain wall and fins
  const n = Math.round(R.L / K.pitch), w = R.L / n;
  for (let i = 0; i + 1 < R.pts.length; i++) {
    const f = seg(R.len[i], R.len[i + 1], -FIN);
    g.facade(slot); g.rect(f, -0.03, MEZ, f.len + 0.03, TOP, 0, [R.len[i], -MEZ], 0.8, 0.9);
  }
  // gaps in the screen where a single fin stops short, as on the real front
  const gaps: [number, number, number][] = [[0.12, 0, 2], [0.3, 5, 8], [0.42, 0, 1.5], [0.55, 9, 13], [0.66, 2, 3], [0.78, 14, 17], [0.9, 6, 7.5]];
  P.use(S('metal', K.fin, 'aluminium', { glow: K.finGlow }));
  for (let i = 0; i <= n; i++) {
    const u = Math.min(R.L - 0.08, Math.max(0.08, i * w)), f = seg(Math.max(0, Math.min(R.L - 0.2, u - 0.1)), Math.max(0.2, Math.min(R.L, u + 0.1)));
    const gap = gaps.find(([q]) => Math.round(q * n) === i);
    const spans: [number, number][] = gap ? [[MEZ, MEZ + gap[1] * FLOOR], [MEZ + gap[2] * FLOOR, CROWN]] : [[MEZ, CROWN]];
    for (const [h0, h1] of spans) if (h1 - h0 > 0.1) fin(P, f, 0.1, h0, h1, i % 2 ? 0.55 : 1);
  }
  // rails closing the screen
  each(0, R.L, 2.5, 0, (f) => {
    P.use(silver); P.trim(f, -0.02, MEZ - 0.12, -FIN, f.len + 0.02, MEZ + 0.04, 0.03, TH);
    P.trim(f, -0.02, CROWN - 0.15, -0.2, f.len + 0.02, CROWN, 0.02, TH);
  });
  // crown sign in red letters
  const crown = P.sub(F, R.p(R.L * 0.42, 0.5), R.p(R.L * 0.42 + 15, 0.5));
  P.letters(crown, crown.len / 2, TOP + 2, crown.len, 2.8, 0.6, NAME, '#ff2a2a', 'bold', 3);
  P.use(S('concrete', '#3a3c40', 'concrete'));
  each(0, R.L, 5, -4, (f) => P.rect(f, -0.2, TOP, f.len + 0.2, CROWN - 0.6));

  // ---- name boards on both fronts
  board(P, seg(2.5, 11.3, 0.1));
  // the second board lies on the chord of the curve, clear of the fins
  const b0 = R.L - 14.5;
  board(P, seg(b0, b0 + 10.5, 0.45));

  // ---- core
  coreWalls(P, F);

  // ---- white blade at the Robinson Suites end, notched every few floors
  const blade = P.sub(F, [RIGHT, END], [RIGHT, BACK]);
  P.use(white); g.box(blade, 1.2, -3, -3, blade.len, CROWN, 0.1, TV);
  P.use(black); P.rect(blade, 0, -3, 1.2, CROWN, -1.2, 0.7, 0.8);
  P.use(white); P.quad(blade, [1.2, -3, 0.1], [1.2, -3, -1.2], [1.2, CROWN, -1.2], [1.2, CROWN, 0.1], [0.9, 0.6, 0.6, 0.9]);
  P.quad(blade, [0, MEZ, -1.2], [0, MEZ, -FIN], [0, CROWN, -FIN], [0, CROWN, -1.2]);
  for (let r = 0; r <= ROWS; r += 3) g.box(blade, 0, MEZ + r * FLOOR - 0.5, -1.2, 1.2, MEZ + r * FLOOR, 0.05, BOX);
}

function ground(P: Pen, F: Frame, R: Run, W: (q: Vec2[]) => Vec2[], seg: (u0: number, u1: number, out?: number) => Frame, each: Each, own: boolean) {
  const g = P.g;

  // ---- mezzanine under the screen
  const soffit = W([...R.pts.map((_, i) => R.p(R.len[i], -0.05)), [RIGHT, BACK + 1], [CORE, BACK + 1]]);
  P.use(S('paint', '#b4b2ac', 'paint', { glow: K.soffit * 0.6 })); g.cap(soffit, P.y + MEZ - 0.02, [], true);
  const M = -2.2, mez: RoomId[] = ['chinese-formal', 'open-loft', 'lobby-concierge', 'chinese-formal', 'lobby-sandstone', 'open-corporate', 'chinese-formal', 'lobby-concierge'];
  each(0, R.L, 4.6, M, (f, _u, i) => {
    P.use(black); P.rect(f, -0.3, CAN, f.len + 0.3, MEZ, -0.15);
    P.room(f, mez[i % mez.length], 0, CAN1, f.len, MEZ, 0, 60 + i * 5, { grade: grade('#ffc890', i % 3 === 1 ? 0.05 : 0.11), warm: 0.8, reflect: 0.7 });
    P.frame(f, 0, CAN1, f.len, MEZ, 0, '#3a3c40', 1.5);
  });
  P.use(black);
  P.quad(F, [CORE, CAN, 0], [CORE, CAN, M], [CORE, MEZ, M], [CORE, MEZ, 0]);
  P.quad(F, [RIGHT + M, CAN, END], [RIGHT, CAN, END], [RIGHT, MEZ, END], [RIGHT + M, MEZ, END]);
  // slim columns carrying the screen
  P.use(S('metal', '#a0a4a8', 'aluminium', { glow: 0.12 }));
  for (let u = 0.3; u < R.L; u += R.L / 12) { const [x, z] = plan2(F, ...R.p(u, -0.6)); g.cyl(x, P.y + CAN1, z, 0.13, MEZ - CAN1, 8, 0.13, false); }

  // ---- canopy
  const OUT = 1.6, edge: Vec2[] = R.len.map((u) => R.p(u, OUT));
  const canopy = W([[CORE - 0.5, OUT], ...edge, [RIGHT - 6, END], [CORE - 0.5, -6]]);
  P.use(S('metal', '#8a8c8e', 'aluminium')); g.cap(canopy, P.y + CAN1);
  P.use(S('paint', '#c8c2b8', 'paint', { glow: K.soffit })); g.cap(canopy, P.y + CAN, [], true);
  each(0, R.L, 2.5, OUT, (f) => { P.use(silver); P.rect(f, -0.08, CAN, f.len + 0.08, CAN1); });
  P.use(silver); P.quad(F, [CORE - 0.5, CAN, -4], [CORE - 0.5, CAN, OUT], [CORE - 0.5, CAN1, OUT], [CORE - 0.5, CAN1, -4]);
  P.rect(F, CORE - 0.5, CAN, CORE, CAN1, OUT);
  P.quad(F, [RIGHT + OUT, CAN, END], [RIGHT - 3, CAN, END], [RIGHT - 3, CAN1, END], [RIGHT + OUT, CAN1, END]);
  each(0.5, R.L - 0.5, 2.4, 0.4, (f) => {
    g.light('#ffe0b8', 2.2); P.ceil(f, f.len / 2 - 0.2, -0.2, f.len / 2 + 0.2, 0.2, CAN - 0.03, 1, 1);
    g.light('#ffe0b8', 1.8); P.ceil(f, f.len / 2 - 0.2, -2.6, f.len / 2 + 0.2, -2.2, CAN - 0.03, 1, 1);
  });
  // uplights along the canopy edge
  P.use(S('metal', '#9a9ca0', 'aluminium'));
  for (let u = 0.6; u < R.L; u += 1.5) { const [x, z] = plan2(F, ...R.p(u, OUT - 0.3)); g.cyl(x, P.y + CAN1, z, 0.1, 0.3, 6); }

  // ---- ground floor
  const apron = W([[0, OUT], ...edge, [RIGHT, BACK], [0, BACK]]);
  P.use(S('granite', '#6e6c6a', 'granite', { glow: K.soffit * 0.25 })); g.cap(apron, P.y + FL);
  P.use(black); g.walls(apron, P.y - 3, P.y + FL);
  const G = -3.6, count = 8, gw = R.L / count;
  for (let i = 0; i < count; i++) {
    const f = seg(i * gw, (i + 1) * gw, G), L = f.len;
    P.use(black); P.rect(f, -0.5, 0, L + 0.5, CAN, -0.12, 0.8, 0.7);
    if (i === 0) {
      // entrance up a short flight
      P.room(f, 'lobby-cream', 0.6, 0.7, L - 0.6, 3.6, 0, 71, { grade: grade('#ffb868', 0.3, 4), warm: 0.9 });
      P.frame(f, 0.6, 0.7, L - 0.6, 3.6, 0, '#3a3a3a', 1.3);
      P.use(S('granite', '#8e8a84', 'granite', { glow: 0.1 }));
      for (let k = 0; k < 4; k++) P.trim(f, 0.5, 0, 0, L - 0.5, 0.7 - k * 0.15, 0.5 + k * 0.32, BOX);
      P.use(white); P.box(f, 0, 0, -0.2, 0.5, CAN, 1.2, TV);
    } else if (i <= 3) {
      // black cladding of the restaurant front
      const clad = S('granite', '#3a3b3f', 'granite-polished', { glow: 0.05 });
      P.use(clad); P.box(f, 0, 0, -0.2, L, CAN, 0.25, TV);
      P.use(S('paint', '#16171a'));
      for (let x = 1.2; x < L - 0.3; x += 1.2) P.rect(f, x, FL, x + 0.04, CAN, 0.27);
      P.rect(f, 0, 2.7, L, 2.74, 0.27);
      P.use(clad); P.wash(f, L / 2, CAN - 0.05, 0.29, L * 0.45, 2.6, 0.5 * K.room);
      if (i === 3) {
        P.letters(f, L / 2, 3.5, L - 0.6, 0.6, 0.32, 'PURE GEM', '#e8dcc8', 'sans', 1.4);
        P.letters(f, L / 2 + 0.3, 3.02, L - 1.6, 0.24, 0.32, 'CHINESE CUISINE', '#d8ccb8', 'sans', 1);
      } else if (i === 2) {
        for (const x of [0.9, 2.1]) {
          P.use(S('metal', '#3a3c40', 'steel-dark')); P.trim(f, x + 0.37, 0, 0.5, x + 0.43, 1.3, 0.56, POST); P.trim(f, x, 1.25, 0.5, x + 0.8, 1.85, 0.58, BOX);
          P.use(S('paint', '#6a5444', 'paint', { glow: 0.15 })); P.rect(f, x + 0.06, 1.31, x + 0.74, 1.79, 0.6);
        }
      }
    } else if (i < count - 1) {
      P.room(f, i % 2 ? 'chinese-formal' : 'lounge-heritage', 0.15, FL, L - 0.15, 3.7, 0, 80 + i * 3, { grade: grade('#ffb060', 0.2, 1.2), warm: 0.9, reflect: 0.9 });
      P.frame(f, 0.15, FL, L - 0.15, 3.7, 0, '#1e1e20', 1.5);
      P.use(black); P.trim(f, -0.1, 3.7, -0.2, L + 0.1, CAN, 0.12, TH);
    } else {
      P.use(white); P.rect(f, 0, 0, L, CAN, 0, 0.9, 0.7);
      P.use(S('metal', '#8a8c8e', 'steel-brushed')); P.rect(f, 1, FL, 2.1, 2.4, 0.03);
    }
    if (i === 0 || i === 4 || i === 6) P.spill(f, L / 2, 3.4, 2.5, '#ffc890', 10 * K.room, 11);
  }
  P.use(black);
  P.quad(F, [CORE, 0, CORE_IN], [CORE, 0, G - 0.2], [CORE, CAN, G - 0.2], [CORE, CAN, CORE_IN]);
  P.quad(F, [RIGHT + G - 0.2, 0, END], [RIGHT, 0, END], [RIGHT, CAN, END], [RIGHT + G - 0.2, CAN, END]);
  if (own) return;
  P.use(S('concrete', '#6e6e6c')); g.cap(ringIn(F, 2, BACK + 4, 18, -10), P.y + TOP + 3);
  P.use(S('louvre', '#6a6c6e', 'louvre')); g.walls(ringIn(F, 2, BACK + 4, 18, -10), P.y + TOP, P.y + TOP + 3);
}

/** One blade of the screen. Uplights on the canopy wash its foot. */
function fin(P: Pen, f: Frame, c: number, h0: number, h1: number, wash: number) {
  const g = P.g, hw = 0.08, reach = 8;
  const rows = [h0, ...[MEZ + 2.5, MEZ + reach].filter((h) => h > h0 + 0.1 && h < h1 - 0.1), h1];
  const glowAt = (h: number) => K.finGlow + K.up * wash * Math.max(0, 1 - (h - MEZ) / reach) ** 2;
  const face = (a: Vec2, b: Vec2, nx: number, nz: number, ka: number, kb: number, lo: number, hi: number) => {
    const A = at(f, a[0], 0, a[1]), B = at(f, b[0], 0, b[1]);
    const v = (q: number[], h: number, k: number, u: number) => { g.color(shadeHex(K.fin, k)); g.glow(glowAt(h) * k); return g.vtx(q[0], f.y + h, q[2], nx, 0, nz, u, h, 1); };
    const i = v(A, lo, ka, 0); v(B, lo, kb, 0.4); v(B, hi, kb, 0.4); v(A, hi, ka, 0);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  };
  for (let r = 0; r + 1 < rows.length; r++) {
    const lo = rows[r], hi = rows[r + 1];
    face([c - hw, 0], [c + hw, 0], f.nx, f.nz, 1.1, 1.1, lo, hi);
    face([c - hw, -FIN], [c - hw, 0], -f.tx, -f.tz, 0.5, 0.85, lo, hi);
    face([c + hw, 0], [c + hw, -FIN], f.tx, f.tz, 0.7, 0.42, lo, hi);
  }
  g.glow(K.finGlow); g.color(K.fin);
  P.trim(f, c - hw, h0, -FIN, c + hw, h0 + 0.01, 0, F_BOTTOM);
}

/** Name board: a white end and a red field with white letters. */
export function board(P: Pen, f: Frame) {
  const L = f.len, cut = 2.2, red = '#a8101c';
  P.use(S('paint', '#c8c8c6', 'paint', { glow: K.sign * 0.35 })); P.g.box(f, 0, SIGN, -0.8, cut, SIGN + 1.7, 0.1, BOX);
  P.use(S('paint', red, 'paint', { glow: K.sign })); P.g.box(f, cut, SIGN, -0.8, L, SIGN + 1.7, 0.1, BOX);
  P.g.sign(f, cut + 0.2, SIGN + 0.1, L - 0.2, SIGN + 1.6, 0.14, { text: NAME, bg: red, fg: '#ffffff', face: 'bold', glow: 1.3, boardGlow: K.sign, pad: 0.08 });
}

/** Dark stone core with staggered slot windows. */
function coreWalls(P: Pen, F: Frame) {
  const g = P.g;
  const front = P.sub(F, [0, CORE_IN], [CORE, CORE_IN]), side = P.sub(F, [0, BACK], [0, CORE_IN]);
  const ret = P.sub(F, [CORE, CORE_IN], [CORE, 0]);
  P.use(core); P.rect(ret, 0, MEZ, ret.len, CROWN);
  P.rect(side, 0, -3, side.len, CROWN, 0, 0.8, 1);
  P.rect(front, 0, -3, CORE, MEZ, 0, 0.8, 0.9);
  const holes: [number, number, boolean][] = [];
  for (let r = 0; r < ROWS; r++) holes.push([r % 2 ? 4.4 : 2.2, MEZ + r * FLOOR + 0.8, noise(r, 7) < 0.6]);
  P.wall(front, 0, MEZ, CORE, CROWN, holes.map(([x, y]) => O(x - 0.5, y, x + 0.5, y + 2)));
  for (const [x, y, on] of holes) {
    P.use(core); P.reveal(front, O(x - 0.5, y, x + 0.5, y + 2), 0, 0.3);
    if (on) g.light('#dce6ff', 1.1); else P.use(S('glass', '#20242a'));
    P.rect(front, x - 0.5, y, x + 0.5, y + 2, -0.3);
  }
  // panel joints
  P.use(S('paint', '#2e2e32'));
  for (let r = 0; r <= ROWS; r++) P.rect(front, 0, MEZ + r * FLOOR, CORE, MEZ + r * FLOOR + 0.06, 0.02);
  g.light('#dce6ff', 0.9);
  for (let r = 0; r < ROWS; r += 2) P.rect(side, side.len - 5, MEZ + r * FLOOR + 0.8, side.len - 4, MEZ + r * FLOOR + 2.6, 0.05);
  P.use(S('metal', '#3a3c40', 'steel-dark')); g.box(front, 1.5, FL, 0, 3.5, 2.6, 0.06, TV);
}
