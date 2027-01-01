// Geometry for edge props, built with the trackside kit's buffer and packed for one shared material.
import * as THREE from 'three';
import { LodCell } from '../trackside/ctx';
import { E, Frame, Geo, P, UP, cross, dot, mat, norm, sub, type Mat, type V3 } from '../trackside/geo';
import { bevelBox } from '../trackside/hero';
import type { Station } from '../trackside/barriers';

/** Surface kinds of the shared material. */
export const K = {
  plastic: 0, concrete: 1, metal: 2, paint: 3, rubber: 4, wood: 5, cloth: 6, float: 7,
  retro: 8, sign: 9, mural: 10, hazard: 11, stripe: 12, flash: 13, spin: 14, lamp: 15, chase: 16, ribbed: 17, sheet: 18,
} as const;
export type Kind = (typeof K)[keyof typeof K];
const TINT = 100;

/** A surface. `tint` takes the per-instance colour; `glow` is night radiance. */
export function surf(c: number, k: Kind, o: { rough?: number; metal?: number; glow?: number; tint?: boolean; ao?: number } = {}): Mat {
  return mat(c, { pat: k + (o.tint ? TINT : 0), rough: o.rough ?? 0.6, metal: o.metal ?? 0, glow: o.glow ?? 0, mode: E.none, ao: o.ao ?? 1 });
}

/** Trackside pattern -> surface kind. */
function fromKit(pat: number, mode: number): Kind {
  if (mode === E.blink || mode === E.pulse) return K.flash;
  if (mode !== E.none) return K.lamp;
  switch (pat) {
    case P.concrete: case P.stone: case P.ashlar: case P.kerb: return K.concrete;
    case P.metal: case P.grating: case P.plate: return K.metal;
    case P.rubber: return K.rubber;
    case P.wood: case P.planks: return K.wood;
    case P.cloth: case P.canvas: case P.foliage: case P.leaves: return K.cloth;
    case P.paint: return K.paint;
    case P.hull: return K.float;
    case P.hazard: return K.hazard;
    default: return K.plastic;
  }
}

export const F0 = Frame.at([0, 0, 0], 0);

