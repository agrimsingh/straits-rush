// Shenton House tower (w611285861, part w172915359), 3 Shenton Way, 1973. A white concrete egg-crate of deep fins
// and balcony parapets, open at the corners, with slate-blue parapets on the top four floors and bronze ones in the
// end bays. Paired brackets jut from every fin under the crown and over the ledge. Below, a flared skirt carried on
// curved ribs stands on pilotis over the podium, which the concrete kit still draws.
import type { FacadeSpec } from '../../core/facade';
import { Rng, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, at, frameBetween, subFrame } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Part, Vec2, Vec3 } from '../../core/types';
import { glazing } from '../../kits/concrete/character';
import { calmContext, calmSeed } from '../../kits/concrete/night';
import { condenser, stain } from '../../kits/concrete/prims';
import { buildSite, hasSite } from '../../kits/concrete/sites';
import { Pen, S, ringIn } from '../../kits/concrete/sites/pen';
import { tower } from '../api';

const ID = 'w611285861', PART = 'w172915359';
// Plan in the podium's frame: s runs south-west along Shenton Way, d points out to the road.
const CS = 35.3, CD = -17.15, HALF_L = 19.8, HALF_W = 16.6;
const DECK = 12.6, STILT = 18.6, LEDGE0 = 26.2, LEDGE1 = 27.2;
const FLOOR = 3.7, FLOORS = 21, ROOF = LEDGE1 + FLOOR * FLOORS, CROWN = 4;
// Fourteen bays across every face, measured in street photos.
const BAYS = 14, BAY = 2.6, DEPTH = 1.0, FIN = 0.2, PARAPET = 1.1, SET0 = 0.25;
// The face along Shenton Way is only seen at a slant from the road, so its grid is shallower and stays legible.
const depthOf = (face: number) => (face === 0 ? 0.45 : DEPTH);
const FLARE = 3.0, LIP = 1.0;

const WHITE: Hex = '#c4c1ba', INSIDE: Hex = '#9a978f', SKIRT: Hex = '#c0bcb4', SLATE: Hex = '#56667a', BRONZE: Hex = '#8e8676';
const bronze = () => S('paint', BRONZE, 'none', { rough: 0.1 });

const paint = (c: Hex, glow = 0.05) => S('concrete', c, 'plaster', { rough: 0.25, glow });

// Light inside the grid: cheeks and soffits lose sky toward the back of each cell, and the back wall darkens under the slab.
const CHEEK = [0.9, 0.72], UNDER = [0.72, 0.6], BACK_AO = [0.85, 0.6];
/** Direction the open sky over Shenton Way is brightest toward. */
const OPEN: Vec2 = [-0.75, 0.66];

/** Quad with its own colour and occlusion per corner. */
function lit4(g: Sink, q: Vec3[], c: Hex, k: number[], ao: number[]) {
  const [a, b, , d] = q, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const flat = Math.abs(ny) > 0.7, hl = Math.hypot(nx, nz) || 1;
  let i0 = 0;
  q.forEach((p, i) => {
    g.color(shadeHex(c, k[i]));
    const j = g.vtx(p[0], p[1], p[2], nx, ny, nz, flat ? p[0] : (p[0] * nz - p[2] * nx) / hl, flat ? p[2] : p[1] - g.groundY, ao[i]);
    if (!i) i0 = j;
  });
  g.tri(i0, i0 + 1, i0 + 2); g.tri(i0, i0 + 2, i0 + 3);
  g.color(c);
}

/** Grid member from depth d0 to d with shaded cheeks and soffit. Faces: 1 front, 2 sides, 4 top, 8 bottom. */
function grid(g: Sink, f: Frame, c: Hex, s0: number, h0: number, s1: number, h1: number, d: number, faces: number, d0: number) {
  const P = (s: number, h: number, z: number) => at(f, s, h, z);
  if (faces & 1) lit4(g, [P(s0, h0, d), P(s1, h0, d), P(s1, h1, d), P(s0, h1, d)], c, [0.97, 0.97, 1, 1], [0.95, 0.95, 1, 1]);
  if (faces & 2) {
    const side = (f.tx * OPEN[0] + f.tz * OPEN[1]) * 0.08, [o, i] = CHEEK;
    lit4(g, [P(s0, h0, d0), P(s0, h0, d), P(s0, h1, d), P(s0, h1, d0)], c, [i - side, o - side, o - side, i - side], [0.6, 0.95, 0.95, 0.6]);
    lit4(g, [P(s1, h0, d), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d)], c, [o + side, i + side, i + side, o + side], [0.95, 0.6, 0.6, 0.95]);
  }
  if (faces & 4) lit4(g, [P(s0, h1, d), P(s1, h1, d), P(s1, h1, d0), P(s0, h1, d0)], c, [1, 1, 0.85, 0.85], [1, 1, 0.8, 0.8]);
  if (faces & 8) { const [o, i] = UNDER; lit4(g, [P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d), P(s0, h0, d)], c, [i, i, o, o], [0.5, 0.5, 0.75, 0.75]); }
}

