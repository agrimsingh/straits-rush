// Shared plan of Lau Pa Sat. Pure data, safe for the sim.
// Local -Z faces Cross Street (NNE), +Z faces Boon Tat Street. Face frame k: u across the face, d outward.
import { rng, type Vec2, type Vec3 } from '../_kit/meta';
import { INSIDE, TRACK } from './route';

export type P2 = [number, number];
export const ORIGIN: Vec3 = [-288.5, 4, 266.0];
export const ROT = (-31.5 * Math.PI) / 180;

export const FLOOR = 0.02;
export const T = Math.tan(Math.PI / 8);
/** Outer eave apothem, arm half width, pitch, eave height. The eave is lifted about 0.7 m over the measured 5.5 m for race headroom. */
export const A = 34.6, G = 6.0, PITCH = 0.72, E = 6.25;
export const R = A - G, INNER = R - G, RIDGE = E + G * PITCH;
export const COLLINE = 32.8;
export const DRUM = 9.0, DRUM_EAVE = 9.9, DRUM_Y = 12.6, DECK = 15.6;
export const LANT = 2.55, LANT_Y0 = 15.8, LANT_Y1 = 20.5;
export const CLK = 1.4, CLK_Y = 24.6, TOP = 30.8;
/** Apothem of the central kiosk, set a little west of centre to clear the corridor. */
export const KIOSK = 4.1, KIOSK_X = -1.3;

export const roofY = (q: number) => E + PITCH * (G - q);
/** Distance in plan from the nearest ridge. */
export function ridgeDist(x: number, z: number): number {
  const ang = Math.atan2(x, z), k = Math.round(ang / (Math.PI / 4));
  const [u, d] = toFace(k, x, z);
  return Math.min(Math.abs(u), Math.abs(d - R));
}
export const octDist = (x: number, z: number) => {
  const ax = Math.abs(x), az = Math.abs(z);
  return Math.max(ax, az, (ax + az) * Math.SQRT1_2);
};

export const faceRot = (k: number) => (k * Math.PI) / 4;
export function toPlan(k: number, u: number, d: number): P2 {
  const a = faceRot(k), c = Math.cos(a), s = Math.sin(a);
  return [u * c + d * s, -u * s + d * c];
}
export function toFace(k: number, x: number, z: number): P2 {
  const a = faceRot(k), c = Math.cos(a), s = Math.sin(a);
  return [x * c - z * s, x * s + z * c];
}
export const octRing = (a: number, phase = 0): P2[] => Array.from({ length: 8 }, (_, i) => toPlan(i + 0.5 + phase, 0, a / Math.cos(Math.PI / 8)));

// ---------- race route ----------
/** Published width (the track is 12.1–12.7 m inside) and headroom. */
export const LANE = 12.5, CLEAR = 6.0, CEIL = CLEAR;
export const isRoute = (k: number) => k % 4 === 0;
export const ROUTE: P2[] = TRACK.slice(INSIDE[0] - 2, INSIDE[1] + 3).map(([x, z]) => [x, z]);

const SEG = TRACK.slice(0, -1).map((a, i) => {
  const b = TRACK[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  return { x: a[0], z: a[1], dx, dz, l, l2: l * l, w0: a[2], w1: b[2], x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) };
});
/** Metres outside the edge of the driven corridor (negative inside), capped at 20. */
export function edgeDist(x: number, z: number): number {
  let best = 20;
  for (const s of SEG) {
    const r = best + 8;
    if (x < s.x0 - r || x > s.x1 + r || z < s.z0 - r || z > s.z1 + r) continue;
    const t = Math.max(0, Math.min(1, ((x - s.x) * s.dx + (z - s.z) * s.dz) / s.l2));
    const ex = s.x + s.dx * t - x, ez = s.z + s.dz * t - z, d = Math.sqrt(ex * ex + ez * ez) - (s.w0 + (s.w1 - s.w0) * t);
    if (d < best) best = d;
  }
  return best;
}
/** Clear margin kept beside the corridor. */
export const KEEP = 0.6;

