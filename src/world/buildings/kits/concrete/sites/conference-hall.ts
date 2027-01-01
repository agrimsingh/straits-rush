// Singapore Conference Hall, 7 Shenton Way. A thick cream roof slab cantilevers over a recessed block, with a
// grey perforated screen hung from its front and rear edges and two stair cores rising through it. The
// projection in the mapped outline (w47345022) toward Shenton Way is only a marquee, so that ground stays open.
import { shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import type { Scan } from '../../../core/scans';
import type { Opening } from '../../../core/shapes';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameBetween, subFrame } from '../../../core/sink';
import type { Frame, Surf } from '../../../core/sink';
import type { Hex, Material, Part, Vec2, Vec3 } from '../../../core/types';
import { glazing } from '../character';
import { BOX, O, POST, Pen, S, TH, TV, noise, ringIn } from './pen';

interface Look { cream: Hex; screen: Hex; rib: Hex; maroon: Hex; fill: number; deep: number; pitch: number; ribW: number; glass: number; ao: number }
const L: Look = { cream: '#dcd0b0', screen: '#7e8286', rib: '#8a8e92', maroon: '#5c3432', fill: 0.6, deep: 0, pitch: 1.6, ribW: 0.09, glass: 0.08, ao: 0.6 };

// s runs south-west along Shenton Way from the north corner of the roof; d points toward the road.
const frontage = (y: number) => frameBetween([-437.7, 716.7], [-490.22, 801.8], y);
const R0 = 0, R1 = 75, FRONT = 12.7, REAR = -43.6;
const TOP = 18.6, SOFFIT = 14.8, HANG = 11.4, GROUND = 0.15;
// the block under the slab
const B0 = 5.5, B1 = 69.5, WALL = 4.6 - L.deep, BACKWALL = -35.5, OVER = 5.2, EAVES = 12.6;
const CORE0 = 36, CORE1 = 43.5, SC0 = 9, SC1 = 66.5;

const cream = S('plaster', L.cream, 'plaster');
const under = (c: Hex, k = 1, mat: Material = 'plaster', scan: Scan | 'none' = 'plaster'): Surf => S(mat, c, scan, { glow: L.fill * k, indoor: true });
const shade = (k = 1) => under(L.cream, k);
const roof = S('concrete', '#6e6c68', 'concrete');
const grey = S('paint', '#9a9c9c', 'panel');
const MULLION = '#a8aeac';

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
const soffit = (P: Pen, f: Frame, s0: number, d0: number, s1: number, d1: number, h: number, inner: Hex, outer: Hex) =>
  tinted(P, f, [[s0, h, d0], [s1, h, d0], [s1, h, d1], [s0, h, d1]], [inner, inner, outer, outer]);
/** The four faces of a plan rectangle: front, right, back, left. */
const faces = (P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number) =>
  [P.sub(f, [s0, d1], [s1, d1]), P.sub(f, [s1, d1], [s1, d0]), P.sub(f, [s1, d0], [s0, d0]), P.sub(f, [s0, d0], [s0, d1])];

interface Kit { P: Pen; glass: number; pane: number; dark: number }

const curtain = (P: Pen, glass: Hex, f0: number, frame: Hex, bay: number, floor: number, lit: number) => P.spec({ pattern: 'mullion', mat: 'metal', wall: '#34403e', trim: frame, ...glazing(glass, f0, true), frame, frameW: 0.6, bay, floor, win: [0.97, 0.92], sill: 0.04, recess: 0.05, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0.15, interior: 'office', lit, emit: 0.6, warm: 0.6, neighbours: 1, wobble: 0.2, grime: 0.3, wear: 0.1, panelVar: 0.2, depth: 8, seed: 65 });

