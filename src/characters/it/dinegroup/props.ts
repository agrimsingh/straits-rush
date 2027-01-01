/** Modelled tableware, shared dishes and hand-held things, drawn instanced and lit like the diners. */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { FLIGHT, FNORMAL, FPOST } from '../../trial/r2/shader';
import { BOWLS, OWN, PLATES, SWEETS, type Pic, type Pics } from './food';

type C3 = [number, number, number];
const col = (h: number): C3 => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
let rs = 7, low = false;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);

/** Template: pos, normal, colour, rough, ao, uv (negative when untextured). */
const TV = 13;
let pics: Pics | null = null;
const FALLBACK = [0x9a5a22, 0xb07a2e, 0x4f6a2a, 0x8a3418, 0xc8a860];
interface Tpl { v: Float32Array; i: Uint16Array }
class Kit {
  v: number[] = []; i: number[] = []; c: C3 = [1, 1, 1]; r = 0.6; ao = 1; p: Pic | null = null;
  use(h: number, r = 0.6, ao = 1) { this.c = col(h); this.r = r; this.ao = ao; this.p = null; return this; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, k = 1) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.v.push(x, y, z, nx / l, ny / l, nz / l, this.c[0] * k, this.c[1] * k, this.c[2] * k, this.r, this.ao, -1, -1);
    return this.v.length / TV - 1;
  }
  /** Profile of [radius, y] from bottom outside, up and over into the inside. */
  lathe(x: number, y: number, z: number, prof: number[][], n = 12, sx = 1, sz = 1, lump = 0) {
    if (low) { n = Math.max(4, Math.round(n * 0.55)); if (prof.length > 4) prof = [prof[0]!, prof[1]!, prof[2]!, prof[prof.length - 1]!]; }
    const base = this.v.length / TV, m = prof.length;
    for (let j = 0; j < m; j++) {
      const a = prof[Math.max(0, j - 1)]!, b = prof[Math.min(m - 1, j + 1)]!, dr = b[0]! - a[0]!, dy = b[1]! - a[1]!;
      for (let k = 0; k < n; k++) {
        const t = (k / n) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t), w = lump ? 1 + (rnd() - 0.5) * lump : 1;
        const r = prof[j]![0]! * w;
        this.vert(x + cs * r * sx, y + prof[j]![1]! + (lump ? (rnd() - 0.5) * lump * 0.03 : 0), z + sn * r * sz, cs * dy + (lump ? rnd() - 0.5 : 0) * 0.02, -dr, sn * dy, lump ? 0.7 + rnd() * 0.6 : j === 0 ? 0.8 : 1);
      }
    }
    for (let j = 0; j < m - 1; j++) for (let k = 0; k < n; k++) {
      const a = base + j * n + k, b = base + j * n + ((k + 1) % n);
      this.i.push(a, a + n, b, b, a + n, b + n);
    }
    return this;
  }
  /** Box standing on y, turned by `ry`. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) {
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]];
    for (const f of F) {
      const u = f[1] ? [1, 0, 0] : [0, 1, 0], v = [f[1]! * u[2]! - f[2]! * u[1]!, f[2]! * u[0]! - f[0]! * u[2]!, f[0]! * u[1]! - f[1]! * u[0]!];
      const R = (a: number, b: number, c: number): C3 => [a * cs + c * sn, b, -a * sn + c * cs];
      const N = R(f[0]!, f[1]!, f[2]!);
      let o = 0;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q = [0, 1, 2].map((k) => (f[k]! + u[k]! * s! + v[k]! * t!) * 0.5);
        const p = R(q[0]! * w, q[1]! * h, q[2]! * d);
        o = this.vert(x + p[0], y + h / 2 + p[1], z + p[2], N[0], N[1], N[2], q[1]! < 0 ? 0.8 : 1);
      }
      this.i.push(o - 3, o - 2, o - 1, o - 3, o - 1, o);
    }
    return this;
  }
  /** Rod from a to b. */
  rod(a: C3, b: C3, r0: number, r1 = r0, n = 5) {
    if (low) { if (r0 < 0.007) return this; n = Math.min(n, 4); }
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new THREE.Vector3(Math.abs(d.y) < 0.9 ? 0 : 1, Math.abs(d.y) < 0.9 ? 1 : 0, 0).cross(d).normalize(), v = d.clone().cross(u);
    const base = this.v.length / TV;
    for (let e = 0; e < 2; e++) for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t), r = e ? r1 : r0, p = e ? b : a;
      const nx = u.x * cs + v.x * sn, ny = u.y * cs + v.y * sn, nz = u.z * cs + v.z * sn;
      this.vert(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz);
    }
    for (let k = 0; k < n; k++) { const p = base + k, q = base + ((k + 1) % n); this.i.push(p, q, p + n, q, q + n, p + n); }
    return this;
  }
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, n = 7, lump = 0.25) {
    if (low && rx < 0.03) return this;
    return this.lathe(x, y, z, (n < 7 ? [[0.8, -0.2], [1, 0.4], [0, 1]] : [[0.6, -0.3], [1, 0.2], [0.75, 0.75], [0, 1]]).map(([a, b]) => [a! * rx, b! * ry]), n, 1, rz / rx, lump);
  }

  /** Show a picture on the vertices that follow. */
  tex(n: string, r = 0.5, tint = 0xffffff) { this.use(tint, r); this.p = pics?.[n] ?? null; if (!this.p) this.use(FALLBACK[n.length % FALLBACK.length]!, r); return this; }
  uv(u: number, v: number) {
    if (!this.p) return;
    const R = this.p.r, o = this.v.length - 2;
    this.v[o] = R[0] + (R[2] - R[0]) * u; this.v[o + 1] = R[1] + (R[3] - R[1]) * v;
  }
  relief(u: number, v: number) {
    const h = this.p?.h; if (!h) return 0.5;
    const nx = h[0]!, ny = h[1]!, x = Math.min(nx - 1e-4, Math.max(0, u * nx)), y = Math.min(ny - 1e-4, Math.max(0, v * ny)), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const at = (a: number, b: number) => h[2 + b * (nx + 1) + a]! / 99;
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  }
  /** Round serving seen from above, heaped by `dome`. */
  serving(n: string, x: number, y: number, z: number, r: number, dome: number, amp = 0.015, sx = 1, crop = 0.97) {
    this.tex(n, 0.45);
    const rings = low ? 1 : 4, seg = low ? 8 : 16, rot = rnd() * 6.3, k = this.v.length / TV;
    const U = (t: number, a: number) => 0.5 + Math.cos(a + rot) * t * 0.5 * crop, V = (t: number, a: number) => 0.5 + Math.sin(a + rot) * t * 0.5 * crop;
    const H = (t: number, a: number) => (t >= 1 ? 0 : dome * (1 - t * t) + amp * (this.relief(U(t, a), V(t, a)) - 0.4) * (1 - t * 0.6));
    const put = (t: number, a: number) => {
      const cs = Math.cos(a), sn = Math.sin(a), sl = (H(Math.min(1, t + 0.1), a) - H(Math.max(0, t - 0.1), a)) / (0.2 * r) * 0.5;
      this.vert(x + cs * r * t * sx, y + H(t, a), z - sn * r * t, -cs * sl, 1, sn * sl); this.uv(U(t, a), V(t, a));
    };
    put(0, 0);
    for (let j = 1; j <= rings; j++) for (let i = 0; i < seg; i++) put(j / rings, (i / seg) * Math.PI * 2);
    for (let i = 0; i < seg; i++) {
      const q = (i + 1) % seg; this.i.push(k, k + 1 + i, k + 1 + q);
      for (let j = 1; j < rings; j++) { const a = k + 1 + (j - 1) * seg, c = a + seg; this.i.push(a + i, c + i, c + q, a + i, c + q, a + q); }
    }
    return this;
  }
  /** Lathe wrapped in a picture, mirrored so the seam closes. */
  clad(n: string, x: number, y: number, z: number, prof: number[][], seg = 12, tint = 0xffffff) {
    this.tex(n, 0.7, tint);
    if (low) seg = 6;
    const k = this.v.length / TV, m = prof.length, y0 = prof[0]![1]!, y1 = prof[m - 1]![1]!;
    for (let j = 0; j < m; j++) {
      const a = prof[Math.max(0, j - 1)]!, b = prof[Math.min(m - 1, j + 1)]!, dr = b[0]! - a[0]!, dy = b[1]! - a[1]!;
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t), r = prof[j]![0]!;
        this.vert(x + cs * r, y + prof[j]![1]!, z + sn * r, cs * dy, -dr, sn * dy, j === 0 ? 0.75 : 1);
        this.uv(1 - Math.abs((i / seg) * 2 - 1), (prof[j]![1]! - y0) / (y1 - y0 || 1));
      }
    }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < seg; i++) { const a = k + j * (seg + 1) + i, b = a + 1; this.i.push(a, a + seg + 1, b, b, a + seg + 1, b + seg + 1); }
    return this;
  }
  /** Soft bag in a picture: rounded, creased and narrowing toward its mouth. */
  pouch(n: string, x: number, y: number, z: number, rx: number, h: number, rz: number, pinch: number, sq = 2.4) {
    this.tex(n, 0.8);
    const seg = low ? 6 : 10, rows = low ? 2 : 4, k = this.v.length / TV, seed = rnd() * 9;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, rad = j === rows ? 0.12 : j === 0 ? 0.72 : 1 - pinch * Math.max(0, t - 0.3) ** 1.5 * 1.8;
      for (let i = 0; i <= seg; i++) {
        const a = ((i % seg) / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
        const e = 1 / (Math.abs(c) ** sq + Math.abs(s) ** sq) ** (1 / sq);
        const q = Math.max(0.1, rad) * e * (1 + 0.09 * Math.sin(a * 3 + seed + t * 4) + 0.05 * Math.sin(a * 5 - seed + t * 7));
        this.vert(x + c * q * rx, y + h * t, z + s * q * rz, c, j === rows ? 1 : 0.3, s, 0.7 + 0.3 * Math.min(1, t * 2));
        this.uv(1 - Math.abs((i / seg) * 2 - 1), t);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const q = k + j * (seg + 1) + i; this.i.push(q, q + 1, q + seg + 2, q, q + seg + 2, q + seg + 1); }
    const top = k + rows * (seg + 1);
    for (let i = 1; i < seg - 1; i++) this.i.push(top, top + i, top + i + 1);
    return this;
  }
  /** Closed body lofted through the outline of a picture. */
  body(n: string, x: number, y: number, z: number, h: number, thick = 0.7) {
    this.tex(n, 0.85);
    const p = this.p, S = p?.s;
    if (!p || !S) return this.pouch(n, x, y, z, h * 0.35, h, h * 0.22, 0.4);
    const seg = low ? 6 : 10, step = low ? 3 : 1, rows = S.length / 2 - 1, w = h * (p.a ?? 0.7), k = this.v.length / TV;
    let m = 0;
    for (let q = 0; q <= Math.ceil(rows / step); q++, m++) {
      const j = Math.min(rows, q * step), t = j / rows, l = S[j * 2]!, r = S[j * 2 + 1]!, c = (l + r) / 2, hw = Math.max(0.01, (r - l) / 2) * (j === 0 || j === rows ? 0.85 : 1);
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        this.vert(x + (c - 0.5 + ca * hw) * w, y + t * h, z + sa * hw * w * thick, ca, 0.2, sa / thick, 0.75 + 0.25 * t);
        this.uv(c + ca * hw * 0.9, t);
      }
    }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < seg; i++) { const a = k + j * seg + i, c = k + j * seg + ((i + 1) % seg); this.i.push(a, a + seg, c + seg, a, c + seg, c); }
    const top = k + (m - 1) * seg;
    for (let i = 1; i < seg - 1; i++) this.i.push(top, top + i + 1, top + i);
    return this;
  }
  done(): Tpl { return { v: new Float32Array(this.v), i: new Uint16Array(this.i) }; }
}

