// Shenton Way MRT, Exit 3, at 2 Park Street. Two charcoal louvred vent blocks on coursed stone bases flank a
// glazed hall under one deep canopy. The map gives the north-west block and the hall one outline (w1010902399)
// and estimates the south-east block (w995608540) as a 57 m tower.
import { railing } from '../../../core/detail';
import { shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import type { Opening } from '../../../core/shapes';
import { F_ALL, F_BACK, F_BOTTOM, F_TOP, at, frameBetween } from '../../../core/sink';
import type { Frame, Surf } from '../../../core/sink';
import type { Hex, Part, Vec2, Vec3 } from '../../../core/types';
import { glazing } from '../character';
import { BOX, O, POST, Pen, S, TH, TV, noise, plan2, ringIn } from './pen';

const STONE = '#c2a482', LOUVRE = '#3c3f46', FASCIA = '#d4d4ca', FILL = 0.6;

export const PARK_TOP = 11.6;
const BASE = 5.1, FLOOR = 0.3, SILL = 0.95, SOFFIT = 4.2, ROOF = 5.6, FACE = -4.2, REAR = -16.2, BACK = -18.6;
// s runs north-west along Park Street from the south-east corner of the canopy.
const H0 = 0.1, H1 = 32.1;
const frontage = (y: number) => frameBetween([-292.2, 591.3], [-319.3, 574.1], y);

const stone = S('stone', STONE, 'limestone');
const dark = S('metal', shadeHex(LOUVRE, 0.85), 'steel-dark', { rough: 0.3 });
const fascia = S('paint', FASCIA, 'panel');
const steel = S('paint', '#c8ccce', 'none', { glow: 0.5, indoor: true });
const frameS = S('paint', '#84928e', 'none', { glow: 0.4, indoor: true });
const foot = S('granite', '#3a3a3a', 'granite');
const roof = S('concrete', '#7c7c78', 'concrete');
const BLUE = '#1f4466', YELLOW = '#e0a81c';
const lit = (c: Hex, k = 1) => S('paint', c, 'none', { glow: FILL * k, indoor: true });
const sheltered = (k = 1) => S('stone', STONE, 'limestone', { glow: FILL * k, indoor: true });

/** Quad whose corners each carry their own colour, so shading holds in flat light. */
function tinted(P: Pen, f: Frame, q: Vec3[], c: Hex[]) {
  const g = P.g, v = g.vertexCount;
  P.quad(f, q[0], q[1], q[2], q[3]);
  if (g.vertexCount - v !== 4) return;
  const C = g.raw().tint;
  c.forEach((h, i) => { const n = parseInt(h.slice(1), 16); C.set([n >> 16, (n >> 8) & 255, n & 255], (v + i) * 4); });
}
const fade = (P: Pen, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, lo: Hex, hi: Hex) =>
  tinted(P, f, [[s0, h0, d], [s1, h0, d], [s1, h1, d], [s0, h1, d]], [lo, lo, hi, hi]);
/** Side wall running back from d0 to d1, facing +s when `right`. */
function side(P: Pen, f: Frame, s: number, h0: number, h1: number, d0: number, d1: number, right: boolean, front: Hex, back: Hex) {
  const a: Vec3 = [s, h0, d0], b: Vec3 = [s, h0, d1], c: Vec3 = [s, h1, d1], e: Vec3 = [s, h1, d0];
  if (right) tinted(P, f, [a, b, c, e], [front, back, back, front]); else tinted(P, f, [b, a, e, c], [back, front, front, back]);
}

export function buildParkStreet(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.2), f = frontage(P.y);
  if (part.id === 'w995608540') {
    vent(P, f, -30.3, -10.6, -18.6, -3.1, false);
    return;
  }
  vent(P, f, H1, 47.1, BACK, -3.33, true);
  hall(P, f);
}

/** The four faces of a plan rectangle: front, right, back, left. */
const faces = (P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number) =>
  [P.sub(f, [s0, d1], [s1, d1]), P.sub(f, [s1, d1], [s1, d0]), P.sub(f, [s1, d0], [s0, d0]), P.sub(f, [s0, d0], [s0, d1])];

