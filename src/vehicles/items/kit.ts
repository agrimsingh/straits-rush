/**
 * Procedural mesh kit. Every part lands in one indexed geometry carrying per-vertex colour,
 * roughness, metalness, emission, occlusion, a surface pattern and a vertex-rig binding.
 */
import * as THREE from 'three';
import { Rng } from '../../core/rng';

export type V = [number, number, number];

export const PAT = {
  grain: 0, enamel: 1, rattan: 2, cloth: 3, kopi: 4, husk: 5, wood: 6, sail: 7, led: 8, chope: 9,
  marble: 10, brushed: 11, rope: 12, ice: 13, emblem: 14, crimp: 15, bulb: 16, film: 17, steel: 18, flesh: 19, bowl: 20, wear: 21, weave: 22, thorn: 23, paper: 24, vinyl: 25, cube: 26,
} as const;

export const RIG = {
  none: 0,
  /** Translate by pivot * open; tilt about X by `a` radians */
  spread: 1,
  /** Rotate about an axis (b: 0 X, 1 Y, 2 Z) through pivot by `a` radians, over open range from c. */
  hinge: 2,
  /** Cloth flutter: a = weight in metres, b = phase. Along Z. c = 1 folds the kite wings about pivot on break. */
  flutter: 3,
  /** Ribbon wave: a = 0..1 along tail, b = phase (above 5 it follows a folding kite), c = amplitude. */
  tail: 4,
  /** Continuous spin about Z through pivot at `a` rad/s. */
  spin: 5,
  /** Husk segment hinged at pivot, rotating outward about tangent axis. a = azimuth. */
  crack: 6,
  /** Festoon spiral unwind: a = 0..1 order, b = phase. */
  unwind: 7,
  /** Rope along Z 0..1, stretched by the instance; a = sag/vibration weight. */
  rope: 8,
  /** Hinge about axis b on a part that is itself carried by a parent hinge (see shader). */
  hinge2: 9,
  /** Carried child: slides X by b then rotates about Z through pivot by a. */
  carry: 10,
} as const;

export interface Mat {
  c: THREE.Color; r: number; m: number; e: number; s: number; p: number;
  seq?: number; tint?: number; film?: boolean;
}

export function mat(c: THREE.ColorRepresentation, r = 0.5, m = 0, o: Partial<Omit<Mat, 'c' | 'r' | 'm'>> = {}): Mat {
  return { c: new THREE.Color(c), r, m, e: 0, s: 0, p: PAT.grain, ...o };
}
export const mix = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
export const mulc = (c: THREE.ColorRepresentation, k: number) => new THREE.Color(c).multiplyScalar(k);

export interface Surf { m: Mat; col?: THREE.ColorRepresentation; ao?: number; r?: number; e?: number }

class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; pbr: number[] = []; pat: number[] = [];
  rig: number[] = []; piv: number[] = []; idx: number[] = [];
  get n() { return this.pos.length / 3; }
}

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _c = new THREE.Color();
export const v3 = (x: number, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const TAU = Math.PI * 2;
export const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function hash(x: number, y = 0, z = 0) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const q = (dz: number) => l(l(hash(xi, yi, zi + dz), hash(xi + 1, yi, zi + dz), fx), l(hash(xi, yi + 1, zi + dz), hash(xi + 1, yi + 1, zi + dz), fx), fy);
  return l(q(0), q(1), fz);
}

export interface GridPt { p: THREE.Vector3Like; u: number; v: number; surf?: Surf | Mat; w?: number }

export class Kit {
  solid = new Buf();
  film = new Buf();
  rng: Rng;
  xf = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  m: Mat = mat(0x888888);
  ao = 1;
  private r: [number, number, number, number] = [0, 0, 0, 0];
  private pv: V = [0, 0, 0];
  constructor(readonly lod: 0 | 1, seed = 7) { this.rng = new Rng(seed); }
  /** Material for chamfered box edges. */
  edge: Mat | null = null;
  /** Density for grouped models. */
  density = 1;
  /** Pick by LOD. */
  q(hi: number, lo: number) { return this.lod ? lo : this.density < 1 ? Math.max(lo, Math.round(hi * this.density)) : hi; }
  get hi() { return this.lod === 0; }

