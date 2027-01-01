// Modelling helpers for steelwork: trusses, scaffold, I-sections, rails and stairs.
import type { CrowdSpot } from '../../../crowds/api';
import { G, M, Rng, S, Xf, add, cross, len, lerp, norm, rgb, sub, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import type { Lamp } from '../../../lookdev/stretch/dress/site';
import type { Track } from '../../../../sim/track';

export const GALV = 0xb9bdc0, ALU = 0xd4d8dc, DARK = 0x2a2d31, CONC = 0x9a978f, LAMP = 0xfff3e6;

export const galv = (g: G, hex = GALV) => g.flat(hex, 0.42);
export const paint = (g: G, hex: number) => g.m(M.paint, hex);
export const conc = (g: G, hex = CONC) => g.m(M['concrete-board'], hex);

/** Cached centreline. Positive d is to the left. */
export class Line {
  private c = new Map<number, number[]>();
  constructor(readonly t: Track, readonly path = 0) {}
  private at(i: number) {
    let c = this.c.get(i);
    if (!c) {
      const P = this.path, a = this.t.pointAt(P, i, 0), b = this.t.pointAt(P, i, 1), q = this.t.sampleAt(P, i), n = this.t.sampleAt(P, i + 2.5);
      const k = Math.min(1, Math.max(0, (i - q.s) / Math.max(0.1, n.s - q.s)));
      c = [a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, q.halfWidth + (n.halfWidth - q.halfWidth) * k];
      this.c.set(i, c);
    }
    return c;
  }
  private mix(s: number, k: number) { const i = Math.floor(s), f = s - i; return this.at(i)[k] * (1 - f) + this.at(i + 1)[k] * f; }
  hw(s: number) { return this.mix(s, 6); }
  p(s: number, d: number, h = 0): V {
    const i = Math.floor(s), f = s - i, a = this.at(i), b = this.at(i + 1), m = (k: number) => a[k] + (b[k] - a[k]) * f;
    return [m(0) + m(3) * d, m(1) + m(4) * d + h, m(2) + m(5) * d];
  }
  out(s: number, side: number, e: number, h = 0): V { return this.p(s, side * (this.hw(s) + e), h); }
  /** Frame beside the road, +z toward it. */
  face(s: number, side: number, e: number, h = 0) { const a = this.out(s, side, e, h), b = this.out(s, side, e - 1, h); return Xf.facing(a, b[0] - a[0], b[2] - a[2]); }
  /** Frame across the road, +z toward oncoming drivers. */
  across(s: number, d = 0, h = 0) { const a = this.p(s, d, h), b = this.p(s - 1, d, h); return Xf.facing(a, b[0] - a[0], b[2] - a[2]); }
  /** Yaw in a `face` frame that turns toward oncoming drivers. */
  static up(side: number) { return side > 0 ? -1 : 1; }
}

/** Everything one stretch of infrastructure collects. */
export class Yard {
  g = new G();
  fence = new G();
  /** Ground taken, in each structure's frame. */
  plots: { f: Xf; x0: number; x1: number; z0: number; z1: number; keep?: boolean }[] = [];
  gain = 3;
  lamps: Lamp[] = [];
  people: CrowdSpot[] = [];
  /** Share of the usual light on spectators standing under cover. */
  shade = new Map<CrowdSpot, number>();
  glows: { p: V; size: number; k: number; c: V }[] = [];
  rng = new Rng(4711);
  constructor(readonly L: Line, readonly rects: Record<string, Rect>, readonly hi: boolean, readonly s0: number, readonly s1: number, readonly src: number) {}
  /** `keep` leaves the replanted trees around low seating that fits between their trunks. */
  plot(f: Xf, x0: number, x1: number, z0: number, z1: number, keep = false) { this.plots.push({ f, x0, x1, z0, z1, keep }); }
  img(k: string): Rect { return this.rects[k] ?? [0, 0, 0.01, 0.01]; }
  lamp(p: V, k: number, r: number, hex = LAMP, dir?: V) { this.lamps.push({ p, c: rgb(hex), k, r, dir }); }
  person(f: Xf, x: number, y: number, z: number, yaw: number, pose: string, style = 'spectator', seat?: number, shade?: number) {
    const p = f.p(x, y, z);
    const q: CrowdSpot = { pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, style, seatHeight: seat, pinned: style === 'staff' };
    this.people.push(q);
    if (shade !== undefined) this.shade.set(q, shade);
  }
  crew(f: Xf, x: number, y: number, z: number, yaw = 0) { this.person(f, x, y, z, yaw, 'work', 'staff'); }
  glow(p: V, size = 1.4, k = 0.3, hex = LAMP) { this.glows.push({ p, size, k, c: rgb(hex) }); }
  /** Floodlight head with its glare. */
  head(f: Xf, tilt = 0.6, w = 0.7, k = 7) { head(this.g, f, tilt, k, w); this.glow(f.p(0, -0.2, 0.3), 1.1 + w, 0.28); }
}

/** Thin member, cheap. */
export const rod = (g: G, a: V, b: V, r = 0.03) => g.tube([a, b], r, 3);

/** Four-chord box truss in local space, with end frames and splice collars. */
export function truss(g: G, a: V, b: V, w: number, h = w, o: { bay?: number; r?: number; faces?: number; collar?: number } = {}) {
  const d = norm(sub(b, a)), L = len(sub(b, a)), n = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), m = cross(d, n);
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(add([0, 0, 0], n, (i * w) / 2), m, (j * h) / 2));
  const r = o.r ?? Math.max(0.035, Math.min(w, h) * 0.085);
  const segs = Math.max(1, Math.ceil(L / 6));
  for (const c of C) g.tube(Array.from({ length: segs + 1 }, (_, i) => add(lerp(a, b, i / segs), c)), r, 5);
  const k = Math.max(1, Math.round(L / (o.bay ?? Math.max(w, h) * 1.1)));
  const P = (i: number, f: number) => add(lerp(a, b, i / k), C[f & 3]);
  const faces = o.faces ?? 4;
  for (let i = 0; i < k; i++) for (let f = 0; f < 4; f++) {
    if (faces < 4 && f % 2 === 0) continue;
    const fl = (i + f) % 2;
    rod(g, P(i, f + fl), P(i + 1, f + 1 - fl), r * 0.62);
  }
  const every = Math.max(1, Math.round((o.collar ?? 3) / (L / k)));
  for (let i = 0; i <= k; i++) if (i % every === 0 || i === k) for (let f = 0; f < 4; f++) rod(g, P(i, f), P(i, f + 1), r * 0.7);
}

