// Modelling helpers for the detailed kit: lathed, bevelled and swept solids with baked self-occlusion.
// Same frame as ../shape: front faces -Z, the viewer's right is -X.
import { MeshBuilder, type MeshData } from '../../kit/mesh';
import { SURFACE_ID, type SurfaceName } from '../../kit/surfaces';

type V = ArrayLike<number>;

/** Tessellation multiplier for the model being built; above 1 on the high tiers. */
let fine = 1;
export const finer = () => fine > 1;
const segs = (n: number) => (fine > 1 && n > 4 ? Math.round(n * fine) : n);
const ids = SURFACE_ID as Record<string, number>;
/** Shared scanned surfaces when the materials set has them. */
export const GALV = ids.galvanised ?? SURFACE_ID.steel;
export const COAT = ids.paintedMetal ?? SURFACE_ID.paint;
export const HAS_GALV = ids.galvanised !== undefined;

export function mat(m: MeshBuilder, s: SurfaceName | number, tint = 0xffffff, ao = 1, k = 1) {
  m.use(s, tint, ao);
  if (k !== 1) { m.r *= k; m.g *= k; m.b *= k; }
  return m;
}
/** Galvanised steel. Plain `steel` is a dark mirror, so fall back to a grey coating. */
export const galv = (m: MeshBuilder, ao = 1, k = 1) => (HAS_GALV ? mat(m, GALV, 0xffffff, ao, k) : mat(m, 'paintWorn', 0xc4c8cc, ao, k));
export const alu = (m: MeshBuilder, ao = 1) => mat(m, 'paintWorn', 0xc9ccce, ao);

/** Quad whose winding follows the wanted normal. */
export function face(m: MeshBuilder, a: V, b: V, c: V, d: V, n: V) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const s = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (s >= 0) m.quad(a, b, c, d); else m.quad(a, d, c, b);
}
function tri(m: MeshBuilder, a: V, b: V, c: V, n: V) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1, f = nx * n[0] + ny * n[1] + nz * n[2] < 0 ? -1 : 1;
  nx = (nx / l) * f; ny = (ny / l) * f; nz = (nz / l) * f;
  const k = m.v(a[0], a[1], a[2], nx, ny, nz, a[0] + a[2], a[1]);
  m.v(b[0], b[1], b[2], nx, ny, nz, b[0] + b[2], b[1]); m.v(c[0], c[1], c[2], nx, ny, nz, c[0] + c[2], c[1]);
  if (f > 0) m.tri(k, k + 1, k + 2); else m.tri(k, k + 2, k + 1);
}

/**
 * Surface of revolution about the vertical axis through (x, z). `prof` is [radius, y, ao?] from bottom to top.
 * Each profile span is creased; `smooth` blends normals across spans.
 */
