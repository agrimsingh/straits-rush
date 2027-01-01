// 80 Robinson Road (w172024970). The mapped outline cuts a false chamfer across the south-west of the site, and
// the first 20 m of the real frontage stand on w172270415, drawn with the SIF Building. This file carries on from
// that joint in the same frame: a glazed chamfer into a recessed two-bay wing behind the bus shelter, the banded
// granite portal over a deep drive-in, a second recessed wing and the glazed corner at Boon Tat Street.
// Above stand six louvred car park floors and the chamfered tower with its projecting blue glass centre.
import { moulding } from '../../../core/detail';
import { orient, shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import { F_BOTTOM, F_FRONT, F_TOP, frameBetween } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Hex, Part, Vec2 } from '../../../core/types';
import type { RoomId } from '../../../rooms/catalog';
import { glazing } from '../character';
import { grad } from '../prims';
import { BOX, O, Pen, S, TH, TV, plan2, ringIn } from './pen';
import type { Grade } from './pen';

// recess of the wings, depth of the shop bays and drive-in, and light levels fitted at dusk
const V = { rec: -4.4, bay: 1.1, drive: 11, shade: 0.82, night: 0.1, side: 1.1, day: 1.2, spill: 6, lamp: 1.1, glow: 0.06, fill: 0.22, sign: 0.3, f0: 0.32, dim: 0.1 };

// s runs north-east along Robinson Road; d points to the road
const frontage = (y: number) => frameBetween([-425.5, 374.01], [-408.7, 346.5], y);
// levels shared with the wing on w172270415
const SHOP = 3.8, FASCIA = 5.3, NOSE = 6, WHITE0 = 7.5, WHITE1 = 9.6, DECK = 10.3, PLINTH = 1.5, BAND = 3.15, HEAD = 3.45;
const A0 = 32.2, C = 62.5, HALF = 9, FRONT = -1.3, REC = V.rec, END = 100.6, REAR = -27.6;
// the chamfer clears the bus shelter, whose roof reaches back to d -2.3 from s 33.8
const L0 = A0 - REC * 0.6, R1 = C + HALF + 18;
const PARK = 3, PARKS = 6, OFF0 = DECK + PARK * PARKS, FLOOR = 3.75, OFFS = 20;
/** Twenty-eight storeys: two in the podium, six of car park and twenty of offices. */
export const ROBINSON80_TOP = OFF0 + FLOOR * OFFS;

const WHITE = '#aeb0ac', GREY = '#76787a', BLACK = '#2a2c2f', CLAD = '#a8a8a0';
const roof = S('concrete', '#74746f', 'concrete');
const steel = S('metal', '#2a2e32', 'steel-dark');
const pale = S('metal', '#a8aca8', 'aluminium');
const grade = (k = 1, tint: Hex = '#ffc890'): Grade => ({ tint, day: V.day * k, night: V.night * k });

interface Glass { teal: number; park: number; ribbon: number; low: number; curtain: number; lowC: number; notch: number }

/** One wall of the podium. Faces turned toward approaching traffic take a darker tone, so the steps of the
 *  frontage still read in flat evening light. */