/** Flat Warren girder between two chords; the chords may taper. */
export function girder(g: G, a0: V, a1: V, b0: V, b1: V, bays: number, chord: number, web: number) {
  g.bar(a0, a1, chord); g.bar(b0, b1, chord);
  for (let i = 0; i < bays; i++) {
    const t0 = i / bays, t1 = (i + 1) / bays, tm = (t0 + t1) / 2;
    g.bar(lerp(a0, a1, t0), lerp(b0, b1, tm), web); g.bar(lerp(b0, b1, tm), lerp(a0, a1, t1), web);
  }
  g.bar(a0, b0, web); g.bar(a1, b1, web);
}

/** Vertical I-section column. */
export function column(g: G, x: number, y0: number, y1: number, z: number, w = 0.4, d = 0.4) {
  const t = Math.max(0.03, w * 0.1);
  g.bx(x - w / 2, y0, z + d / 2 - t, x + w / 2, y1, z + d / 2, 12);
  g.bx(x - w / 2, y0, z - d / 2, x + w / 2, y1, z - d / 2 + t, 12);
  g.bx(x - t / 2, y0, z - d / 2 + t, x + t / 2, y1, z + d / 2 - t, 12 | 48, 0.7);
}

/** Tube-and-fitting scaffold block. */
export function scaffold(g: G, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, bay = 2.2, lift = 2, r = 0.035) {
  const nx = Math.max(1, Math.round((x1 - x0) / bay)), nz = Math.max(1, Math.round((z1 - z0) / bay)), ny = Math.max(1, Math.round((y1 - y0) / lift));
  const X = (i: number) => x0 + ((x1 - x0) * i) / nx, Z = (k: number) => z0 + ((z1 - z0) * k) / nz, Y = (j: number) => y0 + ((y1 - y0) * j) / ny;
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) g.tube([[X(i), y0, Z(k)], [X(i), y1, Z(k)]], r * 1.2, 4);
  for (let j = 0; j <= ny; j++) {
    const y = Math.max(y0 + 0.15, Y(j));
    for (let k = 0; k <= nz; k++) rod(g, [x0, y, Z(k)], [x1, y, Z(k)], r);
    for (let i = 0; i <= nx; i++) rod(g, [X(i), y, z0], [X(i), y, z1], r);
    if (j === ny) break;
    for (let i = 0; i < nx; i++) if ((i + j) % 2 === 0 || nx === 1) for (const k of [0, nz]) rod(g, [X(i + (j % 2)), y, Z(k)], [X(i + 1 - (j % 2)), Y(j + 1), Z(k)], r * 0.85);
    for (let k = 0; k < nz; k++) for (const i of [0, nx]) rod(g, [X(i), y, Z(k + (j % 2))], [X(i), Y(j + 1), Z(k + 1 - (j % 2))], r * 0.85);
  }
}