/** Point beside the corridor: `i` is a fractional sample index, `side` +1 right of travel, `off` metres beyond the edge. */
export function beside(i: number, side: number, off: number): P2 {
  const j = Math.max(0, Math.min(SEG.length - 1, Math.floor(i))), t = i - j, s = SEG[j];
  // right of travel (dx, dz) is (-dz, dx)
  const w = side * (s.w0 + (s.w1 - s.w0) * t + off) / s.l;
  return [s.x + s.dx * t - s.dz * w, s.z + s.dz * t + s.dx * w];
}
/** Range of u on face k at depth d covered by the corridor plus `pad`. */
export function gateSpan(k: number, d: number, pad = KEEP): [number, number] {
  let lo = 99, hi = -99;
  for (let u = -16; u <= 16; u += 0.1) if (edgeDist(...toPlan(k, u, d)) < pad) { lo = Math.min(lo, u); hi = Math.max(hi, u); }
  return [lo, hi];
}

// ---------- structure ----------
export const colU = (_k: number) => 3.8;
export const BAYS = [17.8, 22.8, 27.8, COLLINE];

export interface Column { x: number; z: number; k: number; u: number; d: number; top: number; tall?: boolean; hung?: boolean }
export const COLUMNS: Column[] = [];
const addCol = (c: Column) => { c.hung = edgeDist(c.x, c.z) < KEEP; COLUMNS.push(c); };
/** Gate posts flanking the corridor where it crosses the column line, in face coords. */
export const GATES: Record<number, [number, number]> = {};
for (const k of [0, 4]) {
  const [a0, a1] = gateSpan(k, COLLINE - 0.4, KEEP + 0.15), [b0, b1] = gateSpan(k, COLLINE + 0.4, KEEP + 0.15);
  GATES[k] = [Math.min(a0, b0), Math.max(a1, b1)];
}
for (let k = 0; k < 8; k++) {
  for (const s of [-1, 1]) {
    for (const d of BAYS) {
      const u = s * colU(k), [x, z] = toPlan(k, u, d);
      addCol({ x, z, k, u, d, top: Math.min(roofY(ridgeDist(x, z)), E + 2.2) });
    }
    // intermediate column on the outer line, or the post beside the race gate
    const u = isRoute(k) ? GATES[k][s < 0 ? 0 : 1] : s * 8.4, [x, z] = toPlan(k, u, COLLINE);
    addCol({ x, z, k, u, d: COLLINE, top: roofY(ridgeDist(x, z)) });
  }
  { const d = (COLLINE) / Math.cos(Math.PI / 8), [x, z] = toPlan(k + 0.5, 0, d); addCol({ x, z, k, u: COLLINE * T, d: COLLINE, top: roofY(ridgeDist(x, z)) }); }
  { const d = INNER / Math.cos(Math.PI / 8) + 0.6, [x, z] = toPlan(k + 0.5, 0, d); addCol({ x, z, k, u: 0, d, top: roofY(ridgeDist(x, z)) }); }
  { const [x, z] = toPlan(k + 0.5, 0, DRUM / Math.cos(Math.PI / 8)); addCol({ x, z, k, u: DRUM * T, d: DRUM, top: DECK - 3.2, tall: true }); }
}

/** Wells crossed by the route have a raised cover for headroom. Well w lies between faces w and w+1. */
export const wellRaised = (w: number) => w >= 0 && w <= 3;

// ---------- stalls ----------
export interface Rect { x: number; z: number; w: number; d: number; rot: number }
export interface Stall extends Rect { id: number; out: boolean; near?: boolean }
export const STALLS: Stall[] = [];
/** Collision footprints of the furniture. */
export const BLOCKS: { ring: P2[]; kind: 'stall' | 'seat' | 'bed' }[] = [];
/** Solid service cores filling the wedges behind back-to-back stalls. */
export const CORES: P2[][] = [];
/** Stall runs, kept for the distant LOD. */
export const RUNS: Rect[] = [];