export function buildConferenceHall(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.2), f = frontage(P.y);
  const K: Kit = {
    P,
    glass: curtain(P, '#3a4844', L.glass, '#6e7876', 1.3, 3.4, 0.4),
    pane: curtain(P, '#3c4c54', L.glass, '#4a5458', 1.8, 3.7, 0.3),
    dark: curtain(P, '#2c3434', 0.08, '#3a3e3e', 1.5, 2.2, 0.2),
  };
  ground(P, f);
  slab(P, f);
  screen(P, subFrame(f, 0, 0, FRONT), SC0, SC1, true);
  screen(P, P.sub(f, [R1, REAR], [R0, REAR]), 9, 66, false);
  front(K, f);
  flank(K, P.sub(f, [B1, WALL], [B1, BACKWALL]));
  rear(K, P.sub(f, [B1, BACKWALL], [B0, BACKWALL]));
  wing(K, f);
  // cores rising through the roof
  core(P, f, CORE0, CORE1, WALL - 9, WALL + 1.6, SOFFIT - 0.1, 24.2, true);
  core(P, f, B1 - 8, B1 + 1.8, WALL - 24, WALL - 16, SOFFIT - 0.1, 24.6, false);
  if (!P.far) { P.use(S('louvre', '#9a9890', 'louvre')); P.g.box(f, 16, TOP, -26, 30, TOP + 2.4, -14, POST | F_TOP, 1); }
}

function ground(P: Pen, f: Frame) {
  P.use(S('paving', '#a09e98', 'paving'));
  P.floor(f, R0, REAR, R1, FRONT, GROUND, 0.85, 0.85);
  P.floor(f, -5, -30.3, R0, 0.1, GROUND, 0.9, 0.9);
  // forecourt where the map records a marquee
  P.floor(f, 47.8, FRONT, 64.9, 27.3, GROUND, 0.9, 1);
  P.use(S('granite', '#8c8a86', 'granite'));
  for (const w of [...faces(P, f, R0, R1, REAR, FRONT), ...faces(P, f, 47.8, 64.9, FRONT, 27.3).slice(0, 2), faces(P, f, 47.8, 64.9, FRONT, 27.3)[3], ...faces(P, f, -5, R0, -30.3, 0.1).filter((_, i) => i !== 1)]) P.rect(w, 0, -3, w.len, GROUND);
  if (P.far) return;
  // low planted beds along the outer edge of the forecourt
  for (const [a, b] of [[48.6, 55], [58, 64.2]]) {
    P.use(S('granite', '#9c9a94', 'granite')); P.g.box(f, a, GROUND, 24.6, b, 0.55, 26.8, POST | F_TOP, 1);
    P.use(S('foliage', '#3e5a2c', 'foliage')); P.g.box(f, a + 0.2, 0.55, 24.8, b - 0.2, 1.25, 26.6, POST | F_TOP, 0.8);
  }
}

/** The cantilevered roof slab. */
function slab(P: Pen, f: Frame) {
  const g = P.g;
  faces(P, f, R0, R1, REAR, FRONT).forEach((w, i) => {
    P.use(cream);
    if (P.near && i < 2) {
      // broad panels with a faint change of tone
      const n = Math.round(w.len / 6);
      for (let k = 0; k < n; k++) {
        const a = (k * w.len) / n, b = ((k + 1) * w.len) / n, c = shadeHex(L.cream, 0.97 + 0.05 * noise(k, i));
        fade(P, w, a, SOFFIT, b, TOP, 0, shadeHex(c, 0.93), c);
      }
    } else P.rect(w, 0, SOFFIT, w.len, TOP);
    if (P.far) return;
    P.use(S('plaster', shadeHex(L.cream, 0.9), 'plaster'));
    P.trim(w, -0.06, TOP - 0.18, -0.1, w.len + 0.06, TOP + 0.05, 0.06, TH);
    if (i === 0 || i === 2) {
      // the recessed strip at each end of the screen
      P.use(S('paint', '#3a3c3c', 'none'));
      P.rect(w, 1.2, TOP - 1.5, 8.4, TOP - 1.1, 0.03); P.rect(w, w.len - 8, TOP - 1.5, w.len - 1.2, TOP - 1.1, 0.03);
    }
  });
  P.use(roof); g.cap(ringIn(f, R0, REAR, R1, FRONT), P.y + TOP);
  P.use(under(L.cream, 1.3));
  const inner = shadeHex(L.cream, 0.62), outer = shadeHex(L.cream, 0.92);
  if (P.far) { P.ceil(f, R0, REAR, R1, FRONT, SOFFIT, 0.8, 0.8); return; }
  soffit(P, f, R0, WALL, R1, FRONT, SOFFIT, inner, outer);
  soffit(P, P.sub(f, [R1, REAR], [R0, REAR]), 0, REAR - BACKWALL, R1, 0, SOFFIT, inner, outer);
  soffit(P, P.sub(f, [R1, WALL], [R1, BACKWALL]), 0, B1 - R1, WALL - BACKWALL, 0, SOFFIT, inner, outer);
  soffit(P, P.sub(f, [R0, BACKWALL], [R0, WALL]), 0, R0 - B0, WALL - BACKWALL, 0, SOFFIT, inner, outer);
  if (P.near) P.lamps(f, 8, 68, WALL + 3, SOFFIT, 6, '#ffe2bc', 1.4);
}

