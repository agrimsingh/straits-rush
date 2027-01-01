// Five-foot way, shopfronts and furnished interiors.
import type { HeroMat } from '../../api';
import { ALL, arc, BOT, carved, glow, FRONT, joinery, lamp, LEFT, lime, M, plaster, RIGHT, S, shadeHex, TOP } from './kit';
import type { Hex, HeroSurface, Pen } from './kit';
import { shutters } from './props';
import { interior } from './rooms';

export const WALK = 0.12;
export type Pier = 'square' | 'round' | 'curve' | 'classic' | 'slim';
export type Front = 'open' | 'glass' | 'half' | 'fold' | 'arch' | 'bays';
export type Fit = 'hotpot' | 'dining' | 'cafe' | 'tea' | 'gift' | 'bar' | 'noodle' | 'none';

export interface Shop {
  front: Front; fit: Fit; pier: Pier; pierCol: Hex; way: number;
  floor: HeroSurface; ceil: Hex; frame: Hex;
  wall: Hex; wall2: Hex; inFloor: Hex; inCeil: Hex; top: Hex; seat: Hex; cloth?: Hex;
  light: Hex; power: number; deep?: number; pal?: Hex[]; stair?: boolean; live?: boolean;
  /** Fit-out in rooms.ts. */
  look?: string;
  /** Material of the interior walls. */
  wallMat?: HeroMat;
}

function pier(k: Pen, s: number, top: number, kind: Pier, col: Hex, dir: 1 | -1) {
  const c = lime(col, 0.3, 0.6), dk = plaster(shadeHex(col, 0.78), 0.45), w = kind === 'slim' ? 0.3 : 0.42;
  const a = dir > 0 ? s : s - w, b = a + w;
  k.use(c);
  if (kind === 'round') {
    const x = (a + b) / 2 + dir * 0.04;
    k.cyl(x, -0.28, 0.27, WALK, top, 14, 0.27, false);
    k.use(dk); k.cyl(x, -0.28, 0.31, WALK, WALK + 0.3, 14);
    k.use(c); k.cyl(x, -0.28, 0.27, top - 0.35, top - 0.18, 14, 0.36, false); k.box(x - 0.36, top - 0.18, -0.64, x + 0.36, top, 0.08, ALL);
  } else if (kind === 'curve') {
    // quarter-round return into the five-foot way
    const R = 0.8, x0 = dir > 0 ? s : s - 0.25, N = 10;
    k.box(x0, WALK, -1.1, x0 + 0.25, top, 0, 15);
    const cx = dir > 0 ? s + 0.25 + R : s - 0.25 - R;
    const P = (t: number, r = R): [number, number] => [cx - dir * Math.cos(t) * r, -0.2 - R + Math.sin(t) * r];
    const skin = carved('weather', col);
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * 1.5708, t1 = ((i + 1) / N) * 1.5708, [p, q] = dir > 0 ? [P(t0), P(t1)] : [P(t1), P(t0)];
      k.use(skin); k.wallq(p[0], p[1], q[0], q[1], WALK, top, [i / N * 0.45, 0, (i + 1) / N * 0.45, 1]);
      // moulded collar under the beam
      const [m, n] = dir > 0 ? [P(t0, R + 0.05), P(t1, R + 0.05)] : [P(t1, R + 0.05), P(t0, R + 0.05)];
      k.use(c); k.wallq(m[0], m[1], n[0], n[1], top - 0.55, top - 0.45);
      k.q([p[0], top - 0.55, p[1]], [q[0], top - 0.55, q[1]], [n[0], top - 0.55, n[1]], [m[0], top - 0.55, m[1]], [0, -1, 0]);
    }
    k.use(c); k.box(dir > 0 ? s : cx, top - 0.3, -1.1, dir > 0 ? cx : s, top, 0, ALL);
  } else {
    k.box(a, WALK, -0.45, b, top, 0, 6);
    k.use(carved('pier', col)); k.rect(a, WALK, b, top, 0); k.side(b, WALK, top, -0.45, 0, 1);
    k.use(dk); k.box(a - 0.03, WALK, -0.48, b + 0.03, WALK + 0.35, 0.03, 29);
    k.use(c);
    if (kind === 'classic') {
      k.box(a - 0.03, top - 0.5, -0.48, b + 0.03, top - 0.14, 0.03, 46);
      k.use(carved('capital', col)); k.rect(a - 0.03, top - 0.5, b + 0.03, top - 0.14, 0.03); k.side(b + 0.03, top - 0.5, top - 0.14, -0.48, 0.03, 1);
      k.use(c); k.box(a - 0.09, top - 0.14, -0.54, b + 0.09, top, 0.09);
      k.use(carved('shaft', col)); k.rect(a + 0.04, 0.7, b - 0.04, top - 0.6, 0.008); k.side(b + 0.008, 0.7, top - 0.6, -0.41, -0.04, 1);
      k.use(c);
    }
    else k.box(a - 0.03, top - 0.18, -0.48, b + 0.03, top, 0.03);
  }
}

