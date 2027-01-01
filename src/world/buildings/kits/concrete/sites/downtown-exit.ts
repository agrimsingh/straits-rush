// Downtown MRT, Exit E, on Central Boulevard. A charcoal louvred vent block (w1035318645, mapped as a 10 m
// office) runs into a long glazed hall (w660596707) backed by a terracotta wall. A slatted canopy ties the two
// together and deepens into a bus shelter where they meet.
import { railing } from '../../../core/detail';
import { mixHex, shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import type { Opening } from '../../../core/shapes';
import { F_ALL, F_BOTTOM, F_LEFT, F_RIGHT, F_TOP, at, frameBetween } from '../../../core/sink';
import type { Frame, Surf } from '../../../core/sink';
import type { Hex, Part, Vec2, Vec3 } from '../../../core/types';
import type { RoomId } from '../../../rooms/catalog';
import { glazing } from '../character';
import { BOX, O, POST, Pen, S, TH, TV, noise, plan2, ringIn } from './pen';

export const VENT_TOP = 9.2, HALL_TOP = 6.1;

// s runs north-west along Central Boulevard from the south-east corner of the vent block.
const frontage = (y: number) => frameBetween([-1.7, 422.6], [-59.8, 384.7], y);
const FLOOR = 0.15, SOFFIT = 2.75, CANOPY = 3.75, EDGE = 0.4;
const V0 = 0.4, V1 = 28.5, VF = -1.7, VB = -7.0;
const H0 = V1, H1 = 67.6, HF = -1.5, HB = -7.5, CLERE = 5.45, ROOF = 5.8, SHELTER = 38.6, DOOR = 62.6;

const BLADE: Hex = '#7a7476', WALL: Hex = '#969a9c', SLAT: Hex = '#b4b6b6', GUTTER: Hex = '#a29c98';
const TERRA: Hex = '#a85a3c', CREAM: Hex = '#dcd6c2', BLUE: Hex = '#1f3f78', YELLOW: Hex = '#c9a21c';
const FILL = 0.6;

const lit = (c: Hex, k = 1, scan: Surf['scan'] = 'none', mat: Surf['mat'] = 'paint') => S(mat, c, scan, { glow: FILL * k, indoor: true });
const wallS = lit(WALL, 0.6, 'concrete', 'concrete');
const slat = lit(SLAT, 0.55);
const dark = S('paint', '#3a3738', 'none', { rough: 0.3 });
const steel = lit('#b8bcbc', 0.8);
const roofS = S('concrete', '#7a7a76', 'concrete');
const plinth = S('granite', '#a8a8a4', 'granite');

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
const soffit = (P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, inner: Hex, outer: Hex) =>
  tinted(P, f, [[s0, h, d0], [s1, h, d0], [s1, h, d1], [s0, h, d1]], [inner, inner, outer, outer]);
const deck = (P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number, h: number, inner: Hex, outer: Hex) =>
  tinted(P, f, [[s0, h, d1], [s1, h, d1], [s1, h, d0], [s0, h, d0]], [outer, outer, inner, inner]);
/** The four faces of a plan rectangle: front, right, back, left. */
const faces = (P: Pen, f: Frame, s0: number, s1: number, d0: number, d1: number) =>
  [P.sub(f, [s0, d1], [s1, d1]), P.sub(f, [s1, d1], [s1, d0]), P.sub(f, [s1, d0], [s0, d0]), P.sub(f, [s0, d0], [s0, d1])];

export function buildDowntownExit(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.3), f = frontage(P.y);
  if (part.id === 'w1035318645') vent(P, f); else hall(P, f);
}

// ---------------------------------------------------------------- shared pieces

/** Slatted valance under a weathered gutter, the edge of every canopy here. */
function valance(P: Pen, w: Frame, s0: number, s1: number, h0 = SOFFIT, h1 = CANOPY) {
  const g = P.g, top = h1 - 0.3;
  if (P.far) { P.use(S('paint', shadeHex(SLAT, 0.85))); P.rect(w, s0, h0, s1, h1); return; }
  const n = Math.max(1, Math.round((s1 - s0) / 2.8)), st = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const a = s0 + i * st, c = shadeHex(GUTTER, 0.9 + 0.16 * noise(i, w.x, 1));
    P.use(lit(c, 0.5, 'paint'));
    if (P.near) {
      fade(P, w, a + 0.02, top, a + st - 0.02, h1, 0.06, shadeHex(c, 0.78), c);
      P.use(dark); P.rect(w, a - 0.02, top, a + 0.02, h1, 0.05);
    } else P.rect(w, a, top, a + st, h1, 0.06);
  }
  P.use(S('paint', shadeHex(GUTTER, 0.8), 'paint'));
  P.trim(w, s0, top, -0.1, s1, h1, 0.06, F_TOP | F_BOTTOM | F_LEFT | F_RIGHT);
  if (!P.near) { P.use(S('louvre', SLAT)); P.rect(w, s0, h0, s1, top); return; }
  P.use(S('paint', '#4a4a4a', 'none')); P.rect(w, s0, h0, s1, top, -0.1);
  const k = 5, p = (top - h0) / k;
  for (let i = 0; i < k; i++) {
    const h = h0 + i * p, c = shadeHex(SLAT, 0.95 + 0.08 * noise(i, w.z));
    P.use({ ...slat, color: c });
    fade(P, w, s0, h + p * 0.1, s1, h + p * 0.84, 0.0, c, shadeHex(c, 0.84));
    P.ceil(w, s0, -0.1, s1, 0.0, h + p * 0.1, 0.6, 0.8);
  }
  P.use({ ...slat, color: shadeHex(SLAT, 0.9) });
  for (let i = 0; i <= n; i++) { const x = Math.min(s1 - 0.05, Math.max(s0 + 0.05, s0 + i * st)); g.box(w, x - 0.05, h0, -0.1, x + 0.05, top, 0.04, TV, 0.8); }
}

