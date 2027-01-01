// Modelled foreground for pinned rooms: the shared set of pieces that stand in the bay in front of the image.
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP } from '../core/sink';
import type { Frame, Sink } from '../core/sink';
import { clamp, mixHex, shadeHex } from '../core/geom';
import type { Rng } from '../core/geom';
import type { Hex, Vec3 } from '../core/types';
import { roomSetOf } from './catalog';
import type { RoomId } from './catalog';
import { FIT_SCANS, FIT_TAG } from './pin';

export type Scan = (typeof FIT_SCANS)[number];

export const MATTE = 0, SATIN = 1, METAL = 2, LAMP = 3;
type P3 = [number, number, number];
type K4 = [number, number, number, number];

/** Draws in a bay: s across from its left edge, h up from its floor, d from 0 at the opening to -D at the image. */
export class Bay {
  private code: number;
  /** lamps as [s, h, d]; light pools under them and fades between */
  lamps: P3[] = [];
  private shades: [number, number, number, number, number, number][] = [];
  /** wall lamps as [s, h, d] */
  sconces: P3[] = [];
  /** pieces standing against a wall, as [s0, h0, d0, s1, h1, d1] */
  private hung: number[][] = [];
  /** local frame of the piece being drawn: origin and quarter turns */
  private o: [number, number, number, number] = [0, 0, 1, 0];
  constructor(readonly g: Sink, readonly f: Frame, readonly W: number, readonly H: number, readonly D: number, warm: number, private level: number, readonly rich = false, lit = 0) {
    this.code = 2 + Math.round(clamp(warm, 0, 1) * 7) * 4 + lit * 32;
  }
  use(color: Hex, fin = MATTE, scan: Scan = 'none') {
    const g = this.g;
    g.surf({ mat: scan === 'none' ? 'paint' : undefined, scan, color, glow: this.level * 100 / 60 }).mode(FIT_TAG + FIT_SCANS.indexOf(scan));
    const st = g.save(); st[7] = this.code + fin; g.restore(st);
    return this;
  }
  /** Draw `fn` about (s, d), its front turned a quarter toward +s (1) or -s (-1). */
  turned(s: number, d: number, dir: number, fn: () => void) { this.o = [s, d, 0, dir]; fn(); this.o = [0, 0, 1, 0]; }
  private L(s: number, d: number): [number, number] { const [os, od, c, n] = this.o; return [os + s * c + d * n, od + d * c - s * n]; }
  at(s: number, h: number, d: number): Vec3 { const f = this.f; return [f.x + f.tx * s + f.nx * d, f.y + h, f.z + f.tz * s + f.nz * d]; }
  /** Light reaching a point of the bay. */
  light(s: number, h: number, d: number) {
    let e = 0;
    for (const l of this.lamps) {
      const dy = Math.max(l[1] - h, 0.2), r2 = (s - l[0]) ** 2 + (d - l[2]) ** 2;
      e = Math.max(e, 1 / (1 + r2 / (0.3 + 0.28 * dy * dy)));
    }
    return 0.5 + 0.5 * e;
  }
  /** Shade of a side wall at a point: light from the lamps and sconces, occlusion at its edges and around what stands against it. */
  wallShade(s: number, h: number, d: number) {
    let k = 0.35 + 0.6 * this.light(s, h, d);
    for (const l of this.sconces) {
      if (Math.abs(l[0] - s) > 0.6) continue;
      // a sconce throws a cone up and down the wall
      const dy = h - l[1], dz = d - l[2], r2 = dz * dz * 5 + dy * dy * 1.2;
      k += 0.55 / (1 + r2 * 3);
    }
    k *= 0.55 + 0.45 * clamp(Math.min(h, this.H - h) / 0.6, 0, 1);
    k *= 0.7 + 0.3 * clamp(Math.min(-d, this.D + d) / 0.4, 0, 1);
    for (const [a, b, c, e, f, g] of this.hung) {
      if (Math.max(a - s, s - e) > 0.3) continue;
      // shadow falls a little below the piece
      const t = Math.hypot(Math.max(b - 0.15 - h, h - f, 0), Math.max(c - d, d - g, 0)) / 0.35;
      if (t < 1) k *= 0.4 + 0.6 * t * t * (3 - 2 * t);
    }
    return k;
  }
  /** Occlusion on the wall behind a piece. */
  cast(s0: number, h0: number, d0: number, s1: number, h1: number, d1: number) {
    const a = this.L(s0, d0), b = this.L(s1, d1);
    this.hung.push([Math.min(a[0], b[0]), h0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), h1, Math.max(a[1], b[1])]);
  }
  sconce(s: number, h: number, d: number) { const [x, z] = this.L(s, d); this.sconces.push([x, h, z]); }
  /** How squarely a face turns to its nearest lamp. */
  private facing(s: number, h: number, d: number, ns: number, ny: number, nd: number) {
    let best = 1e9, l: P3 | undefined;
    for (const q of this.lamps) { const r = (q[0] - s) ** 2 + (q[2] - d) ** 2; if (r < best) { best = r; l = q; } }
    if (!l) return 1;
    // lamps are pulled toward the opening so that faces seen from the street stay readable
    const x = l[0] - s + 0.5, y = l[1] - h, z = l[2] - d + 0.9, m = Math.hypot(x, y, z) || 1;
    return 0.62 + 0.5 * Math.max(0, (x * ns + y * ny + z * nd) / m);
  }
  private v(p: P3, n: P3, u: number, w: number, k: number) {
    const [s, d] = this.L(p[0], p[2]), [, , c, q] = this.o, f = this.f;
    const ns = n[0] * c + n[2] * q, nd = n[2] * c - n[0] * q, P = this.at(s, p[1], d);
    return this.g.vtx(P[0], P[1], P[2], f.tx * ns + f.nx * nd, n[1], f.tz * ns + f.nz * nd, u, w, k * this.light(s, p[1], d) * this.facing(s, p[1], d, ns, n[1], nd));
  }
  /** Whether a face at (s, h, d) of the current piece, turned to (ns, ny, nd), can be seen from anywhere in front of the opening. */
  private seen(s: number, h: number, d: number, ns: number, ny: number, nd: number) {
    const [x, z] = this.L(s, d), [, , c, q] = this.o, a = ns * c + nd * q, b = nd * c - ns * q;
    // the corner of the opening furthest along the normal
    return a * ((a > 0 ? this.W : 0) - x) + ny * ((ny > 0 ? this.H : 0) - h) + b * (0.05 - z) > -0.02;
  }
  /** Quad counter-clockwise from its front, with shade per corner. */
  q(a: P3, b: P3, c: P3, e: P3, k: number | K4 = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    let n: P3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-9) return;
    n = [n[0] / l, n[1] / l, n[2] / l];
    if (!this.seen(a[0], a[1], a[2], n[0], n[1], n[2])) return;
    const K: K4 = typeof k === 'number' ? [k, k, k, k] : k;
    const flat = Math.abs(n[1]) > 0.7, along = Math.abs(n[2]) > Math.abs(n[0]);
    const P = [a, b, c, e];
    let i = 0;
    for (let j = 0; j < 4; j++) {
      const p = P[j], [s, d] = this.L(p[0], p[2]);
      const w = this.v(p, n, flat ? s : along ? p[0] : p[2], flat ? d : p[1], K[j]);
      if (!j) i = w;
    }
    this.g.tri(i, i + 1, i + 2); this.g.tri(i, i + 2, i + 3);
  }
  /** Box whose upright faces darken toward `lo` at the bottom. */
  box(s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, lo = 0.6, hi = 1, faces = F_FRONT | F_LEFT | F_RIGHT | F_TOP) {
    if (s1 - s0 < 0.004 || h1 - h0 < 0.004 || d1 - d0 < 0.004) return;
    const K: K4 = [lo, lo, hi, hi], S: K4 = [lo * 0.72, lo * 0.72, hi * 0.72, hi * 0.72], S2: K4 = [lo * 0.95, lo * 0.95, hi * 0.95, hi * 0.95];
    if (faces & F_FRONT) this.q([s0, h0, d1], [s1, h0, d1], [s1, h1, d1], [s0, h1, d1], K);
    if (faces & F_BACK) this.q([s1, h0, d0], [s0, h0, d0], [s0, h1, d0], [s1, h1, d0], S2);
    if (faces & F_LEFT) this.q([s0, h0, d0], [s0, h0, d1], [s0, h1, d1], [s0, h1, d0], S);
    if (faces & F_RIGHT) this.q([s1, h0, d1], [s1, h0, d0], [s1, h1, d0], [s1, h1, d1], S2);
    if (faces & F_TOP) this.q([s0, h1, d1], [s1, h1, d1], [s1, h1, d0], [s0, h1, d0], hi);
    if (faces & F_BOTTOM) this.q([s0, h0, d0], [s1, h0, d0], [s1, h0, d1], [s0, h0, d1], lo);
  }
  /** Upright turned solid. `prof` lists [radius, height] from the bottom up. */
  lathe(s: number, h: number, d: number, prof: [number, number][], seg = 8, lo = 0.55, hi = 1, cap = true) {
    const g = this.g, top = prof[prof.length - 1][1] || 1, m = prof.length;
    if (this.rich) seg += 4;
    const col = new Int32Array(seg + 1).fill(-1);
    const column = (i: number) => {
      if (col[i] >= 0) return col[i];
      col[i] = g.vertexCount;
      const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = -Math.sin(a);
      for (let j = 0; j < m; j++) {
        const [r, y] = prof[j], p0 = prof[Math.max(0, j - 1)], p1 = prof[Math.min(m - 1, j + 1)];
        const sl = (p0[0] - p1[0]) / Math.max(0.01, p1[1] - p0[1]), k = 1 / Math.hypot(1, sl);
        // one side of every piece catches more light
        const lit = 0.9 + 0.12 * ca + 0.06 * sa;
        this.v([s + ca * r, h + y, d + sa * r], [ca * k, sl * k, sa * k], a * 0.3, y, (lo + (hi - lo) * (y / top)) * lit);
      }
      return col[i];
    };
    for (let i = 0; i < seg; i++) {
      const a = ((i + 0.5) / seg) * Math.PI * 2, ca = Math.cos(a), sa = -Math.sin(a);
      for (let j = 0; j < m - 1; j++) {
        const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], r = (r0 + r1) / 2, dy = y1 - y0, dr = r0 - r1, l = Math.hypot(dy, dr) || 1;
        if (!this.seen(s + ca * r, h + (y0 + y1) / 2, d + sa * r, (ca * dy) / l, dr / l, (sa * dy) / l)) continue;
        const v = column(i) + j, w = column(i + 1) + j;
        g.tri(v, w, w + 1); g.tri(v, w + 1, v + 1);
      }
    }
    if (cap && prof[m - 1][0] > 0.01 && this.seen(s, h + prof[m - 1][1], d, 0, 1, 0)) {
      const [r, y] = prof[m - 1], o = this.v([s, h + y, d], [0, 1, 0], 0, 0, hi);
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, x = Math.cos(a) * r, z = -Math.sin(a) * r; this.v([s + x, h + y, d + z], [0, 1, 0], x, z, hi); if (i) g.tri(o, o + i, o + i + 1); }
    }
  }
  rod(a: P3, b: P3, r = 0.015) {
    const A = this.L(a[0], a[2]), C = this.L(b[0], b[2]);
    if (!this.rich) {
      // two crossed strips, each turned to the street, read as a rod from in front of the opening
      const g = this.g, f = this.f, k = this.light(A[0], (a[1] + b[1]) / 2, A[1]) * 0.75, w = r * 0.85;
      const x = C[0] - A[0], y = b[1] - a[1], z = C[1] - A[1], l = Math.hypot(x, y, z) || 1;
      let ux = -z, uz = x; const ul = Math.hypot(ux, uz);
      if (ul < 1e-3) { ux = 0.7071; uz = 0.7071; } else { ux /= ul; uz /= ul; }
      const vx = (y * uz) / l, vy = (z * ux - x * uz) / l, vz = (-y * ux) / l;
      const strip = (px: number, py: number, pz: number) => {
        // normal of the strip
        let nx = py * z - pz * y, ny = pz * x - px * z, nz = px * y - py * x; const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const flip = nz < -0.05 || (Math.abs(nz) <= 0.05 && nx * (this.W / 2 - A[0]) < 0);
        if (flip) { nx = -nx; ny = -ny; nz = -nz; px = -px; py = -py; pz = -pz; }
        const V = (e: number[], h: number, sg: number, t: number) => { const P = this.at(e[0] + px * w * sg, h + py * w * sg, e[1] + pz * w * sg); return g.vtx(P[0], P[1], P[2], f.tx * nx + f.nx * nz, ny, f.tz * nx + f.nz * nz, sg * w, t, k); };
        const i = V(A, a[1], -1, 0); V(A, a[1], 1, 0); V(C, b[1], 1, l); V(C, b[1], -1, l);
        g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
      };
      strip(ux, 0, uz); strip(vx, vy, vz);
      return;
    }
    this.g.ao = this.light(A[0], (a[1] + b[1]) / 2, A[1]) * 0.75;
    this.g.beam(this.at(A[0], a[1], A[1]), this.at(C[0], b[1], C[1]), r, 4);
    this.g.ao = 1;
  }
  /** Soft contact shadow on the floor around a footprint. */
  shadow(s0: number, d0: number, s1: number, d1: number, spread = 0.55, depth = 0.9) {
    const a = this.L(s0, d0), b = this.L(s1, d1);
    this.shades.push([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), spread, depth]);
  }
  /** Shade of the floor at a point: contact shadows and occlusion along the walls. */
  floorShade(s: number, d: number) {
    let k = (0.5 + 0.5 * clamp(Math.min(s, this.W - s) / 0.5, 0, 1)) * (0.7 + 0.3 * clamp(-d / 0.3, 0, 1)) * (0.7 + 0.3 * clamp((this.D + d) / 0.4, 0, 1));
    for (const [a, b, c, e, sp, dp] of this.shades) {
      const t = Math.hypot(Math.max(a - s, s - c, 0), Math.max(b - d, d - e, 0)) / sp;
      if (t < 1) k *= 1 - dp * (1 - t * t * (3 - 2 * t));
    }
    return k;
  }
  /** Grid over one face of the bay in the current surface. `at` maps (u, v) in 0..1 to [s, h, d, tu, tv, shade]. */
  grid(nu: number, nv: number, n: P3, at: (u: number, v: number) => number[]) {
    const g = this.g, f = this.f, base = g.vertexCount;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [s, h, d, tu, tv, k] = at(i / nu, j / nv), P = this.at(s, h, d);
      g.vtx(P[0], P[1], P[2], f.tx * n[0] + f.nx * n[2], n[1], f.tz * n[0] + f.nz * n[2], tu, tv, k);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const v = base + j * (nu + 1) + i; g.tri(v, v + 1, v + nu + 2); g.tri(v, v + nu + 2, v + nu + 1); }
  }
}

