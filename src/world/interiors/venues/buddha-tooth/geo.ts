import * as THREE from 'three';
import { Batch, type Surf, type V3 } from '../../kit/batch';

/** Patterns of the hall material. */
export const P = {
  plain: 0, grain: 1, floor: 16, lacquer: 17, gold: 18, cloth: 19, atlas: 20, cut: 21, skin: 22, face: 23, brocade: 24,
  wood: 25, plaster: 26, leaf: 27, niche: 28, carve: 29, stone: 30,
} as const;

const cache = new Map<string, Surf>();
export function S(c: number, r = 0.6, p: number = P.grain, m = 0, e = 0): Surf {
  const k = `${c},${r},${p},${m},${e}`;
  let s = cache.get(k);
  if (!s) cache.set(k, (s = { c, r, p, m, e }));
  return s;
}

export const M = {
  red: S(0x721c1a, 0.34, P.lacquer), redDeep: S(0x52100e, 0.42, P.lacquer), redBright: S(0x8a2620, 0.36, P.lacquer),
  dark: S(0x2a1612, 0.45, P.wood), gold: S(0xe4b45c, 0.3, P.gold, 0.85), goldDull: S(0xc49648, 0.42, P.gold, 0.75),
  bronze: S(0x6a4a2a, 0.4, P.gold, 0.8), cream: S(0xcfc4b0, 0.8, P.plaster), black: S(0x16120f, 0.5, P.grain),
  green: S(0x1f5a44, 0.4, P.lacquer), blue: S(0x1c3a78, 0.4, P.lacquer), steel: S(0xb8b4ac, 0.3, P.plain, 1),
};

export type Rect = [number, number, number, number];

/** Batch with per-vertex occlusion and light gain carried in aLight. */
export class G extends Batch {
  private ao = 1; private gain = 1; private warm = 0;
  constructor() { super(); this.set(); }
  set(ao = 1, gain = this.gain, warm = this.warm) { this.ao = ao; this.gain = gain; this.warm = warm; this.light = [0, ao, gain, warm]; return this; }
  shade(ao: number) { return this.set(ao); }
  /** Copy another batch's contents through the current transform. */
  stamp(o: G, k = 1) {
    const base = this.count, n = o.count, keep = this.s, kl = this.light;
    const P_ = o.pos.a, N = o.nor.a, U = o.uv.a, C = o.colr.a, F = o.surf.a;
    for (let i = 0; i < n; i++) {
      const j = i * 3, q = i * 4;
      this.s = { r: C[j] * k, g: C[j + 1] * k, b: C[j + 2] * k, rough: F[q], metal: F[q + 1], emit: F[q + 2], pat: F[q + 3] };
      this.light = [o.lit[i * 5 + 1], o.lit[i * 5 + 2] * this.ao, o.lit[i * 5 + 3] * this.gain, Math.max(o.lit[i * 5 + 4], this.warm)];
      this.vert(P_[j], P_[j + 1], P_[j + 2], N[j], N[j + 1], N[j + 2], U[i * 2], U[i * 2 + 1]);
    }
    for (let i = 0; i < o.ni; i += 3) this.tri(base + o.idx[i], base + o.idx[i + 1], base + o.idx[i + 2]);
    this.s = keep; this.light = kl;
    return this;
  }
  geo() {
    const lit = this.lit; this.lit = [];
    const g = this.build(); this.lit = lit;
    const a = g.attributes.aLight.array as Uint8Array, c = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
    for (let i = 0; i < lit.length; i += 5) {
      const o = lit[i] * 4;
      a[o] = c(lit[i + 1] * 255); a[o + 1] = c(lit[i + 2] * 255); a[o + 2] = c(lit[i + 3] * 100); a[o + 3] = c(lit[i + 4] * 255);
    }
    return g;
  }
}

/** Quad facing along `n`. Coincident corners collapse to a triangle, so every normal stays valid. */
export function face(b: Batch, a: V3, c1: V3, c: V3, d: V3, n: V3, uv?: Rect) {
  // Newell normal over the diagonals survives one collapsed edge.
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - c1[0], vy = d[1] - c1[1], vz = d[2] - c1[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (!(l > 1e-10)) return b;
  const flip = nx * n[0] + ny * n[1] + nz * n[2] < 0, k = (flip ? -1 : 1) / l;
  nx *= k; ny *= k; nz *= k;
  const same = (p: V3, q: V3) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 1e-6;
  const [u0, v0, u1, v1] = uv ?? [0, 0, Math.max(Math.hypot(c1[0] - a[0], c1[1] - a[1], c1[2] - a[2]), Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2])), Math.max(Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), Math.hypot(c[0] - c1[0], c[1] - c1[1], c[2] - c1[2]))];
  const pts = [a, c1, c, d], T = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], ids: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (same(pts[i], pts[(i + 1) % 4])) continue;
    ids.push(b.vert(pts[i][0], pts[i][1], pts[i][2], nx, ny, nz, T[i][0], T[i][1]));
  }
  if (flip) ids.reverse();
  for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0], ids[i], ids[i + 1]);
  return b;
}