export function lathe(m: MeshBuilder, prof: number[][], seg: number, x = 0, z = 0, smooth = false, rot = 0) {
  const ao = m.ao; seg = segs(seg);
  const nrm = (i: number) => { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
  let v = 0;
  for (let i = 0; i + 1 < prof.length; i++) {
    const n = nrm(i), len = Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
    if (len < 1e-6) continue;
    const mix = (j: number) => { if (!smooth || j < 0 || j + 1 >= prof.length) return n; const o = nrm(j); const a = n[0] + o[0], b = n[1] + o[1], l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
    const A = mix(i - 1), B = mix(i + 1), k = m.vertexCount, p = prof[i], q = prof[i + 1];
    for (let s = 0; s <= seg; s++) {
      const t = rot + (s / seg) * Math.PI * 2, c = Math.cos(t), d = -Math.sin(t);
      m.ao = ao * (p[2] ?? 1); m.v(x + c * p[0], p[1], z + d * p[0], c * A[0], A[1], d * A[0], t * p[0], v);
      m.ao = ao * (q[2] ?? 1); m.v(x + c * q[0], q[1], z + d * q[0], c * B[0], B[1], d * B[0], t * p[0], v + len);
      if (s < seg) { const j = k + s * 2; m.tri(j, j + 2, j + 3); m.tri(j, j + 3, j + 1); }
    }
    v += len;
  }
  m.ao = ao;
}

/** Revolution about the Z axis through (x, y). `prof` is [radius, z, ao?], ordered so the outside runs from +Z to -Z. */
export function latheZ(m: MeshBuilder, prof: number[][], seg: number, x = 0, y = 0) {
  const ao = m.ao; seg = segs(seg);
  for (let i = 0; i + 1 < prof.length; i++) {
    const p = prof[i], q = prof[i + 1], dr = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dr, dz);
    if (l < 1e-6) continue;
    const nr = -dz / l, nz = dr / l, k = m.vertexCount;
    for (let s = 0; s <= seg; s++) {
      const t = (s / seg) * Math.PI * 2, c = Math.cos(t), d = Math.sin(t);
      m.ao = ao * (p[2] ?? 1); m.v(x + c * p[0], y + d * p[0], p[1], c * nr, d * nr, nz, c * p[0], d * p[0]);
      m.ao = ao * (q[2] ?? 1); m.v(x + c * q[0], y + d * q[0], q[1], c * nr, d * nr, nz, c * q[0], d * q[0]);
      if (s < seg) { const j = k + s * 2; m.tri(j, j + 3, j + 2); m.tri(j, j + 1, j + 3); }
    }
  }
  m.ao = ao;
}

/** Box centred at (x, y, z) with chamfered edges. */
export function bbox(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, b = 0.01) {
  if (b <= 0) { m.box(x, y - h / 2, z, w, h, d, true); return; }
  const H = [w / 2, h / 2, d / 2], C = [x, y, z];
  b = Math.min(b, w / 2.2, h / 2.2, d / 2.2);
  // corner point on the face of `axis`
  const P = (s: number[], axis: number) => [0, 1, 2].map((i) => C[i] + s[i] * (i === axis ? H[i] : H[i] - b));
  for (let a = 0; a < 3; a++) for (const sg of [-1, 1]) {
    const u = (a + 1) % 3, v = (a + 2) % 3, n = [0, 0, 0]; n[a] = sg;
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const s = [0, 0, 0]; s[a] = sg; s[u] = i; s[v] = j; return P(s, a); });
    face(m, q[0], q[1], q[2], q[3], n);
  }
  for (let a = 0; a < 3; a++) for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const u = (a + 1) % 3, v = (a + 2) % 3, s0 = [0, 0, 0], s1 = [0, 0, 0], n = [0, 0, 0];
    s0[a] = -1; s1[a] = 1; s0[u] = s1[u] = n[u] = i; s0[v] = s1[v] = n[v] = j;
    face(m, P(s0, u), P(s1, u), P(s1, v), P(s0, v), n);
  }
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) { const s = [i, j, k]; tri(m, P(s, 0), P(s, 1), P(s, 2), s); }
}

/** Inset a convex CCW outline by d. */
export function inset(ring: number[][], d: number): number[][] {
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
    const n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2], k = d / Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

