import { ShapeUtils, Vector2 } from 'three';
import { clamp, signedArea, type Frame } from './geom';
import { SURFACE_ID, type SurfaceName } from './surfaces';
import type { Flat2, Poly } from './types';

/**
 * Growable indexed mesh. Vertex attributes:
 *  position 3, normal 3, uv 2 (metres for 'solid'; 0..1 atlas for custom channels),
 *  color 4 (linear tint rgb multiplied with the surface albedo, a = ambient occlusion 1 = open),
 *  surf 2 (surface id, glow strength 0..n).
 * Winding: counter-clockwise seen from the front.
 */
export interface MeshData {
  position: Float32Array; normal: Float32Array; uv: Float32Array; color: Float32Array; surf: Float32Array; index: Uint32Array;
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export class MeshBuilder {
  private p: number[] = []; private n: number[] = []; private t: number[] = []; private c: number[] = []; private m: number[] = []; private ix: number[] = [];
  /** current state applied to new vertices */
  r = 1; g = 1; b = 1; ao = 1; sid = 0; glow = 0;
  /** local -> world transform: translation, yaw (heading), uniform-ish scale */
  private ox = 0; private oy = 0; private oz = 0; private cs = 1; private sn = 0; private sx = 1; private sy = 1; private sz = 1;

  get vertexCount() { return this.p.length / 3; }
  get triCount() { return this.ix.length / 3; }

  /** Set surface, optional sRGB tint (multiplied) and ambient occlusion. */
  use(s: SurfaceName | number, tint = 0xffffff, ao = 1, glow = 0): this {
    this.sid = typeof s === 'number' ? s : SURFACE_ID[s];
    this.tint(tint); this.ao = ao; this.glow = glow;
    return this;
  }
  tint(hex: number): this { this.r = lin(((hex >> 16) & 255) / 255); this.g = lin(((hex >> 8) & 255) / 255); this.b = lin((hex & 255) / 255); return this; }
  place(x = 0, y = 0, z = 0, heading = 0, sx = 1, sy = sx, sz = sx): this {
    this.ox = x; this.oy = y; this.oz = z; this.cs = Math.cos(heading); this.sn = Math.sin(heading); this.sx = sx; this.sy = sy; this.sz = sz; return this;
  }
  reset(): this { return this.place(); }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, w = 0): number {
    x *= this.sx; y *= this.sy; z *= this.sz;
    this.p.push(this.ox + x * this.cs + z * this.sn, this.oy + y, this.oz - x * this.sn + z * this.cs);
    this.n.push(nx * this.cs + nz * this.sn, ny, -nx * this.sn + nz * this.cs);
    this.t.push(u, w); this.c.push(this.r, this.g, this.b, this.ao); this.m.push(this.sid, this.glow);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.ix.push(a, b, c); }