/** Guard rail with mid rail and toe board. */
export function rail(g: G, a: V, b: V, h = 1.1, toe = true) {
  const L = len(sub(b, a)), n = Math.max(1, Math.ceil(L / 2.2));
  for (let i = 0; i <= n; i++) { const p = lerp(a, b, i / n); rod(g, p, [p[0], p[1] + h, p[2]], 0.03); }
  rod(g, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.035);
  rod(g, [a[0], a[1] + h / 2, a[2]], [b[0], b[1] + h / 2, b[2]], 0.025);
  if (toe) g.bar([a[0], a[1] + 0.08, a[2]], [b[0], b[1] + 0.08, b[2]], 0.03, 0.16);
}

/** Straight stair flight along local x from (x0,y0) to (x1,y1). */
export function stair(g: G, x0: number, y0: number, x1: number, y1: number, z: number, w = 1.1) {
  const n = Math.max(2, Math.round((y1 - y0) / 0.22));
  for (const s of [-1, 1]) {
    g.bar([x0, y0 - 0.1, z + (s * w) / 2], [x1, y1 - 0.1, z + (s * w) / 2], 0.05, 0.22);
    rail(g, [x0, y0, z + (s * w) / 2], [x1, y1, z + (s * w) / 2], 1.0, false);
  }
  const dx = (x1 - x0) / n;
  for (let i = 0; i < n; i++) { const x = x0 + dx * (i + 0.5), y = y0 + ((y1 - y0) * (i + 1)) / n; g.bx(x - Math.abs(dx) / 2, y - 0.04, z - w / 2, x + Math.abs(dx) / 2, y, z + w / 2); }
}

/** Caged ladder on local xy plane at z. */
export function ladder(g: G, x: number, y0: number, y1: number, z: number) {
  for (const s of [-0.25, 0.25]) rod(g, [x + s, y0, z], [x + s, y1 + 1, z], 0.025);
  for (let y = y0 + 0.3; y < y1; y += 0.4) rod(g, [x - 0.25, y, z], [x + 0.25, y, z], 0.018);
}

