import { closeOnly, closeSwap, moulding } from '../../core/detail';
import { hexToRgb, mixHex } from '../../core/geom';
import type { Rng } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import type { Scan } from '../../core/scans';
import { Sink, at } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex, Material, Part, Vec2, Vec3 } from '../../core/types';
import type { Lot } from './layout';
import { CLAY_ROOF, PAINTED_TIMBER } from './mats';
import type { Unit } from './styles';

export interface Job {
  ctx: BuildCtx; g: Sink; part: Part; L: Lot; r: Rng;
  /** 0 = LOD1, 1 = lean LOD0, 2 = full LOD0 */
  q: number;
  /** scratch sink collecting relief for the close tier; null when the tier is off */
  d: Sink | null;
  /** close-tier triangle count of ctx.g after which optional relief stops */
  dcap: number;
  /** 1 on high and ultra, where the full relief is drawn; 0 on medium */
  rich: number;
  /** slot for plain surfaces without night wash */
  dry: number; wash: number; rear: number;
  /** slot for clean painted side walls */
  clean: number;
  slot: (u: Unit, W: number) => number;
  span: (slot: number) => number;
  /** pane slots with a known night state: -1 dark, 0..2 lit tones, 3 shop, 4 food */
  room: (k: number) => number;
  gy: number; // absolute ground
  cap: number; // sink triangle count after which facades go plain
}

/** Scans chosen for the kit's own surfaces; the rest take the shared default. */
function scanFor(mat: Material, c: Hex): Scan | undefined {
  if (mat === 'granite') return 'limestone'; // matte, even-grained stone on plinths and steps
  if (mat === 'membrane') return 'roof';
  if (mat === 'foliage') return 'foliage';
  if (mat === 'clay') return CLAY_ROOF;
  if (mat === 'metal') {
    const [r, g, b] = hexToRgb(c);
    if (r - b > 50) return 'bronze';
    if (r + g + b < 330) return 'steel-dark';
  }
  return undefined;
}
// Painted shutters and trim sit near roughness 0.43 (the bias is halved in the shader).
const SATIN = -0.34;
export const m = (j: Job, mat: Material, c: Hex, ao = 1, glow = 0) => j.g.surf({ mat, color: c, ao, glow, rough: mat === 'shutter' ? SATIN : 0, scan: scanFor(mat, c) });
export const dm = (d: Sink, mat: Material, c: Hex, ao = 1, glow = 0, rough = 0, scan?: Scan) => d.surf({ mat, color: c, ao, glow, rough: mat === 'shutter' ? SATIN : rough, scan: scan ?? scanFor(mat, c) });
/** Painted joinery. */
export const jm = (d: Sink, c: Hex, ao = 1, glow = 0) => dm(d, 'paint', c, ao, glow, -0.14, PAINTED_TIMBER);

// Relief is drawn alongside the base geometry, so it is gathered here and handed to the
// shared close tier one piece (a facade, a shopfront, a roof) at a time.
const scratch = new Sink(0, 0);
const EMPTY = scratch.mark();
let later: (() => void)[] = [];
export const closeScratch = () => { scratch.rollback(EMPTY); later = []; return scratch; };
export const closeUsed = (j: Job) => j.g.closeTris + (j.d ? j.d.triCount : 0);

/** Collector for close-tier relief, or null when the tier is off or its allowance is spent. */
export function fine(j: Job): Sink | null {
  const d = j.d;
  if (!d || closeUsed(j) > j.dcap) return null;
  d.baseSlot = j.g.baseSlot; d.groundY = j.g.groundY;
  return d;
}

/** Base geometry that the current close piece replaces when `on`. */
export function stand(j: Job, on: unknown, fn: () => void) {
  if (!on) { fn(); return; }
  const g = j.g, st = g.save(), slot = g.baseSlot;
  later.push(() => { g.baseSlot = slot; g.restore(st); fn(); });
}