/** Rect in a face frame spanning u0..u1, d0..d1; its +z (front) faces direction `dir`. */
type Dir = '+u' | '-u' | '+d' | '-d';
const TURN: Record<Dir, number> = { '+d': 0, '+u': Math.PI / 2, '-d': Math.PI, '-u': -Math.PI / 2 };
export function rect(k: number, u0: number, u1: number, d0: number, d1: number, dir: Dir): Rect {
  const [x, z] = toPlan(k, (u0 + u1) / 2, (d0 + d1) / 2), du = Math.abs(u1 - u0), dd = Math.abs(d1 - d0);
  const side = dir === '+u' || dir === '-u';
  return { x, z, w: side ? dd : du, d: side ? du : dd, rot: faceRot(k) + TURN[dir] };
}
export const inRect = (r: Rect, a: number, b: number): P2 => {
  const c = Math.cos(r.rot), s = Math.sin(r.rot);
  return [r.x + a * c + b * s, r.z - a * s + b * c];
};
export const corners = (r: Rect, pad = 0): P2[] => {
  const hw = r.w / 2 + pad, hd = r.d / 2 + pad;
  return [inRect(r, -hw, -hd), inRect(r, hw, -hd), inRect(r, hw, hd), inRect(r, -hw, hd)];
};
/** Whether no part of a polygon's outline comes within `keep` of the corridor edge. */
export function clearOf(ring: readonly P2[], keep = KEEP): boolean {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let j = 0; j < n; j++) if (edgeDist(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n) < keep) return false;
  }
  return true;
}
function hull(pts: P2[]): P2[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: P2[]) => { const h: P2[] = []; for (const v of q) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}
/** Split a run into n stalls. */
function addRun(r: Rect, n: number, out = false): P2[] {
  const near = edgeDist(r.x, r.z) < 9;
  for (let i = 0; i < n; i++) { const [x, z] = inRect(r, ((i + 0.5) / n - 0.5) * r.w, 0); STALLS.push({ ...r, x, z, w: r.w / n, id: STALLS.length, out, near }); }
  RUNS.push(r);
  return corners(r);
}
function run(k: number, s: number, d0: number, d1: number, n: number): P2[] {
  const f = colU(k) + 0.45, depth = Math.min(3.4, d0 * T - f - 0.1);
  return addRun(rect(k, s * f, s * (f + depth), d0, d1, s > 0 ? '-u' : '+u'), n);
}
/** Run of stalls following the corridor between samples i0 and i1, facing it. */
function laneRun(i0: number, i1: number, side: number, n: number, gap = 1.7, depth = 3.2) {
  const a = beside(i0, side, gap + depth / 2), b = beside(i1, side, gap + depth / 2);
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  // front looks back toward the corridor
  const nx = (side * dz) / len, nz = (-side * dx) / len;
  const r: Rect = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, w: len, d: depth, rot: Math.atan2(nx, nz) };
  for (let i = 0; i < 20 && !clearOf(corners(r, 0.3), KEEP + 0.5); i++) { r.x -= nx * 0.15; r.z -= nz * 0.15; }
  BLOCKS.push({ ring: addRun(r, n), kind: 'stall' });
}

const D1 = 26.0;
const TAKEN = new Set([0, 1, 2, 3, 4, 7]);
for (let w = 0; w < 8; w++) {
  if (TAKEN.has(w)) continue;
  const k2 = (w + 1) % 8, a0 = 16.0;
  const core = [toPlan(w, colU(w) + 2.5, a0), toPlan(w, colU(w) + 2.5, D1), toPlan(k2, -colU(k2) - 2.5, D1), toPlan(k2, -colU(k2) - 2.5, a0)];
  CORES.push(core);
  BLOCKS.push({ ring: hull([...run(w, 1, a0, D1, 3), ...run(k2, -1, a0, D1, 3), ...core]), kind: 'stall' });
}
// Stalls lining the outside of the bend, with a gap that opens a view down the Raffles Quay aisle.
const M = (INSIDE[0] + INSIDE[1]) / 2;
laneRun(M - 10.4, M - 6.2, 1, 3);
laneRun(M - 5.8, M - 1.6, 1, 3);
laneRun(M + 1.6, M + 5.8, 1, 3);
laneRun(M + 6.2, M + 10.4, 1, 3);
// Inside of the bend: short runs that leave the kiosk in view.
laneRun(M - 11.4, M - 7.4, -1, 3);
laneRun(M + 7.6, M + 11.6, -1, 3);
/** Stall runs as first laid out; loose fixtures are still placed from these. */
export const LAID_RUNS: Rect[] = RUNS.slice();
/** The first stall of the last run gives way to seating. Other stalls keep their ids. */
export const OPENED: Stall = STALLS.splice(27, 1)[0];
{
  const r = RUNS[RUNS.length - 1], [x, z] = inRect(r, OPENED.w / 2, 0), cut = { ...r, x, z, w: r.w - OPENED.w };
  RUNS[RUNS.length - 1] = cut;
  BLOCKS[BLOCKS.length - 1] = { ring: corners(cut), kind: 'stall' };
}

/** Offset of the transfer frame posts beyond the corridor edge. */
export const ARCH_OFF = 1.0;

