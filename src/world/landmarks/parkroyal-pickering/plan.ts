// Plan and levels of PARKROYAL COLLECTION Pickering. Pure data shared by meta, geometry, bake and planting.
// Local frame: +x runs east-south-east toward South Bridge Road, -z faces Upper Pickering Street and Hong Lim Park.
import { rng, type Vec2, type Vec3 } from '../_kit/pure';

export type P2 = [number, number];
export const ORIGIN: Vec3 = [-748.94, 4, -292.96];
export const ROT = -0.5012;
export const FRAME = { origin: ORIGIN, rotationY: ROT };

// ---------- levels ----------
export const TOP = 89;
/** Floor to floor in the guest wings. */
export const FL = 3.8;
/** Floor of level 6, the lowest guest floor. */
export const L6 = 37.6;
/** Underside of the glazed wings. */
export const SOFFIT = 36.8;
export const FLOORS = 12;
/** Roof of the wings, inside the glazed screen. */
export const ROOF = L6 + FLOORS * FL;
/** Roof of the linking blocks. */
export const LINK_ROOF = L6 + 11 * FL;
/** Level 5 garden deck on the podium. */
export const DECK = 26.5;
/** Underside of the car park podium over the colonnade. */
export const UNDER = 15.0;
/** Lowest stepped layer hanging under the podium. */
export const UNDER_LOW = 11.0;
export const floorY = (k: number) => L6 + k * FL;

// ---------- plan ----------
export const ZF = -16.6, ZB = 16.6;
export const WINGS: readonly [number, number][] = [[-44.75, -27.6], [7.0, 24.15], [58.7, 75.85]];
/** Linking blocks between the wings. */
export const LZ0 = 2.0, LZ1 = 11.25;
/** Open-air corridors occupy the rear strip of each link. */
export const CORR = 2.3;
export const COURTS: readonly [number, number][] = [[WINGS[0][1], WINGS[1][0]], [WINGS[1][1], WINGS[2][0]]];
export const SITE = { x0: -79.3, x1: 79.2, z0: -16.6, z1: 16.6 };

/** Lift and stair cores under the wings: [x0, x1, z0, z1]. */
export const CORES: readonly [number, number, number, number][] = [[-35.6, -29.0, 3.4, 10.0], [10.4, 20.6, 2.0, 11.2], [60.0, 66.6, 3.3, 10.0]];

export const COL_R = 0.56;
/** Columns carrying the wings over the garden deck, on the surveyed OSM grid. */
export const UPPER_COLS: P2[] = [];
/** Columns through the rear sky gardens. */
export const REAR_COLS: P2[] = [];
WINGS.forEach(([a, b], i) => {
  const xs = [a + 0.75, (a + b) / 2, b - 0.75];
  for (const z of [ZF + 0.8, -6.2, 2.8, 11.9, ZB - 0.8]) for (const x of xs) {
    // The middle wing stands on a full-width service core behind its second row.
    if (i === 1 && z > 0) continue;
    if (CORES.some((c) => x > c[0] - 0.5 && x < c[1] + 0.5 && z > c[2] - 0.5 && z < c[3] + 0.5)) continue;
    UPPER_COLS.push([x, z]);
  }
});
/** Rear block of the middle core, full width of the wing. */
export const CORE_REAR: [number, number, number, number] = [7.0, 24.15, 11.2, 16.5];
COURTS.forEach(([a], c) => {
  for (let i = 0; i < 5; i++) UPPER_COLS.push([a + 5.1 + i * 6.08, LZ0 + 0.8]);
  for (const u of [6, 22]) REAR_COLS.push([c ? COURTS[c][1] - u : a + u, LZ1 + 1.5]);
});

// ---------- curves ----------
/** Open polyline whose outside lies to the right of travel seen from above (the kit's wall convention). */
export interface Edge { p: P2[]; n: P2[]; s: number[]; len: number; flip?: boolean }

