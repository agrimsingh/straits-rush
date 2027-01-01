// The bowed entrance corner and the recess above it with stacked canted bays.
import { orient } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { F, Q, shift } from './kit';
import type { Kit } from './kit';
import { balcony, band, bayWall, column, consoles, lamp, opening, parapet, reverse, stoneBase } from './front';
import { ARC, CLAY, DARK, FASCIA, FLOOR, INNER, JOINERY, KERB, RAFTER, RED, REVEAL, RIDGE, ROSES, SLAT, SOFFIT, TRIM, WALL, glass, shopGlass, wall } from './look';
import { BACKF, BALC, CEIL, CHORD, CORN, CUT, DECK, MAXW, PECK, EAVE, FLR, RET, RET_M, RET_P, SET5, SLAB, TERR, THICK, W2, W3, W4, WALK, bow, mx, ps } from './plan';
import { board, shopfront } from './shops';
import { shutter } from './windows';

const TOPC = EAVE + 0.5;

/** Facets of the bowed front: [u0, u1, kind]. */
const FACETS: [number, number, 'pier' | 'door' | 'arch'][] = [[0, 0.045, 'pier'], [0.045, 0.24, 'door'], [0.24, 0.335, 'pier'], [0.335, 0.665, 'arch'], [0.665, 0.76, 'pier'], [0.76, 0.955, 'door'], [0.955, 1, 'pier']];

function curve(k: Kit, u0: number, u1: number, h0: number, h1: number, d: number, n: number, inward = false) {
  for (let i = 0; i < n; i++) {
    const a = bow(u0 + ((u1 - u0) * i) / n, d), b = bow(u0 + ((u1 - u0) * (i + 1)) / n, d);
    if (inward) k.quad(k.wp(b, h0), k.wp(a, h0), k.wp(a, h1), k.wp(b, h1)); else k.quad(k.wp(a, h0), k.wp(b, h0), k.wp(b, h1), k.wp(a, h1));
  }
}

function ground(k: Kit) {
  const inner = shift(CHORD, 0, -2.6);
  const floor = orient([ps(CUT), ...Array.from({ length: 7 }, (_, i) => bow((i + 1) / 8)), mx(CUT), mx(CUT, WALK), Q(inner, CHORD.len - 0.6), Q(inner, 0.6), ps(CUT, WALK)]);
  k.use(FLOOR); k.cap(floor, FLR);
  k.use(SOFFIT); k.cap(orient([ps(CUT), ...Array.from({ length: 7 }, (_, i) => bow((i + 1) / 8, -0.3)), mx(CUT), mx(CUT, WALK), Q(inner, CHORD.len - 0.6), Q(inner, 0.6), ps(CUT, WALK)]), CEIL, true);
  k.use(KERB); curve(k, 0, 1, -0.6, FLR, -0.03, 8);
  FACETS.forEach(([u0, u1, kind], i) => {
    const f = F(bow(u0), bow(u1));
    if (kind === 'pier') {
      k.use(ARC); k.rect(f, 0, 1.45, f.len, CORN + 0.1);
      if (k.near) { k.use(INNER); k.rect(reverse(f, 0, f.len, -THICK), 0, 1.45, f.len, CEIL); }
      stoneBase(k, f, 0, f.len, i, u0 > 0, u1 < 1);
    } else if (kind === 'door') opening(k, f, 0, f.len, 0, f.len, 2.95, 0);
    else opening(k, f, 0, f.len, 0, f.len, 3.0, 0.9);
  });
  // inner wall
  const L = CHORD.len, c = L / 2;
  const sides = [F(ps(CUT, WALK), Q(inner, 0.6)), F(Q(inner, L - 0.6), mx(CUT, WALK))];
  k.use(INNER); for (const s of sides) k.rect(s, 0, 0, s.len, CEIL);
  const doors: [number, number, number][] = [[1.3, 2.6, 2.9], [c - 1.3, c + 1.3, 3.8], [L - 2.6, L - 1.3, 2.9]];
  if (k.near) {
    k.wall(inner, 0.6, 0, L - 0.6, CEIL, 0, doors.map(([a, b, t]) => [a, 0, b, t]));
    doors.forEach(([a, b, t], i) => shopfront(k, inner, a, b, 0, 400 + i, i === 1 ? 0.5 : 0.15, i === 1 ? 3 : 1, i === 1 ? 1 : 0, { top: t }));
    board(k, inner, 'mouth', c, 2.95, 1.5, 0.67, -0.08, { glow: 0.6, glowColor: '#ffb060' });
    // red planter beside the entrance
    const [x, z] = Q(CHORD, c + 1.9, 0.3);
    k.contact(CHORD, c + 1.9, 0.3, FLR, 0.5, 0.5);
    k.use(RED); k.lathe(x, z, [[0.2, FLR], [0.27, FLR + 0.5], [0.29, FLR + 0.52], [0.29, FLR + 0.58]], 10);
    k.use({ mat: 'foliage', tint: '#4c6a3a', bounce: 0.4 }); k.blob([x, k.g + FLR + 0.85, z], 0.32, 0.38, 0.32, 8, 0.3);
  } else {
    k.rect(inner, 0.6, 0, L - 0.6, CEIL);
    for (const [a, b, t] of doors) k.pane(inner, a, FLR, b, t, 0.05, shopGlass(401, 0.6));
  }
  lamp(k, CHORD, c, -0.8, 0.4);
}