/** Perforated metal screen hung just outside the slab edge. */
function screen(P: Pen, w: Frame, s0: number, s1: number, rich: boolean) {
  const g = P.g, h0 = HANG, h1 = TOP + 0.5, d = 0.7;
  P.use(S('paint', L.screen, 'perforated', { rough: 0.4 }));
  g.box(w, s0, h0, 0.3, s1, h1, d, POST | F_TOP | F_BOTTOM, 0.8);
  if (P.far) return;
  const n = Math.round((s1 - s0) / L.pitch), step = (s1 - s0) / n;
  if (!P.near || !rich) {
    P.use(S('paint', L.rib, 'none', { rough: 0.3 }));
    for (let k = 0; k <= n; k += rich ? 1 : 2) P.rect(w, s0 + k * step - L.ribW, h0, s0 + k * step + L.ribW, h1, d + 0.05);
    return;
  }
  for (let k = 0; k < n; k++) {
    const a = s0 + k * step, c = shadeHex(L.screen, 0.96 + 0.08 * noise(k, 3));
    P.use(S('paint', c, 'perforated', { rough: 0.4 }));
    fade(P, w, a, h0, a + step, h1, d + 0.02, shadeHex(c, 0.9), shadeHex(c, 1.06));
  }
  // pale vertical ribs, running a little below the panels; flat, so their flanks do not flare in the sun
  P.use(S('paint', L.rib, 'none', { rough: 0.4 }));
  for (let k = 0; k <= n; k++) { const x = s0 + k * step; P.rect(w, x - L.ribW, h0 - 0.2, x + L.ribW, h1 + 0.05, d + 0.06); }
  P.use(S('paint', shadeHex(L.screen, 0.92), 'none', { rough: 0.4 }));
  for (const h of [h0 + 2.6, h0 + 5.2]) P.rect(w, s0, h, s1, h + 0.08, d + 0.04);
  // hangers back to the slab
  P.use(S('paint', '#3c3e40', 'none'));
  for (let x = s0 + 1; x < s1; x += 4 * step) g.box(w, x - 0.08, SOFFIT - 0.3, -2.5, x + 0.08, SOFFIT, 0.3, POST | F_BOTTOM, 0.8);
}

/** Cream wall under the slab, darkening toward the soffit, with recessed windows. */
function wall(K: Kit, w: Frame, s0: number, h0: number, s1: number, h1: number, d: number, holes: Opening[] = [], k = 1, slot = K.glass) {
  const { P } = K, g = P.g, tone = (h: number) => shadeHex(L.cream, k * (1 - 0.3 * Math.min(1, Math.max(0, (h - 2) / (SOFFIT - 2)))));
  const cut = P.far ? [] : holes;
  P.use(shade());
  P.wall(w, s0, h0, s1, h1, cut, d, (a, b, c, e) => fade(P, w, a, b, c, e, d, tone(b), tone(e)));
  for (const o of cut) {
    const dep = 0.35;
    P.use(shade(0.8)); P.reveal(w, o, d, dep, 0.6);
    g.facadeRect(w, slot, 1.1, o.s0, o.h0, o.s1, o.h1, d - dep, o.h0, 0.95, 0.8);
    if (P.near) { P.frame(w, o.s0, o.h0, o.s1, o.h1, d - dep, MULLION, 0.9, Math.max(1, Math.round((o.h1 - o.h0) / 1.1)), 0.07); }
  }
}