const WHITE = 0xd6d3ca, STEEL = 0xa4a6a8, CLAY = 0x4a3226, CANE = 0xb08a58;
const DRINKS = [0x8a5a34, 0x5a2e18, 0xc8a050, 0xc8842a, 0x3a1a10, 0xa8b890, 0xb8a080];
const TRAYS = [0x7a2e24, 0x2f5a40, 0x8a6a2a, 0x2e4a6a];

function plate(k: Kit, n: string, x: number, y: number, z: number, r: number, sx = 1) {
  k.use(WHITE, 0.3).lathe(x, y, z, [[r * 0.62, 0], [r, r * 0.17]], 14, sx);
  k.serving(n, x, y + r * 0.16, z, r * 0.99, r * 0.22, r * 0.2, sx);
}
/** Heaped food on a plain platter. */
function platter(k: Kit, n: string, x: number, y: number, z: number, r: number, sx = 1, c = WHITE) {
  k.use(c, 0.3).lathe(x, y, z, [[r * 0.62, 0], [r, 0.026], [r * 0.97, 0.03], [r * 0.78, 0.014]], 14, sx);
  k.serving(n, x, y + 0.014, z, r * 0.84, r * 0.22, r * 0.25, sx, 0.95);
}
function bowl(k: Kit, n: string, x: number, y: number, z: number, r: number, c = WHITE, mound = 0.004) {
  const h = r * 0.62;
  k.use(c, 0.3).lathe(x, y, z, [[r * 0.48, 0], [r * 0.84, h * 0.5], [r, h]], 14);
  k.serving(n, x, y + h, z, r * 0.99, mound, 0.012);
}
function cup(k: Kit, x: number, y: number, z: number, c: number, straw = true, s = 1) {
  k.use(c, 0.15).lathe(x, y, z, [[0.03 * s, 0], [0.038 * s, 0.11 * s]], 10);
  k.use(0xb4b8b8, 0.1).lathe(x, y, z, [[0.038 * s, 0.11 * s], [0.04 * s, 0.135 * s], [0.036 * s, 0.135 * s], [0.035 * s, 0.11 * s]], 10);
  k.use(c, 0.1).lathe(x, y, z, [[0.036 * s, 0.112 * s], [0, 0.112 * s]], 10);
  if (straw) k.use(0xd8d0c0, 0.4).rod([x, y + 0.1 * s, z], [x + 0.03, y + 0.2 * s, z], 0.004);
}
function bottle(k: Kit, x: number, y: number, z: number, c = 0x24401e, label = 0xc8c0a8, s = 1) {
  s *= 0.85; const P = (a: number[][]) => a.map(([r, h]) => [r! * s, h! * s]);
  k.use(c, 0.15).lathe(x, y, z, P([[0.038, 0], [0.038, 0.17], [0.016, 0.23], [0.015, 0.28], [0, 0.285]]), 10);
  k.use(label, 0.6).lathe(x, y, z, P([[0.0395, 0.05], [0.0395, 0.13]]), 10);
}
function tray(k: Kit, x: number, y: number, z: number, c: number, w = 0.42, d = 0.3) {
  k.use(c, 0.45).box(x, y, z, w, 0.012, d);
  if (!low) for (const s of [-1, 1]) { k.box(x, y, z + (s * d) / 2, w, 0.028, 0.012); k.box(x + (s * w) / 2, y, z, 0.012, 0.028, d); }
}
function ladle(k: Kit, x: number, y: number, z: number, a: number) { k.use(STEEL, 0.3).rod([x, y, z], [x + Math.cos(a) * 0.14, y + 0.12, z + Math.sin(a) * 0.14], 0.007); }
function steamer(k: Kit, x: number, y: number, z: number, r: number, n: number) {
  const h = 0.065 * n;
  for (let i = 0; i < n; i++) { k.clad('steamer', x, y + i * 0.065, z, [[r, 0], [r, 0.06]], 14); k.use(0x7a5a34, 0.8).lathe(x, y + i * 0.065, z, [[r * 1.03, 0.05], [r * 1.03, 0.066]], 14); }
  k.use(CANE, 0.8).lathe(x, y, z, [[r, h], [r * 0.93, h], [r * 0.93, h - 0.02]], 14);
  k.serving('d_xiaoLongBao', x, y + h - 0.012, z, r * 0.95, 0.025, 0.02, 1, 0.9);
}
function claypot(k: Kit, n: string, x: number, z: number, r: number) {
  k.use(0x6a4a30, 0.8).lathe(x, 0, z, [[r * 0.9, 0], [r * 0.9, 0.02], [0, 0.02]], 10);
  k.use(CLAY, 0.5).lathe(x, 0.02, z, [[r * 0.6, 0], [r * 1.05, 0.05], [r, 0.11]], 14);
  for (const s of [-1, 1]) k.box(x + s * r * 1.1, 0.1, z, 0.04, 0.02, 0.06);
  k.serving(n, x, 0.128, z, r, 0.025, 0.02);
  ladle(k, x + 0.03, 0.14, z, 0.6);
}
function teapot(k: Kit, x: number, z: number, c = 0x7a3a24) {
  k.use(c, 0.3).lathe(x, 0, z, [[0.05, 0], [0.08, 0.05], [0.07, 0.1], [0.04, 0.12], [0.01, 0.13], [0.012, 0.145], [0, 0.15]], 12);
  k.rod([x + 0.06, 0.05, z], [x + 0.13, 0.11, z], 0.018, 0.008).rod([x - 0.07, 0.1, z], [x - 0.12, 0.08, z], 0.008).rod([x - 0.12, 0.08, z], [x - 0.07, 0.03, z], 0.008);
}
function caddy(k: Kit, x: number, z: number) {
  k.use(0x6a4a30, 0.7).box(x, 0, z, 0.16, 0.05, 0.09);
  k.use(STEEL, 0.3).lathe(x - 0.04, 0.03, z, [[0.03, 0], [0.03, 0.1], [0, 0.09]], 8);
  for (let i = 0; i < 7; i++) k.use(i % 2 ? 0x2a2420 : 0xb89a68, 0.5).rod([x - 0.04 + (rnd() - 0.5) * 0.02, 0.1, z + (rnd() - 0.5) * 0.02], [x - 0.04 + (rnd() - 0.5) * 0.07, 0.25, z + (rnd() - 0.5) * 0.07], 0.0045, 0.0045, 3);
  k.use(0x9a2a18, 0.3).lathe(x + 0.03, 0.03, z - 0.015, [[0.022, 0], [0.022, 0.1], [0.008, 0.13], [0, 0.15]], 7);
  k.use(0x2a1a10, 0.3).lathe(x + 0.05, 0.03, z + 0.025, [[0.02, 0], [0.02, 0.09], [0.008, 0.12], [0, 0.13]], 7);
}