/** Smooth strip along the bowed front. */
function sweepBow(k: Kit, u0: number, u1: number, prof: [number, number][], n: number, lift: (u: number) => number = () => 0) {
  for (let j = 0; j + 1 < prof.length; j++) {
    const [d0, h0] = prof[j], [d1, h1] = prof[j + 1], l = Math.hypot(d1 - d0, h1 - h0) || 1, nd = (h1 - h0) / l, nh = -(d1 - d0) / l;
    const pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const u = u0 + ((u1 - u0) * i) / n, f = F(bow(u - 0.01), bow(u + 0.01)), y = lift(u);
      pos.push(k.wp(bow(u, d0), h0 + y), k.wp(bow(u, d1), h1 + y));
      const N: Vec3 = [f.n[0] * nd, nh, f.n[1] * nd]; nn.push(N, N); uv.push([u * 10, h0 + d0], [u * 10, h1 + d1]);
      if (i < n) { const q = i * 2; idx.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    }
    k.m.raw(pos, nn, uv, idx);
  }
}

function nameWall(k: Kit) {
  const n = k.near ? 16 : 6;
  k.use(TRIM);
  const prof: [number, number][] = k.near ? [[-0.3, CORN], [0.08, CORN + 0.03], [0.1, CORN + 0.1], [0.24, CORN + 0.16], [0.36, CORN + 0.2], [0.4, CORN + 0.24], [0.4, DECK - 0.04], [0.36, DECK], [0, DECK]] : [[-0.3, CORN + 0.05], [0.36, CORN + 0.26], [0.36, DECK - 0.05], [0, DECK - 0.03]];
  sweepBow(k, 0, 1, prof, n);
  // mitre into the cornices of both wings
  for (let j = 0; j + 1 < prof.length; j++) {
    const [d0, h0] = prof[j], [d1, h1] = prof[j + 1];
    k.quad(k.p(PECK, PECK.len, h0, d0), k.wp(bow(0, d0), h0), k.wp(bow(0, d1), h1), k.p(PECK, PECK.len, h1, d1));
    k.quad(k.wp(bow(1, d0), h0), k.p(MAXW, 0, h0, d0), k.p(MAXW, 0, h1, d1), k.wp(bow(1, d1), h1));
  }
  const terrace = orient([...Array.from({ length: 9 }, (_, i) => bow(i / 8)), mx(CUT, RET), ps(CUT, RET)]);
  k.use({ mat: 'paving', tint: '#8c8a86' }); k.cap(terrace, DECK - 0.02);
  const part = (u0: number, u1: number, top: number, m: number, lift?: (u: number) => number) => {
    const L = lift ?? (() => 0);
    k.use(WALL);
    for (let i = 0; i < m; i++) {
      const a = u0 + ((u1 - u0) * i) / m, b = u0 + ((u1 - u0) * (i + 1)) / m;
      k.quad(k.wp(bow(a), DECK - 0.05), k.wp(bow(b), DECK - 0.05), k.wp(bow(b), top + L(b)), k.wp(bow(a), top + L(a)));
    }
    sweepBow(k, u0, u1, [[-0.25, top], [-0.25, DECK - 0.05]], m);
    k.use(TRIM); sweepBow(k, u0, u1, [[0, top - 0.02], [0.05, top], [0.05, top + 0.1], [-0.3, top + 0.1], [-0.3, top]], m, lift);
  };
  part(0, 0.3, DECK + 0.95, n / 4 | 0 || 2); part(0.7, 1, DECK + 0.95, n / 4 | 0 || 2);
  part(0.3, 0.7, DECK + 1.3, n / 2, (u) => 0.14 * (1 - Math.abs(u - 0.5) / 0.2));
  k.use(WALL);
  for (const [u, sg] of [[0.3, -1], [0.7, 1]]) {
    const f = F(bow(u - 0.01), bow(u + 0.01));
    k.quadT(k.wp(bow(u), DECK + 0.95), k.wp(bow(u, -0.25), DECK + 0.95), k.wp(bow(u, -0.25), DECK + 1.4), k.wp(bow(u), DECK + 1.4), [f.t[0] * sg, 0, f.t[1] * sg]);
  }
  // lettering follows the curve in strips
  const strip = (name: string, u0: number, u1: number, h0: number, h1: number, m: number) => {
    k.use({ ...WALL, sculpt: name });
    for (let i = 0; i < m; i++) {
      const A = u0 + ((u1 - u0) * i) / m, B = u0 + ((u1 - u0) * (i + 1)) / m, f = F(bow(A), bow(B));
      k.mapped(f, [[0, h0], [f.len, h0], [f.len, h1], [0, h1]], 0.025, [(-f.len * i), h0, f.len * (m - i), h1]);
    }
  };
  strip('name', 0.24, 0.76, DECK + 0.2, DECK + 0.7, 8);
  strip('namezh', 0.39, 0.61, DECK + 0.8, DECK + 1.2, 4);
}

