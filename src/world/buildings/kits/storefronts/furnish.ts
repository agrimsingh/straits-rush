// Modelled foreground bays in front of pre-rendered rooms, furnished for the tenant's trade.
// Light is baked per vertex: it pools under the lamps, darkens in corners and gathers in soft shadows under furniture.
import { matId } from '../../core/facade';
import { Rng, clamp, hexToRgb, mixHex, rgbToHex, shadeHex } from '../../core/geom';
import { scanCode } from '../../core/scans';
import type { Scan } from '../../core/scans';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP } from '../../core/sink';
import type { Sink } from '../../core/sink';
import type { Hex, Material } from '../../core/types';
import { BAY_PATTERN, bayState, litProfile } from '../../rooms/pin';
import { LIVE, layered, lightFor, roomGain, roomWarm } from './backdrop';
import type { Pen } from './draw';
import { oncoming } from './props';
import { lum } from './style';
import { roomLevel, tonesOf } from './tones';
import type { Tones } from './tones';

type RGB = [number, number, number];
type P3 = [number, number, number];
const BOX = F_FRONT | F_LEFT | F_RIGHT | F_TOP, FT = F_FRONT | F_TOP, LR = F_LEFT | F_RIGHT;
type Pattern = keyof typeof BAY_PATTERN;
/** Headroom kept in the vertex colour for lit faces. */
const ROOMY = 0.72;

/** Emits interior geometry in frontage coordinates, with z = 0 at the shop line. */
class Hall {
  g: Sink; r: Rng;
  a: number; c: number; y: number; top: number; back: number; deep: number; w: number;
  /** 1 medium, 3 high tier */ k: number;
  light: Hex; spans: [number, number][] = []; ground: Hex = '#888888'; tone: Tones; food: boolean;
  /** side wall that faces oncoming traffic */ fd: number;
  amb = 0.64; fall = 0.1;
  cols = 1; rows = 1;
  lay: Pattern = 'tiles';
  /** where spans of the room beyond meet, as shares of the bay's width */ joins: number[] = [];
  private col: RGB = [255, 255, 255]; private gain = 1; private flat = false;
  private level: number; private warm: number; private power: number; private t0: number; private st: number[];
  /** row of goods being drawn: [base height, row height, row number] */ private row: P3 | null = null; private rowsDrawn = 0;
  private extras: [number, () => void][] = [];
  private taken: number[][] = [];

  constructor(public P: Pen, public z0: number, depth: number, public budget: number, open: boolean, a: number, c: number) {
    const L = P.L, T = L.tenant;
    this.g = P.g; this.r = new Rng(T.seed ^ 0x2c9b); this.t0 = this.count;
    this.a = a + 0.012; this.c = c - 0.012; this.w = this.c - this.a; this.y = P.h0; this.deep = depth; this.back = -depth;
    this.top = P.h1 - 0.005;
    this.k = P.tier > 1 ? 3 : 1;
    this.light = lightFor(T.warm); this.tone = tonesOf(T.room, T.flip); this.food = L.food;
    this.fd = oncoming(P) || T.side;
    const level = roomGain(L, open) * roomLevel(T.room);
    this.warm = roomWarm(L);
    this.power = clamp(level, 0.7, 1.3);
    this.lit = litProfile(T.room);
    this.level = (LIVE.hall * (0.35 + 0.65 * level)) / (ROOMY * ROOMY);
    this.g.light('#ffffff', 1); this.st = this.g.save();
    P.sides((u, v) => { u = Math.max(u, a); v = Math.min(v, c); if (v - u > 0.9) this.spans.push([u, v]); });
    this.spans.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
    this.cols = clamp(Math.round(this.w / 2.4), 1, 6); this.rows = clamp(Math.round(depth / 2.2), 1, 3);
  }
  private get count() { return this.g.triCount + this.g.closeTris; }
  can(n: number) { return this.left >= n; }
  get left() { return this.budget - (this.count - this.t0); }
  get mid() { return (this.a + this.c) / 2; }
  /** Height for hanging lamps. */
  hang(h = 2.2) { return Math.min(this.top - 0.5, this.y + h); }

  claim(a: number, c: number, z0: number, z1: number) {
    if (a < this.a - 0.02 || c > this.c + 0.02 || z0 < this.back - 0.02 || z1 > -0.15) return false;
    if (this.taken.some((o) => a < o[1] && c > o[0] && z0 < o[3] && z1 > o[2])) return false;
    this.taken.push([a, c, z0, z1]); return true;
  }
  hold(a: number, c: number, z0: number, z1: number) { this.taken.push([a, c, z0, z1]); }

  private lit = 0;
  private set(code: number, gain: number, scan = 127) { this.g.restore(bayState(this.st, code, gain, this.warm, scan, this.lit)); }
  paint(col: Hex, gain = 1, mat: Material | Pattern = 'paint', scan: Scan | 'none' = 'none') {
    this.col = hexToRgb(col); this.gain = gain; this.flat = false; this.row = null;
    if (mat in BAY_PATTERN) this.set(BAY_PATTERN[mat as Pattern], this.level);
    else this.set(matId(mat as Material), this.level, scanCode(scan));
    return this;
  }
  /** A run of goods drawn on the next faces, standing on height y. */
  goods(col: Hex, kind: Pattern, y: number, h: number, gain = 1.15) {
    this.paint(col, gain, kind); this.row = [y, h, this.rowsDrawn++ % 40]; return this;
  }
  /** A lamp or lit panel. */
  lamp(col: Hex, I: number) {
    this.col = hexToRgb(col); this.gain = 1; this.flat = true; this.row = null;
    this.set(BAY_PATTERN.lamp, Math.min(2.5, I * 0.75 * this.power));
    return this;
  }

  /** Irradiance at a point, in display space. */
  private irr(s: number, h: number, z: number) {
    const u = ((s - this.a) / this.w) * this.cols, v = (z / this.back) * this.rows;
    const du = (u - Math.floor(clamp(u, 0, this.cols - 0.001)) - 0.5) * 2, dv = (v - Math.floor(clamp(v, 0, this.rows - 0.001)) - 0.5) * 2;
    const pool = Math.max(0, 1 - (du * du + dv * dv) * 0.6);
    const up = clamp((h - this.y) / 2.4, 0, 1), far = clamp(z / this.back, 0, 1);
    const edge = Math.min(s - this.a, this.c - s, z - this.back), occ = 0.8 + 0.2 * clamp(edge / 0.8, 0, 1);
    return (this.amb + (1.2 - this.amb) * pool) * (0.8 + 0.3 * up) * (1 - this.fall * far) * occ;
  }

  private v(p: P3, n: P3, sh: number) {
    const f = this.P.fr, g = this.g, d = p[2] + this.z0;
    const x = f.x + f.tx * p[0] + f.nx * d, z = f.z + f.tz * p[0] + f.nz * d, l = Math.hypot(n[0], n[1], n[2]) || 1;
    const flatY = Math.abs(n[1]) > 0.7, along = Math.abs(n[0]) > Math.abs(n[2]);
    const tu = flatY ? p[0] : along ? p[2] : p[0];
    const tv = this.row ? this.row[2] * 2 + clamp((p[1] - this.row[0]) / this.row[1], 0, 1) : flatY ? p[2] : p[1] - this.y;
    const i = g.vtx(x, f.y + p[1], z, (f.tx * n[0] + f.nx * n[2]) / l, n[1] / l, (f.tz * n[0] + f.nz * n[2]) / l, tu, tv, 1);
    const C = g.peek().tint, o = i * 4, c = this.col;
    const k = this.flat ? Math.min(1, sh) : Math.max(0, sh * this.gain * this.irr(p[0], p[1], p[2])) * ROOMY;
    C[o] = Math.min(255, c[0] * k); C[o + 1] = Math.min(255, c[1] * k); C[o + 2] = Math.min(255, c[2] * k);
    return i;
  }
  /** Quad, counter-clockwise seen from its front. */
  q(a: P3, b: P3, c: P3, d: P3, n: P3, s0 = 1, s1 = s0, s2 = s0, s3 = s2) {
    const i = this.v(a, n, s0); this.v(b, n, s1); this.v(c, n, s2); this.v(d, n, s3);
    this.g.tri(i, i + 1, i + 2); this.g.tri(i, i + 2, i + 3);
  }
  /** Quad seen from both sides. */
  q2(a: P3, b: P3, c: P3, d: P3, n: P3, s0 = 1, s1 = s0, s2 = s0, s3 = s2) {
    const i = this.v(a, n, s0); this.v(b, n, s1); this.v(c, n, s2); this.v(d, n, s3);
    this.g.tri(i, i + 1, i + 2); this.g.tri(i, i + 2, i + 3); this.g.tri(i, i + 2, i + 1); this.g.tri(i, i + 3, i + 2);
  }
  /** Facing the street. */
  face(a: number, b: number, c: number, t: number, z: number, lo = 0.8, hi = 1.02) { if (c > a && t > b) this.q([a, b, z], [c, b, z], [c, t, z], [a, t, z], [0, 0, 1], lo, lo, hi, hi); }
  /** Facing along the wall: dir 1 looks toward +s. z0 is the far edge. */
  side(s: number, b: number, t: number, z0: number, z1: number, dir: number, lo = 0.62, hi = 0.8) {
    if (z1 <= z0 || t <= b) return;
    if (dir > 0) this.q([s, b, z1], [s, b, z0], [s, t, z0], [s, t, z1], [1, 0, 0], lo, lo, hi, hi);
    else this.q([s, b, z0], [s, b, z1], [s, t, z1], [s, t, z0], [-1, 0, 0], lo, lo, hi, hi);
  }
  floor(a: number, c: number, y: number, z0: number, z1: number, near = 1.15, far = near) { if (c > a && z1 > z0) this.q([a, y, z1], [c, y, z1], [c, y, z0], [a, y, z0], [0, 1, 0], near, near, far, far); }
  under(a: number, c: number, y: number, z0: number, z1: number, near = 0.45, far = near) { if (c > a && z1 > z0) this.q([a, y, z0], [c, y, z0], [c, y, z1], [a, y, z1], [0, -1, 0], far, far, near, near); }
  box(a: number, b: number, z0: number, c: number, t: number, z1: number, faces = BOX) {
    if (faces & F_FRONT) this.face(a, b, c, t, z1);
    if (faces & F_LEFT) this.side(a, b, t, z0, z1, -1);
    if (faces & F_RIGHT) this.side(c, b, t, z0, z1, 1);
    if (faces & F_TOP) this.floor(a, c, t, z0, z1);
    if (faces & F_BOTTOM) this.under(a, c, b, z0, z1);
  }
  /** Grid over a shell surface so the light pools show. `at(u, v)` maps 0..1; `sh(u, v)` adds shade. */
  grid(nu: number, nv: number, at: (u: number, v: number) => P3, n: P3, sh: (u: number, v: number) => number) {
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const k = this.v(at(i / nu, j / nv), n, sh(i / nu, j / nv));
      if (i && j) { const p = k - nu - 2; this.g.tri(p, p + 1, k); this.g.tri(p, k, k - 1); }
    }
  }
  /** Upright strip turned to be seen from the street and along it. */
  strip(s: number, b: number, t: number, z: number, w = 0.025, lean = 0) {
    const dz = -this.fd * w;
    this.q2([s - w, b, z - dz], [s + w, b, z + dz], [s + lean + w, t, z + dz], [s + lean - w, t, z - dz], [0, 0, 1], 0.6, 0.6, 0.9, 0.9);
  }
  /** Thin upright seen from any side. */
  leg(s: number, b: number, t: number, z: number, w = 0.022) {
    this.face(s - w, b, s + w, t, z, 0.6, 0.85);
    this.side(s, b, t, z - w, z + w, this.fd);
  }
  /** Turned solid through [radius, height] pairs, bottom to top. Only the half facing the street is built unless `full`. */
  lathe(s: number, y: number, z: number, prof: number[], seg = 8, full = false, flatK = 1) {
    const n = full ? seg : Math.ceil(seg * 0.7), a0 = full ? 0 : Math.PI / 2 - (n / seg) * Math.PI, m = prof.length / 2, hmax = prof[prof.length - 1] || 1;
    for (let i = 0; i <= n; i++) {
      const an = a0 + (i / seg) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an), nn: P3 = [cs, 0, sn];
      const sh = this.flat ? 0.85 + 0.15 * Math.max(0, sn) : 0.55 + 0.5 * Math.max(0, Math.cos(an - 1.25));
      for (let j = 0; j < m; j++) {
        const r = prof[j * 2], h = prof[j * 2 + 1], k = this.v([s + cs * r, y + h, z + sn * r * flatK], nn, this.flat ? sh : sh * (0.82 + 0.22 * (h / hmax)));
        if (i && j) { const p = k - m - 1; this.g.tri(p, p + 1, k); this.g.tri(p, k, k - m); }
      }
    }
  }
  disc(s: number, y: number, z: number, r: number, seg = 8, sh = 1.15, down = false) {
    const n: P3 = [0, down ? -1 : 1, 0], c0 = this.v([s, y, z], n, sh);
    for (let i = 0; i < seg; i++) { const an = (i / seg) * Math.PI * 2; this.v([s + Math.cos(an) * r, y, z + Math.sin(an) * r], n, sh * 0.96); }
    for (let i = 0; i < seg; i++) { const p = c0 + 1 + i, q = c0 + 1 + ((i + 1) % seg); if (down) this.g.tri(c0, p, q); else this.g.tri(c0, q, p); }
  }
  cyl(s: number, y: number, z: number, r0: number, h: number, r1 = r0, seg = 8, cap = true, full = false) {
    this.lathe(s, y, z, [r0, 0, r1, h], seg, full);
    if (cap && r1 > 0.01) this.disc(s, y + h, z, r1, Math.max(5, seg), this.flat ? 1 : 1.15);
  }
  /** Rounded lump. */
  ball(s: number, y: number, z: number, rx: number, ry = rx, seg = 6) {
    if (this.k > 2) { this.lathe(s, y - ry, z, [rx * 0.45, 0, rx, ry * 0.7, rx * 0.8, ry * 1.55, 0.001, ry * 2], seg); return; }
    const top = this.v([s, y + ry, z], [0, 1, 0], this.flat ? 1 : 1.2), bot = this.v([s, y - ry, z], [0, -1, 0], this.flat ? 0.9 : 0.5);
    for (let i = 0; i < seg; i++) {
      const an = (i / seg) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an);
      this.v([s + cs * rx, y, z + sn * rx], [cs, 0, sn], this.flat ? 0.95 : 0.65 + 0.35 * Math.max(0, sn));
    }
    for (let i = 0; i < seg; i++) { const a = top + 2 + i, b = top + 2 + ((i + 1) % seg); this.g.tri(top, b, a); this.g.tri(bot, a, b); }
  }
  /** Soft contact shadow under furniture. */
  shadow(a: number, c: number, z0: number, z1: number) {
    // on the coarse floor of the medium tier a patch shows its outline
    if (this.k < 2 || !this.can(8)) return;
    const y = this.y + 0.024, e = 0.22, s = (a + c) / 2, z = (z0 + z1) / 2;
    a = Math.max(this.a, a); c = Math.min(this.c, c); z0 = Math.max(this.back, z0);
    this.paint(this.ground, 0.95, this.lay);
    const n: P3 = [0, 1, 0], o = this.v([s, y, z], n, 0.6);
    const A = Math.max(this.a, a - e), C = Math.min(this.c, c + e), Z0 = Math.max(this.back, z0 - e), Z1 = Math.min(0, z1 + e);
    const ring: [number, number][] = [[A, Z1], [s, Math.min(0, Z1 + 0.06)], [C, Z1], [C, z], [C, Z0], [s, Z0], [A, Z0], [A, z]];
    for (const [u, w] of ring) this.v([u, y, w], n, 1.0);
    for (let i = 0; i < ring.length; i++) this.g.tri(o, o + 1 + i, o + 1 + ((i + 1) % ring.length));
  }
  fine(cost: number, fn: () => void) { this.extras.push([cost, fn]); }
  finish() { for (const [cost, fn] of this.extras) if (this.can(cost)) fn(); this.extras = []; }
}