/** Canopy slab from the wall at `back` out to `edge`. */
function canopy(P: Pen, f: Frame, s0: number, s1: number, back: number, edge = EDGE, ends: [boolean, boolean] = [true, true], h1 = CANOPY) {
  const W = faces(P, f, s0, s1, back, edge);
  valance(P, W[0], 0, W[0].len);
  if (ends[1]) valance(P, W[1], 0, W[1].len);
  if (ends[0]) valance(P, W[3], 0, W[3].len);
  P.use(roofS); P.floor(f, s0, back, s1, edge - 0.1, h1 - 0.08, 0.7, 0.9);
  P.use(lit('#808080', 1.2)); soffit(P, f, s0, s1, back, edge - 0.1, SOFFIT + 0.12, '#4a4a48', '#8a8884');
  if (P.near) {
    // cross beams under the slab
    P.use(lit('#6a6866', 1));
    for (let s = s0 + 1.4; s < s1 - 0.5; s += 2.8) P.g.box(f, s - 0.06, SOFFIT, back, s + 0.06, SOFFIT + 0.12, edge - 0.1, F_LEFT | F_RIGHT | F_BOTTOM, 0.6);
  }
  P.lamps(f, s0 + 0.5, s1 - 0.5, (back + edge) / 2, SOFFIT + 0.12, 5.6, '#f2f4f8', 1.6);
}

/** Paved apron under the canopies. */
function apron(P: Pen, f: Frame, s0: number, s1: number, back: number, edge: number) {
  P.use(S('paving', '#9c9a96', 'paving')); P.floor(f, s0, back, s1, edge, FLOOR, 0.55, 0.95);
  P.use(plinth); for (const w of faces(P, f, s0, s1, back, edge)) P.rect(w, 0, -2, w.len, FLOOR);
}

/** Terracotta tile cladding in courses. */
function terracotta(P: Pen, w: Frame, s0: number, h0: number, s1: number, h1: number, d = 0, k = 1, inside = false) {
  const base = shadeHex(TERRA, k);
  const surf = (c: Hex) => (inside ? lit(c, 1, 'tile', 'tile') : S('tile', c, 'tile'));
  if (!P.near) { P.use(surf(base)); P.rect(w, s0, h0, s1, h1, d); return; }
  P.use(surf(shadeHex(base, 0.45))); P.rect(w, s0, h0, s1, h1, d - 0.01);
  const rows = Math.max(1, Math.round((h1 - h0) / 0.6)), cols = Math.max(1, Math.round((s1 - s0) / 1.5)), rh = (h1 - h0) / rows, cw = (s1 - s0) / cols;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    P.use(surf(shadeHex(base, 0.9 + 0.16 * noise(r, c, s0))));
    P.rect(w, s0 + c * cw + 0.015, h0 + r * rh + 0.015, s0 + (c + 1) * cw - 0.015, h0 + (r + 1) * rh - 0.015, d);
  }
}

function post(P: Pen, f: Frame, s: number, d: number, h1 = SOFFIT + 0.1, r = 0.1) {
  P.use(lit('#b0b2b2', 0.7));
  if (P.near) { const [x, z] = plan2(f, s, d); P.g.cyl(x, P.y + FLOOR, z, r, h1 - FLOOR, 10, r, false); }
  else P.g.box(f, s - r, FLOOR, d - r, s + r, h1, d + r, POST, 1);
}

// ---------------------------------------------------------------- vent block