/** `flip` puts the outside on the left of travel, for podium edges measured from west to east. */
export function edge(p: P2[], flip = false): Edge {
  const s = [0], n: P2[] = [];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    n.push(flip ? [dz / l, -dx / l] : [-dz / l, dx / l]);
  }
  return { p, n, s, len: s[s.length - 1], flip };
}

/** Round the corners of a polyline (Chaikin), keeping its ends. */
export function soften(p: readonly Vec2[], it = 2): P2[] {
  let q = p.map((v) => [v[0], v[1]] as P2);
  for (let k = 0; k < it; k++) {
    const o: P2[] = [q[0]];
    for (let i = 0; i < q.length - 1; i++) {
      const a = q[i], b = q[i + 1];
      if (i > 0) o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < q.length - 2) o.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    o.push(q[q.length - 1]);
    q = o;
  }
  return q;
}

/** Round each corner of a polyline with a fixed radius, keeping straight runs straight. */
export function fillet(p: readonly Vec2[], r: number, n = 4): P2[] {
  const o: P2[] = [[p[0][0], p[0][1]]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], c = p[i], d = p[i + 1];
    const la = Math.hypot(a[0] - c[0], a[1] - c[1]), ld = Math.hypot(d[0] - c[0], d[1] - c[1]);
    if (la < 1e-3 || ld < 1e-3) continue;
    const k = Math.min(r, la / 2, ld / 2);
    const s = [c[0] + ((a[0] - c[0]) / la) * k, c[1] + ((a[1] - c[1]) / la) * k], e = [c[0] + ((d[0] - c[0]) / ld) * k, c[1] + ((d[1] - c[1]) / ld) * k];
    for (let j = 0; j <= n; j++) {
      const t = j / n, u = 1 - t;
      o.push([u * u * s[0] + 2 * u * t * c[0] + t * t * e[0], u * u * s[1] + 2 * u * t * c[1] + t * t * e[1]]);
    }
  }
  o.push([p[p.length - 1][0], p[p.length - 1][1]]);
  return o;
}

/** Resample a polyline at roughly `step` metres. */
export function resample(p: readonly Vec2[], step: number): P2[] {
  const e = edge(p as P2[]), n = Math.max(1, Math.round(e.len / step)), out: P2[] = [];
  for (let i = 0; i <= n; i++) { const q = at(e, (e.len * i) / n); out.push([q.x, q.z]); }
  return out;
}

export function at(e: Edge, s: number, off = 0) {
  s = Math.min(e.len, Math.max(0, s));
  let i = 1;
  while (i < e.s.length - 1 && e.s[i] < s) i++;
  const t = (s - e.s[i - 1]) / (e.s[i] - e.s[i - 1] || 1);
  const a = e.p[i - 1], b = e.p[i], m = e.n[i - 1], k = e.n[i];
  let nx = m[0] + (k[0] - m[0]) * t, nz = m[1] + (k[1] - m[1]) * t;
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  return { x: a[0] + (b[0] - a[0]) * t + nx * off, z: a[1] + (b[1] - a[1]) * t + nz * off, nx, nz };
}

/** Part of an edge between two distances. */
export function slice(e: Edge, s0: number, s1: number): Edge {
  const a = at(e, s0), b = at(e, s1), p: P2[] = [[a.x, a.z]], n: P2[] = [[a.nx, a.nz]], s = [s0];
  e.s.forEach((v, i) => { if (v > s0 + 0.05 && v < s1 - 0.05) { p.push(e.p[i]); n.push(e.n[i]); s.push(v); } });
  p.push([b.x, b.z]); n.push([b.nx, b.nz]); s.push(s1);
  return { p, n, s, len: s1, flip: e.flip };
}

/** Offset an edge outward, with an optional clamp on each point. */
export function shift(e: Edge, d: number | ((i: number) => number), fix?: (p: P2, i: number) => P2): Edge {
  const p = e.p.map((q, i): P2 => { const k = typeof d === 'number' ? d : d(i); const r: P2 = [q[0] + e.n[i][0] * k, q[1] + e.n[i][1] * k]; return fix ? fix(r, i) : r; });
  return { p, n: e.n, s: e.s, len: e.len, flip: e.flip };
}

