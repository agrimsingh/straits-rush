// Geometry helpers over the garden kit's merged mesh, and the per-vertex light bake.
import * as THREE from 'three';
import { BLADE, GLOW, Geo, STRIDE, add, clamp, len, mul, ss, sub, type Lamp, type V } from '../../../trackside/it/garden/geo';
import type { Run } from './plan';

/** Surface codes beyond those of the shared geometry kit. */
export const CODE = { relief: -15, vines: -16, sparse: -17, creeper: -18, stalls: -19, signs: -9, glass: -100, room: -101, floor: -102, pane: -103, wash: -104, bank: -105 } as const;

/** Metres one tile of vines covers. */
export const VINE_TILE = 5;

/** A run seated on the ground. */
export interface Seated {
  run: Run;
  /** Floor height along the run. */
  y(s: number): number;
  /** Whether this part of the run is seen up close. */
  near(s: number): boolean;
  /** Ground height outside the footprint, and metres from the drivable route. */
  ground?(x: number, z: number): number;
  clear?(x: number, z: number): number;
  /** Metres from the nearest deck of any route that runs near the ground. */
  room?(x: number, z: number): number;
}

export interface Fit extends Lamp {
  /** Reaches only surfaces under the deck (1) or only those outside it (0). */
  zone?: 0 | 1;
  /** 0..1: light that reaches every side, as bounced light does. */
  wrap?: number;
}
export interface Glow { p: V; size: number; k: number; c: V }
export interface Seat { p: V; face: V; pose: string; seat?: number }

export class Kit {
  readonly g = new Geo();
  /** Enclosure and floor height of each vertex. */
  enc: number[] = []; flr: number[] = [];
  /** Enclosure given to what is drawn next. */
  inside = 0;
  floor = 0;
  lamps: Fit[] = [];
  glows: Glow[] = [];
  seats: Seat[] = [];
  constructor(readonly lod: number) {}
  get tris() { return this.g.tris; }

  /** Stamp enclosure and floor on vertices drawn since the last call. */
  mark() { const n = this.g.count; while (this.enc.length < n) { this.enc.push(this.inside); this.flr.push(this.floor); } }
  zone(inside: number) { this.mark(); this.inside = inside; return this; }
  use(code: number, c: V, gloss = 0, ao = 1) { return this.g.use(code, c, gloss, ao); }
}

export const P = (S: Seated, s: number, d: number, h: number): V => {
  const f = S.run.at(s);
  return [f.x - f.nx * d, S.y(s) + h, f.z - f.nz * d];
};
export const outOf = (S: Seated, s: number): V => { const f = S.run.at(s); return [f.nx, 0, f.nz]; };
export const along = (S: Seated, s: number): V => { const f = S.run.at(s); return [f.tx, 0, f.tz]; };

/** [depth, height, occlusion] */
export type Prof = [number, number, number][];

/**
 * Sweep a profile along the run. Faces look to the left of the profile's direction in (depth, height):
 * going up faces the grove, going inward faces the sky.
 */