/** Vertical maroon fins over the hall wall. */
function fins(P: Pen, w: Frame, s0: number, h0: number, s1: number, h1: number, d: number, rich: boolean) {
  P.use(under(L.maroon, 1.2, 'paint', 'none'));
  fade(P, w, s0, h0, s1, h1, d, shadeHex(L.maroon, 0.75), shadeHex(L.maroon, 0.5));
  if (P.far) return;
  const step = P.near && rich ? 0.6 : 1.5, n = Math.round((s1 - s0) / step), q = (s1 - s0) / n;
  P.use(under(shadeHex(L.maroon, 1.25), 1.2, 'paint', 'none'));
  for (let i = 0; i < n; i++) { const x = s0 + i * q + q * 0.2; P.trim(w, x, h0, d, x + q * 0.6, h1, d + 0.3, P.near && rich ? TV : F_FRONT, 0.6); }
}

function column(P: Pen, w: Frame, s: number, d: number, h0 = GROUND, h1 = SOFFIT, r = 0.45) {
  P.use(shade(1.1));
  P.box(w, s - r, h0, d - r, s + r, h1, d + r, POST, 0.05, 0.8);
}

/** Glazed run with a frame. */
function glaze(K: Kit, w: Frame, s0: number, h0: number, s1: number, h1: number, d: number, slot = K.glass) {
  const { P } = K;
  P.g.facadeRect(w, slot, 1.3, s0, h0, s1, h1, d, h0, L.ao, L.ao * 0.75);
  if (P.near && slot === K.glass) {
    P.use(under(MULLION, 0.8, 'paint', 'none'));
    for (let x = s0 + 1.3; x < s1 - 0.6; x += 2.6) P.rect(w, x - 0.06, h0, x + 0.06, h1, d + 0.06);
    for (let h = h0 + 1.7; h < h1 - 0.6; h += 1.7) P.rect(w, s0, h - 0.05, s1, h + 0.05, d + 0.08);
  }
}

/** The colonnaded half: maroon fins over glazing, columns standing free in front. */
function colonnade(K: Kit, w: Frame, s0: number, s1: number, d: number, cols: number[], rich: boolean) {
  const { P } = K;
  fins(P, w, s0, OVER, s1, EAVES + 0.6, d, rich);
  P.use(under(L.cream, 1.2)); soffit(P, w, s0, d - 2.5, s1, d, OVER, shadeHex(L.cream, 0.6), shadeHex(L.cream, 0.9));
  P.use(shade()); P.rect(w, s0, OVER, s1, OVER + 0.3, d + 0.32);
  glaze(K, w, s0, GROUND, s1, OVER, d - 2.5);
  P.use(shade()); side(P, w, s0, GROUND, OVER, d, d - 2.5, true, L.cream, shadeHex(L.cream, 0.7));
  glaze(K, w, s0, EAVES + 0.6, s1, SOFFIT, d - 0.8, K.dark);
  P.use(shade(0.7)); P.floor(w, s0, d - 0.8, s1, d, EAVES + 0.6);
  for (const x of cols) column(P, w, x, d + 2.6);
}

/** Projecting grey box with one deep window, carried on two columns. */
function pod(K: Kit, w: Frame, s0: number, s1: number, d0: number, d1: number) {
  const { P } = K, g = P.g, h0 = 5.4, h1 = 11.0, o = O(s0 + 1.4, h0 + 0.8, s1 - 1.4, h1 - 1.1);
  P.use(grey);
  g.box(w, s0, h0, d0, s1, h1, d1, F_LEFT | F_RIGHT | F_TOP, 0.7);
  P.wall(w, s0, h0, s1, h1, [o], d1);
  P.reveal(w, o, d1, 0.9, 0.55);
  g.facadeRect(w, K.pane, 1.8, o.s0, o.h0, o.s1, o.h1, d1 - 0.9, o.h0, L.ao, L.ao * 0.8);
  if (P.near) {
    // cladding joints on the flank seen from the approach
    const q = P.sub(w, [s1, d1], [s1, d0]);
    P.use(S('paint', '#7c7e7e', 'none'));
    for (let x = 1.6; x < q.len - 0.5; x += 1.6) P.rect(q, x, h0, x + 0.06, h1, 0.02);
    P.rect(q, 0, h0 + 2.8, q.len, h0 + 2.86, 0.02);
    P.use(S('paint', '#2e3436', 'none'));
    for (let x = o.s0 + 1.8; x < o.s1 - 0.5; x += 1.8) P.trim(w, x - 0.05, o.h0, d1 - 0.9, x + 0.05, o.h1, d1 - 0.8, TV);
  }
  P.use(under('#8a8c8c', 1, 'paint', 'none')); soffit(P, w, s0, d0, s1, d1, h0, '#5c5e5e', '#8c8e8e');
  for (const x of [s0 + 3, s1 - 3]) column(P, w, x, d0 + 1.2, GROUND, h0, 0.4);
}