/** Coursed stone cladding with openings. */
function clad(P: Pen, w: Frame, s0: number, h0: number, s1: number, h1: number, holes: Opening[] = [], surf = stone, top = 1) {
  P.use(surf);
  P.wall(w, s0, h0, s1, h1, holes, 0, (a, b, c, e) => P.rect(w, a, b, c, e, 0, 0.82 + 0.18 * Math.min(1, Math.max(0, b) / 1.5), top));
}

type Hole = [Opening, number, 'stair' | 'door' | 'grille'];
const stair = (s: number, w: number, h: number, depth = 3): Hole => [O(s, 0.45, s + w, h), depth, 'stair'];
const door = (s: number, w = 1.8): Hole => [O(s, 0.3, s + w, 2.8), 0.18, 'door'];
const grille = (s: number, w: number, h0 = 1.6, h1 = 3.4): Hole => [O(s, h0, s + w, h1), 0.2, 'grille'];

/** Louvred vent housing on a stone base. */
function vent(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, near: boolean) {
  const g = P.g, W = faces(P, f, s0, s1, d0, d1);
  const plan: Hole[][] = near ? [
    [stair(5.8, 2.2, 3.4, 2.4), door(9.0), grille(12.2, 1.4, 2.0, 3.2)],
    [stair(1.3, 3.4, 4.4, 3.4), door(6.2, 1.3), grille(8.2, 1.6, 2.0, 3.2), door(12.2, 1.3)],
    [grille(4, 4), door(10.5)],
    [[O(2.2, FLOOR, 4.0, 3.0), 0.1, 'grille']],
  ] : [
    [stair(15.6, 3.2, 4.4, 3.4), door(12.6), grille(9.2, 2.4, 2.6, 4.2), stair(4.4, 2.6, 4.0, 2.6)],
    [stair(1.6, 3.2, 4.3, 3.2), door(6.4), grille(10, 3.2, 1.6, 3.6)],
    [grille(5, 4), door(13)],
    [grille(4, 4), door(10.5)],
  ];
  W.forEach((w, i) => {
    const seen = i < 2 || (near && i === 3), len = w.len, holes = P.far ? [] : plan[i], cuts = holes.map((q) => q[0]);
    clad(P, w, 0, -3, len, BASE, cuts);
    for (const [o, depth, kind] of holes) {
      if (kind === 'stair') {
        P.use(sheltered(0.5));
        const a = shadeHex(STONE, 0.82), b = shadeHex(STONE, 0.45);
        side(P, w, o.s0, o.h0, o.h1, 0, -depth, true, a, b); side(P, w, o.s1, o.h0, o.h1, 0, -depth, false, a, b);
        tinted(P, w, [[o.s0, o.h1, -depth], [o.s1, o.h1, -depth], [o.s1, o.h1, 0], [o.s0, o.h1, 0]], [b, b, a, a]);
        tinted(P, w, [[o.s0, o.h0, 0], [o.s1, o.h0, 0], [o.s1, o.h0, -depth], [o.s0, o.h0, -depth]], ['#8a8680', '#8a8680', '#3a3836', '#3a3836']);
        P.use(lit('#808080', 0.6)); fade(P, w, o.s0, o.h0, o.s1, o.h1, -depth, '#1e1c1a', b);
        // a dark flight going down, on the wall the approaching camera sees
        P.use(lit('#24221f', 0.5));
        P.quad(w, [o.s0 + 0.02, o.h0, -0.5], [o.s0 + 0.02, o.h0, -depth], [o.s0 + 0.02, o.h0 + 1.0, -depth], [o.s0 + 0.02, o.h0 + 0.1, -0.5]);
        P.use(S('granite', '#9a968e', 'granite'));
        for (let k = 0; k < (P.near ? 3 : 1); k++) P.trim(w, o.s0 - 0.1, -0.5, 0, o.s1 + 0.1, o.h0 - 0.15 * k, 0.4 + k * 0.35, BOX);
        if (P.near) {
          P.use(steel);
          for (const x of [o.s0 + 0.12, o.s1 - 0.12]) {
            g.beam(at(w, x, o.h0 + 0.95, 0.9), at(w, x, o.h0 + 0.95, -0.4), 0.035, 4);
            g.beam(at(w, x, o.h0 + 0.95, -0.4), at(w, x, o.h0 + 0.1, -depth + 0.2), 0.035, 4);
            P.trim(w, x - 0.03, 0, 0.85, x + 0.03, o.h0 + 0.95, 0.91, POST, 1);
          }
        }
        continue;
      }
      P.use(stone); P.reveal(w, o, 0, depth, 0.6);
      if (kind === 'door') {
        const m = (o.s0 + o.s1) / 2, two = o.s1 - o.s0 > 1.5;
        P.use(S('paint', '#6e6a62', 'paint')); P.rect(w, o.s0, o.h0, o.s1, o.h1, -depth);
        P.use(S('louvre', '#8c8272'));
        for (const [x0, x1] of two ? [[o.s0 + 0.12, m - 0.08], [m + 0.08, o.s1 - 0.12]] : [[o.s0 + 0.15, o.s1 - 0.15]]) P.rect(w, x0, o.h0 + 0.2, x1, two ? o.h1 - 0.2 : o.h0 + 0.9, -depth + 0.01);
        if (P.near && two) { P.use(foot); P.rect(w, m - 0.02, o.h0, m + 0.02, o.h1, -depth + 0.015); }
      } else P.louvre(w, o, 0, depth, '#4a4c4e');
    }
    if (!P.far) { P.use(foot); P.wall(w, 0, -1, len, 0.2, cuts, 0.015); }
    if (P.near && i < 2) fixtures(P, w, holes);

    // louvre screen
    const l0 = BASE + 0.35, l1 = PARK_TOP - 0.45;
    P.use(dark); P.rect(w, 0, BASE, len, l0); P.rect(w, 0, l1, len, PARK_TOP);
    const n = Math.max(1, Math.round(len / 1.3));
    if (P.far || !seen) { P.use(S('louvre', LOUVRE)); P.rect(w, 0, l0, len, l1); }
    else for (let k = 0; k < n; k++) {
      const a = (k * len) / n, b = ((k + 1) * len) / n, v = 0.88 + 0.3 * noise(k, i, s0);
      P.use(S('louvre', shadeHex(LOUVRE, v))); P.rect(w, a, l0, b, l1, 0, 0.8, 1);
      if (P.near && k) { P.use(dark); P.trim(w, a - 0.07, l0, 0, a + 0.07, l1, 0.12, TV, 0.6); }
    }
    if (!P.far && seen) {
      P.use(dark);
      P.trim(w, -0.1, PARK_TOP - 0.16, 0, len + 0.1, PARK_TOP, 0.1, TH); P.trim(w, -0.1, BASE, 0, len + 0.1, BASE + 0.14, 0.1, TH);
      if (P.near) P.trim(w, 0, (l0 + l1) / 2, 0, len, (l0 + l1) / 2 + 0.1, 0.08, TH);
    }
  });
  P.use(roof); g.cap(ringIn(f, s0, d0, s1, d1), P.y + PARK_TOP);
  if (P.far) return;
  // logo blades at the corners seen from the road
  if (near) { blade(P, W[0], 0.35, 9.6); blade(P, W[1], W[1].len - 0.35, 9.6); }
  if (!P.near) return;
  // guard rail along the front of the base, broken at the stairs
  P.use(steel);
  let x = 0.4;
  for (const [o, , kind] of [...plan[0], [O(W[0].len, 0, W[0].len, 0), 0, 'stair'] as Hole].sort((p, q) => p[0].s0 - q[0].s0)) {
    if (kind !== 'stair') continue;
    if (o.s0 - 0.4 - x > 1.5) railing(g, W[0], x, o.s0 - 0.4, 0.1, 1.5, { height: 1.05, post: 1.6, gap: 0.3 });
    x = o.s1 + 0.4;
  }
}