class Face {
  constructor(public P: Pen, public f: Frame, public G: Glass, public k = 1) {}
  get L() { return this.f.len; }
  t(c: Hex) { return this.k === 1 ? c : shadeHex(c, this.k); }
  white(g = V.glow) { return this.P.use(S('paint', this.t(WHITE), 'panel', { glow: g })); }
  grey() { return this.P.use(S('granite', this.t(GREY), 'granite', { glow: V.glow })); }
  /** Joints between the granite slabs of a face. */
  joints(s0: number, h0: number, s1: number, h1: number, d: number, w = 1.2, h = 0.8) {
    const P = this.P;
    if (!P.near) return;
    P.use(S('paint', this.t(shadeHex(GREY, 0.72)), 'paint', { glow: V.glow }));
    const n = Math.max(1, Math.round((s1 - s0) / w)), m = Math.max(1, Math.round((h1 - h0) / h));
    for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; P.rect(this.f, x - 0.012, h0 + 0.04, x + 0.012, h1 - 0.04, d + 0.006); }
    for (let j = 1; j < m; j++) { const y = h0 + ((h1 - h0) * j) / m; P.rect(this.f, s0 + 0.04, y - 0.012, s1 - 0.04, y + 0.012, d + 0.006); }
  }
  black() { return this.P.use(S('granite', this.t(BLACK), 'granite-polished', { rough: -0.25 })); }
  glass(slot: number, s0: number, h0: number, s1: number, h1: number, d = 0, bay = 1.3, lo = 1, hi = lo) {
    this.P.g.facadeRect(this.f, slot, bay, s0, h0, s1, h1, d, h0, lo, hi);
  }
  /** Pier in black polished granite, grey granite and a black band under the fascia. */
  pier(s0: number, s1: number, back: number, d = 0, faces = TV) {
    const { P, f } = this;
    this.black(); P.box(f, s0, -1, back, s1, PLINTH, d, faces, 0.03);
    this.grey(); P.box(f, s0, PLINTH, back, s1, BAND, d, faces, 0.03);
    this.black(); P.box(f, s0, BAND, back, s1, SHOP, d, faces, 0.03);
    if (P.near) { P.use(S('paint', '#8a8c8a')); P.rect(f, s0, PLINTH - 0.02, s1, PLINTH + 0.02, d + 0.008); P.rect(f, s0, BAND - 0.02, s1, BAND + 0.02, d + 0.008); }
  }
  /** Upright slot of teal glass crossing the fascia. */
  slot(s0: number, s1: number, d = 0, top = NOSE) {
    const { P, f } = this;
    this.black(); P.box(f, s0, -1, d - 0.4, s1, 0.6, d - 0.06, TV);
    this.glass(this.G.teal, s0, 0.6, s1, top, d - 0.14, 2);
    this.black();
    for (const [a, b] of [[PLINTH - 0.3, PLINTH], [BAND, SHOP], [FASCIA - 0.1, FASCIA + 0.1]]) P.trim(f, s0, a, d - 0.14, s1, b, d - 0.08, TH);
  }
  /** Grey granite fascia under a rounded dark bullnose. */
  fascia(s0: number, s1: number, back = -0.4) {
    const { P, f } = this;
    this.grey(); P.box(f, s0, SHOP, back, s1, FASCIA, 0.1, BOX, 0.03);
    this.joints(s0, SHOP, s1, FASCIA, 0.1, 1.2, 1.5);
    const r = (NOSE - FASCIA) / 2, n = P.near ? 6 : 3, prof: Vec2[] = [[-0.1, 0]];
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; prof.push([0.15 + Math.cos(a) * r * 1.1, r + Math.sin(a) * r]); }
    prof.push([-0.1, 2 * r]);
    P.use(S('granite', this.t('#3a3b3c'), 'granite-polished', { rough: -0.3, glow: 0.1 }));
    if (!P.near) { moulding(P.g, f, s0, s1, FASCIA, prof); return; }
    // the curve is shaded facet by facet so it keeps its roundness at dusk
    for (let i = 0; i + 1 < prof.length; i++) {
      const [o0, y0] = prof[i], [o1, y1] = prof[i + 1], q = (i - 0.5) / n;
      P.g.color(this.t(shadeHex('#5a5c5e', 0.45 + 1.5 * Math.exp(-(((q - 0.68) / 0.18) ** 2)))));
      P.quad(f, [s0, FASCIA + y0, o0], [s1, FASCIA + y0, o0], [s1, FASCIA + y1, o1], [s0, FASCIA + y1, o1]);
    }
    P.g.color(this.t('#2e2f30'));
    for (let i = 1; i + 1 < prof.length; i++) {
      const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
      P.tri(f, [s0, FASCIA, -0.1], [s0, FASCIA + y0, o0], [s0, FASCIA + y1, o1]);
      P.tri(f, [s1, FASCIA, -0.1], [s1, FASCIA + y1, o1], [s1, FASCIA + y0, o0]);
    }
  }
  /** Teal glazing, the off-white panel band with its thin metal line and the recessed slot above. */
  upper(s0 = 0, s1 = this.L, ends = 0) {
    const { P, f } = this;
    this.glass(this.G.teal, s0, FASCIA, s1, WHITE0, -0.1, 1.3, 1, 0.8);
    this.white(); P.box(f, s0, WHITE0, -0.5, s1, WHITE1, 0.15, TH | ends);
    P.use(pale); P.trim(f, s0, WHITE0 + 0.65, 0.15, s1, WHITE0 + 0.75, 0.22, TH);
    if (P.near) {
      P.use(S('paint', this.t(shadeHex(WHITE, 0.8)), 'paint', { glow: V.glow }));
      const n = Math.max(1, Math.round((s1 - s0) / 1.5));
      for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; P.rect(f, x, WHITE0, x + 0.03, WHITE1, 0.16); }
      P.rect(f, s0, WHITE0 + 1.4, s1, WHITE0 + 1.43, 0.16);
      // slim mullions and one transom across the glazing under the band
      P.use(S('paint', this.t('#5a6e78'), 'paint', { glow: V.glow }));
      const m = Math.max(1, Math.round((s1 - s0) / 1.3));
      for (let i = 1; i < m; i++) { const x = s0 + ((s1 - s0) * i) / m; P.trim(f, x - 0.03, NOSE, -0.1, x + 0.03, WHITE0, -0.04, TV); }
      P.trim(f, s0, WHITE0 - 0.55, -0.1, s1, WHITE0 - 0.5, -0.04, TH);
    }
    this.glass(this.G.teal, s0, WHITE1, s1, DECK, -0.35, 1.3, 0.8, 0.6);
    this.white(); P.ceil(f, s0, -0.35, s1, 0.1, DECK); P.floor(f, s0, -0.35, s1, 0.1, WHITE1);
  }
  /** Glazed shopfront set back between piers. */
  shop(s0: number, s1: number, room: RoomId, seed: number, depth = V.bay, k = 1) {
    const { P, f } = this, d = -depth;
    P.use(S('paint', '#9a9286', 'paint', { glow: V.fill })); P.ceil(f, s0, d, s1, 0, SHOP, 0.7, 0.85);
    // light off the glazing on the reveals
    P.use(S('granite', '#8c847a', 'granite', { glow: V.fill * 0.6 * k }));
    P.quad(f, [s0 + 0.01, PLINTH, 0], [s0 + 0.01, PLINTH, d], [s0 + 0.01, BAND, d], [s0 + 0.01, BAND, 0], [0.8, 1, 1, 0.8]);
    P.quad(f, [s1 - 0.01, PLINTH, d], [s1 - 0.01, PLINTH, 0], [s1 - 0.01, BAND, 0], [s1 - 0.01, BAND, d], [1, 0.8, 0.8, 1]);
    P.room(f, room, s0, 0.1, s1, HEAD, d, seed, { grade: grade(k), warm: 0.7, reflect: 0.8 });
    P.frame(f, s0, 0.1, s1, HEAD, d, '#3a3e40', 1.8);
    this.black(); P.box(f, s0, HEAD, d, s1, SHOP, d + 0.15, TH);
    if (P.near) P.lamps(f, s0 + 0.4, s1 - 0.4, d * 0.5, SHOP, 2.4, '#ffe0b8', V.lamp);
    P.spill(f, (s0 + s1) / 2, 3.2, d + 1.2, '#ffc890', V.spill * k, 9);
  }
  /** Full-height teal curtain wall over a black plinth. */
  curtain(s0 = 0, s1 = this.L) {
    const { P, f } = this;
    this.black(); P.box(f, s0, -1, -0.3, s1, PLINTH, 0.02, TV | F_TOP);
    this.glass(this.G.teal, s0, PLINTH, s1, WHITE0, -0.06, 1.3);
    this.black();
    for (const [y, t] of [[BAND + 0.3, 0.35], [FASCIA + 0.2, 0.4]]) P.trim(f, s0, y, -0.06, s1, y + t, 0.02, TH);
  }
}