function front(K: Kit, f: Frame) {
  const { P } = K, g = P.g, A = 12.5, C = 27.5, IN = WALL - 1.2;
  // pier with a tall strip of glazing
  wall(K, f, B0, GROUND, A, SOFFIT, WALL, [O(8.6, 2.6, 10.8, 13.6)]);
  // glazing behind the pod and over the entrance
  glaze(K, f, A, GROUND, CORE0, SOFFIT, IN);
  P.use(shade()); side(P, f, A, GROUND, SOFFIT, WALL, IN, true, L.cream, shadeHex(L.cream, 0.8));
  pod(K, f, A + 0.5, C, IN, FRONT - 1.2);
  // stair core
  const cd = WALL + 1.6;
  wall(K, f, CORE0, GROUND, CORE1 - 1.2, SOFFIT, cd, [], 1.08);
  P.use(under('#d08a3c', 1.2, 'paint', 'none')); fade(P, f, CORE1 - 1.2, GROUND, CORE1, SOFFIT, cd - 0.3, '#d08a3c', '#a86c30');
  P.use(shade()); side(P, f, CORE1 - 1.2, GROUND, SOFFIT, cd, cd - 0.3, true, L.cream, L.cream);
  side(P, f, CORE1, GROUND, SOFFIT, cd - 0.3, WALL - 3, true, shadeHex(L.cream, 1.02), shadeHex(L.cream, 0.68));
  side(P, f, CORE0, GROUND, SOFFIT, cd, IN, false, L.cream, shadeHex(L.cream, 0.75));
  colonnade(K, f, CORE1, B1, WALL, [48.5, 57.5, 66.5], true);
  if (P.far) return;
  // entrance canopy
  const e0 = C + 0.6, e1 = CORE0 - 0.2, ed = IN + 3.4;
  P.use(shade(1.1)); P.box(f, e0, 3.2, IN, e1, 4.2, ed, BOX);
  column(P, f, e0 + 0.6, ed - 0.5, GROUND, 3.2, 0.35); column(P, f, e1 - 2.6, ed - 0.5, GROUND, 3.2, 0.35);
  P.letters(f, (e0 + e1) / 2, 3.7, e1 - e0 - 0.8, 0.55, ed + 0.03, 'DEWAN PERSIDANGAN SINGAPURA', '#26282a', 'bold', 0.6);
  P.use(shade(1.1)); P.trim(f, e1 - 3.1, 4.2, IN, e1 - 2.1, SOFFIT, IN + 0.3, TV);
  g.sign(f, e1 - 3.0, 5, e1 - 2.2, 12.5, IN + 0.33, { text: '新加坡华乐音乐厅', vertical: true, fg: '#26282a', cutout: true, glow: 0.5, far: !P.near });
  emblem(P, f, CORE0 + 3.2, 9.2, cd + 0.06);
  if (P.near) {
    P.use(shade(0.8)); g.color(shadeHex(L.cream, 0.8));
    for (let h = 2.4; h < SOFFIT - 1; h += 2.2) { P.rect(f, CORE0, h, CORE1 - 1.2, h + 0.06, cd + 0.02); P.rect(f, B0, h, 8.6, h + 0.06, WALL + 0.02); }
  }
  P.spill(f, (e0 + e1) / 2, 3, ed + 1, '#ffd8a8', 8, 10);
}

