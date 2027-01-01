/** Small geometry builder. Every prop is appended to one buffer so all markers share a draw. */
import * as THREE from 'three';

export const Surf = { Paint: 0, Cloth: 1, Card: 2, Concrete: 3, Sign: 4, Front: 5, Banner: 7, Lamp: 8, Flag: 9, Stripes: 10, Metal: 11 } as const;
export const Anim = { None: 0, Flutter: 1, Float: 2, Sway: 3 } as const;

export interface Mat { c: THREE.ColorRepresentation; r?: number; m?: number; e?: number; s?: number }

// position3 normal3 uv2 col4(rgb, rough) pbr4(metal, emit, surf, anim) piv4(xyz, weight) par4
export const STRIDE = 24;
const tmpC = new THREE.Color(), V = new THREE.Vector3(), N = new THREE.Vector3();

export class Geo {
  data = new Float32Array(STRIDE * 4096);
  idx = new Uint32Array(8192);
  nv = 0; ni = 0;
  readonly xf = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private mat = [1, 1, 1, 0.5, 0, 0, 0];
  anim: number = 0; piv = [0, 0, 0]; weight = 0;
  par = [0, 0, 0, 0];
  /** Darkens vertices near this height. */
  floor = -1e9;

  reset() { this.nv = this.ni = 0; }
  set(m: THREE.Matrix4) { this.xf.copy(m); this.nm.getNormalMatrix(m); return this; }
  use(m: Mat) {
    tmpC.set(m.c);
    const a = this.mat; a[0] = tmpC.r; a[1] = tmpC.g; a[2] = tmpC.b; a[3] = m.r ?? 0.5; a[4] = m.m ?? 0; a[5] = m.e ?? 0; a[6] = m.s ?? 0;
    return this;
  }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, weight = this.weight) {
    if ((this.nv + 1) * STRIDE > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
    V.set(x, y, z).applyMatrix4(this.xf); N.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    const d = this.data, o = this.nv * STRIDE, a = this.mat;
    const ao = 0.55 + 0.45 * Math.min(1, Math.max(0, (V.y - this.floor) / 0.6));
    d[o] = V.x; d[o + 1] = V.y; d[o + 2] = V.z; d[o + 3] = N.x; d[o + 4] = N.y; d[o + 5] = N.z; d[o + 6] = u; d[o + 7] = w;
    d[o + 8] = a[0] * ao; d[o + 9] = a[1] * ao; d[o + 10] = a[2] * ao; d[o + 11] = a[3];
    d[o + 12] = a[4]; d[o + 13] = a[5]; d[o + 14] = a[6]; d[o + 15] = this.anim;
    d[o + 16] = this.piv[0]; d[o + 17] = this.piv[1]; d[o + 18] = this.piv[2]; d[o + 19] = weight;
    d[o + 20] = this.par[0]; d[o + 21] = this.par[1]; d[o + 22] = this.par[2]; d[o + 23] = this.par[3];
    return this.nv++;
  }
  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.idx.length) { const d = new Uint32Array(this.idx.length * 2); d.set(this.idx); this.idx = d; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  /** Grid patch; f(u,v) gives [x,y,z,nx,ny,nz,weight?]. */
  grid(nu: number, nv: number, f: (u: number, v: number) => number[], su = 1, sv = 1) {
    const b = this.nv;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); this.v(p[0], p[1], p[2], p[3], p[4], p[5], (i / nu) * su, (j / nv) * sv, p[6] ?? this.weight); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = b + j * (nu + 1) + i; this.tri(k, k + 1, k + nu + 2); this.tri(k, k + nu + 2, k + nu + 1); }
  }
  /** Upright panel in the XY plane facing +Z (or -Z with face -1), uv 0..1. */
  panel(cx: number, cy: number, z: number, w: number, h: number, face = 1) {
    this.grid(1, 1, (u, v) => [cx + (u - 0.5) * w * face, cy + (v - 0.5) * h, z, 0, 0, face]);
  }
  /** Box with chamfered vertical edges and a chamfered top. */
  box(cx: number, y0: number, cz: number, w: number, h: number, d: number, b = 0.03) {
    const hx = w / 2, hz = d / 2; b = Math.min(b, hx * 0.5, hz * 0.5, h * 0.4);
    const ring = (i: number): number[][] => { const x = hx - i, z = hz - i; return [[x, z - b], [x - b, z], [-x + b, z], [-x, z - b], [-x, -z + b], [-x + b, -z], [x - b, -z], [x, -z + b]]; };
    const R0 = ring(0).reverse(), R1 = ring(b).reverse();
    let s = 0;
    for (let i = 0; i < 8; i++) {
      const p = R0[i], q = R0[(i + 1) % 8], ex = q[0] - p[0], ez = q[1] - p[1], l = Math.hypot(ex, ez) || 1, nx = -ez / l, nz = ex / l;
      this.grid(1, 1, (u, v) => [cx + p[0] + ex * u, y0 + v * (h - b), cz + p[1] + ez * u, nx, 0, nz], l, h);
      this.shift(s);
      const p1 = R1[i], q1 = R1[(i + 1) % 8];
      this.grid(1, 1, (u, v) => { const A = u ? q : p, B = u ? q1 : p1; return [cx + (v ? B[0] : A[0]), y0 + h - b + v * b, cz + (v ? B[1] : A[1]), nx * 0.7, 0.7, nz * 0.7]; }, l, b);
      s += l;
    }
    for (const [R, y, ny] of [[R1, y0 + h, 1], [R0, y0, -1]] as [number[][], number, number][]) {
      const c = this.v(cx, y, cz, 0, ny, 0, 0, 0);
      for (const p of R) this.v(cx + p[0], y, cz + p[1], 0, ny, 0, p[0], p[1]);
      for (let i = 0; i < 8; i++) ny > 0 ? this.tri(c, c + 1 + i, c + 1 + ((i + 1) % 8)) : this.tri(c, c + 1 + ((i + 1) % 8), c + 1 + i);
    }
  }
  private shift(s: number) { for (let i = this.nv - 4; i < this.nv; i++) this.data[i * STRIDE + 6] += s; }
  /** Lathe of [radius, y] pairs around a vertical axis. */
  lathe(cx: number, cz: number, prof: number[][], seg = 12) {
    let len = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      const b = this.nv;
      this.grid(seg, 1, (u, v) => { const a = -u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = v ? r1 : r0; return [cx + c * r, v ? y1 : y0, cz + s * r, c * nr, ny, s * nr]; }, Math.PI * (r0 + r1), l);
      for (let i = b; i < this.nv; i++) this.data[i * STRIDE + 7] += len;
      len += l;
    }
  }
  /** Tube between two points. */
  tube(a: number[], b: number[], r: number, seg = 6, r1 = r) {
    const A = new THREE.Vector3(a[0], a[1], a[2]), D = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = D.length();
    D.normalize();
    const X = new THREE.Vector3(Math.abs(D.y) < 0.9 ? 0 : 1, Math.abs(D.y) < 0.9 ? 1 : 0, 0).cross(D).normalize(), Y = new THREE.Vector3().crossVectors(D, X);
    this.grid(seg, 1, (u, v) => {
      const t = u * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = X.x * c + Y.x * s, ny = X.y * c + Y.y * s, nz = X.z * c + Y.z * s, rr = v ? r1 : r, o = v ? b : a;
      return [o[0] + nx * rr, o[1] + ny * rr, o[2] + nz * rr, nx, ny, nz];
    }, r * 6.28, l);
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(this.data.slice(0, this.nv * STRIDE), STRIDE);
    const at = (n: string, s: number, o: number) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, s, o));
    at('position', 3, 0); at('normal', 3, 3); at('uv', 2, 6); at('rCol', 4, 8); at('rPbr', 4, 12); at('rPiv', 4, 16); at('rPar', 4, 20);
    g.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.ni), 1));
    return g;
  }
}