// ---------- sky terraces ----------
// Outlines traced from the OSM sky terraces, in metres from the court's west wall and out from the link.
const FRONT_A: P2[] = [[0.0, 17.3], [2.2, 17.3], [3.3, 17.3], [5.1, 13.4], [5.1, 12.1], [2.8, 8.6], [2.5, 7.1], [3.0, 5.3], [4.2, 4.0], [7.3, 1.9], [8.5, 1.7], [16.5, 3.2], [18.1, 3.2], [20.3, 2.6], [22.2, 2.6], [23.5, 3.1], [28.3, 6.2], [29.6, 7.7], [32.1, 16.5], [32.4, 17.0], [33.0, 17.4], [34.6, 17.3]];
const FRONT_B: P2[] = [[0.0, 17.3], [2.2, 17.3], [2.8, 16.8], [5.0, 8.6], [6.1, 6.5], [10.7, 3.5], [12.8, 2.7], [13.6, 2.7], [17.1, 3.4], [18.7, 3.3], [25.8, 1.9], [27.1, 2.1], [31.2, 4.8], [32.0, 6.3], [32.0, 8.1], [29.6, 12.2], [29.8, 13.9], [31.4, 17.3], [31.6, 17.4], [33.0, 17.4], [34.6, 17.3]];
const REAR_A: P2[] = [[0, 4.1], [7.6, 4.1], [8.3, 3.9], [9.3, 3.0], [10.0, 2.7], [14.5, 2.6], [15.1, 2.9], [16.3, 4.0], [16.9, 4.3], [27.0, 4.3], [27.5, 4.2], [28.5, 3.5], [29.0, 3.4], [30.5, 3.4], [31.5, 3.9], [31.9, 4.0], [34.6, 4.0]];
const REAR_B: P2[] = [[0, 4.4], [2.1, 4.4], [2.8, 4.2], [4.1, 3.4], [5.7, 3.4], [7.1, 4.2], [7.8, 4.3], [17.7, 4.4], [18.5, 4.0], [19.5, 3.1], [20.2, 2.8], [24.7, 2.8], [25.4, 3.2], [26.4, 4.1], [27.4, 4.5], [34.6, 4.5]];

export interface Terrace {
  court: number; tier: number; rear: boolean;
  /** Walking level of the terrace. */
  y: number;
  /** Smoothed outline at full resolution. */
  line: P2[];
  /** Corners closing the outline along the link. */
  back: [P2, P2];
  x0: number; x1: number;
}

function terrace(court: number, tier: number, rear: boolean): Terrace {
  const [x0, x1] = COURTS[court], w = x1 - x0;
  const src = rear ? (tier === 1 ? REAR_B : REAR_A) : [FRONT_A, FRONT_B, FRONT_A][tier];
  // The east court mirrors the west one.
  let pts = src.map(([u, d]): P2 => {
    const uu = ((court ? 34.6 - u : u) / 34.6) * w;
    return [x0 + uu, rear ? LZ1 + d + 0.6 : LZ0 - d];
  });
  // Outside on the right of travel: west to east at the rear, east to west at the front.
  if ((pts[0][0] < pts[pts.length - 1][0]) !== rear) pts = pts.reverse();
  const line = fillet(pts, rear ? 0.9 : 1.4);
  const zb = rear ? LZ1 : LZ0;
  return { court, tier, rear, y: floorY(tier * 4), line, back: [[line[line.length - 1][0], zb], [line[0][0], zb]], x0, x1 };
}
export const TERRACES: Terrace[] = [];
for (let c = 0; c < 2; c++) for (let t = 0; t < 3; t++) for (const r of [false, true]) TERRACES.push(terrace(c, t, r));
/** Height of the planter lip above the terrace floor. */
export const LIP = 0.75;

