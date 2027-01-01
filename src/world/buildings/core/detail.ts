// Close-range modelling helpers shared by all kits: the close tier, bevels, reveals, repeated bays
// and modelled facades.
import { facadeLayout } from './facade';
import type { FacadeLayout } from './facade';
import { clamp, mixHex, shadeHex } from './geom';
import type { BuildCtx } from './kit';
import { FM_CAPPED, FM_GLASS, FM_GLASS_BARS, FM_REVEAL, FM_WALL, SCANS, SCAN_OFF } from './scans';
import type { Opening } from './shapes';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_NOBACK, F_RIGHT, F_TOP, Sink, at } from './sink';
import type { CloseShadow, Frame, Surf } from './sink';
import { MATERIALS } from './types';
import type { FrontageId, Vec2 } from './types';

// ---------------------------------------------------------------- close tier

export interface CloseOpts {
  /** 'auto' (default) picks from the geometry; 'keep' leaves the replaced geometry casting; 'swap' casts from the close geometry; 'none' adds no casters */
  shadow?: CloseShadow;
  /** tie the piece to a frontage: it gives way to the base geometry while that frontage is open */
  frontage?: FrontageId;
  /** share of the tier's reach within which the piece shows (default 1); lower it for fine detail */
  reach?: number;
}

/**
 * Emit extra geometry that shows only near the camera. Returns false, emitting nothing, when the
 * close tier is off. `g` is ctx.g, redirected for the duration of `fn`.
 */
export function closeOnly(ctx: BuildCtx, fn: (g: Sink) => void, o?: CloseOpts): boolean {
  const g = ctx.g;
  if (!ctx.close || g.inInfill) return false;
  if (g.inClose) { fn(g); return true; }
  const st = g.save();
  g.beginClose([], o?.shadow, o?.frontage, o?.reach);
  try { fn(g); } finally { g.endClose(); g.restore(st); }
  return true;
}

/**
 * Emit `base` into the normal mesh and `rich` as its replacement near the camera.
 * `base` always runs, so the building is complete when the close tier is off.
 */
export function closeSwap(ctx: BuildCtx, base: (g: Sink) => void, rich: (g: Sink) => void, o?: CloseOpts): boolean {
  const g = ctx.g, i0 = g.indexCount;
  base(g);
  if (!ctx.close || g.inInfill || g.inClose) return false;
  const n = g.indexCount - i0, st = g.save();
  g.beginClose(n ? [i0, n] : [], o?.shadow, o?.frontage, o?.reach);
  try { rich(g); } finally { g.endClose(); g.restore(st); }
  return true;
}

/**
 * Collects several separate runs of base geometry into one close piece.
 *   const s = closeGroup(ctx); s.add(() => drawA()); ...; s.add(() => drawB()); s.swap((g) => drawRich(g));
 */
export function closeGroup(ctx: BuildCtx) {
  const g = ctx.g, hide: number[] = [];
  return {
    /** Run `fn` in the base mesh and mark what it emits for replacement. */
    add(fn: () => void) {
      const i0 = g.indexCount; fn();
      const n = g.indexCount - i0, k = hide.length;
      if (!n) return;
      if (k && hide[k - 2] + hide[k - 1] === i0) hide[k - 1] += n; else hide.push(i0, n);
    },
    /** Replace everything marked so far with `rich` near the camera. */
    swap(rich: (g: Sink) => void, o?: CloseOpts): boolean {
      if (!ctx.close || g.inInfill || g.inClose || !hide.length) return false;
      const st = g.save();
      g.beginClose(hide.splice(0), o?.shadow, o?.frontage, o?.reach);
      try { rich(g); } finally { g.endClose(); g.restore(st); }
      return true;
    },
  };
}

// ---------------------------------------------------------------- primitives

/** Vertex in frame coordinates with a frame-space normal (ns, nh, nd). */
function fv(g: Sink, f: Frame, s: number, h: number, d: number, ns: number, nh: number, nd: number, ao: number, u: number, v: number) {
  return g.vtx(f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d, f.tx * ns + f.nx * nd, nh, f.tz * ns + f.nz * nd, u, v, ao);
}
type P3 = [number, number, number];
/** Quad in frame space, counter-clockwise from the front, with metre uvs projected on its dominant axis. */
function fq(g: Sink, f: Frame, a: P3, b: P3, c: P3, e: P3, ao: number | [number, number, number, number] = 1, nrm?: [P3, P3, P3, P3]) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-10) return;
  nx /= l; ny /= l; nz /= l;
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), vo = f.y - g.groundY;
  const q = [a, b, c, e], i0 = g.vertexCount;
  for (let i = 0; i < 4; i++) {
    const p = q[i], n = nrm ? nrm[i] : null, o = typeof ao === 'number' ? ao : ao[i];
    const u = ax > az && ax > ay ? p[2] : p[0], v = ay > az && ay > ax ? p[2] : p[1] + vo;
    fv(g, f, p[0], p[1], p[2], n ? n[0] : nx, n ? n[1] : ny, n ? n[2] : nz, o, u, v);
  }
  g.tri(i0, i0 + 1, i0 + 2); g.tri(i0, i0 + 2, i0 + 3);
}