/** Model under construction. +z faces the playable side, x runs along the edge. */
export class Model {
  readonly g = new Geo();
  constructor(readonly lod: number) {}
  get hi() { return this.lod === 0; }
  get mid() { return this.lod < 2; }
  seg(n: number) { return this.lod === 0 ? n : this.lod === 1 ? Math.max(4, Math.round(n / 2)) : 4; }

  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, m: Mat, r = 0.015, f: Frame = F0, bottom = false) {
    if (this.hi) bevelBox(this.g, f, x, y, z, sx, sy, sz, m, r, bottom); else this.g.box(f, x, y, z, sx, sy, sz, m, bottom);
  }
  tube(a: V3, b: V3, r: number, m: Mat, seg = 8, caps = false, r1 = r) { this.g.tube(a, b, r, r1, m, this.seg(seg), caps && this.mid); }
  lathe(x: number, y: number, z: number, prof: [number, number][], m: Mat | Mat[], seg = 12, f: Frame = F0) { this.g.lathe(f, x, y, z, prof, m, this.seg(seg)); }

  /** Flat polygon facing `n`. */
  face(pts: V3[], n: V3, m: Mat, uv?: [number, number][], ao = 1) {
    const flip = dot(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), n) < 0;
    const t: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : norm(cross(UP, n)), b = cross(n, t);
    const base = this.g.count;
    pts.forEach((p, i) => { const [u, v] = uv ? uv[i] : [dot(p, t), dot(p, b)]; this.g.vert(p, n, u, v, m, ao); });
    for (let i = 1; i < pts.length - 1; i++) if (flip) this.g.tri(base, base + i + 1, base + i); else this.g.tri(base, base + i, base + i + 1);
  }

  /** Printed rectangle centred at (x, y, z) facing +z. */
  print(x: number, y: number, z: number, w: number, h: number, c: Cell, m: Mat, f: Frame = F0) {
    this.face([f.p(x - w / 2, y - h / 2, z), f.p(x + w / 2, y - h / 2, z), f.p(x + w / 2, y + h / 2, z), f.p(x - w / 2, y + h / 2, z)], f.d(0, 0, 1), m,
      [[c.u0, c.v0], [c.u1, c.v0], [c.u1, c.v1], [c.u0, c.v1]]);
  }
  /** Printed disc or diamond; `n` = 4 gives a diamond. */
  printPoly(x: number, y: number, z: number, r: number, n: number, c: Cell, m: Mat, f: Frame = F0) {
    const pts: V3[] = [], uv: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a);
      pts.push(f.p(x + cx * r, y + cy * r, z));
      uv.push([c.u0 + (c.u1 - c.u0) * (0.5 + cx / 2), c.v0 + (c.v1 - c.v0) * (0.5 + cy / 2)]);
    }
    this.face(pts, f.d(0, 0, 1), m, uv);
  }
  /** Plain plate of the same outline, with a back. */
  plate(x: number, y: number, z: number, r: number, n: number, m: Mat, f: Frame = F0) {
    const pts: V3[] = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return f.p(x + Math.cos(a) * r, y + Math.sin(a) * r, z); });
    this.face(pts, f.d(0, 0, -1), m);
  }

  /** Extrude a [z, y] profile, front bottom over the top to back bottom, along x. */
  extrude(x0: number, x1: number, prof: [number, number][], m: Mat, caps = true) {
    for (let k = 0; k < prof.length - 1; k++) {
      const [z0, y0] = prof[k], [z1, y1] = prof[k + 1];
      const n = norm([0, z0 - z1, y1 - y0]);
      this.face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]], n, m, undefined, Math.max(y0, y1) < 0.2 ? 0.8 : 1);
    }
    if (!caps) return;
    for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
      const cz = (prof[0][0] + prof[prof.length - 1][0]) / 2, cy = prof[0][1];
      for (let k = 0; k < prof.length - 1; k++) this.face([[x, cy, cz], [x, prof[k][1], prof[k][0]], [x, prof[k + 1][1], prof[k + 1][0]]], [s, 0, 0], m, undefined, 0.85);
    }
  }

  /** Smooth skin over a grid of points [row][col]. `out` gives the outward direction at the middle of the grid. */
  skin(P: V3[][], m: Mat, out: V3, ao?: (i: number, j: number) => number, closed = false) {
    const R = P.length, N = P[0].length, base = this.g.count;
    const at = (i: number, j: number) => P[Math.max(0, Math.min(R - 1, i))][closed ? (j + N) % N : Math.max(0, Math.min(N - 1, j))];
    const nrm = (i: number, j: number) => norm(cross(sub(at(i, j + 1), at(i, j - 1)), sub(at(i + 1, j), at(i - 1, j))));
    const flip = dot(nrm(R >> 1, N >> 1), out) < 0;
    for (let i = 0; i < R; i++) for (let j = 0; j < N; j++) {
      const n = nrm(i, j), p = P[i][j];
      this.g.vert(p, flip ? [-n[0], -n[1], -n[2]] : n, p[0] + p[2] * 0.5, p[1], m, ao ? ao(i, j) : 1);
    }
    for (let i = 0; i + 1 < R; i++) for (let j = 0; j < (closed ? N : N - 1); j++) {
      const a = base + i * N + j, b = base + i * N + ((j + 1) % N), c = b + N, d = a + N;
      if (flip) { this.g.tri(a, c, b); this.g.tri(a, d, c); } else { this.g.tri(a, b, c); this.g.tri(a, c, d); }
    }
  }

  /** Run a trackside generator and adopt its surfaces. `tint` marks vertices of that colour for instance tinting. */
  adopt(build: (g: Geo) => void, tint?: V3) {
    const from = this.g.count;
    build(this.g);
    const A = this.g.m4.a, C = this.g.col.a;
    for (let i = from; i < this.g.count; i++) {
      const code = A[i * 4 + 2], mode = Math.floor(code / 32), pat = code - mode * 32;
      let k: number = fromKit(pat, mode);
      if (mode !== E.none) { A[i * 4 + 3] = Math.min(A[i * 4 + 3], 3); for (let j = 0; j < 3; j++) C[i * 3 + j] = Math.min(1, C[i * 3 + j] * 2); }
      if (tint && Math.abs(C[i * 3] - tint[0]) < 0.2 && Math.abs(C[i * 3 + 1] - tint[1]) < 0.2 && Math.abs(C[i * 3 + 2] - tint[2]) < 0.2) {
        const s = C[i * 3] / tint[0];
        C[i * 3] = C[i * 3 + 1] = C[i * 3 + 2] = s; k += TINT;
      }
      A[i * 4 + 2] = k;
    }
  }
  /** Adopt a trackside near-detail barrier of length `len`, its face at z = front. */
  adoptRun(len: number, front: number, build: (c: LodCell, st: Station[]) => void, o: { v0?: number; dropLast?: boolean; tint?: V3 } = {}) {
    const c = new LodCell(0), v0 = o.v0 ?? 0, out: V3 = [0, 0, -1];
    build(c, [{ o: [-len / 2, 0, front], out, v: v0 }, { o: [len / 2, 0, front], out, v: v0 + len }]);
    const jobs = o.dropLast ? c.jobs.slice(0, -1) : c.jobs;
    this.adopt((g) => jobs.forEach((j) => j(g)), o.tint);
  }

  build(): THREE.BufferGeometry {
    const g = this.g, n = g.count, col = new Float32Array(n * 4), srf = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      col[i * 4] = g.col.a[i * 3]; col[i * 4 + 1] = g.col.a[i * 3 + 1]; col[i * 4 + 2] = g.col.a[i * 3 + 2]; col[i * 4 + 3] = g.lit.a[i * 2 + 1];
      const code = g.m4.a[i * 4 + 2], tint = code >= TINT ? 1 : 0;
      srf[i * 4] = g.m4.a[i * 4]; srf[i * 4 + 1] = g.m4.a[i * 4 + 1]; srf[i * 4 + 2] = code - tint * TINT + tint * 32; srf[i * 4 + 3] = g.m4.a[i * 4 + 3];
    }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.BufferAttribute(g.pos.out(), 3));
    b.setAttribute('normal', new THREE.BufferAttribute(g.nrm.out(), 3));
    b.setAttribute('aUv', new THREE.BufferAttribute(g.uv.out(), 2));
    b.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
    b.setAttribute('aSurf', new THREE.BufferAttribute(srf, 4));
    b.setIndex(new THREE.BufferAttribute(new Uint32Array(g.idx), 1));
    return b;
  }
}

/** Atlas rectangle in uv, v up. */
export interface Cell { u0: number; v0: number; u1: number; v1: number }