/** Signs, lamps and cabinets on the stone base. */
function fixtures(P: Pen, w: Frame, holes: Hole[]) {
  const free = (x: number, m = 0.5) => x > m && x < w.len - m && !holes.some(([o]) => x > o.s0 - m && x < o.s1 + m);
  for (const [o, , kind] of holes) {
    if (kind === 'grille') continue;
    const x = o.s1 + 0.35;
    if (free(x, 0.3)) {
      // wayfinding or warning plate beside each opening
      P.use(S('paint', kind === 'stair' ? BLUE : '#d8d8d2', 'none', { glow: 0.3 })); P.rect(w, x, 1.5, x + 0.5, 2.2, 0.02);
      P.use(S('paint', kind === 'stair' ? '#e8e8e4' : '#b8322a', 'none')); P.rect(w, x + 0.08, 1.95, x + 0.42, 2.1, 0.03); P.rect(w, x + 0.08, 1.7, x + 0.42, 1.8, 0.03);
    }
    // lamp over the opening
    const c = (o.s0 + o.s1) / 2, h = Math.min(BASE - 0.35, o.h1 + 0.25);
    P.use(S('paint', '#3a3c3e', 'none')); P.trim(w, c - 0.2, h, 0, c + 0.2, h + 0.14, 0.3, BOX);
    P.g.light('#fff0d8', 2); P.ceil(w, c - 0.15, 0.05, c + 0.15, 0.25, h - 0.01, 1, 1);
  }
  let cab = 0;
  for (let x = 1.2; x < w.len - 1; x += 2.3) {
    if (!free(x, 1.1)) continue;
    P.use(S('paint', '#e0e0dc', 'none')); P.trim(w, x - 0.12, 3.3, 0, x + 0.12, 3.46, 0.35, BOX);
    P.use(S('paint', '#2a2c2e', 'none')); P.trim(w, x - 0.08, 3.18, 0.22, x + 0.08, 3.3, 0.36, BOX);
    if (cab++ % 2 === 0) { P.use(S('metal', '#9a9c9a', 'aluminium')); P.box(w, x - 0.5, 0, 0, x + 0.5, 1.3, 0.45, TV | F_TOP, 0.03); }
  }
}