const make: Record<string, (k: Kit) => void> = {};
const any = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;

// Hand-held.
for (let i = 0; i < 3; i++) make['tray' + i] = (k) => {
  tray(k, 0, 0, 0, TRAYS[i]!); plate(k, 'd_' + OWN[i * 3], -0.08, 0.012, 0, 0.11); bowl(k, 'd_' + BOWLS[i + 2], 0.11, 0.012, -0.05, 0.075); cup(k, 0.12, 0.012, 0.08, DRINKS[i * 2]!);
};
for (let i = 0; i < 3; i++) make['dish' + i] = (k) => plate(k, 'd_' + PLATES[i], 0, 0, 0, 0.14);
make.rtray = (k) => { k.use(0x2a2624, 0.4).lathe(0, 0, 0, [[0.17, 0], [0.18, 0.02], [0, 0.012]], 14); cup(k, -0.07, 0.012, 0.04, 0xb08030, false, 0.95); cup(k, 0.06, 0.012, 0.06, 0x9a9a70, true, 0.95); cup(k, 0, 0.012, -0.07, 0x6a4028, false, 0.95); };
make.stack = (k) => { k.clad('rims', 0, 0, 0, [[0.1, 0], [0.12, 0.16]], 12); k.use(0xc8c4b8, 0.3).lathe(0, 0, 0, [[0.12, 0.16], [0.1, 0.14], [0, 0.135]], 12); };