/** Continuous horizontal louvres wrapped around the vent housing. */
function screen(P: Pen, w: Frame, s0: number, s1: number, h0: number, h1: number, rich: boolean) {
  if (!P.near || !rich) { P.use(S('louvre', shadeHex(BLADE, 0.9))); P.rect(w, s0, h0, s1, h1); return; }
  P.use(S('paint', '#262324', 'none')); P.rect(w, s0, h0, s1, h1, -0.12);
  const n = Math.round((h1 - h0) / 0.16), p = (h1 - h0) / n, cols = Math.max(1, Math.round((s1 - s0) / 7)), cw = (s1 - s0) / cols;
  P.use(lit(BLADE, 0.5));
  for (let i = 0; i < n; i++) {
    const h = h0 + i * p, t = i / n;
    for (let c = 0; c < cols; c++) {
      const a = s0 + c * cw, b = a + cw;
      const tone = (x: number) => shadeHex(BLADE, 0.9 + 0.14 * t + 0.12 * (noise(Math.round(x * 3), Math.floor(i / 6), w.x) - 0.5));
      const l = tone(a), r = tone(b);
      tinted(P, w, [[a, h, 0], [b, h, 0], [b, h + p * 0.78, -0.1], [a, h + p * 0.78, -0.1]], [shadeHex(l, 1.3), shadeHex(r, 1.3), shadeHex(l, 0.72), shadeHex(r, 0.72)]);
    }
    P.g.color(shadeHex(BLADE, 0.4)); P.ceil(w, s0, -0.12, s1, 0, h, 1, 1);
  }
}

/** Louvred vent housing over a rendered base with recessed service doors. */
function vent(P: Pen, f: Frame) {
  const g = P.g, W = faces(P, f, V0, V1, VB, VF), F = W[0];
  apron(P, f, 0, V1, VB - 0.6, EDGE);

  // terracotta spine behind the block, showing past its south-east end
  const T = faces(P, f, -1.2, V1, VB - 0.6, VB);
  terracotta(P, T[0], 0, FLOOR, 1.6, VENT_TOP - 0.5);
  terracotta(P, T[3], 0, FLOOR, 0.6, VENT_TOP - 0.5, 0, 0.9);
  rear(P, T[2]);
  P.use(dark); g.box(f, -1.25, VENT_TOP - 0.5, VB - 0.65, V1, VENT_TOP - 0.38, VB + 0.02, F_ALL & ~F_RIGHT, 1);

  // louvred housing
  const L0 = CANOPY - 0.25, L1 = VENT_TOP - 0.12;
  screen(P, W[0], 0, W[0].len, L0, L1, true);
  screen(P, W[3], 0, W[3].len, L0, L1, true);
  screen(P, W[1], 0, W[1].len, ROOF - 0.2, L1, false);
  P.use(dark);
  for (const i of [0, 1, 3]) P.trim(W[i], -0.03, L1, -0.2, W[i].len + 0.03, VENT_TOP, 0.03, TH);
  P.use(roofS); g.cap(ringIn(f, V0, VB, V1, VF), P.y + VENT_TOP - 0.05);

  // base
  const IN = -0.25, len = F.len;
  const doors = [O(14.6, FLOOR, 16.8, 2.6), O(20.9, FLOOR, 23.1, 2.6)], niche = O(24.4, FLOOR + 0.3, 26.2, 2.6);
  const holes = P.far ? [] : [...doors, niche];
  base(P, F, 0.6, len, IN, holes);
  base(P, W[3], 0, W[3].len + IN, -0.6, []);
  P.use(lit('#707070', 1)); soffit(P, F, 0, len, IN, 0, L0, '#4a4a4a', '#6a6a6a'); soffit(P, W[3], 0, W[3].len, -0.6, 0, L0, '#4a4a4a', '#6a6a6a');
  P.use(S('paint', GUTTER, 'paint')); P.trim(F, -0.05, L0 - 0.1, -0.3, 5.6, L0 + 0.15, 0.08, BOX); P.trim(W[3], 0, L0 - 0.1, -0.7, W[3].len + 0.05, L0 + 0.15, 0.08, BOX);
  if (!P.far) {
    for (const o of doors) serviceDoor(P, F, o, IN);
    P.use(wallS);
    side(P, F, niche.s0, niche.h0, niche.h1, IN, IN - 1.6, true, shadeHex(WALL, 0.8), shadeHex(WALL, 0.4));
    side(P, F, niche.s1, niche.h0, niche.h1, IN, IN - 1.6, false, shadeHex(WALL, 0.8), shadeHex(WALL, 0.4));
    P.use(lit('#808080', 1)); soffit(P, F, niche.s0, niche.s1, IN - 1.6, IN, niche.h1, '#303030', '#5a5a5a');
    deck(P, F, niche.s0, niche.s1, IN - 1.6, IN, niche.h0, '#3a3a3a', '#7a7a78');
    fade(P, F, niche.s0, niche.h0, niche.s1, niche.h1, IN - 1.6, '#a89a78', '#6e6654');
    P.use(lit('#8a8070', 1)); P.rect(F, niche.s0 + 0.4, niche.h0, niche.s1 - 0.4, niche.h0 + 1.9, IN - 1.58);
    P.use(plinth); P.box(F, niche.s0 - 0.1, FLOOR, IN, niche.s1 + 0.1, niche.h0, IN + 0.35, TV | F_TOP, 0.02);
    fittings(P, F, IN, doors);
  }

  canopy(P, f, 6, V1, VF, EDGE, [true, false]);
  if (P.far) return;
  // floodlights on the canopy roof
  for (let s = 7.4; s < V1 - 1; s += 2.8) {
    P.use(S('paint', '#c8c8c6', 'none')); P.trim(f, s - 0.16, CANOPY, -0.3, s + 0.16, CANOPY + 0.32, 0.0, BOX);
    if (P.near) { P.use(dark); P.trim(f, s - 0.04, CANOPY - 0.08, -0.2, s + 0.04, CANOPY, -0.1, POST); }
  }
  if (P.near) {
    P.use(steel);
    railing(g, f, 23.6, 26.9, FLOOR, VF + 0.75, { height: 1.0, post: 1.1, rails: 1 });
    railing(g, P.sub(f, [26.9, VF + 0.75], [26.9, VF - 0.2]), 0, 0.95, FLOOR, 0, { height: 1.0, post: 1.1, rails: 1 });
  }
  P.spill(f, 16, 2.5, VF + 1, '#f2f4f8', 8, 10);
}