/** `upper` draws the car park and tower in place of this file's own. */
export function buildRobinson80(ctx: BuildCtx, part: Part, upper?: (P: Pen, f: Frame) => void) {
  const P = new Pen(ctx, part, 0.2), g = P.g, f = frontage(P.y);
  const base = { mat: 'metal' as const, wall: '#2a3438', trim: '#2a3438', frame: '#2c3640', frameW: 0.7, recess: 0.05, interior: 'office' as const, emit: 0.6, warm: 0.45, blinds: 0.05, wobble: 0.25, grime: 0.4, wear: 0.1, panelVar: 0.3, seed: 80 };
  const full = { ...base, pattern: 'mullion' as const, win: [0.98, 0.97] as [number, number], sill: 0.015, glassSpandrel: true, frit: 0 };
  const rib = (lit: number, dim: number) => P.spec({ ...base, pattern: 'ribbon', wall: CLAD, trim: CLAD, scan: 'panel', ...glazing('#345c8c', V.f0, true), frame: '#4a5664', bay: 2.6, floor: FLOOR, win: [0.99, 0.5], sill: 0.5, recess: 0.08, split: [2, 1], lit, duskDim: dim, neighbours: 0.6 });
  const cur = (lit: number, dim: number) => P.spec({ ...full, ...glazing('#345c8c', V.f0, true), frame: '#4a5664', frameW: 0.6, bay: 1.2, floor: FLOOR, win: [0.97, 0.8], sill: 0.1, split: [1, 1], lit, duskDim: dim, neighbours: 0.6 });
  const G: Glass = {
    teal: P.spec({ ...full, ...glazing('#245c84', V.f0, true), frame: '#3a4650', bay: 1.3, floor: 2.2, lit: 0, duskDim: V.dim, neighbours: 0.6 }),
    park: P.spec({ ...full, ...glazing('#345c8c', V.f0, true), bay: 1.2, floor: PARK, win: [0.97, 0.97], lit: 0, duskDim: V.dim, neighbours: 0.7 }),
    ribbon: rib(0.2, 0.1), low: rib(0, V.dim), curtain: cur(0.2, 0.1), lowC: cur(0, V.dim),
    notch: P.spec({ ...full, ...glazing('#2e4a66', 0.16, true), bay: 1.2, floor: FLOOR, lit: 0, duskDim: 0.6 }),
  };
  const face = (a: Vec2, b: Vec2) => {
    const w = P.sub(f, a, b), to = -(w.nx * f.tx + w.nz * f.tz);
    return new Face(P, w, G, to > 0.05 ? 1 - (1 - V.shade) * to : 1);
  };
  const P0 = C - HALF, P1 = C + HALF, K1 = 6, K0 = END - K1;
  const outline: Vec2[] = [[A0, 0], [L0, REC], [P0, REC], [P0, FRONT], [P1, FRONT], [P1, REC], [K0, REC], [END, REC - K1], [END, REAR + 3], [END - 3, REAR], [A0, REAR]];
  const ring = (pts: Vec2[]) => orient(pts.map(([s, d]) => plan2(f, s, d)));
  P.use(roof); g.cap(ring(outline), P.y + DECK);

  if (P.far) {
    P.use(S('granite', GREY, 'granite')); P.fold(f, [...outline, outline[0]], -3, WHITE0);
    P.use(S('paint', WHITE, 'panel')); P.fold(f, [...outline.slice(0, 3), ...outline.slice(5, 9)], WHITE0, DECK, 1, 1);
    P.use(S('granite', GREY, 'granite')); P.fold(f, [outline[2], outline[3], outline[4], outline[5]], WHITE0, DECK); P.fold(f, [outline[8], outline[9], outline[10], outline[0]], WHITE0, DECK);
    if (upper) upper(P, f); else tower(P, f, G, ring);
    return;
  }

  // forecourt paving in front of the recessed wings, just under the street's footway
  P.use(S('paving', '#8a8882', 'paving'));
  P.floor(f, A0 - 0.3, REC - V.bay - 0.2, P0, 0.3, 0.12, 0.75, 1);
  P.floor(f, P1, REC - V.bay - 0.2, END, -0.6, 0.12, 0.75, 1);
  P.floor(f, K0, REAR + 3, END + 1, REC - V.bay - 0.2, 0.12, 0.8, 1);
  P.use(S('granite', '#4a4a48', 'granite')); P.rect(f, A0, -3, P0, 0.12, 0.3); P.rect(f, P1, -3, END + 1, 0.12, -0.6);

  const ch = face([A0, 0], [L0, REC]);
  ch.curtain(); ch.upper();

  bays(face([L0, REC], [P0, REC]), ['cafe-roastery', 'lobby-concierge'], [0.9, 1], 180);
  portal(P, G, face);
  const r = face([P1, REC], [R1, REC]);
  bays(r, ['lobby-gates', 'lobby-concierge'], [0.8, 1.1], 190);
  P.letters(r.f, r.L * 0.75 + 0.6, (SHOP + FASCIA) / 2, 3.6, 1.05, 0.16, '80RR', '#c8963c', 'bold', V.sign);

  // glazed corner and the Boon Tat Street side
  const c0 = face([R1, REC], [K0, REC]), c1 = face([K0, REC], [END, REC - K1]), c2 = face([END, REC - K1], [END, REAR + 3]);
  for (const c of [c0, c1]) { c.curtain(); c.upper(); }
  c2.curtain(0, 4); c2.pier(4, 5.4, -1.2); c2.shop(5.4, c2.L - 1.4, 'lobby-concierge', 199, 1.2, 0.8); c2.pier(c2.L - 1.4, c2.L, -1.2);
  c2.fascia(4, c2.L, -1.2); c2.upper();
  P.use(S('paving', '#7e7c78', 'paving')); P.floor(c2.f, 5.4, -1.2, c2.L, 0, 0.1);

  rear(P, f, outline.slice(8), OFF0);
  if (upper) upper(P, f); else tower(P, f, G, ring);
}