export type Trade = 'dine' | 'bar' | 'cafe' | 'kopi' | 'goods' | 'clothes' | 'jewel' | 'bake' | 'lobby' | 'office' | 'home' | 'none';

export function tradeOfRoom(id: RoomId): Trade {
  if (/^(dark|plant|vacant)/.test(id)) return 'none';
  if (/^(bar|pub|lounge)/.test(id) && id !== 'barber') return 'bar';
  if (/goldsmith|jeweller/.test(id)) return 'jewel';
  if (/fashion|^boutique|tailor|bag-store/.test(id)) return 'clothes';
  if (/bakery|fast-food|drinks/.test(id)) return 'bake';
  if (/gym|laundry|gallery|reflexology|salon|barber/.test(id)) return 'office';
  const set = roomSetOf(id);
  return set === 'lobby' ? 'lobby' : set === 'cafe' ? 'cafe' : set === 'restaurant' ? 'dine' : set === 'kopitiam' ? 'kopi' : set === 'home' || set === 'hotel' ? 'home' : set === 'shop' ? 'goods' : 'office';
}

export interface Look { id: RoomId; wall: Hex; ceil: Hex; floor: Hex; wood: Hex; accent: Hex; metal: Hex; frame: Hex; stock: Hex[]; rich: boolean; glow: Hex }

