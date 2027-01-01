// Modelling pen for the market stalls, with the light each stall bakes onto its own surfaces.
import type { CrowdSpot } from '../../../crowds/api';
import { G, M, Rng, S, STRIDE, Xf, cross, dot, mixHex, rgb, scaleHex, sub, type Rect, type V } from '../../../lookdev/stretch/dress/geo';

export { G, M, Rng, S, Xf, mixHex, scaleHex, type Rect, type V };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const sub2 = (r: Rect, u0: number, v0: number, u1: number, v1: number): Rect => [mix(r[0], r[2], u0), mix(r[1], r[3], v0), mix(r[0], r[2], u1), mix(r[1], r[3], v1)];

export interface Shade { pts: V[]; nrm: [number, number][]; hw: number; a: number; round?: boolean }
interface Lamp { p: V; c: V; k: number; r: number }
/** Width over height of the atlas. */
const ASPECT = 1;
export const WARM = 0xffd2a0, TUBE = 0xfff0dc;

export class Pen {
  g = new G();
  rng: Rng;
  people: CrowdSpot[] = [];
  shades: Shade[] = [];
  count: Record<string, number> = {};
  private lamps: Lamp[] = [];
  constructor(readonly rects: Record<string, Rect[]>, readonly hi: boolean, seed: number) { this.rng = new Rng(seed); this.g.q = hi ? 1 : 0.7; }

  img(group: string, i = 0): Rect { const r = this.rects[group]!; return r[((i % r.length) + r.length) % r.length]!; }
  n(group: string) { return this.rects[group]!.length; }
  aspect(r: Rect) { return ((r[2] - r[0]) * ASPECT) / (r[3] - r[1]); }
  /** Centre crop of a cell to an aspect. */
  crop(r: Rect, a: number, shift = 0.5): Rect {
    const b = this.aspect(r);
    if (b > a) { const w = a / b, u = (1 - w) * shift; return sub2(r, u, 0, u + w, 1); }
    const h = b / a, v = (1 - h) * shift; return sub2(r, 0, v, 1, v + h);
  }
  tally(k: string, n = 1) { this.count[k] = (this.count[k] ?? 0) + n; }