// ---------- seating ----------
export interface Table { x: number; z: number; rot: number; long: boolean; tone: number }
export const TABLES: Table[] = [];
const rand = rng('lau-pa-sat-tables');
/** Put tables in a rect; returns its outline, trimmed clear of the lane, or null. */
function seats(r: Rect, longStyle: boolean, rot90 = false, tone = Math.floor(rand() * 4)): P2[] | null {
  let cur = r;
  for (let i = 0; i < 10 && !clearOf(corners(cur), KEEP + 0.4); i++) {
    const sg = edgeDist(...inRect(cur, cur.w / 2, 0)) < edgeDist(...inRect(cur, -cur.w / 2, 0)) ? -1 : 1;
    const [x, z] = inRect(cur, sg * 0.5, 0);
    cur = { ...cur, w: cur.w - 1, x, z };
    if (cur.w < 2.2) return null;
  }
  if (!clearOf(corners(cur), KEEP + 0.4)) return null;
  const su = longStyle ? 2.4 : 2.2, sv = longStyle ? 2.0 : 2.2;
  const Wd = rot90 ? cur.d : cur.w, Dp = rot90 ? cur.w : cur.d;
  const nu = Math.max(1, Math.floor(Wd / su + 0.3)), nv = Math.max(1, Math.floor(Dp / sv + 0.3));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    let a = ((i + 0.5) / nu - 0.5) * Wd + (rand() - 0.5) * 0.1, b = ((j + 0.5) / nv - 0.5) * Dp + (rand() - 0.5) * 0.1;
    if (rot90) [a, b] = [b, a];
    const [x, z] = inRect(cur, a, b);
    TABLES.push({ x, z, rot: cur.rot + (rot90 ? Math.PI / 2 : 0) + (longStyle ? 0 : (rand() - 0.5) * 0.2), long: longStyle, tone });
  }
  return corners(cur);
}
const seatBlock = (...rs: (P2[] | null)[]) => { const p = rs.filter((q): q is P2[] => !!q).flat(); if (p.length) BLOCKS.push({ ring: hull(p), kind: 'seat' }); };

/** Wedges whose outer ring has street-facing stalls. */
export const STREET = new Set([1, 4, 7]);
/** Planter troughs along the outer bays. */
export const TROUGHS: Rect[] = [];
// Outer ring: paired across each corner so that one block serves both halves.
for (let w = 0; w < 8; w++) {
  const street = STREET.has(w), pts: P2[] = [];
  for (const s of [1, -1]) {
    const k = s > 0 ? w : (w + 1) % 8;
    const u0 = isRoute(k) ? Math.abs(GATES[k][s < 0 ? 0 : 1]) + 0.9 : colU(k) + 0.8;
    if (!street) {
      if (30.3 * T - u0 < 2.4) continue;
      const got = seats(rect(k, s * u0, s * 30.3 * T, 28.2, 32.4, '+d'), w % 2 === 0, false, w % 4);
      if (!got) continue;
      pts.push(...got);
      const tr = rect(k, s * u0, s * (COLLINE * T - 0.5), COLLINE + 0.25, COLLINE + 0.85, '+d');
      if (clearOf(corners(tr), KEEP + 0.6)) { TROUGHS.push(tr); pts.push(...corners(tr)); }
      continue;
    }
    const u1 = 28.9 * T;
    if (u1 - u0 < 2.6) continue;
    pts.push(...addRun(rect(k, s * u0, s * u1, 28.9, 32.0, '+d'), Math.max(1, Math.round((u1 - u0) / 3.8)), true));
  }
  if (pts.length) BLOCKS.push({ ring: hull(pts), kind: street ? 'stall' : 'seat' });
}
for (let k = 1; k < 8; k++) {
  if (isRoute(k)) continue;
  if (k !== 2) seatBlock(seats(rect(k, -2.0, 2.0, k === 1 || k === 3 ? 23.5 : 19.0, 27.0, '+d'), true, true));
}
// Loose groups in the open centre, clear of the lane.
for (const [k, u, d] of [[2, 0, 21.5], [5, 0, 13.4], [6, 0, 13.4], [7, 0, 13.6], [6.5, 0, 9.2], [5.5, 0, 9.2]]) {
  const [x, z] = toPlan(k, u, d);
  seatBlock(seats({ x, z, w: d < 10 ? 4.4 : 6.4, d: d < 10 ? 2.2 : 4.2, rot: faceRot(k) }, false));
}