const ALL = F_FRONT | F_LEFT | F_RIGHT | F_TOP;
const FULL = ALL | F_BACK | F_BOTTOM;

// ---- the shared pieces ----

export function table(B: Bay, L: Look, s: number, d: number, r: number, h = 0.75, top = L.wood) {
  B.shadow(s - r * 0.8, d - r * 0.8, s + r * 0.8, d + r * 0.8, 0.55, 0.9);
  B.use(L.metal, METAL, 'steel-dark').lathe(s, 0, d, [[0.22, 0], [0.22, 0.03], [0.035, 0.07], [0.035, h - 0.04]], 6, 0.5, 0.9, false);
  B.use(top, SATIN, 'timber').lathe(s, h - 0.045, d, [[r, 0], [r, 0.045]], 10, 0.8, 1);
  B.lathe(s, h - 0.045, d, [[0.03, 0], [r, 0.001]], 8, 0.5, 0.5, false);
}

export function stool(B: Bay, L: Look, s: number, d: number, h = 0.46, seat = L.accent) {
  B.shadow(s - 0.14, d - 0.14, s + 0.14, d + 0.14, 0.35, 0.8);
  B.use(L.metal, METAL, 'steel-dark');
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.rod([s + a * 0.16, 0, d + b * 0.16], [s + a * 0.1, h, d + b * 0.1], 0.016);
  if (h > 0.6) B.lathe(s, h * 0.4, d, [[0.15, 0], [0.15, 0.02]], 6, 0.7, 0.8, false);
  B.use(seat, SATIN, 'timber').lathe(s, h, d, [[0.18, 0], [0.18, 0.05]], 8, 0.8, 1);
}

/** Chair facing along +s when `side` is -1. */
export function chair(B: Bay, L: Look, s: number, d: number, side: number, col: Hex, fin: Scan = 'paint') {
  const w = 0.2;
  B.shadow(s - 0.16, d - 0.16, s + 0.16, d + 0.16, 0.35, 0.8);
  B.use(fin === 'paint' ? shadeHex(col, 0.8) : L.wood, SATIN, fin);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.rod([s + a * w, 0, d + b * w], [s + a * w * 0.85, 0.44, d + b * w * 0.85], 0.018);
  for (const b of [-1, 1]) B.rod([s + side * w * 0.85, 0.44, d + b * w * 0.85], [s + side * (w + 0.04), 0.86, d + b * w * 0.85], 0.016);
  B.use(col, fin === 'fabric' ? MATTE : SATIN, fin).box(s - w, 0.42, d - w, s + w, 0.47, d + w, 0.8, 1, FULL);
  const x = s + side * (w + 0.03);
  B.box(x - 0.025, 0.64, d - w, x + 0.025, 0.88, d + w, 0.75, 1, FULL);
}

export function pendant(B: Bay, L: Look, s: number, h: number, d: number, r = 0.18) {
  B.use('#2a2826', METAL).rod([s, h + 0.15, d], [s, B.H, d], 0.008);
  B.use(L.metal, METAL, 'bronze').lathe(s, h, d, [[r, 0], [r * 0.9, 0.07], [r * 0.6, 0.15], [0.04, 0.21]], 8, 0.9, 0.7, false);
  B.use(L.glow, LAMP).lathe(s, h - 0.07, d, [[0.04, 0], [r * 0.55, 0.04], [r * 0.9, 0.075]], 8, 1, 1, false);
}

export function counter(B: Bay, L: Look, s0: number, s1: number, d0: number, d1: number, h: number, body: Hex, top: Hex, slats = true, fin: Scan = 'timber') {
  B.shadow(s0, d0, s1, d1, 0.5, 0.85);
  B.use(shadeHex(body, 0.4), MATTE).box(s0 + 0.04, 0, d0, s1 - 0.04, 0.1, d1 - 0.05, 0.4, 0.5, F_FRONT | F_LEFT | F_RIGHT);
  B.use(body, MATTE, fin).box(s0, 0.1, d0, s1, h - 0.05, d1, 0.5, 0.95, F_FRONT | F_LEFT | F_RIGHT);
  if (slats) {
    B.use(shadeHex(body, 1.3), SATIN, fin);
    const n = Math.min(L.rich ? 18 : 10, Math.floor((s1 - s0) / 0.12));
    for (let i = 0; i < n; i++) { const x = s0 + ((i + 0.5) * (s1 - s0)) / n; B.box(x - 0.03, 0.12, d1, x + 0.03, h - 0.07, d1 + 0.03, 0.55, 1, F_FRONT | F_LEFT | F_RIGHT); }
  }
  B.use(top, SATIN, 'marble').box(s0 - 0.03, h - 0.05, d0, s1 + 0.03, h, d1 + 0.05, 0.9, 1, ALL | F_BOTTOM);
}