/** Glazed screen with mullions. */
function glazing(k: Pen, s0: number, s1: number, h0: number, h1: number, d: number, fr: HeroSurface, kick = 0, tr = 2.5) {
  k.use(M.glass); k.rect(s0, h0 + kick, s1, h1, d);
  k.use(fr);
  if (kick) k.box(s0, h0, d - 0.05, s1, h0 + kick, d + 0.05, 31);
  const n = Math.max(1, Math.round((s1 - s0) / 1.1));
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(x - 0.035, h0 + kick, d - 0.04, x + 0.035, h1, d + 0.04, 15); }
  k.box(s0, h0 + tr, d - 0.04, s1, h0 + tr + 0.08, d + 0.04, FRONT | TOP | BOT | 2);
  k.box(s0, h1 - 0.08, d - 0.04, s1, h1, d + 0.04, FRONT | BOT | 2);
  k.box(s0, h0 + kick, d - 0.04, s1, h0 + kick + 0.08, d + 0.04, FRONT | TOP | 2);
}

/** Moulded arch over an opening. */
function archway(k: Pen, s0: number, s1: number, sp: number, ry: number, top: number, d: number, wall: HeroSurface, trim: HeroSurface, t = 0.12) {
  const mid = (s0 + s1) / 2, R = (s1 - s0) / 2, n = 14, a = arc(mid, sp, R, 0, Math.PI, n, ry), o = arc(mid, sp, R + t, 0, Math.PI, n, ry + t);
  for (let i = 0; i < n; i++) {
    const [p, q] = [a[i], a[i + 1]];
    k.use(wall);
    k.q([p[0], p[1], d], [q[0], q[1], d], [q[0], top, d], [p[0], top, d], [0, 0, 1]);
    k.q([p[0], p[1], d - 0.25], [q[0], q[1], d - 0.25], [q[0], q[1], d], [p[0], p[1], d], [0, -1, 0]);
    k.use(trim);
    k.q([p[0], p[1], d + 0.05], [q[0], q[1], d + 0.05], [o[i + 1][0], o[i + 1][1], d + 0.05], [o[i][0], o[i][1], d + 0.05], [0, 0, 1]);
    k.q([p[0], p[1], d], [q[0], q[1], d], [q[0], q[1], d + 0.05], [p[0], p[1], d + 0.05], [0, -1, 0]);
    k.q([o[i][0], o[i][1], d], [o[i + 1][0], o[i + 1][1], d], [o[i + 1][0], o[i + 1][1], d + 0.05], [o[i][0], o[i][1], d + 0.05], [0, 1, 0]);
  }
  k.use(trim); k.box(s0 - t, WALK, d, s0, sp, d + 0.05, 13); k.box(s1, WALK, d, s1 + t, sp, d + 0.05, 13);
}