/** Keep a point of a terrace inside its court. */
export function inCourt(t: Terrace, p: P2, margin = 0.6): P2 {
  const x = Math.min(t.x1, Math.max(t.x0, p[0]));
  return [x, t.rear ? Math.max(LZ1 + margin, p[1]) : Math.min(LZ0 - margin, p[1])];
}

// ---------- podium contours ----------
// The stratified edge runs from the west end along the front, round the east end, to the rear corner.
export const REAR_X = 72.5;
const PERIM: P2[] = [[SITE.x0, SITE.z0], [74.5, SITE.z0], [77.6, -15.8], [SITE.x1, -12.5], [SITE.x1, 12.5], [78.4, 15.6], [76, SITE.z1], [REAR_X, SITE.z1]];
export const PERIM_LINE = soften(PERIM, 3);

/** Angular bays cut into the contour: [centre s, half width, depth]. */
type Notch = [number, number, number];
function notches(seed: string, len: number, gap: number, depth: number): Notch[] {
  const R = rng(seed), out: Notch[] = [];
  for (let s = 8 + R() * gap; s < len - 6; s += gap * (0.7 + R() * 0.7)) out.push([s, 4 + R() * 7, depth * (0.5 + R() * 0.6)]);
  return out;
}
function cut(ns: Notch[], s: number) {
  let d = 0;
  for (const [c, h, k] of ns) {
    const a = Math.abs(s - c) - h;
    d = Math.max(d, k * Math.min(1, Math.max(0, 1 - a / (k * 1.0 + 0.5))));
  }
  return d;
}
const sat = (v: number) => Math.min(1, Math.max(0, v));

export interface Stratum { y0: number; y1: number; tone: number; inset: (s: number) => number; planted: boolean; group: number; slot: boolean }

const PLEN = edge(PERIM_LINE).len;
/** Distance along the perimeter of a front-facing x. */
export const sOfX = (x: number) => x - SITE.x0;
/** Deep notches under the two water cascades of the garden deck. */
export const CASCADES = [-19, 50.5];
/** Short recessed openings into the car park: [group, s0, s1]. */
export const SLOTS: [number, number, number][] = [];
for (const [g, xs] of [[2, [-66, -40, -8, 12, 36, 64, 88]], [4, [-56, -32, 0, 28, 60, 96]]] as [number, number[]][]) for (const x of xs) SLOTS.push([g, sOfX(x), sOfX(x) + 7]);

