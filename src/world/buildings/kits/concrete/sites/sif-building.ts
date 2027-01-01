// SIF Building, 96 Robinson Road. The real 17-storey tower straddles the joint between two mapped blocks:
// it takes the south-west 12 m of w172270415 and the north-east 12 m of w172024967. The rest of the first
// block is the banded wing of 80 Robinson Road and the rest of the second is part of 108 Robinson Road, which
// continues over most of w172024972. The real 6 m Erh Building takes the south-west end of that block.
// Both stand flush with SIF's recessed entrance bay. 112 Robinson keeps its mapped line, which street trees
// occupy, so the remaining step is finished as a return of the Erh Building.
import type { FacadeSpec } from '../../../core/facade';
import { shadeHex } from '../../../core/geom';
import type { BuildCtx } from '../../../core/kit';
import { F_FRONT, F_LEFT, F_RIGHT, F_TOP, frameBetween, frameOf, subFrame } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Part, Vec2 } from '../../../core/types';
import type { RoomId } from '../../../rooms/catalog';
import { WIDE } from '../../../text/measure';
import { glazing } from '../character';
import { BOX, O, POST, Pen, S, TH, TV, noise, plan2, ringIn } from './pen';
import type { Grade } from './pen';
import { facetV, pier } from './relief';
import { PARK_FLOOR, R80, carPark, cladding, parkSpec } from './robinson-80-park';

/** Seventeen storeys: a two-storey colonnade under fifteen office floors. */
export const SIF_TOP = 61.6;
const SOFFIT = 7.6, FLOOR = 3.6, BAND = 10.4, IN = -3.4, DEP = -27.6;
// s runs north-east along Robinson Road from the joint between the two mapped blocks.
/** The wing of 80 Robinson Road rises level with that tower's car park. */
export const WING_TOP = 28.3;
const S0 = -12.1, S1 = 12.1, BOX0 = -6.2, WING = WING_TOP, NEXT = 47, DOOR = 3.6;
// 108 Robinson Road stops two floors short of the roof for an open terrace
const TERRACE = 3.5 + 11 * 3.6, TERRACE_IN = -3.2;
// Erh Building, the seam between the two blocks 108 Robinson spans, the shared front line and the line of 112 Robinson
const E0 = -35.5, E1 = -29.5, SEAM = -19.55, LINE = IN, BACKD = DEP - LINE, STEP112 = -7.3 - LINE;
const frontage = (y: number) => frameBetween([-425.5, 374.01], [-408.7, 346.5], y);
const LOW = SOFFIT + 4 * FLOOR;
const pale = S('metal', '#b4b8b6', 'aluminium');
const bar = S('paint', '#8e9a9c', 'paint', { glow: 0.06 });
// glass of the SIF box and of 108 Robinson, and the light on the low floors
const TUNE = { glass: '#3a6668', f0: 0.22, dim: 0.4, frame: '#84989a', grid: 3, lowLit: 0.1, g108: '#3e666a', f108: 0.28, d108: 0.25, lit108: 0.22, fin: '#948a7e', finW: 0.12 };
const granite = S('granite', '#8e8c88', 'granite');
const slate = S('granite', '#5a5c5e', 'granite');
const roof = S('concrete', '#7a7a78', 'concrete');
const WARM: Grade = { tint: '#ffb048', day: 6.5, night: 0.36 };

/** The slice of the shared frontage that one mapped block draws. */
class Slice {
  constructor(public P: Pen, public f: Frame, public a: number, public b: number) {}
  clip(s0: number, s1: number): [number, number] | null { const x = Math.max(s0, this.a), y = Math.min(s1, this.b); return y - x > 0.01 ? [x, y] : null; }
  has(s: number) { return s >= this.a && s < this.b; }
  rect(s0: number, h0: number, s1: number, h1: number, d = 0, lo = 1, hi = lo) { const c = this.clip(s0, s1); if (c) this.P.rect(this.f, c[0], h0, c[1], h1, d, lo, hi); }
  box(s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, faces = BOX) {
    const c = this.clip(s0, s1); if (!c) return;
    this.P.trim(this.f, c[0], h0, d0, c[1], h1, d1, faces & ~(c[0] > s0 ? F_LEFT : 0) & ~(c[1] < s1 ? F_RIGHT : 0));
  }
  floor(s0: number, d0: number, s1: number, d1: number, h: number) { const c = this.clip(s0, s1); if (c) this.P.floor(this.f, c[0], d0, c[1], d1, h); }
  ceil(s0: number, d0: number, s1: number, d1: number, h: number) { const c = this.clip(s0, s1); if (c) this.P.ceil(this.f, c[0], d0, c[1], d1, h); }
  /** Curtain wall whose bays stay in step across the seam. */
  glass(slot: number, s0: number, h0: number, s1: number, h1: number, d: number, base = SOFFIT, lo = 1, hi = 1) {
    const c = this.clip(s0, s1); if (!c) return;
    this.P.g.facade(slot); this.P.g.rect(this.f, c[0], h0, c[1], h1, d, [-s0, -base], lo, hi);
  }
}

export function buildSifBuilding(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.2), g = P.g, north = part.id === 'w172270415';
  const f = frontage(P.y), F = subFrame(f, 0, 0, LINE);
  if (part.id === 'w172024972') {
    erh(P, subFrame(F, E0, 0, 0, E1 - E0));
    robinson108(new Slice(P, F, E1, SEAM));
    return;
  }
  const along = (q: Vec2) => (q[0] - f.x) * f.tx + (q[1] - f.z) * f.tz;
  const ss = part.poly.map(along), lo = north ? 0 : Math.min(...ss), hi = north ? Math.max(...ss) : 0;
  const C = new Slice(P, f, lo, hi);
  tower(C);
  if (north) wing(P, subFrame(f, S1, 0, 0, hi - S1), f, hi);
  else robinson108(new Slice(P, F, SEAM, S0));
  // outer party walls
  if (north) for (const e of part.edges) {
    if (e.i === 0 || e.i === 1 || e.i === 4) continue;
    const w = frameOf(e, P.y);
    P.use(granite); P.rect(w, 0, -3, w.len, WING);
  }
  P.use(roof);
  const c = C.clip(S0, S1)!;
  if (north || P.far) g.cap(ringIn(f, c[0], DEP, c[1], 0), P.y + SIF_TOP);
  else { g.cap(ringIn(f, S0, DEP, BOX0, IN), P.y + SIF_TOP); g.cap(ringIn(f, BOX0, DEP, c[1], 0), P.y + SIF_TOP); }
  if (P.far) return;
  P.use(pale);
  C.box(S0, SIF_TOP, -0.3, S1, SIF_TOP + 1.1, 0.05, TH); C.box(S0, SIF_TOP, DEP, S1, SIF_TOP + 1.1, DEP + 0.3, TH);
  P.use(S('louvre', '#8a8c8c', 'louvre')); C.box(-6, SIF_TOP, -22, 6, SIF_TOP + 3.5, -10, BOX);
}