/** Hand gathered relief to the shared close tier as one piece, shown within `reach` of the tier's range. */
export function flush(j: Job, reach = 1) {
  const d = j.d; if (!d) return;
  const n = d.vertexCount, ni = d.indexCount, g = j.g, c0 = g.raw().chunks.length;
  const copy = () => {
    const S = d.raw(), v0 = g.vertexCount;
    for (let v = 0; v < n; v++) g.vtx(S.pos[v * 3], S.pos[v * 3 + 1], S.pos[v * 3 + 2], 0, 1, 0, S.uv[v * 2], S.uv[v * 2 + 1]);
    const T = g.raw();
    T.nrm.set(S.nrm.subarray(0, n * 4), v0 * 4); T.tint.set(S.tint.subarray(0, n * 4), v0 * 4);
    T.kind.set(S.kind.subarray(0, n * 4), v0 * 4); T.slot.set(S.slot.subarray(0, n), v0);
    for (let i = 0; i < ni; i += 3) g.tri(v0 + S.idx[i], v0 + S.idx[i + 1], v0 + S.idx[i + 2]);
  };
  if (later.length) {
    const st = g.save(), slot = g.baseSlot, list = later; later = [];
    closeSwap(j.ctx, () => { for (const f of list) f(); }, copy);
    g.baseSlot = slot; g.restore(st);
  } else if (ni) closeOnly(j.ctx, copy);
  const ch = g.raw().chunks;
  if (reach < 1 && ch.length > c0) ch[ch.length - 1].reach = reach;
  if (n) d.rollback(EMPTY);
}

/** Recolour vertices [v0, v1) of a sink. `fn` gets world position and writes an sRGB multiplier. */
export function tintRange(g: Sink, v0: number, fn: (x: number, y: number, z: number, out: number[]) => void) {
  const { pos, tint } = g.peek(), o = [1, 1, 1];
  for (let v = v0; v < g.vertexCount; v++) {
    o[0] = o[1] = o[2] = 1;
    fn(pos[v * 3] + g.ox, pos[v * 3 + 1], pos[v * 3 + 2] + g.oz, o);
    for (let c = 0; c < 3; c++) tint[v * 4 + c] = Math.max(0, Math.min(255, tint[v * 4 + c] * o[c]));
  }
}