/** Two shop bays either side of a pier split by a glazed slot. */
function bays(F: Face, rooms: RoomId[], k: number[], seed: number) {
  const L = F.L, m = L / 2, d = -V.bay, e = 1.0, q = 1.8, h = 0.7;
  F.pier(0, e, d); F.pier(m - q, m - h, d); F.slot(m - h, m + h); F.pier(m + h, m + q, d); F.pier(L - e, L, d);
  F.shop(e, m - q, rooms[0], seed, V.bay, k[0]); F.shop(m + q, L - e, rooms[1], seed + 3, V.bay, k[1]);
  F.fascia(0, m - h, d); F.fascia(m + h, L, d);
  F.black(); F.P.ceil(F.f, m - h, d, m + h, -0.14, SHOP);
  F.upper();
}

/** Banded granite portal over the drive-in. */
function portal(P: Pen, G: Glass, face: (a: Vec2, b: Vec2) => Face) {
  const g = P.g, F = face([C - HALF, FRONT], [C + HALF, FRONT]), w = F.f, L = w.len;
  const DOOR = 4.1, TOPF = 5.9, CAP0 = 7.9, CAP1 = 9.7, o0 = 1.5, o1 = 3.3, o2 = 4.3, back = -V.drive, leg = REC - FRONT - V.bay;
  const legs: [number, number][] = [[0, o0], [o1, o2], [L - o2, L - o1], [L - o0, L]];
  for (const [a, b] of legs) {
    F.black(); P.box(w, a, -1, leg, b, PLINTH, 0, TV, 0.04);
    F.grey(); P.box(w, a, PLINTH, leg, b, BAND, 0, TV, 0.04);
    F.black(); P.box(w, a, BAND, leg, b, DOOR, 0, TV, 0.04);
    F.grey(); P.box(w, a, DOOR, leg, b, TOPF, 0, TV, 0.04);
    F.black(); P.box(w, a, TOPF, leg, b, TOPF + 0.6, 0, TV, 0.04);
    F.joints(a, PLINTH, b, BAND, 0, 0.75); F.joints(a, DOOR, b, TOPF, 0, 0.75, 0.9);
    if (a === 0 || b === L) { F.grey(); P.box(w, a, TOPF + 0.6, leg, b, CAP0, 0, TV, 0.04); F.joints(a, TOPF + 0.6, b, CAP0, 0, 0.75, 1.4); }
  }
  for (const [a, b] of [[o0, o1], [L - o1, L - o0]]) {
    F.black(); P.box(w, a, -1, -0.4, b, PLINTH, -0.08, TV);
    F.glass(G.teal, a, PLINTH, b, TOPF + 0.6, -0.18, 2);
    F.black(); P.trim(w, a, BAND, -0.18, b, DOOR, -0.1, TH); P.trim(w, a, TOPF, -0.18, b, TOPF + 0.6, -0.1, TH);
  }
  // name band
  F.grey(); P.box(w, o2, DOOR, -0.8, L - o2, TOPF, 0.06, TH, 0.04);
  F.joints(o2, DOOR, L - o2, TOPF, 0.06, 1.2, 0.9);
  F.black(); P.box(w, o2, TOPF, -0.8, L - o2, TOPF + 0.6, 0, TH);
  P.letters(w, L / 2, (DOOR + TOPF) / 2, L - 2 * o2 - 0.8, 1.05, 0.12, '80 ROBINSON ROAD', '#c4c2bc', 'sans', V.sign);
  // recessed glazing under the heavy cap
  F.glass(G.teal, o0, TOPF + 0.6, L - o0, CAP0, -0.5, 1.3, 0.9, 0.6);
  F.grey(); P.box(w, 0, CAP0, leg, L, CAP1, 0.12, BOX, 0.04);
  F.black(); P.box(w, 0, CAP1, leg, L, DECK, 0.04, TV);
  P.use(pale); P.trim(w, 0, DECK - 0.08, -0.4, L, DECK + 0.06, 0.1, TH);
  F.joints(0, CAP0, L, CAP1, 0.12, 1.25, 0.9);
  // returns: the same courses carried back to the wings, with a glazed slot in each
  for (const R of [face([C - HALF, REC], [C - HALF, FRONT]), face([C + HALF, FRONT], [C + HALF, REC])]) {
    const m = R.L / 2, e = 0.02, n = R.L;
    const rows: [number, number, boolean][] = [[-1, PLINTH, true], [PLINTH, BAND, false], [BAND, DOOR, true], [DOOR, TOPF, false], [TOPF, TOPF + 0.6, true], [TOPF + 0.6, CAP0, false]];
    for (const [y0, y1, dk] of rows) { if (dk) R.black(); else R.grey(); P.rect(R.f, 0, y0, n, y1, e, 0.9, 0.9); if (!dk) R.joints(0, y0, n, y1, e, 1.0, 0.9); }
    R.glass(G.teal, m - 0.6, PLINTH, m + 0.6, TOPF, e + 0.02, 1.2);
    R.black(); P.trim(R.f, m - 0.6, BAND, 0, m + 0.6, DOOR, e + 0.06, TH);
    R.grey(); P.trim(R.f, 0, CAP0, 0, n, CAP1, 0.12, TH);
    R.black(); P.rect(R.f, 0, CAP1, n, DECK, 0.06);
  }

  // drive-in
  const a = o2, b = L - o2, mid = L / 2, fill = V.fill;
  P.use(S('granite', '#7a7874', 'granite', { glow: fill * 0.5 })); P.floor(w, a, back, b, 0.7, 0.13, 0.6, 1);
  P.use(S('granite', '#4a4a48', 'granite-polished', { glow: fill * 0.4 })); P.floor(w, a + 1.2, back, a + 1.6, 0, 0.14); P.floor(w, b - 1.6, back, b - 1.2, 0, 0.14);
  P.use(S('paint', '#a09a90', 'paint', { glow: fill })); P.ceil(w, a, back, b, -0.6, DOOR, 0.6, 0.85);
  const far = P.sub(w, [b, back], [b, leg + 0.01]), near = P.sub(w, [a, leg + 0.01], [a, back]);
  for (const s of [far, near]) {
    const n = s.len;
    P.use(S('granite', '#3a3c40', 'granite-polished', { rough: -0.3, glow: fill * 0.6 }));
    grad(g, s, 0, 0, n, DOOR, 0, '#34363a', '#4a4c50', 0, 0.8, 0.7);
    P.use(S('granite', '#7a7a7a', 'granite', { glow: fill * 0.6 })); P.rect(s, 0, PLINTH, n, BAND - 0.3, 0.02, 0.85, 0.8);
    // pale bulkhead along the soffit
    P.use(S('paint', '#b0aa9e', 'paint', { glow: fill * V.side })); P.trim(s, 0, 3.2, 0, n, DOOR, 0.5, TH);
    // the lobby opens off the side of the drive
    const [u0, u1] = s === far ? [0.8, Math.min(n - 1, 6.4)] : [Math.max(1, n - 6.4), n - 0.8];
    P.room(s, 'lobby-concierge', u0, 0.13, u1, 3.0, 0.04, s === far ? 186 : 187, { grade: grade(V.side), warm: 0.7, reflect: 0.6 });
    P.frame(s, u0, 0.13, u1, 3.0, 0.04, '#3a3c3e', 1.8);
    P.use(S('granite', '#3a3c40', 'granite-polished', { glow: fill * 0.6 }));
    const x = s === far ? u1 + 0.3 : u0 - 1.2;
    if (x > 0.2 && x + 0.9 < n) P.box(s, x, 0, 0, x + 0.9, 3.2, 0.3, TV);
  }
  // lobby doors at the end
  P.use(S('granite', '#3a3c40', 'granite-polished', { glow: fill * 0.6 })); P.rect(w, a, 0, b, DOOR, back - 0.03, 0.7, 0.6);
  P.room(w, 'lobby-gates', mid - 3.4, 0.13, mid + 3.4, 3.2, back, 185, { grade: grade(1.4), warm: 0.7, reflect: 0.5 });
  P.frame(w, mid - 3.4, 0.13, mid + 3.4, 3.2, back, '#3a3a3a', 1.7);
  g.light('#ff5a40', 0.8); P.rect(w, mid - 1.4, 3.5, mid + 1.4, 3.62, back + 0.02);
  if (P.near) for (let d = -2.2; d > back + 1; d -= 3.2) P.lamps(w, a + 1, b - 1, d, DOOR, 3.4, '#ffe0b8', V.lamp);
  P.spill(w, mid, 3.4, back + 3, '#ffd0a0', V.spill * 1.3, 11);
  P.spill(w, mid, 3.4, -3, '#ffd8b0', V.spill * 0.7, 9);
}