/** Rounded rectangle in a wall frame. */
function rounded(s0: number, h0: number, s1: number, h1: number, r: number, n = 4): Vec2[] {
  const out: Vec2[] = [];
  [[s1 - r, h0 + r, -90], [s1 - r, h1 - r, 0], [s0 + r, h1 - r, 90], [s0 + r, h0 + r, 180]].forEach(([x, y, a0]) => {
    for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; out.push([x + r * Math.cos(a), y + r * Math.sin(a)]); }
  });
  return out;
}

/** Projecting double-sided transit sign. */
function blade(P: Pen, w: Frame, s: number, h: number) {
  const g = P.g, A = P.sub(w, [s, 0.5], [s, 2.5]), B = P.sub(w, [s, 2.5], [s, 0.5]);
  P.use(dark); g.box(w, s - 0.08, h - 0.2, 0, s + 0.08, h + 0.2, 0.6, POST | F_TOP | F_BOTTOM, 1);
  P.use(S('paint', BLUE, 'none', { glow: 0.5 }));
  const shape = rounded(0, h - 0.7, 2, h + 0.7, 0.45);
  g.extrude(A, shape, -0.12, 0.12); g.shape(B, shape, 0.12);
  // an abstract pair of interlocking chevrons
  P.use(S('paint', YELLOW, 'none', { glow: 1.2 }));
  for (const q of [A, B]) for (const k of [-1, 1]) {
    const pt = (x: number, y: number): Vec2 => [1 + x * k, h + y * k];
    g.shape(q, [pt(-0.62, -0.05), pt(-0.2, 0.4), pt(0.3, 0.4), pt(0.12, 0.2), pt(-0.12, 0.2), pt(-0.44, -0.14)], 0.135);
    g.shape(q, [pt(-0.22, -0.06), pt(-0.06, 0.1), pt(0.22, 0.1), pt(0.06, -0.06)], 0.135);
  }
}