/** Cheap deterministic hash in [0, 1). */
export function hash(a: number, b = 0, c = 0) {
  let h = Math.imul((a | 0) ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul((b | 0) + 0x9e37, 0x85ebca6b) ^ Math.imul((c | 0) + 0x1b87, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** Smooth value noise in [0, 1). */
export function vnoise(x: number, y: number, s = 0) {
  const i = Math.floor(x), k = Math.floor(y), u = x - i, v = y - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(i, k, s), q = hash(i + 1, k, s), r = hash(i, k + 1, s), t = hash(i + 1, k + 1, s);
  return (p + (q - p) * a) * (1 - b) + (r + (t - r) * a) * b;
}

/** Quad with explicit winding check: flips so the normal points toward `want`. */
export function face(g: Sink, a: Vec3, b: Vec3, c: Vec3, d: Vec3, wx: number, wy: number, wz: number, ao?: [number, number, number, number], uv?: number[]) {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * wx + ny * wy + nz * wz >= 0) g.quad(a, b, c, d, ao, uv);
  else g.quad(a, d, c, b, ao && [ao[0], ao[3], ao[2], ao[1]], uv && [uv[0], uv[1], uv[6], uv[7], uv[4], uv[5], uv[2], uv[3]]);
}
export function face3(g: Sink, a: Vec3, b: Vec3, c: Vec3, wx: number, wy: number, wz: number) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  if ((uy * vz - uz * vy) * wx + (uz * vx - ux * vz) * wy + (ux * vy - uy * vx) * wz >= 0) g.face3(a, b, c); else g.face3(a, c, b);
}

/** Roof slope: a,b on the eave line, c,d above them (c over b). UVs run up the slope. */
export function slope(g: Sink, a: Vec3, b: Vec3, c: Vec3, d: Vec3, lo = 1, hi = 1) {
  const w = Math.hypot(b[0] - a[0], b[2] - a[2]), l = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  face(g, a, b, c, d, 0, 1, 0, [lo, lo, hi, hi], [0, 0, w, 0, w, l, 0, l]);
}

/** Horizontal band with a bottom and top, cheaper than a box. */
export function band(g: Sink, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number) { g.box(f, s0, h0, 0, s1, h1, d, 1 | 16 | 32, 0.8); }
/** Vertical strip: front and two sides. */
export function post(g: Sink, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, d0 = 0) { g.box(f, s0, h0, d0, s1, h1, d, 1 | 4 | 8, 0.8); }

/** Vertex in frame coordinates with a frame-space normal (ns, nh, nd). */
export function fv(g: Sink, f: Frame, s: number, h: number, d: number, ns: number, nh: number, nd: number, ao = 1, u = s, v = h + f.y - g.groundY) {
  return g.vtx(f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d, f.tx * ns + f.nx * nd, nh, f.tz * ns + f.nz * nd, u, v, ao);
}
export const quadI = (g: Sink, a: number, b: number, c: number, d: number) => { g.tri(a, b, c); g.tri(a, c, d); };

/** Wall quad with per-corner occlusion. */
export function wall(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, a = 1, b = a, c = 1, e = c) {
  if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
  const i = fv(g, f, s0, h0, d, 0, 0, 1, a); fv(g, f, s1, h0, d, 0, 0, 1, b); fv(g, f, s1, h1, d, 0, 0, 1, c); fv(g, f, s0, h1, d, 0, 0, 1, e);
  quadI(g, i, i + 1, i + 2, i + 3);
}

/** Horizontal moulding swept along s. Profile is [out, up] from bottom to top. */
export function mould(g: Sink, f: Frame, s0: number, s1: number, h: number, prof: Vec2[], d0 = 0, ends = false, k = 1) {
  if (s1 - s0 < 1e-3) return;
  moulding(g, f, s0, s1, h, k === 1 ? prof : prof.map(([a, b]) => [a * k, b * k] as Vec2), d0, false);
  if (!ends) return;
  // one quad closes each end
  let o = 0, y0 = 1e9, y1 = -1e9;
  for (const [a, b] of prof) { o = Math.max(o, a * k); y0 = Math.min(y0, b * k); y1 = Math.max(y1, b * k); }
  const lo = h + y0 + (y1 - y0) * 0.4, hi = h + y1, ft = h + y0;
  g.quad(at(f, s0, ft, d0), at(f, s0, lo, d0 + o), at(f, s0, hi, d0 + o), at(f, s0, hi, d0));
  g.quad(at(f, s1, lo, d0 + o), at(f, s1, ft, d0), at(f, s1, hi, d0), at(f, s1, hi, d0 + o));
}

/** Quad in frame space, counter-clockwise seen from outside, with a given normal. */
export function fq(g: Sink, f: Frame, p: readonly (readonly [number, number, number])[], n: readonly [number, number, number], ao: number | readonly number[] = 1) {
  const v = g.vertexCount;
  for (let i = 0; i < 4; i++) fv(g, f, p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], typeof ao === 'number' ? ao : ao[i]);
  quadI(g, v, v + 1, v + 2, v + 3);
}