for (let i = 0; i < 4; i++) make['cup' + i] = (k) => cup(k, 0, 0, 0, DRINKS[i * 2 % 7]!, i % 2 === 0);
make.sweet = (k) => bowl(k, 'd_' + any(SWEETS), 0, 0, 0, 0.075, WHITE, 0.04);

make.bag = (k) => { k.pouch('carriersRed', 0, 0, 0, 0.14, 0.32, 0.1, 0.9); for (const s of [-1, 1]) k.use(0xa83a30, 0.5).rod([s * 0.05, 0.28, 0], [0, 0.42, 0], 0.012); };
/** Crockery left after a meal. */
function scraps(k: Kit, x: number, y: number, z: number, r: number) {
  k.use(WHITE, 0.3).lathe(x, y, z, [[r * 0.62, 0], [r, 0.022], [r * 0.7, 0.008], [0, 0.008]], 12);
  k.use(0x8a5a30, 0.3).lathe(x + r * 0.1, y + 0.01, z, [[r * 0.5, 0], [0, 0.004]], 7, 1, 0.7, 0.5);
  if (!low) for (let i = 0; i < 4; i++) k.use(i % 2 ? 0x6a7a30 : 0xc8b088, 0.6).blob(x + (rnd() - 0.5) * r, y + 0.012, z + (rnd() - 0.5) * r, 0.012, 0.008, 0.012, 5);
}
function empty(k: Kit, x: number, y: number, z: number, r: number) { k.use(WHITE, 0.3).lathe(x, y, z, [[r * 0.48, 0], [r, r * 0.62], [r * 0.92, r * 0.62], [r * 0.5, 0.012], [0, 0.012]], 12); }
make.used = (k) => { tray(k, 0, 0, 0, TRAYS[3]!); scraps(k, -0.08, 0.012, 0, 0.11); empty(k, 0.11, 0.012, -0.05, 0.07); cup(k, 0.12, 0.012, 0.08, 0xa8a8a0, true); };