/** Grey rendered base falling into shade under the canopy. */
function base(P: Pen, w: Frame, s0: number, s1: number, d: number, holes: Opening[]) {
  P.use(wallS);
  const band = [FLOOR, 1.0, CANOPY - 0.25];
  for (let i = 0; i < 2; i++) {
    const cuts = holes.filter((o) => o.h1 > band[i] && o.h0 < band[i + 1]).map((o) => O(o.s0, Math.max(o.h0, band[i]), o.s1, Math.min(o.h1, band[i + 1])));
    const k = (h: number) => (h < 1 ? 0.8 + 0.2 * (h - FLOOR) / 0.85 : 1 - 0.4 * (h - 1) / (band[2] - 1));
    P.wall(w, s0, band[i], s1, band[i + 1], cuts, d, (a, b, c, e) => {
      const n = P.near ? Math.max(1, Math.round((c - a) / 3)) : 1;
      for (let j = 0; j < n; j++) {
        const x0 = a + ((c - a) * j) / n, x1 = a + ((c - a) * (j + 1)) / n, v = 0.95 + 0.1 * noise(Math.round(x0 * 2), i);
        fade(P, w, x0, b, x1, e, d, shadeHex(WALL, k(b) * v), shadeHex(WALL, k(e) * v));
      }
    });
  }
}

function serviceDoor(P: Pen, w: Frame, o: Opening, d: number) {
  const i = d - 0.1, m = (o.s0 + o.s1) / 2;
  P.use(wallS); P.reveal(w, o, d, 0.1, 0.6, false);
  P.use(lit(CREAM, 0.6)); fade(P, w, o.s0, o.h0, o.s1, o.h1, i, shadeHex(CREAM, 0.95), shadeHex(CREAM, 0.62));
  if (!P.near) return;
  P.use(lit('#4a4844', 1)); P.rect(w, m - 0.015, o.h0, m + 0.015, o.h1, i + 0.01);
  P.use(lit('#1e2022', 1)); for (const x of [m - 0.45, m + 0.35]) P.rect(w, x, 1.15, x + 0.1, 1.95, i + 0.01);
  P.use(lit('#2e4a7a', 1)); P.disc(w, m + 0.75, 2.15, 0.11, i + 0.01, 10); P.rect(w, m + 0.62, 1.8, m + 0.88, 2.0, i + 0.01);
  P.use(lit(YELLOW, 1)); P.rect(w, m + 0.55, 1.68, m + 0.95, 1.77, i + 0.01);
  P.use(steel); P.trim(w, m + 0.08, 1.1, i, m + 0.24, 1.14, i + 0.06, BOX);
}