/** Goods on a shelf in runs of one product, each run a block of labelled packs. */
function stockRow(B: Bay, L: Look, r: Rng, s0: number, s1: number, h: number, d: number, maxH = 0.3, deep = 0.1) {
  let x = s0 + 0.03;
  const books = L.id === 'bookshop';
  while (x < s1 - 0.1) {
    const w = Math.min(r.range(0.18, L.rich ? 0.3 : 0.4), s1 - x), t = r.range(Math.min(0.14, maxH * 0.6), maxH), c = r.pick(L.stock);
    if (!books && r.chance(0.25)) {
      const n = w > 0.26 ? 2 : 1;
      B.use(c, SATIN, 'paint');
      for (let i = 0; i < n; i++) B.lathe(x + (w * (i + 0.5)) / n, h, d, [[0.05, 0], [0.055, t * 0.65], [0.022, t]], 5, 0.7, 1, L.rich);
    } else {
      const n = Math.max(2, Math.round(w / (books ? 0.07 : L.rich ? 0.1 : 0.14))), pw = w / n;
      B.use(shadeHex(c, 0.85), MATTE, 'paint').box(x, h, d - deep, x + w, h + t, d + deep, 0.6, 1);
      // a label band and the gaps between packs
      B.use(mixHex(c, '#e8e2d6', 0.7), MATTE);
      B.q([x + 0.01, h + t * 0.35, d + deep + 0.004], [x + w - 0.01, h + t * 0.35, d + deep + 0.004], [x + w - 0.01, h + t * 0.65, d + deep + 0.004], [x + 0.01, h + t * 0.65, d + deep + 0.004], 0.9);
      B.use(shadeHex(c, 0.35), MATTE);
      for (let i = 1; i < n; i++) { const g = x + i * pw, z = d + deep + 0.008; B.q([g - 0.008, h, z], [g + 0.008, h, z], [g + 0.008, h + t, z], [g - 0.008, h + t, z], 0.8); }
    }
    x += w + r.range(0.01, 0.04);
  }
}

export function shelf(B: Bay, L: Look, r: Rng, s0: number, s1: number, d: number, h: number, lit = false) {
  B.shadow(s0, d - 0.2, s1, d + 0.2); B.cast(s0, 0, d - 0.2, s1, h, d + 0.2);
  B.use(shadeHex(L.wood, 0.55), MATTE, 'timber').box(s0, 0.1, d - 0.2, s1, h, d - 0.18, 0.5, 0.8, F_FRONT);
  B.use(L.metal, METAL, 'steel-dark');
  for (const x of [s0, s1 - 0.04]) for (const z of [d - 0.2, d + 0.16]) B.box(x, 0, z, x + 0.04, h, z + 0.04, 0.6, 1, F_FRONT | F_LEFT | F_RIGHT);
  const n = L.rich ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const y = 0.15 + (i * (h - 0.5)) / (n - 1);
    B.use(L.wood, MATTE, 'timber').box(s0, y, d - 0.2, s1, y + 0.04, d + 0.2, 0.8, 1, ALL | F_BOTTOM);
    stockRow(B, L, r, s0 + 0.04, s1 - 0.04, y + 0.04, d, Math.min(0.3, (h - 0.5) / (n - 1) - 0.12));
    if (lit && i) B.use(L.glow, LAMP).box(s0 + 0.05, y - 0.025, d + 0.15, s1 - 0.05, y, d + 0.18, 1, 1, F_FRONT | F_BOTTOM);
  }
  B.use(L.wood, MATTE, 'timber').box(s0, h, d - 0.2, s1, h + 0.04, d + 0.2, 0.8, 1, ALL | F_BOTTOM);
  if (lit) B.use(L.glow, LAMP).box(s0 + 0.05, h - 0.03, d + 0.14, s1 - 0.05, h, d + 0.18, 1, 1, F_FRONT | F_BOTTOM);
}

export function sofa(B: Bay, L: Look, s: number, d: number, w: number, col: Hex) {
  const a = s - w / 2, c = s + w / 2, e = d - 0.38, f = d + 0.38;
  B.shadow(a, e, c, f, 0.5); B.cast(a, 0, e, c, 0.8, f);
  B.use(L.metal, METAL, 'bronze').box(a + 0.05, 0, e + 0.05, c - 0.05, 0.12, f - 0.05, 0.4, 0.6, F_FRONT | F_LEFT | F_RIGHT);
  B.use(col, MATTE, 'fabric').box(a, 0.12, e, c, 0.32, f, 0.6, 0.85);
  B.box(a, 0.32, e, c, 0.8, e + 0.2, 0.55, 1);
  B.box(a, 0.32, e + 0.2, a + 0.16, 0.6, f, 0.7, 1); B.box(c - 0.16, 0.32, e + 0.2, c, 0.6, f, 0.7, 1);
  const n = w > 1.2 ? 2 : 1, cw = (w - 0.32) / n;
  B.use(shadeHex(col, 1.15), MATTE, 'fabric');
  for (let i = 0; i < n; i++) B.box(a + 0.17 + i * cw, 0.32, e + 0.2, a + 0.15 + (i + 1) * cw, 0.45, f, 0.75, 1);
}

export function plinth(B: Bay, L: Look, r: Rng, s: number, d: number, w: number, h: number, col: Hex) {
  B.shadow(s - w, d - w, s + w, d + w);
  B.use(col, MATTE, 'plaster').box(s - w, 0, d - w, s + w, h, d + w, 0.5, 1);
  B.use(r.pick(L.stock), SATIN, 'tile').lathe(s, h, d, [[0.07, 0], [0.14, 0.14], [0.12, 0.26], [0.05, 0.34], [0.06, 0.4]], 8, 0.7, 1);
}