// Centrepieces for a shared table, each one thing.
make.clay1 = (k) => claypot(k, 'd_fishHead', 0, 0, 0.13);
make.pot1 = (k) => {
  k.use(0x2a2a2c, 0.5).lathe(0, 0, 0, [[0.12, 0], [0.12, 0.05], [0, 0.05]], 12);
  k.clad('stock', 0, 0.05, 0, [[0.13, 0], [0.15, 0.1]], 14);
  k.serving('d_mala', 0, 0.148, 0, 0.145, 0, 0.01);
  k.use(STEEL, 0.3).lathe(0, 0.14, 0, [[0.045, 0], [0.025, 0.12], [0.02, 0.13], [0, 0.1]], 10);
  ladle(k, 0.08, 0.15, 0, 0.3);
};
make.steamer0 = (k) => steamer(k, 0, 0, 0, 0.1, 1);
make.steamer1 = (k) => steamer(k, 0, 0, 0, 0.11, 2);
make.steamer2 = (k) => steamer(k, 0, 0, 0, 0.11, 3);
make.satay1 = (k) => {
  platter(k, 't_satay', 0, 0, 0, 0.13, 1.3, 0xcfc4ae);
  for (let i = 0; i < 8; i++) { const z = (i - 3.5) * 0.026; k.use(0xc8b088, 0.7).rod([-0.1, 0.05, z], [-0.24 + rnd() * 0.03, 0.04, z * 1.4], 0.003, 0.003, 3); }
};
make.snacks1 = (k) => platter(k, 't_kueh', 0, 0, 0, 0.13);
make.bucket = (k) => {
  k.use(STEEL, 0.25).lathe(0, 0, 0, [[0.09, 0], [0.12, 0.2], [0.11, 0.2], [0.1, 0.17]], 12);
  k.use(0xc8d0d4, 0.2).blob(0, 0.17, 0, 0.1, 0.02, 0.1, 8, 0.4);
  bottle(k, 0.04, 0.1, 0.02); bottle(k, -0.04, 0.09, -0.02, 0x4a2a14);
};
make.caddy = (k) => caddy(k, 0, 0);
make.pot = (k) => teapot(k, 0, 0, 0xc8c4b8);