// Groups of strata. Long straight runs with a few angular steps; two groups carry short car park slots.
const GROUPS: { y0: number; y1: number; n: number; base: number; depth: number; fam: number; step: number }[] = [
  { y0: UNDER, y1: UNDER + 1.0, n: 2, base: 0.5, depth: 1.4, fam: 0, step: -0.3 },
  { y0: UNDER + 1.0, y1: 20.2, n: 6, base: 0.1, depth: 1.8, fam: 0, step: 0.06 },
  { y0: 20.2, y1: 21.1, n: 1, base: 0.9, depth: 1.8, fam: 0, step: 0 },
  { y0: 21.1, y1: 23.6, n: 4, base: 1.8, depth: 2.0, fam: 1, step: 0.1 },
  { y0: 23.6, y1: 24.4, n: 1, base: 2.6, depth: 2.0, fam: 1, step: 0 },
  { y0: 24.4, y1: DECK, n: 3, base: 3.4, depth: 1.6, fam: 2, step: 0.1 },
];
const TONES = [3, 1, 0, 3, 1, 2, 4, 1, 2, 0, 3, 1, 2, 3, 1, 3, 0];
export const STRATA: Stratum[] = [];
{
  let k = 0;
  const fam = [notches('pa', PLEN, 26, 1), notches('pb', PLEN, 22, 1), notches('pc', PLEN, 24, 1)];
  GROUPS.forEach((g, gi) => {
    for (let i = 0; i < g.n; i++, k++) {
      const h = (g.y1 - g.y0) / g.n, base = g.base + g.step * i, slot = gi === 2 || gi === 4;
      STRATA.push({
        y0: g.y0 + h * i, y1: gi === 5 && i === g.n - 1 ? DECK : g.y0 + h * (i + 1), tone: TONES[k], group: gi, slot, planted: i === g.n - 1 && (gi === 1 || gi === 3 || gi === 5),
        inset: (s) => {
          let d = base + cut(fam[g.fam], s + i * 0.35) * g.depth;
          if (slot) for (const q of SLOTS) if (q[0] === gi) d += 0.9 * sat(Math.min(s - q[1], q[2] - s) / 0.6 + 0.5);
          const x = s + SITE.x0;
          // Stepped cascade notches.
          for (const cx of CASCADES) d = Math.max(d, (3.0 + (g.y0 - UNDER) * 0.3 + i * 0.25) * sat((2.4 + (g.y0 - UNDER) * 0.2 - Math.abs(x - cx)) / 2.2 + 0.5));
          // Over the porte-cochere the lower courses are held back.
          if (gi === 0) d += 0.8 * sat((9 - Math.abs(x + 63.8)) / 3);
          // The east end is shallower, and the courses meet the flat rear wall cleanly.
          if (s > 150) d *= 1 - 0.55 * sat((s - 150) / 6);
          return Math.max(0.05, d) * sat((PLEN - s) / 6);
        },
      });
    }
  });
}
/** Outline of one stratum. */
export function stratumEdge(st: Stratum, step: number): Edge {
  const e = edge(resample(PERIM_LINE, step), true);
  const sm = e.s.map((s) => (st.inset(s - 0.4) + 2 * st.inset(s) + st.inset(s + 0.4)) / 4);
  const moved = shift(e, (i) => -sm[i]);
  const out = edge(moved.p, true);
  return { ...out, s: e.s, len: e.len };
}
/** Ring closing a perimeter edge along the rear and west sides. */
export const podiumRing = (e: Edge): P2[] => [...e.p, [SITE.x0, SITE.z1]];

// ---------- ground floor ----------
/** Enclosed ground floor: lobby at the west, restaurant to the east, back of house behind. */
export const GROUND = { x0: -46, x1: 62, z0: -7.6, z1: SITE.z1 };
/** Glazed frontage of the lobby and restaurant. */
export const GLAZE = { x0: -46, x1: 58, depth: 7.5, h: 5.4 };
/** Open garden court between lobby and restaurant. */
export const COURT_G = { x0: -6, x1: 11, z1: 2.5 };
/** Floor of the glazed second storey. */
export const UPPER_G = 7.0;
export const DROP: P2 = [-63.8, 2.5];
/** Water wall in front of the middle core, and the name sign in the street bed. */
export const WATERWALL = { x: 15.6, w: 8.6, z: -9.0 };
export const SIGN = { x: 15.6, w: 11.5, z: -16.7 };
/** Dark glass pergola at the east end. */
export const PERGOLA = { x0: 65, x1: 78.4, z0: -14.5, z1: 6.5, h: 3.4 };

/** Street colonnade on the 7.95 m structural grid. */
export const LOW_COLS: P2[] = [];
for (let i = -4; i <= 15; i++) {
  const x = -44 + i * 7.95;
  if (Math.abs(x - DROP[0]) > 5) LOW_COLS.push([x, -14.9]);
}
for (const z of [-6.2, 2.8, 11.9]) if (z < 10) LOW_COLS.push([75.2, z]);
LOW_COLS.push([67.3, -6.2], [67.3, 2.8]);
for (const [x, z] of [[-76, -6.2], [-76, 2.8], [-76, 12], [-52, -6.2], [-52, 2.8], [-52, 12], [-68, 15.4]] as P2[]) LOW_COLS.push([x, z]);