/** Extrude a [d, h] outline across s0..s1. */
function fin(g: Sink, f: Frame, s0: number, s1: number, pts: Vec2[], edges = true) {
  const o = at(f, s0, 0, 0);
  // Right-hand cheek: its s runs inward.
  const R: Frame = { x: o[0] + f.tx * (s1 - s0), y: f.y, z: o[2] + f.tz * (s1 - s0), tx: -f.nx, tz: -f.nz, nx: f.tx, nz: f.tz, len: 1 };
  const L: Frame = { x: o[0], y: f.y, z: o[2], tx: f.nx, tz: f.nz, nx: -f.tx, nz: -f.tz, len: 1 };
  g.shape(R, pts.map(([d, h]) => [-d, h] as Vec2));
  g.shape(L, pts);
  if (!edges) return;
  let ar = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; ar += a[0] * b[1] - b[0] * a[1]; }
  const r = ar < 0 ? pts.slice().reverse() : pts;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    g.quad(at(f, s0, a[1], a[0]), at(f, s1, a[1], a[0]), at(f, s1, b[1], b[0]), at(f, s0, b[1], b[0]));
  }
}

/** Depth of the flared skirt at t = 0 (foot) .. 1 (under the ledge). */
const flare = (t: number) => -FLARE + (FLARE + LIP * 0.7) * (0.25 * t + 0.75 * t ** 2.6);
const skirtY = (t: number) => STILT + (LEDGE0 - STILT) * t;

interface Slots { office: number; side: number; tall: number; far: number; crown: number }

function slots(P: Pen, seed: number): Slots {
  const base: Partial<FacadeSpec> = {
    pattern: 'grid', mat: 'concrete', wall: INSIDE, trim: INSIDE, frame: '#6e7072', frameW: 1.1, ...glazing('#50565c', 0.11, false),
    bay: BAY, floor: FLOOR, win: [0.72, 0.54], sill: 0.3, recess: 0.25, relief: 1.4, split: [2, 1], interior: 'office', rooms: 'office',
    blinds: 0.35, lit: 0.55, emit: 0.6, warm: 0.4, duskDim: 0.3, cluster: 0.45, tempMix: 0.6, zone: 2, floorRun: 1, nightLayout: 'scattered',
    wear: 0.3, grime: 0.8, panelVar: 0.3, scan: 'plaster', seed: calmSeed(seed),
  };
  return {
    office: P.spec(base),
    side: P.spec({ ...base, win: [0.8, 0.62], sill: 0.3, recess: 0.1, relief: 1 }),
    tall: P.spec({ ...base, win: [0.8, 0.78], sill: 0.06, split: [3, 3] }),
    far: P.spec({ ...base, wall: shadeHex(WHITE, 0.92), trim: WHITE, win: [0.74, 0.6], sill: 0.33, recess: 0.7, relief: 1.4 }),
    crown: P.spec({ ...base, wall: SLATE, trim: SLATE, win: [0.74, 0.55], sill: 0.36, recess: 0.6, relief: 1.2 }),
  };
}

/** Slab and parapet height at the foot of floor j. The floor under the crown brackets is glazed full height. */
const slabH = (j: number) => (j === FLOORS ? 1.0 : j === FLOORS - CROWN - 1 ? 0.4 : PARAPET);

