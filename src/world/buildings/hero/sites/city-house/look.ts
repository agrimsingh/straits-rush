// Plan, heights, materials and cladding for City House, 36 Robinson Road (1983).
import { at, C, cross3, dot3, E, grid, hash, I, norm3, out3, S, sub3, tan3 } from './kit';
import type { HeroFrame, HeroMesh, HeroSurface, Hex, Lod, Vec2, Vec3 } from './kit';

/** u runs east toward Robinson Road, v runs south toward the rear lane. Cross Street is at -v. */
export const G = grid([-356.7, 197.07], [45.6, 26.8]);

// ---------- plan ----------
// Proportions are measured from photographs. The outline sits just inside the mapped site boundary.
export const PIER = 4.3, NBAY = 32, BAY = 1.28;
/** Ends of the straight Cross Street front, which are also the tower ends. */
export const TU1 = 26.4, TU0 = TU1 - 2 * PIER - NBAY * BAY;
export const FV = -10.5, RV = 9.9, WU = TU0 - 6.2, EU = TU1 + 6.0;
export const TRV = 9.8, TCH = 1.8, COREV = 2.0;
/** The chamfer of each tower end starts just behind the front of the pier. */
export const PREC = 0.5;
/** Each core wall starts this far inside the end face and runs out toward the rear at `CANG`, facing the front corner. */
export const CREC = 2.6, CANG = (35 * Math.PI) / 180;
/** How far the rear corner of a core stands outside the end face. */
export const COUT = (TRV - COREV) * Math.tan(CANG) - CREC;
export const WCH = -3.7, ECH = -3.7;
export const PODIUM: Vec2[] = [[WU, WCH], [WU, RV], [EU, RV], [EU, ECH], [TU1, FV], [TU0, FV]];
/** Column lines of the Cross Street podium, in curtain-wall bays from the east pier. */
export const COLS = [0, 4, 10, 16, 22, 28, 32];

// ---------- heights ----------
export const WALK = 0.06, FLR = 0.5;
export const CAN0 = 3.3, CAN1 = 4.1, CAN2 = 5.7;
export const SOF = 9.3, CHAM = 10.0, SL0 = 10.9, SL1 = 13.0, POD = 14.4;
export const ST = 3.4, NF = 19, TOP = POD + ST * NF;
export const BAND = TOP + 1.9, CROWN = TOP + 6.4, PARA = TOP + 1.8, CTOP = CROWN + 1.0;
/** Spandrel share of a ribbon storey. */
export const SPAND = 1.75;