export function sweep(K: Kit, S: Seated, s0: number, s1: number, prof: Prof, step: number, o: { smooth?: boolean; v0?: number; k?: number; ku?: number } = {}) {
  const g = K.g, n = Math.max(1, Math.ceil((s1 - s0) / step - 1e-6)), k = o.k ?? 1, ku = o.ku ?? k;
  const F = Array.from({ length: n + 1 }, (_, i) => { const s = s0 + ((s1 - s0) * i) / n; return { s, f: S.run.at(s), y: S.y(s) }; });
  const segN = prof.slice(1).map((b, i) => { const a = prof[i], dd = b[0] - a[0], dh = b[1] - a[1], l = Math.hypot(dd, dh) || 1; return [-dh / l, dd / l]; });
  const acc = [o.v0 ?? 0];
  for (let i = 1; i < prof.length; i++) acc.push(acc[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const put = (q: (typeof F)[number], i: number, nd: number, nh: number) => {
    const [d, h, ao] = prof[i];
    g.vert([q.f.x - q.f.nx * d, q.y + h, q.f.z - q.f.nz * d], [-q.f.nx * nd, nh, -q.f.nz * nd], q.s * ku, acc[i] * k, ao);
  };
  if (o.smooth) {
    const b = g.count;
    for (const q of F) for (let i = 0; i < prof.length; i++) {
      const A = segN[Math.max(0, i - 1)], B = segN[Math.min(segN.length - 1, i)], l = Math.hypot(A[0] + B[0], A[1] + B[1]) || 1;
      put(q, i, (A[0] + B[0]) / l, (A[1] + B[1]) / l);
    }
    g.grid(b, n + 1, prof.length);
    return;
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const b = g.count;
    for (const q of F) { put(q, i, segN[i][0], segN[i][1]); put(q, i + 1, segN[i][0], segN[i][1]); }
    g.grid(b, n + 1, 2);
  }
}

/** Grid patch over four corners, subdivided so baked light has vertices to sit on. uv in metres. */
export function patch(K: Kit, a: V, b: V, c: V, d: V, n: V, nu: number, nv: number, ao0 = 1, ao1 = 1, u0 = 0, v0 = 0) {
  const g = K.g, i0 = g.count, W = len(sub(b, a)), H = len(sub(d, a));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    const p0 = add(a, sub(b, a), u), p1 = add(d, sub(c, d), u);
    g.vert(add(p0, sub(p1, p0), v), n, u0 + u * W, v0 + v * H, ao0 + (ao1 - ao0) * v);
  }
  g.grid(i0, nv + 1, nu + 1);
}

/** Upright wall across the run at `s`, facing `dir` (+1 along travel). */
export function endWall(K: Kit, S: Seated, s: number, d0: number, d1: number, h0: number, h1: number, dir: number, ao0 = 0.8, ao1 = 0.8) {
  const n = mul(along(S, s), dir), q = K.lod ? 1 : 0;
  patch(K, P(S, s, d0, h0), P(S, s, d1, h0), P(S, s, d1, h1), P(S, s, d0, h1), n, q ? 1 : Math.max(1, Math.round((d1 - d0) / 1.5)), q ? 1 : Math.max(1, Math.round((h1 - h0) / 1.4)), ao0, ao1);
}

/** Plain box in the run's frame. */
export function block(K: Kit, S: Seated, s: number, d: number, h: number, w: number, ht: number, dp: number) {
  K.g.box(P(S, s, d, h), along(S, s), w, ht, dp, { ch: 0, seg: 99 });
}

/** Vertical cylinder with smooth sides. */
export function post(K: Kit, o: V, r: number, hs: number[], sides: number, ao?: (i: number) => number, rad?: (i: number) => number) {
  K.g.tube(hs.map((h) => [o[0], o[1] + h, o[2]] as V), rad ?? r, sides, ao);
}

/** Horizontal disc. */
export function disc(K: Kit, o: V, r: number, sides: number, up = 1, ao = 1) {
  const g = K.g, b = g.count, n: V = [0, up, 0];
  g.vert(o, n, 0, 0, ao);
  for (let i = 0; i <= sides; i++) { const a = (i / sides) * Math.PI * 2; g.vert([o[0] + Math.cos(a) * r, o[1], o[2] + Math.sin(a) * r], n, Math.cos(a) * r, Math.sin(a) * r, ao); }
  for (let i = 0; i < sides; i++) g.idx.push(b, b + 1 + i, b + 2 + i);
}

/** Flat ring facing down. */
export function ring(K: Kit, o: V, r0: number, r1: number, sides: number) {
  const g = K.g, b = g.count, n: V = [0, -1, 0];
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    g.vert([o[0] + c * r0, o[1], o[2] + s * r0], n, 0, 0); g.vert([o[0] + c * r1, o[1], o[2] + s * r1], n, 1, 1);
  }
  g.grid(b, sides + 1, 2);
}

const EMITS = new Set<number>([GLOW, CODE.glass, CODE.room, CODE.stalls, CODE.signs, CODE.pane]);