function shaft(P: Pen, f: Frame, face: number, G: Slots) {
  const g = P.g, L = f.len, n = BAYS, w = L / n, k = BAY / w, uv: [number, number, number] = [face * BAY * 20, -LEDGE1, k];
  const top = LEDGE1 + (FLOORS - CROWN) * FLOOR;
  if (P.far) {
    g.facade(G.far); g.rect(f, 0, LEDGE1, L, top, -0.4, uv);
    g.facade(G.crown); g.rect(f, 0, top, L, ROOF, -0.4, uv);
    P.use(paint(WHITE));
    for (let i = 2; i < n; i += 3) g.rect(f, i * w - 0.3, LEDGE1, i * w + 0.3, ROOF + 0.8, 0);
    return;
  }
  // Glazing behind the grid.
  const DEPTH = depthOf(face), SET = Math.min(SET0, DEPTH * 0.4), a = depthOf((face + 3) % 4), b = L - depthOf((face + 1) % 4);
  for (let j = 0; j < FLOORS; j++) {
    const y = LEDGE1 + j * FLOOR;
    g.facade(j === FLOORS - CROWN - 1 ? G.tall : face === 0 ? G.side : G.office);
    g.rect(f, a, y + (j ? slabH(j) : 0), b, y + FLOOR, -DEPTH, uv, BACK_AO[0], BACK_AO[1]);
  }
  const r = new Rng(77 + face * 31);
  const back = subFrame(f, 0, 0, -DEPTH);
  // Parapets and slabs.
  for (let j = 1; j <= FLOORS; j++) {
    const y = LEDGE1 + j * FLOOR, y1 = y + slabH(j), slate = j >= FLOORS - CROWN && j < FLOORS;
    const col = slate ? SLATE : shadeHex(WHITE, r.range(0.95, 1.02));
    const e0 = 0.45, e1 = L - 0.45, d = -SET;
    P.use(paint(col));
    if (slate || j === FLOORS || j < 9) grid(g, f, col, e0, y, e1, y1, d, 1 | 4 | 8, -DEPTH);
    else {
      grid(g, f, col, w, y, L - w, y1, d, 1 | 4 | 8, -DEPTH);
      P.use(bronze());
      grid(g, f, BRONZE, e0, y, w, y1, d, 1 | 4 | 8, -DEPTH); grid(g, f, BRONZE, L - w, y, e1, y1, d, 1 | 4 | 8, -DEPTH);
    }
    if (!P.near) continue;
    // Rain marks under the parapet edge and the odd condenser on a ledge.
    if (!slate && y1 - y > 1) {
      P.use(paint(col));
      for (let i = 1; i < n - 1; i++) if (r.chance(0.3)) stain(g, f, (i + r.range(0.3, 0.7)) * w, y1 - 0.02, r.range(0.3, 0.8), r.range(0.5, 1.05), d + 0.01, shadeHex(col, r.range(0.78, 0.9)), col, 0);
    }
    if (j < FLOORS - CROWN) for (let i = 1; i < n - 1; i++) if (r.chance(0.07)) condenser(g, back, (i + r.pick([0.3, 0.7])) * w, y1 - 0.25, r.pick(['#d0d0cc', '#bdbcb6', '#c8c6c0']), false);
  }
  // First floor condensers sit on the ledge.
  if (P.near) for (let i = 1; i < n - 1; i++) if (r.chance(0.15)) condenser(g, back, (i + 0.35) * w, LEDGE1, '#c8c8c4', false);

  // Fins.
  P.use(paint(WHITE));
  const yb = LEDGE1 + 1.0, yt = ROOF + 1.0, yc = top - 0.6;
  for (let i = 1; i < n; i++) {
    const s = i * w;
    grid(g, f, WHITE, s - FIN, yb, s + FIN, yt, 0, 3, -DEPTH);
    // Sloped cap over the roof.
    fin(g, f, s - FIN, s + FIN, [[-DEPTH, yt], [0, yt], [0, yt + 1.1]]);
    // Paired brackets under the crown.
    const pair = (y: number, out: number, rise: number, h: number) => {
      const pts: Vec2[] = [[-0.3, y], [out, y + rise], [out, y + rise + h], [-0.3, y + h + 0.2]];
      if (P.near) { fin(g, f, s - 0.36, s - 0.12, pts); fin(g, f, s + 0.12, s + 0.36, pts); } else fin(g, f, s - 0.3, s + 0.3, pts);
    };
    pair(yc - 0.6, 1.7, 0.9, 0.6);
    // Foot brackets over the ledge.
    const foot: Vec2[] = [[-DEPTH, LEDGE1 - 0.4], [LIP + 0.1, LEDGE1 - 0.4], [LIP + 0.1, LEDGE1 + 0.35], [0.2, yb + 0.3], [-DEPTH, yb + 0.3]];
    if (P.near) { fin(g, f, s - 0.36, s - 0.12, foot); fin(g, f, s + 0.12, s + 0.36, foot); } else fin(g, f, s - 0.3, s + 0.3, foot);
  }
  // Corner: the two end slabs meet in a mitre and carry a horn under the crown and over the ledge.
  const c = at(f, L, 0, 0), q = Math.SQRT1_2, ox = (f.nx + f.tx) * q, oz = (f.nz + f.tz) * q;
  const D: Frame = { x: c[0], y: f.y, z: c[2], tx: -oz, tz: ox, nx: ox, nz: oz, len: 1 };
  const horn = (y: number, out: number, rise: number, h: number): Vec2[] => [[-1.6, y], [out, y + rise], [out, y + rise + h], [-1.6, y + h]];
  fin(g, D, -0.25, 0.25, horn(yc - 0.8, 2.0, 1.4, 0.7));
  fin(g, D, -0.25, 0.25, horn(LEDGE1 - 0.6, 2.6, 1.2, 0.6));
  for (let j = 1; j <= FLOORS; j++) {
    const y = LEDGE1 + j * FLOOR, y1 = y + slabH(j);
    P.use(j === FLOORS || j < 9 ? paint(WHITE) : j >= FLOORS - CROWN ? paint(SLATE) : bronze());
    const D2 = depthOf((face + 1) % 4), A = (h: number) => at(f, L - 0.45, h, -SET), B = (h: number) => at(f, L - Math.min(SET0, D2 * 0.4), h, -0.45);
    g.quad(A(y), B(y), B(y1), A(y1));
    const I = (h: number) => at(f, L - D2, h, -DEPTH);
    g.face3(I(y), B(y), A(y)); g.face3(I(y1), A(y1), B(y1));
  }
}