/** Potted plant with arching leaves. */
export function plant(B: Bay, L: Look, r: Rng, s: number, d: number, h = 1.5, pot: Hex = '#5a5650') {
  const pr = 0.16 + h * 0.06, ph = Math.min(0.5, h * 0.35);
  B.shadow(s - pr, d - pr, s + pr, d + pr, 0.3);
  B.use(pot, SATIN, 'concrete').lathe(s, 0, d, [[pr * 0.75, 0], [pr, ph]], 8, 0.5, 1, false);
  B.use('#2a2018', MATTE).lathe(s, ph - 0.04, d, [[pr * 0.97, 0], [pr * 0.97, 0.01]], 6, 0.6, 0.6);
  const n = L.rich ? 24 : 16, stem = h > 1.2 ? h * 0.35 : 0;
  if (stem) B.use('#4a3a2a', MATTE).rod([s, ph, d], [s, ph + stem, d], 0.025);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r.range(0, 0.5), ca = Math.cos(a), sa = Math.sin(a), up = (i % 3) / 2;
    const len = (h - ph - stem) * r.range(0.7, 1.05), out = len * (0.75 - 0.4 * up), y0 = ph + stem * (0.3 + 0.7 * ((i % 5) / 4)), wd = 0.06 + h * 0.025;
    B.use(r.pick(['#3c5a2a', '#4a6a30', '#2f4a24']), SATIN, 'foliage');
    const P = (t: number, e: number): P3 => { const o = out * t, y = y0 + len * (t * 1.3 - t * t * (0.75 - 0.4 * up)); return [s + ca * o - sa * e, y, d + sa * o + ca * e]; };
    const A = P(0, 0), M1 = P(0.5, -wd), M2 = P(0.5, wd), T = P(1, 0);
    B.q(A, M1, T, M2, [0.5, 0.8, 1, 0.8]); B.q(A, M2, T, M1, [0.4, 0.6, 0.8, 0.6]);
  }
}

/** Row of speed gates. */
export function gates(B: Bay, s: number, d: number, n: number) {
  for (let i = 0; i < n; i++) {
    const x = s + (i - (n - 1) / 2) * 0.95;
    B.shadow(x - 0.1, d - 0.6, x + 0.1, d + 0.6, 0.25, 0.6);
    B.use('#9a9c9e', METAL, 'steel-brushed').box(x - 0.09, 0, d - 0.6, x + 0.09, 1.0, d + 0.6, 0.6, 1, F_FRONT | F_LEFT | F_RIGHT);
    B.use('#1c1c1e', SATIN).box(x - 0.09, 1.0, d - 0.6, x + 0.09, 1.03, d + 0.6, 1, 1);
    B.use('#70e0a0', LAMP).box(x - 0.05, 0.85, d + 0.6, x + 0.05, 0.9, d + 0.61, 1, 1, F_FRONT);
    if (i < n - 1) B.use('#7a8084', SATIN).box(x + 0.09, 0.45, d - 0.01, x + 0.4, 1.1, d + 0.01, 0.7, 1, F_FRONT);
  }
}

/** Banded stone pier. */
export function pier(B: Bay, s: number, d: number, w: number, col: Hex) {
  B.shadow(s - w, d - w, s + w, d + w, 0.5);
  B.use(col, SATIN, 'limestone').box(s - w, 0, d - w, s + w, B.H, d + w, 0.6, 1, F_FRONT | F_LEFT | F_RIGHT);
  B.use(shadeHex(col, 0.45), SATIN, 'granite').box(s - w - 0.02, 0, d - w - 0.02, s + w + 0.02, 0.2, d + w + 0.02, 0.6, 0.9);
  B.use(shadeHex(col, 0.6), MATTE);
  for (let y = 0.9; y < Math.min(B.H, 6) - 0.3; y += B.rich ? 0.6 : 0.9) B.box(s - w - 0.006, y, d - w - 0.006, s + w + 0.006, y + 0.02, d + w + 0.006, 0.8, 0.8, F_FRONT | F_LEFT | F_RIGHT);
}

export function rack(B: Bay, L: Look, r: Rng, s0: number, s1: number, d: number) {
  B.shadow(s0, d - 0.2, s1, d + 0.2);
  B.use(L.metal, METAL, 'steel-brushed');
  B.rod([s0, 0, d], [s0, 1.5, d]); B.rod([s1, 0, d], [s1, 1.5, d]); B.rod([s0, 1.5, d], [s1, 1.5, d]);
  for (let x = s0 + 0.08; x < s1 - 0.1; x += L.rich ? 0.08 : 0.11) B.use(r.pick(L.stock), MATTE, 'fabric').box(x, r.range(0.55, 0.85), d - 0.22, x + 0.06, 1.45, d + 0.22, 0.65, 1);
}

/** Lit display case on a counter. */
function showcase(B: Bay, L: Look, a: number, c: number, d: number, h: number, g: number, fill: (y: number, z: number) => void, tiers = 1) {
  B.use(shadeHex(L.glow, 0.55), LAMP).box(a + 0.05, h, d - 0.22, c - 0.05, h + g, d - 0.2, 1, 1, F_FRONT);
  for (let i = 0; i < tiers; i++) {
    const y = h + (i * g) / tiers, z = d + 0.08 - i * 0.12;
    if (i) B.use(L.wood, MATTE, 'timber').box(a + 0.05, y - 0.02, d - 0.2, c - 0.05, y, z + 0.1, 0.8, 1);
    fill(y, z);
  }
  B.use(L.metal, METAL, 'steel-brushed').box(a + 0.03, h + g, d - 0.24, c - 0.03, h + g + 0.04, d + 0.22, 0.9, 1, ALL | F_BOTTOM);
  for (const x of [a + 0.05, c - 0.05]) B.rod([x, h, d + 0.2], [x, h + g, d + 0.2], 0.012);
}

function fan(B: Bay, s: number, d: number) {
  const y = B.H - 0.6;
  B.use('#c8c6c0', SATIN, 'paint');
  B.rod([s, y, d], [s, B.H, d], 0.015);
  B.lathe(s, y - 0.08, d, [[0.08, 0], [0.12, 0.08]], 6, 0.7, 1, false);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.4, c = Math.cos(a), n = Math.sin(a), P = (t: number, e: number): P3 => [s + c * t - n * e, y - 0.04 + e * 0.2, d + n * t + c * e];
    B.q(P(0.1, -0.06), P(0.6, -0.06), P(0.6, 0.06), P(0.1, 0.06), 0.8);
    B.q(P(0.1, 0.06), P(0.6, 0.06), P(0.6, -0.06), P(0.1, -0.06), 0.8);
  }
}

function crates(B: Bay, L: Look, r: Rng, s: number, d: number) {
  B.shadow(s - 0.3, d - 0.2, s + 0.3, d + 0.2);
  const c = r.pick(L.stock);
  for (let i = r.int(2, 3), y = 0; i > 0; i--, y += 0.26) {
    B.use(shadeHex(c, 0.8), SATIN, 'paint').box(s - 0.28, y, d - 0.2, s + 0.28, y + 0.24, d + 0.2, 0.6, 1);
    B.use(shadeHex(c, 0.4), MATTE).box(s - 0.1, y + 0.15, d + 0.2, s + 0.1, y + 0.19, d + 0.205, 1, 1, F_FRONT);
  }
}