// ---------------------------------------------------------------- furniture

function table(H: Hall, s: number, z: number, r: number, top: Hex, hgt = 0.75, round = true) {
  const y = H.y;
  H.shadow(s - r * 0.6, s + r * 0.6, z - r * 0.6, z + r * 0.6);
  H.paint(top);
  if (round && H.k > 2) H.cyl(s, y + hgt - 0.05, z, r, 0.05, r, 12);
  else if (round) { H.disc(s, y + hgt, z, r, 7); H.lathe(s, y + hgt - 0.05, z, [r, 0, r, 0.05], 7); }
  else H.box(s - r, y + hgt - 0.05, z - r, s + r, y + hgt, z + r, FT | (H.k > 2 ? LR : H.fd > 0 ? F_RIGHT : F_LEFT));
  H.paint('#332b26');
  if (!round && H.k > 1) for (const [i, j] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) H.leg(s + i * (r - 0.06), y, y + hgt - 0.04, z + j * (r - 0.06));
  else {
    if (H.k > 1) H.cyl(s, y, z, 0.045, hgt - 0.04, 0.035, 5, false); else H.strip(s, y, y + hgt - 0.04, z, 0.04);
    if (H.k > 1) H.disc(s, y + 0.05, z, 0.22, 6, 0.9);
  }
  if (hgt > 0.6 && hgt < 0.8 && H.food) H.fine(20, () => {
    // plates and cups
    H.paint('#e8e2d6', 1.1); H.disc(s - 0.18, y + hgt + 0.012, z + 0.05, 0.11, 6); H.disc(s + 0.18, y + hgt + 0.012, z - 0.05, 0.11, 6);
    H.paint('#a8743c', 1.1); H.disc(s - 0.18, y + hgt + 0.02, z + 0.05, 0.06, 5);
    H.paint('#8a3a2c', 1.1); H.face(s - 0.03, y + hgt, s + 0.03, y + hgt + 0.15, z - 0.15);
  });
}
/** Chair beside a table; dir is the side its back is on. */
function chair(H: Hall, s: number, z: number, dir: number, col: Hex) {
  const y = H.y, b = s + dir * 0.2, f = s - dir * 0.18, lean = b + dir * 0.05;
  H.paint(col, 1.1);
  H.floor(s - 0.2, s + 0.2, y + 0.45, z - 0.2, z + 0.2);
  H.q2([b + dir * 0.02, y + 0.58, z - 0.2], [b + dir * 0.02, y + 0.58, z + 0.2], [lean, y + 0.9, z + 0.19], [lean, y + 0.9, z - 0.19], [-dir, 0, 0], 0.8, 0.8, 1.1, 1.1);
  if (H.k > 2) {
    H.face(s - 0.2, y + 0.4, s + 0.2, y + 0.45, z + 0.2);
    H.paint(shadeHex(col, 0.7));
    for (const o of [-0.18, 0.18]) { H.strip(b, y, y + 0.9, z + o, 0.02, dir * 0.05); H.strip(f, y, y + 0.42, z + o, 0.02); }
  } else {
    H.paint(shadeHex(col, 0.7));
    H.strip(b, y, y + 0.6, z + 0.15, 0.025); H.strip(f, y, y + 0.44, z - 0.1, 0.025);
  }
}
/** Chair facing the street. */
function chairF(H: Hall, s: number, z: number, col: Hex) {
  const y = H.y;
  H.paint(col);
  H.floor(s - 0.21, s + 0.21, y + 0.45, z - 0.2, z + 0.2);
  H.face(s - 0.21, y + 0.41, s + 0.21, y + 0.45, z + 0.2);
  H.face(s - 0.2, y + 0.6, s + 0.2, y + 0.92, z - 0.2);
  H.paint(shadeHex(col, 0.7));
  for (const o of [-0.19, 0.19]) { H.face(s + o - 0.018, y, s + o + 0.018, y + 0.42, z + 0.18, 0.6, 0.85); H.face(s + o - 0.018, y + 0.45, s + o + 0.018, y + 0.6, z - 0.2); }
}
function stool(H: Hall, s: number, z: number, col: Hex, hgt = 0.45) {
  const y = H.y;
  H.paint(col);
  if (hgt > 0.6) {
    if (H.k > 1) H.cyl(s, y + hgt - 0.07, z, 0.18, 0.07, 0.17, 8); else { H.disc(s, y + hgt, z, 0.18, 6); H.lathe(s, y + hgt - 0.07, z, [0.18, 0, 0.18, 0.07], 5); }
    H.paint('#34302c'); H.strip(s, y, y + hgt - 0.07, z, 0.03);
    if (H.k > 1) { H.face(s - 0.15, y + 0.28, s + 0.15, y + 0.3, z + 0.1); H.disc(s, y + 0.04, z, 0.18, 6, 0.9); }
    return;
  }
  // stackable stool: round seat on splayed legs
  if (H.k > 1) H.cyl(s, y + hgt - 0.07, z, 0.17, 0.07, 0.15, 7);
  else { H.disc(s, y + hgt, z, 0.17, 6); H.lathe(s, y + hgt - 0.07, z, [0.17, 0, 0.17, 0.07], 5); }
  for (const i of [-1, 1]) H.strip(s + i * 0.15, y, y + hgt - 0.06, z + i * 0.08, 0.045, -i * 0.05);
}
function pendant(H: Hall, s: number, y: number, z: number, tone: Hex, kind: number) {
  const seg = H.k > 1 ? 8 : 5;
  let hang = y + 0.2;
  if (kind === 0) { // enamel dome over a glowing mouth
    H.paint(H.P.L.vary % 2 ? '#3a4a40' : '#8a6a40', 1.1); H.lathe(s, y, z, H.k > 1 ? [0.24, 0, 0.17, 0.12, 0.05, 0.2] : [0.24, 0, 0.06, 0.2], seg);
    H.lamp(tone, 1.6); if (H.k > 1) H.disc(s, y + 0.005, z, 0.22, seg, 1, true); else H.lathe(s, y - 0.06, z, [0.12, 0, 0.2, 0.06], seg);
  } else if (kind === 1) { H.lamp(tone, 1.1); H.ball(s, y + 0.1, z, 0.14, 0.14, seg); hang = y + 0.22; }
  else if (kind === 2) { H.paint('#8a6c44', 1.2); H.cyl(s, y, z, 0.045, 0.35, 0.045, 5, false); H.lamp(tone, 1.6); H.cyl(s, y - 0.06, z, 0.04, 0.06, 0.045, 5, false); hang = y + 0.35; }
  else if (kind === 3) { H.lamp(tone, 0.95); H.cyl(s, y - 0.05, z, 0.2, 0.32, 0.17, seg, false); hang = y + 0.27; }
  else { H.lamp(tone, 1.2); H.lathe(s, y - 0.1, z, H.k > 1 ? [0.08, 0, 0.17, 0.07, 0.2, 0.16, 0.17, 0.25, 0.08, 0.32] : [0.1, 0, 0.2, 0.16, 0.1, 0.32], seg); hang = y + 0.22; }
  H.paint('#4a4038'); H.strip(s, hang, H.top, z, 0.012);
}
function counter(H: Hall, a: number, c: number, z: number, body: Hex, top: Hex, hgt = 1.0, d = 0.6) {
  a = Math.max(a, H.a + 0.05); c = Math.min(c, H.c - 0.05);
  if (c - a < 0.5) return;
  H.hold(a, c, z - d, z);
  H.shadow(a, c, z - d, z);
  H.paint(body, 1, 'slats'); H.face(a, H.y, c, H.y + hgt - 0.05, z, 0.7, 0.95); H.paint(body); H.box(a, H.y, z - d, c, H.y + hgt - 0.05, z, LR);
  H.paint(top); H.box(a - 0.04, H.y + hgt - 0.05, z - d, c + 0.04, H.y + hgt, z + 0.05, FT | LR);
  H.fine(12, () => {
    // kick strip and shadow under the lip
    H.paint(shadeHex(body, 0.5)); H.face(a, H.y, c, H.y + 0.1, z + 0.006); H.face(a, H.y + hgt - 0.1, c, H.y + hgt - 0.05, z + 0.006);
  });
}
function sofa(H: Hall, s: number, hw: number, z: number, col: Hex) {
  const y = H.y;
  H.hold(s - hw, s + hw, z, z + 0.75);
  H.shadow(s - hw, s + hw, z, z + 0.75);
  H.paint(col);
  H.box(s - hw, y + 0.12, z, s + hw, y + 0.45, z + 0.75, FT);
  H.box(s - hw, y + 0.45, z, s + hw, y + 0.88, z + 0.22, FT);
  for (const o of [-1, 1]) H.box(s + o * hw - 0.09, y + 0.12, z, s + o * hw + 0.09, y + 0.62, z + 0.75, BOX);
  H.paint('#2a2420'); H.face(s - hw, y, s + hw, y + 0.12, z + 0.7);
  const n = Math.max(1, Math.round(hw * 2.6));
  H.paint(shadeHex(col, 0.6));
  for (let i = 1; i < n; i++) { const x = s - hw + (2 * hw * i) / n; H.face(x - 0.012, y + 0.14, x + 0.012, y + 0.45, z + 0.756); H.face(x - 0.012, y + 0.45, x + 0.012, y + 0.88, z + 0.226); }
  H.paint(mixHex(col, '#d8c8a8', 0.5));
  for (const o of [-1, 1]) { const x = s + o * (hw - 0.35); H.q([x - 0.18, y + 0.45, z + 0.34], [x + 0.18, y + 0.45, z + 0.34], [x + 0.16, y + 0.78, z + 0.24], [x - 0.16, y + 0.78, z + 0.24], [0, 0.3, 1], 0.8, 0.8, 1.05, 1.05); }
}
/** Bench along a side wall. */
function banquette(H: Hall, dir: number, z0: number, z1: number, col: Hex) {
  const s = dir > 0 ? H.a : H.c, e = s + dir * 0.55, b = s + dir * 0.14, y = H.y, inw = dir > 0 ? F_RIGHT : F_LEFT;
  H.hold(Math.min(s, e), Math.max(s, e), z0, z1);
  H.shadow(Math.min(s, e), Math.max(s, e), z0, z1);
  H.paint(col);
  H.box(Math.min(s, e), y, z0, Math.max(s, e), y + 0.45, z1, FT | inw);
  H.box(Math.min(s, b), y + 0.45, z0, Math.max(s, b), y + 1.05, z1, FT | inw);
  H.fine(10, () => { H.paint(shadeHex(col, 0.6)); for (let z = z0 + 0.4; z < z1 - 0.2; z += 0.4) H.side(b + dir * 0.008, y + 0.45, y + 1.05, z - 0.012, z + 0.012, dir); });
}
function rug(H: Hall, a: number, c: number, z0: number, z1: number, col: Hex) {
  a = Math.max(a, H.a + 0.1); c = Math.min(c, H.c - 0.1); z0 = Math.max(z0, H.back + 0.1); z1 = Math.min(z1, -0.3);
  if (c - a < 0.8 || z1 - z0 < 0.8) return;
  H.paint(shadeHex(col, 0.7)); H.floor(a, c, H.y + 0.019, z0, z1, 1.1);
  H.paint(col); H.floor(a + 0.12, c - 0.12, H.y + 0.021, z0 + 0.12, z1 - 0.12, 1.1);
}
function plant(H: Hall, s: number, z: number, k = 1) {
  const y = H.y, tall = (H.P.L.vary + Math.round(s)) % 2 === 0;
  H.hold(s - 0.3, s + 0.3, z - 0.3, z + 0.3);
  H.paint(['#6e6258', '#b0a898', '#4a4642'][H.P.L.vary % 3]); H.cyl(s, y, z, 0.16 * k, 0.42 * k, 0.22 * k, H.k > 1 ? 8 : 6, false);
  const n = [8, 18, 22, 30][H.k], b0 = y + 0.4 * k;
  if (tall) { H.paint('#5a4634'); H.strip(s, b0, b0 + 1.1 * k, z, 0.02); }
  // many small leaves in tiers, darker inside and lighter at the tips
  const per = Math.ceil(n / 3);
  for (let i = 0; i < n; i++) {
    const tier = Math.floor(i / per);
    if (i % per === 0) H.paint(['#3c5a2c', '#4e6e34', '#62843e'][tier], 1.15);
    const an = i * 2.4, cs = Math.cos(an), sn = Math.sin(an), t = ((i * 7) % 11) / 10;
    const b = b0 + (tall ? 0.4 + t * 0.7 : t * 0.45) * k, r0 = (tall ? 0.05 + (1 - t) * 0.15 : 0.08 + (1 - t) * 0.12) * k;
    const len = (0.22 + ((i * 5) % 4) * 0.04) * k, rise = (0.16 - (1 - t) * 0.2) * k, wd = 0.065 * k;
    const P = (o: number, up: number, e: number): P3 => [s + cs * o - sn * e, b + up, z + sn * o + cs * e];
    H.q2(P(r0, 0, 0), P(r0 + len * 0.5, rise * 0.8 + 0.04 * k, -wd), P(r0 + len, rise, 0), P(r0 + len * 0.5, rise * 0.8 + 0.04 * k, wd), [cs * 0.7, 0.7, sn * 0.7], 0.55, 0.95, 1.2, 0.95);
  }
}