function skirt(P: Pen, f: Frame, face: number) {
  const g = P.g, L = f.len, n = BAYS, w = L / n, N = P.far ? 2 : P.near ? 7 : 4;
  const ts = Array.from({ length: N + 1 }, (_, i) => i / N);
  const P3 = (t: number, right: boolean, o = 0): Vec3 => { const d = flare(t) + o; return at(f, right ? L + d : -d, skirtY(t), d); };
  P.use(paint(SKIRT, 0.05));
  if (P.far) for (let i = 0; i < N; i++) {
    const lo = 0.72 + 0.18 * ts[i], hi = 0.72 + 0.18 * ts[i + 1];
    g.quad(P3(ts[i], false), P3(ts[i], true), P3(ts[i + 1], true), P3(ts[i + 1], false), [lo, lo, hi, hi]);
  }
  else {
    // each panel between ribs darkens beside the ribs and under the lip
    const K = (t: number) => 0.97 + (0.86 - 0.97) * Math.max(0, (t - 0.45) / 0.55) ** 1.5;
    for (let b = 0; b < n; b++) {
      const X = (t: number, u: number): Vec3 => { const d = flare(t), s0 = b ? b * w : -d, s1 = b < n - 1 ? (b + 1) * w : L + d; return at(f, s0 + (s1 - s0) * u, skirtY(t), d); };
      const E0 = b ? 0.8 : 0.95, E1 = b < n - 1 ? 0.8 : 0.95;
      for (let i = 0; i < N; i++) {
        const t0 = ts[i], t1 = ts[i + 1], k0 = K(t0), k1 = K(t1);
        lit4(g, [X(t0, 0), X(t0, 0.5), X(t1, 0.5), X(t1, 0)], SKIRT, [k0 * E0, k0, k1, k1 * E0], [0.6, 0.85, 0.8, 0.55]);
        lit4(g, [X(t0, 0.5), X(t0, 1), X(t1, 1), X(t1, 0.5)], SKIRT, [k0, k0 * E1, k1 * E1, k1], [0.85, 0.6, 0.55, 0.8]);
      }
    }
  }
  // Ledge.
  P.use(paint(shadeHex(WHITE, 0.95)));
  const e = LIP;
  g.rect(f, -e, LEDGE0, L + e, LEDGE1, e);
  P.ceil(f, -e, flare(1), L + e, e, LEDGE0);
  P.floor(f, -e, -DEPTH, L + e, e, LEDGE1, 0.8, 1);
  if (P.far) return;
  const RIBC = shadeHex(WHITE, 0.97);
  const rib = (fr: Frame, s: number, hw: number, o: number) => {
    const Q = (t: number, x: number, oo: number) => at(fr, s + x, skirtY(t), flare(t) + oo);
    for (let i = 0; i < N; i++) {
      const t0 = ts[i], t1 = ts[i + 1];
      g.quad(Q(t0, -hw, o), Q(t0, hw, o), Q(t1, hw, o), Q(t1, -hw, o), [0.95, 0.95, 0.95, 0.95]);
      lit4(g, [Q(t0, -hw, -0.05), Q(t0, -hw, o), Q(t1, -hw, o), Q(t1, -hw, -0.05)], RIBC, [CHEEK[1], CHEEK[0], CHEEK[0], CHEEK[1]], [0.6, 0.9, 0.9, 0.6]);
      lit4(g, [Q(t0, hw, o), Q(t0, hw, -0.05), Q(t1, hw, -0.05), Q(t1, hw, o)], RIBC, [CHEEK[0], CHEEK[1], CHEEK[1], CHEEK[0]], [0.9, 0.6, 0.6, 0.9]);
    }
  };
  P.use(paint(RIBC, 0.05));
  for (let i = 1; i < n; i++) {
    rib(f, i * w, 0.17, 0.55);
    g.box(f, i * w - 0.2, LEDGE0 - 0.15, e - 0.3, i * w + 0.2, LEDGE1, e + 0.15, F_FRONT | F_LEFT | F_RIGHT | F_BOTTOM);
  }
  // Diagonal rib on the corner.
  const c = at(f, L, 0, 0), q = Math.SQRT1_2, ox = (f.nx + f.tx) * q, oz = (f.nz + f.tz) * q;
  const D: Frame = { x: c[0], y: f.y, z: c[2], tx: -oz, tz: ox, nx: ox, nz: oz, len: 1 };
  for (let i = 0; i < N; i++) {
    const Q = (t: number, x: number, o: number) => at(D, x, skirtY(t), flare(t) * Math.SQRT2 + o);
    const t0 = ts[i], t1 = ts[i + 1];
    g.quad(Q(t0, -0.3, 0.45), Q(t0, 0.3, 0.45), Q(t1, 0.3, 0.45), Q(t1, -0.3, 0.45));
    g.quad(Q(t0, -0.3, -0.3), Q(t0, -0.3, 0.45), Q(t1, -0.3, 0.45), Q(t1, -0.3, -0.3), [0.6, 0.9, 0.9, 0.6]);
    g.quad(Q(t0, 0.3, 0.45), Q(t0, 0.3, -0.3), Q(t1, 0.3, -0.3), Q(t1, 0.3, 0.45), [0.9, 0.6, 0.6, 0.9]);
  }
  // Slit vents in each panel, three panels on and one off.
  const t0 = 0.36, t1 = 0.56;
  P.use(S('paint', '#3a3a38'));
  for (let i = 1; i < n - 1; i++) {
    if (i % 4 === 0) continue;
    const s = (i + 0.5) * w, Q = (t: number, x: number) => at(f, s + x, skirtY(t), flare(t) + 0.04);
    g.quad(Q(t0, -0.09), Q(t0, 0.09), Q(t1, 0.09), Q(t1, -0.09));
  }
  if (P.near) {
    const r = new Rng(300 + face);
    P.use(paint(WHITE));
    for (let i = 0; i < n; i++) if (r.chance(0.7)) stain(g, f, (i + r.range(0.3, 0.7)) * w, LEDGE1 - 0.02, r.range(0.5, 1.2), r.range(0.6, 1.15), e + 0.01, shadeHex(WHITE, r.range(0.7, 0.85)), shadeHex(WHITE, 0.95), 0);
  }
}