/** Vertical moulding: profile is [out, across] ordered left to right, swept from h0 to h1. */
export function vmould(g: Sink, f: Frame, s: number, h0: number, h1: number, prof: readonly (readonly [number, number])[], d0 = 0, lo = 0.9, hi = 0.9) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a, b] = prof[i], [c, e] = prof[i + 1], du = c - a, ds = e - b, l = Math.hypot(du, ds); if (l < 1e-5) continue;
    const ns = -du / l, nd = ds / l;
    const v = fv(g, f, s + b, h0, d0 + a, ns, 0, nd, lo);
    fv(g, f, s + e, h0, d0 + c, ns, 0, nd, lo); fv(g, f, s + e, h1, d0 + c, ns, 0, nd, hi); fv(g, f, s + b, h1, d0 + a, ns, 0, nd, hi);
    quadI(g, v, v + 1, v + 2, v + 3);
  }
}
/** Raised panel whose sides slope in to a smaller front. Shares its corners. */
export function boss(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d0: number, dep: number, inset = dep) {
  const d1 = d0 + dep, a = s0 + inset, b = s1 - inset, c = h0 + inset, e = h1 - inset;
  if (b <= a || e <= c) { g.rect(f, s0, h0, s1, h1, d1); return; }
  const k = 0.6 / Math.hypot(dep, inset), ns = dep * k, nd = Math.sqrt(1 - ns * ns);
  const v = fv(g, f, s0, h0, d0, -ns * 0.7, -ns * 0.7, nd, 0.7);
  fv(g, f, s1, h0, d0, ns * 0.7, -ns * 0.7, nd, 0.7); fv(g, f, s1, h1, d0, ns * 0.7, ns * 0.7, nd, 0.9); fv(g, f, s0, h1, d0, -ns * 0.7, ns * 0.7, nd, 0.9);
  fv(g, f, a, c, d1, 0, 0, 1, 0.95); fv(g, f, b, c, d1, 0, 0, 1, 0.95); fv(g, f, b, e, d1, 0, 0, 1, 1); fv(g, f, a, e, d1, 0, 0, 1, 1);
  quadI(g, v + 4, v + 5, v + 6, v + 7);
  for (let i = 0; i < 4; i++) { const n = (i + 1) % 4; quadI(g, v + i, v + n, v + 4 + n, v + 4 + i); }
}

/** Turned solid about a vertical axis in world space. Profile is [radius, up] from bottom to top. */
export function lathe(g: Sink, x: number, y: number, z: number, prof: readonly (readonly [number, number])[], seg = 8, a0 = 0, a1 = Math.PI * 2, ao = 1) {
  const n = prof.length, base = g.vertexCount;
  for (let i = 0; i < n; i++) {
    const p = prof[Math.max(0, i - 1)], q = prof[Math.min(n - 1, i + 1)];
    const dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy) || 1, nr = dy / l, ny = -dr / l;
    for (let k = 0; k <= seg; k++) {
      const t = a0 + ((a1 - a0) * k) / seg, c = Math.cos(t), s = -Math.sin(t);
      g.vtx(x + c * prof[i][0], y + prof[i][1], z + s * prof[i][0], c * nr, ny, s * nr, t * 0.2, prof[i][1], ao * (0.8 + 0.2 * (i / n)));
    }
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k; quadI(g, a, a + 1, a + seg + 2, a + seg + 1); }
}

/** Domed relief on a wall, such as a rosette boss. */
export function dome(g: Sink, f: Frame, cx: number, cy: number, rx: number, ry: number, d: number, dep: number, seg = 8, rings = 2, petals = 0) {
  const top = fv(g, f, cx, cy, d + dep, 0, 0, 1, 1);
  let prev = -1;
  for (let r = 1; r <= rings; r++) {
    const t = r / rings, th = t * 1.45, st = Math.sin(th), ct = Math.cos(th), base = g.vertexCount;
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, w = petals && r === rings ? 1 - 0.28 * (k % 2) : 1, c = Math.cos(a), s = Math.sin(a);
      fv(g, f, cx + c * rx * st * w, cy + s * ry * st * w, d + dep * ct, c * st, s * st, ct, 1 - 0.35 * t * t);
    }
    for (let k = 0; k < seg; k++) {
      const k1 = (k + 1) % seg;
      if (prev < 0) g.tri(top, base + k, base + k1); else quadI(g, prev + k, base + k, base + k1, prev + k1);
    }
    prev = base;
  }
}