type Stock = 'stock' | 'bottles' | 'books' | 'cloth' | 'bread' | 'gifts';

/** Shelving along a side wall. dir 1 is the left wall. */
function wallShelves(H: Hall, dir: number, z0: number, z1: number, y0: number, y1: number, goods: Hex[], frame = '#6a5040', kind: Stock = 'stock', d = 0.36) {
  y1 = Math.min(y1, H.top - 0.15);
  if (z1 - z0 < 0.6 || y1 - y0 < 0.4) return;
  const s = dir > 0 ? H.a : H.c, e = s + dir * d, lo = Math.min(s, e), hi = Math.max(s, e), step = 0.46;
  const rows = Math.max(1, Math.round((y1 - y0) / step)), h = (y1 - y0) / rows, f = s + dir * (d - 0.08);
  if (y0 < H.y + 1.2) { H.hold(lo, hi, z0, z1); H.shadow(lo, hi, z0, z1); }
  H.paint(shadeHex(frame, 0.45)); H.side(s + dir * 0.03, y0, y1, z0, z1, dir);
  H.paint(frame);
  H.face(lo, y0 < H.y + 0.7 ? H.y : y0, hi, y1, z1);
  if (y0 >= H.y + 0.7) H.under(lo, hi, y0, z0, z1);
  else if (y0 > H.y + 0.1) H.side(e, H.y, y0, z0, z1, dir, 0.7, 0.9);
  H.floor(lo, hi, y1, z0, z1);
  for (let j = 0; j < rows; j++) {
    const y = y0 + j * h, col = goods[(j * 2 + H.P.L.vary) % goods.length];
    H.paint(frame);
    if (y < H.y + 1.7) H.floor(lo, hi, y, z0, z1); else if (j) H.under(lo, hi, y - 0.04, z0, z1);
    H.side(e, y - 0.04, y, z0, z1, dir, 1.05, 1.05);
    H.goods(col, kind, y, h - 0.08);
    H.side(f, y, y + h - 0.08, z0 + 0.04, z1 - 0.04, dir, 0.85, 1.1);
    // blocks standing forward of the row give it relief
    if (H.k > 2 || (j % 2 === 0 && d > 0.3)) {
      const n = H.k > 2 ? Math.floor((z1 - z0) / 0.7) : 1;
      for (let i = 0; i < n; i++) {
        const z = z0 + ((z1 - z0) * (i + 0.3 + (j % 3) * 0.2)) / n, w = Math.min(0.3, z1 - z - 0.05), o = e + dir * 0.02;
        if (w < 0.15) continue;
        H.goods(goods[(i + j + 1) % goods.length], kind, y, h * 0.7);
        H.side(o, y, y + h * 0.7, z, z + w, dir, 0.9, 1.15);
      }
    }
  }
  if (H.k > 1) { H.paint(frame); for (let z = z0 + 1.2; z < z1 - 0.5; z += 1.2) H.box(lo, y0, z - 0.02, hi, y1, z + 0.02, F_FRONT | (dir > 0 ? F_RIGHT : F_LEFT)); }
}
/** Shelving that faces the street. */
function rack(H: Hall, a: number, c: number, z: number, hgt: number, goods: Hex[], frame: Hex, kind: Stock = 'stock') {
  if (c - a < 0.5) return;
  const y = H.y, rows = Math.max(2, Math.round(hgt / 0.45)), h = (hgt - 0.15) / rows;
  H.hold(a, c, z - 0.4, z); H.shadow(a, c, z - 0.4, z);
  H.paint(shadeHex(frame, 0.45)); H.face(a, y, c, y + hgt, z - 0.4);
  H.paint(frame); H.box(a, y, z - 0.4, c, y + hgt, z, LR | F_TOP); H.face(a, y, c, y + 0.15, z);
  for (let j = 0; j < rows; j++) {
    const b = y + 0.15 + j * h;
    H.paint(frame); H.box(a, b - 0.04, z - 0.4, c, b, z, b < y + 1.7 ? FT : F_FRONT);
    H.goods(goods[(j + H.P.L.vary) % goods.length], kind, b, h - 0.08); H.face(a + 0.03, b, c - 0.03, b + h - 0.08, z - 0.08, 0.85, 1.1);
  }
}
/** Lit drinks fridge. */
function fridge(H: Hall, s: number, z: number, col: Hex) {
  const y = H.y, a = s - 0.4, c = s + 0.4;
  if (!H.claim(a, c, z - 0.6, z)) return;
  H.shadow(a, c, z - 0.6, z);
  H.paint(col); H.box(a, y, z - 0.6, c, y + 2.0, z, F_FRONT | LR);
  H.lamp('#e8f0ff', 0.7); H.face(a + 0.06, y + 0.25, c - 0.06, y + 1.75, z + 0.008, 0.8, 1);
  H.lamp(mixHex(col, '#ffffff', 0.5), 1.1); H.face(a + 0.06, y + 1.8, c - 0.06, y + 1.95, z + 0.008, 1, 1);
  for (let j = 0; j < 4; j++) { const b = y + 0.3 + j * 0.36; H.goods(['#a84a3a', '#4a7a50', '#c89040', '#4a6a9a'][j], 'bottles', b, 0.3, 1.6); H.face(a + 0.08, b, c - 0.08, b + 0.3, z + 0.016, 0.9, 1.1); }
}
/** Lit display case on a counter. */
function showcase(H: Hall, a: number, c: number, y: number, z: number, food: Hex[], trim: Hex, tiers = 2) {
  if (c - a < 0.4) return;
  const t = y + 0.48;
  H.lamp('#ffd8a0', 0.45); H.face(a, y, c, t, z - 0.5, 0.7, 1);
  H.paint('#6a5a48', 1.2); H.side(a, y, t, z - 0.5, z, -1); H.side(c, y, t, z - 0.5, z, 1);
  H.floor(a, c, y + 0.01, z - 0.5, z);
  for (let k = 0; k < tiers; k++) {
    const b = y + 0.03 + k * 0.22, zz = z - 0.12 - k * 0.12, n = H.k > 2 ? Math.max(2, Math.floor((c - a) / 0.22)) : clamp(Math.round((c - a) / 0.6), 2, 4), w = (c - a) / n;
    if (k) { H.paint('#b8b0a0', 1.3); H.box(a, b - 0.015, z - 0.5, c, b, zz + 0.05, FT); }
    for (let i = 0; i < n; i++) tray(H, a + i * w, a + (i + 1) * w, b, zz, 0.16, 0.2, food[(i + k * 2) % food.length]);
  }
  H.paint(trim); H.box(a - 0.02, t, z - 0.52, c + 0.02, t + 0.04, z + 0.02, FT);
  H.face(a, y, a + 0.025, t, z); H.face(c - 0.025, y, c, t, z);
  H.lamp('#ffe8c8', 0.9); H.face(a + 0.03, t - 0.03, c - 0.03, t, z - 0.02, 1, 1);
}
/** Trays of small goods tilted toward the street. */
function tray(H: Hall, a: number, c: number, y: number, z: number, rise: number, run: number, col: Hex, gain = 1.5) {
  H.goods(col, 'trays', y, rise, gain);
  H.q([a, y, z], [c, y, z], [c, y + rise, z - run], [a, y + rise, z - run], [0, 0.6, 0.8], 0.9, 0.9, 1.1, 1.1);
}
function menu(H: Hall, a: number, c: number, y: number, z: number, head: Hex, h = 0.6, dark = false) {
  if (c - a < 0.5) return;
  y = Math.min(y, H.top - h - 0.08);
  const n = clamp(Math.round((c - a) / 1.1), 1, 4), w = (c - a) / n;
  H.paint('#2c2a28'); H.box(a, y - 0.04, z - 0.08, c, y + h + 0.04, z, F_FRONT | F_BOTTOM | LR);
  for (let i = 0; i < n; i++) {
    const u = a + i * w + 0.04, v = u + w - 0.08, zz = z + 0.008;
    H.goods(dark ? shadeHex(head, 0.8) : head, 'board', y, h, 1.9); H.face(u, y, v, y + h, zz, 0.95, 1.05);
  }
}
/** Prints or sconces along the side walls. */
function wallArt(H: Hall, cols: Hex[], sconce?: Hex, only = 0) {
  let i = H.P.L.vary;
  for (const d of [1, -1]) {
    if (only && d !== only) continue;
    const s = (d > 0 ? H.a : H.c) + d * 0.03, inw = d > 0 ? F_RIGHT : F_LEFT;
    for (let z = sconce ? -0.9 : -1.2; z > H.back + 0.6 && H.can(14); z -= sconce ? 1.5 : 1.6, i++) {
      if (sconce) {
        H.lamp(sconce, 1.4); H.box(Math.min(s, s + d * 0.12), H.y + 1.8, z - 0.08, Math.max(s, s + d * 0.12), H.y + 2.05, z + 0.08, F_FRONT | inw);
        continue;
      }
      H.paint('#3a2c22'); H.box(Math.min(s, s + d * 0.04), H.y + 1.35, z - 0.45, Math.max(s, s + d * 0.04), H.y + 2.15, z + 0.45, F_FRONT | inw);
      // pictures sit on the 0.8 m grid the print pattern is drawn on
      const zc = z - 0.4;
      H.goods(cols[i % cols.length], H.food && /kopi|zichar|noodle|indian|fast-food/.test(H.P.L.tenant.room) ? 'board' : 'print', H.y + 1.4, 0.7, 1.3); H.side(s + d * 0.05, H.y + 1.4, H.y + 2.1, zc + 0.001, zc + 0.799, d, 0.95, 1.05);
    }
  }
}
function mannequin(H: Hall, s: number, z: number, col: Hex, dress: boolean) {
  s = clamp(s, H.a + 0.7, H.c - 0.7);
  const y = H.y + 0.12, seg = H.k > 1 ? 8 : 6;
  H.hold(s - 0.35, s + 0.35, z - 0.35, z + 0.35);
  H.paint('#c8c0b4'); H.cyl(s, H.y, z, 0.3, 0.12, 0.3, 7);
  H.paint('#3e3a38');
  if (dress) H.leg(s, y, y + 0.5, z, 0.015);
  else for (const o of [-0.09, 0.09]) H.q([s + o - 0.05, y, z], [s + o + 0.05, y, z], [s + o + 0.08, y + 0.88, z], [s + o - 0.08, y + 0.88, z], [0, 0, 1], 0.7, 0.8, 1, 0.9);
  H.paint(col, 1.12);
  H.lathe(s, y, z, dress ? [0.27, 0.45, 0.13, 1.05, 0.18, 1.3, 0.19, 1.42, 0.06, 1.48] : [0.19, 0.82, 0.16, 1.08, 0.2, 1.32, 0.21, 1.42, 0.06, 1.48], seg, false, 0.65);
  for (const o of [-1, 1]) { // sleeves
    const A: P3 = [s + o * 0.17, y + 1.42, z], B: P3 = [s + o * 0.25, y + 1.38, z], C: P3 = [s + o * 0.28, y + 0.9, z + 0.03], D: P3 = [s + o * 0.21, y + 0.9, z + 0.03];
    if (o > 0) H.q(D, C, B, A, [0, 0, 1], 0.7, 0.7, 1, 1); else H.q(C, D, A, B, [0, 0, 1], 0.7, 0.7, 1, 1);
  }
  H.paint('#d8d0c4'); H.face(s - 0.04, y + 1.46, s + 0.04, y + 1.56, z); H.ball(s, y + 1.64, z, 0.09, 0.12);
}
function rail(H: Hall, a: number, c: number, z: number, goods: Hex[]) {
  if (c - a < 0.6) return;
  const y = H.y;
  H.hold(a, c, z - 0.3, z + 0.3);
  H.paint('#7a7a7a'); H.face(a, y + 1.6, c, y + 1.63, z); H.leg(a, y, y + 1.6, z); H.leg(c, y, y + 1.6, z);
  H.shadow(a, c, z - 0.2, z + 0.2);
  const n = clamp(Math.floor((c - a) / (H.k > 2 ? 0.16 : 0.3)), 3, 14);
  let col = goods[0], lo = 0.7;
  for (let i = 0; i < n; i++) {
    if (i % 3 === 0) { col = H.r.pick(goods); lo = H.r.range(0.55, 0.9); }
    const s = a + 0.1 + ((c - a - 0.3) * i) / n, w = Math.max(0.14, (c - a) / n);
    H.goods(col, 'cloth', y + lo, 1.56 - lo, 1.1);
    H.q([s, y + lo, z + 0.22], [s + w, y + lo, z + 0.08], [s + w * 0.9, y + 1.56, z + 0.04], [s + 0.03, y + 1.56, z + 0.18], [0.5, 0, 0.8], 0.7, 0.5, 0.8, 1.1);
  }
}
function fan(H: Hall, s: number, z: number) {
  const y = H.top - 0.5;
  H.paint('#d8d4c8'); H.leg(s, y, H.top, z, 0.02);
  H.cyl(s, y - 0.06, z, 0.1, 0.1, 0.1, 6, false);
  for (let i = 0; i < 3; i++) {
    const an = i * 2.09 + s, cs = Math.cos(an), sn = Math.sin(an);
    H.q2([s - sn * 0.07, y, z + cs * 0.07], [s + cs * 0.65 - sn * 0.08, y, z + sn * 0.65 + cs * 0.08], [s + cs * 0.65 + sn * 0.08, y, z + sn * 0.65 - cs * 0.08], [s + sn * 0.07, y, z - cs * 0.07], [0, -1, 0], 0.8);
  }
}