const curtain = (P: Pen, glass = TUNE.glass, f0 = TUNE.f0, frame = TUNE.frame, neighbours = 0.5, duskDim = TUNE.dim, lit = 0.25, rows = TUNE.grid) => P.spec({ pattern: 'mullion', mat: 'metal', wall: '#2e3e3e', trim: frame, ...glazing(glass, f0, true), frame, frameW: 0.7, bay: 1.5, floor: FLOOR, win: [0.97, 0.94], sill: 0.03, recess: 0.05, split: [1, rows], glassSpandrel: true, frit: 0, blinds: 0.1, interior: 'office', lit, emit: 0.55, warm: 0.5, zone: 3, floorRun: 1, cluster: 0.5, neighbours, duskDim, wobble: 0.25, grime: 0.4, wear: 0.1, panelVar: 0.25, seed: 96 });

const SHOPS: RoomId[] = ['cafe-chain', 'lobby-cream', 'bakery'];

function tower(C: Slice) {
  const { P, f } = C, g = P.g, T = TUNE, slot = curtain(P), inner = curtain(P, T.glass, T.f0 * 0.8, '#4e5c60', 0.6, T.dim + 0.1, 0.22, 2);
  // the floors seen from the road keep few offices lit, so no stray lit ceiling reads as glare
  const low = curtain(P, T.glass, T.f0, T.frame, 0.5, T.dim + 0.05, T.lowLit), side = curtain(P, T.glass, T.f0 * 0.7, T.frame, 0.5, T.dim + 0.2, 0);
  const lowIn = curtain(P, T.glass, T.f0 * 0.8, '#4e5c60', 0.6, T.dim + 0.15, 0, 2);
  // projecting glass box over the colonnade
  if (P.far) { C.glass(slot, BOX0, SOFFIT, S1, SIF_TOP, 0); C.glass(inner, S0, SOFFIT, BOX0, SIF_TOP, 0, DOOR); }
  else {
    C.glass(low, BOX0, SOFFIT, S1, LOW, 0, BAND); C.glass(slot, BOX0, LOW, S1, SIF_TOP, 0, BAND);
    C.glass(lowIn, S0, SOFFIT, BOX0, SOFFIT + 3 * FLOOR, IN, DOOR); C.glass(inner, S0, SOFFIT + 3 * FLOOR, BOX0, SIF_TOP, IN, DOOR);
    // warm light of the double-height lobby over the entrance
    if (C.has(S0)) P.room(f, 'lobby-sandstone', S0, DOOR, BOX0, SOFFIT, IN, 98, { grade: { tint: '#ffb060', day: 2.2, night: 0.13 }, warm: 0.9, reflect: 0.5 });
  }
  // flanks and rear
  const flank = (s: number, h0: number, right: boolean) => {
    const w = right ? P.sub(f, [s, 0], [s, DEP]) : P.sub(f, [s, DEP], [s, 0]);
    g.facadeRect(w, slot, 1.5, 0, h0, w.len, SIF_TOP, 0, SOFFIT);
    if (P.near) { P.use(pale); P.trim(w, right ? 0 : w.len - 0.3, h0, 0, right ? 0.3 : w.len, SIF_TOP, 0.1, TV); }
  };
  if (C.has(S1)) flank(S1, WING - 0.5, true);
  if (C.has(S0)) {
    if (P.far) flank(S0, NEXT - 0.5, false);
    else { const w = P.sub(f, [S0, DEP], [S0, IN]); g.facadeRect(w, slot, 1.5, 0, TERRACE - 0.5, w.len, SIF_TOP, 0, SOFFIT); }
  }
  const c = C.clip(S0, S1)!, back = P.sub(f, [c[1], DEP], [c[0], DEP]);
  g.facadeRect(back, slot, 1.5, 0, 8, back.len, SIF_TOP, 0, SOFFIT);
  P.use(granite); P.rect(back, 0, -3, back.len, 8, 0, 0.7, 1);
  if (P.far) { P.use(slate); C.rect(S0, -3, S1, SOFFIT, -0.05); return; }
  P.use(slate); P.rect(back, 0, 6.4, back.len, 7.6, 0.05);
  P.use(S('shutter', '#8a8a86')); P.rect(back, 3, 0, 8, 4, 0.05);

  // return of the glass box over the entrance bay
  if (C.has(BOX0)) {
    const w = P.sub(f, [BOX0, IN], [BOX0, 0]);
    g.facadeRect(w, side, 1.5, 0, SOFFIT, w.len, LOW, 0, SOFFIT); g.facadeRect(w, slot, 1.5, 0, LOW, w.len, SIF_TOP, 0, SOFFIT);
    if (!P.far) { P.use(pale); P.box(w, 0, SOFFIT - 0.06, -0.3, w.len, SOFFIT + 0.08, 0.1, TH); }
  }
  // pale perimeter frame and the transoms over the name
  P.use(pale);
  C.box(BOX0, SOFFIT - 0.08, -0.3, S1, SOFFIT + 0.12, 0.14, TH);
  C.box(BOX0, SIF_TOP - 0.25, -0.3, S1, SIF_TOP, 0.12, TH);
  C.box(BOX0, SOFFIT, -0.3, BOX0 + 0.18, SIF_TOP, 0.14, TV); C.box(S1 - 0.18, SOFFIT, -0.3, S1, SIF_TOP, 0.14, TV);
  // paired projecting transoms at every floor, stopping short of the corners of the box
  P.use(bar);
  const rows = P.near ? 14 : 6;
  for (let i = 0; i < rows; i++) {
    const y = BAND + i * FLOOR;
    C.box(BOX0 + 1.2, y, 0, S1 - 0.6, y + 0.14, 0.3, TH);
    C.box(BOX0 + 1.2, y + 0.55, 0, S1 - 0.6, y + 0.63, 0.18, TH);
  }
  if (C.has(3)) P.letters(f, (BOX0 + S1) / 2, (SOFFIT + BAND) / 2 + 0.05, S1 - BOX0 - 2.4, 1.35, 0.12, WIDE + 'SIF  BUILDING', '#e8eaea', 'sans', 1.6);

  // colonnade
  P.use(S('paint', '#8e908e', 'panel', { glow: 0.3 })); C.ceil(BOX0, IN, S1, 0, SOFFIT);
  P.use(S('paving', '#8a8680', 'paving')); C.floor(S0, IN - 1.2, S1, 0.1, 0.1);
  P.use(slate); C.rect(S0, -3, S1, 0.1, 0.1);
  if (C.has(S1 - 0.01)) {
    // the shopfront and glazing turn out to the wing
    const w = P.sub(f, [S1, IN], [S1, 0]);
    P.room(w, 'lobby-concierge', 0, DOOR, w.len, SOFFIT, 0, 112, { grade: { tint: '#ffc890', day: 1.2, night: 0.07 }, warm: 0.8, reflect: 0.5 });
    P.frame(w, 0, DOOR, w.len, SOFFIT, 0, '#3a3e40', 1.5);
    P.room(w, 'bakery', 0, 0.1, w.len - 0.5, DOOR - 0.2, 0, 111, { grade: { ...WARM, night: 0.26 }, warm: 0.85 });
    P.frame(w, 0, 0.1, w.len - 0.5, DOOR - 0.2, 0, '#3a3e40', 1.5);
    P.use(slate); P.box(w, 0, DOOR - 0.2, 0, w.len, DOOR, 0.12, TH); P.box(w, w.len - 0.5, -1, 0, w.len, DOOR - 0.2, 0.15, TV);
  }
  const w = (S1 - BOX0) / 3;
  (['lobby-concierge', 'open-loft', 'lobby-gates'] as RoomId[]).forEach((room, i) => {
    const a = BOX0 + i * w;
    if (!C.has(a + w / 2)) return;
    P.room(f, room, a, DOOR, a + w, SOFFIT, IN, 101 + i * 3, { grade: { tint: '#ffc088', day: 1.4, night: 0.08 }, warm: 0.8, reflect: 0.5 });
    P.frame(f, a, DOOR, a + w, SOFFIT, IN, '#3a3e40', 1.5, 2, 0.045);
  });
  SHOPS.forEach((room, i) => {
    const a = BOX0 + i * w, b = a + w;
    for (let k = 0; k < 2; k++) {
      const x0 = a + (k * w) / 2, x1 = x0 + w / 2;
      if (!C.has((x0 + x1) / 2)) continue;
      P.room(f, room, x0, 0.1, x1, DOOR - 0.2, IN, 90 + i * 5 + k, { grade: WARM, warm: 0.85 });
      P.frame(f, x0, 0.1, x1, DOOR - 0.2, IN, '#3a3e40', 1.5);
    }
    if (C.has(a + w / 2)) P.spill(f, a + w / 2, 3.2, -1.6, '#ffc890', 12, 11);
  });
  P.use(slate); C.box(BOX0, DOOR - 0.2, IN, S1, DOOR, IN + 0.12, TH);
  // low planter along the shopfront
  P.use(S('granite', '#a09a90', 'granite')); C.box(BOX0 + 3, 0.1, IN, S1 - 0.4, 0.6, IN + 0.6, BOX);
  for (const s of [BOX0 + 1.6, (BOX0 + S1) / 2 + 0.2, S1 - 1.5]) if (C.has(s)) column(P, f, s, -0.85, 0.5);
  if (P.near) { const q = C.clip(BOX0 + 0.5, S1 - 0.5)!; P.lamps(f, q[0], q[1], -1.8, SOFFIT, 3); }

  // entrance bay set back beside the box
  if (!C.has(S0)) return;
  const d = IN - 1.2;
  P.use(S('plaster', '#b89a78', 'plaster', { glow: 0.4 })); P.ceil(f, S0, d, BOX0, IN, DOOR);
  P.use(S('stone', '#b0a48e', 'limestone'));
  P.quad(f, [S0, 0, IN], [S0, 0, d], [S0, DOOR, d], [S0, DOOR, IN], [0.9, 0.7, 0.7, 0.9]);
  P.quad(f, [BOX0, 0, d], [BOX0, 0, IN], [BOX0, DOOR, IN], [BOX0, DOOR, d]);
  P.box(f, S0, 0.1, d, S0 + 1.3, DOOR, d + 0.3, TV);
  P.room(f, 'lobby-cream', S0 + 1.3, 0.55, BOX0, DOOR, d, 97, { grade: { ...WARM, day: 7, night: 0.3 }, warm: 0.9 });
  P.frame(f, S0 + 1.3, 0.55, BOX0, DOOR, d, '#8a7a64', 1.5);
  P.use(S('granite', '#b4a894', 'granite'));
  for (let i = 0; i < 3; i++) P.trim(f, S0 + 1.3, 0.1, d, BOX0, 0.55 - i * 0.15, d + 0.35 + i * 0.35, BOX);
  P.spill(f, (S0 + BOX0) / 2, 3, d + 1.5, '#ffc080', 14, 11);
  if (P.near) {
    P.use(S('metal', '#3c4446', 'steel-dark'));
    for (let x = S0 + 1.5; x < BOX0; x += 1.5) P.trim(f, x - 0.04, DOOR, IN, x + 0.04, 20, IN + 0.12, TV);
  }
  // heavy dark transoms divide the recessed bay into two-storey panels
  P.use(S('paint', '#2c3236', 'paint', { glow: 0.03 }));
  for (let y = SOFFIT + FLOOR; y < SIF_TOP - 1; y += 2 * FLOOR) P.trim(f, S0, y - 0.16, IN, BOX0, y + 0.16, IN + 0.25, TH);
  if (P.near) {
    // fine glazing grid over the tall lobby glazing
    P.use(S('metal', '#4c5658', 'steel-dark'));
    for (const y of [DOOR + 2, SOFFIT]) P.trim(f, S0, y, IN, BOX0, y + 0.06, IN + 0.1, TH);
  }
}