/** Canted bay on the back wall. */
function canted(k: Kit) {
  const c = BACKF.len / 2;
  const plan = (hw: number, fw: number, p: number): Vec2[] => [Q(BACKF, c - hw, 0), Q(BACKF, c - fw, p), Q(BACKF, c + fw, p), Q(BACKF, c + hw, 0)];
  const faces = (P: Vec2[]) => [F(P[0], P[1]), F(P[1], P[2]), F(P[2], P[3])];
  const hood = (y: number, hw: number, fw: number, p: number) => {
    const lo = plan(hw + 0.6, fw + 0.3, p + 0.6), hi = plan(hw - 0.2, fw - 0.1, p - 0.3), up = 0.8;
    for (let i = 0; i < 3; i++) {
      const f = F(lo[i], lo[i + 1]);
      k.use(CLAY[i]); k.quad(k.wp(lo[i], y), k.wp(lo[i + 1], y), k.wp(hi[i + 1], y + up), k.wp(hi[i], y + up));
      k.use(FASCIA); k.rect(f, 0, y - 0.14, f.len, y + 0.02);
      if (k.near) {
        k.use(RAFTER);
        const m = i === 1 ? 3 : 1;
        for (let j = 0; j < m; j++) { const s = ((j + 0.5) * f.len) / m; k.box(f, s - 0.07, y - 0.28, -1.0, s + 0.07, y - 0.1, -0.2, 45); }
      }
    }
    k.use(SOFFIT); k.cap(orient(lo), y - 0.1, true);
    k.use(CLAY[0]); k.cap(orient(hi), y + up);
    if (k.near) { k.use(RIDGE); for (const i of [1, 2]) { k.rod(k.wp(lo[i], y + 0.05), k.wp(hi[i], y + up + 0.05), 0.08, 5); k.cyl(lo[i][0], lo[i][1], 0.09, y, y + 0.25, 5, 0.03); } }
  };
  const body = (P: Vec2[], y0: number, y1: number, s0: number, s1: number, seed: number, lit: number, doors: boolean) => {
    faces(P).forEach((f, i) => {
      const m = i === 1 ? 0.25 : 0.28, a = m, e = f.len - m, d = -0.2;
      k.use(wall('#cdd0d3', { bounce: 0.45 }));
      if (!k.near) { k.rect(f, 0, y0, f.len, y1); k.pane(f, a, s0, e, s1, 0.04, glass(seed + i, lit, { bars: [i === 1 ? 2 : 1, 2], frameColor: doors ? '#a8706f' : '#c9c6be' })); return; }
      k.wall(f, 0, y0, f.len, y1, 0, [[a, s0, e, s1]]);
      k.use(REVEAL); k.reveal(f, a, s0, e, s1, d, 0);
      const tr = doors ? s1 : s1 - 0.55;
      k.pane(f, a, s0, e, tr, d, glass(seed + i, lit, { room: 'home' }));
      const n = i === 1 ? 2 : 1, w = (e - a) / n;
      if (!doors) {
        k.use(DARK); k.rect(f, a, tr, e, s1, d);
        k.use(SLAT); for (let j = 0; j < 5; j++) k.rect(f, a, tr + 0.08 + j * 0.09, e, tr + 0.13 + j * 0.09, d + 0.03);
      }
      k.use(doors || i !== 1 ? ROSES[1] : JOINERY);
      k.box(f, a, s0, d, a + 0.07, s1, d + 0.06, 9); k.box(f, e - 0.07, s0, d, e, s1, d + 0.06, 5);
      k.box(f, a, s0, d, e, s0 + 0.07, d + 0.06, 17); k.box(f, a, s1 - 0.07, d, e, s1, d + 0.06, 33);
      if (!doors) k.box(f, a, tr - 0.05, d, e, tr + 0.05, d + 0.07, 49);
      if (n === 2) k.box(f, (a + e) / 2 - 0.04, s0, d, (a + e) / 2 + 0.04, s1, d + 0.06, 13);
      k.rect(f, a, (s0 + tr) / 2 + 0.2, e, (s0 + tr) / 2 + 0.25, d + 0.04);
      if (!doors && n === 2) { shutter(k, f, a + 0.02, s0 + 0.02, -0.06, 0.4, tr - s0 - 0.08, 85, 1, 1, false); shutter(k, f, e - 0.02, s0 + 0.02, -0.06, 0.4, tr - s0 - 0.08, 85, -1, 1, false); }
      if (doors) for (let j = 0; j < n; j++) shutter(k, f, a + j * w + 0.02, s0 + 0.02, -0.08, w - 0.04, s1 - s0 - 0.04, 0, 1, 1, false);
      if (!doors) { k.use(TRIM); k.ledge(f, -0.02, s0 - 0.14, 0, f.len + 0.02, s0, 0.12); }
    });
  };
  const P1 = plan(2.2, 1.25, 1.25), P2 = plan(1.8, 1.05, 0.8);
  body(P1, DECK - 0.05, 8.9, W2, 8.3, 500, 0.25, false); hood(8.8, 2.2, 1.25, 1.25);
  body(P1, 9.3, 12.6, W3 + 0.1, 12.1, 510, 0.55, false); hood(12.5, 2.2, 1.25, 1.25);
  // small balcony on the fourth floor
  const B = plan(2.25, 1.3, 1.35);
  k.use(TRIM); k.prism(orient(B), 13.2, W4, true, true);
  faces(B).forEach((f, i) => parapet(k, f, 0, f.len, [f.len / 2], 0, W4 - 0.1, W4 + 0.85, i === 1 ? 0.6 : 0.25));
  body(P2, W4, 16.6, W4 + 0.1, 15.6, 520, 0.25, true); hood(16.1, 1.8, 1.05, 0.8);
}