/** Allocation-free box in a wall frame for mass-produced trim. Faces as for Sink.box, without the back. */
export function trimBox(g: Sink, f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, faces: number, A = 0.7) {
  const vo = f.y - g.groundY;
  if (faces & F_FRONT) g.rect(f, s0, h0, s1, h1, d1);
  let i: number;
  if (faces & F_LEFT) {
    i = fv(g, f, s0, h0, d0, -1, 0, 0, A, d0, h0 + vo); fv(g, f, s0, h0, d1, -1, 0, 0, 1, d1, h0 + vo);
    fv(g, f, s0, h1, d1, -1, 0, 0, 1, d1, h1 + vo); fv(g, f, s0, h1, d0, -1, 0, 0, A, d0, h1 + vo);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  if (faces & F_RIGHT) {
    i = fv(g, f, s1, h0, d1, 1, 0, 0, 1, d1, h0 + vo); fv(g, f, s1, h0, d0, 1, 0, 0, A, d0, h0 + vo);
    fv(g, f, s1, h1, d0, 1, 0, 0, A, d0, h1 + vo); fv(g, f, s1, h1, d1, 1, 0, 0, 1, d1, h1 + vo);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  if (faces & F_TOP) {
    i = fv(g, f, s0, h1, d1, 0, 1, 0, 1, s0, d1); fv(g, f, s1, h1, d1, 0, 1, 0, 1, s1, d1);
    fv(g, f, s1, h1, d0, 0, 1, 0, A, s1, d0); fv(g, f, s0, h1, d0, 0, 1, 0, A, s0, d0);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  if (faces & F_BOTTOM) {
    i = fv(g, f, s0, h0, d0, 0, -1, 0, A * 0.8, s0, d0); fv(g, f, s1, h0, d0, 0, -1, 0, A * 0.8, s1, d0);
    fv(g, f, s1, h0, d1, 0, -1, 0, 0.85, s1, d1); fv(g, f, s0, h0, d1, 0, -1, 0, 0.85, s0, d1);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
}
const TV = F_FRONT | F_LEFT | F_RIGHT, TH = F_FRONT | F_TOP | F_BOTTOM;

/** Perimeter frame and mullions standing `p` proud of glazing at depth d. */
export function windowFrame(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, w: number, p: number, cols = 1, rows = 1, sides = 15) {
  const e = d + p;
  if (sides & 1) trimBox(g, f, s0, h0, d, s1, h0 + w, e, F_FRONT | F_TOP);
  if (sides & 2) trimBox(g, f, s0, h1 - w, d, s1, h1, e, F_FRONT | F_BOTTOM, 0.6);
  if (sides & 4) trimBox(g, f, s0, h0, d, s0 + w, h1, e, F_FRONT | F_RIGHT);
  if (sides & 8) trimBox(g, f, s1 - w, h0, d, s1, h1, e, F_FRONT | F_LEFT);
  for (let q = 1; q < cols; q++) { const s = s0 + ((s1 - s0) * q) / cols; trimBox(g, f, s - w * 0.8, h0, d, s + w * 0.8, h1, e, TV); }
  for (let q = 1; q < rows; q++) { const y = h0 + ((h1 - h0) * q) / rows; trimBox(g, f, s0, y - w * 0.8, d, s1, y + w * 0.8, d + p * 0.8, TH); }
}

export interface BevelOpts {
  /** chamfer width in metres, default 0.02 */
  bevel?: number;
  /** faces to emit, as for Sink.box; default all but the back */
  faces?: number;
  /** occlusion where the box meets the wall */
  aoIn?: number;
  /** smooth the chamfer so one strip reads as a rounded edge (default true) */
  smooth?: boolean;
}

/**
 * Box in a wall frame whose front edges are chamfered. Same arguments as Sink.box.
 * Costs 2 triangles per face plus 2 per chamfered edge.
 */
export function bevelBox(g: Sink, f: Frame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, o: BevelOpts | number = {}) {
  if (typeof o === 'number') o = { bevel: o };
  if (s1 < s0) [s0, s1] = [s1, s0]; if (h1 < h0) [h0, h1] = [h1, h0]; if (d1 < d0) [d0, d1] = [d1, d0];
  const faces = o.faces ?? F_NOBACK, A = o.aoIn ?? 0.75;
  const b = Math.min(o.bevel ?? 0.02, (s1 - s0) * 0.4, (h1 - h0) * 0.4, (d1 - d0) * 0.8);
  if (b < 0.002 || !(faces & F_FRONT)) { g.box(f, s0, h0, d0, s1, h1, d1, faces, A); return; }
  const L = faces & F_LEFT ? b : 0, R = faces & F_RIGHT ? b : 0, T = faces & F_TOP ? b : 0, B = faces & F_BOTTOM ? b : 0;
  const dm = d1 - b, sm = o.smooth ?? true;
  const N = (x: number, y: number, z: number): P3 => [x, y, z];
  const F = N(0, 0, 1);
  const ch = (p: P3, q: P3, r: P3, t: P3, n0: P3, n1: P3, k = 1) => fq(g, f, p, q, r, t, k, sm ? [n0, n0, n1, n1] : undefined);
  const a0 = s0 + L, a1 = s1 - R, c0 = h0 + B, c1 = h1 - T;
  fq(g, f, [a0, c0, d1], [a1, c0, d1], [a1, c1, d1], [a0, c1, d1]);
  if (faces & F_BACK) fq(g, f, [s1, h0, d0], [s0, h0, d0], [s0, h1, d0], [s1, h1, d0], A);
  if (L) {
    fq(g, f, [s0, h0, d0], [s0, h0, dm], [s0, h1, dm], [s0, h1, d0], [A, 1, 1, A]);
    fq(g, f, [s0, h0, dm], [a0, c0, d1], [a0, c1, d1], [s0, h1, dm], 1, sm ? [N(-1, 0, 0), F, F, N(-1, 0, 0)] : undefined);
  }
  if (R) {
    fq(g, f, [s1, h0, dm], [s1, h0, d0], [s1, h1, d0], [s1, h1, dm], [1, A, A, 1]);
    fq(g, f, [a1, c0, d1], [s1, h0, dm], [s1, h1, dm], [a1, c1, d1], 1, sm ? [F, N(1, 0, 0), N(1, 0, 0), F] : undefined);
  }
  if (T) {
    fq(g, f, [s0, h1, dm], [s1, h1, dm], [s1, h1, d0], [s0, h1, d0], [1, 1, A, A]);
    ch([a0, c1, d1], [a1, c1, d1], [s1, h1, dm], [s0, h1, dm], F, N(0, 1, 0));
  }
  if (B) {
    fq(g, f, [s0, h0, d0], [s1, h0, d0], [s1, h0, dm], [s0, h0, dm], [A * 0.8, A * 0.8, 0.85, 0.85]);
    ch([s0, h0, dm], [s1, h0, dm], [a1, c0, d1], [a0, c0, d1], N(0, -1, 0), F, 0.9);
  }
}

/** Free-standing bevelled block centred at (x, z), like Sink.block, with chamfered vertical and top edges. */
export function bevelBlock(g: Sink, x: number, y: number, z: number, su: number, h: number, sv: number, ux = 1, uz = 0, bevel = 0.03) {
  const b = Math.min(bevel, su * 0.3, sv * 0.3, h * 0.4), hu = su / 2, hv = sv / 2;
  const ring = (i: number): Vec2[] => {
    const a = hu - i, c = hv - i, k = Math.max(0.001, b - i * 0.5);
    return ([[-a + k, -c], [a - k, -c], [a, -c + k], [a, c - k], [a - k, c], [-a + k, c], [-a, c - k], [-a, -c + k]] as Vec2[])
      .map(([p, q]) => [x + ux * p - uz * q, z + uz * p + ux * q] as Vec2).reverse();
  };
  const lo = ring(0), hi = ring(b);
  g.walls(lo, y, y + h - b, 0, 0.7, 1); g.loft(lo, y + h - b, hi, y + h); g.cap(hi, y + h);
}

export interface RevealOpts {
  /** depth of the outer wall face, default 0 */
  d?: number;
  /** chamfer around the mouth of the opening, metres */
  bevel?: number;
  /** which sides to emit */
  left?: boolean; right?: boolean; head?: boolean; sill?: boolean;
  /** occlusion at the back; default follows the proportions of the opening */
  ao?: number;
  /** internal */
  chamferOnly?: boolean;
}

/** Occlusion at the back of a recess of the given size. */
export const recessAO = (w: number, h: number, depth: number) => clamp(1 - 0.9 * (depth / Math.max(0.3, Math.min(w, h) + depth)), 0.35, 0.92);

/** Inward-facing sides of an opening, going `depth` behind the wall face. */
export function revealBox(g: Sink, f: Frame, o: Opening, depth: number, opt: RevealOpts = {}) {
  const d = opt.d ?? 0, i = d - depth, { s0, h0, s1, h1 } = o;
  const A = opt.ao ?? recessAO(s1 - s0, h1 - h0, depth);
  const b = Math.min(opt.bevel ?? 0, depth * 0.5, (s1 - s0) * 0.2, (h1 - h0) * 0.2), m = d - b;
  const l = opt.left ?? true, r = opt.right ?? true, t = opt.head ?? true, s = opt.sill ?? true;
  const bl = l ? b : 0, br = r ? b : 0, bt = t ? b : 0, bs = s ? b : 0;
  if (!opt.chamferOnly) {
  if (l) fq(g, f, [s0, h0, m], [s0, h0, i], [s0, h1, i], [s0, h1, m], [0.92, A, A * 0.9, 0.85]);
  if (r) fq(g, f, [s1, h0, i], [s1, h0, m], [s1, h1, m], [s1, h1, i], [A, 0.92, 0.85, A * 0.9]);
  if (t) fq(g, f, [s0, h1, i], [s1, h1, i], [s1, h1, m], [s0, h1, m], [A * 0.8, A * 0.8, 0.7, 0.7]);
  if (s) fq(g, f, [s0, h0, m], [s1, h0, m], [s1, h0, i], [s0, h0, i], [1, 1, Math.min(1, A + 0.2), Math.min(1, A + 0.2)]);
  }
  if (b < 0.002) return;
  if (l) fq(g, f, [s0 - bl, h0 - bs, d], [s0, h0, m], [s0, h1, m], [s0 - bl, h1 + bt, d]);
  if (r) fq(g, f, [s1, h0, m], [s1 + br, h0 - bs, d], [s1 + br, h1 + bt, d], [s1, h1, m]);
  if (t) fq(g, f, [s0, h1, m], [s1, h1, m], [s1 + br, h1 + bt, d], [s0 - bl, h1 + bt, d], 0.85);
  if (s) fq(g, f, [s0 - bl, h0 - bs, d], [s1 + br, h0 - bs, d], [s1, h0, m], [s0, h0, m]);
}

/** Projecting sill under an opening. */
export function sillLip(g: Sink, f: Frame, s0: number, s1: number, h: number, d = 0, out = 0.07, thick = 0.07, over = 0.06) {
  bevelBox(g, f, s0 - over, h - thick, d, s1 + over, h, d + out, { bevel: thick * 0.25, faces: F_FRONT | F_TOP | F_BOTTOM | F_LEFT | F_RIGHT });
}

/** Raised surround framing an opening. */
export function surround(g: Sink, f: Frame, o: Opening, w = 0.12, out = 0.05, d = 0, bottom = false) {
  const { s0, h0, s1, h1 } = o, bv = Math.min(0.02, out * 0.4);
  bevelBox(g, f, s0 - w, h0, d, s0, h1, d + out, { bevel: bv, faces: F_FRONT | F_LEFT | F_RIGHT });
  bevelBox(g, f, s1, h0, d, s1 + w, h1, d + out, { bevel: bv, faces: F_FRONT | F_LEFT | F_RIGHT });
  bevelBox(g, f, s0 - w, h1, d, s1 + w, h1 + w, d + out, { bevel: bv });
  if (bottom) bevelBox(g, f, s0 - w, h0 - w, d, s1 + w, h0, d + out, { bevel: bv });
}

/** Moulding run along a wall: profile of [out, up] pairs from bottom to top, with end caps. */
export function moulding(g: Sink, f: Frame, s0: number, s1: number, h: number, profile: Vec2[], d = 0, caps = true) {
  for (let k = 0; k < profile.length - 1; k++) {
    const [o0, y0] = profile[k], [o1, y1] = profile[k + 1];
    const under = o1 > o0 && y1 - y0 < (o1 - o0) * 0.5;
    const a0 = under ? 0.6 : 1, a1 = under ? 0.85 : 1;
    fq(g, f, [s0, h + y0, d + o0], [s1, h + y0, d + o0], [s1, h + y1, d + o1], [s0, h + y1, d + o1], [a0, a0, a1, a1]);
  }
  if (!caps) return;
  const p0 = profile[0];
  for (let k = 1; k < profile.length - 1; k++) {
    const p = profile[k], q = profile[k + 1];
    const A = at(f, s0, h + p0[1], d + p0[0]), B = at(f, s0, h + p[1], d + p[0]), C = at(f, s0, h + q[1], d + q[0]);
    g.face3(A, B, C);
    g.face3(at(f, s1, h + p0[1], d + p0[0]), at(f, s1, h + q[1], d + q[0]), at(f, s1, h + p[1], d + p[0]));
  }
}

/** Ready-made profiles for moulding() and Sink.sweep(), scaled by projection `p` and height `h`. */
export const PROFILES = {
  band: (p = 0.08, h = 0.25): Vec2[] => [[0, 0], [p * 0.8, 0], [p, h * 0.1], [p, h * 0.9], [p * 0.8, h], [0, h]],
  cornice: (p = 0.4, h = 0.6): Vec2[] => [[0, 0], [p * 0.2, 0], [p * 0.2, h * 0.25], [p * 0.45, h * 0.4], [p * 0.5, h * 0.55], [p * 0.95, h * 0.62], [p, h * 0.68], [p, h * 0.92], [p * 0.94, h], [0, h * 1.05]],
  plinth: (p = 0.06, h = 0.6): Vec2[] => [[p, 0], [p, h * 0.9], [0, h]],
  coping: (p = 0.05, h = 0.12, t = 0.3): Vec2[] => [[0, 0], [p, 0], [p, h * 0.85], [p - 0.02, h], [-t - p + 0.02, h], [-t - p, h * 0.85], [-t - p, 0], [-t, 0]],
};

/** Angled louvre blades filling a rectangle. */
export function louvres(g: Sink, f: Frame, o: Opening, d = 0, pitch = 0.12, depth = 0.1, vertical = false, oneSided = false) {
  const len = vertical ? o.s1 - o.s0 : o.h1 - o.h0, n = Math.max(1, Math.round(len / pitch)), st = len / n;
  for (let i = 0; i < n; i++) {
    if (vertical) {
      const s = o.s0 + i * st;
      fq(g, f, [s, o.h0, d], [s + st * 0.9, o.h0, d - depth], [s + st * 0.9, o.h1, d - depth], [s, o.h1, d], [1, 0.55, 0.55, 1]);
      if (!oneSided) fq(g, f, [s + st * 0.9, o.h0, d - depth], [s, o.h0, d], [s, o.h1, d], [s + st * 0.9, o.h1, d - depth], [0.5, 0.9, 0.9, 0.5]);
    } else {
      const h = o.h0 + i * st;
      fq(g, f, [o.s0, h, d], [o.s1, h, d], [o.s1, h + st * 0.9, d - depth], [o.s0, h + st * 0.9, d - depth], [1, 1, 0.55, 0.55]);
      if (!oneSided) fq(g, f, [o.s1, h, d], [o.s0, h, d], [o.s0, h + st * 0.9, d - depth], [o.s1, h + st * 0.9, d - depth], [0.7, 0.7, 0.4, 0.4]);
    }
  }
}

/** Railing of posts, a handrail and balusters (or horizontal rails when `rails` > 0). */
export function railing(g: Sink, f: Frame, s0: number, s1: number, h: number, d = 0, o: { height?: number; post?: number; gap?: number; rails?: number; oneSided?: boolean } = {}) {
  const H = o.height ?? 1.05, len = s1 - s0; if (len < 0.1) return;
  const back = o.oneSided ? 0 : F_BACK;
  const side = F_FRONT | back | F_LEFT | F_RIGHT, bar = F_FRONT | back | F_TOP | F_BOTTOM;
  g.box(f, s0, h + H - 0.05, d - 0.03, s1, h + H, d + 0.03, bar, 1);
  const n = Math.max(1, Math.round(len / (o.post ?? 1.5)));
  for (let i = 0; i <= n; i++) { const s = s0 + (len * i) / n; g.box(f, s - 0.025, h, d - 0.025, s + 0.025, h + H - 0.05, d + 0.025, side, 1); }
  if (o.rails) { for (let i = 1; i <= o.rails; i++) { const y = h + (H * i) / (o.rails + 1); g.box(f, s0, y, d - 0.012, s1, y + 0.025, d + 0.012, F_FRONT | back | F_TOP, 1); } return; }
  g.box(f, s0, h + 0.08, d - 0.015, s1, h + 0.11, d + 0.015, F_FRONT | back | F_TOP, 1);
  const m = Math.max(1, Math.round(len / (o.gap ?? 0.13)));
  for (let i = 1; i < m; i++) { const s = s0 + (len * i) / m; g.box(f, s - 0.01, h + 0.11, d - 0.01, s + 0.01, h + H - 0.05, d + 0.01, side, 1); }
}

// ---------------------------------------------------------------- repeated bays

export interface BayGrid {
  cols: number; rows: number; w: number; h: number;
  /** rectangle of cell (i, j) */
  cell(i: number, j: number): Opening;
  each(fn: (c: Opening, i: number, j: number) => void): void;
}

/** Wall-hung air-conditioner condenser on two brackets, centred at s with its base at h. About 36 triangles. */
export function condenser(g: Sink, f: Frame, s: number, h: number, d = 0, color: Surf['color'] = '#c9c7c0') {
  const w = 0.4, H = 0.55, p = 0.34;
  g.surf({ mat: 'paint', color });
  trimBox(g, f, s - w, h, d + 0.02, s + w, h + H, d + p, F_NOBACK, 0.55);
  g.surf({ mat: 'louvre', color: '#55585a' });
  g.rect(f, s - w + 0.07, h + 0.07, s + 0.14, h + H - 0.07, d + p + 0.005);
  g.surf({ mat: 'metal', color: '#6d6f70' });
  for (const x of [s - 0.28, s + 0.28]) trimBox(g, f, x - 0.02, h - 0.04, d, x + 0.02, h, d + p, TV | F_BOTTOM);
  // insulated pipe run up the wall
  g.surf({ mat: 'paint', color: '#b5b2aa' });
  trimBox(g, f, s + w + 0.06, h + 0.2, d, s + w + 0.12, h + H + 0.25, d + 0.06, TV);
}

/** Rainwater downpipe with brackets every `every` metres. */
export function downpipe(g: Sink, f: Frame, s: number, h0: number, h1: number, d = 0, color: Surf['color'] = '#8d8f8e', every = 3) {
  g.surf({ mat: 'paint', color });
  trimBox(g, f, s - 0.055, h0, d + 0.03, s + 0.055, h1, d + 0.14, TV, 0.6);
  g.surf({ mat: 'metal', color: '#5c5e5f' });
  for (let y = h0 + 0.8; y < h1 - 0.3; y += every) trimBox(g, f, s - 0.075, y, d, s + 0.075, y + 0.05, d + 0.155, F_FRONT | F_TOP | F_BOTTOM);
}

/** Fit a whole number of bays and storeys of about `bay` x `floor` into a rectangle. */
export function bayGrid(s0: number, h0: number, s1: number, h1: number, bay: number, floor = h1 - h0): BayGrid {
  const cols = Math.max(1, Math.round((s1 - s0) / bay)), rows = Math.max(1, Math.round((h1 - h0) / floor));
  const w = (s1 - s0) / cols, h = (h1 - h0) / rows;
  const cell = (i: number, j: number): Opening => ({ s0: s0 + i * w, h0: h0 + j * h, s1: s0 + (i + 1) * w, h1: h0 + (j + 1) * h });
  return { cols, rows, w, h, cell, each(fn) { for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) fn(cell(i, j), i, j); } };
}

/** A reusable piece of geometry, authored once in its own frame (s right, h up, d outward). */
export interface Module { tris: number; data: ReturnType<Sink['build']> }

/**
 * Record a module. Inside `fn`, s and h run from the module's bottom-left corner.
 * Facade slots passed to `fn` must come from the sink the module will be stamped into.
 */
export function defineModule(fn: (g: Sink, f: Frame) => void, init?: Surf): Module {
  const g = new Sink(0, 0);
  if (init) g.surf(init);
  fn(g, { x: 0, y: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: 1, len: 1 });
  const data = g.build();
  return { tris: data.tris, data };
}

/**
 * Stamp a module at (s, h, d) in frame f. `scale` stretches it along s, h and d; a negative s scale mirrors it.
 * Plain surfaces keep the module's look unless `restyle` is set, in which case they take the sink's current surface.
 */
export function stamp(g: Sink, m: Module, f: Frame, s: number, h: number, d = 0, scale: [number, number, number] = [1, 1, 1], restyle = false) {
  g.stampRaw(m.data, f, s, h, d, scale, restyle);
}

// ---------------------------------------------------------------- modelled facades

export interface ModelOpts {
  /** recess of the glass behind the wall, metres. Default follows the spec */
  depth?: number;
  /** chamfer around openings, metres (default 0.025) */
  bevel?: number;
  /** projection of modelled mullions from the glass; 0 leaves bars to the shader */
  bars?: number;
  /** add projecting sills to punched windows (default true) */
  sills?: boolean;
  reveal?: Surf; frame?: Surf; trim?: Surf;
  /** upper limit in frame height; above it the wall stays flat */
  upTo?: number;
  /** stop modelling after about this many triangles */
  budget?: number;
  /** bolder trim: deeper sills, raised surrounds or sunshades, and string courses (default false) */
  rich?: boolean;
  /** bevelled trim and finer arches, for high and ultra */
  fine?: boolean;
  /** condensers and downpipes on older residential facades (default false) */
  fixtures?: boolean;
  /** internal: cells to leave flat */
  blocked?: (o: Opening) => boolean;
  /** internal: only these cells get joinery */
  only?: (o: Opening) => boolean;
  /** internal: areas in front of the wall that trim must avoid */
  crowded?: (o: Opening) => boolean;
}

/** Whether a layout can be modelled, and how. */
export function modelKind(L: FacadeLayout): 'recess' | 'caps' | null {
  if (L.x1 - L.x0 < 0.05 || L.y1 - L.y0 < 0.05 || L.openBay || L.decorated) return null;
  if (L.pat === 4 || L.pat === 5) return L.frame > 0 || L.pat === 5 ? 'caps' : null;
  if (L.pat <= 3 || L.pat === 6 || L.pat === 7 || L.pat === 11 || L.pat === 13) return L.relief > 0.05 ? 'recess' : null;
  return null;
}
export function modelDepth(L: FacadeLayout, o: ModelOpts = {}) {
  if (o.depth !== undefined) return o.depth;
  if (L.pat === 11) return clamp(L.recess * L.relief, 0.9, 1.6);
  return clamp(Math.max(L.recess, 0.2) * L.relief * (L.curtain ? 1 : 1.35), 0.1, 1.2);
}

const scanOf = (c: number): Surf['scan'] => (c === SCAN_OFF ? 'none' : c ? SCANS[c - 1] : undefined);

/**
 * Emit modelled geometry for the facade rectangle [s0,s1]x[h0,h1] at depth d, using the same uv mapping
 * as Sink.rect (uv = [u0, v0, uScale]). Writes into whatever tier the sink is in. Returns false if unsupported.
 */
export function emitModelled(g: Sink, f: Frame, slot: number, s0: number, h0: number, s1: number, h1: number, d: number, uv: [number, number, number?], o: ModelOpts = {}, aoK = 1): boolean {
  const L = facadeLayout(g.raw().fac, slot), kind = modelKind(L);
  if (!kind) return false;
  const k = uv[2] ?? 1, u0 = uv[0], vo = uv[1];
  const S = (u: number) => (u - u0) / k, H = (v: number) => v - vo;
  const ua = u0 + s0 * k, ub = u0 + s1 * k, va = vo + h0, vb = vo + h1;
  const st = g.save();
  const face = (a: number, b: number, c: number, e: number, dd: number, mode: number, lo = 1, hi = 1) => {
    g.facade(slot, aoK).mode(mode); g.rect(f, a, b, c, e, dd, uv, lo, hi);
  };
  const mat = MATERIALS[L.mat] ?? 'concrete';
  const frameS: Surf = o.frame ?? { mat: 'metal', color: L.frameCol };
  const wallCol = L.pat === 0 ? mixHex(L.wall, L.trim, 0.35) : L.pat === 6 ? L.trim : L.wall;
  const revS: Surf = o.reveal ?? { mat, color: L.pat === 11 ? shadeHex(wallCol, 0.92) : mixHex(wallCol, L.trim, 0.6), scan: scanOf(L.scan) };
  const trimS: Surf = o.trim ?? { mat, color: L.trim };
  const t0 = g.inClose ? g.closeTris : g.triCount, used = () => (g.inClose ? g.closeTris : g.triCount) - t0;
  const budget = o.budget ?? 1e9;
  const top = Math.min(h1, o.upTo ?? h1);
  const j0 = Math.floor(va / L.floor + 1e-4), j1 = Math.ceil(vb / L.floor - 1e-4);
  const i0 = Math.floor(ua / L.bay + 1e-4), i1 = Math.ceil(ub / L.bay - 1e-4);
  const isMech = (j: number) => L.mech >= 8 && j > 0 && ((j % L.mech) + L.mech) % L.mech === L.mech - 1;

  if (kind === 'caps') {
    // mullion caps stand proud of the glass plane
    const cap = o.bars ?? clamp(L.cap, 0.06, 0.5);
    let lim = top;
    if (L.mech >= 8) for (let j = j0; j < j1; j++) if (isMech(j) && H(j * L.floor) < lim) { lim = Math.max(h0, H(j * L.floor)); break; }
    if (lim - h0 < 0.5 || cap <= 0) { g.restore(st); return false; }
    face(s0, h0, s1, lim, d, FM_CAPPED); face(s0, lim, s1, h1, d, 0);
    g.surf(frameS);
    const hw = Math.max(0.025, L.frame);
    const finS = Math.max(L.bay / Math.max(1, Math.floor(L.bay / 0.8 + 0.5)), 0.3);
    const cw = L.bay * (L.x1 - L.x0), pitch = L.pat === 5 ? finS : cw / L.split[0];
    const vert = F_FRONT | F_LEFT | F_RIGHT;
    const fin = (s: number, w: number, p: number) => {
      const a = Math.max(s0, s - w), b = Math.min(s1, s + w); if (b - a < 0.01) return;
      if (o.blocked?.({ s0: a, h0, s1: b, h1: lim })) return;
      trimBox(g, f, a, h0, d, b, lim, d + p, vert | F_TOP, 0.7);
    };
    if (L.pat === 5) for (let u = Math.ceil(ua / pitch - 1e-3) * pitch; u < ub; u += pitch) fin(S(u + 0.05), 0.05, cap);
    else for (let i = i0; i < i1; i++) for (let q = 0; q < L.split[0]; q++) {
      const u = (i + L.x0) * L.bay + q * pitch;
      if (q === 0 && L.struct >= 2 && i % L.struct === 0) fin(S(i * L.bay), L.curtain ? 0.12 : 0.2, cap * 1.6);
      else fin(S(q === 0 ? i * L.bay : u), hw, cap);
    }
    if (L.pat === 4) {
      const ch = L.floor * (L.y1 - L.y0);
      for (let j = j0; j < j1; j++) for (let q = 0; q <= L.split[1]; q++) {
        const y = H((j + L.y0) * L.floor + (q * ch) / L.split[1]);
        if (y < h0 + hw || y > lim - hw) continue;
        if (o.blocked?.({ s0, h0: y - hw, s1, h1: y + hw })) continue;
        trimBox(g, f, s0, y - hw, d, s1, y + hw, d + cap * 0.55, TH, 0.7);
      }
    }
    g.restore(st); return true;
  }

  const depth = modelDepth(L, o), back = d - depth;
  const grp = Math.max(1, L.group), contX = L.pat === 1 || L.pat === 6 || (L.x1 - L.x0 > 0.95 && grp < 2), contY = L.pat === 2;
  const barP = o.bars ?? clamp(L.cap, o.rich ? 0.06 : 0.04, Math.max(0.06, depth * 0.6));
  const shutter = L.pat === 13, arch = L.pat === 7;
  const gmode = barP > 0 && L.frame > 0 && !shutter && !arch ? FM_GLASS : FM_GLASS_BARS;
  const bev = o.bevel ?? 0.025;
  const punched = L.pat === 3 || arch || shutter || (L.pat === 0 && !L.curtain);
  const subW = (L.x1 - L.x0) / grp;
  const revA: Surf = { ...revS, ao: (revS.ao ?? 1) * aoK };
  const tb = o.fine ? (a: number, b: number, c: number, e: number, q: number, r: number, faces: number, A = 0.7) => bevelBox(g, f, a, b, c, e, q, r, { bevel: 0.02, faces, aoIn: A })
    : (a: number, b: number, c: number, e: number, q: number, r: number, faces: number, A = 0.7) => trimBox(g, f, a, b, c, e, q, r, faces, A);
  const crowded = o.crowded ?? o.blocked;
  const free = (a: number, b: number, c: number, e: number) => a >= s0 - 1e-3 && c <= s1 + 1e-3 && b >= h0 - 1e-3 && e <= h1 + 1e-3 && !crowded?.({ s0: a, h0: b, s1: c, h1: e });
  const pier = ((1 - (L.x1 - L.x0)) * L.bay) / k / 2 + (grp > 1 ? (subW * 0.14 * L.bay) / k : 0);
  const gapY = (1 - (L.y1 - L.y0)) * L.floor;
  // one dressing per facade so a building reads as designed
  const style = Math.floor(L.seed * 7.31) % 3;
  const dress = !o.rich || L.curtain || L.pat === 11 ? 0
    : shutter || arch ? 1
    : punched && !contX ? (L.inter === 0 ? (style === 0 ? 2 : 3) : style === 1 ? 2 : 1)
    : contX && L.pat === 1 ? 2 : 0;

  const fitted = !!o.fixtures && L.inter === 1 && L.wear >= 0.3 && punched && !contX && !arch && !shutter && (mat === 'concrete' || mat === 'plaster');
  let fittedTop = h0;

  // openings of one row in frame s, merged when continuous
  type Hole = { a: number; b: number; cells: number[] };
  let kept: [number, number][] = [];
  // wall between openings; cells left unmodelled keep their drawn windows
  const between = (a: number, b: number, y0: number, y1: number) => {
    for (const [p, q] of kept) {
      if (q <= a + 1e-3 || p >= b - 1e-3) continue;
      const c0 = Math.max(a, p), c1 = Math.min(b, q);
      if (c0 - a > 1e-3) face(a, y0, c0, y1, d, FM_WALL);
      face(c0, y0, c1, y1, d, 0); a = c1;
    }
    if (b - a > 1e-3) face(a, y0, b, y1, d, FM_WALL);
  };
  const rowHoles = (y0: number, y1: number): Hole[] => {
    const out: Hole[] = []; kept = [];
    for (let i = i0; i < i1; i++) for (let q = 0; q < grp; q++) {
      let x0 = L.x0 + q * subW, x1 = x0 + subW;
      if (grp > 1) { x0 += subW * 0.14; x1 = x0 + subW * 0.72; }
      if (contX) { x0 = 0; x1 = 1; }
      const ra = S((i + x0) * L.bay), rb = S((i + x1) * L.bay);
      const a = Math.max(s0, ra), b = Math.min(s1, rb);
      if (b - a <= 1e-3) continue;
      if (b - a < 0.25 || (!contX && (a > ra + 0.02 || b < rb - 0.02)) || o.blocked?.({ s0: a, h0: y0, s1: b, h1: y1 })) {
        const l = kept[kept.length - 1];
        if (l && Math.abs(l[1] - a) < 1e-3) l[1] = b; else kept.push([a, b]);
        continue;
      }
      const prev = out[out.length - 1];
      if (contX && prev && Math.abs(prev.b - a) < 1e-3) { prev.b = b; prev.cells.push(i); }
      else out.push({ a, b, cells: [i] });
    }
    return out;
  };

  let y = h0, below = new Set<string>(), skipped = false;
  for (let j = j0; j < j1; j++) {
    const ra = H((j + (contY ? 0 : L.y0)) * L.floor), rb = H((j + (contY ? 1 : L.y1)) * L.floor);
    let ya = Math.max(h0, ra); const yb = Math.min(h1, rb);
    if (yb - ya < 0.3) { if (yb > ya) skipped = true; continue; }
    if (yb > top + 0.01) break;
    const last = used() > budget;
    if (isMech(j) || (!contY && (ya > ra + 0.02 || yb < rb - 0.02))) { skipped = true; continue; }
    const holes = rowHoles(ya, yb);
    if (!holes.length) { skipped = true; continue; }
    if (ya - y > 1e-3) face(s0, y, s1, ya, d, skipped ? 0 : FM_WALL);
    skipped = false;
    ya = Math.max(ya, y);
    let x = s0; const above = new Set<string>();
    for (const hl of holes) {
      const { a, b } = hl, w = b - a, hh = yb - ya;
      const A = recessAO(w, hh, depth);
      const cb = contY || arch ? 0 : Math.min(bev, depth * 0.4);
      // the chamfer eats into the opening so wall pieces stay rectangular
      const inner: Opening = { s0: a + cb, h0: ya + cb, s1: b - cb, h1: yb - cb };
      if (a - x > 1e-3) between(x, a, ya, yb);
      x = b;
      const key = contY ? Math.round(a * 100) + ':' + Math.round(b * 100) : '';
      const foot = !contY || !below.has(key);
      const nextY = H((j + 2) * L.floor);
      const head = !contY || !!o.blocked || yb >= h1 - 0.01 || isMech(j + 1) || Math.min(h1, nextY) > top + 0.01 || Math.min(h1, nextY) - yb < 0.3 || last;
      if (!head) above.add(key);
      g.surf(revA);
      if (arch) {
        const r = w / 2, cy = Math.max(ya, yb - r), ry = yb - cy, cxm = a + r, n = o.fine ? 14 : 8;
        revealBox(g, f, { s0: a, h0: ya, s1: b, h1: cy }, depth, { d, ao: A, head: false });
        for (let q = 0; q < n; q++) {
          const t0 = (q / n) * Math.PI, t1 = ((q + 1) / n) * Math.PI;
          const p0 = cxm + r * Math.cos(t0), q0 = cy + ry * Math.sin(t0), p1 = cxm + r * Math.cos(t1), q1 = cy + ry * Math.sin(t1);
          g.surf(revA); fq(g, f, [p1, q1, back], [p0, q0, back], [p0, q0, d], [p1, q1, d], [A * 0.85, A * 0.85, 0.8, 0.8]);
          const cs = q < n / 2 ? b : a;
          g.facade(slot, aoK).mode(FM_WALL);
          const v = fv(g, f, p0, q0, d, 0, 0, 1, 1, u0 + p0 * k, vo + q0);
          fv(g, f, cs, yb, d, 0, 0, 1, 1, u0 + cs * k, vo + yb); fv(g, f, p1, q1, d, 0, 0, 1, 1, u0 + p1 * k, vo + q1);
          g.tri(v, v + 1, v + 2);
          if (dress && pier > 0.14 && free(a - 0.12, cy, b + 0.12, yb + 0.12)) {
            g.surf(trimS);
            const R0 = cxm + (r + 0.12) * Math.cos(t0), Q0 = cy + (ry + 0.12) * Math.sin(t0), R1 = cxm + (r + 0.12) * Math.cos(t1), Q1 = cy + (ry + 0.12) * Math.sin(t1);
            fq(g, f, [p0, q0, d + 0.06], [R0, Q0, d + 0.06], [R1, Q1, d + 0.06], [p1, q1, d + 0.06]);
            fq(g, f, [R0, Q0, d + 0.06], [R0, Q0, d], [R1, Q1, d], [R1, Q1, d + 0.06], [1, 0.75, 0.75, 1]);
            fq(g, f, [p0, q0, d], [p0, q0, d + 0.06], [p1, q1, d + 0.06], [p1, q1, d], 0.75);
          }
        }
        if (dress && pier > 0.14 && free(a - 0.12, ya, b + 0.12, cy)) { g.surf(trimS); trimBox(g, f, a - 0.12, ya, d, a, cy, d + 0.06, TV); trimBox(g, f, b, ya, d, b + 0.12, cy, d + 0.06, TV); }
      } else if (o.rich && !o.reveal) {
        // reveals keep the facade's identity so lit rooms spill onto them at night
        const heading = Math.round(((Math.atan2(f.nz, f.nx) / (Math.PI * 2)) + 1) % 1 * 255);
        const { s0: ia, h0: ib, s1: ic, h1: ie } = inner, m = d - cb;
        const U = (s: number) => u0 + clamp(s, a + 0.02, b - 0.02) * k, V = (y: number) => vo + clamp(y, ya + 0.02, yb - 0.02);
        const rv = (s: number, y: number, dd: number, ns: number, nh: number, t: number, ao: number) => { g.bytes(Math.round(t * 255), heading, nh < 0 ? 255 : 0); return fv(g, f, s, y, dd, ns, nh, 0, ao, U(s), V(y)); };
        const quad = (i: number) => { g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3); };
        g.facade(slot, aoK).mode(FM_REVEAL);
        let i = rv(ia, ib, m, 1, 0, 0, 0.92); rv(ia, ib, back, 1, 0, 1, A); rv(ia, ie, back, 1, 0, 1, A * 0.9); rv(ia, ie, m, 1, 0, 0, 0.85); quad(i);
        i = rv(ic, ib, back, -1, 0, 1, A); rv(ic, ib, m, -1, 0, 0, 0.92); rv(ic, ie, m, -1, 0, 0, 0.85); rv(ic, ie, back, -1, 0, 1, A * 0.9); quad(i);
        if (head) { i = rv(ia, ie, back, 0, -1, 1, A * 0.8); rv(ic, ie, back, 0, -1, 1, A * 0.8); rv(ic, ie, m, 0, -1, 0, 0.7); rv(ia, ie, m, 0, -1, 0, 0.7); quad(i); }
        if (foot) { i = rv(ia, ib, m, 0, 1, 0, 1); rv(ic, ib, m, 0, 1, 0, 1); rv(ic, ib, back, 0, 1, 1, Math.min(1, A + 0.2)); rv(ia, ib, back, 0, 1, 1, Math.min(1, A + 0.2)); quad(i); }
        if (cb >= 0.002) { g.surf(revA); revealBox(g, f, inner, depth, { d, bevel: cb, ao: A, head, sill: foot, chamferOnly: true }); }
      } else revealBox(g, f, inner, depth, { d, bevel: cb, ao: A, head, sill: foot });
      face(inner.s0, inner.h0, inner.s1, inner.h1, back, gmode, Math.min(1, A + 0.25), A + 0.05);
      if (gmode === FM_GLASS) {
        g.surf(frameS);
        const hw = L.frame, p = back + barP;
        const spans: [number, number][] = contX ? hl.cells.map((i) => [S((i + L.x0) * L.bay), S((i + L.x1) * L.bay)]) : [[a, b]];
        for (const [c0, c1] of spans) for (let q = contX ? 0 : 1; q < L.split[0]; q++) {
          const s = c0 + ((c1 - c0) * q) / L.split[0];
          if (s - hw > inner.s0 + 0.05 && s + hw < inner.s1 - 0.05) trimBox(g, f, s - hw, inner.h0, back, s + hw, inner.h1, p, TV, 0.7);
        }
        const r0 = H((j + L.y0) * L.floor), r1 = H((j + L.y1) * L.floor);
        for (let q = contY ? 0 : 1; q < L.split[1]; q++) {
          const yy = r0 + ((r1 - r0) * q) / L.split[1];
          if (yy - hw > inner.h0 + 0.05 && yy + hw < inner.h1 - 0.05) trimBox(g, f, inner.s0, yy - hw, back, inner.s1, yy + hw, back + barP * 0.8, TH, 0.7);
        }
        windowFrame(g, f, inner.s0, inner.h0, inner.s1, inner.h1, back, hw * 1.3, barP, 1, 1, (foot ? 1 : 0) | (head ? 2 : 0) | (contX ? 0 : 12));
      } else if (shutter && barP > 0) {
        g.surf({ mat: 'paint', color: o.frame?.color ?? L.frameCol });
        const ty = ya + hh * 0.72;
        windowFrame(g, f, inner.s0, inner.h0, inner.s1, inner.h1, back, 0.05, 0.04);
        trimBox(g, f, inner.s0, ty - 0.04, back, inner.s1, ty + 0.04, back + 0.04, TH);
      }
      if (L.pat === 11) {
        const yb2 = Math.min(yb - 0.3, H(j * L.floor) + 1.15);
        if (yb2 > ya + 0.4) {
          if (L.glassBal && o.rich) {
            g.surf({ mat: 'metal', color: mixHex(L.frameCol, '#b0b0b0', 0.4) });
            trimBox(g, f, a, yb2 - 0.05, d - 0.1, b, yb2, d - 0.04, TH);
            const n = Math.max(1, Math.round(w / 1.5));
            for (let q = 1; q < n; q++) { const s = a + (w * q) / n; trimBox(g, f, s - 0.02, ya, d - 0.09, s + 0.02, yb2, d - 0.05, TV); }
            g.surf({ mat: 'glass', color: '#5d6a6c' }); g.rect(f, a, ya, b, yb2 - 0.05, d - 0.07);
          } else { g.surf(trimS); bevelBox(g, f, a, ya, d - 0.14, b, yb2, d - 0.02, { bevel: 0.02, faces: F_FRONT | F_TOP | F_BACK }); }
        }
        continue;
      }
      if (fitted && gapY > 1.15 && w > 1.1 && f.y + ya - g.groundY > 4 && f.y + ya - g.groundY < 30) {
        // units line up in the same bays on every floor
        const col = (Math.imul(hl.cells[0] + 977, 2654435761) ^ Math.floor(L.seed)) >>> 0;
        const cx = b - 0.6, cy = ya - 0.85;
        if (col % 3 === 0 && free(cx - 0.45, cy - 0.1, cx + 0.55, cy + 0.8)) condenser(g, f, cx, cy, d);
      }
      if ((o.sills ?? true) && punched && !contX && ya - h0 > 0.1 && !crowded?.({ s0: a - 0.1, h0: ya - 0.12, s1: b + 0.1, h1: ya })) {
        g.surf(trimS);
        if (o.rich) { const ov = Math.min(0.1, pier); tb(a - ov, ya - 0.1, d, b + ov, ya, d + 0.13, F_NOBACK); }
        else sillLip(g, f, a, b, ya, d);
      }
      if (!dress || arch) continue;
      const sw = Math.min(0.14, pier * 0.8, gapY * 0.3);
      if (dress === 1 && sw > 0.06 && free(a - sw, ya, b + sw, yb + sw)) {
        g.surf(trimS);
        tb(a - sw, ya, d, a, yb, d + 0.05, TV); tb(b, ya, d, b + sw, yb, d + 0.05, TV);
        tb(a - sw - 0.03, yb, d, b + sw + 0.03, yb + sw * 1.2, d + 0.1, F_NOBACK);
      } else if (dress === 2 && gapY > 0.4) {
        const ov = contX ? 0 : Math.min(0.15, pier), y0 = yb + 0.02;
        if (free(a - ov, y0, b + ov, y0 + 0.12)) { g.surf(trimS); tb(a - ov, y0, d, b + ov, y0 + 0.1, d + (contX ? 0.4 : 0.35), F_NOBACK, 0.6); }
      } else if (dress === 3 && sw > 0.06 && free(a - sw, ya, b + sw, yb + sw)) {
        g.surf(trimS);
        tb(a - sw, ya, d, a, yb, d + 0.12, TV); tb(b, ya, d, b + sw, yb, d + 0.12, TV);
        tb(a - sw, yb, d, b + sw, yb + sw, d + 0.12, F_NOBACK);
      }
    }
    if (s1 - x > 1e-3) between(x, s1, ya, yb);
    // string course on the floor line
    if (dress && !contX && gapY > 0.8 && (shutter || arch || L.inter !== 0)) {
      const yl = H(j * L.floor);
      if (yl - 0.1 > h0 + 0.5 && ya - yl > 0.4 && free(s0, yl - 0.1, s1, yl + 0.1)) { g.surf(trimS); tb(s0, yl - 0.1, d, s1, yl + 0.1, d + 0.08, TH); }
    }
    y = yb; below = above; fittedTop = yb;
    if (last) break;
  }
  if (h1 - y > 1e-3) face(s0, y, s1, h1, d, 0);
  if (fitted && pier > 0.4 && fittedTop - h0 > 5) {
    for (let i = i0 + 1 + (Math.floor(L.seed) % 3); i < i1; i += 5) {
      const s = S(i * L.bay);
      if (s > s0 + 0.5 && s < s1 - 0.5 && free(s - 0.15, h0, s + 0.15, fittedTop)) downpipe(g, f, s, h0, fittedTop, d, mixHex(wallCol, '#80827f', 0.5), L.floor);
    }
  }
  g.restore(st);
  return true;
}

/**
 * Window joinery standing proud of a flat facade that stays in place: frames, mullions and sills.
 * Suits glazing that already sits behind modelled piers and ledges. `blocked` skips windows.
 */
export function emitJoinery(g: Sink, f: Frame, slot: number, s0: number, h0: number, s1: number, h1: number, d: number, uv: [number, number, number?], o: ModelOpts = {}) {
  const L = facadeLayout(g.raw().fac, slot);
  if (!modelKind(L) || L.pat === 4 || L.pat === 5 || L.pat === 7 || L.pat === 11 || L.pat === 13 || L.frame <= 0) return;
  const k = uv[2] ?? 1, S = (u: number) => (u - uv[0]) / k, H = (v: number) => v - uv[1];
  const ua = uv[0] + s0 * k, ub = uv[0] + s1 * k, top = Math.min(h1, o.upTo ?? h1), budget = o.budget ?? 1e9;
  const st = g.save(), t0 = g.closeTris + g.triCount;
  const grp = Math.max(1, L.group), subW = (L.x1 - L.x0) / grp, contX = L.pat === 1 || L.pat === 6 || (L.x1 - L.x0 > 0.95 && grp < 2), contY = L.pat === 2;
  const frameS: Surf = o.frame ?? { mat: 'metal', color: L.frameCol }, trimS: Surf = o.trim ?? { mat: MATERIALS[L.mat] ?? 'concrete', color: L.trim };
  const hw = clamp(L.frame * 1.6, 0.05, 0.1), p = o.bars ?? 0.09;
  const punched = !contX && !contY && !L.curtain && (o.sills ?? true);
  for (let j = Math.floor((uv[1] + h0) / L.floor + 1e-4); H(j * L.floor) < top; j++) {
    if (g.closeTris + g.triCount - t0 > budget) break;
    if (L.mech >= 8 && j > 0 && ((j % L.mech) + L.mech) % L.mech === L.mech - 1) continue;
    const ya = H((j + L.y0) * L.floor), yb = H((j + L.y1) * L.floor);
    if (ya < h0 - 0.02 || yb > top + 0.01 || yb - ya < 0.4) continue;
    for (let i = Math.floor(ua / L.bay + 1e-4); S(i * L.bay) < s1 - 1e-3; i++) for (let q = 0; q < grp; q++) {
      let x0 = L.x0 + q * subW, x1 = x0 + subW;
      if (grp > 1) { x0 += subW * 0.14; x1 = x0 + subW * 0.72; }
      const ra = S((i + x0) * L.bay), rb = S((i + x1) * L.bay), a = Math.max(s0, ra), b = Math.min(s1, rb);
      if (b - a < 0.3) continue;
      const cut = a > ra + 0.02 || b < rb - 0.02;
      if (cut && !contX) continue;
      if (o.only && !o.only({ s0: a, h0: ya, s1: b, h1: yb })) continue;
      if (o.blocked?.({ s0: a, h0: ya, s1: b, h1: yb })) continue;
      g.surf(frameS);
      windowFrame(g, f, a, ya, b, yb, d, hw, p, cut ? 1 : Math.min(6, L.split[0]), Math.min(4, L.split[1]), contX ? 7 : 15);
      if (punched && (ya - h0 > 0.15 || o.rich) && !o.blocked?.({ s0: a - 0.06, h0: ya - 0.12, s1: b + 0.06, h1: ya })) { g.surf(trimS); trimBox(g, f, a - 0.06, ya - 0.09, d, b + 0.06, ya, d + 0.12, F_NOBACK); }
    }
  }
  g.restore(st);
}

/**
 * Drop-in for Sink.facadeRect that models real recesses, reveals, sills and mullions near the camera
 * and keeps the flat facade beyond. Lighting and glass match the flat version.
 */
export function modelledFacade(ctx: BuildCtx, f: Frame, slot: number, bay: number, s0: number, h0: number, s1: number, h1: number, d = 0, vBase = h0, o: ModelOpts = {}) {
  const w = s1 - s0, n = Math.max(1, Math.round(w / bay)), k = (n * bay) / w;
  const base = (g: Sink) => g.facadeRect(f, slot, bay, s0, h0, s1, h1, d, vBase);
  if (!ctx.close || !modelKind(facadeLayout(ctx.g.raw().fac, slot))) { base(ctx.g); return false; }
  return closeSwap(ctx, base, (g) => { if (!emitModelled(g, f, slot, s0, h0, s1, h1, d, [-s0 * k, -vBase, k], o)) base(g); });
}