export function bake(K: Kit, lamps: Fit[]) {
  K.mark();
  const g = K.g, n = g.count, A = g.v.a;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 4);
  const info = new Float32Array(n * 4), lit = new Float32Array(n * 3), dir = new Int8Array(n * 4);
  const C = 8, cells = new Map<number, Fit[]>();
  for (const l of lamps) for (let i = Math.floor((l.p[0] - l.r) / C); i <= Math.floor((l.p[0] + l.r) / C); i++) for (let j = Math.floor((l.p[2] - l.r) / C); j <= Math.floor((l.p[2] + l.r) / C); j++) {
    const k = i * 8192 + j; let q = cells.get(k); if (!q) cells.set(k, (q = [])); q.push(l);
  }
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, x = A[o], y = A[o + 1], z = A[o + 2], nx = A[o + 3], ny = A[o + 4], nz = A[o + 5], code = A[o + 11], enc = K.enc[i];
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    nrm[i * 3] = nx; nrm[i * 3 + 1] = ny; nrm[i * 3 + 2] = nz;
    uv[i * 2] = A[o + 6]; uv[i * 2 + 1] = A[o + 7];
    col[i * 4] = A[o + 8]; col[i * 4 + 1] = A[o + 9]; col[i * 4 + 2] = A[o + 10]; col[i * 4 + 3] = A[o + 13];
    info[i * 4] = code; info[i * 4 + 1] = clamp(A[o + 12]); info[i * 4 + 2] = y - K.flr[i]; info[i * 4 + 3] = enc;
    if (EMITS.has(code)) continue;
    const leafy = code > -0.5 || code === BLADE || code === CODE.vines || code === CODE.sparse;
    const L = cells.get(Math.floor(x / C) * 8192 + Math.floor(z / C));
    if (!L) continue;
    let r = 0, gg = 0, b = 0, dx = 0, dy = 0, dz = 0, sum = 0;
    for (const l of L) {
      if (l.zone !== undefined && (l.zone === 1) !== (enc > 0.3)) continue;
      let vx = l.p[0] - x, vy = l.p[1] - y, vz = l.p[2] - z; const d2 = vx * vx + vy * vy + vz * vz, r2 = l.r * l.r;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2) + 1e-4; vx /= d; vy /= d; vz /= d;
      let w = 1 - (d2 / r2) ** 2; w *= w;
      let e = ((l.I * w) / (d2 + (l.soft ?? 1))) * (leafy ? l.leaf ?? 1 : l.hard ?? 1);
      if (l.dir) { const c = -(vx * l.dir[0] + vy * l.dir[1] + vz * l.dir[2]), k = l.cone ?? 0.5; e *= 0.05 + 0.95 * ss(k, k + (1 - k) * 0.6, c); }
      if (e < 1e-3) continue;
      const nd = vx * nx + vy * ny + vz * nz;
      const f = leafy ? 0.35 + 0.8 * clamp(nd * 0.6 + 0.45) : 0.06 + 0.94 * clamp(nd * 0.9 + 0.1);
      const s = e * (l.wrap ? f + (0.75 + 0.25 * nd - f) * l.wrap : f);
      r += l.c[0] * s; gg += l.c[1] * s; b += l.c[2] * s;
      dx += vx * s; dy += vy * s; dz += vz * s; sum += s;
    }
    lit[i * 3] = r; lit[i * 3 + 1] = gg; lit[i * 3 + 2] = b;
    if (sum > 0) { dir[i * 4] = (dx / sum) * 127; dir[i * 4 + 1] = (dy / sum) * 127; dir[i * 4 + 2] = (dz / sum) * 127; }
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  G.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  G.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
  G.setAttribute('aC', new THREE.BufferAttribute(col, 4));
  G.setAttribute('aI', new THREE.BufferAttribute(info, 4));
  G.setAttribute('aL', new THREE.BufferAttribute(lit, 3));
  G.setAttribute('aD', new THREE.BufferAttribute(dir, 4, true));
  G.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx), 1));
  G.computeBoundingSphere(); G.computeBoundingBox();
  return G;
}