function fittings(P: Pen, w: Frame, d: number, doors: Opening[]) {
  const g = P.g;
  // breeching inlets
  P.use(lit('#c8c8c4', 1)); P.trim(w, 11.2, 0.6, d, 13.4, 1.25, d + 0.05, BOX);
  for (let i = 0; i < 4; i++) {
    const x = 11.3 + i * 0.52;
    P.use(lit('#2a2624', 1)); P.rect(w, x, 0.68, x + 0.44, 1.17, d + 0.06);
    if (P.near) { P.use(lit(i ? '#a8843a' : '#9a3a2c', 1.2)); P.rect(w, x + 0.08, 0.86, x + 0.36, 1.0, d + 0.07); P.rect(w, x + 0.17, 0.76, x + 0.27, 1.1, d + 0.07); }
  }
  // hose reel cabinet
  P.use(lit('#a82a24', 1.1)); P.trim(w, 13.7, 1.5, d, 14.35, 2.15, d + 0.08, BOX);
  P.use(lit('#8a8c8c', 1)); P.rect(w, 13.85, 1.65, 14.2, 2.0, d + 0.09);
  if (!P.near) return;
  // access hatch and small plates
  P.use(lit('#7c7e7e', 0.8)); P.trim(w, 8.4, 0.7, d, 9.6, 1.7, d + 0.03, BOX);
  P.use(lit('#5a5c5c', 0.8)); P.rect(w, 8.99, 0.7, 9.01, 1.7, d + 0.04);
  for (const o of doors) { P.use(lit('#e0e4e4', 1)); P.rect(w, o.s1 + 0.25, 1.9, o.s1 + 0.5, 2.25, d + 0.02); P.use(lit(BLUE, 1)); P.rect(w, o.s1 + 0.29, 1.95, o.s1 + 0.46, 2.1, d + 0.03); }
  P.use(lit('#2a2a2a', 1)); P.rect(w, 18.8, 2.45, 19.3, 2.7, d + 0.02);
  P.use(lit('#e0e0dc', 1)); P.rect(w, 26.6, 1.5, 27.1, 2.2, d + 0.02);
  P.use(lit('#3a3a3a', 1)); for (const x of [3.2, 10.6, 18.2]) g.box(w, x, 1.3, d, x + 0.08, 1.5, d + 0.04, BOX);
}

/** Patchwork of cream and bronze panels on the back of the vent block. */
function rear(P: Pen, w: Frame) {
  const cols: Hex[] = ['#d8d0bc', '#d8d0bc', '#a8743c', '#d8d0bc', '#5a4a40'];
  const rows = P.far ? 1 : 6, n = P.far ? 1 : 7, rh = (VENT_TOP - 0.5) / rows, cw = w.len / n;
  for (let r = 0; r < rows; r++) for (let c = 0; c < n; c++) {
    P.use(S('paint', cols[Math.floor(noise(r, c, 7) * cols.length)], 'panel')); P.rect(w, c * cw, r ? r * rh : -2, (c + 1) * cw, (r + 1) * rh, 0);
  }
}

// ---------------------------------------------------------------- hall

function glassSpec(P: Pen, floor: number, upper: boolean) {
  return P.spec({
    pattern: 'mullion', mat: 'metal', wall: '#34403e', trim: '#6e7c7a', ...glazing(upper ? '#4c6a66' : '#4a6a66', upper ? 0.15 : 0.22, true),
    frame: '#6e7c7a', frameW: 0.5, bay: 1.6, floor, win: [0.98, 0.98], sill: 0.01, recess: 0.02, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0,
    interior: 'civic', lit: 0.8, emit: 0.5, warm: 0.3, neighbours: 0.25, wobble: 0.1, grime: 0.2, wear: 0.05, panelVar: 0.12, depth: 8, seed: upper ? 23 : 31,
  });
}

function lowerGlass(P: Pen, f: Frame, s0: number, s1: number) {
  const h0 = 0.6, h1 = SOFFIT + 0.12;
  P.use(plinth); P.box(f, s0, FLOOR, HF - 0.3, s1, h0, HF + 0.08, TV | F_TOP, 0.02, 0.9);
  if (P.far) P.g.facadeRect(f, glassSpec(P, h1 - h0, false), 1.6, s0, h0, s1, h1, HF, h0, 1, 0.75);
  else {
    const rooms: RoomId[] = ['lobby-gates', 'lobby-concierge'], n = Math.max(1, Math.round((s1 - s0) / 7));
    for (let i = 0; i < n; i++) P.room(f, rooms[i % 2], s0 + ((s1 - s0) * i) / n, h0, s0 + ((s1 - s0) * (i + 1)) / n, h1, HF, 11 + i * 5, { grade: { tint: '#c4e8dc', day: 1.7, night: 0.5 }, warm: 0.3, glass: '#4e6e68', reflect: 1.3 });
  }
  if (!P.near) return;
  P.use(lit('#7e9290', 0.8));
  const n = Math.round((s1 - s0) / 3.2);
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; P.trim(f, x - 0.05, h0, HF, x + 0.05, h1, HF + 0.12, TV); }
}

/** Abstract pair of interlocking chevrons on the glass. */
function emblem(P: Pen, w: Frame, c: number, h: number, k: number, d: number) {
  for (const q of [-1, 1]) {
    const pt = (x: number, y: number): Vec2 => [c + x * q * k * 1.25, h + y * q * k * 0.85];
    P.g.shape(w, [pt(-1.0, -0.08), pt(-0.32, 0.62), pt(0.48, 0.62), pt(0.2, 0.32), pt(-0.2, 0.32), pt(-0.7, -0.22)], d);
    P.g.shape(w, [pt(-0.36, -0.1), pt(-0.1, 0.16), pt(0.36, 0.16), pt(0.1, -0.1)], d);
  }
}