function curtain(P: Pen, floor: number) {
  return P.spec({ pattern: 'mullion', mat: 'metal', wall: '#3a4646', trim: '#7c8888', ...glazing('#4a6e68', 0.24, true), frame: '#7c8888', frameW: 0.6, bay: 1.6, floor, win: [0.98, 0.98], sill: 0.01, recess: 0.02, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0, interior: 'civic', lit: 0.8, emit: 0.5, warm: 0.3, neighbours: 0.7, wobble: 0.15, grime: 0.2, wear: 0.05, panelVar: 0.12, depth: 10, seed: 19 });
}

/** Glazed run of the hall. `layered` shows a deep interior through the glass, behind fins and a guard rail. */
function glaze(P: Pen, w: Frame, s0: number, s1: number, d: number, layered = false) {
  const g = P.g, h0 = SILL, h1 = SOFFIT, T = 3.2;
  P.use(sheltered(0.8)); P.box(w, s0, FLOOR, d - 0.3, s1, h0, d + 0.12, TV | F_TOP | F_BACK, 0.02, 0.9);
  if (layered) {
    const m = (s0 + s1) / 2;
    (['lobby-gates', 'lobby-concierge'] as const).forEach((room, i) => P.room(w, room, s0 + i * (m - s0), h0, m + i * (m - s0), h1, d, 7 + i, { grade: { tint: '#c4e8dc', day: 2.2, night: 0.5 }, warm: 0.3, glass: '#4e6e68', reflect: 1.2 }));
  }
  else g.facadeRect(w, curtain(P, h1 - h0), 1.6, s0, h0, s1, h1, d, h0, 1, P.far ? 1 : 0.8);
  if (P.far || (!P.near && !layered)) return;
  P.use(frameS);
  const n = Math.max(1, Math.round((s1 - s0) / 1.6));
  for (let i = 0; i <= n; i++) { const x = Math.min(s1 - 0.05, Math.max(s0 + 0.05, s0 + ((s1 - s0) * i) / n)); P.trim(w, x - 0.04, h0, d, x + 0.04, h1, d + 0.14, TV, 0.7); }
  P.trim(w, s0, T - 0.05, d, s1, T + 0.05, d + 0.12, TH, 0.8);
  P.trim(w, s0, h0, d - 0.1, s1, h0 + 0.08, d + 0.08, TH, 0.8);
  if (layered && P.near) {
    // guard rail standing off the glass
    P.use(steel); railing(g, w, s0 + 0.3, s1 - 0.3, FLOOR, d + 0.6, { height: 1.1, post: 1.6, rails: 2, oneSided: true });
  }
}

function pier(P: Pen, f: Frame, s0: number, s1: number, depth = 2.4) {
  const d1 = FACE + 0.9, d0 = d1 - depth;
  for (const w of faces(P, f, s0, s1, d0, d1)) clad(P, w, 0, FLOOR, w.len, SOFFIT, [], sheltered(), 0.75);
  P.use(foot); P.g.box(f, s0 - 0.01, FLOOR, d0 - 0.01, s1 + 0.01, FLOOR + 0.15, d1 + 0.01, POST, 1);
  if (P.near) {
    P.use(S('paint', '#e4e4de', 'none')); P.rect(f, s0 + 0.4, 2.2, s0 + 1.1, 2.55, d1 + 0.02);
    P.use(S('paint', BLUE, 'none')); P.rect(f, s0 + 0.6, 1.5, s0 + 0.9, 2.0, d1 + 0.02);
  }
}