/** Rear lane wall of grey granite with dark bands and the car park mouth. */
function rear(P: Pen, f: Frame, pts: Vec2[], top: number) {
  const lite = S('granite', '#8e8c88', 'granite'), dark = S('granite', '#5a5c5e', 'granite');
  for (let i = 0; i + 1 < pts.length; i++) {
    const w = P.sub(f, pts[i], pts[i + 1]);
    for (let y = -3, j = 0; y < top; j++) {
      const y1 = Math.min(top, j === 0 ? 2.4 : y + (j % 2 ? 1.3 : 2.7));
      P.use(j % 2 ? dark : lite); P.rect(w, 0, y, w.len, y1, 0, j ? 1 : 0.7, 1); y = y1;
    }
    if (w.len < 30) continue;
    P.use(S('concrete', '#1c1c1c')); P.rect(w, 20, 0, 27, 3.4, 0.04);
    P.use(steel); P.trim(w, 19.7, 3.4, 0, 27.3, 4.1, 0.3, BOX);
    P.text(w, 23.5, 3.75, 4, 0.45, 0.33, 'CAR PARK', '#e8e0d0');
    P.louvre(w, O(40, 2.6, 46, 5), 0.2, 0.1, '#3a3c3e');
    P.use(S('shutter', '#7e7c78')); P.rect(w, 8, 0, 12, 3.6, 0.04);
  }
}