function hall(P: Pen, f: Frame) {
  const g = P.g, END = 69.2;
  apron(P, f, H0, END, HB - 0.7, EDGE + 0.3);

  // terracotta spine, rising above the roof and closing the north-west end
  const T = faces(P, f, H0, END, HB - 0.7, HB);
  terracotta(P, T[0], H1 - H0 - 0.2, FLOOR, END - H0, HALL_TOP);
  terracotta(P, T[0], 0, ROOF - 0.1, H1 - H0 - 0.2, HALL_TOP);
  terracotta(P, T[1], 0, FLOOR, 0.7, HALL_TOP, 0, 0.9);
  terracotta(P, T[2], 0, FLOOR, T[2].len, HALL_TOP, 0, 0.9);
  P.use(dark); g.box(f, H0, HALL_TOP, HB - 0.75, END + 0.05, HALL_TOP + 0.1, HB + 0.05, F_ALL & ~F_LEFT, 1);

  // roof slab and clerestory
  const upper = glassSpec(P, CLERE - CANOPY, true), R = faces(P, f, H0, H1 + 0.5, HB, HF + 0.8);
  g.facadeRect(f, upper, 1.6, H0, CANOPY - 0.1, H1, CLERE, HF, CANOPY - 0.1, 1, 0.7);
  const E = P.sub(f, [H1, HF], [H1, HB]);
  g.facadeRect(E, upper, 1.6, 0, CANOPY - 0.1, E.len, CLERE, 0, CANOPY - 0.1, 1, 0.7);
  for (const i of [0, 1, 3]) {
    const w = R[i];
    if (P.near && i === 0) {
      const n = 14;
      for (let k = 0; k < n; k++) { const c = shadeHex('#a09a98', 0.92 + 0.14 * noise(k, 9)); P.use(lit(c, 0.5, 'paint')); fade(P, w, (k * w.len) / n, CLERE, ((k + 1) * w.len) / n, ROOF, 0, shadeHex(c, 0.8), c); }
      P.use(dark); for (let k = 1; k < n; k++) P.rect(w, (k * w.len) / n - 0.02, CLERE, (k * w.len) / n + 0.02, ROOF, 0.01);
      P.trim(w, 0, ROOF - 0.06, 0, w.len, ROOF + 0.02, 0.04, TH);
    } else { P.use(lit('#a09a98', 0.5, 'paint')); P.rect(w, 0, CLERE, w.len, ROOF); }
  }
  P.use(roofS); P.floor(f, H0, HB, H1 + 0.5, HF + 0.8, ROOF, 0.8, 1);
  P.use(lit('#808080', 1.1)); soffit(P, f, H0, H1 + 0.5, HF, HF + 0.8, CLERE, '#3e3e3e', '#7a7876'); soffit(P, f, H1, H1 + 0.5, HB, HF, CLERE, '#5a5a5a', '#5a5a5a');
  if (P.near) {
    P.use(lit('#7e9290', 0.8));
    for (let s = H0 + 3.2; s < H1 - 0.5; s += 3.2) P.trim(f, s - 0.05, CANOPY, HF, s + 0.05, CLERE, HF + 0.1, TV);
    P.use(lit('#4a4a4a', 1)); for (let s = H0 + 0.8; s < H1; s += 1.6) g.box(f, s - 0.03, CLERE - 0.08, HF, s + 0.03, CLERE, HF + 0.75, F_LEFT | F_RIGHT | F_BOTTOM, 0.7);
  }

  lowerGlass(P, f, H0, DOOR);
  canopy(P, f, H0, SHELTER, HF, EDGE + 0.3, [false, true]);
  canopy(P, f, SHELTER, H1 + 0.5, HF, EDGE - 0.4, [false, false]);
  // canopy returns across the end
  const side2 = P.sub(f, [H1 + 0.5, EDGE - 0.4], [H1 + 0.5, HB]);
  valance(P, side2, 0, side2.len);
  P.use(roofS); P.floor(f, H1, HB, H1 + 0.4, HF, CANOPY - 0.08);
  P.use(lit('#6a6a68', 1.1)); P.ceil(f, H1, HB, H1 + 0.4, HF, SOFFIT + 0.12, 1, 1);
  entrance(P, f);
  shelter(P, f);
  if (P.far) return;

  // tie rods carrying the canopy
  if (P.near) for (let s = SHELTER + 1.6; s < H1; s += 3.2) {
    P.use(lit('#a8acac', 0.8)); g.beam(at(f, s, CANOPY, EDGE - 0.5), at(f, s, CLERE - 0.1, HF + 0.05), 0.035, 4);
    P.use(dark); P.disc(f, s, CANOPY - 0.15, 0.13, EDGE - 0.32, 10);
    P.use(S('paint', '#b0b0b0', 'none')); P.disc(f, s, CANOPY - 0.15, 0.07, EDGE - 0.31, 8);
  }
  P.use(lit(mixHex(YELLOW, '#4a5440', 0.45), 0.9)); emblem(P, f, 50.5, 1.85, 1.3, HF + 0.03);
  // map cases
  for (let i = 0; i < 4; i++) board(P, f, 54.6 + i * 1.55, HF + 0.02, 1.4, 0.75, 2.55, i === 2 ? '#b08c3a' : '#a8aca8');
  // wayfinding beside the door
  P.use(lit(BLUE, 1.3)); P.rect(f, DOOR - 1.0, 0.9, DOOR - 0.35, 2.7, HF + 0.14);
  P.use(lit('#e8e8e4', 1.3)); P.rect(f, DOOR - 0.88, 1.9, DOOR - 0.47, 2.3, HF + 0.15); P.rect(f, DOOR - 0.88, 1.6, DOOR - 0.47, 1.7, HF + 0.15);
  P.spill(f, 33, 2.5, 0, '#f2f4f8', 8, 10); P.spill(f, 65, 2.5, 0, '#f2f4f8', 10, 11);
}