// ---------- deck ----------
export const POOL = { x0: -25, x1: -4, z0: 5, z1: 10 };
/** Reflecting water gardens around the cabanas. */
export const PONDS = [{ x0: -26, x1: 6, z0: -9.6, z1: 1.6 }, { x0: 25, x1: 57.5, z0: -9.6, z1: -4.5 }];
/** Birdcage cabanas: x, z, colour index. */
export const CABANAS: [number, number, number][] = [[-20.5, -8.5, 0], [-8.5, -4.6, 2], [-2, -4, 2], [25.8, -8.6, 0], [31, -8.6, 1], [46.5, -7.5, 2]];

/** Car park openings in the rear cladding: [x0, x1, y0, y1]. */
export const REAR_SLOTS: [number, number, number, number][] = [];
for (let x = -40; x < 58; x += 11.7) REAR_SLOTS.push([x, x + 6.3, 18.0, 19.6]);
for (let x = -34.6; x < 50; x += 23.4) REAR_SLOTS.push([x, x + 4.5, 22.2, 23.6]);
for (const y of [16.5, 19.5, 22.5]) for (const x of [70.0, 71.2]) REAR_SLOTS.push([x, x + 0.9, y, y + 0.7]);

export type RearKind = 'loading' | 'door' | 'recess' | 'vent' | 'shutter' | 'louvre' | 'stair' | 'hatch';
/** Openings on Upper Hokien Street, read from street imagery: [x0, x1, y0, y1, kind]. */
export const REAR_BAYS: [number, number, number, number, RearKind][] = [
  [-9, -1.8, 0, 4.5, 'loading'], [-1.2, 0.4, 0, 4.5, 'recess'], [-7.6, -3.6, 9.6, 10.8, 'vent'], [22.2, 23.4, 6.2, 7.4, 'hatch'],
  [27.6, 29.0, 0, 3.0, 'door'], [26.4, 27.6, 6.2, 7.4, 'hatch'], [37.6, 40.6, 4.6, 6.4, 'vent'],
  [46.2, 50.4, 0, 4.8, 'shutter'], [46.2, 50.4, 4.8, 6.4, 'vent'],
  [52.6, 55.8, 0, 4.6, 'louvre'], [52.6, 55.8, 5.6, 7.0, 'vent'],
  [57.4, 67.4, 0, 9.6, 'stair'], [67.8, 69.2, 0, 3.0, 'door'],
  ...[2.6, 5.4, 8.2, 11, 13.8].flatMap((y) => [70.0, 71.2].map((x): [number, number, number, number, RearKind] => [x, x + 0.9, y, y + 0.7, 'vent'])),
];
export const RECESS = 0.8;

/** Stepped layers hanging under the podium, from the outermost down. */
export const HANGING = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
  const ns = notches('h' + (i >> 1), 200, 22, 1.4);
  return { y0: UNDER - (i + 1) * 0.5, y1: UNDER - i * 0.5, tone: [2, 0, 3, 1, 4, 1, 2, 3][i], inset: (s: number) => 2.2 + i * 0.75 + cut(ns, s + i * 0.8) };
});
/** Outline of a hanging layer. The inset is eased round the east corner so the curve cannot fold. */
export function hangingEdge(i: number, step: number): Edge {
  const h = HANGING[i], out: P2[] = [];
  const cx = 66, cz = -4, k = 0.7;
  const front = (x: number) => SITE.z0 + h.inset(x - SITE.x0);
  const east = (z: number) => SITE.x1 - h.inset(170 + z) * k;
  for (let x = SITE.x0; x < cx; x += step) out.push([x, front(x)]);
  const rz = cz - front(cx), rx = east(cz) - cx, n = Math.max(3, Math.round(14 / step));
  for (let j = 0; j <= n; j++) { const a = (j / n) * Math.PI / 2; out.push([cx + Math.sin(a) * rx, cz - Math.cos(a) * rz]); }
  for (let z = cz + step; z < SITE.z1; z += step) out.push([east(z), z]);
  out.push([east(SITE.z1), SITE.z1 - 0.05]);
  return edge(out, true);
}