function cap(m: MeshBuilder, ring: number[][], z: number, nz: number) {
  const k = m.vertexCount;
  for (const p of ring) m.v(p[0], p[1], z, 0, 0, nz, p[0], p[1]);
  for (let i = 1; i < ring.length - 1; i++) nz > 0 ? m.tri(k, k + i, k + i + 1) : m.tri(k, k + i + 1, k + i);
}
/** Skin between two outlines of equal count. */
export function skin(m: MeshBuilder, A: number[][], za: number, B: number[][], zb: number, aoA = 1, aoB = 1, smooth = false) {
  const n = A.length, ao = m.ao;
  let cx = 0, cy = 0; for (const p of A) { cx += p[0] / n; cy += p[1] / n; }
  let u = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = A[j][0] - A[i][0], ey = A[j][1] - A[i][1], l = Math.hypot(ex, ey);
    if (l < 1e-7) continue;
    const ox = ey / l, oy = -ex / l;
    const a = [A[i][0], A[i][1], za], b = [A[j][0], A[j][1], za], c = [B[j][0], B[j][1], zb], d = [B[i][0], B[i][1], zb];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = ey * vz, ny = -ex * vz, nz = ex * vy - ey * vx; const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    // outward for a CCW ring going from front (za) to back (zb)
    const f = zb >= za ? 1 : -1; nx *= f; ny *= f; nz *= f;
    if (Math.abs(zb - za) < 1e-6) { nx = 0; ny = 0; nz = (vx * ox + vy * oy) > 0 ? -1 : 1; }
    const N = (p: number[]) => { if (!smooth) return [nx, ny, nz]; const rx = p[0] - cx, ry = p[1] - cy, rl = Math.hypot(rx, ry) || 1, s = Math.hypot(nx, ny); return [(rx / rl) * s, (ry / rl) * s, nz]; };
    const k = m.vertexCount, L = Math.hypot(vx, vy, vz);
    const put = (p: number[], o: number[], uu: number, vv: number, q: number) => { const N3 = N(o); m.ao = ao * q; m.v(p[0], p[1], p[2], N3[0], N3[1], N3[2], uu, vv); };
    put(a, A[i], u, 0, aoA); put(b, A[j], u + l, 0, aoA); put(c, A[j], u + l, L, aoB); put(d, A[i], u, L, aoB);
    if (f > 0) { m.tri(k, k + 1, k + 2); m.tri(k, k + 2, k + 3); } else { m.tri(k, k + 2, k + 1); m.tri(k, k + 3, k + 2); }
    u += l;
  }
  m.ao = ao;
}

/** Extruded convex outline between z0 (front) and z1 (back) with chamfered rims. */
export function plate(m: MeshBuilder, ring: number[][], z0: number, z1: number, b = 0.005, caps: 'both' | 'back' | 'front' = 'both', smooth = false) {
  const I = b > 0 ? inset(ring, b) : ring;
  if (b > 0) { skin(m, I, z0, ring, z0 + b, 1, 1, smooth); skin(m, ring, z0 + b, ring, z1 - b, 1, 1, smooth); skin(m, ring, z1 - b, I, z1, 1, 1, smooth); }
  else skin(m, ring, z0, ring, z1, 1, 1, smooth);
  if (caps !== 'back') cap(m, I, z0, -1);
  if (caps !== 'front') cap(m, I, z1, 1);
}

/** Raised rim around an outline, standing proud of z toward -Z. */
export function rim(m: MeshBuilder, ring: number[][], z: number, w: number, h: number, smooth = false) {
  const I = inset(ring, w);
  skin(m, I, z - h, ring, z - h * 0.4, 1, 1, smooth);
  skin(m, ring, z - h * 0.4, ring, z + 0.004, 1, 1, smooth);
  // inner wall
  const n = I.length;
  for (let i = 0; i < n; i++) {
    const a = I[i], b = I[(i + 1) % n];
    face(m, [a[0], a[1], z - h], [b[0], b[1], z - h], [b[0], b[1], z + 0.002], [a[0], a[1], z + 0.002], [-(b[1] - a[1]), b[0] - a[0], 0]);
  }
}