/** Round column clad in grey metal panels. The shading across its girth is carried in the vertex colour, so the
 *  curve still reads under the flat light of dusk. */
function column(P: Pen, f: Frame, s: number, d: number, r: number) {
  const g = P.g, [x, z] = plan2(f, s, d), seg = P.near ? 24 : 12, base = '#86888a';
  // key light from the street, so the side facing approaching traffic falls into shade
  const lx = f.nx * 0.94 - f.tx * 0.34, lz = f.nz * 0.94 - f.tz * 0.34;
  const rows: [number, number][] = P.near ? [[0, 0.8], [1.2, 1], [5.6, 1], [SOFFIT, 0.72]] : [[0, 0.9], [SOFFIT, 0.9]];
  const ring = (h: number, k: number, rad: number) => {
    let first = -1;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), n = -Math.sin(a), t = Math.max(0, c * lx + n * lz);
      g.color(shadeHex(base, (0.45 + 0.7 * t + 0.3 * t ** 8) * k)); g.glow(0.02 + 0.1 * t * t);
      const v = g.vtx(x + c * rad, P.y + h, z + n * rad, c, 0, n, a * r, h, 1);
      if (i === 0) first = v;
    }
    return first;
  };
  const band = (a: number, b: number) => { for (let i = 0; i < seg; i++) { g.tri(a + i, a + i + 1, b + i + 1); g.tri(a + i, b + i + 1, b + i); } };
  P.use(S('paint', base, 'none', { rough: -0.25 }));
  let prev = ring(rows[0][0], rows[0][1], r);
  for (const [h, k] of rows.slice(1)) { const q = ring(h, k, r); band(prev, q); prev = q; }
  if (P.near) for (let h = 1.5; h < SOFFIT - 0.5; h += 1.5) band(ring(h, 0.6, r + 0.006), ring(h + 0.025, 0.6, r + 0.006));
  g.glow(0);
}