  /** Flat quad a-b-c-d, counter-clockwise from the front. UVs from edge lengths (metres). */
  quad(a: ArrayLike<number>, b: ArrayLike<number>, c: ArrayLike<number>, d: ArrayLike<number>, uvs?: ArrayLike<number>) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-10) return;
    nx /= l; ny /= l; nz /= l;
    const lu = Math.hypot(ux, uy, uz), lv = Math.hypot(vx, vy, vz);
    const q = uvs ?? [0, 0, lu, 0, lu, lv, 0, lv];
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, q[0], q[1]);
    this.v(b[0], b[1], b[2], nx, ny, nz, q[2], q[3]);
    this.v(c[0], c[1], c[2], nx, ny, nz, q[4], q[5]);
    this.v(d[0], d[1], d[2], nx, ny, nz, q[6], q[7]);
    this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** Box centred at (x, z) with its base at y. Width w along X, depth d along Z. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bottom = false) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
    const A = [x0, y, z1], B = [x1, y, z1], C = [x1, y1, z1], D = [x0, y1, z1], E = [x1, y, z0], F = [x0, y, z0], G = [x0, y1, z0], H = [x1, y1, z0];
    this.quad(A, B, C, D); this.quad(B, E, H, C); this.quad(E, F, G, H); this.quad(F, A, D, G); this.quad(D, C, H, G);
    if (bottom) this.quad(F, E, B, A);
  }

  /** Vertical cylinder/cone with base at y. */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 10, cap = true) {
    this.tube([x, y, z], [x, y + h, z], r0, r1, seg, cap);
  }

  /** Cylinder between two points. */
  tube(a: ArrayLike<number>, b: ArrayLike<number>, r0: number, r1 = r0, seg = 8, cap = false) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz); if (L < 1e-6) return;
    dx /= L; dy /= L; dz /= L;
    let ux = 0, uy = 0, uz = 0;
    if (Math.abs(dy) < 0.9) { ux = -dz; uz = dx; } else { ux = dy; uy = -dx; }
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
    const base = this.vertexCount;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const nx = ux * c + wx * s, ny = uy * c + wy * s, nz = uz * c + wz * s;
      this.v(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz, t * r0, 0);
      this.v(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, t * r0, L);
      if (i < seg) { const k = base + i * 2; this.ix.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    }
    if (cap && r1 > 0) {
      const c0 = this.v(b[0], b[1], b[2], dx, dy, dz);
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        this.v(b[0] + (ux * c + wx * s) * r1, b[1] + (uy * c + wy * s) * r1, b[2] + (uz * c + wz * s) * r1, dx, dy, dz, c * r1, s * r1);
        if (i < seg) this.ix.push(c0, c0 + 1 + i, c0 + 2 + i);
      }
    }
  }

  /**
   * Extrude a cross-section along frames. `profile` = [[lat, dy], ...] ordered from RIGHT to LEFT
   * across the top (increasing lat) so faces point outward/up. Each profile segment is flat shaded.
   * With `uvLat` u = lat, otherwise u runs along the profile; v = distance along the path.
   */
  sweep(fr: Frame[], profile: [number, number][] | ((f: Frame, i: number) => [number, number][]), uvLat = false) {
    if (fr.length < 2) return;
    const prof = fr.map((f, i) => (typeof profile === 'function' ? profile(f, i) : profile));
    const segs = prof[0].length - 1;
    const along: number[] = [0];
    for (let k = 0; k < segs; k++) along.push(along[k] + Math.hypot(prof[0][k + 1][0] - prof[0][k][0], prof[0][k + 1][1] - prof[0][k][1]));
    for (let k = 0; k < segs; k++) {
      const base = this.vertexCount;
      for (let i = 0; i < fr.length; i++) {
        const f = fr[i], [l0, y0] = prof[i][k], [l1, y1] = prof[i][k + 1];
        const dl = l1 - l0, dy = y1 - y0, L = Math.hypot(dl, dy) || 1;
        // outward normal in (lat, y) = (-dy, dl)
        const nl = -dy / L, ny = dl / L, lx = f.dz, lz = -f.dx;
        this.v(f.x + lx * l0, f.y + y0, f.z + lz * l0, lx * nl, ny, lz * nl, uvLat ? l0 : along[k], f.s);
        this.v(f.x + lx * l1, f.y + y1, f.z + lz * l1, lx * nl, ny, lz * nl, uvLat ? l1 : along[k + 1], f.s);
        if (i < fr.length - 1) { const q = base + i * 2; this.ix.push(q, q + 2, q + 3, q, q + 3, q + 1); }
      }
    }
  }

  /** Horizontal (or height-mapped) polygon facing up, world-space UVs. */
  poly(poly: Poly | Flat2, y: number | ((x: number, z: number) => number), down = false) {
    const { pts, tris } = triangulate(Array.isArray(poly) ? { ring: poly, holes: [] } : poly);
    const base = this.vertexCount, ny = down ? -1 : 1;
    for (let i = 0; i < pts.length; i += 2) this.v(pts[i], typeof y === 'number' ? y : y(pts[i], pts[i + 1]), pts[i + 1], 0, ny, 0, pts[i], -pts[i + 1]);
    for (let i = 0; i < tris.length; i += 3) down ? this.tri(base + tris[i], base + tris[i + 2], base + tris[i + 1]) : this.tri(base + tris[i], base + tris[i + 1], base + tris[i + 2]);
  }

  /** Extruded prism with outward walls and a top cap. */
  prism(ring: Flat2, y0: number, y1: number, cap = true) {
    const r = ring;
    let u = 0;
    const n = r.length, flip = signedArea(r) > 0;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, L = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
      const a = [r[i], y0, r[i + 1]], b = [r[j], y0, r[j + 1]], c = [r[j], y1, r[j + 1]], d = [r[i], y1, r[i + 1]];
      const uv = [u, 0, u + L, 0, u + L, y1 - y0, u, y1 - y0];
      if (flip) this.quad(b, a, d, c, uv); else this.quad(a, b, c, d, uv);
      u += L;
    }
    if (cap) this.poly(ring, y1);
  }

  /** Append finished mesh data under the current transform and tint. */
  append(m: MeshData) {
    const base = this.vertexCount, n = m.position.length / 3;
    for (let i = 0; i < n; i++) {
      const k = i * 3, x = m.position[k] * this.sx, y = m.position[k + 1] * this.sy, z = m.position[k + 2] * this.sz;
      const nx = m.normal[k], ny = m.normal[k + 1], nz = m.normal[k + 2];
      this.p.push(this.ox + x * this.cs + z * this.sn, this.oy + y, this.oz - x * this.sn + z * this.cs);
      this.n.push(nx * this.cs + nz * this.sn, ny, -nx * this.sn + nz * this.cs);
      this.t.push(m.uv[i * 2], m.uv[i * 2 + 1]);
      this.c.push(m.color[i * 4] * this.r, m.color[i * 4 + 1] * this.g, m.color[i * 4 + 2] * this.b, m.color[i * 4 + 3] * this.ao);
      this.m.push(m.surf[i * 2], m.surf[i * 2 + 1] || this.glow);
    }
    for (let i = 0; i < m.index.length; i++) this.ix.push(base + m.index[i]);
  }

  /** Multiply AO of vertices added since `from` by a world-height ramp (contact darkening). */
  groundAO(from: number, y0: number, h = 1, min = 0.55) {
    for (let i = from; i < this.vertexCount; i++) this.c[i * 4 + 3] *= min + (1 - min) * clamp((this.p[i * 3 + 1] - y0) / h, 0, 1);
  }

  build(): MeshData {
    return { position: new Float32Array(this.p), normal: new Float32Array(this.n), uv: new Float32Array(this.t), color: new Float32Array(this.c), surf: new Float32Array(this.m), index: new Uint32Array(this.ix) };
  }
}