/** A simplified clef and the orchestra's initials on the core. */
function emblem(P: Pen, f: Frame, s: number, h: number, d: number) {
  const g = P.g, pts: Vec2[] = [[0.5, 2.4], [0.1, 2.0], [0.5, 1.1], [1.1, 0.2], [1.2, -0.8], [0.6, -1.4], [-0.2, -1.3]];
  P.use(S('paint', '#4a4440', 'none'));
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * 0.13, ny = ((b[0] - a[0]) / l) * 0.13;
    g.shape(f, [[s + a[0] + nx, h + a[1] + ny], [s + a[0] - nx, h + a[1] - ny], [s + b[0] - nx, h + b[1] - ny], [s + b[0] + nx, h + b[1] + ny]], d);
  }
  P.letters(f, s - 0.9, h - 0.5, 2.0, 0.8, d, 'SCO', '#4a4440', 'bold', 0.5);
}

/** South-west side: an overhanging upper block, stacked windows and a stair core. */
function flank(K: Kit, w: Frame) {
  const { P } = K, g = P.g, len = w.len, c0 = 16, c1 = 24, low = -2.2;
  const stack = (x: number, wd: number) => [O(x, OVER + 0.9, x + wd, OVER + 3.3), O(x, OVER + 4.3, x + wd, OVER + 6.7)];
  const halves: [number, number, Opening[], Opening[]][] = [
    [0, c0, [...stack(0.5, 1.8), ...stack(c0 - 3.4, 2.6)], [O(1.2, 4.0, c0 - 4, 4.9), O(c0 - 3.4, 2.0, c0 - 0.8, 4.9)]],
    [c1, len, [...stack(c1 + 2.4, 2.6), ...stack(len - 2.3, 1.8)], [O(c1 + 2.4, 2.0, c1 + 5, 4.9), O(c1 + 5.6, 4.0, len - 1.2, 4.9)]],
  ];
  for (const [a, b, up, down] of halves) {
    wall(K, w, a, OVER, b, EAVES, 0, up);
    wall(K, w, a, GROUND, b, OVER, low, down, 0.92);
    P.use(under(L.cream, 1.2)); soffit(P, w, a, low, b, 0, OVER, shadeHex(L.cream, 0.6), shadeHex(L.cream, 0.9));
    // dark gap between the block and the slab
    glaze(K, w, a, EAVES, b, SOFFIT, -3, K.dark);
    P.use(shade(0.7)); P.floor(w, a, -3, b, EAVES, 0.6, 0.9);
    if (!P.far) for (const x of [a + 1, (a + b) / 2, b - 1]) column(P, w, x, -1.6, EAVES, SOFFIT, 0.4);
  }
  // returns of the overhang at both ends
  P.use(shade());
  side(P, w, 0, GROUND, OVER, low, -2.5, false, shadeHex(L.cream, 0.9), shadeHex(L.cream, 0.9));
  side(P, w, len, GROUND, OVER, -2.5, low, true, shadeHex(L.cream, 0.9), shadeHex(L.cream, 0.9));
  // stair core standing proud, with a slot of small windows
  const cd = 1.8, slotW = 2.6;
  wall(K, w, c0, GROUND, c0 + slotW, SOFFIT, cd - 1.0, [3.2, 6.4, 9.6, 12.6].map((h) => O(c0 + 0.8, h, c0 + 1.9, h + 1.2)), 0.95, K.dark);
  wall(K, w, c0 + slotW, GROUND, c1, SOFFIT, cd, [], 1.05);
  P.use(shade());
  side(P, w, c0, GROUND, SOFFIT, cd - 1, -3, false, L.cream, shadeHex(L.cream, 0.7));
  side(P, w, c0 + slotW, GROUND, SOFFIT, cd, cd - 1, false, L.cream, shadeHex(L.cream, 0.85));
  side(P, w, c1, GROUND, SOFFIT, cd, -3, true, L.cream, shadeHex(L.cream, 0.7));
  if (P.near) {
    P.use(shade(0.8)); g.color(shadeHex(L.cream, 0.78));
    for (let h = 1.8; h < 4; h += 1.2) P.rect(w, 0, h, c0 - 3.4, h + 0.05, low + 0.02);
    P.rect(w, 2.3, OVER + 3.8, c0 - 3.4, OVER + 3.86, 0.02);
  }
}