// Things on the floor beside a diner.
make.pack = (k) => k.body('pack', 0, 0, 0, 0.44, 0.6);
make.tote = (k) => { k.pouch('tote', 0, 0, 0, 0.17, 0.36, 0.08, 0.1, 4); for (const s of [-1, 1]) k.use(0x8a7c64, 0.9).rod([-0.08, 0.33, s * 0.04], [0, 0.48, s * 0.03], 0.009).rod([0.08, 0.33, s * 0.04], [0, 0.48, s * 0.03], 0.009); };
make.shopper = (k) => { k.pouch('carriers', 0, 0, 0, 0.17, 0.42, 0.13, 0.8); k.pouch('carriersRed', 0.2, 0, 0.12, 0.13, 0.32, 0.11, 0.9); };
make.trolley = (k) => {
  k.pouch('trolley', 0, 0.1, 0, 0.18, 0.52, 0.13, 0.1, 4);
  for (const s of [-1, 1]) { k.use(0x8a8a8a, 0.4).rod([s * 0.14, 0.08, 0.14], [s * 0.14, 0.92, 0.16], 0.01); k.use(0x1e1e20, 0.8).rod([s * 0.18, 0.09, 0.1], [s * 0.21, 0.09, 0.1], 0.09, 0.09, 10); }
  k.use(0x2a2a2c, 0.6).rod([-0.14, 0.92, 0.16], [0.14, 0.92, 0.16], 0.014);
};
// Bib apron: the bib rides on the chest joint with straps crossing the back; the skirt hangs from the hips with a tie behind.
const APRON_C = [0x2e3440, 0x6e2a26, 0x3e4a3a];
/** A curved panel around the trunk. Rows of [y, half width, depth]; `span` in radians either side of the front. */
function panel(k: Kit, c: number, R: number[][], span: number, back = 1) {
  const n = low ? 6 : 10;
  for (const side of [1, -1]) {
    k.use(c, 0.9);
    const base = k.v.length / TV;
    R.forEach(([y, w, d, sp], j) => {
      for (let i = 0; i <= n; i++) {
        const u = (i / n) * 2 - 1, a = u * (sp ?? span), cs = Math.cos(a), sn = Math.sin(a), fold = 0.006 * Math.sin(i * 2.3) * (j / R.length);
        k.vert(sn * (w! + fold), y!, -cs * (d! + fold) * back, sn * side, 0.1, -cs * side * back, (0.86 + 0.14 * Math.sin(i * 2.3)) * (1 - 0.15 * (j / R.length)));
      }
    });
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i, b = a + n + 1; if (side * back > 0) k.i.push(a, a + 1, b, a + 1, b + 1, b); else k.i.push(a, b, a + 1, a + 1, b, b + 1); }
  }
}
APRON_C.forEach((c, i) => {
  const sfx = i ? String(i + 1) : '';
  make['apron' + sfx] = (k) => {
    panel(k, c, [[0.17, 0.17, 0.15, 0.6], [0.06, 0.18, 0.17, 0.75], [-0.08, 0.185, 0.165, 1.3], [-0.24, 0.19, 0.165, 1.5]], 1);
    k.use(c, 0.9);
    for (const s of [-1, 1]) { k.rod([s * 0.09, 0.17, -0.12], [s * 0.07, 0.27, 0.0], 0.014).rod([s * 0.07, 0.27, 0.0], [s * 0.08, 0.2, 0.12], 0.014).rod([s * 0.08, 0.2, 0.12], [-s * 0.12, -0.16, 0.14], 0.014); }
  };
  make['skirt' + sfx] = (k) => {
    panel(k, c, [[0.1, 0.195, 0.165], [-0.1, 0.215, 0.175], [-0.36, 0.225, 0.2]], 1.55);
    panel(k, c, [[0.1, 0.195, 0.16], [0.07, 0.2, 0.165]], 1.6, -1);
    k.use(c, 0.9).rod([0, 0.08, 0.165], [0.04, -0.12, 0.19], 0.012).rod([0, 0.08, 0.165], [-0.05, -0.1, 0.19], 0.012);
  };
  // A narrower cut for the slimmer fitted bodies, open at the sides.
  make['bib' + sfx] = (k) => {
    panel(k, c, [[0.15, 0.15, 0.135, 0.55], [0.05, 0.16, 0.15, 0.65], [-0.08, 0.17, 0.15, 0.95], [-0.24, 0.175, 0.15, 1.05]], 1);
    k.use(c, 0.9);
    for (const s of [-1, 1]) k.rod([s * 0.075, 0.15, -0.11], [s * 0.065, 0.24, -0.01], 0.011);
  };
  make['waist' + sfx] = (k) => {
    panel(k, c, [[0.08, 0.18, 0.155], [-0.1, 0.195, 0.165], [-0.34, 0.205, 0.18]], 1.2);
    panel(k, c, [[0.08, 0.175, 0.14], [0.055, 0.18, 0.145]], 1.6, -1);
    k.use(c, 0.9).rod([0, 0.07, 0.145], [0.04, -0.1, 0.17], 0.01).rod([0, 0.07, 0.145], [-0.05, -0.08, 0.17], 0.01);
  };
});