function archTop(k: Kit) {
  const f = BACKF, c = f.len / 2, r = 2.0, y = 16.9, d = -0.3;
  k.use(wall('#cdd0d3', { bounce: 0.5 }));
  if (!k.near) {
    k.rect(f, 0, DECK - 0.05, f.len, TOPC);
    k.use(ROSES[1]); k.shape(f, k.segPts(c, y, r, r, 6), 0.04);
    return;
  }
  k.wall(f, 0, DECK - 0.05, f.len, TOPC, 0, [[c - r, y, c + r, y + r]]);
  k.spandrel(f, c, y, r, y + r, 0, 14);
  k.use(REVEAL); k.soffit(f, c, y, r, d, 0, 14); k.flat(f, c - r, c + r, d, 0, y);
  k.pane(f, c - r, y, c + r, y + r, d, glass(530, 0.35, { room: 'home' }));
  k.use(WALL);
  k.box(f, c - 1.05, y, d, c - 0.8, y + r - 0.1, d + 0.12, 13); k.box(f, c + 0.8, y, d, c + 1.05, y + r - 0.1, d + 0.12, 13);
  k.arc(f, c, y, r - 0.12, r + 0.02, 0, Math.PI, d + 0.1, d + 0.1, 14);
  k.use(ROSES[1]);
  for (const x of [-0.78, -0.4, 0, 0.4, 0.78, -1.5, 1.5]) k.box(f, c + x - 0.04, y, d, c + x + 0.04, y + Math.sqrt(r * r - x * x) - 0.05, d + 0.06, 13);
  k.box(f, c - r, y, d, c + r, y + 0.1, d + 0.06, 17); k.box(f, c - 0.8, y + 0.8, d, c + 0.8, y + 0.88, d + 0.06, 49);
  k.use(TRIM);
  k.sweep(f, c, y, 0, Math.PI, [[r, 0], [r, 0.1], [r + 0.22, 0.12], [r + 0.26, 0]], 14);
  k.slab(f, [[c - 0.14, y + r - 0.05], [c + 0.14, y + r - 0.05], [c + 0.22, y + r + 0.5], [c - 0.22, y + r + 0.5]], 0, 0.2);
  k.mould(f, 0, f.len, [[0, TOPC - 0.3], [0.25, TOPC - 0.22], [0.3, TOPC], [0, TOPC]]);
}