type Kind = 'rib' | 'glass' | 'notch' | 'blank' | 'rear';

function tower(P: Pen, f: Frame, G: Glass, ring: (p: Vec2[]) => Vec2[]) {
  const g = P.g, TOP = ROBINSON80_TOP, hc = 8.4, hn = 9.6, hf = 16.8, hs = 29, dc = FRONT - 0.8, df = dc - 2.2, ds = df - (hs - hf), dr = REAR + 0.3;
  const X = (s: number, d: number): Vec2 => [C + s, d];
  const pts: Vec2[] = [X(-hs + 2.8, dr), X(-hs, dr + 2.8), X(-hs, ds), X(-hf, df), X(-hn, df), X(-hc - 0.6, df - 0.8), X(-hc, df), X(-hc, dc), X(hc, dc), X(hc, df), X(hc + 0.6, df - 0.8), X(hn, df), X(hf, df), X(hs, ds), X(hs, dr + 2.8), X(hs - 2.8, dr)];
  const kinds: Kind[] = ['rib', 'blank', 'rib', 'rib', 'notch', 'notch', 'glass', 'glass', 'glass', 'notch', 'notch', 'rib', 'rib', 'blank', 'rib', 'rear'];
  const LOW = OFF0 + 3 * FLOOR;
  const clad = (k: number) => P.use(S('paint', shadeHex(CLAD, k), 'panel', { glow: V.glow * 0.6 }));

  // car park block running on from the wing into the tower's chamfer
  const bd = REC - 1.2, be = C - hf - (df - bd);
  const block: Vec2[] = [[A0, bd], [be, bd], [C - hs, ds], [C - hs, dr + 2.8], [C - hs + 2.8, dr], [A0, dr]];
  P.use(roof); g.cap(ring(block), P.y + OFF0); g.cap(ring(pts), P.y + TOP);
  const bw = P.sub(f, block[0], block[1]);
  carpark(P, bw, G, 1, false);
  const sw = P.sub(f, block[5], block[0]);
  clad(V.shade); P.rect(sw, 0, 19.5, sw.len, OFF0);
  // cladding over the neighbour's party wall where the block stands back from it
  const jw = P.sub(f, [A0 + 0.15, -0.4], [A0 + 0.15, bd]);
  clad(0.95); P.rect(jw, 0, DECK, jw.len, 20.6);
  if (!P.far) { clad(1); P.trim(bw, 0, OFF0 - 0.2, -0.3, bw.len, OFF0 + 0.9, 0.12, TH); }

  for (let i = 0; i < pts.length; i++) {
    const w = P.sub(f, pts[i], pts[(i + 1) % pts.length]), L = w.len, kind = kinds[i];
    const to = -(w.nx * f.tx + w.nz * f.tz), k = to > 0.05 ? 1 - (1 - V.shade) * to * 0.8 : 1;
    if (kind === 'rear') {
      if (P.far) { g.facadeRect(w, G.ribbon, 2.6, 0, DECK, L, TOP, 0, OFF0); continue; }
      const c0 = L * 0.22, c1 = L * 0.78;
      for (const [a, b] of [[0, c0], [c1, L]]) g.facadeRect(w, G.ribbon, 2.6, a, OFF0, b, TOP, 0, OFF0);
      clad(0.9); P.rect(w, c0, OFF0, c1, TOP);
      P.use(S('paint', '#3a4046')); for (const x of [0.35, 0.5, 0.65]) P.rect(w, L * x - 0.6, OFF0 + 1, L * x + 0.6, TOP - 2, 0.04);
      continue;
    }
    if (kind === 'blank') {
      clad(k); P.rect(w, 0, DECK, L, TOP, 0, 0.9, 1);
      if (!P.far) { g.facadeRect(w, G.notch, 1.2, L * 0.62, OFF0, L * 0.62 + 1.3, TOP - 1.5, 0.03, OFF0); }
      if (P.near) { P.use(S('paint', shadeHex(CLAD, k * 0.8))); for (let y = DECK + 1.5; y < TOP; y += 1.875) P.rect(w, 0, y, L, y + 0.04, 0.015); }
      continue;
    }
    if (kind === 'notch') { g.facadeRect(w, G.notch, 1.2, 0, DECK, L, TOP, 0, OFF0, 0.7, 0.8); continue; }
    if (kind === 'glass') {
      carpark(P, w, G, k, true);
      if (P.far) g.facadeRect(w, G.curtain, 1.2, 0, OFF0, L, TOP + FLOOR, 0, OFF0);
      else { g.facadeRect(w, G.lowC, 1.2, 0, OFF0, L, LOW, 0, OFF0); g.facadeRect(w, G.curtain, 1.2, 0, LOW, L, TOP + FLOOR, 0, OFF0); }
      continue;
    }
    carpark(P, w, G, k, false);
    if (P.far) { g.facadeRect(w, G.ribbon, 2.6, 0, OFF0, L, TOP, 0, OFF0); continue; }
    g.facadeRect(w, G.low, 2.6, 0, OFF0, L, LOW, 0, OFF0); g.facadeRect(w, G.ribbon, 2.6, 0, LOW, L, TOP, 0, OFF0);
    // spandrels standing just proud of the glass on the floors seen from the road
    clad(k);
    for (let j = 0; j < (P.near ? 6 : 3); j++) { const y = OFF0 + j * FLOOR; P.trim(w, 0, y, 0, L, y + FLOOR / 2, 0.1, TH); }
    P.trim(w, 0, TOP - 0.1, -0.3, L, TOP + 1.1, 0.08, TH);
  }
  // the glass centre rises a storey over the roof
  const crown: Vec2[] = [X(-hc, df - 6), X(-hc, dc), X(hc, dc), X(hc, df - 6)];
  for (const [a, b] of [[crown[0], X(-hc, df)], [X(hc, df), crown[3]], [crown[3], crown[0]]] as [Vec2, Vec2][]) {
    const w = P.sub(f, a, b); g.facadeRect(w, G.curtain, 1.2, 0, TOP, w.len, TOP + FLOOR, 0, OFF0);
  }
  P.use(roof); g.cap(ring(crown), P.y + TOP + FLOOR);
  if (!P.far) { P.use(S('louvre', '#8a8c8c', 'louvre')); g.prism(ringIn(f, C - 12, dr + 1, C + 12, dr + 7), P.y + TOP, P.y + TOP + 4.5); }
}