/** Triangulate a polygon. Returned triangles face +Y. */
export function triangulate(poly: Poly): { pts: Flat2; tris: number[] } {
  const conv = (r: Flat2) => { const o: Vector2[] = []; for (let i = 0; i < r.length; i += 2) o.push(new Vector2(r[i], r[i + 1])); return o; };
  if (poly.ring.length < 6) return { pts: [], tris: [] };
  const contour = conv(poly.ring), holes = poly.holes.filter((h) => h.length >= 6).map(conv);
  const faces = ShapeUtils.triangulateShape(contour, holes);
  const pts: number[] = [];
  for (const v of contour.concat(...holes)) pts.push(v.x, v.y);
  const tris: number[] = [];
  for (const [a, b, c] of faces) {
    const cr = (pts[b * 2] - pts[a * 2]) * (pts[c * 2 + 1] - pts[a * 2 + 1]) - (pts[c * 2] - pts[a * 2]) * (pts[b * 2 + 1] - pts[a * 2 + 1]);
    if (cr < 0) tris.push(a, b, c); else tris.push(a, c, b);
  }
  return { pts, tris };
}

export function mergeMeshes(list: MeshData[]): MeshData {
  if (list.length === 1) return list[0];
  const nv = list.reduce((s, m) => s + m.position.length / 3, 0), ni = list.reduce((s, m) => s + m.index.length, 0);
  const o: MeshData = { position: new Float32Array(nv * 3), normal: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), color: new Float32Array(nv * 4), surf: new Float32Array(nv * 2), index: new Uint32Array(ni) };
  let v = 0, i = 0;
  for (const m of list) {
    o.position.set(m.position, v * 3); o.normal.set(m.normal, v * 3); o.uv.set(m.uv, v * 2); o.color.set(m.color, v * 4); o.surf.set(m.surf, v * 2);
    for (let k = 0; k < m.index.length; k++) o.index[i + k] = m.index[k] + v;
    v += m.position.length / 3; i += m.index.length;
  }
  return o;
}