  /** Draw one object in frame `f`; lamps declared inside light only that object. */
  object(f: Xf, seed: number, fn: () => void, amb: V = [0.05, 0.045, 0.04]) {
    const g = this.g, v0 = g.b.n;
    this.rng = new Rng(seed); this.lamps = [];
    g.f = f; g.ao = 1; g.enc = 0; g.fill = [0, 0, 0]; g.recv = 1;
    fn();
    const a = g.b.a;
    for (let i = v0 * STRIDE; i < g.b.n * STRIDE; i += STRIDE) {
      const recv = a[i + 19]!;
      if (recv <= 0) continue;
      let r = amb[0], gg = amb[1], b = amb[2];
      const x = a[i]!, y = a[i + 1]!, z = a[i + 2]!, nx = a[i + 3]!, ny = a[i + 4]!, nz = a[i + 5]!;
      for (const l of this.lamps) {
        const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
        if (d2 >= r2) continue;
        const d = Math.sqrt(d2) + 1e-3, q = 1 - d2 / r2;
        const e = ((l.k * q * q) / (d2 + 0.6)) * Math.max(0, ((dx * nx + dy * ny + dz * nz) / d) * 0.7 + 0.3);
        r += l.c[0] * e; gg += l.c[1] * e; b += l.c[2] * e;
      }
      a[i + 16] = a[i + 16]! + r * recv; a[i + 17] = a[i + 17]! + gg * recv; a[i + 18] = a[i + 18]! + b * recv;
    }
    g.ao = 1; g.enc = 0; g.fill = [0, 0, 0]; g.recv = 1;
  }
  lamp(x: number, y: number, z: number, k: number, r: number, hex = WARM) { this.lamps.push({ p: this.g.f.p(x, y, z), c: rgb(hex), k, r }); }
  /** Even light added to what `fn` draws. */
  lit(k: number, fn: () => void, hex = WARM, recv = 1) {
    const g = this.g, c = rgb(hex), f0 = g.fill, r0 = g.recv;
    g.fill = [c[0] * k, c[1] * k, c[2] * k]; g.recv = recv; fn(); g.fill = f0; g.recv = r0;
  }
  person(x: number, z: number, yaw: number, pose = 'work', y = 0) {
    const p = this.g.f.p(x, y, z);
    this.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: this.g.f.heading(yaw), pose });
  }
  /** Contact shade under a footprint. */
  shade(x: number, z: number, w: number, d: number, a = 0.5) {
    const f = this.g.f, hw = w / 2 + 0.3, n: [number, number] = [f.z[0], f.z[2]];
    this.shades.push({ pts: [f.p(x - hw, 0, z), f.p(x - hw * 0.7, 0, z), f.p(x + hw * 0.7, 0, z), f.p(x + hw, 0, z)], nrm: [n, n, n, n], hw: d / 2 + 0.45, a });
  }
  blob(x: number, z: number, r: number, a = 0.4) {
    const p = this.g.f.p(x, 0, z);
    this.shades.push({ pts: [[p[0] - r, p[1], p[2]], p, [p[0] + r, p[1], p[2]]], nrm: [[0, 1], [0, 1], [0, 1]], hw: r, a, round: true });
  }

  /** Upright picture in local xy. */
  pic(r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, em = 0, hex = 0xffffff) {
    this.g.img(r, em, S.atlas, hex).panel(x0, y0, x1, y1, z);
  }
  /** Backlit picture. */
  box(r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, em = 0.3) { this.g.board(r, em).panel(x0, y0, x1, y1, z); }
  /** Cut-out card hanging from (x, y, z), `h` tall, seen from both sides. */
  card(r: Rect, x: number, y: number, z: number, h: number, yaw = 0, em = 0, hex = 0xffffff) {
    const g = this.g, w = (h * this.aspect(r)) / 2, c = Math.cos(yaw) * w, s = -Math.sin(yaw) * w;
    g.img(r, em, S.cut, hex);
    g.quad([x - c, y - h, z - s], [x + c, y - h, z + s], [x + c, y, z + s], [x - c, y, z - s]);
    g.quad([x + c, y - h, z + s], [x - c, y - h, z - s], [x - c, y, z - s], [x + c, y, z + s]);
  }
  /** Box clad with a picture. */
  clad(r: Rect, x: number, y: number, z: number, w: number, h: number, d: number, hex = 0xffffff) { this.g.img(r, 0, S.atlas, hex).box(x, y, z, w, h, d, 8, 0.7); }
  /** Cut-out standing on (x, y, z), `w` wide, leaning back by `lean` and seen from both sides. Returns its height. */
  stand(r: Rect, x: number, y: number, z: number, w: number, yaw = 0, lean = 0, hex = 0xffffff, h = w / this.aspect(r)) {
    const g = this.g, c = Math.cos(yaw), s = -Math.sin(yaw), hw = w / 2;
    const bx = -s * lean, bz = -c * lean;
    const A: V = [x - c * hw, y, z - s * hw], B: V = [x + c * hw, y, z + s * hw];
    const C: V = [B[0] + bx, y + h, B[2] + bz], D: V = [A[0] + bx, y + h, A[2] + bz];
    g.img(r, 0, S.cut, hex);
    g.quad(A, B, C, D, 0.8, 1);
    // The far side keeps the same silhouette.
    const f = g.f, uv = [r[2], r[1], r[0], r[1], r[0], r[3], r[2], r[3]];
    g.quadW(f.p(...B), f.p(...A), f.p(...D), f.p(...C), 0.8, 1, uv);
    return h;
  }
  /** Heap of goods seen from above. */
  heap(r: Rect, x: number, y: number, z: number, w: number, d: number, dome = 0.05) {
    const g = this.g, n = this.hi ? 4 : 2;
    g.img(r).grid(n, n, (u, v) => [x + (u - 0.5) * w, y + dome * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), z + (0.5 - v) * d]);
  }
  /** Round body wrapped with a picture. */
  drum(r: Rect, x: number, y: number, z: number, rad: number, h: number, top = 0x8a8a88, n = 10) {
    const g = this.g;
    g.img(r).lathe(x, y, z, [[rad, 0], [rad, h]], n);
    g.flat(top, 0.5).lathe(x, y + h, z, [[rad, 0], [0, 0.005]], n);
  }
}