// ---------- colour ----------
export function mix(a: Hex, k: number, warm = 0): Hex {
  const n = parseInt(a.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const w = [1 + warm, 1, 1 - warm];
  return '#' + c.map((v, i) => Math.max(0, Math.min(255, Math.round(v * k * w[i]))).toString(16).padStart(2, '0')).join('');
}

// Measured against photographs: a pale, faintly warm grey granite.
export const STONE = '#a6a29c';
export const GLASS = '#56626e', RGLASS = '#3e4e5c';
/** Daylight grading of the glass: the ribbons and the shaded mezzanine read much darker than the curtain wall. */
export const GRADE = { curtain: { gain: 0.75, chroma: 0.07, steady: 0.3 }, ribbon: { gain: 0.38 }, slot: { gain: 0.4, recess: [0.3, 0.6] as [number, number] }, shade: { gain: 0.3 } };

const stone = (k: number, warm: number, rough: number, o: Partial<HeroSurface> = {}) => S('granite', mix(STONE, k, warm), { rough, wear: 0.1, detail: 0.3, weather: 0.5, ...o });

/** Families of cladding panels. At LOD0 each panel shows one cell of a drawn tile sheet (see tiles.py). */
export interface Clad { base: HeroSurface; set: HeroSurface[]; worn: HeroSurface[]; cells: Vec2 }
function family(o: Partial<HeroSurface> = {}, k0 = 1, w0 = 0, tile = 'clad', cells: Vec2 = [8, 6]): Clad {
  // the sheet averages a little under white
  const sheet = (k: number, w: number, x: Partial<HeroSurface> = {}) => stone(k0 * k * 1.03, w0 + w, 0.6, { ...o, ...x, sculpt: tile });
  return {
    base: stone(k0, w0, 0.6, o),
    set: [sheet(1, 0), sheet(0.99, 0.004), sheet(1.01, -0.004)],
    worn: [sheet(0.97, 0.008, { wear: 0.25 }), sheet(0.98, 0.004, { wear: 0.2 })],
    cells,
  };
}
/** Faint spill of city light on the stone after dark. */
const AMBIENT = { glow: 0.012, glowColor: '#ffe2cc' };
export const CL = {
  out: family({ ...AMBIENT, glow: +(AMBIENT.glow * 1.2).toFixed(3), bounce: 0.2 }),
  /** The tower's own cladding, lifted a little in shade. */
  tower: family({ ...AMBIENT, bounce: 0.15 }),
  /** Under the overhang, where bounced daylight warms the stone. */
  in: family({ indoor: 0.1 }, 0.84, 0.1),
  /** The sheltered side walls of the west end. */
  wall: family({ indoor: 0.06 }, 0.72, 0.13),
  /** The chamfer under the band, stained a darker warm brown. */
  soffit: family({ wear: 0.4, weather: 1.2 }, 0.7, 0.08, 'stain', [8, 2]),
};

export const K = {
  stone: CL.out.base,
  edge: S('granite-polished', mix(STONE, 0.97), { rough: 0.6, wear: 0.15, detail: 0.4, ...AMBIENT, bounce: 0.15 }),
  edgeIn: S('granite-polished', mix(STONE, 0.84, 0.1), { rough: 0.55, wear: 0.2, detail: 0.4, indoor: 0.1 }),
  sill: S('granite-polished', mix(STONE, 0.92, 0.01), { rough: 0.62, wear: 0.35, detail: 0.6, ...AMBIENT }),
  coping: S('aluminium', '#a9a69f', { rough: 0.55, metal: 0.5, wear: 0.25 }),
  mull: C('#3b3e40', { rough: 0.5, metal: 0.25 }),
  /** Dark head of the curtain wall. */
  reveal: C('#1c1e20', { rough: 0.8, detail: 0, ao: 0.5, weather: 0 }),
  plinth: S('granite-polished', '#4a4846', { rough: 0.42, wear: 0.3, scale: 1.4 }),
  paving: S('paving', '#9c978f', { rough: 0.72, wear: 0.3, indoor: 0.12 }),
  pavingWorn: S('paving', '#a29d95', { rough: 0.6, wear: 0.2, indoor: 0.12 }),
  soffit: S('paint', '#6a5e54', { rough: 0.6, metal: 0, detail: 0, wear: 0.1, bounce: 0.5 }),
  soffitRib: S('paint', '#766a5f', { rough: 0.6, metal: 0, wear: 0.1, bounce: 0.5, sculpt: 'soffit' }),
  white: S('plaster', '#cfd0cf', { rough: 0.8, wear: 0.3, ...AMBIENT }),
  whiteIn: S('plaster', '#b4b5b4', { rough: 0.8, wear: 0.3, indoor: 0.12 }),
  deck: S('concrete', '#8d8a84', { wear: 0.35 }),
  frost: S('paint', '#4e6a6c', { metal: 0, wear: 0, sculpt: 'frost', glow: 0.05, glowColor: '#d8e8e8' }),
  gold: S('bronze', '#b49a6c', { rough: 0.5, metal: 0.3, glow: 0.12, glowColor: '#ffc860' }),
  silver: C('#5e5c5a', { rough: 0.45, metal: 0.3, glow: 0.3, glowColor: '#ffd8a0' }),
  silverDark: C('#4e4c4a', { rough: 0.45, metal: 0.3, glow: 0.3, glowColor: '#ffd8a0' }),
  warm: E('#ffcf8a', 1.4, '#e8dcc4', { indoor: 0.7 }),
  darkStone: S('granite-polished', '#262424', { rough: 0.2, wear: 0.1, scale: 1.6, mirror: 0.8 }),
  grey: S('granite', '#8a8b8e', { rough: 0.6, wear: 0.15, scale: 1.6, detail: 0.35 }),
  inStone: I('marble', '#b8bcc0', { rough: 0.3 }),
};

/** Canopy glazing panels, each a touch different. */
export const CANOPY = [0, 1, 2, 3].map((i) => S('paint', ['#4a4b4e', '#505153', '#464749', '#545354'][i], { rough: [0.4, 0.46, 0.42, 0.48][i], metal: 0, detail: 0, wear: 0.2 }));
export const CANOPY_TILE = S('paint', '#545250', { metal: 0, wear: 0.1, sculpt: 'canopy' });

// ---------- cladding ----------
const CELL = 0.6; // one tile of the library granite scan, used beyond LOD0
export const PW = 0.72, PH = 1.1;

/** Quad with explicit UVs and an optional shared normal. */
export function quadUV(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv: Vec2[], n?: Vec3) {
  const nn = n ?? norm3(cross3(sub3(b, a), sub3(d, a)));
  m.raw([a, b, c, d], [nn, nn, nn, nn], uv, [0, 1, 2, 0, 2, 3]);
}

/** Quad that keeps its own 0..1 UVs inside a tile sheet. */
export function quadTile(m: HeroMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3, uv: Vec2[], n?: Vec3) {
  const nn = n ?? norm3(cross3(sub3(b, a), sub3(d, a)));
  m.raw([a, b, c, d], [nn, nn, nn, nn], uv, [1, 2, 3, 1, 3, 0]);
}
/** Point (u, v) inside cell (i, j) of a sheet. */
export const cellUV = (cl: Clad, i: number, j: number, u: number, v: number): Vec2 => [(i + u) / cl.cells[0], (j + v) / cl.cells[1]];

const seedOf = (f: HeroFrame) => Math.round(f.o[0] * 7 + f.o[1] * 13);

export interface CladOpts { pw?: number; ph?: number; o?: Vec2; worn?: (s: number, h: number) => number; seed?: number; /** keep the panel joints at LOD1 */ joints?: boolean }

/**
 * Granite cladding cut into portrait panels on a grid fixed to the frame.
 * Each panel takes its own tone, roughness and a slight tilt of its normal.
 */
export function clad(m: HeroMesh, lod: Lod, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0, cl: Clad = CL.out, o: CladOpts = {}) {
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  const pw = o.pw ?? PW, ph = o.ph ?? PH, [ox, oy] = o.o ?? [0, POD];
  const ku = CELL / pw, kv = CELL / ph;
  const P = (s: number, h: number) => at(f, s, h, d);
  if (lod === 1 && o.joints) {
    m.use({ ...cl.base, joints: [+pw.toFixed(3), +ph.toFixed(3), 0.025, 0.3] });
    quadUV(m, P(s0, h0), P(s1, h0), P(s1, h1), P(s0, h1), [[s0 - ox, h0 - oy], [s1 - ox, h0 - oy], [s1 - ox, h1 - oy], [s0 - ox, h1 - oy]]);
    return;
  }
  if (lod > 0) {
    m.use(cl.base);
    const U = (s: number, h: number): Vec2 => [(s - ox) * ku, (h - oy) * kv];
    quadUV(m, P(s0, h0), P(s1, h0), P(s1, h1), P(s0, h1), [U(s0, h0), U(s1, h0), U(s1, h1), U(s0, h1)]);
    return;
  }
  const sd = o.seed ?? seedOf(f), N = out3(f), T = tan3(f);
  const i0 = Math.floor((s0 - ox) / pw + 1e-4), i1 = Math.ceil((s1 - ox) / pw - 1e-4);
  const j0 = Math.floor((h0 - oy) / ph + 1e-4), j1 = Math.ceil((h1 - oy) / ph - 1e-4);
  for (let j = j0; j < j1; j++) {
    const gy = oy + j * ph, ya = Math.max(h0, gy), yb = Math.min(h1, gy + ph);
    if (yb - ya < 0.005) continue;
    for (let i = i0; i < i1; i++) {
      const gx = ox + i * pw, xa = Math.max(s0, gx), xb = Math.min(s1, gx + pw);
      if (xb - xa < 0.005) continue;
      const r = hash(sd, i, j), w = o.worn ? o.worn(gx + pw / 2, gy + ph / 2) : 0;
      m.use(w > 0 && hash(sd + 5, i, j) < w ? cl.worn[r < 0.5 ? 0 : 1] : cl.set[Math.floor(r * cl.set.length)]);
      const cu = Math.floor(hash(sd + 1, i, j) * cl.cells[0]), cv = Math.floor(hash(sd + 2, i, j) * cl.cells[1]);
      const U = (s: number, h: number) => cellUV(cl, cu, cv, (s - gx) / pw, (h - gy) / ph);
      const ta = (hash(sd + 3, i, j) - 0.5) * 0.012, tb = (hash(sd + 4, i, j) - 0.5) * 0.012;
      quadTile(m, P(xa, ya), P(xb, ya), P(xb, yb), P(xa, yb), [U(xa, ya), U(xb, ya), U(xb, yb), U(xa, yb)], norm3([N[0] + T[0] * ta, tb, N[2] + T[2] * ta]));
    }
  }
}

/** Grid options that fit a whole number of panels into a span. */
export function fit(s0: number, s1: number, h0 = 0, h1 = PH, o: CladOpts = {}): CladOpts {
  const nx = Math.max(1, Math.round((s1 - s0) / (o.pw ?? PW))), ny = Math.max(1, Math.round((h1 - h0) / (o.ph ?? PH)));
  return { ...o, pw: (s1 - s0) / nx, ph: (h1 - h0) / ny, o: [s0, h0] };
}

/** Cladding with rectangular holes. */
export function cladHoled(m: HeroMesh, lod: Lod, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, holes: number[][], cl: Clad = CL.out, o: CladOpts = {}) {
  const ys = [...new Set([h0, h1, ...holes.flatMap((q) => [q[1], q[3]]).filter((y) => y > h0 && y < h1)])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const mid = (ys[i] + ys[i + 1]) / 2;
    let x = s0;
    for (const q of holes.filter((q) => q[1] < mid && q[3] > mid).sort((a, b) => a[0] - b[0])) {
      if (q[0] > x) clad(m, lod, f, x, ys[i], q[0], ys[i + 1], d, cl, o);
      x = Math.max(x, q[2]);
    }
    if (x < s1) clad(m, lod, f, x, ys[i], s1, ys[i + 1], d, cl, o);
  }
}

/** Frame lying on a side wall at s, running from d0 to d1 (or back) so it faces `dir`. */
export function sideFrame(f: HeroFrame, s: number, d0: number, d1: number, dir: 1 | -1): HeroFrame {
  const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
  const A = at(f, s, 0, a), B = at(f, s, 0, b), len = Math.abs(d1 - d0);
  const t: Vec2 = [(B[0] - A[0]) / len, (B[2] - A[2]) / len];
  return { o: [A[0], A[2]], t, n: [-t[1], t[0]], len };
}
export function backFrame(f: HeroFrame, s0: number, s1: number, d: number): HeroFrame {
  const A = at(f, s1, 0, d);
  return { o: [A[0], A[2]], t: [-f.t[0], -f.t[1]], n: [-f.n[0], -f.n[1]], len: s1 - s0 };
}

/** Box whose front edges are chamfered. */
export function bbox3(m: HeroMesh, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, c = 0.03, sides = 60) {
  const dm = d1 - c;
  m.rect(f, s0 + c, h0 + c, s1 - c, h1 - c, d1);
  m.box(f, s0, h0, d0, s1, h1, dm, sides & 62);
  const o = [at(f, s0, h0, dm), at(f, s1, h0, dm), at(f, s1, h1, dm), at(f, s0, h1, dm)];
  const i = [at(f, s0 + c, h0 + c, d1), at(f, s1 - c, h0 + c, d1), at(f, s1 - c, h1 - c, d1), at(f, s0 + c, h1 - c, d1)];
  for (let k = 0; k < 4; k++) m.quad(o[k], o[(k + 1) % 4], i[(k + 1) % 4], i[k]);
}

/** Clad rectangular column with softened vertical corners. */
export function column(m: HeroMesh, lod: Lod, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h0: number, h1: number, cl: Clad = CL.out, c = 0.05, o: CladOpts = {}) {
  const k = lod ? 0 : c;
  const faces: [HeroFrame, number][] = [];
  const A = at(f, s0 + k, 0, d1);
  faces.push([{ o: [A[0], A[2]], t: f.t, n: f.n, len: s1 - s0 - 2 * k }, 0]);
  faces.push([sideFrame(f, s1, d0 + k, d1 - k, 1), 1], [backFrame(f, s0 + k, s1 - k, d0), 2], [sideFrame(f, s0, d0 + k, d1 - k, -1), 3]);
  for (const [g] of faces) clad(m, lod, g, 0, h0, g.len, h1, 0, cl, fit(0, g.len, 0, PH, o));
  if (!k) return;
  m.use(cl === CL.out ? K.edge : K.edgeIn);
  const ctr = at(f, (s0 + s1) / 2, 0, (d0 + d1) / 2);
  for (const [s, d, i, j] of [[s0, d1, 1, -1], [s1, d1, -1, -1], [s1, d0, -1, 1], [s0, d0, 1, 1]]) {
    const p = at(f, s, h0, d + j * k), q = at(f, s + i * k, h0, d);
    const tw: Vec3 = [(p[0] + q[0]) / 2 - ctr[0], 0, (p[2] + q[2]) / 2 - ctr[2]];
    const up = (v: Vec3): Vec3 => [v[0], h1, v[2]];
    if (dot3(cross3(sub3(q, p), [0, 1, 0]), tw) >= 0) m.quad(p, q, up(q), up(p)); else m.quad(q, p, up(p), up(q));
  }
}