/** Glazed information case. */
function board(P: Pen, w: Frame, s: number, d: number, bw: number, h0: number, h1: number, paper: Hex) {
  P.use(lit('#3a3c3e', 1)); P.g.box(w, s, h0, d, s + bw, h1, d + 0.14, BOX, 0.8);
  P.use(lit(paper, 0.8)); fade(P, w, s + 0.08, h0 + 0.08, s + bw - 0.08, h1 - 0.08, d + 0.15, paper, shadeHex(paper, 0.75));
  if (!P.near) return;
  P.use(lit('#b4b6b2', 0.7)); fade(P, w, s + 0.16, h0 + 0.18, s + bw - 0.16, h1 - 0.28, d + 0.16, '#b4b6b2', '#969894');
  P.use(lit('#4a6a8a', 0.8)); P.rect(w, s + 0.16, h1 - 0.26, s + bw - 0.16, h1 - 0.14, d + 0.16);
  const ink: Hex[] = ['#7e8488', '#8a8e90', '#a08078', '#7e9488'];
  for (let col = 0; col < 2; col++) {
    const x = s + 0.24 + col * (bw / 2 - 0.2), cw = bw / 2 - 0.3;
    P.use(lit(col ? '#9aa4a0' : '#a4a8aa', 0.7)); P.rect(w, x, h0 + 0.26, x + cw, h1 - 0.36, d + 0.165);
    for (let i = 0; i < 9; i++) {
      const h = h0 + 0.32 + i * ((h1 - h0 - 0.74) / 9);
      P.use(lit(ink[i % 4 === 0 ? 2 + Math.floor(noise(s, i, col) * 2) : i % 2], 0.7)); P.rect(w, x + 0.03, h, x + cw * (0.6 + 0.35 * noise(s, i, col + 3)), h + 0.025, d + 0.17);
    }
  }
}

/** Deeper canopy over the bus stop, with its own fascia, posts, benches and timetables. */
function shelter(P: Pen, f: Frame) {
  const g = P.g, a = H0 + 0.6, b = SHELTER, e = EDGE + 0.3, top = CANOPY + 0.85;
  const W = faces(P, f, a, b, HF, e);
  for (const i of [0, 1, 3]) {
    const w = W[i], n = P.near ? Math.max(1, Math.round(w.len / 2.4)) : 1;
    for (let k = 0; k < n; k++) for (const [h0, h1] of P.near ? [[CANOPY, CANOPY + 0.42], [CANOPY + 0.42, top]] : [[CANOPY, top]]) {
      const c = shadeHex('#b4b0ac', 0.94 + 0.1 * noise(k, h0, i)), x0 = (k * w.len) / n, x1 = ((k + 1) * w.len) / n;
      P.use(lit(c, 0.5, 'panel'));
      if (P.near) fade(P, w, x0 + 0.012, h0 + 0.012, x1 - 0.012, h1 - 0.012, 0.02, shadeHex(c, 0.9), c); else P.rect(w, x0, h0, x1, h1);
    }
    if (P.near) { P.use(dark); P.rect(w, 0, CANOPY, w.len, top, -0.03); }
  }
  P.use(roofS); P.floor(f, a, HF, b, e, top - 0.05, 0.8, 1);
  if (P.far) return;
  const D = HF + 1.0;
  for (const s of [a + 0.4, (a + b) / 2, b - 0.4]) post(P, f, s, D + 0.3);
  // cabinet and timetable stands
  P.use(lit('#b8b6ae', 0.7)); g.box(f, a + 1.0, FLOOR, D - 0.4, a + 2.4, 2.0, D, POST | F_TOP, 0.9);
  if (P.near) { P.use(lit('#5a5a58', 1)); P.rect(f, a + 1.69, FLOOR, a + 1.71, 2.0, D + 0.01); P.use(lit('#a88c3a', 0.8)); P.rect(f, a + 1.95, 1.55, a + 2.12, 1.72, D + 0.01); }
  for (const s of [a + 3.0, b - 3.6, b - 2.1]) {
    board(P, f, s, D - 0.1, 1.3, 1.0, 2.35, '#a8aaa8');
    P.use(steel); for (const x of [s + 0.15, s + 1.15]) g.box(f, x - 0.03, FLOOR, D - 0.08, x + 0.03, 1.0, D - 0.02, POST, 1);
  }
  for (const s of [a + 1.2, a + 5.2]) {
    P.use(lit('#3a3c40', 1.2)); g.box(f, s, 0.55, D + 0.4, s + 2.2, 0.63, D + 0.85, F_ALL, 1);
    P.use(steel); for (const x of [s + 0.1, s + 1.9]) g.box(f, x, FLOOR, D + 0.45, x + 0.2, 0.55, D + 0.8, POST, 1);
  }
}