/** Framed board standing proud of its backing. */
export function board(g: G, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, em = 0.12, depth = 0.08) {
  g.flat(0x24272b, 0.6).bx(x0 - 0.05, y0 - 0.05, z - depth, x1 + 0.05, y1 + 0.05, z - 0.01);
  cloth(g, r, x0, y0, x1, y1, z, { em, sag: 0.01, hex: 0xcfcfcf });
}

/** Printed panel with slight sag, subdivided so baked light varies across it. */
export function cloth(g: G, r: Rect, x0: number, y0: number, x1: number, y1: number, z: number, o: { em?: number; hex?: number; sag?: number; back?: boolean; u?: [number, number] } = {}) {
  const [u0, u1] = o.u ?? [0, 1];
  const R: Rect = [r[0] + (r[2] - r[0]) * u0, r[1], r[0] + (r[2] - r[0]) * u1, r[3]];
  g.img(R, o.em ?? 0.08, S.atlas, o.hex ?? 0xcfcfcf);
  const nu = Math.max(1, Math.min(12, Math.round((x1 - x0) / 1.5))), sag = o.sag ?? 0.03;
  const f = (u: number, v: number): V => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + sag * Math.sin(u * Math.PI * Math.max(1, Math.round((x1 - x0) / 3))) * Math.sin(v * Math.PI)];
  if (o.back) g.grid(nu, 2, (u, v) => f(1 - u, v)); else g.grid(nu, 2, f);
}

/** Mesh infill quad in the yard's fence buffer, local to frame f. */
export function mesh(Y: Yard, f: Xf, a: V, b: V, c: V, d: V) {
  const w = len(sub(b, a)), h = len(sub(d, a));
  Y.fence.quadW(f.p(...a), f.p(...b), f.p(...c), f.p(...d), 1, 1, [0, 2, w, 2, w, 2 + h, 0, 2 + h]);
}

/** Concrete ballast block with lifting eyes. */
export function ballast(g: G, x: number, y: number, z: number, w = 1.6, h = 0.8, d = 0.8) {
  conc(g, 0x8f8c85).cbox(x, y, z, w, h, d, 0.04, 0.65);
  g.flat(0x3a3a3a).bx(x - w * 0.3, y + h, z - 0.03, x - w * 0.3 + 0.12, y + h + 0.08, z + 0.03, 8);
  g.bx(x + w * 0.3 - 0.12, y + h, z - 0.03, x + w * 0.3, y + h + 0.08, z + 0.03, 8);
}

/** Floodlight head aimed along +z, tilted down. */
export function head(g: G, f: Xf, tilt = 0.6, k = 7, w = 0.6) {
  const h = Math.min(0.3, w * 0.36);
  g.in(f.tilt(0, 0, 0, tilt), () => {
    g.flat(0x3b3e42, 0.5).bx(-w / 2, -h, -0.12, w / 2, h, 0.02);
    g.glow(LAMP, k);
    if (w > 0.8) { g.panel(-w / 2 + 0.05, -h + 0.05, -0.03, h - 0.05, 0.025); g.panel(0.03, -h + 0.05, w / 2 - 0.05, h - 0.05, 0.025); }
    else g.panel(-w / 2 + 0.05, -h + 0.05, w / 2 - 0.05, h - 0.05, 0.025);
  });
}

/** LED marshal signal panel. */
export function signal(g: G, x: number, y: number, z: number, hex = 0x2fe070) {
  g.flat(0x161718, 0.5).bx(x - 0.5, y - 0.5, z - 0.12, x + 0.5, y + 0.5, z);
  g.bx(x - 0.52, y + 0.5, z - 0.12, x + 0.52, y + 0.54, z + 0.18);
  g.glow(hex, 1.5);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const on = Math.abs(i - 2) + Math.abs(j - 2) <= 2 || (i + j) % 2 === 0;
    if (on) g.panel(x - 0.4 + i * 0.165, y - 0.4 + j * 0.165, x - 0.4 + i * 0.165 + 0.13, y - 0.4 + j * 0.165 + 0.13, z + 0.01);
  }
}