export function corner(k: Kit) {
  if (k.far) {
    k.use(WALL); curve(k, 0, 1, -0.5, DECK + 1.0, 0, 4);
    for (const f of [RET_P, RET_M, BACKF]) k.rect(f, 0, DECK, f.len, f === BACKF ? TOPC : EAVE + 0.8);
    k.use(CLAY[0]); k.prism(orient([Q(BACKF, 1.3), Q(BACKF, 2.1, 1.2), Q(BACKF, BACKF.len - 2.1, 1.2), Q(BACKF, BACKF.len - 1.3)]), DECK, 16.5);
    k.use(TRIM); for (const f of [RET_P, RET_M]) k.box(f, 0, SLAB, 0, f.len, TERR + 0.9, BALC, 33);
    return;
  }
  ground(k); nameWall(k);
  for (const [f, isP] of [[RET_P, true], [RET_M, false]] as [HeroFrame, boolean][]) {
    const c = isP ? 1.6 : RET - 1.6, e0 = isP ? 1 : 0, e1 = isP ? 0 : 1;
    const seed = isP ? 600 : 610;
    // the bay tile is centred on the window, so split the wall around it
    const hw = 0.7, s0 = c - 1.4, s1 = c + 1.4;
    column(k, f, s0, s1, c, [
      { kind: 'low', open: [80, 85, 0], seed, hw }, { kind: 'mid', open: [80, 0, 85], seed: seed + 1, hw, blind: 0.3 }, { kind: 'high', open: [0, 0, 80], seed: seed + 2, hw },
    ], true, k.near ? bayWall(isP ? 1 : 2) : WALL);
    k.use(WALL); k.rect(f, 0, DECK, s0, SLAB); k.rect(f, s1, DECK, RET, SLAB);
    band(k, f, 0, RET, e0, e1);
    balcony(k, f, 0, RET, e0, e1);
    consoles(k, f, isP ? 0.45 : RET - 0.45); consoles(k, f, isP ? RET - 0.5 : 0.5);
    parapet(k, f, isP ? -BALC + 0.12 : 0, isP ? RET : RET + BALC - 0.12, [c], BALC - 0.12, TERR, TERR + 0.9, 0.4);
    const g = shift(f, 0, -SET5);
    k.use(wall('#cdd0d3', { bounce: 0.55 })); k.rect(g, isP ? SET5 : -0.6, TERR - 0.05, isP ? RET + 0.6 : RET - SET5, EAVE + 0.7);
  }
  // close the recess behind the set-back fifth floor
  k.use(wall('#cdd0d3', { bounce: 0.5 }));
  k.rect(BACKF, -1.8, TERR, 0, TOPC); k.rect(BACKF, BACKF.len, TERR, BACKF.len + 1.8, TOPC);
  archTop(k); canted(k);
}