/** Bevelled box. `lo` also bevels the bottom; `caps` 1 top, 2 bottom. */
export function bbox(b: Batch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0.015, caps = 1) {
  c = Math.min(c, (x1 - x0) / 3, (y1 - y0) / 3, (z1 - z0) / 3);
  if (c < 0.003) return b.box(x0, y0, z0, x1, y1, z1, (caps & 1 ? '' : 'Y') + (caps & 2 ? '' : 'y'));
  const ring = (i: number): [number, number][] => [[x1 - c - i * 0.4, z0 + i], [x1 - i, z0 + c + i * 0.4], [x1 - i, z1 - c - i * 0.4], [x1 - c - i * 0.4, z1 - i], [x0 + c + i * 0.4, z1 - i], [x0 + i, z1 - c - i * 0.4], [x0 + i, z0 + c + i * 0.4], [x0 + c + i * 0.4, z0 + i]];
  const o = ring(0), t = ring(c), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const ya = caps & 2 ? y0 + c : y0, yb = caps & 1 ? y1 - c : y1;
  for (let i = 0; i < 8; i++) {
    const a = o[i], d = o[(i + 1) % 8], e = t[(i + 1) % 8], f = t[i];
    const n: V3 = [(a[0] + d[0]) / 2 - mx, 0, (a[1] + d[1]) / 2 - mz], l = Math.hypot(n[0], n[2]);
    face(b, [a[0], ya, a[1]], [d[0], ya, d[1]], [d[0], yb, d[1]], [a[0], yb, a[1]], n);
    if (caps & 1) face(b, [a[0], yb, a[1]], [d[0], yb, d[1]], [e[0], y1, e[1]], [f[0], y1, f[1]], [n[0], l, n[2]]);
    if (caps & 2) face(b, [a[0], ya, a[1]], [d[0], ya, d[1]], [e[0], y0, e[1]], [f[0], y0, f[1]], [n[0], -l, n[2]]);
  }
  const fan = (r: [number, number][], y: number, s: number) => {
    const k = b.count;
    for (const p of r) b.vert(p[0], y, p[1], 0, s, 0, p[0], p[1]);
    for (let i = 1; i < 7; i++) s > 0 ? b.tri(k, k + i + 1, k + i) : b.tri(k, k + i, k + i + 1);
  };
  if (caps & 1) fan(t, y1, 1);
  if (caps & 2) fan(t, y0, -1);
  return b;
}
export const cbox = (b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, c = 0.015, caps = 1) => bbox(b, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, c, caps);

/** Textured panel in local XY facing +Z, bottom-left at x,y. */
export const panel = (b: Batch, r: Rect, x: number, y: number, w: number, h: number, z = 0) => b.quad([x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], r);

/** Smooth parametric surface with normals from the samples. Faces along cross(du, dv) unless flipped. */
export function surf(b: G, nu: number, nv: number, f: (u: number, v: number) => V3, o: { flip?: boolean; wrap?: boolean; uv?: (u: number, v: number) => [number, number]; ao?: (u: number, v: number) => number; col?: (u: number, v: number) => void } = {}) {
  const pts: V3[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
  const at = (i: number, j: number) => pts[Math.max(0, Math.min(nv, j)) * (nu + 1) + (o.wrap ? (i + nu) % nu : Math.max(0, Math.min(nu, i)))];
  const base = b.count, keep = b.light!, s = o.flip ? -1 : 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = at(i, j), a = at(i - 1, j), c = at(i + 1, j), d = at(i, j - 1), e = at(i, j + 1);
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - d[0], vy = e[1] - d[1], vz = e[2] - d[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-12) { nx = -vx; ny = -vy; nz = -vz; if (j === 0) { nx = -nx; ny = -ny; nz = -nz; } if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-12) ny = 1; }
    const u = i / nu, v = j / nv, t = o.uv ? o.uv(u, v) : [u, v];
    if (o.ao) b.light = [keep[0], keep[1] * o.ao(u, v), keep[2], keep[3]];
    o.col?.(u, v);
    b.vert(p[0], p[1], p[2], nx * s, ny * s, nz * s, t[0], t[1]);
  }
  b.light = keep;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = base + j * (nu + 1) + i, m = k + nu + 1;
    if (o.flip) { b.tri(k, m + 1, k + 1); b.tri(k, m, m + 1); } else { b.tri(k, k + 1, m + 1); b.tri(k, m + 1, m); }
  }
}