/** South-west wing of 80 Robinson Road. */
function wing(P: Pen, f: Frame, G: Frame, end: number) {
  const g = P.g, L = f.len, PIER = 1.3, REC = -1.6, SHOP = 3.8, FASCIA = 5.1, SPAN = 5.75, WHITE0 = 7.5, WHITE1 = 9.6, SLOT = 10.3;
  // light levels follow the podium of 80 Robinson Road, which this wing continues
  const GLOW = 0.06, WHITE = '#aeb0ac', GREY = '#74767a';
  const white = S('paint', WHITE, 'panel', { glow: GLOW }), grey = S('granite', GREY, 'granite', { glow: GLOW }), black = S('granite', '#26282a', 'granite-polished');
  const glaze = (c: string, o: Partial<FacadeSpec> = {}) => P.spec(parkSpec({ ...glazing(c, 0.32, true), frame: '#3a4650', bay: 1.5, floor: 1.5, neighbours: 0.6, ...o }));
  const teal = glaze('#2a6488');
  const office = [teal, glaze('#2a6488', { ...glazing('#2a6488', 0.24, true), seed: 81 }), glaze('#2e6a86', { ...glazing('#2e6a86', 0.38, true), seed: 83 })];
  const park = P.spec(parkSpec());
  const upper = P.spec({ pattern: 'ribbon', mat: 'metal', wall: R80.white, trim: R80.white, ...glazing(R80.glass, R80.f0, true), frame: '#4a5660', bay: 3, floor: 1.5, win: [0.97, 0.48], sill: 0.26, recess: 0.1, split: [2, 1], interior: 'office', lit: 0, duskDim: 0.1 });
  P.use(roof); g.cap(ringIn(G, S1, DEP, end, 0), P.y + WING);
  lane(P, P.sub(G, [end, DEP], [S1, DEP]));
  if (P.far) {
    P.use(grey); P.rect(f, 0, -3, L, FASCIA); P.use(white); P.rect(f, 0, WHITE0, L, WHITE1);
    g.facadeRect(f, teal, 1.5, 0, FASCIA, L, WHITE0); g.facadeRect(f, upper, 3, 0, WHITE1, L, WING);
    return;
  }
  // pale pier at the joint, on a grey foot
  P.use(white); pier(P, f, 0, PIER, WHITE0, WHITE1, -0.4, 0.1, WHITE, GLOW, 0.75, 0.05);
  P.use(S('paint', '#8a8c8a', 'panel')); pier(P, f, 0, PIER, -1, WHITE0, -0.4, 0.08, '#8a8c8a', GLOW, 0.72, 0.05);

  // dark shopfronts under a grey granite fascia
  P.use(S('paving', '#7c7a76', 'paving')); P.floor(f, PIER, REC, L, 0, 0.1);
  P.use(black); P.rect(f, PIER, -3, L, 0.1);
  P.quad(f, [PIER, 0, 0], [PIER, 0, REC], [PIER, SHOP, REC], [PIER, SHOP, 0]);
  P.quad(f, [L, 0, REC], [L, 0, 0], [L, SHOP, 0], [L, SHOP, REC]);
  P.use(S('paint', '#5a5c5e', 'panel', { glow: 0.2 })); P.ceil(f, PIER, REC, L, 0, SHOP);
  const n = 3, w = (L - PIER) / n, rooms: RoomId[] = ['lobby-concierge', 'diner-casual', 'cafe-chain'];
  const cut = PIER + w * 1.5, hw = 0.7;
  for (let i = 0; i < n; i++) {
    const a = PIER + i * w, b = a + w;
    P.use(black); P.rect(f, a, 0.1, b, SHOP, REC - 0.03);
    const x0 = i === 1 ? cut + hw + 0.1 : a + 0.6, x1 = b - 0.6;
    P.room(f, rooms[i], x0, 0.1, x1, 3.2, REC, 120 + i * 7, { grade: { tint: '#ffd8b0', day: i ? 0.9 : 0.5, night: 0.4 }, reflect: 1.2, warm: 0.7 });
    P.frame(f, x0, 0.1, x1, 3.2, REC, '#1e2022', 1.6);
    if (i === 1) {
      P.room(f, 'lobby-gates', a + 0.6, 0.1, cut - hw - 0.1, 3.2, REC, 133, { grade: { tint: '#ffd8b0', day: 0.7, night: 0.4 }, reflect: 1.2, warm: 0.7 });
      P.frame(f, a + 0.6, 0.1, cut - hw - 0.1, 3.2, REC, '#1e2022', 1.6);
    }
    for (const [p0, p1] of [[a, a + 0.55], [b - 0.55, b]]) {
      P.use(black); pier(P, f, p0, p1, 0.1, 1.5, REC, REC + 0.6, '#2c2e30', 0, 0.8);
      P.use(grey); pier(P, f, p0, p1, 1.5, 3.15, REC, REC + 0.6, GREY, GLOW, 0.7);
      P.use(black); pier(P, f, p0, p1, 3.15, SHOP, REC, REC + 0.6, '#2c2e30', 0, 0.8);
    }
    P.use(black); P.box(f, a + 0.55, 3.2, REC, b - 0.55, SHOP, REC + 0.12, TH);
  }
  // granite fascia laid slab by slab under a flat dark spandrel, split by a slot of teal glass that runs down to the plinth
  for (const [a, b] of [[PIER, cut - hw], [cut + hw, L]]) {
    P.use(P.near ? S('granite', shadeHex(GREY, 0.62), 'granite', { glow: GLOW }) : grey); P.box(f, a, SHOP, -0.3, b, FASCIA, 0.1, TH | F_LEFT | F_RIGHT);
    P.use(grey);
    const m = Math.max(1, Math.round((b - a) / 1.1)), st = (b - a) / m, rows = 2, rh = (FASCIA - SHOP) / rows;
    if (P.near) for (let i = 0; i < m; i++) for (let j = 0; j < rows; j++) {
      const k = 0.9 + 0.16 * noise(i, a + j, 3), x = a + i * st, y = SHOP + j * rh;
      facetV(P, f, [x + 0.018, 0.108], [x + st - 0.018, 0.108], y + 0.018, y + rh - 0.018, GREY, [k * 0.95, GLOW], [k * 1.03, GLOW]);
    }
    P.use(S('granite', '#34363a', 'granite-polished', { rough: -0.3, glow: GLOW }));
    P.trim(f, a, FASCIA, -0.3, b, SPAN, 0.06, TH | F_LEFT | F_RIGHT);
    if (P.near) {
      g.color('#4a4c50');
      for (let i = 1; i < m; i++) P.rect(f, a + i * st - 0.012, FASCIA, a + i * st + 0.012, SPAN, 0.066);
    }
  }
  P.use(black); P.box(f, cut - hw, -1, REC, cut + hw, 0.6, -0.04, TV);
  g.facadeRect(f, teal, 1.5, cut - hw, 0.6, cut + hw, SPAN, -0.12, 0.6);
  P.use(black);
  P.quad(f, [cut - hw, 0.6, -0.12], [cut - hw, 0.6, REC], [cut - hw, SHOP, REC], [cut - hw, SHOP, -0.12]);
  P.quad(f, [cut + hw, 0.6, REC], [cut + hw, 0.6, -0.12], [cut + hw, SHOP, -0.12], [cut + hw, SHOP, REC]);
  for (const [y0, y1] of [[1.2, 1.5], [3.15, SHOP], [FASCIA, FASCIA + 0.2]]) P.trim(f, cut - hw, y0, -0.12, cut + hw, y1, -0.06, TH);
  if (P.near) {
    P.use(S('paint', '#a8282c', 'paint', { glow: 0.8 })); P.trim(f, cut + 1.0, 2.75, REC, cut + 2.4, 3.15, REC + 0.14, BOX);
    P.letters(f, cut + 1.7, 2.95, 1.2, 0.26, REC + 0.16, 'KITCHEN', '#ffffff', 'bold', 1.6);
  }

  // teal glazing set back between the spandrel and the white band, each pane catching the light a little differently
  const GD = -0.2, panes = Math.max(1, Math.round((L - PIER) / 1.5)), pw = (L - PIER) / panes;
  if (P.near) for (let i = 0; i < panes; i++) {
    const x = PIER + i * pw, q = noise(i, 5, 11);
    g.facade(office[q < 0.5 ? 0 : q < 0.78 ? 1 : 2]); g.rect(f, x, SPAN, x + pw, WHITE0, GD, [i * 1.5 - x, -(SPAN - 0.4)], 1, 0.85);
  } else g.facadeRect(f, teal, 1.5, PIER, SPAN, L, WHITE0, GD, SPAN - 0.4, 1, 0.85);
  P.use(S('paint', '#8a8c8a', 'paint', { glow: GLOW })); P.ceil(f, PIER, GD, L, 0.1, WHITE0);
  if (P.near) {
    P.use(S('paint', '#4a5a64', 'paint', { glow: GLOW }));
    for (let i = 1; i < panes; i++) { const x = PIER + i * pw; P.trim(f, x - 0.025, SPAN, GD, x + 0.025, WHITE0, GD + 0.06, TV); }
  }
  // deep off-white band with a thin metal line
  P.use(white); P.box(f, PIER, WHITE0, -0.4, L, WHITE1, 0.15, TH);
  P.use(pale); P.trim(f, PIER, WHITE0 + 0.65, 0.15, L, WHITE0 + 0.75, 0.22, TH);
  // recessed slot
  g.facadeRect(f, teal, 1.5, 0.8, WHITE1, L, SLOT, -0.35, WHITE1 - 0.4, 0.8, 0.6);
  P.use(white); P.box(f, 0, WHITE1, -0.4, 0.8, SLOT, 0.1, TV);
  P.ceil(f, 0.8, -0.35, L, 0.12, SLOT); P.floor(f, 0.8, -0.35, L, 0.12, WHITE1);

  // five car park floors beside a broad panelled pier, one deeper glazed floor, and a parapet that steps up to SIF
  const A = 5, floors = 5, G0 = SLOT + floors * PARK_FLOOR, G1 = G0 + 2, RISE = WING + 3.2, STEP = L * 0.45, RAKE = 2;
  carPark(P, f, park, A, L, SLOT, floors);
  g.facadeRect(f, park, 1.5, A, G0, L, G1, -R80.depth, G0 - 0.5, 0.95, 0.85);
  cladding(P); P.box(f, 0, SLOT, -0.4, A, G1, 0.12, TV);
  const crown: Vec2[] = [[0, G1], [L, G1], [L, WING + 1.1], [STEP + RAKE, WING + 1.1], [STEP, RISE], [0, RISE]];
  g.extrude(f, crown, -0.6, 0.12);
  // the raised screen returns along SIF and closes behind
  cladding(P, 0.9);
  g.shape(P.sub(f, [L, -0.6], [0, -0.6]), crown.map(([s, h]) => [L - s, h] as Vec2), 0);
  P.rect(P.sub(f, [STEP, -0.6], [STEP, -8]), 0, WING, 7.4, RISE);
  P.rect(P.sub(f, [STEP, -8], [0, -8]), 0, WING, STEP, RISE);
  P.use(roof); g.cap(ringIn(f, 0, -8, STEP, -0.6), P.y + RISE);
  cladding(P); P.trim(f, A, G0 - 0.1, -R80.depth, L, G0 + 0.3, 0.1, TH);
  if (!P.near) return;
  // panel joints
  P.use(S('paint', shadeHex(WHITE, 0.8), 'paint', { glow: GLOW }));
  for (let x = PIER + 1.5; x < L; x += 1.5) P.rect(f, x, WHITE0, x + 0.03, WHITE1, 0.16);
  P.rect(f, PIER, WHITE0 + 1.4, L, WHITE0 + 1.43, 0.16);
  P.use(S('paint', shadeHex(R80.white, 0.78), 'paint', { glow: R80.glow }));
  for (let y = WHITE1 + 0.75; y < RISE; y += 0.75) P.rect(f, 0, y, y < G1 ? A : y < WING + 1.1 ? L : STEP, y + 0.03, 0.13);
  for (let x = 1.25; x < L; x += 1.25) P.rect(f, x, x < A ? SLOT : G1, x + 0.03, x < STEP ? RISE : WING + 1.1, 0.13);
  P.lamps(f, PIER + 0.5, L - 0.5, -0.7, SHOP, 3);
}