/** Pendant lamps [x, y, z, hanging point]. */
export const LAMPS: [number, number, number, number][] = [];
export const FANS: [number, number, number][] = [];
const ceilAt = (x: number, z: number) => roofY(Math.min(G, ridgeDist(x, z))) - 0.2;
for (let k = 0; k < 8; k++) {
  for (const [i, d] of [15.3, 20.3, 25.3, 30.3].entries()) {
    if (i === 2) { const [x, z] = toPlan(k, 0, d); FANS.push([x, edgeDist(x, z) < 2.8 ? CEIL + 1.0 : 5.8, z]); continue; }
    for (const s of [-1, 1]) { const [x, z] = toPlan(k, s * 1.6, d); LAMPS.push([x, edgeDist(x, z) < 1.2 ? CEIL + 0.9 : 5.0, z, ceilAt(x, z)]); }
  }
  for (const s of [-1, 1]) { const [x, z] = toPlan(k, s * 9.5, 29.8); LAMPS.push([x, edgeDist(x, z) < 1.2 ? CEIL + 0.9 : 4.8, z, ceilAt(x, z)]); }
}
for (let i = INSIDE[0] + 2; i < INSIDE[1] - 1; i += 3) for (const s of [-1, 1]) {
  const [x, z] = beside(i, s, -3);
  const c = ceilAt(x, z);
  if (c > CEIL + 1.6) LAMPS.push([x, CEIL + 0.8, z, c]);
}

// Fill the gaps those lamps leave along the corridor, hanging from the transfer frames.
for (let i = INSIDE[0] + 1; i < INSIDE[1]; i += 1) for (const s of [-1, 1]) {
  const [x, z] = beside(i, s, -3.2);
  if (LAMPS.some((l) => Math.hypot(l[0] - x, l[2] - z) < 5.5)) continue;
  LAMPS.push([x, CEIL + 0.5, z, Math.max(ceilAt(x, z), CEIL + 1.2)]);
}

// ---------- outside ----------
export interface Annex { k: number; u: number; d: number; w: number; len: number; eave: number }
/** Dimensions in the annex's own frame: w along u, len along d. */
export const ANNEXES: Annex[] = [
  { k: 1, u: -1.5, d: 39.8, w: 13, len: 7.4, eave: 3.5 },
  { k: 7, u: 3.2, d: 42.6, w: 16.5, len: 8.6, eave: 3.7 },
];
export const annexRect = (a: Annex): Rect => rect(a.k, a.u - a.w / 2, a.u + a.w / 2, a.d - a.len / 2, a.d + a.len / 2, '+d');
export const PAVILION = toPlan(3, -4, 42.3);
export const PAVILION_R = 3.4;

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const rr = (ring: readonly Vec2[]): P2[] => ring.map(([x, z]) => [r2(x), r2(z)]);