/** Call fn at evenly spaced points across the spans beside the door. */
function each(H: Hall, pitch: number, max: number, cost: number, fn: (s: number, i: number, a: number, c: number) => void) {
  let i = 0;
  for (const [a, c] of H.spans) { const n = clamp(Math.floor((c - a) / pitch), 1, max); for (let j = 0; j < n && H.can(cost); j++) fn(a + ((c - a) * (j + 0.5)) / n, i++, a, c); }
}
/** Rows of dining tables filling the floor between `from` and `stop`. */
function dining(H: Hall, stop: number, top: Hex, seat: Hex, stools: boolean, tone?: Hex, kind = 0, pitch = 1.8, from = -0.9, inset = 0) {
  const a = H.a + Math.max(0, inset), c = H.c + Math.min(0, inset), W = c - a;
  if (stop > from + 0.3) return;
  const run = Math.max(0, from - stop), rows = clamp(Math.floor(run / 1.15) + 1, 1, H.k > 2 ? 3 : 2), cols = clamp(Math.round(W / pitch), 1, 5);
  const cost = H.k > 2 ? 120 : 55;
  // when tables are scarce, spread them across the floor
  const fit = Math.max(1, Math.floor(H.left / cost)), order = Array.from({ length: cols }, (_, i) => i);
  if (fit < cols) order.sort((p, q) => ((p * 0.618) % 1) - ((q * 0.618) % 1));
  for (let j = 0; j < rows; j++) for (const i of order) {
    if (!H.can(cost * 0.8)) return;
    const z = rows > 1 ? from - (run * j) / (rows - 1) : from - run * 0.3;
    const s = clamp(a + (W * (i + 0.5 + (j % 2 ? 0.12 : -0.06))) / cols, a + 0.85, Math.max(a + 0.85, c - 0.85));
    if (W < 1.8) { if (H.claim(H.mid - 0.4, H.mid + 0.4, z - 0.4, z + 0.4)) { table(H, H.mid, z, 0.36, top); chairF(H, H.mid, z - 0.55, seat); } continue; }
    if (!H.claim(s - 0.8, s + 0.8, z - 0.45, z + 0.45)) continue;
    table(H, s, z, 0.4, top, 0.75, stools || (H.P.L.vary + i) % 2 === 0);
    if (stools) { stool(H, s - 0.62, z + 0.1, seat); stool(H, s + 0.62, z - 0.05, seat); if (H.k > 2) stool(H, s, z - 0.6, seat); }
    else { chair(H, s - 0.62, z, -1, seat); chair(H, s + 0.62, z, 1, seat); if (H.k > 2 && H.claim(s - 0.22, s + 0.22, z - 0.82, z - 0.46)) chairF(H, s, z - 0.6, seat); }
    if (tone && (H.k > 2 || (i + j) % 2 === 0)) pendant(H, s, Math.min(H.top - 0.6, H.y + 2.15), z, tone, kind);
  }
}