/** 108 Robinson Road: teal glass behind slim bronze fins, under an open roof terrace. */
function robinson108(C: Slice) {
  const { P, f } = C, g = P.g, A = E1, B = S0 - 0.5, n = 6, w = (B - A) / n, H = 3.5, F = 3.6, BANDH = 0.6, GL = -0.15, REC = -4.5;
  const rows = 11, top = TERRACE, FINW = TUNE.finW, BRONZE = TUNE.fin;
  const dark = S('metal', '#2c2e30', 'steel-dark'), band = S('paint', '#56585a', 'panel', { glow: 0.06 }), fin = S('paint', BRONZE, 'paint', { glow: 0.07, rough: -0.15 });
  const spec = (lit: number) => P.spec({ pattern: 'mullion', mat: 'metal', wall: '#3a4446', trim: '#3a4446', ...glazing(TUNE.g108, TUNE.f108, true), frame: '#56625f', frameW: 0.7, bay: w / 2, floor: F, win: [0.98, 1 - BANDH / F], sill: BANDH / F, freeSpandrel: true, recess: 0.06, split: [2, 1], glassSpandrel: true, frit: 0, blinds: 0.08, interior: 'office', lit, emit: 0.5, warm: 0.6, zone: 4, floorRun: 1, cluster: 0.6, neighbours: 0.6, duskDim: TUNE.d108, wobble: 0.2, grime: 0.3, wear: 0.1, panelVar: 0.25, seed: 108 });
  const slot = spec(TUNE.lit108), low = spec(0);
  const c = C.clip(A, S0); if (!c) return;
  const back = P.sub(f, [c[1], BACKD], [c[0], BACKD]);
  g.facadeRect(back, slot, w / 2, 0, -3, back.len, NEXT, 0, H);
  if (P.far) {
    P.use(roof); g.cap(ringIn(f, c[0], BACKD, c[1], 0), P.y + NEXT);
    C.glass(slot, A, -3, S0, NEXT, 0, H);
    P.use(fin); for (let i = 1; i < n; i++) { const x = A + i * w; C.rect(x - FINW, H, x + FINW, top, 0.1); }
    return;
  }
  P.use(roof); g.cap(ringIn(f, c[0], BACKD, c[1], TERRACE_IN), P.y + NEXT);
  C.glass(low, A, H, B, H + F, GL, H); C.glass(slot, A, H + F, B, top, GL, H);
  // spandrel bands standing just proud of the glass, each edged with a thin lip
  for (let i = 0; i < rows; i++) {
    const y = H + i * F;
    P.use(band); C.box(A, y, GL, B, y + BANDH, 0, TH);
    if (P.near || i < 4) { P.use(S('metal', '#8a847c', 'aluminium')); C.box(A, y + BANDH - 0.07, 0, B, y + BANDH, 0.06, TH); }
  }
  P.use(fin);
  for (let i = 0; i < n; i++) {
    const x = A + i * w + (i ? 0 : FINW);
    if (C.has(x)) pier(P, f, x - FINW, x + FINW, H + 0.3, top, GL, 0.16, BRONZE, 0.08, 0.82, 0.04);
  }
  P.use(dark); C.box(A, H - 0.15, -0.4, B, H + 0.3, 0.24, TH); C.box(A, top - 0.1, -0.4, S0, top + 0.35, 0.24, TH);
  // pale pier at the SIF end
  P.use(S('paint', '#a8a8a2', 'panel')); C.box(B, H, -0.4, S0, top, 0.1, TV);

  // open roof terrace under a bronze-lined canopy
  P.use(S('paving', '#6e6a64', 'paving')); C.floor(A, TERRACE_IN, S0, 0, top + 0.3);
  C.glass(slot, A, top + 0.3, S0, NEXT - 0.6, TERRACE_IN, top - 0.4, 0.9, 0.7);
  P.use(S('timber', '#8a6a4a', 'timber', { glow: 0.4 })); C.ceil(A, TERRACE_IN, S0, 0.2, NEXT - 0.6);
  P.use(S('paint', '#8a7a68', 'panel', { glow: 0.4 })); C.box(A, NEXT - 0.6, -0.4, S0, NEXT + 0.3, 0.25, TH);
  P.use(fin); for (const x of [A + 0.2, B + 0.3]) if (C.has(x)) P.box(f, x - 0.2, top, -0.4, x + 0.2, NEXT - 0.6, 0.1, POST);
  P.use(S('glass', '#5a7074')); C.rect(A, top + 0.35, S0, top + 1.4, 0.15);

  // open ground floor
  P.use(S('timber', '#5e4a38', 'timber', { glow: 0.15 })); C.ceil(A, REC, S0, 0, H);
  P.use(S('granite', '#6e6a64', 'granite')); C.floor(A, REC, S0, 0.4, 0.1);
  P.use(dark); C.rect(A, -3, S0, 0.1, 0.4);
  const timber = S('timber', '#7a5c40', 'timber', { glow: 0.2 });
  if (C.has(A)) { P.use(timber); P.quad(f, [A, 0, -3.2], [A, 0, REC], [A, H, REC], [A, H, -3.2], [0.8, 0.6, 0.6, 0.8]); }
  if (C.has(S0 - 0.1)) {
    // slatted timber return beside SIF, carrying the address
    P.use(S('timber', '#5a4432', 'timber', { glow: 0.15 })); P.quad(f, [S0 - 0.02, 0, REC], [S0 - 0.02, 0, 0], [S0 - 0.02, H, 0], [S0 - 0.02, H, REC], [0.6, 0.9, 0.9, 0.6]);
    const r = P.sub(f, [S0, REC], [S0, 0]);
    P.use(timber);
    for (let x = 0.1; x < r.len - 0.1; x += P.near ? 0.3 : 0.9) P.trim(r, x, 0.1, 0, x + 0.12, H, 0.08, TV);
    g.sign(r, r.len - 1.3, 0.7, r.len - 0.7, 3.0, 0.12, { text: '108RR', vertical: true, fg: '#e0e0dc', cutout: true, glow: 1.1, far: !P.near });
    // warm slots scattered in the wall
    g.light('#ffc890', 1.1);
    for (let q = 0; q < 6; q++) { const x = 0.6 + (q % 3) * 0.8, y = 0.6 + ((q * 5) % 4) * 0.6; P.rect(r, x, y, x + 0.07, y + 0.4, 0.1); }
  }
  // cafe at the south-west end, dim warm lobby beyond
  const mid = A + 2 * w, end = A + 4 * w;
  const rooms: [RoomId, number, number, Grade][] = [
    ['cafe-roastery', A, mid, { tint: '#ffa850', day: 2.2, night: 0.16 }],
    ['lobby-sandstone', mid, end, { tint: '#ff9a40', day: 1.6, night: 0.09 }],
    ['lobby-concierge', end, S0, { tint: '#ff9a40', day: 1.4, night: 0.08 }],
  ];
  rooms.forEach(([room, a, b, grade], i) => {
    if (!C.has((a + b) / 2)) return;
    P.room(f, room, a, 0.1, b, H, REC, 131 + i * 7, { grade, warm: 0.9, reflect: 0.6 });
    P.frame(f, a, 0.1, b, H, REC, '#2a2a2a', 1.5);
    P.spill(f, (a + b) / 2, 3, REC + 2, '#ffb878', 6, 8);
  });
  // low counter and railing in front of the cafe
  if (C.has(A + 3)) {
    P.use(S('timber', '#6e5440', 'timber', { glow: 0.12 })); P.box(f, A + 1.2, 0.1, REC + 0.6, A + 4.4, 1.1, REC + 1.2, BOX);
    P.use(S('stone', '#a09a90', 'limestone')); P.trim(f, A + 1.15, 1.1, REC + 0.55, A + 4.45, 1.16, REC + 1.25, BOX);
    P.use(dark);
    P.trim(f, A + 0.6, 1.05, -1.2, mid - 0.8, 1.1, -1.15, TH); P.trim(f, A + 0.6, 0.55, -1.2, mid - 0.8, 0.59, -1.16, TH);
    for (let x = A + 0.6; x < mid - 0.7; x += 1.4) P.trim(f, x, 0.1, -1.2, x + 0.05, 1.1, -1.15, POST);
  }
  // slim columns set back from the front
  P.use(S('granite', '#4a4642', 'granite'));
  for (const x of [mid, end]) if (C.has(x)) P.box(f, x - 0.25, 0.1, -2.4, x + 0.25, H, -1.9, POST);
  if (P.near) P.lamps(f, c[0] + 0.4, c[1] - 0.4, -2.2, H, 3, '#ffd0a0', 1.3);
}