/** Sloped canopy from (h, 0) to (h - drop, depth). */
export function canopy(j: Job, f: Frame, s0: number, s1: number, h: number, depth: number, drop: number, mat: Material, c: Hex, val = 0.18, glow = 0, under = c) {
  const g = j.g, a = at(f, s0, h - drop, depth), b = at(f, s1, h - drop, depth), cc = at(f, s1, h, 0), d = at(f, s0, h, 0);
  m(j, mat, c);
  slope(g, a, b, cc, d, 1, 0.85);
  if (val && mat === 'clay' && j.q) {
    // timber fascia under a tiled canopy
    m(j, 'timber', '#5a4638', 0.9); g.rect(f, s0, h - drop - val, s1, h - drop, depth);
    for (const [s, sg] of [[s0, -1], [s1, 1]]) face(g, at(f, s, h, 0), at(f, s, h - drop, depth), at(f, s, h - drop - val, depth), at(f, s, h - val, 0), f.tx * sg, 0, f.tz * sg);
  } else if (val) g.rect(f, s0, h - drop - val, s1, h - drop, depth);
  // underside: tilt the normal outward so canvas picks up street bounce
  m(j, mat === 'clay' ? 'timber' : mat, mat === 'clay' ? '#7a6452' : under, 0.95, glow);
  const v = fv(g, f, s0, h - 0.01, 0, 0, -0.6, 0.8, 0.85, s0, 0);
  fv(g, f, s1, h - 0.01, 0, 0, -0.6, 0.8, 0.85, s1, 0); fv(g, f, s1, h - drop - 0.01, depth, 0, -0.6, 0.8, 1, s1, depth); fv(g, f, s0, h - drop - 0.01, depth, 0, -0.6, 0.8, 1, s0, depth);
  quadI(g, v, v + 1, v + 2, v + 3);
  if (j.q && val) face(g, at(f, s0, h - drop - val, depth), at(f, s1, h - drop - val, depth), b, a, -f.nx, 0, -f.nz);
}

export const arc = (cx: number, cy: number, r: number, n: number, ry = r): Vec2[] => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((i / n) * Math.PI), cy + ry * Math.sin((i / n) * Math.PI)] as Vec2);

/** Annular half ring in a wall frame. */
export function ring(g: Sink, f: Frame, cx: number, cy: number, r: number, t: number, d: number, n: number, ry = r) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI;
    const P = (an: number, e: number) => at(f, cx + (r + e) * Math.cos(an), cy + (ry + e) * Math.sin(an), d);
    g.quad(P(a, 0), P(a, t), P(b, t), P(b, 0));
  }
}

/** Solid archivolt: front face plus inner and outer edges, sharing vertices so it reads as rounded. */
export function archivolt(g: Sink, f: Frame, cx: number, cy: number, r: number, ry: number, t: number, d0: number, d1: number, n: number, edges: boolean | 'inner' = true) {
  const base = g.vertexCount, w = edges === true ? 4 : edges ? 3 : 2;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    const xi = cx + r * c, yi = cy + ry * s, xo = cx + (r + t) * c, yo = cy + (ry + t) * s;
    if (edges) fv(g, f, xi, yi, d0, -c, -s, 0, 0.5);
    fv(g, f, xi, yi, d1, edges ? -c * 0.3 : 0, edges ? -s * 0.3 : 0, edges ? 0.95 : 1, 0.95);
    fv(g, f, xo, yo, d1, edges === true ? c * 0.3 : 0, edges === true ? s * 0.3 : 0, edges === true ? 0.95 : 1);
    if (edges === true) fv(g, f, xo, yo, d0, c, s, 0, 0.75);
    if (i) { const v = base + i * w; for (let q = 0; q < w - 1; q++) quadI(g, v - w + q, v - w + q + 1, v + q + 1, v + q); }
  }
}

/** Fill the corners between a rectangular opening and an arch springing at cy. */
export function spandrel(g: Sink, f: Frame, cx: number, cy: number, r: number, ry: number, top: number, d: number, n: number, ao = 0.95) {
  const A = arc(cx, cy, r, n, ry);
  const R = fv(g, f, cx + r, top, d, 0, 0, 1, ao), L = fv(g, f, cx - r, top, d, 0, 0, 1, ao), b = g.vertexCount;
  for (const p of A) fv(g, f, p[0], p[1], d, 0, 0, 1, ao);
  for (let i = 0; i < n; i++) g.tri(b + i, i < n / 2 ? R : L, b + i + 1);
  if (top > cy + ry + 1e-3) g.tri(b + n / 2, R, L);
}

/** Inner curved reveal of an arch. */
export function intrados(g: Sink, f: Frame, cx: number, cy: number, r: number, ry: number, d0: number, d1: number, n: number) {
  const b0 = g.vertexCount;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    fv(g, f, cx + r * c, cy + ry * s, d0, -c, -s, 0, 0.45); fv(g, f, cx + r * c, cy + ry * s, d1, -c, -s, 0, 0.8);
    if (i) { const v = b0 + i * 2; quadI(g, v - 1, v + 1, v, v - 2); }
  }
}