// Muted stock: a few related hues with neutrals between them.
const GOODS: Hex[][] = [
  ['#9a4a3a', '#c8b48a', '#4a6484', '#c49a4a', '#d4ccbc', '#5e7a54'],
  ['#b0703e', '#d0c4a8', '#6a5a7a', '#c8a85a', '#4e7478', '#8a4a50'],
  ['#44587a', '#cfc8b8', '#8e4038', '#c8a04a', '#7a8458', '#a89a84'],
];
const CHIC: Hex[][] = [['#9a5e48', '#c8b090', '#56687a', '#d8d0c0'], ['#4a4a50', '#c0b098', '#7a3c44', '#a89c8c'], ['#62766a', '#cfc2a8', '#a88050', '#e0d8c8'], ['#7a6878', '#c8aa9c', '#4a5468', '#d0c8b8']];
const SILK: Hex[] = ['#9a3444', '#c0903a', '#3a7070', '#6a4478', '#b8643a', '#4a7448', '#c8b8a0'];
const BOOKS: Hex[] = ['#7a3a30', '#c8bca0', '#3e5068', '#a88a50', '#4e6450', '#d8d0c0', '#5a4a40', '#8a6a5a'];
const WINE: Hex[] = ['#34482c', '#5a2a22', '#a8783a', '#c8b890', '#3a3028'];
const accentOf = (H: Hall) => mixHex(lum(H.P.L.bg) > 0.55 ? H.P.L.fg : H.P.L.bg, '#6a625a', 0.2);
const clampSpan = (a: number, c: number, max: number, right = false): [number, number] => (right ? [Math.max(a, c - max), c] : [a, Math.min(c, a + max)]);
const stockFor = (cat: string, L: Pen['L'], vary: number): [Stock, Hex[]] => {
  if (/books/.test(cat)) return ['books', BOOKS];
  if (/shoes/.test(cat)) return ['bread', ['#5a4638', '#8a6448', '#c8c0b0', '#6a4a40', '#8a8078']];
  if (/pharmacy/.test(cat)) return ['stock', ['#dcdcd4', '#7a9ab0', '#c8a070', '#8aa890', '#c08080']];
  if (/food-shop/.test(cat)) return ['stock', ['#b08a58', '#8a5a3a', '#c8b088', '#9a4a34', '#6a7a50']];
  if (/toys/.test(cat)) return ['stock', ['#b85a44', '#d0a848', '#4a78a0', '#6a9a60', '#d8d0c0']];
  if (/home/.test(cat) && !L.urban) return ['stock', ['#7a7e80', '#a86a3a', '#4a6078', '#b0a080', '#8a3a30']];
  return L.urban || L.scheme === 'boutique' ? ['stock', CHIC[(vary >> 1) % 4]] : ['stock', GOODS[vary % 3]];
};
/** A bunch of blooms or a heap of fruit. */
function bunch(H: Hall, s: number, y: number, z: number, r: number, col: Hex, leaf: boolean) {
  if (leaf) { H.paint('#4e6a38', 1.15); H.lathe(s, y - r * 0.6, z, [r * 0.3, 0, r * 1.05, r * 0.7, r * 0.7, r * 1.1], 5); }
  const n = H.k > 1 ? 5 : 3;
  for (let i = 0; i < n; i++) {
    H.paint(i % 2 ? mixHex(col, '#e8dcc8', 0.25) : col, 1.2);
    const an = i * 2.4 + s, o = i ? r * 0.6 : 0, x = s + Math.cos(an) * o, zz = z + Math.sin(an) * o * 0.6 + 0.05, yy = y + (i ? r * 0.35 : r * 0.75), e = r * 0.42;
    H.q([x, yy - e, zz], [x + e, yy, zz], [x, yy + e, zz - e * 0.4], [x - e, yy, zz], [0, 0.4, 0.9], 0.7, 0.95, 1.25, 0.95);
  }
}

// ---------------------------------------------------------------- shell

interface Finish { wall?: Hex; floor?: Hex; dado?: Hex; beams?: Hex; lamps?: 'tube' | 'spot' | 'cove' | 'none' | 'track'; lay?: 'tile' | 'plank'; bays?: Hex; mat?: Material | Pattern; /** columns standing in the opening onto the room beyond */ posts?: boolean; /** height of the modelled wall closing the foot of that opening */ sill?: number }

/** Keep a room's edge colour from going murky on a modelled surface. */
function lift(c: Hex, min: number): Hex {
  const v = hexToRgb(c), l = (v[0] + v[1] + v[2]) / 3 || 1, k = Math.max(1, min / l);
  return rgbToHex(Math.min(255, v[0] * k), Math.min(255, v[1] * k), Math.min(255, v[2] * k));
}

/** Walls, floor and ceiling in the colours of the room beyond, framed where they meet it. */
function shell(H: Hall, F: Finish) {
  const { a, c, y, top, back } = H, H0 = top - y, T = H.tone;
  const mix = (t: Hex) => lift(F.wall ? mixHex(t, F.wall, 0.5) : t, 120);
  const wl = mix(T.left), wr = mix(T.right), wall = mixHex(wl, wr, 0.5), floor = lift(F.floor ? mixHex(T.floor, F.floor, 0.4) : T.floor, 118);
  H.ground = floor; H.lay = F.lay === 'plank' ? 'planks' : 'tiles';
  const nu = Math.min(H.cols * 2, H.k > 2 ? 8 : 4), nv = H.k > 2 ? 4 : 2;
  const rim = (t: number) => 0.75 + 0.25 * clamp(Math.min(t, 1 - t) * 5, 0, 1);
  const mat = F.mat ?? 'plaster', scan: Scan = mat === 'timber' ? 'timber' : 'plaster';
  H.paint(wl, 1.1, mat, scan);
  H.grid(nv, 2, (u, v) => [a, y + v * H0, back * u], [1, 0, 0], (u, v) => (0.8 + 0.3 * v) * (0.85 + 0.15 * rim(u)));
  H.paint(wr, 1.1, mat, scan);
  H.grid(nv, 2, (u, v) => [c, y + v * H0, back * (1 - u)], [-1, 0, 0], (u, v) => (0.8 + 0.3 * v) * (0.85 + 0.15 * rim(u)));
  if (F.dado) {
    H.paint(F.dado, 1.15, 'slats'); H.side(a + 0.012, y, y + 1.0, back, 0, 1, 0.7, 1.0); H.side(c - 0.012, y, y + 1.0, back, 0, -1, 0.7, 1.0);
    H.paint(shadeHex(F.dado, 0.7)); H.box(a, y + 1.0, back, a + 0.06, y + 1.06, 0, F_TOP | F_RIGHT); H.box(c - 0.06, y + 1.0, back, c, y + 1.06, 0, F_TOP | F_LEFT);
  }
  H.paint(floor, 0.95, H.lay);
  H.grid(nu, nv, (u, v) => [a + u * H.w, y + 0.012, back * v], [0, 1, 0], (u, v) => 1.08 * rim(u) * (0.85 + 0.15 * clamp(v * 6, 0, 1)));
  H.paint(lift(T.ceil, 110), 0.85);
  H.grid(Math.min(nu, 4), 2, (u, v) => [a + u * H.w, top, back * (1 - v)], [0, -1, 0], (u) => 0.95 * rim(u));

  // a beam and piers frame the room beyond
  const trim = F.beams ?? F.bays ?? mixHex(wall, '#3a3028', 0.5);
  H.paint(trim);
  H.box(a, top - 0.3, back, c, top, back + 0.25, F_FRONT | F_BOTTOM);
  H.box(a, y, back, a + 0.2, top - 0.3, back + 0.25, F_FRONT | F_RIGHT); H.box(c - 0.2, y, back, c, top - 0.3, back + 0.25, F_FRONT | F_LEFT);
  // rooms without furniture layers of their own keep a low wall over the stretched floor of the image
  const sill = F.sill ?? (layered(H.P.L.tenant.room) ? 0 : 0.95);
  if (sill > 0) {
    H.paint(F.dado ? mixHex(F.dado, wall, 0.35) : shadeHex(wall, 0.85), 1.15, 'slats'); H.face(a, y, c, y + sill, back + 0.2, 0.7, 1.0);
    H.paint(mixHex(trim, '#c8b8a0', 0.5), 1.1); H.box(a, y + sill, back, c, y + sill + 0.06, back + 0.32, FT);
    H.hold(a, c, back, back + 0.32);
  }
  H.paint(trim);
  if (H.joins.length) for (const j of H.joins) { const x = a + H.w * j; H.box(x - 0.2, y + sill, back, x + 0.2, top - 0.3, back + 0.3, F_FRONT | LR); H.hold(x - 0.25, x + 0.25, back, back + 0.35); }
  else if (F.posts !== false && H.w > 4.5 && sill > 0) {
    const n = clamp(Math.round(H.w / 3.2), 2, 4);
    for (let i = 1; i < n; i++) { const x = a + (H.w * i) / n; H.box(x - 0.16, y + sill, back, x + 0.16, top - 0.3, back + 0.25, F_FRONT | LR); H.hold(x - 0.2, x + 0.2, back, back + 0.3); }
  }
  if (F.bays) for (let z = -1.0; z > back + 0.8; z -= 1.8) { H.box(a, y, z - 0.15, a + 0.12, top, z + 0.15, F_FRONT | F_RIGHT); H.box(c - 0.12, y, z - 0.15, c, top, z + 0.15, F_FRONT | F_LEFT); }
  if (F.beams) {
    const n = clamp(Math.floor(H.deep / 1.4), 1, H.k > 2 ? 3 : 2);
    for (let i = 0; i < n; i++) { const z = (back * (i + 0.6)) / (n + 0.2); H.box(a, top - 0.2, z - 0.1, c, top, z + 0.1, F_FRONT | F_BOTTOM); }
  }

  const L = H.light, kind = F.lamps ?? 'tube';
  const S = (i: number, n: number) => a + (H.w * (i + 0.5)) / n, Z = (j: number, n: number) => (back * (j + 0.5)) / n;
  if (kind === 'tube') {
    const n = Math.min(H.cols, 4), drop = F.beams ? 0.3 : 0.08;
    H.lamp(L, 1.5);
    for (let j = 0; j < H.rows; j++) for (let i = 0; i < n; i++) { const s = S(i, n), z = Z(j, H.rows); H.box(s - 0.6, top - drop, z - 0.05, s + 0.6, top - drop + 0.06, z + 0.05, F_FRONT | F_BOTTOM); }
  } else if (kind === 'track') {
    const n = clamp(Math.round(H.w / 2.8), 1, 4);
    for (let i = 0; i < n; i++) {
      const s = S(i, n);
      H.paint('#2c2a28'); H.box(s - 0.03, top - 0.05, back + 0.3, s + 0.03, top, -0.3, F_BOTTOM | LR);
      H.lamp(L, 1.6);
      for (let z = -0.6; z > back + 0.4; z -= 1.0) H.box(s - 0.06, top - 0.2, z - 0.06, s + 0.06, top - 0.06, z + 0.06, F_FRONT | F_BOTTOM | LR);
    }
  } else if (kind === 'cove') {
    H.lamp(L, 1.3);
    H.under(a + 0.3, c - 0.3, top - 0.02, back + 0.3, back + 0.45, 1);
    H.under(a + 0.3, a + 0.42, top - 0.02, back + 0.5, -0.4, 1); H.under(c - 0.42, c - 0.3, top - 0.02, back + 0.5, -0.4, 1);
    for (let j = 0; j < H.rows; j++) for (let i = 0; i < H.cols; i++) { const s = S(i, H.cols), z = Z(j, H.rows); H.under(s - 0.14, s + 0.14, top - 0.02, z - 0.14, z + 0.14, 1); }
  } else if (kind === 'spot') {
    H.lamp(L, 1.6);
    const n = clamp(Math.round(H.w / 1.8), 1, 5);
    for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const s = S(i, n), z = Z(j, 2); H.under(s - 0.1, s + 0.1, top - 0.02, z - 0.1, z + 0.1, 1); }
  }
}

// ---------------------------------------------------------------- layouts

/** Two stepped rows of small goods on a table top. */
function display(H: Hall, a: number, c: number, y: number, z: number, d: number, goods: Hex[], kind: Stock) {
  const m = z - d / 2;
  tray(H, a, c, y + 0.01, z, 0.12, d / 2 - 0.02, goods[0], 1.35);
  H.paint('#6a5444'); H.box(a, y, z - d, c, y + 0.12, m, F_FRONT | LR);
  if (kind === 'stock' || kind === 'bread') tray(H, a, c, y + 0.13, m, 0.14, d / 2 - 0.02, goods[1 % goods.length], 1.35);
  else { H.goods(goods[1 % goods.length], kind, y + 0.12, 0.24, 1.3); H.face(a + 0.02, y + 0.12, c - 0.02, y + 0.36, m - 0.08, 0.9, 1.1); }
}

/** Backlit wall of spectacle frames over a low cabinet. */
function eyewear(H: Hall, dir: number, z0: number, z1: number) {
  if (z1 - z0 < 0.6) return;
  const s = dir > 0 ? H.a : H.c, e = s + dir * 0.3, lo = Math.min(s, e), hi = Math.max(s, e), inw = dir > 0 ? F_RIGHT : F_LEFT, y = H.y + 0.8;
  const rows = clamp(Math.floor((H.top - 0.3 - y) / 0.24), 2, 6), t = y + rows * 0.24;
  H.hold(lo, hi, z0, z1);
  H.paint('#8a6c50'); H.box(lo, H.y, z0, hi, y, z1, FT | inw); H.box(lo, t, z0, hi, t + 0.1, z1, F_FRONT | F_BOTTOM | inw);
  H.box(lo, y, z1 - 0.06, hi, t, z1, F_FRONT | inw);
  for (let j = 0; j < rows; j++) { H.goods(j % 2 ? '#4a6a90' : '#8a4a3a', 'eyewear', y + j * 0.24, 0.24, 1.5); H.side(s + dir * 0.1, y + j * 0.24, y + (j + 1) * 0.24, z0, z1 - 0.06, dir, 1, 1); }
}

