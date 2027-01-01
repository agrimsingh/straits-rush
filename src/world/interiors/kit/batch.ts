import * as THREE from 'three';

export type V3 = [number, number, number];
/** Surface description baked per vertex for the shared interior material. */
export interface Surf { c: number; r?: number; m?: number; /** Emission 0..8. */ e?: number; p?: number }
/** Surface entry resolved to linear colour. */
interface RSurf { r: number; g: number; b: number; rough: number; metal: number; emit: number; pat: number }

export const PAT = { plain: 0, noise: 1, tile: 2, walltile: 3, corr: 4, shutter: 5, brushed: 6, wood: 7, plaster: 8, slats: 9, grating: 10 } as const;
const cache = new Map<number | Surf, RSurf>();
const col = new THREE.Color();
function resolve(s: Surf | number): RSurf {
  let o = cache.get(s);
  if (o) return o;
  const d = typeof s === 'number' ? { c: s } : s;
  col.setHex(d.c);
  o = { r: col.r, g: col.g, b: col.b, rough: d.r ?? 0.7, metal: d.m ?? 0, emit: d.e ?? 0, pat: d.p ?? 1 };
  cache.set(s, o);
  return o;
}

class Buf {
  a: Float32Array; n = 0;
  constructor(cap = 1 << 16) { this.a = new Float32Array(cap); }
  reserve(k: number) { if (this.n + k > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  out() { return this.a.slice(0, this.n); }
}

/** Collects transformed geometry into one merged buffer. */
export class Batch {
  pos = new Buf(); nor = new Buf(); uv = new Buf(); colr = new Buf(); surf = new Buf();
  idx = new Uint32Array(1 << 16); ni = 0;
  M = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  s: RSurf = resolve(0xffffff);
  /** Fixed light override for following vertices: [sky, ao, lamp, extra]. */
  light: [number, number, number, number] | null = null;
  lit: number[] = [];
  get count() { return this.pos.n / 3; }

  use(s: Surf | number) { this.s = resolve(s); return this; }
  tint(hex: number, k = 1) { col.setHex(hex); this.s = { ...this.s, r: col.r * k, g: col.g * k, b: col.b * k }; return this; }

  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sc: number | V3 = 1) {
    this.stack.push(this.M.clone());
    const t = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    if (typeof sc === 'number') t.scale(new THREE.Vector3(sc, sc, sc)); else t.scale(new THREE.Vector3(...sc));
    this.M.multiply(t);
    return this;
  }
  pop() { this.M = this.stack.pop()!; return this; }
  at(x: number, y: number, z: number, ry: number, f: () => void) { this.push(x, y, z, ry); f(); return this.pop(); }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) {
    const e = this.M.elements, P = this.pos, N = this.nor, U = this.uv, C = this.colr, S = this.surf, s = this.s;
    P.reserve(3); N.reserve(3); U.reserve(2); C.reserve(3); S.reserve(4);
    let i = P.n;
    P.a[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; P.a[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P.a[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const X = e[0] * nx + e[4] * ny + e[8] * nz, Y = e[1] * nx + e[5] * ny + e[9] * nz, Z = e[2] * nx + e[6] * ny + e[10] * nz, l = Math.hypot(X, Y, Z) || 1;
    N.a[i] = X / l; N.a[i + 1] = Y / l; N.a[i + 2] = Z / l;
    C.a[i] = s.r; C.a[i + 1] = s.g; C.a[i + 2] = s.b;
    i = U.n; U.a[i] = u; U.a[i + 1] = v;
    i = S.n; S.a[i] = s.rough; S.a[i + 1] = s.metal; S.a[i + 2] = s.emit; S.a[i + 3] = s.pat;
    if (this.light) this.lit.push(P.n / 3, ...this.light);
    P.n += 3; N.n += 3; U.n += 2; C.n += 3; S.n += 4;
    return P.n / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }

  /** Quad a-b-c-d counter-clockwise seen from the front. uv in metres unless given. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: [number, number, number, number], su = 1, sv = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz);
    const [u0, v0, u1, v1] = uv ?? [0, 0, w, h];
    const nu = su, nv = sv;
    if (nu === 1 && nv === 1) {
      const i = this.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0);
      this.vert(b[0], b[1], b[2], nx, ny, nz, u1, v0); this.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1); this.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1);
      this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
      return this;
    }
    const base = this.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, L = (k: number) => (a[k] + (b[k] - a[k]) * s) * (1 - t) + (d[k] + (c[k] - d[k]) * s) * t;
      this.vert(L(0), L(1), L(2), nx, ny, nz, u0 + (u1 - u0) * s, v0 + (v1 - v0) * t);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i;
      this.tri(k, k + 1, k + nu + 2); this.tri(k, k + nu + 2, k + nu + 1);
    }
    return this;
  }

  /** Box from min to max corners. `skip` lists faces to omit: x X y Y z Z. `seg` subdivides for baked light. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = '', seg = 0) {
    const n = (l: number) => (seg > 0 ? Math.max(1, Math.min(200, Math.round(l / seg))) : 1);
    const nx = n(x1 - x0), ny = n(y1 - y0), nz = n(z1 - z0);
    const f = (k: string, a: V3, b: V3, c: V3, d: V3, i: number, j: number) => { if (!skip.includes(k)) this.quad(a, b, c, d, undefined, i, j); };
    f('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], nx, ny);
    f('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], nx, ny);
    f('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], nz, ny);
    f('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], nz, ny);
    f('Y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], nx, nz);
    f('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], nx, nz);
    return this;
  }
  /** Box centred on x,z standing on y. */
  cube(x: number, y: number, z: number, w: number, h: number, d: number, skip = '') { return this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip); }

  /** Horizontal rectangle. */
  floor(x0: number, z0: number, x1: number, z1: number, y: number, seg = 1, down = false) {
    const nx = Math.max(1, Math.round((x1 - x0) / seg)), nz = Math.max(1, Math.round((z1 - z0) / seg));
    if (down) return this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, z0, x1, z1], nx, nz);
    return this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0, -z1, x1, -z0], nx, nz);
  }

  /** Beam of rectangular section between two points. */
  beam(a: V3, b: V3, w: number, h = w, up: V3 = [0, 1, 0]) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const u = new THREE.Vector3(...up);
    if (Math.abs(u.dot(d) / d.length()) > 0.98) u.set(1, 0, 0);
    const s = new THREE.Vector3().crossVectors(d, u).normalize().multiplyScalar(w / 2);
    const t = new THREE.Vector3().crossVectors(s, d).normalize().multiplyScalar(h / 2);
    const c = (p: V3, i: number, j: number): V3 => [p[0] + s.x * i + t.x * j, p[1] + s.y * i + t.y * j, p[2] + s.z * i + t.z * j];
    const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let k = 0; k < 4; k++) { const [i, j] = q[k], [m, n] = q[(k + 1) % 4]; this.quad(c(a, m, n), c(a, i, j), c(b, i, j), c(b, m, n)); }
    return this;
  }

  /** Surface of revolution about local Y. profile = [r, y][]. */
  lathe(x: number, y: number, z: number, prof: [number, number][], seg = 12, smooth = false) {
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1];
      if (r0 === r1 && y0 === y1) continue;
      const nrm = (m: number) => { const dr = prof[m + 1][0] - prof[m][0], dy = prof[m + 1][1] - prof[m][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
      let n0 = nrm(k), n1 = n0;
      if (smooth) {
        if (k > 0) { const p = nrm(k - 1); if (p[0] * n0[0] + p[1] * n0[1] > 0.5) n0 = [n0[0] + p[0], n0[1] + p[1]]; }
        if (k < prof.length - 2) { const p = nrm(k + 1); if (p[0] * n1[0] + p[1] * n1[1] > 0.5) n1 = [n1[0] + p[0], n1[1] + p[1]]; }
      }
      const base = this.count;
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = -Math.sin(t);
        this.vert(x + c * r0, y + y0, z + s * r0, c * n0[0], n0[1], s * n0[0], t * r0, y0);
        this.vert(x + c * r1, y + y1, z + s * r1, c * n1[0], n1[1], s * n1[0], t * r1, y1);
      }
      for (let i = 0; i < seg; i++) { const j = base + i * 2; this.tri(j, j + 2, j + 3); this.tri(j, j + 3, j + 1); }
    }
    return this;
  }
  cyl(x: number, y: number, z: number, r: number, h: number, seg = 10, r1 = r) { return this.lathe(x, y, z, [[0, 0], [r, 0], [r1, h], [0, h]], seg); }
  ball(x: number, y: number, z: number, r: number, sy = 1, seg = 8) {
    const p: [number, number][] = [];
    for (let i = 0; i <= 4; i++) { const t = -Math.PI / 2 + (i / 4) * Math.PI; p.push([Math.cos(t) * r, Math.sin(t) * r * sy]); }
    return this.lathe(x, y, z, p, seg, true);
  }
  /** Round tube between points. */
  tube(a: V3, b: V3, r: number, seg = 6) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    this.stack.push(this.M.clone());
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.M.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1)));
    this.lathe(0, 0, 0, [[r, 0], [r, l]], seg);
    return this.pop();
  }
  /** Flat polygon in local XY facing +Z (or both). uv maps [x0,y0,x1,y1] into rect. */
  poly(pts: [number, number][], z = 0, map?: (x: number, y: number) => [number, number]) {
    const v = pts.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(v, []);
    const base = this.count;
    for (const p of pts) { const [u, w] = map ? map(p[0], p[1]) : p; this.vert(p[0], p[1], z, 0, 0, 1, u, w); }
    for (const [a, b, c] of tris) {
      const A = pts[a], B = pts[b], C = pts[c];
      const cr = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      cr > 0 ? this.tri(base + a, base + b, base + c) : this.tri(base + a, base + c, base + b);
    }
    return this;
  }
  /** Extrude an XY outline along Z from z0 to z1. */
  extrude(pts: [number, number][], z0: number, z1: number, caps = true) {
    const cw = THREE.ShapeUtils.isClockWise(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    const P = cw ? [...pts].reverse() : pts;
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]); }
    if (caps) {
      this.poly(P, z1);
      this.push(0, 0, z0, Math.PI); this.poly(P.map(([x, y]) => [-x, y])); this.pop();
    }
    return this;
  }

  /** Bake per-vertex light and produce geometry. */
  build(lightFn?: (p: THREE.Vector3, n: THREE.Vector3, out: number[]) => void): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.count;
    const P = this.pos.out(), N = this.nor.out();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.out(), 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.colr.out(), 3));
    const S = this.surf.out(), S8 = new Uint8Array(S.length);
    for (let i = 0; i < S.length; i += 4) { S8[i] = S[i] * 255; S8[i + 1] = S[i + 1] * 255; S8[i + 2] = Math.min(255, S[i + 2] * 32); S8[i + 3] = S[i + 3] * 8; }
    g.setAttribute('aSurf', new THREE.BufferAttribute(S8, 4, true));
    const L = new Uint8Array(n * 4), o = [1, 1, 0, 0], p = new THREE.Vector3(), q = new THREE.Vector3();
    const put = (i: number, v: ArrayLike<number>, off = 0) => { for (let k = 0; k < 4; k++) L[i * 4 + k] = Math.max(0, Math.min(255, v[off + k] * (k === 2 ? 100 : 255))); };
    for (let i = 0; i < n; i++) {
      if (lightFn) { p.fromArray(P, i * 3); q.fromArray(N, i * 3); o[0] = 1; o[1] = 1; o[2] = 0; o[3] = 0; lightFn(p, q, o); }
      put(i, o);
    }
    for (let i = 0; i < this.lit.length; i += 5) put(this.lit[i], this.lit, i + 1);
    g.setAttribute('aLight', new THREE.BufferAttribute(L, 4, true));
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