function build(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.4), g = P.g, G0 = frameBetween([-316.4, 443.7], [-360.4, 517.4], P.y);
  const s0 = CS - HALF_L, s1 = CS + HALF_L, d0 = CD - HALF_W, d1 = CD + HALF_W;
  const C: Vec2[] = [[s0, d1], [s1, d1], [s1, d0], [s0, d0]];
  const faces = C.map((c, i) => P.sub(G0, c, C[(i + 1) % 4]));
  const G = slots(P, ctx.b.seed);
  faces.forEach((f, i) => { shaft(P, f, i, G); skirt(P, f, i); });

  // Roof and a low plant room.
  const Y = P.y, inner = ringIn(G0, s0 + DEPTH, d0 + DEPTH, s1 - DEPTH, d1 - DEPTH);
  P.use(S('membrane', '#7c7c78', 'roof')); g.cap(inner, Y + ROOF);
  if (!P.far) {
    P.use(paint(INSIDE)); g.sweep(inner, Y + ROOF, [[0, 1.0], [-0.3, 1.0], [-0.3, 0]]);
    P.use(paint(shadeHex(WHITE, 0.9))); g.prism(ringIn(G0, CS - 7, CD - 5, CS + 7, CD + 5), Y + ROOF, Y + ROOF + 3.2);
  }

  // Pilotis under a coffered soffit.
  const foot = ringIn(G0, s0 + FLARE, d0 + FLARE, s1 - FLARE, d1 - FLARE);
  P.use(paint('#aeaca6', 0.12)); g.ao = 0.65; g.cap(foot, Y + STILT, [], true);
  const core = ringIn(G0, CS - 6, CD - 5, CS + 6, CD + 5);
  P.use(paint('#9c9a94', 0.1)); g.walls(core, Y + DECK, Y + STILT, 0, 0.8, 0.6);
  const cols = (len: number) => { const m = Math.max(2, Math.round(len / 9)); return Array.from({ length: m + 1 }, (_, i) => 0.7 + ((len - 1.4) * i) / m); };
  const a0 = s0 + FLARE, a1 = s1 - FLARE, b0 = d0 + FLARE, b1 = d1 - FLARE, us = cols(a1 - a0), vs = cols(b1 - b0);
  P.use(paint(WHITE, 0.06));
  const all = F_FRONT | F_BACK | F_LEFT | F_RIGHT;
  us.forEach((u, i) => vs.forEach((v, j) => {
    if (i > 0 && j > 0 && i < us.length - 1 && j < vs.length - 1) return;
    if (P.far && (i % (us.length - 1) || j % (vs.length - 1))) return;
    const h = P.far ? 1.1 : 0.7;
    g.box(G0, a0 + u - h, DECK, b0 + v - h, a0 + u + h, STILT, b0 + v + h, all, 0.8);
  }));
  if (P.far) return;
  P.use(paint('#aeaca6', 0.1));
  const step = P.near ? 3 : 6;
  for (let u = a0; u <= a1 + 0.01; u += (a1 - a0) / Math.round((a1 - a0) / step)) g.box(G0, u - 0.2, STILT - 0.8, b0, u + 0.2, STILT, b1, F_LEFT | F_RIGHT | F_BOTTOM, 0.6);
  for (let v = b0; v <= b1 + 0.01; v += (b1 - b0) / Math.round((b1 - b0) / step)) g.box(G0, a0, STILT - 0.8, v - 0.2, a1, STILT, v + 0.2, F_FRONT | F_BACK | F_BOTTOM, 0.6);
  if (P.near) {
    g.light('#ffe8c8', 1.2);
    for (const u of [0.15, 0.5, 0.85]) for (const v of [0.12, 0.88]) P.ceil(G0, a0 + (a1 - a0) * u - 0.6, b0 + (b1 - b0) * v - 0.15, a0 + (a1 - a0) * u + 0.6, b0 + (b1 - b0) * v + 0.15, STILT - 0.85, 1, 1);
  }
}

export default tower({
  ids: [ID],
  build(ctx, base) {
    const part = ctx.parts.find((p) => p.id === PART);
    // Runtime cuts and the podium on its own go through the usual kit.
    if (!part || part !== ctx.b.parts[part.index] || !hasSite(ctx.b)) { base(); return; }
    const slot = ctx.g.baseSlot;
    buildSite(calmContext(ctx));
    ctx.hostFrom = undefined;
    build(ctx, part);
    ctx.g.baseSlot = slot;
  },
});