const cache = new Map<string, Tpl>();
export const hasProp = (name: string) => name in make;
export function usePics(p: Pics | null) { pics = p; cache.clear(); lib = null; }
export const tpl = (name: string, far = false): Tpl => {
  const key = far ? name + '~' : name;
  let t = cache.get(key);
  if (!t) {
    low = far; rs = 7; for (let i = 0; i < name.length; i++) rs = (rs * 31 + name.charCodeAt(i)) % 2147483647;
    const k = new Kit(); make[name]!(k); low = false; cache.set(key, (t = k.done()));
  }
  return t;
};

/** Floats per instance: three rows of the transform, then first index, triangles, zone. */
const IA = 16, CLASSES = [96, 240, 512];

/** Every template in two textures, so that moving props rewrite only their transforms. */
interface Lib { verts: THREE.DataTexture; index: THREE.DataTexture; at: Map<string, [number, number]> }
let lib: Lib | null = null;
function tex(data: Float32Array, per: 1 | 4) {
  const rows = Math.ceil(data.length / (1024 * per)), full = new Float32Array(rows * 1024 * per);
  full.set(data);
  const t = new THREE.DataTexture(full, 1024, rows, per === 4 ? THREE.RGBAFormat : THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
function library(): Lib {
  if (lib) return lib;
  const all: [string, Tpl][] = [];
  for (const n of Object.keys(make)) all.push([n, tpl(n)], [n + '~', tpl(n, true)]);
  const nv = all.reduce((s, [, t]) => s + t.v.length / TV, 0), ni = all.reduce((s, [, t]) => s + t.i.length, 0);
  const V = new Float32Array(nv * 16), I = new Float32Array(ni), at = new Map<string, [number, number]>();
  let v = 0, i = 0;
  for (const [n, t] of all) {
    at.set(n, [i, t.i.length / 3]);
    for (let k = 0; k < t.i.length; k++) I[i + k] = v + t.i[k]!;
    i += t.i.length;
    for (let s = 0; s < t.v.length; s += TV, v++) V.set(t.v.subarray(s, s + TV), v * 16);
  }
  return (lib = { verts: tex(V, 4), index: tex(I, 1), at });
}

export interface PropLight { tTune: THREE.IUniform<THREE.Vector4>; dLook: THREE.IUniform<THREE.Vector4>; dgTex: THREE.IUniform<THREE.Texture>; dgVerts: THREE.IUniform<THREE.Texture>; dgIndex: THREE.IUniform<THREE.Texture> }

const VERT = /* glsl */ `
attribute vec4 dgM0; attribute vec4 dgM1; attribute vec4 dgM2; attribute vec4 dgI;
uniform highp sampler2D dgVerts; uniform highp sampler2D dgIndex;
uniform vec4 uZoneA[16]; uniform vec4 uZoneB[16];
vec3 gP; vec3 gN;
vec4 dgV(int i) { return texelFetch(dgVerts, ivec2(i & 1023, i >> 10), 0); }
`;
const FETCH = /* glsl */ `
int dgId = min(gl_VertexID, int(dgI.y) * 3 - 1) + int(dgI.x);
int dgAt = int(texelFetch(dgIndex, ivec2(dgId & 1023, dgId >> 10), 0).r) * 4;
vec4 dg0 = dgV(dgAt), dg1 = dgV(dgAt + 1), dg2 = dgV(dgAt + 2), dg3 = dgV(dgAt + 3);
vec4 dgL = vec4(dg0.xyz, 1.0);
vec3 dgLn = vec3(dg0.w, dg1.xy);
gP = vec3(dot(dgM0, dgL), dot(dgM1, dgL), dot(dgM2, dgL));
gN = normalize(vec3(dot(dgM0.xyz, dgLn), dot(dgM1.xyz, dgLn), dot(dgM2.xyz, dgLn)));
objectNormal = gN;
`;

export function propMaterial(U: Record<string, THREE.IUniform>, L: PropLight) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 });
  m.name = 'dinegroup-props';
  const VARY = 'varying vec4 vT1; varying vec4 vT2; varying vec4 vT3; varying vec4 vDgC; varying vec4 vDgN; varying vec2 vDgU;';
  extendMaterial(m, {
    id: 'dinegroup-props-v3', uniforms: { uZoneA: U.uZoneA!, uZoneB: U.uZoneB!, ...L },
    apply(s) {
      let v = inject(s.vertexShader, 'common', VARY + VERT);
      v = inject(v, 'beginnormal_vertex', FETCH);
      s.vertexShader = inject(v, 'begin_vertex', `transformed = gP; int zi = int(dgI.z + 0.5);
vec2 dgE = normalize(cameraPosition.xz - gP.xz + vec2(1e-4));
vDgC = vec4(dg1.zw, dg2.xy); vDgU = vec2(dg2.w, dg3.x); vDgN = vec4(gN, dg2.z);
vT1 = vec4(dgE.y, dgE.x, 1.0, zi == 0 ? 0.75 : uZoneB[zi].x); vT2 = uZoneA[zi]; vT3 = vec4(0.0, 1.0, 1.3, 0.0);`);
      let f = inject(s.fragmentShader, 'common', `${VARY} uniform sampler2D dgTex; uniform vec4 tTune; uniform vec4 dLook; vec3 tN; float tAO; float tSkin = 0.0;`);
      f = inject(f, 'map_fragment', `vec2 dgGx = dFdx(vDgU), dgGy = dFdy(vDgU);
vec3 dgA = vDgC.rgb;
if (vDgU.x >= 0.0) dgA *= textureGrad(dgTex, vDgU, dgGx, dgGy).rgb;
diffuseColor.rgb = dgA; tN = normalize(vDgN.xyz); tAO = vDgN.w;`);
      f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = vDgC.a;');
      f = inject(f, 'normal_fragment_maps', FNORMAL);
      f = inject(f, 'lights_fragment_begin', FLIGHT, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', FPOST);
    },
  });
  return extendMaterial(m, { id: 'dinegroup-props-grade', order: 1100, apply(s) {
    s.fragmentShader = inject(s.fragmentShader, 'opaque_fragment', `{
vec3 o = outgoingLight * tTune.x / dLook.w;
float k = 0.45 + 0.8 * clamp(dot(tN, normalize(vec3(vT1.x * 0.5 + vT1.y * 0.35, 0.85, -vT1.y * 0.5 + vT1.x * 0.35))) * 0.7 + 0.3, 0.0, 1.0);
o += diffuseColor.rgb * vec3(1.0, 0.84, 0.66) * dLook.z * k * tAO;
o = 0.18 * pow(max(o, vec3(0.0)) / 0.18, vec3(dLook.x));
outgoingLight = max(mix(vec3(dot(o, vec3(0.2126, 0.7152, 0.0722))), o, dLook.y), 0.0) * dLook.w;
}`, 'before');
  } });
}