/** Open corner entrance with the stair going down behind a hanging station sign. */
function entrance(P: Pen, f: Frame) {
  const g = P.g, s0 = DOOR, s1 = H1, back = HB + 0.02, c = (s0 + s1) / 2;
  terracotta(P, f, s0, FLOOR, s1, SOFFIT + 0.12, back, 0.8, true);
  P.use(lit('#808080', 1.1));
  soffit(P, f, s0, s1, HB, HF, SOFFIT + 0.12, '#3a3a3a', '#6a6a68');
  deck(P, f, s0, s1, HB, HF, FLOOR + 0.02, '#4a4a48', '#8a8a86');
  side(P, f, s0, FLOOR, SOFFIT + 0.12, HF, HB, true, '#5a6a68', '#262c2c');
  for (const s of [s0 + 0.3, s1 - 0.3]) { P.use(lit('#a8aaa8', 1)); g.box(f, s - 0.3, FLOOR, HF - 0.6, s + 0.3, SOFFIT + 0.12, HF, POST, 0.9); }
  if (P.far) return;
  // stair well
  const w0 = HF - 1.6, w1 = HB + 1.2;
  P.use(lit('#1c1e20', 1)); P.floor(f, s0 + 0.8, w1, s1 - 0.8, w0, FLOOR + 0.04, 1, 1);
  P.use(lit('#b89a30', 1)); P.floor(f, s0 + 0.8, w0, s1 - 0.8, w0 + 0.4, FLOOR + 0.04, 1, 1);
  for (const s of [s0 + 0.8, c, s1 - 0.8]) {
    P.use(lit('#808080', 1.2));
    tinted(P, f, [[s, FLOOR, w0 + 0.5], [s, FLOOR, w1], [s, FLOOR + 0.05, w1], [s, FLOOR + 1.0, w0 + 0.5]], ['#5c6668', '#2a2e30', '#2a2e30', '#8a9496']);
    tinted(P, f, [[s, FLOOR, w1], [s, FLOOR, w0 + 0.5], [s, FLOOR + 1.0, w0 + 0.5], [s, FLOOR + 0.05, w1]], ['#2a2e30', '#5c6668', '#8a9496', '#2a2e30']);
    P.use(lit('#9aa2a4', 1.2)); g.box(f, s - 0.08, FLOOR, w0 + 0.4, s + 0.08, FLOOR + 1.0, w0 + 0.52, TV | F_TOP, 1);
    if (P.near) { P.use(lit('#18191a', 1)); g.beam(at(f, s, FLOOR + 1.02, w0 + 0.5), at(f, s, FLOOR + 0.08, w1), 0.05, 4); }
  }
  g.light('#f4f8ff', 0.4, true); P.ceil(f, c - 0.1, HB + 0.5, c + 0.1, HF - 0.8, SOFFIT + 0.08, 1, 1);
  // station sign
  const a = s0 + 0.7, b = s1 - 0.7, h0 = 2.3, h1 = 2.75, d = HF - 0.2;
  P.use(lit('#1c2c48', 1.2)); g.box(f, a, h0, d - 0.12, b, h1, d, F_ALL, 1);
  P.use(lit(YELLOW, 1.6)); emblem(P, f, a + 0.45, (h0 + h1) / 2, 0.26, d + 0.01);
  P.letters(f, c + 0.1, (h0 + h1) / 2, 1.8, 0.28, d + 0.04, 'Downtown', '#f0f0ec', 'sans', 1.2);
  P.use(lit(YELLOW, 1.4)); P.rect(f, b - 0.45, h0 + 0.08, b - 0.15, h1 - 0.08, d + 0.01);
  P.letters(f, b - 0.3, (h0 + h1) / 2, 0.22, 0.24, d + 0.04, 'E', '#1a1a1a', 'bold', 0.2);
}