/** Free-standing gondola running into the shop. */
function gondola(H: Hall, s: number, z0: number, z1: number, goods: Hex[], frame: Hex, i: number) {
  const y = H.y;
  if (z1 - z0 < 0.7 || !H.claim(s - 0.4, s + 0.4, z0, z1)) return;
  H.shadow(s - 0.4, s + 0.4, z0, z1);
  H.paint(shadeHex(frame, 0.55)); H.box(s - 0.06, y, z0, s + 0.06, y + 1.5, z1 - 0.3, LR); H.face(s - 0.35, y, s + 0.35, y + 1.5, z1 - 0.3);
  H.paint(frame); H.box(s - 0.38, y, z0, s + 0.38, y + 0.12, z1, FT | LR);
  for (let j = 0; j < 3; j++) {
    const yy = y + 0.14 + j * 0.45;
    H.paint(frame); H.box(s - 0.36, yy - 0.03, z0, s + 0.36, yy, z1, FT | LR);
    H.goods(goods[(i + j * 2) % goods.length], 'stock', yy, 0.36);
    for (const d of [-1, 1]) H.side(s + d * 0.3, yy, yy + 0.36, z0 + 0.03, z1 - 0.33, d, 0.85, 1.1);
    H.goods(goods[(i + j * 2 + 1) % goods.length], 'stock', yy, 0.36); H.face(s - 0.33, yy, s + 0.33, yy + 0.36, z1 - 0.05, 0.85, 1.1);
  }
  H.paint(frame); H.box(s - 0.36, y + 1.5, z1 - 0.34, s + 0.36, y + 1.54, z1, FT);
}

/** Long communal table leading into the room. */
function longTable(H: Hall, s: number, z0: number, z1: number, top: Hex, seat: Hex, tone: Hex, kind: number) {
  if (z1 - z0 < 1.2 || !H.claim(s - 0.9, s + 0.9, z0, z1)) return false;
  const y = H.y;
  H.shadow(s - 0.5, s + 0.5, z0, z1);
  H.paint(top); H.box(s - 0.42, y + 0.71, z0, s + 0.42, y + 0.76, z1);
  H.paint('#332b26'); for (const o of [-0.35, 0.35]) for (const z of [z0 + 0.1, z1 - 0.1]) H.leg(s + o, y, y + 0.71, z, 0.03);
  const n = clamp(Math.floor((z1 - z0) / 0.8), 1, H.k > 2 ? 4 : 3);
  for (let i = 0; i < n; i++) {
    const z = z1 - ((z1 - z0) * (i + 0.5)) / n;
    chair(H, s - 0.65, z, -1, seat); chair(H, s + 0.65, z, 1, seat);
    H.fine(12, () => { H.paint('#e8e2d6', 1.1); H.disc(s - 0.2, y + 0.77, z, 0.11, 6); H.disc(s + 0.2, y + 0.77, z, 0.11, 6); });
    if (i % 2 === 0) pendant(H, s, H.hang(2.1), z, tone, kind);
  }
  return true;
}

/** Serving counter with a lit case, across the front or further in. */
function serve(H: Hall, u: number, v: number, z: number, body: Hex) {
  const { y } = H, r = H.P.L.tenant.room;
  counter(H, u, v, z, body, '#d4d0c8');
  const cv = Math.min(v - 0.15, u + Math.max(1.2, (v - u) * 0.6));
  const food = /dessert/.test(r) ? ['#d8a0a0', '#c8b070', '#7a5034'] : /drinks/.test(r) ? ['#b08860', '#8aa070', '#c88a90'] : ['#c08040', '#a8683a', '#d0a860', '#8a5030'];
  showcase(H, u + 0.15, cv, y + 0.95, z - 0.06, food, '#3a3634');
  if (v - cv > 0.8) { H.paint('#a0a4a6', 1.1); H.box(cv + 0.2, y + 1, z - 0.5, cv + 0.75, y + 1.42, z - 0.15, BOX); H.paint('#2a2a2a'); H.face(cv + 0.26, y + 1.05, cv + 0.69, y + 1.25, z - 0.14); }
}

function eatery(H: Hall) {
  const { a, c, y, back, P } = H, T = P.L.tenant, r = T.room, lay = T.seed % 4, fd = H.fd, more = H.k > 2 ? 1 : 0;
  const casual = /kopi|zichar|noodle|indian/.test(r), bar = /^(bar|pub)$/.test(r), lounge = /lounge/.test(r);
  const grab = /bakery|drinks|dessert/.test(r), quick = /fast-food/.test(r), cafe = /cafe/.test(r);
  const tone = ['#ffc070', '#ffd8a0', '#ffb468', '#ffe0b0'][lay];
  const seat = casual ? ['#b04a40', '#4a6aa0', '#5a8a5e', '#c88a40'][lay] : mixHex(T.accent, ['#7a4a38', '#4a6454', '#8a7458', '#4c5468'][lay], 0.4);
  const wood = casual ? '#d4d0c4' : ['#b89468', '#8e6848', '#d0c8b8', '#a48060'][lay], kind = casual ? (/zichar|noodle/.test(r) ? 4 : 0) : [0, 1, 3, 2][lay];
  const lampC = casual && kind === 4 ? '#ff8a58' : tone;
  const body = mixHex(T.accent, '#8a8070', 0.3), z0 = back + 0.4, z1 = -0.4;
  if (bar) H.amb = 0.6;
  shell(H, casual ? { dado: mixHex(seat, '#8a8070', 0.5), lamps: 'tube', mat: 'tiles', wall: '#c8c0b0' }
    : quick || grab ? { lamps: 'spot', dado: shadeHex(wood, 0.7), wall: '#c8b8a0', lay: 'plank' }
    : { dado: shadeHex(wood, 0.65), beams: '#5e4432', lamps: bar ? 'none' : 'spot', lay: 'plank', mat: bar || /korean/.test(r) || lay === 2 ? 'brick' : 'plaster', wall: bar || /korean/.test(r) || lay === 2 ? '#8a5a44' : '#b8a48a' });
  const sp: [number, number] = H.spans[0] ?? [a, c];
  if (T.line === 'counter') {
    const [u, v] = clampSpan(sp[0] + 0.1, sp[1] - 0.1, 4.5, sp[0] > P.da);
    serve(H, u, v, -0.3, body);
    menu(H, u + 0.05, v - 0.05, y + 2.15, -1.0, accentOf(H), 0.55, lay % 2 === 0);
    wallShelves(H, fd, z0, -1.1, y + 1.1, y + 2.1, ['#b08050', '#8a5a3a', '#c8b088'], '#7a5a40', 'bread', 0.3);
    if (more) wallShelves(H, -fd, z0, -1.1, y + 1.1, y + 2.1, WINE, '#7a5a40', 'bottles', 0.3);
    return;
  }
  if (grab) {
    const [u, v] = clampSpan(sp[0] + 0.5, sp[1] - 0.4, 3.5);
    if (v - u > 1) serve(H, u, v, Math.max(back + 1.0, -1.9), body);
    wallShelves(H, fd, z0, z1, y + 0.5, y + 2.2, /bakery/.test(r) ? ['#c08040', '#a8683a', '#d0a860'] : GOODS[lay % 3], '#7a5a40', /bakery/.test(r) ? 'bread' : 'stock');
    each(H, 1.8, 2 + more, 50, (s) => {
      pendant(H, s, H.hang(2.3), -0.8, tone, kind);
      if (H.claim(s - 0.5, s + 0.5, -1.2, -0.5)) { table(H, s, -0.85, 0.4, wood, 0.85, false); display(H, s - 0.36, s + 0.36, y + 0.85, -0.5, 0.7, ['#c08040', '#a8683a'], 'bread'); }
    });
    if (H.can(60)) wallShelves(H, -fd, z0, z1, y + 1.1, y + 2.1, ['#b08050', '#8a5a3a'], '#7a5a40', 'stock', 0.3);
    return;
  }
  if (bar) {
    // high tables at the window, a bench and lit bottles along the wall
    wallArt(H, [], tone, fd);
    if (H.w > 3.5) banquette(H, fd, z0, -0.5, seat);
    wallShelves(H, -fd, z0, -0.5, y + 1.1, y + 2.2, WINE, '#5a3a28', 'bottles', 0.3);
    for (const z of [-1.0, back + 0.8]) each(H, 1.8, 2 + more, 60, (s) => {
      if (!H.claim(s - 0.7, s + 0.7, z - 0.4, z + 0.4)) return;
      table(H, s, z, 0.32, '#8e6848', 1.05); stool(H, s - 0.5, z + 0.1, seat, 0.78); stool(H, s + 0.5, z - 0.1, seat, 0.78);
      if (z > -1.1 || more) pendant(H, s, H.hang(2.3), z, tone, 2);
    });
    return;
  }
  if (lounge) {
    wallArt(H, ['#a88a68', '#7a8a78'], undefined, fd); wallArt(H, [], tone, -fd);
    for (const [p, q] of H.spans) {
      if (q - p < 1.6 || !H.can(80)) continue;
      const s = (p + q) / 2, hw = Math.min(1.0, (q - p) / 2 - 0.3), z = back + 0.4;
      rug(H, s - hw - 0.2, s + hw + 0.2, z - 0.1, -0.3, '#8a5a48'); sofa(H, s, hw, z, seat); table(H, s, z + 1.4, 0.4, wood, 0.45); pendant(H, s, H.hang(2.2), z + 1.2, tone, 3);
      if (H.deep > 2.8) { chair(H, s - hw * 0.6 - 0.3, z + 1.9, -1, seat); chair(H, s + hw * 0.6 + 0.3, z + 1.9, 1, seat); }
    }
    return;
  }
  let inset = 0, from = -0.8, stop = back + 0.9;
  if (casual) {
    if (H.can(120)) fan(H, H.mid, back * 0.5);
    wallShelves(H, fd, z0, Math.min(z1, z0 + 2.2), y + 1.3, y + 2.2, ['#a84a3a', '#c89040', '#5a7a50'], '#7a5a40', 'bottles', 0.28);
    if (H.w > 4.5 && H.deep > 3) { const [u, v] = clampSpan(a + 1.3, c - 1.3, 2.4, fd < 0); menu(H, u, v, y + 2.2, back + 0.4, accentOf(H), 0.5); }
    wallArt(H, ['#b8a888', '#a06a58', '#8a9a8a'], undefined, -fd);
    if (H.w > 4 && H.deep > 2.8) fridge(H, fd > 0 ? c - 0.55 : a + 0.55, back + 0.95, lay % 2 ? '#a8342c' : '#3a5a8a');
  } else if (quick) {
    const [u, v] = clampSpan(sp[0] + 0.6, sp[1] - 0.6, 2.6);
    if (H.deep > 2.8 && v - u > 1) { serve(H, u, v, back + 1.0, body); menu(H, u, v, y + 2.1, back + 0.5, accentOf(H), 0.5); stop = back + 1.6; }
    if (H.w > 4) { banquette(H, fd, z0, -0.5, seat); inset = fd * 0.4; }
    wallArt(H, [accentOf(H), '#c8a060', '#a8603a'], undefined, fd);
  } else {
    wallShelves(H, fd, z0 + 0.2, Math.min(z1, z0 + 2.0), y + 1.35, y + 2.25, cafe ? ['#b08a58', '#6a4a34', '#c8b088'] : WINE, '#6a4a34', cafe ? 'stock' : 'bottles', 0.28);
    wallArt(H, ['#b0a088', '#8a9484', '#b09080'], lay % 2 ? tone : undefined, -fd);
  }
  if (cafe && lay % 2 && H.spans.length) {
    for (const [p, q] of H.spans) if (H.can(60)) {
      H.hold(p, q, -1.2, -0.2);
      H.paint(wood); H.box(p + 0.1, y + 1, -0.6, q - 0.1, y + 1.05, -0.2, BOX);
      H.paint('#2e2a26'); H.leg(p + 0.3, y, y + 1, -0.4); H.leg(q - 0.3, y, y + 1, -0.4);
      for (let s = p + 0.5; s < q - 0.4 && s < p + 3.5 && H.can(40); s += 0.85) stool(H, s, -0.9, seat, 0.75);
      pendant(H, (p + q) / 2, H.hang(2.3), -0.5, tone, kind);
    }
    from = -1.8;
  } else if (!casual && !quick && H.w > 4 && lay < 2) { banquette(H, fd, z0, -0.5, seat); inset = fd * 0.4; }
  else if (!casual && !quick && sp[1] - sp[0] > 2 && H.can(200)) longTable(H, (sp[0] + sp[1]) / 2, z0 + 0.1, -0.4, wood, seat, tone, kind);
  dining(H, Math.min(from, stop), wood, seat, casual, lampC, kind, 1.9, from, inset);
}