function rear(K: Kit, w: Frame) {
  const { P } = K, a = 26, b = 34, c = 44;
  colonnade(K, w, 0, a, 0, [3, 12, 21], false);
  wall(K, w, a, GROUND, b, SOFFIT, 1.2);
  P.use(shade()); side(P, w, a, GROUND, SOFFIT, 1.2, -3, false, L.cream, shadeHex(L.cream, 0.7)); side(P, w, b, GROUND, SOFFIT, 1.2, 0, true, L.cream, L.cream);
  glaze(K, w, b, GROUND, w.len - 6, SOFFIT, 0);
  wall(K, w, w.len - 6, GROUND, w.len, SOFFIT, 0);
  pod(K, w, c, w.len - 7, 0, 5.5);
  if (P.far) return;
  // terrace and the broad stair down from it
  P.use(shade()); P.g.box(w, a - 8, 3.0, -2.5, b + 2, 3.6, 6, POST | F_TOP | F_BOTTOM, 0.9);
  P.use(cream); P.quad(w, [a, GROUND, 11], [b, GROUND, 11], [b, 3.6, 6], [a, 3.6, 6]);
  for (const [x, r] of [[a, false], [b, true]] as [number, boolean][]) P.quad(w, ...(r ? [[x, GROUND, 11], [x, GROUND, 6], [x, 3.6, 6], [x, GROUND + 0.01, 11]] : [[x, GROUND, 6], [x, GROUND, 11], [x, GROUND + 0.01, 11], [x, 3.6, 6]]) as [Vec3, Vec3, Vec3, Vec3]);
}

/** North-east side and the lower wing that projects from it. */
function wing(K: Kit, f: Frame) {
  const { P } = K, g = P.g, w = P.sub(f, [B0, BACKWALL], [B0, WALL]);
  wall(K, w, 0, GROUND, w.len, SOFFIT, 0, [O(w.len - 4, 3, w.len - 1.5, 12)]);
  const top = 13.4, W = faces(P, f, -4.8, B0, -30.2, 0);
  W.forEach((q, i) => {
    if (i === 1) return;
    const holes: Opening[] = [];
    if (i === 3) for (let x = 2.5; x < q.len - 2; x += 4.5) for (const h of [6, 9.6]) holes.push(O(x, h, x + 1.2, h + 1.5));
    else holes.push(O(1.5, 6, 2.7, 7.5), O(1.5, 9.6, 2.7, 11.1));
    holes.push(O(0.6, 11.9, q.len - 0.6, 12.5));
    wall(K, q, 0, 4, q.len, top, 0, holes, 1.05, K.dark);
    wall(K, q, 0, GROUND, q.len, 4, -1.5, [], 0.9);
    P.use(under(L.cream, 1.2)); soffit(P, q, 0, -1.5, q.len, 0, 4, shadeHex(L.cream, 0.6), shadeHex(L.cream, 0.9));
  });
  P.use(roof); g.cap(ringIn(f, -4.8, -30.2, B0, 0), P.y + top);
}

/** Stair core above the roof, with narrow recessed strips. */
function core(P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number, orange: boolean) {
  const g = P.g;
  faces(P, f, s0, s1, d0, d1).forEach((w, i) => {
    P.use(cream); P.rect(w, 0, h0, w.len, h1, 0, 0.9, 1);
    if (P.far) return;
    P.use(S('plaster', shadeHex(L.cream, 0.78), 'plaster'));
    for (const x of [w.len * 0.22, w.len * 0.62]) P.rect(w, x, TOP + 1.2, x + 0.7, h1 - 0.6, 0.03);
    if (orange && i === 0) { P.use(S('paint', '#c8843c', 'paint')); P.rect(w, w.len - 1.2, TOP, w.len, h1 - 0.8, 0.05); }
    if (P.near) { P.use(S('plaster', shadeHex(L.cream, 0.92), 'plaster')); P.trim(w, -0.05, h1 - 0.2, -0.1, w.len + 0.05, h1 + 0.05, 0.05, TH); }
  });
  P.use(roof); g.cap(ringIn(f, s0, d0, s1, d1), P.y + h1);
}