/** Props placed this frame, one draw per size class. */
export class Batch {
  readonly mesh = new THREE.Group();
  private parts: { geo: THREE.InstancedBufferGeometry; attr: THREE.InstancedInterleavedBuffer; d: Float32Array; mesh: THREE.Mesh; n: number }[];
  private lib: Lib;
  triangles = 0; draws = 0;
  constructor(mat: THREE.Material, L: PropLight, readonly cap: number) {
    this.lib = library();
    L.dgVerts.value = this.lib.verts; L.dgIndex.value = this.lib.index;
    this.mesh.name = 'dinegroup-props'; this.mesh.matrixAutoUpdate = false; this.mesh.userData.perfLayer = 'crowds';
    this.parts = CLASSES.map((tris) => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(tris * 9), 3));
      geo.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: tris * 3 }, (_, i) => i), 1));
      const d = new Float32Array(cap * IA), attr = new THREE.InstancedInterleavedBuffer(d, IA, 1).setUsage(THREE.DynamicDrawUsage);
      ['dgM0', 'dgM1', 'dgM2', 'dgI'].forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(attr, 4, i * 4)));
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'dinegroup-props-' + tris; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.visible = false;
      mesh.userData.perfLayer = 'crowds'; mesh.userData.bake = { exclude: true }; mesh.userData.noReflection = true;
      this.mesh.add(mesh);
      return { geo, attr, d, mesh, n: 0 };
    });
  }
  begin() { for (const p of this.parts) p.n = 0; this.triangles = 0; }
  add(name: string, M: THREE.Matrix4, zone: number, far = false) {
    const t = this.lib.at.get(far ? name + '~' : name);
    if (!t) return;
    let c = 0;
    while (c < CLASSES.length - 1 && t[1] > CLASSES[c]!) c++;
    const p = this.parts[c]!;
    if (p.n >= this.cap) return;
    const e = M.elements, D = p.d, o = p.n++ * IA;
    for (let r = 0; r < 3; r++) { D[o + r * 4] = e[r]!; D[o + r * 4 + 1] = e[r + 4]!; D[o + r * 4 + 2] = e[r + 8]!; D[o + r * 4 + 3] = e[r + 12]!; }
    D[o + 12] = t[0]; D[o + 13] = Math.min(t[1], CLASSES[c]!); D[o + 14] = zone;
    this.triangles += t[1];
  }
  end() {
    this.draws = 0;
    for (const p of this.parts) {
      p.geo.instanceCount = p.n; p.mesh.visible = p.n > 0;
      if (p.n) { p.attr.clearUpdateRanges(); p.attr.addUpdateRange(0, p.n * IA); p.attr.needsUpdate = true; this.draws++; }
    }
  }
  dispose() { this.mesh.removeFromParent(); for (const p of this.parts) p.geo.dispose(); }
}