/** Tube through points [x,y,z,r]. */
export function pipe(b: G, p: number[][], seg = 6, flat = 1) {
  const n = p.length, fr: number[][] = [];
  let ax = 0, ay = 0, az = 1;
  for (let i = 0; i < n; i++) {
    const s = p[Math.max(0, i - 1)], e = p[Math.min(n - 1, i + 1)];
    let dx = e[0] - s[0], dy = e[1] - s[1], dz = e[2] - s[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    if (i === 0 && Math.abs(dz) > 0.9) { ax = 1; az = 0; }
    const k = ax * dx + ay * dy + az * dz; ax -= dx * k; ay -= dy * k; az -= dz * k;
    const m = Math.hypot(ax, ay, az) || 1; ax /= m; ay /= m; az /= m;
    fr.push([ax, ay, az, dy * az - dz * ay, dz * ax - dx * az, dx * ay - dy * ax]);
  }
  surf(b, seg, n - 1, (u, v) => {
    const i = Math.round(v * (n - 1)), q = p[i], F = fr[i], t = u * Math.PI * 2, c = Math.cos(t) * q[3] * flat, s = Math.sin(t) * q[3];
    return [q[0] + F[0] * c + F[3] * s, q[1] + F[1] * c + F[4] * s, q[2] + F[2] * c + F[5] * s];
  }, { wrap: true });
}

export function orb(b: G, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 10, rows = 6) {
  surf(b, seg, rows, (u, v) => { const t = u * Math.PI * 2, a = (v - 0.5) * Math.PI, c = Math.max(0.01, Math.cos(a)); return [x + Math.cos(t) * c * rx, y + Math.sin(a) * ry, z - Math.sin(t) * c * rz]; }, { wrap: true });
}

/** Cushion-like rounded box standing on y. */
export function pillow(b: G, x: number, y: number, z: number, w: number, h: number, d: number, puff = 0.02, seg = 16) {
  const sp = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.28);
  const rows = [[0.9, 0], [1, 0.25], [1, 0.7], [0.95, 0.95], [0.8, 1], [0.4, 1 + puff / h], [0.02, 1 + (puff * 0.6) / h]];
  surf(b, seg, rows.length - 1, (u, v) => {
    const [k, hh] = rows[Math.round(v * (rows.length - 1))], t = (u + 0.5 / seg) * Math.PI * 2;
    return [x + (sp(Math.cos(t)) * k * w) / 2, y + hh * h, z - (sp(Math.sin(t)) * k * d) / 2];
  }, { wrap: true, ao: (_u, v) => 0.55 + 0.45 * Math.min(1, v * 3) });
}

/** Pleated cloth hanging from y1 to y0 along local X at z. */
export function drape(b: G, x0: number, x1: number, y0: number, y1: number, z: number, pitch = 0.12, amp = 0.025) {
  const n = Math.max(2, Math.round((x1 - x0) / pitch));
  surf(b, n * 3, 2, (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + Math.sin(u * n * Math.PI * 2) * amp * (1.3 - v * 0.8) + (1 - v) * 0.02],
    { uv: (u, v) => [u * (x1 - x0), v * (y1 - y0)], ao: (u, v) => (0.6 + 0.4 * v) * (0.8 + 0.2 * Math.sin(u * n * Math.PI * 2)) });
}

/** One lotus petal rising from radius r0 at y0, in direction angle a. */
export function petal(b: G, a: number, r0: number, y0: number, r1: number, y1: number, w: number, bulge = 0.3, nu = 4, nv = 4, col?: (u: number, v: number) => void) {
  const ca = Math.cos(a), sa = Math.sin(a), L = Math.hypot(r1 - r0, y1 - y0), nr = (y1 - y0) / L, ny = -(r1 - r0) / L;
  surf(b, nu, nv, (u, v) => {
    const s = u * 2 - 1, width = w * Math.pow(Math.sin(Math.PI * (0.15 + 0.85 * Math.pow(v, 0.85))), 0.7);
    const out = bulge * w * Math.sin(Math.PI * v) * (1 - s * s * 0.8) + 0.15 * w * v * v;
    const r = r0 + (r1 - r0) * v + nr * out, y = y0 + (y1 - y0) * v + ny * out, t = s * width;
    return [ca * r - sa * t, y, sa * r + ca * t];
  }, { flip: true, col, ao: (_u, v) => 0.5 + 0.5 * v, uv: (u, v) => [u * 2 - 1, v] });
}

export function instanced(g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[], name: string) {
  const mesh = new THREE.InstancedMesh(g, m, at.length);
  at.forEach((t, i) => mesh.setMatrixAt(i, t));
  mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
  mesh.name = name; mesh.matrixAutoUpdate = false;
  return mesh;
}
export const place = (x: number, y: number, z: number, ry = 0, s = 1) => new THREE.Matrix4().makeRotationY(ry).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z);