/** Smooth tube through points, with a radius per point. */
export function pipe(m: MeshBuilder, pts: number[][], r: number | number[], seg = 8, capEnd = false) {
  seg = segs(seg);
  const n = pts.length, R = (i: number) => (typeof r === 'number' ? r : r[i]);
  let up = [0, 1, 0], len = 0;
  const k = m.vertexCount;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(t[0], t[1], t[2]) || 1; t = t.map((v) => v / tl);
    if (i === 0 && Math.abs(t[1]) > 0.9) up = [1, 0, 0];
    let u = [up[1] * t[2] - up[2] * t[1], up[2] * t[0] - up[0] * t[2], up[0] * t[1] - up[1] * t[0]]; const ul = Math.hypot(u[0], u[1], u[2]) || 1; u = u.map((v) => v / ul);
    up = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    if (i) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
    for (let s = 0; s <= seg; s++) {
      const an = (s / seg) * Math.PI * 2, c = Math.cos(an), d = Math.sin(an), N = [0, 1, 2].map((q) => u[q] * c + up[q] * d), rr = R(i);
      m.v(pts[i][0] + N[0] * rr, pts[i][1] + N[1] * rr, pts[i][2] + N[2] * rr, N[0], N[1], N[2], an * rr, len);
      if (i && s < seg) { const j = k + (i - 1) * (seg + 1) + s, o = j + seg + 1; m.tri(j, j + 1, o + 1); m.tri(j, o + 1, o); }
    }
    if (capEnd && i === n - 1) {
      const c0 = m.v(pts[i][0], pts[i][1], pts[i][2], t[0], t[1], t[2]);
      for (let s = 0; s <= seg; s++) { const an = (s / seg) * Math.PI * 2, c = Math.cos(an) * R(i), d = Math.sin(an) * R(i); m.v(pts[i][0] + u[0] * c + up[0] * d, pts[i][1] + u[1] * c + up[1] * d, pts[i][2] + u[2] * c + up[2] * d, t[0], t[1], t[2]); if (s) m.tri(c0, c0 + s, c0 + s + 1); }
    }
  }
}

/** Quadratic curve through a control point. */
export function bend(a: number[], c: number[], b: number[], n: number): number[][] {
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, s = 1 - t; return [0, 1, 2].map((q) => s * s * a[q] + 2 * s * t * c[q] + t * t * b[q]); });
}

/** Cutaway visor with wall thickness over a lens at (x, y). */
export function visor(m: MeshBuilder, x: number, y: number, z: number, r: number, depth: number, seg: number, th = 0.008) {
  seg = segs(seg);
  const a0 = -0.18 * Math.PI, a1 = 1.18 * Math.PI, ao = m.ao;
  const L = (s: number) => depth * (0.3 + 0.7 * Math.max(0, s) ** 0.8);
  for (const side of [1, -1]) {
    const k = m.vertexCount, rr = side > 0 ? r + th : r;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a);
      m.ao = ao * (side > 0 ? 0.8 : 0.35); m.v(x + c * rr, y + s * rr, z, c * side, s * side, 0, a * r, 0);
      m.ao = ao * (side > 0 ? 1 : 0.8); m.v(x + c * (rr + 0.006), y + s * (rr + 0.006), z - L(s), c * side, s * side, 0, a * r, L(s));
      if (i < seg) { const q = k + i * 2; if (side > 0) { m.tri(q, q + 1, q + 3); m.tri(q, q + 3, q + 2); } else { m.tri(q, q + 3, q + 1); m.tri(q, q + 2, q + 3); } }
    }
  }
  m.ao = ao;
  if (th > 0) {
    const k = m.vertexCount;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a), zz = z - L(s);
      m.v(x + c * (r + 0.006), y + s * (r + 0.006), zz, 0, 0, -1); m.v(x + c * (r + th + 0.006), y + s * (r + th + 0.006), zz, 0, 0, -1);
      if (i < seg) { const q = k + i * 2; m.tri(q, q + 3, q + 2); m.tri(q, q + 1, q + 3); }
    }
  }
}

/** Hex bolt head standing on y. */
export function bolt(m: MeshBuilder, x: number, y: number, z: number, r = 0.018) {
  lathe(m, [[r, y, 0.6], [r, y + r * 1.2], [r * 0.4, y + r * 1.4, 0.8], [0, y + r * 2.2]], 6, x, z);
}

/**
 * Bake fine self-occlusion into vertex AO by marching a few rays per vertex through a voxelised copy.
 * `ground` adds contact darkening from the plane y = 0.
 */