function setting(B: Bay, L: Look, r: Rng, s: number, h: number, d: number) {
  B.use('#c8c2b8', SATIN).lathe(s + 0.1, h, d, [[0.035, 0], [0.045, 0.1]], 6, 0.8, 1);
  if (L.rich) {
    B.lathe(s - 0.12, h, d + 0.05, [[0.08, 0], [0.12, 0.02]], 8, 0.8, 1);
    B.use(r.pick(L.stock), SATIN).lathe(s, h, d - 0.15, [[0.03, 0], [0.035, 0.14], [0.012, 0.2]], 6, 0.7, 1);
  }
}

/** Upholstered bench against a wall. */
export function banquette(B: Bay, L: Look, s0: number, s1: number, col: Hex) {
  B.shadow(s0, 0, s1, 0.5, 0.4); B.cast(s0, 0, 0, s1, 1.05, 0.5);
  B.use(shadeHex(L.wood, 0.7), MATTE, 'timber').box(s0, 0, 0, s1, 0.3, 0.44, 0.45, 0.8, F_FRONT | F_LEFT | F_RIGHT);
  B.use(col, MATTE, 'fabric').box(s0, 0.3, 0, s1, 0.45, 0.52, 0.7, 1);
  const n = Math.max(2, Math.round((s1 - s0) / (L.rich ? 0.3 : 0.45))), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) B.box(s0 + i * w + 0.01, 0.45, 0, s0 + (i + 1) * w - 0.01, 1.05, 0.14, 0.55, 1);
}

/** Wall lamp that washes the wall above and below it. */
export function sconce(B: Bay, L: Look, s: number, h: number) {
  B.sconce(s, h, 0);
  B.use(L.metal, METAL, 'bronze').box(s - 0.05, h - 0.12, 0, s + 0.05, h + 0.12, 0.08, 0.8, 1);
  B.use(L.glow, LAMP).lathe(s, h - 0.14, 0.14, [[0.06, 0], [0.07, 0.28]], 6, 1, 1, false);
}

/** Shelves fixed to a wall, stocked. */
function ledge(B: Bay, L: Look, r: Rng, s0: number, s1: number, h: number, n = 2) {
  B.cast(s0, h, 0, s1, h + n * 0.4, 0.22);
  for (let i = 0; i < n; i++) {
    const y = h + i * 0.42;
    B.use(L.wood, MATTE, 'timber').box(s0, y, 0, s1, y + 0.04, 0.24, 0.7, 1, ALL | F_BOTTOM);
    stockRow(B, L, r, s0, s1, y + 0.04, 0.12, 0.26, 0.07);
  }
}

/** Upright timber fins standing off a wall. */
function fins(B: Bay, L: Look, s0: number, s1: number, h: number) {
  B.use(shadeHex(L.wood, 0.45), MATTE).box(s0, 0, 0, s1, h, 0.02, 0.5, 0.8, F_FRONT);
  B.use(shadeHex(L.wood, 1.15), SATIN, 'timber');
  for (let x = s0 + 0.04; x < s1 - 0.06; x += L.rich ? 0.12 : 0.18) B.box(x, 0, 0.02, x + 0.06, h, 0.1, 0.55, 1, F_FRONT | F_LEFT | F_RIGHT);
}

/** Long planter with a hedge of leaves. */
export function planter(B: Bay, L: Look, r: Rng, s0: number, s1: number, d: number, col: Hex) {
  B.shadow(s0, d - 0.3, s1, d + 0.3, 0.4);
  B.use(col, SATIN, 'granite').box(s0, 0, d - 0.3, s1, 0.55, d + 0.3, 0.5, 1);
  const n = Math.round((s1 - s0) * (L.rich ? 30 : 18));
  for (let k = 0; k < 3; k++) {
    B.use(['#3c5a2a', '#4a6a30', '#2f4a24'][k], SATIN, 'foliage');
    for (let i = 0; i < n / 3; i++) {
      const x = r.range(s0 + 0.08, s1 - 0.08), z = d + r.range(-0.22, 0.22), a = r.range(0, 6.28), t = r.range(0.3, 0.6), ca = Math.cos(a), sa = Math.sin(a);
      const P = (u: number, e: number): P3 => [x + ca * u * 0.25 - sa * e, 0.55 + t * u, z + sa * u * 0.25 + ca * e];
      B.q(P(0, 0), P(0.5, -0.07), P(1, 0), P(0.5, 0.07), [0.5, 0.8, 1, 0.8]); B.q(P(0, 0), P(0.5, 0.07), P(1, 0), P(0.5, -0.07), [0.4, 0.6, 0.8, 0.6]);
    }
  }
}

/** Where the lamps of a bay hang. */
export function lampsFor(B: Bay, t: Trade): P3[] {
  const n = clamp(Math.round(B.W / (t === 'lobby' ? 4 : 2.4)), 1, t === 'lobby' ? 6 : 4), h = t === 'lobby' ? Math.min(B.H - 0.4, 3.2) : Math.min(B.H - 0.3, 2.2);
  return Array.from({ length: n }, (_, i) => [(B.W * (i + 0.5)) / n, h, -B.D * (B.D > 1.9 && t !== 'lobby' ? 0.34 : 0.5)]);
}