function shop(H: Hall) {
  const { a, c, y, back, P } = H, L = P.L, T = L.tenant, r = T.room, v = T.seed % 12, fd = H.fd;
  const chic = CHIC[v % 4], acc = mixHex(accentOf(H), '#94765c', 0.4), z0 = back + 0.4, z1 = -0.4;
  const sp: [number, number] = H.spans[0] ?? [a + 0.5, c - 0.5];
  if (/minimart|provisions|pharmacy/.test(r)) {
    const goods = /pharmacy/.test(r) ? stockFor('pharmacy', L, v)[1] : GOODS[v % 3];
    H.amb = 0.8; shell(H, { lamps: 'tube', wall: '#c8c8c0' });
    wallShelves(H, fd, z0, z1, y + 0.1, y + 2.1, goods, '#a0a2a2');
    each(H, 2.0, H.k > 2 ? 3 : 2, 70, (s, i, p, q) => { if (q - p > 1.3) gondola(H, clamp(s, a + 1.1, c - 1.1), z0, -0.8, goods, '#a8a8a4', i); });
    if (H.can(60)) wallShelves(H, -fd, z0, z1, y + 0.1, y + 2.1, goods.slice().reverse(), '#a0a2a2');
    if (H.can(50)) fridge(H, fd > 0 ? c - 1.0 : a + 1.0, back + 1.0, '#3a5a8a');
    return;
  }
  if (r === 'bak-kwa') {
    const red = '#962c24', gold = '#c8a050', meat = ['#8a2a18', '#a0401e', '#7a2416'], gift = ['#a0302a', '#902c28', '#a84834'];
    H.amb = 0.8; shell(H, { lamps: 'spot', wall: '#c8a888', floor: '#b8a890', beams: red });
    wallShelves(H, fd, z0, z1, y + 0.6, y + 2.2, gift, red, 'gifts');
    each(H, 2.4, 2, 60, (s, i, p, q) => {
      if (q - p < 1.2) return;
      const hw = Math.min(1.1, (q - p) / 2 - 0.45), z = i % 2 ? Math.max(back + 0.7, Math.min(-0.7, back + 1.1)) : -0.7;
      if (hw < 0.4 || !H.claim(s - hw, s + hw, z - 0.6, z)) return;
      counter(H, s - hw, s + hw, z, red, gold, 0.8);
      H.paint(gold, 1.4); H.face(s - hw, y + 0.62, s + hw, y + 0.68, z + 0.008); H.face(s - hw, y + 0.14, s + hw, y + 0.18, z + 0.008);
      showcase(H, s - hw + 0.03, s + hw - 0.03, y + 0.8, z - 0.04, meat, gold);
      pendant(H, s, H.hang(2.3), z - 0.3, '#ffc070', 0);
    });
    if (H.deep < 2.6 || !H.spans.some(([p, q]) => q - p >= 1.7)) {
      // shallow or narrow bays take one case along the wall facing traffic
      const x = fd > 0 ? a + 1.0 : c - 1.0, hw = Math.min(0.6, H.w / 2 - 0.45), z = Math.max(-0.6, back + 0.7);
      if (hw >= 0.3 && H.claim(x - hw, x + hw, z - 0.6, z)) {
        counter(H, x - hw, x + hw, z, red, gold, 0.8);
        H.paint(gold, 1.4); H.face(x - hw, y + 0.62, x + hw, y + 0.68, z + 0.008);
        showcase(H, x - hw + 0.03, x + hw - 0.03, y + 0.8, z - 0.04, meat, gold);
      }
    }
    if (H.can(60)) wallShelves(H, -fd, z0, z1, y + 0.6, y + 2.2, gift.slice().reverse(), red, 'gifts');
    return;
  }
  if (r === 'optician') {
    H.amb = 0.75; shell(H, { lamps: 'spot', wall: '#c4c4c0' });
    for (const d of [fd, -fd]) if (H.can(40)) eyewear(H, d, z0, z1);
    each(H, 2.2, 2, 40, (s, i, p, q) => {
      if (q - p < 1.2) return;
      const z = -0.7 - (i % 2) * 0.9, u = s - 0.55, w = s + 0.55;
      if (!H.claim(u, w, z - 0.5, z)) return;
      if (i % 2) {
        // a lit stand of frames
        H.shadow(s - 0.3, s + 0.3, z - 0.3, z);
        H.paint('#8a6c50'); H.box(s - 0.3, y, z - 0.3, s + 0.3, y + 0.7, z);
        for (let j = 0; j < 5; j++) { H.goods('#4a6a90', 'eyewear', y + 0.7 + j * 0.22, 0.22, 1.5); H.face(s - 0.3, y + 0.7 + j * 0.22, s + 0.3, y + 0.92 + j * 0.22, z - 0.1, 1, 1); }
        H.paint('#8a6c50'); H.box(s - 0.3, y + 0.7, z - 0.3, s + 0.3, y + 1.8, z - 0.1, LR | F_TOP);
        return;
      }
      counter(H, u, w, z, '#c8c8c4', '#8a6c50', 0.85, 0.5);
      H.goods('#8a5a3a', 'eyewear', y + 0.87, 0.16, 1.5);
      H.q([u + 0.05, y + 0.87, z - 0.08], [w - 0.05, y + 0.87, z - 0.08], [w - 0.05, y + 1.03, z - 0.42], [u + 0.05, y + 1.03, z - 0.42], [0, 0.8, 0.6]);
      H.paint('#9a9c9e', 1.2); H.box(u, y + 1.12, z - 0.5, w, y + 1.14, z, F_FRONT); H.face(u, y + 0.85, u + 0.02, y + 1.12, z); H.face(w - 0.02, y + 0.85, w, y + 1.12, z);
    });
    return;
  }
  if (/jewel|goldsmith/.test(r)) {
    const red = r === 'goldsmith';
    shell(H, { lamps: 'spot' });
    each(H, 2.2, 2, 50, (s, i, p, q) => {
      if (q - p < 1.3) return;
      const u = s - 0.6, w = s + 0.6, z = -0.7 - (i % 2) * 0.8;
      if (!H.claim(u, w, z - 0.6, z)) return;
      counter(H, u, w, z, red ? '#702224' : '#54483e', '#b89c60', 0.85);
      H.lamp(red ? '#c06048' : '#e8dcc8', 0.8); H.box(u, y + 0.85, z - 0.6, w, y + 1.12, z, F_FRONT | LR | F_TOP);
      H.paint(red ? '#e0b040' : '#8a9098', 1.8); for (let x = u + 0.15; x < w - 0.2; x += 0.3) H.face(x, y + 0.93, x + 0.12, y + 1.04, z + 0.01);
    });
    for (const d of [fd, -fd]) wallShelves(H, d, z0, z1, y + 1.0, y + 2.0, ['#d8b050', '#c8a040', '#c8ccd0'], red ? '#702224' : '#54483e', 'bread', 0.3);
    return;
  }
  if (/fashion|boutique|tailor/.test(r)) {
    const goods = /tailor/.test(r) ? SILK : chic;
    shell(H, { lamps: 'track', lay: 'plank' });
    wallShelves(H, fd, z0, z1, y + 0.4, y + 2.3, goods, '#b8a890', 'cloth');
    each(H, 1.5, H.k > 2 ? 3 : 2, 110, (s, i) => mannequin(H, s, -0.8 - (i % 2) * 0.4, goods[i % goods.length], i % 2 === 0));
    if (H.can(120)) wallShelves(H, -fd, z0, z1, y + 0.4, y + 2.3, goods.slice().reverse(), '#b8a890', 'cloth');
    const [p, q] = clampSpan(sp[0] + 0.5, sp[1] - 0.5, 2.4);
    rail(H, p, q, back + 0.7, goods.slice().reverse());
    return;
  }
  if (/salon|barber/.test(r)) {
    shell(H, { lamps: 'spot' });
    const seat = mixHex(accentOf(H), '#a89c94', 0.45);
    for (const d of [fd, -fd]) for (let z = -0.9; z > back + 0.6 && H.can(60); z -= 1.5) {
      const s = d > 0 ? a : c;
      H.paint('#3a3430'); H.side(s + d * 0.02, y + 0.95, y + 2.05, z - 0.45, z + 0.45, d);
      H.lamp('#e4e8f0', 0.6); H.side(s + d * 0.03, y + 1.0, y + 2.0, z - 0.4, z + 0.4, d, 0.7, 1);
      H.paint('#d8d4cc'); H.box(Math.min(s, s + d * 0.3), y + 0.85, z - 0.5, Math.max(s, s + d * 0.3), y + 0.9, z + 0.5, FT | (d > 0 ? F_RIGHT : F_LEFT));
      H.shadow(s + d * 0.85 - 0.2, s + d * 0.85 + 0.2, z - 0.2, z + 0.2);
      chair(H, s + d * 0.85, z, d, seat);
    }
    return;
  }
  if (/reflexology/.test(r)) {
    shell(H, { lamps: 'cove', dado: '#6e5642', lay: 'plank' });
    wallArt(H, [], '#ffc890');
    each(H, 1.5, 3, 60, (s) => { const z = back + 0.4; sofa(H, s, 0.4, z, '#8a7460'); H.paint('#8a7460'); H.box(s - 0.3, y + 0.1, z + 0.85, s + 0.3, y + 0.42, z + 1.25); pendant(H, s, H.hang(2.1), z + 0.5, '#ffc890', 3); });
    return;
  }
  if (/florist/.test(r)) {
    const cols = ['#b85a6c', '#d0a448', '#e0d8c8', '#c87a50', '#94709c'];
    shell(H, { lamps: 'tube' });
    for (let j = 0; j < 3; j++) {
      const z = back + 0.7 + j * 0.5, t = y + 1.2 - j * 0.4, [u, w] = clampSpan(sp[0] + 0.2, sp[1] - 0.2, 3.5);
      H.paint('#64564a'); H.box(u, y, z - 0.5, w, t, z);
      const n = clamp(Math.floor((w - u) / 0.5), 2, H.k > 2 ? 8 : 4);
      for (let i = 0; i < n && H.can(30); i++) bunch(H, u + ((w - u) * (i + 0.5)) / n, t + 0.12, z - 0.25, 0.24, cols[(i + j) % 5], true);
    }
    each(H, 1.6, 2, 60, (s, i) => { if (i % 2) plant(H, s, -0.6, 1.1); else { H.paint('#80868a'); H.cyl(s, y, -0.6, 0.2, 0.5, 0.26, 7, false); bunch(H, s, y + 0.6, -0.6, 0.32, cols[(i + 1) % 5], true); } });
    return;
  }
  if (/clinic|bank|money|laundry|gym|studio/.test(r)) {
    shell(H, { lamps: 'track', dado: mixHex(acc, '#c8c8c2', 0.6) });
    wallArt(H, ['#a8b4b8', '#b8b0a0']);
    const [u, w] = clampSpan(sp[0] + 0.3, sp[1] - 0.3, 2.6);
    if (/gym/.test(r)) {
      each(H, 1.3, 3, 40, (s) => { H.shadow(s - 0.4, s + 0.4, -2.2, -0.5); H.paint('#2e3034'); H.box(s - 0.38, y, -2.2, s + 0.38, y + 0.2, -0.5); for (const o of [-0.36, 0.36]) H.leg(s + o, y + 0.2, y + 1.2, -0.6, 0.03); H.box(s - 0.38, y + 1.15, -0.75, s + 0.38, y + 1.4, -0.55); H.lamp('#80b0e0', 0.8); H.face(s - 0.2, y + 1.2, s + 0.2, y + 1.36, -0.54); });
      return;
    }
    counter(H, u, w, back + 1.0, mixHex(acc, '#d0d0cc', 0.35), '#dcdcd8', 1.0);
    for (let s = u + 0.5; s < w - 0.3; s += 1.1) { H.paint('#2a2c30'); H.face(s - 0.27, y + 1.0, s + 0.27, y + 1.42, back + 0.7); H.lamp('#a8c8f0', 0.7); H.face(s - 0.24, y + 1.08, s + 0.24, y + 1.39, back + 0.71, 0.8, 1); }
    for (let s = sp[0] + 0.5; s < sp[1] - 0.4 && s < sp[0] + 3 && H.can(30); s += 0.6) chairF(H, s, -0.6, mixHex(acc, '#808890', 0.55));
    return;
  }
  if (/gallery/.test(r)) {
    shell(H, { lamps: 'track', lay: 'plank' });
    wallArt(H, chic);
    each(H, 1.8, 2, 60, (s, i) => { const z = -1.0 - (i % 2) * 0.7; H.shadow(s - 0.3, s + 0.3, z - 0.3, z + 0.3); H.paint('#d0c8bc'); H.box(s - 0.25, y, z - 0.25, s + 0.25, y + 0.9, z + 0.25); H.paint(chic[i % 4], 1.2); H.lathe(s, y + 0.9, z, [0.08, 0, 0.2, 0.2, 0.14, 0.4, 0.06, 0.5, 0.1, 0.6], 8); });
    return;
  }
  const [kind, goods]: [Stock, Hex[]] = /tcm|tea|dried/.test(r) ? ['stock', ['#b08a58', '#8a5a3a', '#c8b088', '#9a4a34', '#6a7a50']] : /bag/.test(r) ? ['bread', chic] : /book/.test(r) ? ['books', BOOKS] : stockFor(L.cat, L, v);
  const frame = L.urban ? '#ac967a' : '#6a4c38';
  shell(H, { lamps: L.urban ? 'track' : 'tube', lay: v % 2 ? 'plank' : 'tile', beams: /tcm|tea/.test(r) ? '#5a3a28' : undefined });
  wallShelves(H, fd, z0, z1, y + 0.2, y + 2.2, goods, frame, kind);
  if (H.deep > 2.8 && sp[1] - sp[0] > 1.6) { const [u, w] = clampSpan(sp[0] + 0.5, sp[1] - 0.5, 2.2); rack(H, u, w, back + 0.8, 1.6, goods, frame, kind); }
  each(H, 2.2, H.k > 2 ? 3 : 2, 70, (s, i, p, q) => {
    const z = -0.5 - (i % 2) * 0.5;
    if (q - p < 1.4 || !H.claim(s - 0.6, s + 0.6, z - 0.8, z)) return;
    if (i % 2 || L.urban) table(H, s, z - 0.45, 0.5, frame, 0.8, false);
    else counter(H, s - 0.55, s + 0.55, z, '#7e5e44', '#b8a488', 0.8, 0.8);
    display(H, s - 0.45, s + 0.45, y + 0.8, z - 0.1, 0.6, [goods[i % goods.length], goods[(i + 2) % goods.length]], kind);
  });
  if (H.can(60)) wallShelves(H, -fd, z0, z1, y + 0.2, y + 2.2, goods.slice().reverse(), frame, kind);
}