/** Hanging station sign over an entrance. */
function sign(P: Pen, f: Frame, s0: number, s1: number) {
  const g = P.g, h0 = 3.5, h1 = 4.1, d = FACE + 0.75, c = (s0 + s1) / 2;
  P.use(S('paint', BLUE, 'none', { glow: 0.4 })); g.box(f, s0, h0, d - 0.15, s1, h1, d, F_ALL, 1);
  P.use(S('paint', YELLOW, 'none', { glow: 1 }));
  P.rect(f, s1 - 0.55, h0 + 0.1, s1 - 0.15, h1 - 0.1, d + 0.01);
  P.rect(f, s0 + 0.15, h0 + 0.15, s0 + 0.75, h1 - 0.15, d + 0.01);
  P.letters(f, s1 - 0.35, (h0 + h1) / 2, 0.3, 0.32, d + 0.05, '3', '#1a1a1a', 'bold', 0.2);
  P.letters(f, c + 0.1, (h0 + h1) / 2, s1 - s0 - 1.8, 0.36, d + 0.05, 'Shenton Way', '#f0f0ec', 'sans', 1.4);
}

/** Canopy edge clad in separate metal panels between a capping and a drip lip. */
function panels(P: Pen, w: Frame, s0: number, s1: number) {
  const g = P.g;
  if (P.far) { P.use(fascia); P.rect(w, s0, SOFFIT, s1, ROOF); return; }
  const n = Math.max(1, Math.round((s1 - s0) / 2)), st = (s1 - s0) / n;
  // joints fade softly into each panel so they hold together at a distance
  for (let k = 0; k < n; k++) {
    const a = s0 + k * st, b = a + st, c = shadeHex(FASCIA, 0.93 + 0.1 * noise(k, w.x, 3)), lo = shadeHex(c, 0.88), j = shadeHex(c, 0.8), e = 0.12;
    P.use({ ...fascia, color: c });
    if (!P.near) { g.rect(w, a, SOFFIT, b, ROOF); continue; }
    tinted(P, w, [[a, SOFFIT, 0], [a + e, SOFFIT, 0], [a + e, ROOF, 0], [a, ROOF, 0]], [j, lo, c, j]);
    fade(P, w, a + e, SOFFIT, b - e, ROOF, 0, lo, c);
    tinted(P, w, [[b - e, SOFFIT, 0], [b, SOFFIT, 0], [b, ROOF, 0], [b - e, ROOF, 0]], [lo, j, j, c]);
  }
  P.use(S('paint', shadeHex(FASCIA, 0.82), 'panel'));
  P.trim(w, s0 - 0.04, ROOF - 0.1, -0.05, s1 + 0.04, ROOF + 0.03, 0.05, TH);
  P.trim(w, s0 - 0.04, SOFFIT - 0.04, -0.05, s1 + 0.04, SOFFIT + 0.1, 0.05, TH);
}