/** Furnish one bay for its trade. */
export function furnish(B: Bay, t: Trade, L: Look, r: Rng) {
  const { W, H, D } = B, two = D > 1.9 && t !== 'lobby', mid = -D * (two ? 0.36 : 0.5), rear = -D + 0.5, flip = r.chance(0.5);
  const X = (o: number) => (flip ? W - o : o), span = (a: number, b: number): [number, number] => (flip ? [W - b, W - a] : [a, b]);
  const rad = Math.min(0.4, D * 0.3), hung = t !== 'kopi' && t !== 'goods';
  for (const [s, h, d] of B.lamps) {
    if (hung) pendant(B, L, s, h, d, t === 'lobby' ? 0.32 : 0.18);
    else if (t === 'kopi' && H > 2.8 && D > 1.2) fan(B, s, d);
  }
  // a piece against the side wall the oblique camera looks at
  const onWall = (side: number, fn: (half: number) => void) => B.turned(side ? W : 0, -D / 2, side ? -1 : 1, () => fn(Math.min(D / 2 - 0.22, 1.1)));
  const far = flip ? 0 : 1, walls = D > 1.1 && W > 2.6, top = Math.min(H - 0.5, 1.9);
  switch (t) {
    case 'dine': case 'cafe': case 'kopi': case 'bar': {
      const high = t === 'bar' || (t === 'cafe' && r.chance(0.4)), n = B.lamps.length;
      const bench = walls && t !== 'kopi' && !high;
      if (walls) {
        onWall(far, (hw) => {
          if (bench) banquette(B, L, -hw, hw, shadeHex(L.accent, 0.8));
          if (t === 'kopi') ledge(B, L, r, -hw * 0.8, hw * 0.8, 1.35, 1);
          else { sconce(B, L, -hw * 0.7, top); if (hw > 0.7) sconce(B, L, hw * 0.7, top); }
        });
        onWall(1 - far, (hw) => {
          if (t === 'bar' || t === 'cafe') ledge(B, L, r, -hw * 0.8, hw * 0.8, 1.3, L.rich || t === 'bar' ? 2 : 1);
          else if (t === 'dine') { fins(B, L, -hw * 0.6, hw * 0.6, Math.min(H - 0.3, 2.6)); sconce(B, L, hw * 0.9, top); }
        });
      }
      B.lamps.forEach(([s0], i) => {
        const edge = bench ? 1.25 : 0.9, s = n === 1 ? clamp(X(W - 1.3), edge, W - edge) : clamp(s0, 0.9, W - 0.9);
        if (t === 'cafe' && i === n - 1 && n > 1) { counter(B, L, s - 0.7, s + 0.7, mid - 0.28, mid + 0.25, 0.95, L.wood, '#a8a196'); stockRow(B, L, r, s - 0.6, s + 0.4, 0.95, mid, 0.22); return; }
        const h = high ? 1.05 : 0.75;
        table(B, L, s, mid, rad, h, t === 'kopi' ? '#b4b0a8' : L.wood);
        for (const e of [-1, 1]) {
          const x = s + e * (rad + 0.28);
          if (x < (bench && !far ? 0.75 : 0.28) || x > W - (bench && far ? 0.75 : 0.28)) continue;
          if (high) stool(B, L, x, mid, 0.72);
          else chair(B, L, x, mid, e, L.accent, t === 'kopi' ? 'paint' : t === 'dine' ? 'fabric' : 'timber');
        }
        setting(B, L, r, s, h, mid);
        if (two) {
          // a second setting further in
          const s2 = clamp(s + (i % 2 ? -0.7 : 0.7) * (flip ? -1 : 1), edge, W - edge), d2 = -D + 0.6;
          if (t === 'cafe' && n === 1) { counter(B, L, s2 - 0.6, s2 + 0.6, d2 - 0.3, d2 + 0.2, 0.95, L.wood, '#a8a196'); stockRow(B, L, r, s2 - 0.5, s2 + 0.3, 0.95, d2, 0.25); }
          else if (high) {
            table(B, L, s2, d2, 0.34, h); stool(B, L, s2 + 0.6, d2, 0.72); pendant(B, L, s2, Math.min(H - 0.3, 2.4), d2, 0.15);
          } else {
            table(B, L, s2, d2, 0.36, h, t === 'kopi' ? '#b4b0a8' : L.wood);
            for (const e of [-1, 1]) if (s2 + e * 0.62 > (bench ? 0.8 : 0.3) && s2 + e * 0.62 < W - (bench ? 0.8 : 0.3)) chair(B, L, s2 + e * 0.62, d2, e, L.accent, t === 'kopi' ? 'paint' : 'timber');
            if (L.rich) setting(B, L, r, s2, h, d2);
            if (t !== 'kopi') pendant(B, L, s2, Math.min(H - 0.3, 2.4), d2, 0.15);
          }
        }
      });
      if (L.rich && W > 3) { if (t === 'kopi') crates(B, L, r, X(0.4), -0.3); else plant(B, L, r, X(0.35), -0.3, 1.3); }
      break;
    }
    case 'bake': {
      const [a, c] = span(0.25, Math.min(W - 0.7, 2.4)), bread = /bakery/.test(L.id);
      counter(B, L, a, c, mid - 0.28, mid + 0.25, 0.8, L.wood, '#aaa498');
      showcase(B, L, a, c, mid, 0.8, bread ? 0.55 : 0.35, (y, z) => {
        for (let x = a + 0.15; x < c - 0.12; x += L.rich ? 0.14 : 0.2) {
          const col = r.pick(L.stock);
          if (bread) B.use(col, SATIN, 'paint').lathe(x, y, z, [[0.06, 0], [0.065, 0.04], [0.03, 0.075]], 5, 0.7, 1);
          else B.use(col, SATIN, 'paint').lathe(x, y, z, [[0.035, 0], [0.045, 0.14]], 5, 0.7, 1);
        }
      }, bread ? 2 : 1);
      if (walls && W > 3.2) onWall(far, (hw) => shelf(B, L, r, -hw, hw, 0.22, 1.7, true));
      if (walls) onWall(1 - far, (hw) => ledge(B, L, r, -hw * 0.8, hw * 0.8, 1.5, L.rich ? 2 : 1));
      if (two && W > 3.4) { const x = X(W - 1.3); table(B, L, x, rear, 0.34); chair(B, L, x + (flip ? 0.6 : -0.6), rear, flip ? 1 : -1, L.accent, 'timber'); }
      break;
    }
    case 'goods': {
      if (D > 1.1) onWall(flip ? 1 : 0, (hw) => shelf(B, L, r, -hw, hw, 0.22, 1.9, true));
      else { const [a, c] = span(0.2, Math.min(W * 0.5, 1.6)); shelf(B, L, r, a, c, mid, 1.6, true); }
      if (walls && W > 3.4) onWall(far, (hw) => shelf(B, L, r, -hw, hw * 0.6, 0.22, 1.9, true));
      const [p, q] = W > 3.4 && walls ? span(W - 2.0, W - 0.8) : W > 3 ? span(W - 1.5, W - 0.3) : span(W - 1.1, W - 0.15);
      counter(B, L, p, q, mid - 0.25, mid + 0.25, 0.7, L.wood, shadeHex(L.wood, 1.3), false);
      stockRow(B, L, r, p + 0.05, q - 0.05, 0.7, mid, 0.35);
      // low displays further in keep the room behind in view
      if (two && W > 3) for (let x = 1.0; x + 1.2 < W - 0.9; x += 2.6) {
        const [a, c] = span(x, x + 1.2);
        counter(B, L, a, c, rear - 0.25, rear + 0.2, 0.75, L.wood, shadeHex(L.wood, 1.3), false);
        stockRow(B, L, r, a + 0.05, c - 0.05, 0.75, rear, 0.28);
      }
      if (L.rich && W > 3.2) crates(B, L, r, X(1.0), -0.3);
      break;
    }
    case 'clothes': {
      const [a, c] = span(walls ? 0.6 : 0.3, Math.min(W - 0.3, walls ? 1.9 : 1.6));
      rack(B, L, r, a, c, mid);
      if (walls) for (const side of [0, 1]) onWall(side, (hw) => ledge(B, L, r, -hw * 0.8, hw * 0.8, 1.75, 1));
      if (W > 3.6) {
        const [p, q] = span(W - 1.6, W - 0.3);
        counter(B, L, p, q, mid - 0.28, mid + 0.28, 0.75, L.wood, '#b8b0a4', false);
        for (let x = p + 0.1; x + 0.32 < q; x += 0.42) for (let i = r.int(2, 4), y = 0.75; i > 0; i--, y += 0.07) B.use(r.pick(L.stock), MATTE, 'fabric').box(x, y, mid - 0.15, x + 0.32, y + 0.065, mid + 0.15, 0.7, 1);
      }
      if (two && W > 3) { const [p, q] = span(1.0, 2.4); rack(B, L, r, p, q, rear); }
      if (L.rich && W > 3) plinth(B, L, r, W / 2 + 0.2, -0.3, 0.18, 0.6, '#b0a898');
      break;
    }
    case 'jewel': {
      const n = W > 4.5 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const [a, c] = i ? span(W - 1.7, W - 0.3) : span(0.3, 1.7);
        counter(B, L, a, c, mid - 0.25, mid + 0.25, 0.85, L.accent, '#aaa498', false, 'paint');
        showcase(B, L, a, c, mid, 0.85, 0.22, (y, z) => {
          B.use('#c8a050', METAL, 'bronze');
          for (let x = a + 0.2; x < c - 0.15; x += L.rich ? 0.18 : 0.28) B.lathe(x, y, z, [[0.06, 0], [0.07, 0.08], [0.03, 0.13]], 6, 0.8, 1);
        });
      }
      if (two) plinth(B, L, r, X(W * 0.6), rear, 0.22, 1.0, '#b0a898');
      if (walls) for (const side of [0, 1]) onWall(side, (hw) => { fins(B, L, -hw * 0.6, hw * 0.6, Math.min(H - 0.3, 2.6)); sconce(B, L, hw * 0.85, top); });
      if (L.rich && W > 3 && n === 1) plant(B, L, r, X(W - 0.4), mid, 1.4);
      break;
    }
    case 'lobby': {
      const office = L.id.startsWith('lobby'), n = B.lamps.length;
      B.lamps.forEach(([s0], i) => {
        const k = (i + (flip ? 1 : 0)) % 3, o = n === 1 ? X(Math.min(1.6, W * 0.3)) : s0;
        if (office) {
          if (k === 0 && D > 1.6 && W > 4) gates(B, o, -D + 0.8, 4);
          else if (k === 1 && W > 3) { counter(B, L, o - 1, o + 1, mid - 0.35, mid + 0.35, 1.05, '#3a3a3c', '#b8b6b0', false, 'granite'); B.use(L.glow, LAMP).box(o - 0.95, 0.1, mid + 0.35, o + 0.95, 0.14, mid + 0.36, 1, 1, F_FRONT); }
          else { plant(B, L, r, o - 0.5, mid, 2.6, '#3a3a3c'); plant(B, L, r, o + 0.4, mid - 0.3, 1.5, '#3a3a3c'); }
          if (i > 0 && D > 1.4) pier(B, (W * i) / n, -D * 0.55, 0.4, mixHex(L.wall, '#8a8884', 0.5));
          if (D > 2.6 && W > 5 && k === 0) planter(B, L, r, o - 0.8, o + 0.8, -0.9, '#3a3a3c');
          if (D > 2.6 && W > 5 && k === 1) sofa(B, L, o, -D + 0.55, 1.8, '#5a5e64');
          if ((L.rich || D > 2.6) && k !== 2 && W > 5) plant(B, L, r, clamp(o + 1.5, 0.5, W - 0.5), -0.7, 2.0, '#3a3a3c');
          return;
        }
        if (k === 0 && D > 1.2 && W > 3.5) { sofa(B, L, o, -D + 0.55, 1.9, L.accent); if (D > 1.9) table(B, L, o, -D + 1.45, 0.4, 0.42, '#a8a092'); }
        else if (k === 1 && W > 3) { counter(B, L, o - 1, o + 1, mid - 0.3, mid + 0.3, 1.05, shadeHex(L.wood, 0.6), '#4a4644'); B.use(L.glow, LAMP).box(o - 0.95, 0.1, mid + 0.33, o + 0.95, 0.13, mid + 0.34, 1, 1, F_FRONT); }
        else plant(B, L, r, o, mid, 2.0, '#6a5a48');
        if ((L.rich || D > 2.6) && k !== 2 && W > 5) plant(B, L, r, clamp(o + 1.5, 0.5, W - 0.5), -0.7, 1.9, '#6a5a48');
        if (i > 0 && D > 2) pier(B, (W * i) / n, -D * 0.55, 0.3, shadeHex(L.wood, 0.7));
      });
      if (n === 1 && W > 4.5) plant(B, L, r, X(W - 0.7), mid, 2.0, '#3a3a3c');
      break;
    }
    case 'office': case 'home': {
      const s = X(Math.min(1.3, W * 0.3));
      if (walls) {
        onWall(far, (hw) => shelf(B, L, r, -hw * 0.8, hw * 0.8, 0.22, 1.6, L.rich));
        onWall(1 - far, (hw) => { sconce(B, L, -hw * 0.6, top); sconce(B, L, hw * 0.6, top); });
      }
      if (t === 'office' && r.chance(0.5) && W > 2.4) counter(B, L, s - 0.7, s + 0.7, mid - 0.25, mid + 0.25, 1.0, L.wood, '#a6a29a');
      else if (D > 1.1 && W > 2.6) sofa(B, L, s, mid, 1.5, L.accent);
      else plinth(B, L, r, s, mid, 0.22, 0.9, '#a8a196');
      if (two) table(B, L, X(Math.min(W - 0.8, 2.2)), rear, 0.35, 0.45);
      if (W > 3.4) plant(B, L, r, X(W - 0.95), mid, 1.5);
      if (L.rich && W > 3.4 && two) plinth(B, L, r, X(W - 1.2), rear, 0.2, 0.9, '#a8a196');
      break;
    }
    case 'none': break;
  }
}

export const stockFor = (t: Trade, id: RoomId, accent: Hex, r: Rng): Hex[] => {
  const base = /bakery/.test(id) ? ['#b07a40', '#c89a58', '#8a5a30', '#d8c0a0'] : /pharmacy|clinic/.test(id) ? ['#d8d8d4', '#5a8ac0', '#6aa888', '#d8a0a8']
    : t === 'clothes' ? r.pick([['#7a3a34', '#c8b8a0', '#34465a', '#5a6a50'], ['#2e3440', '#a8a090', '#8a6a48', '#6a4a5a']])
    : t === 'lobby' || t === 'office' || t === 'home' ? ['#8a6a48', '#5a6a70', '#a89880'] : r.pick([['#a8443a', '#d0a040', '#3a6a8a', '#5a8a50', '#d8d0c0'], ['#c86a3a', '#e0c890', '#6a4a3a', '#4a7a78', '#b8b0a8']]);
  return [...base, mixHex(accent, base[0], 0.3)];
};