function lobby(H: Hall) {
  const { a, c, y, back, P } = H, L = P.L, r = L.tenant.room, warm = /hotel|condo|sandstone|cream/.test(r), m = clamp((P.da + P.db) / 2, a + 1.2, c - 1.2);
  shell(H, { lamps: 'cove', bays: warm ? '#7a6048' : '#8e887e', wall: warm ? '#b49a78' : '#a8a8a4', mat: warm ? 'slats' : 'panels', posts: false, sill: 0 });
  // stone piers
  if (H.w > 6) for (const s of [a + H.w * 0.2, c - H.w * 0.2]) if (s < P.da - 0.5 || s > P.db + 0.5) {
    const z = back * 0.6;
    H.hold(s - 0.4, s + 0.4, z - 0.4, z + 0.4); H.shadow(s - 0.35, s + 0.35, z - 0.35, z + 0.35);
    H.paint(warm ? '#c4b098' : '#b8b8b4', 1.15); H.box(s - 0.3, y, z - 0.3, s + 0.3, H.top, z + 0.3, F_FRONT | LR);
    H.paint('#4a4642'); H.box(s - 0.33, y, z - 0.33, s + 0.33, y + 0.25, z + 0.33);
  }
  for (const s of [a + 0.7, c - 0.7]) if (H.can(60) && (s < P.da - 0.4 || s > P.db + 0.4)) plant(H, s, -0.8, 1.3);
  if (!warm) {
    H.paint('#84868a', 1.1);
    for (let i = -2; i <= 2; i++) { const x = m + i * 0.95; if (x > a + 0.5 && x < c - 0.5) H.box(x - 0.1, y, back + 0.5, x + 0.1, y + 0.95, back + 1.6); }
    H.paint('#a8b8c0', 1.1);
    for (let i = -2; i < 2; i++) { const x = m + i * 0.95; if (x > a + 0.5 && x + 0.95 < c - 0.5) { H.face(x + 0.1, y + 0.3, x + 0.45, y + 0.9, back + 1.05); H.face(x + 0.5, y + 0.3, x + 0.85, y + 0.9, back + 1.05); } }
    H.lamp('#70e0a0', 1.3); for (let i = -2; i <= 2; i++) { const x = m + i * 0.95; if (x > a + 0.5 && x < c - 0.5) H.face(x - 0.06, y + 0.8, x + 0.06, y + 0.9, back + 1.61); }
    H.hold(m - 2.1, m + 2.1, back + 0.5, back + 1.6);
  } else if (H.top - y > 3.2) {
    const yy = H.top - 0.9, rr = Math.min(1, H.w * 0.2); H.lamp('#ffd090', 1.4);
    H.cyl(m, yy, back * 0.5, rr, 0.1, rr, 12, false, true); H.cyl(m, yy - 0.3, back * 0.5, rr * 0.6, 0.1, rr * 0.6, 10, false, true);
    H.paint('#6a5a48'); for (const o of [-0.5, 0.5]) H.leg(m + o * rr, yy, H.top, back * 0.5, 0.01);
  }
  for (const [p, q] of H.spans) {
    if (q - p < 2.2 || !H.can(70)) continue;
    const s = (p + q) / 2, hw = Math.min(1.0, (q - p) / 2 - 0.5), z = warm ? Math.max(back + 0.4, -2.8) : back + 0.4;
    if (!H.claim(s - hw, s + hw, z, z + 1.8)) { if (H.can(50) && H.claim(s - 0.3, s + 0.3, -1.7, -1.1)) plant(H, s, -1.4, 1.2); continue; }
    if (warm) { rug(H, s - hw - 0.3, s + hw + 0.3, z - 0.2, z + 2, '#8a7a68'); sofa(H, s, hw, z, H.r.pick(['#8e6a54', '#74746a', '#9e8a74'])); table(H, s, z + 1.3, 0.4, '#b8aa94', 0.42); }
    else { counter(H, s - hw, s + hw, z + 0.8, '#5a5a5c', '#c8c0b4', 1.05); H.lamp(H.light, 1.2); H.face(s - hw, y + 0.05, s + hw, y + 0.1, z + 0.81, 1, 1); if (H.can(50)) plant(H, s + hw * 0.5, -1.0, 1.1); }
  }
  if (warm && H.w > 5) counter(H, m - 1.1, m + 1.1, back + 0.9, '#5a3c2a', '#c8b090', 1.05, 0.5);
}

export const isLobby = (P: Pen) => /office|entrance|condo/.test(P.L.type);

/** Depth wanted for a furnished bay in front of this tenant's room. */
export function bayDepth(P: Pen) {
  const hi = P.tier > 1;
  if (isLobby(P)) return hi ? 5 : 4.2;
  if (P.L.tenant.line === 'counter') return hi ? 3 : 2.6;
  return hi ? 4.6 : 3.6;
}

/** Build and furnish a bay running `depth` metres back from plane z0. `joins` are where spans of the room behind it meet. */
export function furnish(P: Pen, z0: number, depth: number, open: boolean, a = P.s0, c = P.s1, joins: number[] = []) {
  const n = Math.max(1, P.ctx.frontages.length), hi = P.tier > 1;
  const budget = clamp((hi ? 22000 : 10000) / n, hi ? 1000 : 560, hi ? 1700 : 760) * clamp(P.w / 7, 1, 1.3);
  const t0 = P.g.triCount, st = P.g.save(), H = new Hall(P, z0, depth, budget, open, a, c);
  H.joins = joins;
  if (isLobby(P)) lobby(H); else if (P.L.food && P.L.tenant.room !== 'bak-kwa') eatery(H); else shop(H);
  H.finish();
  P.g.restore(st); P.furnished += P.g.triCount - t0;
}

/** Shallow display closing the strip beside a bay narrowed at a corner. */
export function niche(P: Pen, z0: number, a: number, c: number) {
  const t0 = P.g.triCount, st = P.g.save(), D = 0.5, H = new Hall(P, z0, D, 80, false, a, c);
  const { y, top } = H, l = H.a, r = H.c, wall = lift(H.tone.left, 120), wood = '#7a5c44', goods = CHIC[P.L.vary % 4];
  H.paint(wall, 1.1); H.face(l, y, r, top, -D);
  H.paint(wall); H.side(l, y, top, -D, 0, 1); H.side(r, y, top, -D, 0, -1); H.under(l, r, top, -D, 0, 0.8);
  H.paint(lift(H.tone.floor, 118), 1, 'tiles'); H.floor(l, r, y + 0.012, -D, 0);
  H.paint(wood, 1.1, 'slats'); H.face(l, y, r, y + 0.7, -0.2);
  const rows = isLobby(P) ? 0 : clamp(Math.floor((Math.min(top - y - 0.2, P.L.food ? 1.8 : 2.3) - 0.7) / 0.5), 1, 3);
  for (let j = 0; j < rows; j++) {
    const b = y + 0.7 + j * 0.5;
    H.paint(wood, 1.2); H.box(l, b - 0.04, -D, r, b, -0.2, FT);
    const id = P.L.tenant.room;
    if (id === 'optician') H.goods('#4a6a90', 'eyewear', b, 0.36, 1.5);
    else if (id === 'bak-kwa') H.goods('#b02a20', 'gifts', b, 0.36, 1.3);
    else H.goods(P.L.food ? WINE[(j + 2) % 5] : goods[j % 4], P.L.food ? 'bottles' : 'stock', b, 0.36, 1.3); H.face(l + 0.03, b, r - 0.03, b + 0.36, -0.3, 0.9, 1.1);
  }
  H.lamp(H.light, 1.4); H.face(l + 0.1, top - 0.1, r - 0.1, top - 0.04, -0.3, 1, 1);
  P.g.restore(st); P.furnished += P.g.triCount - t0;
}