/** Flat bar between two points in a wall frame, with optional depth. */
export function bar(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, w: number, d: number, dep = 0) {
  const l = Math.hypot(s1 - s0, h1 - h0) || 1, ox = (-(h1 - h0) / l) * w / 2, oy = ((s1 - s0) / l) * w / 2;
  const v = fv(g, f, s0 - ox, h0 - oy, d, 0, 0, 1); fv(g, f, s1 - ox, h1 - oy, d, 0, 0, 1); fv(g, f, s1 + ox, h1 + oy, d, 0, 0, 1); fv(g, f, s0 + ox, h0 + oy, d, 0, 0, 1);
  quadI(g, v, v + 1, v + 2, v + 3);
  if (dep <= 0) return;
  const A = at(f, s0 - ox, h0 - oy, d), B = at(f, s1 - ox, h1 - oy, d), C = at(f, s1 + ox, h1 + oy, d), D = at(f, s0 + ox, h0 + oy, d);
  if (dep > 0) {
    const e = d - dep;
    g.quad(at(f, s0 - ox, h0 - oy, e), at(f, s1 - ox, h1 - oy, e), B, A, [0.6, 0.6, 0.9, 0.9]);
    g.quad(D, C, at(f, s1 + ox, h1 + oy, e), at(f, s0 + ox, h0 + oy, e), [0.9, 0.9, 0.6, 0.6]);
  }
}

export function disc(g: Sink, f: Frame, cx: number, cy: number, r: number, d: number, n = 8) {
  const c = fv(g, f, cx, cy, d, 0, 0, 1);
  for (let i = 0; i < n; i++) fv(g, f, cx + r * Math.cos((i / n) * 6.2832), cy + r * Math.sin((i / n) * 6.2832), d, 0, 0, 1);
  for (let i = 0; i < n; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
}

export const flip = (f: Frame): Frame => ({ x: f.x + f.tx * f.len, y: f.y, z: f.z + f.tz * f.len, tx: -f.tx, tz: -f.tz, nx: -f.nx, nz: -f.nz, len: f.len });
/** Frame perpendicular to f at s, running outward from d0; its front faces +s (dir 1) or -s (dir -1). */
export function across(f: Frame, s: number, d0: number, len: number, dir: 1 | -1): Frame {
  const o = at(f, s, 0, dir > 0 ? d0 + len : d0);
  const tx = dir > 0 ? -f.nx : f.nx, tz = dir > 0 ? -f.nz : f.nz;
  return { x: o[0], y: f.y, z: o[2], tx, tz, nx: -tz, nz: tx, len };
}

/**
 * Rain streak running down a wall from h, fading to the wall colour at its edges and foot.
 * `k` is the darkening at the top centre.
 */
export function streak(g: Sink, f: Frame, cx: number, h: number, w: number, len: number, d: number, col: Hex, k: number, ao = 0.92, drift = 0) {
  const dirty = mixHex(col, '#4e4a3e', k);
  g.color(col);
  const l = fv(g, f, cx - w / 2, h, d, 0, 0, 1, ao), r = fv(g, f, cx + w / 2, h, d, 0, 0, 1, ao);
  const ml = fv(g, f, cx - w * 0.3 + drift * 0.5, h - len * 0.45, d, 0, 0, 1, ao), mr = fv(g, f, cx + w * 0.3 + drift * 0.5, h - len * 0.45, d, 0, 0, 1, ao);
  const foot = fv(g, f, cx + drift, h - len, d, 0, 0, 1, ao);
  g.color(dirty); const c = fv(g, f, cx, h, d, 0, 0, 1, ao);
  g.color(mixHex(col, dirty, 0.45)); const m2 = fv(g, f, cx + drift * 0.5, h - len * 0.45, d, 0, 0, 1, ao);
  g.color(col);
  quadI(g, ml, m2, c, l); quadI(g, m2, mr, r, c);
  g.tri(ml, foot, m2); g.tri(m2, foot, mr);
}