  use(m: Mat) { this.m = m; return this; }
  rig(op: number, a = 0, b = 0, c = 0, piv: V = [0, 0, 0]) { this.r = [op, a, b, c]; this.pv = piv; return this; }
  unrig() { this.r = [0, 0, 0, 0]; this.pv = [0, 0, 0]; return this; }
  push(m: THREE.Matrix4) { this.stack.push(this.xf.clone()); this.xf.multiply(m); return this; }
  pop() { this.xf = this.stack.pop()!; return this; }
  at(p: V, rot: V = [0, 0, 0], s: number | V = 1, fn?: () => void) {
    const sc = typeof s === 'number' ? v3(s, s, s) : v3(...s);
    this.push(new THREE.Matrix4().compose(v3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), sc));
    if (fn) { fn(); this.pop(); }
    return this;
  }

  private buf(m: Mat) { return m.film && this.hi ? this.film : this.solid; }

  /** Add a vertex; returns its index in the active buffer. `w` overrides rig param a. */
  vert(p: THREE.Vector3Like, n: THREE.Vector3Like, u: number, v: number, s?: Surf | Mat, w?: number, b = this.buf(this.m)) {
    const surf: Surf | undefined = s && 'c' in s ? { m: s } : s;
    const m = surf?.m ?? this.m;
    _v.set(p.x, p.y, p.z);
    const ao = (surf?.ao ?? this.ao);
    _v.applyMatrix4(this.xf);
    _n.set(n.x, n.y, n.z).applyMatrix3(_nm.getNormalMatrix(this.xf)).normalize();
    if (surf?.col !== undefined) _c.set(surf.col); else _c.copy(m.c);
    b.pos.push(_v.x, _v.y, _v.z); b.nor.push(_n.x, _n.y, _n.z); b.uv.push(u, v);
    b.col.push(Math.sqrt(Math.min(1, _c.r)), Math.sqrt(Math.min(1, _c.g)), Math.sqrt(Math.min(1, _c.b)), Math.max(0, Math.min(1, ao)));
    b.pbr.push(surf?.r ?? m.r, m.m, surf?.e ?? m.e, m.s);
    b.pat.push(m.p, m.seq ?? -1, m.tint ?? 0, 0);
    b.rig.push(this.r[0], w ?? this.r[1], this.r[2], this.r[3]);
    b.piv.push(...this.pv);
    return b.n - 1;
  }
  tri(a: number, b: number, c: number, f = this.buf(this.m)) { f.idx.push(a, b, c); }

  /**
   * Parametric patch of nu x nv quads. fn(s, t) in 0..1. Normals from the grid unless given.
   * Front face is counter-clockwise in (s, t); flip with `flip`.
   */
  grid(nu: number, nv: number, fn: (s: number, t: number, i: number, j: number) => GridPt, o: { closed?: boolean; closedV?: boolean; flip?: boolean; normal?: (s: number, t: number, p: THREE.Vector3) => THREE.Vector3Like } = {}) {
    const pts: GridPt[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(fn(i / nu, j / nv, i, j));
    const P = (i: number, j: number) => {
      if (o.closed) i = ((i % nu) + nu) % nu; else i = Math.max(0, Math.min(nu, i));
      if (o.closedV) j = ((j % nv) + nv) % nv; else j = Math.max(0, Math.min(nv, j));
      return pts[j * (nu + 1) + i].p;
    };
    const b = this.buf(this.m), base = b.n, du = new THREE.Vector3(), dv = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const g = pts[j * (nu + 1) + i];
      if (o.normal) { const k = o.normal(i / nu, j / nv, c.set(g.p.x, g.p.y, g.p.z)); n.set(k.x, k.y, k.z); }
      else {
        const a0 = P(i - 1, j), a1 = P(i + 1, j), b0 = P(i, j - 1), b1 = P(i, j + 1);
        du.set(a1.x - a0.x, a1.y - a0.y, a1.z - a0.z); dv.set(b1.x - b0.x, b1.y - b0.y, b1.z - b0.z);
        if (du.lengthSq() < 1e-12) { const jj = j === 0 ? 1 : j - 1, c0 = P(i - 1, jj), c1 = P(i + 1, jj); du.set(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z); }
        n.crossVectors(du, dv).normalize();
        if (o.flip) n.negate();
      }
      this.vert(g.p, n, g.u, g.v, g.surf, g.w, b);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, d = a + nu + 1;
      if (o.flip) { this.tri(a, d, a + 1, b); this.tri(a + 1, d, d + 1, b); } else { this.tri(a, a + 1, d, b); this.tri(a + 1, d + 1, d, b); }
    }
  }

  /**
   * Lathe about Y. Profile runs bottom to top for outward normals. Each point [r, y, surf?].
   * Corners sharper than `crease` degrees split. A point's surf colours the segment starting there.
   */
  lathe(prof: (LPt | LP)[], seg: number, o: { crease?: number; a0?: number; a1?: number; uvScale?: number; warp?: (p: THREE.Vector3, a: number) => void; ao?: (r: number, y: number) => number } = {}) {
    const pts: LPt[] = prof.map((p) => (Array.isArray(p) ? { r: p[0], y: p[1], s: p[2] } : p));
    const crease = Math.cos(((o.crease ?? 50) * Math.PI) / 180), a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU;
    const N: [number, number][] = [], L = [0];
    let rmax = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const dr = pts[i + 1].r - pts[i].r, dy = pts[i + 1].y - pts[i].y, l = Math.hypot(dr, dy) || 1e-6;
      N.push([dy / l, -dr / l]); L.push(L[i] + l);
    }
    for (const p of pts) rmax = Math.max(rmax, p.r);
    const nrm = (i: number, k: number): [number, number] => {
      const a = N[i], b = N[k];
      if (!b || a[0] * b[0] + a[1] * b[1] < crease) return a;
      return [a[0] + b[0], a[1] + b[1]];
    };
    const save = this.m, tmp = new THREE.Vector3();
    let cur = save, curS: Surf | undefined;
    const sf = (x: Surf | Mat | undefined): Surf => (!x ? { m: cur } : 'c' in x ? { m: x } : { ...x, m: x.m ?? cur });
    const ring = (i: number, nn: [number, number], s: Surf, b: Buf) => {
      const base = b.n, p = pts[i];
      const f: Surf = o.ao ? { ...s, ao: (s.ao ?? this.ao) * o.ao(p.r, p.y) } : s;
      for (let k = 0; k <= seg; k++) {
        const a = a0 + ((a1 - a0) * k) / seg, ca = Math.cos(a), sa = Math.sin(a);
        tmp.set(ca * p.r, p.y, sa * p.r);
        o.warp?.(tmp, a);
        this.vert(tmp, { x: ca * nn[0], y: nn[1], z: sa * nn[0] }, a * rmax * (o.uvScale ?? 1), L[i] * (o.uvScale ?? 1), f, undefined, b);
      }
      return base;
    };
    let prev = -1;
    for (let i = 0; i < N.length; i++) {
      const here = pts[i].s, next = pts[i + 1].s;
      if (here) { curS = sf(here); cur = curS.m; prev = -1; }
      const b = this.buf(cur), sA = curS ?? { m: cur };
      const blend = next && 'm' in next && (next.m ?? cur) === cur;
      const sB = blend ? sf(next) : sA;
      const A = prev >= 0 ? prev : ring(i, nrm(i, i - 1), sA, b);
      const B = ring(i + 1, nrm(i, i + 1), sB, b);
      for (let k = 0; k < seg; k++) {
        const a = A + k, c = B + k;
        if (pts[i].r > 1e-5) this.tri(a, c, a + 1, b);
        if (pts[i + 1].r > 1e-5) this.tri(a + 1, c, c + 1, b);
      }
      const cont = N[i + 1] && N[i][0] * N[i + 1][0] + N[i][1] * N[i + 1][1] >= crease;
      prev = cont ? B : -1;
      if (blend && cont) { curS = sB; pts[i + 1] = { r: pts[i + 1].r, y: pts[i + 1].y }; }
    }
    this.m = save;
  }

  /** Add a three.js geometry (primitive) with the current material. */
  geo(g: THREE.BufferGeometry, o: { uv?: number; w?: (p: THREE.Vector3) => number; surf?: (p: THREE.Vector3, n: THREE.Vector3) => Surf } = {}) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, b = this.buf(this.m), base = b.n, k = o.uv ?? 1;
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i);
      this.vert(p, n, U ? U.getX(i) * k : 0, U ? U.getY(i) * k : 0, o.surf?.(p, n), o.w?.(p), b);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) b.idx.push(base + i);
    g.dispose();
  }

  sphere(r: number, ws = 16, hs = 12, s: V = [1, 1, 1], o: Parameters<Kit['geo']>[1] = {}) {
    this.geo(new THREE.SphereGeometry(r, ws, hs).scale(...s), { uv: r * 6, ...o });
  }
  torus(R: number, r: number, rs = 8, ts = 32) { this.geo(new THREE.TorusGeometry(R, r, rs, ts), { uv: R * 6 }); }

  /** Tube along points with radius r (number or fn of t). */
  tube(pts: THREE.Vector3[], r: number | ((t: number) => number), radial = 6, o: { braid?: boolean; closed?: boolean; caps?: boolean; w?: (t: number) => number; flat?: number; up?: THREE.Vector3; surf?: (t: number) => Surf } = {}) {
    const n = pts.length, T: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[o.closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[o.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      T.push(b.clone().sub(a).normalize());
    }
    let ref = o.up?.clone() ?? (Math.abs(T[0].y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0));
    let N0 = ref.sub(T[0].clone().multiplyScalar(ref.dot(T[0]))).normalize();
    const b = this.buf(this.m), base = b.n; let len = 0;
    const rows = o.closed ? n + 1 : n, nm = new THREE.Vector3(), p = new THREE.Vector3(), fl = o.flat ?? 1;
    const R0 = typeof r === 'number' ? r : r(0);
    for (let i = 0; i < rows; i++) {
      const k = i % n, t = i / (rows - 1), tg = T[k];
      N0 = N0.sub(tg.clone().multiplyScalar(N0.dot(tg))).normalize();
      const B = new THREE.Vector3().crossVectors(tg, N0);
      if (i) len += pts[k].distanceTo(pts[(i - 1) % n]);
      const rr = typeof r === 'number' ? r : r(t), s = o.surf?.(t), w = o.w?.(t);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU, ca = Math.cos(a), sa = Math.sin(a);
        p.copy(pts[k]).addScaledVector(N0, ca * rr * fl).addScaledVector(B, sa * rr);
        nm.set(0, 0, 0).addScaledVector(N0, ca / Math.max(0.3, fl)).addScaledVector(B, sa).normalize();
        if (o.braid) this.vert(p, nm, len / (TAU * R0), j / radial, s, w, b); else this.vert(p, nm, len, j / radial * TAU * R0, s, w, b);
      }
    }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < radial; j++) {
      const a = base + i * (radial + 1) + j, c = a + radial + 1;
      this.tri(a, a + 1, c, b); this.tri(a + 1, c + 1, c, b);
    }
    if (o.caps && !o.closed) for (const e of [0, 1]) {
      const k = e ? n - 1 : 0, t = e, nn = T[k].clone().multiplyScalar(e ? 1 : -1), ringB = base + k * (radial + 1);
      const inv = this.xf.clone().invert(), c0 = this.vert(pts[k], nn, 0, 0, o.surf?.(t), o.w?.(t), b), cb = b.n;
      for (let j = 0; j < radial; j++) this.vert(p.set(b.pos[(ringB + j) * 3], b.pos[(ringB + j) * 3 + 1], b.pos[(ringB + j) * 3 + 2]).applyMatrix4(inv), nn, 0, 0, o.surf?.(t), o.w?.(t), b);
      for (let j = 0; j < radial; j++) e ? this.tri(c0, cb + j, cb + ((j + 1) % radial), b) : this.tri(c0, cb + ((j + 1) % radial), cb + j, b);
    }
  }
  /** Smooth tube through control points. */
  path(ctrl: V[], r: number | ((t: number) => number), segs = 12, radial = 6, o: Parameters<Kit['tube']>[3] = {}) {
    const c = new THREE.CatmullRomCurve3(ctrl.map((p) => v3(...p)), !!o.closed, 'centripetal');
    const pts = c.getSpacedPoints(segs);
    if (o.closed) pts.pop();
    this.tube(pts, r, radial, o);
  }
  rod(a: V, b: V, r: number, radial = 6, caps = false, r2 = r) { this.tube([v3(...a), v3(...b)], (t) => r + (r2 - r) * t, radial, { caps }); }

  /** Box centred at origin with chamfered edges (skipped at LOD1 or bevel 0). */
  box(w: number, h: number, d: number, bevel = 0) {
    const bv = this.hi ? Math.min(bevel, w / 2.2, h / 2.2, d / 2.2) : 0;
    if (bv <= 0) {
      const g = new THREE.BoxGeometry(w, h, d), U = g.attributes.uv, Nn = g.attributes.normal, P = g.attributes.position;
      for (let i = 0; i < U.count; i++) {
        const x = Math.abs(Nn.getX(i)), y = Math.abs(Nn.getY(i));
        U.setXY(i, x > 0.5 ? P.getZ(i) : P.getX(i), y > 0.5 ? P.getZ(i) : P.getY(i));
      }
      this.geo(g); return;
    }
    const H = [w / 2, h / 2, d / 2], I = H.map((x) => x - bv), b = this.buf(this.m);
    const poly = (q: number[][], n: number[], bev = false) => {
      const nn = v3(n[0], n[1], n[2]).normalize(), vs = q.map((a) => v3(a[0], a[1], a[2]));
      const cr = vs[1].clone().sub(vs[0]).cross(vs[2].clone().sub(vs[0]));
      if (cr.dot(nn) < 0) vs.reverse();
      const ids = vs.map((a) => { const ax = Math.abs(nn.x) > 0.7, ay = Math.abs(nn.y) > 0.7; return this.vert(a, nn, ax ? a.z : a.x, ay ? a.z : a.y, bev && this.edge ? this.edge : undefined, undefined, b); });
      for (let i = 1; i < ids.length - 1; i++) this.tri(ids[0], ids[i], ids[i + 1], b);
    };
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      for (const s of [-1, 1]) {
        const mk = (a: number, c: number) => { const o = [0, 0, 0]; o[ax] = s * H[ax]; o[u] = a * I[u]; o[v] = c * I[v]; return o; };
        const n = [0, 0, 0]; n[ax] = s;
        poly([mk(-1, -1), mk(1, -1), mk(1, 1), mk(-1, 1)], n);
        for (const t of [-1, 1]) {
          const e = (onA: boolean, k: number) => { const o = [0, 0, 0]; o[ax] = s * (onA ? H[ax] : I[ax]); o[u] = t * (onA ? I[u] : H[u]); o[v] = k * I[v]; return o; };
          const n2 = [0, 0, 0]; n2[ax] = s; n2[u] = t;
          poly([e(true, -1), e(true, 1), e(false, 1), e(false, -1)], n2, true);
        }
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1])
      poly([[x * H[0], y * I[1], z * I[2]], [x * I[0], y * H[1], z * I[2]], [x * I[0], y * I[1], z * H[2]]], [x, y, z], true);
  }
  /** Beam with square section between two points. */
  beam(a: V, b: V, w: number, d = w, bevel = 0) {
    const A = v3(...a), B = v3(...b), dir = B.clone().sub(A), L = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.normalize());
    this.push(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, v3(1, 1, 1)));
    this.box(w, L, d, bevel); this.pop();
  }
  /** Extrude a 2D outline in XY by depth d along Z (centred). */
  extrude(outline: [number, number][], d: number, bevel = 0) {
    const sh = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const bv = this.hi ? bevel : 0;
    const g = new THREE.ExtrudeGeometry(sh, { depth: d - bv * 2, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelSegments: 1, curveSegments: 4 });
    g.translate(0, 0, -(d - bv * 2) / 2);
    this.geo(g);
  }

  /** Centre on the bounds and scale so the longest side equals `size`. */
  finish(size: number, o: { measure?: (i: number, b: Buf) => boolean; keep?: boolean; padRadius?: number } = {}): KitResult {
    const box = new THREE.Box3(), all = new THREE.Box3(), p = new THREE.Vector3();
    for (const b of [this.solid, this.film]) for (let i = 0; i < b.n; i++) {
      p.set(b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]);
      all.expandByPoint(p);
      if (!o.measure || o.measure(i, b)) box.expandByPoint(p);
    }
    const c = o.keep ? new THREE.Vector3() : box.getCenter(new THREE.Vector3()), ext = box.getSize(new THREE.Vector3());
    const s = o.keep ? 1 : size / Math.max(ext.x, ext.y, ext.z);
    const build = (b: Buf) => {
      if (!b.n) return null;
      for (let i = 0; i < b.n; i++) {
        b.pos[i * 3] = (b.pos[i * 3] - c.x) * s; b.pos[i * 3 + 1] = (b.pos[i * 3 + 1] - c.y) * s; b.pos[i * 3 + 2] = (b.pos[i * 3 + 2] - c.z) * s;
        const op = b.rig[i * 4], offset = op === RIG.spread || op === RIG.none;
        b.piv[i * 3] = (b.piv[i * 3] - (offset ? 0 : c.x)) * s;
        b.piv[i * 3 + 1] = (b.piv[i * 3 + 1] - (offset ? 0 : c.y)) * s;
        b.piv[i * 3 + 2] = (b.piv[i * 3 + 2] - (offset ? 0 : c.z)) * s;
        if (op === RIG.flutter) b.rig[i * 4 + 1] *= s;
        if (op === RIG.hinge2) b.rig[i * 4 + 1] *= s;
        if (op === RIG.carry) b.rig[i * 4 + 2] *= s;
        if (op === RIG.tail) b.rig[i * 4 + 3] *= s;
        b.pat[i * 4 + 3] = s;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('iCol', new THREE.BufferAttribute(Uint8Array.from(b.col, (x) => Math.round(x * 255)), 4, true));
      g.setAttribute('iPbr', new THREE.Float32BufferAttribute(b.pbr, 4));
      g.setAttribute('iPat', new THREE.Float32BufferAttribute(b.pat, 4));
      g.setAttribute('iRig', new THREE.Float32BufferAttribute(b.rig, 4));
      g.setAttribute('iPiv', new THREE.Float32BufferAttribute(b.piv, 3));
      g.setIndex(b.idx);
      g.computeBoundingBox(); g.computeBoundingSphere();
      if (o.padRadius && g.boundingSphere) g.boundingSphere.radius = Math.max(g.boundingSphere.radius, o.padRadius);
      g.userData.shared = true;
      return g;
    };
    const solid = build(this.solid)!, film = build(this.film);
    return { solid, film, size: ext.multiplyScalar(s), tris: (this.solid.idx.length + this.film.idx.length) / 3 };
  }
}

type LP = [number, number] | [number, number, Surf | Mat];
export interface LPt { r: number; y: number; s?: Surf | Mat }

export interface KitResult { solid: THREE.BufferGeometry; film: THREE.BufferGeometry | null; size: THREE.Vector3; tris: number }