export function shopfront(k: Pen, sh: Shop, gf: number, seed: number, ends: [boolean, boolean]) {
  const W = k.w, way = -sh.way, soff = gf - 0.55, y = WALK;
  const pierC = lime(sh.pierCol, 0.3, 0.6), fr = joinery(sh.frame, { detail: 0.5 });
  // walkway, beam and ceiling
  k.use(sh.floor); k.flat(0, W, way, 0.05, y);
  k.use(S('granite', '#8c8880', { wear: 0.3 })); k.rect(0, -0.4, W, y, 0.05);
  if (ends[0]) k.side(0, -0.4, y, way, 0.05, -1);
  if (ends[1]) k.side(W, -0.4, y, way, 0.05, 1);
  k.use(pierC); k.box(0, soff, -0.4, W, gf, 0, BOT | 2);
  k.use(carved('weather', sh.pierCol)); k.crop(0, soff, W, gf, 0, [0, 0.8, 1, 1]);
  k.use({ ...plaster(sh.ceil, 0.2), indoor: 0.2 }); k.flat(0, W, way, -0.4, soff + 0.25, true);
  // exposed joists on the older walkways
  if (seed % 4 === 0 || sh.front === 'fold') { k.use(M.soffitWood); for (let x = 0.6; x < W - 0.4; x += 0.55) k.box(x - 0.05, soff + 0.1, way, x + 0.05, soff + 0.25, -0.4, LEFT | RIGHT | BOT); }
  // party-wall returns in the walkway
  k.use(pierC);
  if (ends[0]) k.box(0, y, way, 0.3, soff + 0.25, -0.45, RIGHT | 2);
  else k.box(0, soff - 0.05, way, 0.2, soff + 0.25, -0.4, RIGHT | BOT);
  if (ends[1]) k.box(W - 0.3, y, way, W, soff + 0.25, -0.45, LEFT | 2);
  else k.box(W - 0.2, soff - 0.05, way, W, soff + 0.25, -0.4, LEFT | BOT);
  pier(k, 0, soff, sh.pier, sh.pierCol, 1); pier(k, W, soff, sh.pier, sh.pierCol, -1);
  // walkway downlights
  for (const x of [W * 0.3, W * 0.7]) {
    k.use(lamp(sh.light, 1.6)); k.lathe(x, soff + 0.17, way / 2 - 0.1, [[0.01, 0], [0.1, 0.02], [0.13, 0.08]], 10);
  }
  k.light(W / 2, soff - 0.2, way / 2, sh.light, 0.45 * sh.power + 0.15, 6.5, { live: sh.live });
  k.light(W / 2, 2.4, way - 0.6, sh.light, 0.6 * sh.power, 5, { spill: false });

  let s0 = 0.3, s1 = W - 0.3;
  const top = soff + 0.25;
  k.use(pierC); k.rect(0, y, 0.3, top, way); k.rect(W - 0.3, y, W, top, way);
  // staircase door to the upper floors
  if (sh.stair) {
    const a = s0, b = s0 + 1.15;
    k.use(pierC); k.rect(a, y + 2.6, b + 0.2, top, way); k.rect(b, y, b + 0.2, y + 2.6, way);
    k.reveal(a, y, b, y + 2.6, way - 0.3, way);
    k.use(carved('door', shadeHex(sh.frame, 1.3))); k.rect(a, y, b, y + 2.6, way - 0.3);
    k.use(M.brass); k.box(b - 0.14, y + 1.0, way - 0.3, b - 0.1, y + 1.25, way - 0.22);
    k.pane(a + 0.15, y + 2.72, b - 0.15, y + 3.1, way + 0.01, { room: 'lobby', lit: 0.5, kelvin: 3000, depth: 4, seed });
    k.use(fr); k.border(a + 0.15, y + 2.72, b - 0.15, y + 3.1, 0.05, way, way + 0.05);
    s0 = b + 0.2;
  }
  const mid = (s0 + s1) / 2;
  switch (sh.front) {
    case 'open':
      k.use(fr); k.box(s0, top - 0.4, way - 0.1, s1, top, way + 0.02, FRONT | BOT | 2);
      k.box(s0, y, way - 0.1, s0 + 0.1, top - 0.4, way + 0.02, 11); k.box(s1 - 0.1, y, way - 0.1, s1, top - 0.4, way + 0.02, 7);
      break;
    case 'glass':
      glazing(k, s0, s1, y, top, way, fr, 0.25);
      k.use(M.steel); for (const x of [mid - 0.12, mid + 0.12]) k.box(x - 0.015, y + 0.9, way + 0.04, x + 0.015, y + 1.6, way + 0.09, ALL);
      break;
    case 'half':
      glazing(k, s0, mid + 0.3, y, top, way, fr, 0.5);
      k.use(fr); k.box(mid + 0.3, y + 2.5, way - 0.05, s1, y + 2.58, way + 0.05, ALL); k.box(mid + 0.3, top - 0.08, way - 0.05, s1, top, way + 0.05, ALL);
      k.use(M.glass); k.rect(mid + 0.3, y + 2.58, s1, top - 0.08, way);
      break;
    case 'fold':
      k.use(fr); k.box(s0, y + 2.7, way - 0.06, s1, y + 2.8, way + 0.06, ALL); k.box(s0, top - 0.08, way - 0.05, s1, top, way + 0.05, ALL);
      k.use(M.glassFrost); k.rect(s0, y + 2.8, s1, top - 0.08, way);
      k.use(fr); for (let x = s0 + 0.6; x < s1 - 0.2; x += 0.6) k.box(x - 0.025, y + 2.8, way - 0.03, x + 0.025, top - 0.08, way + 0.03, 15);
      shutters(k, s0, y, s0 + 1.0, y + 2.7, way - 0.05, 'solid', sh.frame, 1.45, 1.3);
      shutters(k, s1 - 1.0, y, s1, y + 2.7, way - 0.05, 'solid', sh.frame, 1.3, 1.45);
      break;
    case 'arch': {
      const sp = y + 2.5, a = s0 + 0.3, b = s1 - 0.3, ry = Math.min(0.8, top - sp - 0.25);
      k.use(pierC); k.box(s0, y, way - 0.25, a, top, way, 9); k.box(b, y, way - 0.25, s1, top, way, 5);
      archway(k, a, b, sp, ry, top, way, pierC, fr, 0.1);
      k.use(fr); k.slab([[mid - 0.09, sp + ry - 0.02], [mid + 0.09, sp + ry - 0.02], [mid + 0.13, sp + ry + 0.2], [mid - 0.13, sp + ry + 0.2]], way, way + 0.09);
      // grey louvred doors either side of an open doorway
      shutters(k, a, y, a + 1.0, sp, way - 0.2, 'louvre', '#7c8a94', 0);
      shutters(k, b - 1.0, y, b, sp, way - 0.2, 'louvre', '#7c8a94', 1.2, 0);
      k.use(fr); k.box(a, sp, way - 0.28, b, sp + 0.1, way - 0.18, 49);
      for (const x of [a + 1.0, b - 1.0]) k.box(x - 0.04, y, way - 0.28, x + 0.04, sp + 0.5, way - 0.2, 13);
      for (const t of [0.25, 0.5, 0.75]) k.tube([mid, sp + 0.05, way - 0.22], [mid + Math.cos(t * Math.PI) * (b - a) / 2, sp + Math.sin(t * Math.PI) * ry, way - 0.22], 0.025, 4);
      break;
    }
    case 'bays': {
      // arched stair doorway, a solid pier for a poster, then the glazed shop bay
      const sp = y + 2.2, a = s0 + 0.1, b = a + 1.2, c = b + 1.15;
      k.use(pierC); k.box(s0, y, way - 0.25, a, top, way, 9); k.box(b, y, way - 0.25, c, top, way, 13);
      k.box(c, y + 2.8, way - 0.25, s1, top, way, 33);
      archway(k, a, b, sp, 0.55, top, way, pierC, plaster(shadeHex(sh.pierCol, 1.05), 0.2), 0.1);
      k.use(pierC); k.reveal(a, y, b, sp, way - 0.25, way); k.side(a, y, top, way - 1.2, way - 0.25, 1); k.side(b, y, top, way - 1.2, way - 0.25, -1);
      k.use(glow('stair', 0.8, '#ffd8b0')); k.wallq(a, way - 0.3, b, way - 1.2, y, sp + 0.6);
      glazing(k, c, s1, y, y + 2.8, way - 0.15, fr, 0.15, 2.3);
      s0 = b + 0.6;
      break;
    }
  }
  interior(k, sh, s0, s1, way, y, top, seed);
}