export function bakeAO(d: MeshData, reach = 0.35, strength = 0.75, ground = false): MeshData {
  const P = d.position, N = d.normal, I = d.index, nv = P.length / 3;
  if (!nv) return d;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < lo[a]) lo[a] = P[i]; if (P[i] > hi[a]) hi[a] = P[i]; }
  const cell = Math.max(reach / 7, (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])) / 120);
  const dim = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / cell) + 3), G = new Uint8Array(dim[0] * dim[1] * dim[2]);
  const at = (x: number, y: number, z: number) => {
    const i = Math.floor((x - lo[0]) / cell) + 1, j = Math.floor((y - lo[1]) / cell) + 1, k = Math.floor((z - lo[2]) / cell) + 1;
    return i < 0 || j < 0 || k < 0 || i >= dim[0] || j >= dim[1] || k >= dim[2] ? -1 : (k * dim[1] + j) * dim[0] + i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const n = Math.min(24, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / (cell * 0.8)) || 1);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) G[at(P[a] + (ux * i + vx * j) / n, P[a + 1] + (uy * i + vy * j) / n, P[a + 2] + (uz * i + vz * j) / n)] = 1;
  }
  const D: number[][] = [];
  for (let i = 0; i < 14; i++) { const y = 1 - (2 * (i + 0.5)) / 14, r = Math.sqrt(1 - y * y), t = i * 2.4; D.push([Math.cos(t) * r, y, Math.sin(t) * r]); }
  for (let v = 0; v < nv; v++) {
    const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
    const ox = P[v * 3] + nx * cell * 1.6, oy = P[v * 3 + 1] + ny * cell * 1.6, oz = P[v * 3 + 2] + nz * cell * 1.6;
    let occ = 0, tot = 0;
    for (const q of D) {
      const w = q[0] * nx + q[1] * ny + q[2] * nz;
      if (w < 0.25) continue;
      tot += w;
      for (let s = cell; s < reach; s += cell) {
        const y = oy + q[1] * s;
        if (ground && y < 0) { occ += w * (1 - s / reach) * 0.8; break; }
        const g = at(ox + q[0] * s, y, oz + q[2] * s);
        if (g < 0) break;
        if (G[g]) { occ += w * (1 - (s / reach) * 0.7); break; }
      }
    }
    if (tot) d.color[v * 4 + 3] *= 1 - strength * (occ / tot);
  }
  return d;
}

/** Weathering: darken and warm vertices toward the foot, with a little variation. */
export function grime(d: MeshData, h = 0.8, k = 0.45): MeshData {
  for (let v = 0; v < d.position.length / 3; v++) {
    const x = d.position[v * 3], y = d.position[v * 3 + 1], z = d.position[v * 3 + 2];
    const t = Math.max(0, 1 - Math.max(0, y) / (h * (0.8 + 0.3 * Math.sin(Math.atan2(z, x) * 3 + 1)))) ** 1.5 * k;
    d.color[v * 4] *= 1 - t * 0.75; d.color[v * 4 + 1] *= 1 - t * 0.9; d.color[v * 4 + 2] *= 1 - t * 1.1;
  }
  return d;
}

/** Weathering of housings: pale dust settles on upward faces and patches of the moulding fade unevenly. */
export function dust(d: MeshData, k = 1): MeshData {
  for (let v = 0; v < d.position.length / 3; v++) {
    const x = d.position[v * 3], y = d.position[v * 3 + 1], z = d.position[v * 3 + 2], up = Math.max(0, d.normal[v * 3 + 1]);
    const n = 0.5 + 0.5 * Math.sin(x * 23 + y * 11 + Math.sin(z * 17 + y * 7) * 2) * Math.sin(y * 19 - x * 9 + z * 5);
    const t = (up * up * 0.05 + n * 0.022) * k;
    d.color[v * 4] += t; d.color[v * 4 + 1] += t * 0.93; d.color[v * 4 + 2] += t * 0.82;
  }
  return d;
}

const cache = new Map<string, MeshData>();
export function model(key: string, make: (m: MeshBuilder) => void, post?: (d: MeshData) => void, detail = 1): MeshData {
  let t = cache.get(key);
  if (!t) { const m = new MeshBuilder(); fine = detail; try { make(m); } finally { fine = 1; } t = m.build(); post?.(t); cache.set(key, t); }
  return t;
}