// ---------- forecourt ----------
/** Extent of the paved apron, inside the surrounding kerbs. */
export const APRON = { x0: -39.3, x1: 39.3, z0: -43, z1: 45, cut: 52.5 };
export const APRON_Y = 0.01;
export const APRON_RING: P2[] = (() => {
  const { x0, x1, z0, z1, cut } = APRON, c = cut * Math.SQRT2;
  return [[x1, c - x1], [x1, -(c - x1)], [c + z0, z0], [-(c + z0), z0], [x0, -(c + x0)], [x0, c + x0], [-(c - z1), z1], [c - z1, z1]];
})();
const inApron = (x: number, z: number, m = 0) => x > APRON.x0 + m && x < APRON.x1 - m && z > APRON.z0 + m && z < APRON.z1 - m && (Math.abs(x) + Math.abs(z)) * Math.SQRT1_2 < APRON.cut - m;
/** Paved ground inside the city's verges. */
export const onPaving = (x: number, z: number, m = 0) => x > -35.6 + m && x < 41.3 - m && z > -40.6 + m && z < 44.6 - m;
const free = (r: Rect, pad = 1.2) => {
  if (!corners(r).every(([x, z]) => inApron(x, z, 0.1) && onPaving(x, z, 0.3)) || !clearOf(corners(r), 1.6)) return false;
  if (Math.hypot(r.x - PAVILION[0], r.z - PAVILION[1]) < PAVILION_R + Math.max(r.w, r.d) / 2 + pad) return false;
  return !ANNEXES.some((a) => { const [u, d] = toFace(a.k, r.x, r.z); return Math.abs(u - a.u) < a.w / 2 + r.w / 2 + pad && Math.abs(d - a.d) < a.len / 2 + r.d / 2 + pad; });
};
/** Low plinth around the six pedestrian gates: height and outer edge. */
export const PLINTH = 0.3, PLINTH_D = A + 0.6, PLINTH_IN = COLLINE + 1.0;
/** Raised planting beds on the forecourt. */
export const BEDS: Rect[] = [];
/** Parasol tables on the forecourt. */
export const PARASOLS: Rect[] = [];
/** Hawker carts on the forecourt, front facing out. */
export const CARTS: Rect[] = [];
const placed: Rect[] = [];
const apart = (a: Rect, b: Rect, gap: number) => {
  const inside = (p: P2, r: Rect) => { const c = Math.cos(r.rot), s = Math.sin(r.rot), dx = p[0] - r.x, dz = p[1] - r.z; return Math.abs(dx * c - dz * s) < r.w / 2 + gap && Math.abs(dx * s + dz * c) < r.d / 2 + gap; };
  return !corners(a).some((p) => inside(p, b)) && !corners(b).some((p) => inside(p, a)) && !inside([a.x, a.z], b) && !inside([b.x, b.z], a);
};
const put = (list: Rect[], r: Rect, pad = 1.0) => {
  if (!free(r, pad) || !corners(r).every(([x, z]) => octDist(x, z) > PLINTH_D + 0.5) || !placed.every((o) => apart(o, r, 0.5))) return false;
  list.push(r); placed.push(r); return true;
};
const first = (list: Rect[], k: number, s: number, w: number, d: number, at: number[][]) => at.some(([u, dd]) => put(list, rect(k, s * u - w / 2, s * u + w / 2, dd - d / 2, dd + d / 2, '+d')));
/** Candidate spots fanning out from a gate. */
const spots = (d0: number, u0 = 7.5) => [0, 1.5, 3, 5, 7, 9].flatMap((dd) => [0, 2, 4, 6, 8, 10, 12, -1.5].map((du) => [u0 + du, d0 + dd]));
for (let k = 0; k < 8; k++) for (const s of [-1, 1]) {
  if (isRoute(k)) first(BEDS, k, s, 6, 1.2, [[10, 43.6], [12, 43.6], [14, 43.6], [22, 39.4], [25, 39.4]]);
  else first(BEDS, k, s, 4.5, 1.3, spots(38, 12)) || first(BEDS, k, s, 3.2, 1.2, spots(37.4, 8));
}
for (let k = 0; k < 8; k++) for (const s of [-1, 1]) {
  if (isRoute(k)) {
    first(CARTS, k, s, 2.6, 1.4, [[8.5, 37.2], [11.5, 37.2], [13, 37.2], [15, 37.2], ...spots(37.2, 12)]);
    first(PARASOLS, k, s, 2.6, 2.6, [[9, 40.8], [13, 38.6], [16, 38.6], [18, 37.4], [17, 41.5]]);
    first(PARASOLS, k, s, 2.6, 2.6, [[13, 40.8], [17, 40.6], [20, 38.6], [22, 37.4], [17, 42.5]]);
    continue;
  }
  if ((k + (s > 0 ? 1 : 0)) % 2) first(CARTS, k, s, 2.6, 1.4, spots(37.2));
  else first(PARASOLS, k, s, 2.6, 2.6, spots(37.6));
  if (k % 2) first(s > 0 ? PARASOLS : CARTS, k, s, 2.6, s > 0 ? 2.6 : 1.4, spots(42).filter(([, d]) => d < 46));
}
// One collider per cluster of forecourt furniture.
for (let k = 0; k < 8; k++) for (const s of [-1, 1]) {
  const mine = placed.filter((r) => Math.abs(r.rot - faceRot(k)) < 1e-6 && toFace(k, r.x, r.z)[0] * s > 0);
  const groups: Rect[][] = [];
  for (const r of mine) { const g = groups.find((q) => q.some((o) => !apart(o, r, 1.2)) && clearOf(hull([...q, r].flatMap((o) => corners(o))), 1.5)); if (g) g.push(r); else groups.push([r]); }
  for (const g of groups) BLOCKS.push({ ring: hull(g.flatMap((o) => corners(o, -0.1))), kind: g.every((o) => BEDS.includes(o)) ? 'bed' : 'seat' });
}