function hall(P: Pen, f: Frame) {
  const g = P.g, A = 2.6, B = H1;
  // floor slab
  P.use(S('paving', '#9a9894', 'paving')); P.floor(f, H0, BACK, H1, 0.4, FLOOR, 0.6, 1);
  P.use(S('granite', '#8c8a86', 'granite'));
  for (const w of faces(P, f, H0, H1, BACK, 0.4)) P.rect(w, 0, -3, w.len, FLOOR);

  // canopy
  const W = faces(P, f, H0, H1, BACK, 0);
  W.forEach((w, i) => {
    if (i === 1) { panels(P, w, 0, 3.4); P.use(fascia); P.rect(w, 3.4, BASE, w.len, ROOF); return; }
    if (i === 2) { P.use(fascia); P.rect(w, 0, SOFFIT, w.len, ROOF); return; }
    panels(P, w, 0, w.len);
  });
  P.use(roof); g.cap(ringIn(f, H0, BACK, H1, 0), P.y + ROOF);
  P.use(lit('#5e7c6c', 1.1));
  tinted(P, f, [[H0, SOFFIT, FACE], [H1, SOFFIT, FACE], [H1, SOFFIT, 0], [H0, SOFFIT, 0]], ['#3e5448', '#3e5448', '#6c8c7a', '#6c8c7a']);
  P.ceil(f, H0, BACK, A, FACE, SOFFIT, 0.9, 1); P.ceil(f, A, BACK, H1, REAR, SOFFIT, 0.9, 1);
  if (P.near) { P.use(lit('#34463c', 1)); for (let s = H0 + 3.2; s < H1 - 1; s += 3.2) P.ceil(f, s - 0.04, FACE, s + 0.04, 0, SOFFIT - 0.04, 1, 1); }
  P.lamps(f, 4, 30, -1.8, SOFFIT, 4, '#eef4ff', 2);

  // lift overrun
  lift(P, f, 19.8, 23.4, FACE - 4.2, FACE - 0.6);

  // front, from the south-east end
  const E = P.sub(f, [A, REAR], [A, FACE]), R = P.sub(f, [B, REAR], [A, REAR]);
  if (P.far) {
    glaze(P, f, A, B, FACE); glaze(P, E, 0, E.len, 0); glaze(P, R, 0, R.len, 0);
    return;
  }
  pier(P, f, A, A + 2.2);
  sign(P, f, A + 2.2, A + 6.8);
  pier(P, f, A + 6.8, A + 8.6);
  glaze(P, f, A + 8.6, 19.4, FACE, true); glaze(P, f, 19.4, 23.8, FACE);
  pier(P, f, 23.8, 25.8);
  sign(P, f, 25.8, B);
  glaze(P, E, 0, E.len - 1.5, 0);
  glaze(P, R, 0, R.len, 0);

  entrance(P, f, A + 2.2, A + 6.8);
  entrance(P, f, 25.8, B);

  if (P.near) {
    P.use(steel);
    for (let s = 26.3; s < B; s += 1.4) { const [x, z] = plan2(f, s, FACE + 1.8); g.cyl(x, P.y + FLOOR, z, 0.11, 1.0, 10); }
    for (let s = A + 2.8; s < A + 6.8; s += 1.5) { const [x, z] = plan2(f, s, FACE + 1.8); g.cyl(x, P.y + FLOOR, z, 0.11, 1.0, 10); }
  }
  P.spill(f, 29, 3.6, FACE + 1.5, '#eef4ff', 12, 11); P.spill(f, 7, 3.6, FACE + 1.5, '#eef4ff', 12, 11);
}