/** Erh Building, 110 Robinson Road: a 6 m front of dark glazing between two off-white piers. */
function erh(P: Pen, f: Frame) {
  const g = P.g, L = f.len, PIER = 0.45, HEAD = 4.8, FASCIA = 5.7, rows = 11, F = (NEXT - 0.8 - FASCIA) / rows, GL = -0.3, REC = -3.2, bay = (L - 2 * PIER) / 5;
  const white = S('paint', '#bcbcb6', 'panel', { glow: 0.04 }), dark = S('metal', '#3a3c3e', 'steel-dark'), silver = S('metal', '#b4b8ba', 'aluminium', { glow: 0.08 });
  const slot = P.spec({ pattern: 'mullion', mat: 'metal', wall: '#2a2e30', trim: '#2a2e30', ...glazing('#3a4246', 0.14, true), frame: '#4a4e50', frameW: 0.7, bay, floor: F, win: [0.98, 0.96], sill: 0.02, recess: 0.05, split: [1, 1], glassSpandrel: true, frit: 0, blinds: 0.05, interior: 'office', lit: 0.2, emit: 0.6, warm: 0.3, neighbours: 0.8, duskDim: 0.5, wobble: 0.2, grime: 0.3, wear: 0.1, panelVar: 0.2, seed: 110 });
  P.use(roof); g.cap(ringIn(f, 0, BACKD, L, 0), P.y + NEXT);
  const back = P.sub(f, [L, BACKD], [0, BACKD]);
  g.facadeRect(back, slot, 1.5, 0, -3, back.len, NEXT, 0, FASCIA);
  // party wall exposed over the terrace of 108 Robinson
  if (!P.far) { P.use(white); P.rect(P.sub(f, [L, 0], [L, TERRACE_IN]), 0, TERRACE, -TERRACE_IN, NEXT); }
  // party wall against 112 Robinson, finished as a glazed return where it stands forward of that front
  P.use(slate); P.quad(f, [0, -3, BACKD], [0, -3, STEP112], [0, NEXT, STEP112], [0, NEXT, BACKD]);
  const r = P.sub(f, [0, STEP112], [0, 0]), R = r.len;
  if (P.far) { g.facadeRect(f, slot, bay, 0, -3, L, NEXT, 0, FASCIA); g.facadeRect(r, slot, bay, 0, -3, R, NEXT, 0, FASCIA); return; }
  g.facadeRect(r, slot, bay, 0, FASCIA, R, NEXT - 0.8, 0, FASCIA);
  P.use(white); P.box(r, R - PIER, -1, 0, R, NEXT, 0.15, TV); P.box(r, 0, FASCIA, 0, PIER, NEXT, 0.15, TV); P.box(r, 0, NEXT - 0.8, -0.3, R, NEXT + 0.2, 0.2, TH);
  P.use(silver); for (let i = 1; i < rows; i++) P.trim(r, PIER, FASCIA + i * F - 0.06, 0, R - PIER, FASCIA + i * F + 0.06, 0.1, TH);
  P.use(dark); P.box(r, 0, HEAD, 0, R, FASCIA, 0.22, TH);
  P.use(S('granite', '#6a6c6c', 'granite')); P.rect(r, 0, -3, R, HEAD, 0, 0.8, 1);
  P.room(r, 'cafe-chain', 0.5, 0.4, R - 0.9, 3.6, 0.03, 149, { grade: { tint: '#ffc890', day: 2.2, night: 0.14 }, warm: 0.8 });
  P.frame(r, 0.5, 0.4, R - 0.9, 3.6, 0.03, '#3a3a3a', 1.2);
  g.facadeRect(f, slot, bay, PIER, FASCIA, L - PIER, NEXT - 0.8, GL, FASCIA);
  P.use(white);
  P.box(f, 0, FASCIA, GL, PIER, NEXT, 0.15, TV); P.box(f, L - PIER, FASCIA, GL, L, NEXT, 0.15, TV);
  P.box(f, 0, NEXT - 0.8, -0.5, L, NEXT + 0.2, 0.2, BOX);
  P.use(silver);
  for (let i = 1; i < rows; i++) P.trim(f, PIER, FASCIA + i * F - 0.06, GL, L - PIER, FASCIA + i * F + 0.06, GL + 0.14, TH);
  // name fascia
  P.use(dark); P.box(f, 0, HEAD, -0.4, L, FASCIA, 0.25, BOX);
  P.letters(f, L / 2, (HEAD + FASCIA) / 2, L - 0.7, 0.62, 0.28, 'ERH BUILDING', '#f0f0ec', 'bold', 1.2);
  // glazed transom under the fascia
  P.use(S('glass', '#4a5052', 'none', { glow: 0.08 })); P.rect(f, 0.3, 3.5, L, HEAD, -0.15, 0.8, 0.6);
  P.use(dark); P.trim(f, 0.3, 3.4, -0.3, L, 3.5, -0.05, TH);
  if (P.near) { P.use(silver); for (let x = 1.3; x < L; x += 1.1) P.trim(f, x, 3.5, -0.15, x + 0.04, HEAD, -0.1, TV); }
  // recessed entrance
  P.use(S('paving', '#6e6c68', 'paving')); P.floor(f, 0, REC, L, 0.4, 0.1);
  P.use(dark); P.rect(f, 0, -3, L, 0.1, 0.4);
  P.use(S('paint', '#8e8c86', 'paint', { glow: 0.12 })); P.ceil(f, 0, REC, L, -0.2, 3.45);
  P.use(S('paint', '#8e8c86', 'panel', { glow: 0.04 })); P.box(f, 0, -1, REC, 0.3, HEAD, 0.1, TV);
  P.use(S('paint', '#86827a', 'paint', { glow: 0.05 })); P.rect(f, 0.3, 0.1, L, 3.45, REC - 0.03, 0.8, 0.6);
  P.room(f, 'cafe-chain', 1.0, 0.1, 4.4, 2.7, REC, 143, { grade: { tint: '#ffc890', day: 2.5, night: 0.16 }, warm: 0.8 });
  P.frame(f, 1.0, 0.1, 4.4, 2.7, REC, '#3a3a3a', 1.2);
  P.use(dark); P.rect(f, 4.8, 0.1, L - 0.3, 2.7, REC);
  if (P.near) P.lamps(f, 0.6, L - 0.4, -1.6, 3.45, 2.4, '#ffe2bc', 1.3);
}

function lane(P: Pen, f: Frame) {
  const L = f.len, rows: [number, number, boolean][] = [[-3, 2.4, false], [2.4, 3.8, true], [3.8, 6.6, false], [6.6, 7.8, true], [7.8, WING, false]];
  for (const [a, b, d] of rows) { P.use(d ? slate : granite); P.rect(f, 0, a, L, b, 0, a < 0 ? 0.7 : 1, 1); }
  if (P.far) return;
  P.use(pale); P.trim(f, 0, WING - 0.3, 0, L, WING, 0.2, P.near ? TH : F_FRONT);
  P.use(S('shutter', shadeHex('#8e8c88', 0.9))); P.rect(f, 3, 0, 8, 4.2, 0.04);
  P.use(S('paint', '#1c1c1c')); P.rect(f, 3, 0, 8, 2.8, 0.06);
  P.louvre(f, O(11, 2.6, 14, 4.8), 0.2, 0.1, '#2e3032');
  P.use(S('paint', '#c8c8c4')); P.rect(f, 16, 0, 17.4, 2.4, 0.04);
}