/** Six car park floors: louvres under a strip of glass, capped by a white band or, on the centre, more glass. */
function carpark(P: Pen, w: Frame, G: Glass, k: number, centre: boolean) {
  const g = P.g, L = w.len, lou = shadeHex('#6e7272', k);
  if (P.far) { g.facadeRect(w, centre ? G.curtain : G.ribbon, centre ? 1.2 : 2.6, 0, DECK, L, OFF0, 0, OFF0); return; }
  g.facadeRect(w, G.park, 1.2, 0, DECK, L, OFF0, -0.12, DECK, 0.9, 0.9);
  for (let i = 0; i < PARKS; i++) {
    const y = DECK + i * PARK, l0 = centre ? y + 1.9 : y + 0.9, l1 = l0 + 1.05;
    if (!centre) { P.use(S('paint', shadeHex(CLAD, k), 'panel', { glow: V.glow * 0.6 })); P.trim(w, 0, y, -0.12, L, l0, 0.1, TH); }
    P.use(S('louvre', lou, 'louvre')); P.trim(w, 0, l0, -0.12, L, l1, -0.02, TH, 0.6);
    if (P.near && i < 4) {
      P.use(S('paint', shadeHex('#8e9290', k)));
      for (let h = l0 + 0.12; h < l1 - 0.05; h += 0.21) P.trim(w, 0, h, -0.02, L, h + 0.05, 0.04, F_FRONT | F_BOTTOM);
    }
  }
  if (centre) { P.use(pale); P.trim(w, 0, OFF0 - 0.1, -0.12, L, OFF0 + 0.1, 0.08, TH); }
}