/** Deep entrance passage: stone flanks falling into shade and a stair going down. */
function entrance(P: Pen, f: Frame, s0: number, s1: number) {
  const g = P.g, d0 = FACE - 1.5, d1 = FACE - 7.5, c = (s0 + s1) / 2;
  P.use(sheltered(0.5));
  const a = shadeHex(STONE, 0.85), b = shadeHex(STONE, 0.32);
  side(P, f, s0, FLOOR, SOFFIT, d0, d1, true, a, b); side(P, f, s1 - 0.03, FLOOR, SOFFIT, s1 > 30 ? FACE + 0.85 : d0, d1, false, a, b);
  P.use(lit('#808080', 1));
  tinted(P, f, [[s0, SOFFIT - 0.02, d1], [s1, SOFFIT - 0.02, d1], [s1, SOFFIT - 0.02, FACE], [s0, SOFFIT - 0.02, FACE]], ['#2c3832', '#2c3832', '#5a7064', '#5a7064']);
  tinted(P, f, [[s0, FLOOR + 0.04, FACE + 0.9], [s1, FLOOR + 0.04, FACE + 0.9], [s1, FLOOR + 0.04, d1], [s0, FLOOR + 0.04, d1]], ['#8c8c88', '#8c8c88', '#3a3c3c', '#3a3c3c']);
  // end wall with a lit opening onward
  fade(P, f, s0, FLOOR, s1, SOFFIT, d1, '#26282a', '#4a4844');
  fade(P, f, s0 + 0.8, 1.6, s1 - 0.8, 3.5, d1 + 0.03, '#4e5e56', '#84968e');
  P.use(lit('#2e3634', 1)); for (let s = s0 + 0.8; s <= s1 - 0.8; s += 1.2) P.rect(f, s, 1.6, s + 0.08, 3.5, d1 + 0.05);
  // stair well
  const w0 = FACE - 2.2;
  P.use(lit('#1e2022', 1)); P.floor(f, s0 + 0.5, d1, s1 - 0.5, w0, FLOOR + 0.06, 1, 1);
  P.use(lit('#b89a30', 1)); P.floor(f, s0 + 0.5, w0, s1 - 0.5, w0 + 0.4, FLOOR + 0.06, 1, 1);
  for (const s of [s0 + 0.5, c, s1 - 0.5]) {
    P.use(lit('#808080', 1.2));
    // escalator balustrade sloping away
    tinted(P, f, [[s, FLOOR, w0 + 0.6], [s, FLOOR, d1 + 0.5], [s, FLOOR + 0.05, d1 + 0.5], [s, FLOOR + 1.0, w0 + 0.6]], ['#5c6668', '#2a2e30', '#2a2e30', '#8a9496']);
    tinted(P, f, [[s, FLOOR, d1 + 0.5], [s, FLOOR, w0 + 0.6], [s, FLOOR + 1.0, w0 + 0.6], [s, FLOOR + 0.05, d1 + 0.5]], ['#2a2e30', '#5c6668', '#8a9496', '#2a2e30']);
    P.use(lit('#9aa2a4', 1.2)); g.box(f, s - 0.08, FLOOR, w0 + 0.5, s + 0.08, FLOOR + 1.0, w0 + 0.62, TV | F_TOP, 1);
    if (P.near) { P.use(lit('#18191a', 1)); g.beam(at(f, s, FLOOR + 1.02, w0 + 0.6), at(f, s, FLOOR + 0.08, d1 + 0.5), 0.05, 4); }
  }
  // hanging direction sign inside
  P.use(lit(BLUE, 1.6)); P.rect(f, c - 1.3, 3.2, c + 1.3, 3.65, FACE - 4);
  P.use(lit('#e8e8e4', 1.6)); P.rect(f, c - 1.0, 3.38, c + 0.8, 3.48, FACE - 3.98);
  g.light('#f4f8ff', 0.4, true); P.ceil(f, c - 0.1, d1 + 0.5, c + 0.1, FACE - 1, SOFFIT - 0.12, 1, 1);
}

/** Glass lift overrun: pale tinted panes showing the far side of the frame through them. */
function lift(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number) {
  const g = P.g, top = ROOF + 2.8;
  faces(P, f, s0, s1, d0, d1).forEach((w, i) => {
    const k = i % 2 ? 0.9 : 1, len = w.len, mid = ROOF + 1.4;
    P.use(lit('#808080', 1.9));
    fade(P, w, 0, ROOF, len, mid, 0, shadeHex('#6f9a98', k), shadeHex('#8cb4b4', k));
    fade(P, w, 0, mid, len, top, 0, shadeHex('#94bcbc', k), shadeHex('#b4d0d4', k));
    if (P.far) return;
    // frame members on the far side, seen through the glass
    P.use(lit(shadeHex('#7c9e9c', k), 1.9));
    for (const x of [0.8, len - 0.9]) P.rect(w, x, ROOF, x + 0.1, top, 0.01);
    P.rect(w, 0, mid + 0.3, len, mid + 0.4, 0.01);
    if (P.near) { P.use(lit(shadeHex('#c4dcdc', k), 1.9)); P.quad(w, [0.3, ROOF + 0.1, 0.015], [0.7, ROOF + 0.1, 0.015], [1.5, mid - 0.1, 0.015], [1.1, mid - 0.1, 0.015]); }
    P.use(lit('#6e8886', 1.6));
    for (const x of [0.05, len / 2]) P.trim(w, x - 0.05, ROOF, 0, x + 0.05, top, 0.06, TV, 0.9);
    for (const h of [mid, top - 0.08]) P.trim(w, 0, h - 0.06, 0, len, h + 0.06, 0.07, TH, 0.9);
  });
  P.use(S('paint', '#a4a6a2', 'panel')); g.box(f, s0 - 0.12, top, d0 - 0.12, s1 + 0.12, top + 0.6, d1 + 0.12, F_ALL, 1);
}
