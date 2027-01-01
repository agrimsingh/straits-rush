import * as THREE from 'three';
import type { Cell } from './assets';

export type V = THREE.Vector3;
export type C3 = [number, number, number];
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const UP = v3(0, 1, 0);

/** Material codes in aInfo.x: >= 0 leaf atlas layer, -1..-8 scanned layer, -10 untextured leaf, -11 untextured solid, -12 emissive, -13 still water. */
export const BLADE = -10, SOLID = -11, GLOW = -12, WATER = -13;
export const scanCode = (s: number) => -1 - s;

export class Rng {
  constructor(private s: number) { this.s = (s * 2654435761) >>> 0 || 1; }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  r(a: number, b: number) { return a + (b - a) * this.next(); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length) % a.length]; }
  dir() { const z = this.r(-1, 1), a = this.r(0, 6.2832), q = Math.sqrt(1 - z * z); return v3(q * Math.cos(a), z, q * Math.sin(a)); }
}

export const scale3 = (c: C3, k: number): C3 => [c[0] * k, c[1] * k, c[2] * k];
export const mix3 = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function perp(d: V) { return (Math.abs(d.y) > 0.95 ? v3(1, 0, 0) : v3(0, 1, 0)).cross(d).normalize(); }

export class Mesh {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; i: number[] = []; idx: number[] = []; f: number[] = [];
  code = 0; tint: C3 = [1, 1, 1]; ao = 1; sway = 0; phase = 0;
  get count() { return this.p.length / 3; }
  get tris() { return this.idx.length / 3; }
  vert(p: V, n: V, u: number, v: number, ao = this.ao, sway = this.sway, tint = this.tint) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(u, v);
    this.c.push(tint[0], tint[1], tint[2]); this.i.push(this.code, ao, sway, this.phase);
    return this.count - 1;
  }
  grid(base: number, rows: number, cols: number) {
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = base + r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      this.idx.push(a, b, e, a, e, d);
    }
  }

  /** Flat quad a-b-c-d, counter-clockwise seen from the front. */
  quad(a: V, b: V, c: V, d: V, uv: [number, number, number, number] = [0, 0, 1, 1], ao0 = this.ao, ao1 = this.ao) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(), k = this.count;
    this.vert(a, n, uv[0], uv[1], ao0); this.vert(b, n, uv[2], uv[1], ao0); this.vert(c, n, uv[2], uv[3], ao1); this.vert(d, n, uv[0], uv[3], ao1);
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }

  /** Box standing on `o`, turned by `rot` about Y. */
  box(o: V, w: number, h: number, d: number, rot = 0, ao0 = this.ao) {
    const X = v3(Math.cos(rot), 0, -Math.sin(rot)).multiplyScalar(w / 2), Z = v3(Math.sin(rot), 0, Math.cos(rot)).multiplyScalar(d / 2);
    const P = (i: number, j: number, y: number) => o.clone().addScaledVector(X, i).addScaledVector(Z, j).add(v3(0, y, 0));
    const C = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [C[i], C[(i + 1) % 4]], len = i % 2 ? d : w;
      this.quad(P(a[0], a[1], 0), P(b[0], b[1], 0), P(b[0], b[1], h), P(a[0], a[1], h), [0, 0, len * 0.5, h * 0.5], ao0);
    }
    this.quad(P(-1, 1, h), P(1, 1, h), P(1, -1, h), P(-1, -1, h), [0, 0, w * 0.5, d * 0.5]);
    this.quad(P(-1, -1, 0), P(1, -1, 0), P(1, 1, 0), P(-1, 1, 0));
  }

  /** Smooth tube along a polyline. `flare` adds buttress lobes near the start. */
  tube(pts: V[], rad: number[], seg: number, o: { tile?: number; flare?: number; lobes?: number; sway?: number[]; ao?: number[]; v0?: number } = {}) {
    const base = this.count, tile = o.tile ?? 1.8;
    let t = pts[1].clone().sub(pts[0]).normalize();
    let s = perp(t);
    let len = o.v0 ?? 0;
    const around = Math.max(1, Math.round((rad[0] * 6.283) / tile));
    const n = v3(), q = v3();
    for (let k = 0; k < pts.length; k++) {
      const nt = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]).normalize();
      s = s.sub(nt.clone().multiplyScalar(s.dot(nt))).normalize(); t = nt;
      const b = t.clone().cross(s);
      if (k) len += pts[k].distanceTo(pts[k - 1]);
      const fl = o.flare ? o.flare * Math.exp(-Math.max(0, len - (o.v0 ?? 0)) / 0.9) : 0;
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        n.copy(s).multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
        const lobe = fl ? 1 + fl * (0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.cos(a * (o.lobes ?? 5)), 2)) : 1;
        q.copy(pts[k]).addScaledVector(n, rad[k] * lobe);
        this.vert(q, n, (j / seg) * around, len / tile, o.ao?.[k] ?? this.ao, o.sway?.[k] ?? this.sway);
      }
    }
    this.grid(base, pts.length, seg + 1);
  }

  /** A leaf card attached at `at`, growing along `d`. `cup` bends it across and along. */
  card(cell: Cell, at: V, d: V, face: V, size: number, nrm: (p: V) => V, o: { fold?: number; bend?: number; segs?: number; sway0?: number; sway1?: number; ao0?: number; ao1?: number; aspect?: number } = {}) {
    const side = d.clone().cross(face);
    if (side.lengthSq() < 1e-6) side.copy(perp(d));
    side.normalize();
    const f = side.clone().cross(d).normalize();
    const h = size, w = size * (o.aspect ?? cell.sizeM[0] / cell.sizeM[1]);
    const [u0, v0, u1, v1] = cell.rect;
    this.code = cell.layer;
    const rows = (o.segs ?? (o.bend ? 2 : 1)) + 1, cols = o.fold ? 3 : 2;
    const base = this.count, p = v3();
    const s0 = o.sway0 ?? this.sway, s1 = o.sway1 ?? this.sway, a0 = o.ao0 ?? this.ao, a1 = o.ao1 ?? this.ao;
    for (let r = 0; r < rows; r++) {
      const tv = r / (rows - 1), along = (tv - cell.pivot[1]) * h;
      for (let c = 0; c < cols; c++) {
        const tu = c / (cols - 1), across = (tu - cell.pivot[0]) * w;
        const off = (o.fold ? Math.abs(tu - 0.5) * 2 * o.fold * w : 0) + (o.bend ?? 0) * h * tv * tv;
        p.copy(at).addScaledVector(d, along).addScaledVector(side, across).addScaledVector(f, off);
        this.vert(p, nrm(p), u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tv, a0 + (a1 - a0) * tv, s0 + (s1 - s0) * tv);
      }
    }
    this.grid(base, rows, cols);
  }

  /** Cluster that turns to face the camera, so distant crowns show no edge-on slivers. */
  facing(cell: Cell, c: V, size: number, rot: number, nrm: (p: V) => V, ao: number, sway: number) {
    const [u0, v0, u1, v1] = cell.rect, h = size / 2, w = (h * cell.sizeM[0]) / cell.sizeM[1];
    this.code = cell.layer;
    while (this.f.length < this.count * 2) this.f.push(0);
    const base = this.count, cs = Math.cos(rot), sn = Math.sin(rot);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const ox = x * w * cs - y * h * sn, oy = x * w * sn + y * h * cs;
      this.vert(c, nrm(v3(c.x, c.y + oy * 0.8, c.z)), x < 0 ? u0 : u1, y < 0 ? v0 : v1, ao * (y < 0 ? 0.85 : 1.05), sway);
      this.f.push(ox, oy);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Ribbon following a spine. `width(t)` is the half width; `vee` lifts the edges. */
  ribbon(spine: V[], side: V, width: (t: number) => number, cell: Cell | null, nrm: (p: V, t: number) => V,
    o: { vee?: number; half?: 1 | -1; sway0?: number; sway1?: number; ao0?: number; ao1?: number; t0?: C3; t1?: C3 } = {}) {
    const base = this.count, N = spine.length, cols = o.half || !o.vee ? 2 : 3, p = v3();
    if (cell) this.code = cell.layer;
    const R = cell?.rect ?? [0, 0, 1, 1];
    for (let k = 0; k < N; k++) {
      const t = k / (N - 1), d = spine[Math.min(k + 1, N - 1)].clone().sub(spine[Math.max(k - 1, 0)]).normalize();
      const sd = side.clone().addScaledVector(d, -side.dot(d)).normalize();
      const f = sd.clone().cross(d);
      const w = width(t);
      const tint = o.t0 && o.t1 ? mix3(o.t0, o.t1, t) : this.tint;
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const x = o.half ? u * o.half : u * 2 - 1;
        p.copy(spine[k]).addScaledVector(sd, x * w).addScaledVector(f, (o.vee ?? 0) * Math.abs(x) * w);
        const tu = o.half ? u : u;
        this.vert(p, nrm(p, t), R[0] + (R[2] - R[0]) * tu, R[1] + (R[3] - R[1]) * t,
          (o.ao0 ?? this.ao) + ((o.ao1 ?? this.ao) - (o.ao0 ?? this.ao)) * t, (o.sway0 ?? this.sway) + ((o.sway1 ?? this.sway) - (o.sway0 ?? this.sway)) * t, tint);
      }
    }
    this.grid(base, N, cols);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.i, 4));
    while (this.f.length < this.count * 2) this.f.push(0);
    g.setAttribute('aFace', new THREE.Float32BufferAttribute(this.f, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/** Curved spine starting at `o` heading `d`, pulled down by `droop`. */
export function arc(o: V, d: V, len: number, droop: number, n: number, lift = 0): V[] {
  const pts = [o.clone()], dir = d.clone().normalize(), step = len / n;
  for (let i = 0; i < n; i++) {
    pts.push(pts[i].clone().addScaledVector(dir, step));
    dir.y += (lift - droop) / n; dir.normalize();
  }
  return pts;
}