export const wood = (g: G, hex: number) => g.m(M.timber, hex);
export const steel = (g: G, hex = 0x2e3032) => g.m(M.paint, hex, 0, 0.45);
export const inox = (g: G) => g.m(M['steel-brushed'], 0xb4b6b6, 0, 0.4);
export const cloth = (g: G, hex: number, em = 0) => g.m(S.cloth, hex, em);

/** Local quad turned to face `n`. */
export function face(g: G, a: V, b: V, c: V, d: V, n: V, ao0 = 1, ao1 = 1) {
  if (dot(cross(sub(b, a), sub(d, a)), n) >= 0) g.quad(a, b, c, d, ao0, ao1); else g.quad(b, a, d, c, ao0, ao1);
}
export function tri(g: G, a: V, b: V, c: V, n: V) { if (dot(cross(sub(b, a), sub(c, a)), n) >= 0) g.tri(a, b, c); else g.tri(a, c, b); }

/** Subdivided upright panel, so baked light varies across it. */
export function sheet(g: G, x0: number, y0: number, x1: number, y1: number, z: number, step = 0.8, ao0 = 1, ao1 = 1) {
  const nu = Math.max(1, Math.round((x1 - x0) / step)), nv = Math.max(1, Math.round((y1 - y0) / step)), r = g.rect, base = g.b.n;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, x = mix(x0, x1, u), y = mix(y0, y1, v);
    g.v(x, y, z, 0, 0, 1, r ? mix(r[0], r[2], u) : x, r ? mix(r[1], r[3], v) : y, mix(ao0, ao1, v));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; g.quadIdx(a, a + 1, a + nu + 2, a + nu + 1); }
}

/** Two-sided cloth surface; the underside takes `under` times the fill. */
export function canopy(g: G, nu: number, nv: number, fn: (u: number, v: number) => V, su: number, sv: number, under: V) {
  const f0 = g.fill, r0 = g.recv;
  g.grid(nu, nv, fn, su, sv);
  g.fill = under; g.recv = r0 * 0.5;
  g.grid(nu, nv, (u, v) => { const p = fn(u, 1 - v); return [p[0], p[1] - 0.01, p[2]]; }, su, sv);
  g.fill = f0; g.recv = r0;
}

/** Paper lantern hung with its top at y. */
export function lantern(P: Pen, x: number, y: number, z: number, r: number, hex = 0xd82a14, tall = false, em = 1.5, drop = 0.08) {
  r *= 0.72;
  const g = P.g, h = r * (tall ? 1.3 : 0.85), cap = r * 0.45, c = y - drop - h;
  if (drop > 0.02) g.flat(0x181818).bx(x - 0.008, c + h, z - 0.008, x + 0.008, y, z + 0.008, 12);
  const prof: [number, number][] = [[cap, -h], [r * 0.84, -h * 0.62], [r, 0], [r * 0.84, h * 0.62], [cap, h]];
  g.m(S.lantern, hex, em * 0.85, r > 0.3 ? 1 : 0).lathe(x, c, z, prof, P.hi ? 12 : 14, { unit: true });
  g.flat(0xb08a3a, 0.5, 0.15).lathe(x, c, z, [[cap * 1.08, h - 0.01], [cap * 1.08, h + 0.035]], 8);
  g.lathe(x, c, z, [[cap * 1.08, -h - 0.035], [cap * 1.08, -h + 0.01]], 8);
  g.m(S.cloth, mixHex(hex, 0xd8a030, 0.55), 0.2);
  const t = c - h - 0.03, L = r * 0.9, w = r * 0.12;
  g.quad2([x - w, t - L, z], [x + w, t - L, z], [x + w * 0.5, t, z], [x - w * 0.5, t, z]);
  g.quad2([x, t - L, z - w], [x, t - L, z + w], [x, t, z + w * 0.5], [x, t, z - w * 0.5]);
}

export function bulb(g: G, x: number, y: number, z: number, hex = 0xffc070, em = 4, r = 0.04) {
  g.m(S.bulb, hex, em);
  const a: V = [x + r, y, z], b: V = [x, y, z + r], c: V = [x - r, y, z], d: V = [x, y, z - r], t: V = [x, y + r, z], u: V = [x, y - r * 1.4, z];
  for (const [i, j] of [[a, d], [d, c], [c, b], [b, a]] as [V, V][]) { g.tri(i, j, t); g.tri(j, i, u); }
}
