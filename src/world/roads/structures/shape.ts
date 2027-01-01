import type { MeshBuilder } from '../kit/mesh';

export type V3 = readonly [number, number, number] | readonly number[];

/** Quad facing along hint (hx, hy, hz) whatever order the corners come in. */
export function quad(m: MeshBuilder, a: V3, b: V3, c: V3, d: V3, hx: number, hy: number, hz: number, uv?: readonly number[], ao?: readonly number[]) {
  const ex = c[0] - a[0], ey = c[1] - a[1], ez = c[2] - a[2], fx = d[0] - b[0], fy = d[1] - b[1], fz = d[2] - b[2];
  let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  const flip = nx * hx + ny * hy + nz * hz < 0 ? -1 : 1;
  nx *= flip / l; ny *= flip / l; nz *= flip / l;
  let q = uv;
  if (!q) {
    const lu = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), lv = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    q = [0, 0, lu, 0, lu, lv, 0, lv];
  }
  const base = m.vertexCount, a0 = m.ao;
  if (ao) m.ao = ao[0]; m.v(a[0], a[1], a[2], nx, ny, nz, q[0], q[1]);
  if (ao) m.ao = ao[1]; m.v(b[0], b[1], b[2], nx, ny, nz, q[2], q[3]);
  if (ao) m.ao = ao[2]; m.v(c[0], c[1], c[2], nx, ny, nz, q[4], q[5]);
  if (ao) m.ao = ao[3]; m.v(d[0], d[1], d[2], nx, ny, nz, q[6], q[7]);
  m.ao = a0;
  if (flip > 0) { m.tri(base, base + 1, base + 2); m.tri(base, base + 2, base + 3); } else { m.tri(base, base + 2, base + 1); m.tri(base, base + 3, base + 2); }
}

export function tri(m: MeshBuilder, a: V3, b: V3, c: V3, hx: number, hy: number, hz: number) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
  const f = nx * hx + ny * hy + nz * hz < 0;
  nx /= l; ny /= l; nz /= l;
  if (f) { nx = -nx; ny = -ny; nz = -nz; const t = b; b = c; c = t; }
  const u = (p: V3) => (Math.abs(ny) > 0.7 ? p[0] : p[0] * nz - p[2] * nx), v = (p: V3) => (Math.abs(ny) > 0.7 ? p[2] : p[1]);
  const i = m.v(a[0], a[1], a[2], nx, ny, nz, u(a), v(a)); m.v(b[0], b[1], b[2], nx, ny, nz, u(b), v(b)); m.v(c[0], c[1], c[2], nx, ny, nz, u(c), v(c));
  m.tri(i, i + 1, i + 2);
}

/** Card visible from both sides. */
export function card(m: MeshBuilder, a: V3, b: V3, h: number) {
  const dx = b[0] - a[0], dz = b[2] - a[2], c = [b[0], b[1] + h, b[2]], d = [a[0], a[1] + h, a[2]];
  quad(m, a, b, c, d, -dz, 0, dx); quad(m, a, b, c, d, dz, 0, -dx);
}

/** Oriented block: (dx, dz) along length, half sizes la (along) and lw (across). y0..y1. */
export function block(m: MeshBuilder, x: number, z: number, dx: number, dz: number, la: number, lw: number, y0: number, y1: number, caps = 1, ao0 = m.ao) {
  if (y1 <= y0) return;
  const ax = dx * la, az = dz * la, bx = dz * lw, bz = -dx * lw;
  const p = [[x - ax - bx, z - az - bz], [x + ax - bx, z + az - bz], [x + ax + bx, z + az + bz], [x - ax + bx, z - az + bz]];
  const ao = [ao0, ao0, m.ao, m.ao];
  let u = 0;
  for (let i = 0; i < 4; i++) {
    const A = p[i], B = p[(i + 1) & 3], L = i & 1 ? lw * 2 : la * 2;
    quad(m, [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], (A[0] + B[0]) / 2 - x, 0, (A[1] + B[1]) / 2 - z, [u, y0, u + L, y0, u + L, y1, u, y1], ao);
    u += L;
  }
  if (caps & 1) quad(m, [p[0][0], y1, p[0][1]], [p[1][0], y1, p[1][1]], [p[2][0], y1, p[2][1]], [p[3][0], y1, p[3][1]], 0, 1, 0);
  if (caps & 2) quad(m, [p[0][0], y0, p[0][1]], [p[1][0], y0, p[1][1]], [p[2][0], y0, p[2][1]], [p[3][0], y0, p[3][1]], 0, -1, 0);
}

/** Frustum between two oriented rectangles (pier heads, tapers). */
export function taper(m: MeshBuilder, x: number, z: number, dx: number, dz: number, a0: number, w0: number, y0: number, a1: number, w1: number, y1: number, caps = 0) {
  const C = (a: number, w: number, y: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [x + dx * a * s + dz * w * t, y, z + dz * a * s - dx * w * t]);
  const A = C(a0, w0, y0), B = C(a1, w1, y1);
  for (let i = 0; i < 4; i++) { const j = (i + 1) & 3; quad(m, A[i], A[j], B[j], B[i], (A[i][0] + A[j][0] + B[i][0] + B[j][0]) / 4 - x, 0, (A[i][2] + A[j][2] + B[i][2] + B[j][2]) / 4 - z); }
  if (caps & 1) quad(m, B[0], B[1], B[2], B[3], 0, 1, 0);
  if (caps & 2) quad(m, A[0], A[1], A[2], A[3], 0, -1, 0);
}

/** Rectangular beam between two points; w across, h in the up direction about the axis. */
export function beam(m: MeshBuilder, a: V3, b: V3, w: number, h: number, faces = 4) {
  const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], L = Math.hypot(ex, ey, ez);
  if (L < 1e-5) return;
  let sx = -ez, sz = ex, sl = Math.hypot(sx, sz);
  if (sl < 1e-4) { sx = 1; sz = 0; sl = 1; }
  sx /= sl; sz /= sl;
  // up = s x e
  const ux = (-sz * ey) / L, uy = (sz * ex - sx * ez) / L, uz = (sx * ey) / L;
  const P = (p: V3, s: number, t: number) => [p[0] + sx * s * w / 2 + ux * t * h / 2, p[1] + uy * t * h / 2, p[2] + sz * s * w / 2 + uz * t * h / 2];
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const A = C.map(([s, t]) => P(a, s, t)), B = C.map(([s, t]) => P(b, s, t));
  const N = [[-ux, -uy, -uz], [sx, 0, sz], [ux, uy, uz], [-sx, 0, -sz]];
  for (let i = 0; i < 4; i++) {
    if (faces < 4 && i === 0) continue;
    if (faces < 3 && i === 2) continue;
    const j = (i + 1) & 3;
    quad(m, A[i], B[i], B[j], A[j], N[i][0], N[i][1], N[i][2], [0, 0, L, 0, L, i & 1 ? h : w, 0, i & 1 ? h : w]);
  }
}

/** Vertical n-gon column, optionally tapered or stretched across (dx,dz). */
export function column(m: MeshBuilder, x: number, z: number, r: number, y0: number, y1: number, n = 10, r1 = r, ao0 = m.ao, cap = false) {
  const base = m.vertexCount, ao = m.ao;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    m.ao = ao0; m.v(x + c * r, y0, z + s * r, c, 0, s, t * r, y0);
    m.ao = ao; m.v(x + c * r1, y1, z + s * r1, c, 0, s, t * r, y1);
  }
  for (let i = 0; i < n; i++) { const k = base + i * 2; m.tri(k, k + 1, k + 3); m.tri(k, k + 3, k + 2); }
  if (cap) for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2;
    tri(m, [x, y1, z], [x + Math.cos(t0) * r1, y1, z + Math.sin(t0) * r1], [x + Math.cos(t1) * r1, y1, z + Math.sin(t1) * r1], 0, 1, 0);
  }
}

export function ball(m: MeshBuilder, x: number, y: number, z: number, r: number, n = 8, k = 5) {
  const base = m.vertexCount;
  for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) {
    const p = (j / k) * Math.PI, t = (i / n) * Math.PI * 2, nx = Math.sin(p) * Math.cos(t), ny = Math.cos(p), nz = Math.sin(p) * Math.sin(t);
    m.v(x + nx * r, y + ny * r, z + nz * r, nx, ny, nz, i / n, j / k);
  }
  for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i, b = a + n + 1; m.tri(a, a + 1, b + 1); m.tri(a, b + 1, b); }
}

/**
 * Ribbon along a list of cross-sections. `at(i)` returns [p0, p1] in world space and the facing hint
 * is given in the section frame: hl along +left, hu up.
 */
export function ribbon(m: MeshBuilder, secs: readonly { lx: number; lz: number; s: number }[], at: (i: number) => [V3, V3], hl: number, hu: number, ao0 = m.ao, ao1 = m.ao, v0 = 0, glow?: (i: number) => [number, number], vv?: (i: number) => [number, number]) {
  if (secs.length < 2) return;
  const pts = secs.map((_, i) => at(i)), base = m.vertexCount, keep = m.ao, g0 = m.glow;
  const w = Math.hypot(pts[0][1][0] - pts[0][0][0], pts[0][1][1] - pts[0][0][1], pts[0][1][2] - pts[0][0][2]);
  if (w < 1e-4 && pts.every((p) => Math.abs(p[1][1] - p[0][1]) + Math.abs(p[1][0] - p[0][0]) + Math.abs(p[1][2] - p[0][2]) < 1e-3)) return;
  let flip = false;
  for (let i = 0; i < secs.length; i++) {
    const [a, b] = pts[i], k = i < secs.length - 1 ? i : i - 1;
    const ex = pts[k + 1][0][0] - pts[k][0][0] + pts[k + 1][1][0] - pts[k][1][0], ey = pts[k + 1][0][1] - pts[k][0][1] + pts[k + 1][1][1] - pts[k][1][1], ez = pts[k + 1][0][2] - pts[k][0][2] + pts[k + 1][1][2] - pts[k][1][2];
    const fx = b[0] - a[0], fy = b[1] - a[1], fz = b[2] - a[2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const s = secs[i];
    if (i === 0) {
      // decide once for the whole ribbon from its first well-formed quad
      for (let q = 0; q < secs.length - 1; q++) {
        const A = pts[q], B = pts[q + 1];
        const ux = B[1][0] - A[0][0], uy = B[1][1] - A[0][1], uz = B[1][2] - A[0][2], vx = A[1][0] - B[0][0], vy = A[1][1] - B[0][1], vz = A[1][2] - B[0][2];
        const d = (uy * vz - uz * vy) * secs[q].lx * hl + (uz * vx - ux * vz) * hu + (ux * vy - uy * vx) * secs[q].lz * hl;
        if (Math.abs(d) > 1e-6) { flip = d < 0; break; }
      }
    }
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    if (l === 1 && !nx && !ny && !nz) ny = 1;
    const ww = Math.hypot(fx, fy, fz);
    const gl = glow?.(i), q = vv?.(i);
    if (gl) m.glow = gl[0];
    m.ao = ao0; m.v(a[0], a[1], a[2], nx, ny, nz, s.s, q ? q[0] : v0);
    if (gl) m.glow = gl[1];
    m.ao = ao1; m.v(b[0], b[1], b[2], nx, ny, nz, s.s, q ? q[1] : v0 + ww);
  }
  m.ao = keep; m.glow = g0;
  for (let i = 0; i < secs.length - 1; i++) {
    const q = base + i * 2;
    if (flip) { m.tri(q, q + 1, q + 2); m.tri(q + 1, q + 3, q + 2); } else { m.tri(q, q + 2, q + 1); m.tri(q + 1, q + 2, q + 3); }
  }
}

export interface StripOpts {
  /** occlusion at p0 and p1 */
  ao?: [number, number];
  /** light strength at p0 and p1 */
  glow?: (i: number) => [number, number];
  /** v coordinate at p0 and p1 */
  v?: (i: number) => [number, number];
}

/** Ribbon with per-section control of light and v. */
export function strip(m: MeshBuilder, secs: readonly { lx: number; lz: number; s: number }[], at: (i: number) => [V3, V3], hl: number, hu: number, o: StripOpts = {}) {
  const [a0, a1] = o.ao ?? [1, 1];
  ribbon(m, secs, at, hl, hu, a0, a1, 0, o.glow, o.v);
}

/** Quad with its own light strength per corner. */
export function litQuad(m: MeshBuilder, c: readonly V3[], g: readonly number[], hx: number, hy: number, hz: number, ao?: readonly number[], uv?: readonly number[]) {
  const [a, b, d, e] = c;
  const ex = d[0] - a[0], ey = d[1] - a[1], ez = d[2] - a[2], fx = e[0] - b[0], fy = e[1] - b[1], fz = e[2] - b[2];
  let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  const flip = nx * hx + ny * hy + nz * hz < 0;
  const k = (flip ? -1 : 1) / l; nx *= k; ny *= k; nz *= k;
  const lu = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), lv = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]);
  // upright faces map v to height so weathering runs straight down
  const hl = Math.hypot(nx, nz);
  const q = uv ?? (hl > 0.6 ? c.flatMap((p) => [(p[2] * nx - p[0] * nz) / hl, p[1]]) : [0, 0, lu, 0, lu, lv, 0, lv]), base = m.vertexCount, g0 = m.glow, o0 = m.ao;
  for (let i = 0; i < 4; i++) { m.glow = g[i]; if (ao) m.ao = ao[i]; m.v(c[i][0], c[i][1], c[i][2], nx, ny, nz, q[i * 2], q[i * 2 + 1]); }
  m.glow = g0; m.ao = o0;
  if (flip) { m.tri(base, base + 2, base + 1); m.tri(base, base + 3, base + 2); } else { m.tri(base, base + 1, base + 2); m.tri(base, base + 2, base + 3); }
}

/**
 * Prism between two oriented rectangles, each given by centre and half sizes along (dx, dz) and across.
 * `g` is the light at the lower and upper end. With `mid`, each face is split so light can peak on a centre line.
 */
export function strut(m: MeshBuilder, a: V3, b: V3, dx: number, dz: number, a0: number, w0: number, a1: number, w1: number, g0: number, g1: number, ao0 = 0.8, ao1 = 0.8, mid = 0) {
  const C = (p: V3, la: number, lw: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [p[0] + dx * la * s + dz * lw * t, p[1], p[2] + dz * la * s - dx * lw * t]);
  const A = C(a, a0, w0), B = C(b, a1, w1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) & 3, hx = (A[i][0] + A[j][0]) / 2 - a[0], hz = (A[i][2] + A[j][2]) / 2 - a[2];
    if (!mid) { litQuad(m, [A[i], A[j], B[j], B[i]], [g0, g0, g1, g1], hx, 0, hz, [ao0, ao0, ao1, ao1]); continue; }
    const M = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    const ma = M(A[i], A[j]), mb = M(B[i], B[j]);
    litQuad(m, [A[i], ma, mb, B[i]], [g0, g0 * mid, g1 * mid, g1], hx, 0, hz, [ao0, ao0, ao1, ao1]);
    litQuad(m, [ma, A[j], B[j], mb], [g0 * mid, g0, g1, g1 * mid], hx, 0, hz, [ao0, ao0, ao1, ao1]);
  }
}

/** Smooth tube through a polyline. */
export function pipe(m: MeshBuilder, pts: readonly V3[], r: (i: number) => number, n = 6) {
  const base = m.vertexCount;
  let sx = 0, sy = 0, sz = 0, len = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], c = pts[i];
    let ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2];
    const l = Math.hypot(ex, ey, ez) || 1; ex /= l; ey /= l; ez /= l;
    if (i === 0) { if (Math.abs(ey) > 0.9) { sx = 1; } else { sx = -ez; sz = ex; } }
    else len += Math.hypot(c[0] - pts[i - 1][0], c[1] - pts[i - 1][1], c[2] - pts[i - 1][2]);
    const d = sx * ex + sy * ey + sz * ez; sx -= ex * d; sy -= ey * d; sz -= ez * d;
    const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    const wx = ey * sz - ez * sy, wy = ez * sx - ex * sz, wz = ex * sy - ey * sx, R = r(i);
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2, co = Math.cos(t), si = Math.sin(t);
      const nx = sx * co + wx * si, ny = sy * co + wy * si, nz = sz * co + wz * si;
      m.v(c[0] + nx * R, c[1] + ny * R, c[2] + nz * R, nx, ny, nz, t * R, len);
      if (i > 0 && k < n) { const u = base + (i - 1) * (n + 1) + k, v = u + n + 1; m.tri(u, u + 1, v + 1); m.tri(u, v + 1, v); }
    }
  }
}

/** Oblong footing with rounded ends across (dx, dz): half length la along, half width lw across. */
export function plinth(m: MeshBuilder, x: number, z: number, dx: number, dz: number, la: number, lw: number, rings: [number, number, number, number][], n = 5) {
  // rings: [y, inset, glow, ao] from bottom to top
  const R = Math.min(la, lw), straight = lw - R;
  const dirs: [number, number, number][] = [];
  for (const side of [1, -1]) for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI; dirs.push([Math.cos(t) * side, Math.sin(t) * side, side * straight]); }
  const at = (k: number, inset: number, y: number) => { const [a, c, o] = dirs[k % dirs.length], rr = R - inset, al = a * (la - inset); return [x + dx * al + dz * (o + c * rr), y, z + dz * al - dx * (o + c * rr)]; };
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < dirs.length; k++) {
    const [y0, i0, g0, o0] = rings[r], [y1, i1, g1, o1] = rings[r + 1];
    const A = at(k, i0, y0), B = at(k + 1, i0, y0);
    litQuad(m, [A, B, at(k + 1, i1, y1), at(k, i1, y1)], [g0, g0, g1, g1], (A[0] + B[0]) / 2 - x, 0.2, (A[2] + B[2]) / 2 - z, [o0, o0, o1, o1]);
  }
  const [y, i, g, o] = rings[rings.length - 1], keep = [m.glow, m.ao];
  m.glow = g; m.ao = o;
  for (let k = 0; k < dirs.length; k++) tri(m, [x, y, z], at(k, i, y), at(k + 1, i, y), 0, 1, 0);
  [m.glow, m.ao] = keep;
}

/** Low lumpy dome for shrubs, stretched along (dx, dz). */
export function mound(m: MeshBuilder, x: number, y: number, z: number, dx: number, dz: number, la: number, lw: number, h: number, n = 6, seed = 0, g0 = 0, g1 = 0) {
  const base = m.vertexCount, keep = [m.glow, m.ao];
  const rows = [[1, 0, 0.55, g0], [0.72, 0.68, 0.85, (g0 + g1) / 2]];
  for (let k = 0; k <= n; k++) {
    const kk = k % n, t = (kk / n) * Math.PI * 2 + seed, j = 0.85 + 0.3 * Math.abs(Math.sin(kk * 12.9898 + seed * 78.233));
    const c = Math.cos(t), s = Math.sin(t), ox = dx * c * la + dz * s * lw, oz = dz * c * la - dx * s * lw;
    const mx = (dx * c) / la + (dz * s) / lw, mz = (dz * c) / la - (dx * s) / lw, nl = Math.hypot(mx, mz) || 1;
    for (const [f, up, ao, g] of rows) {
      m.ao = ao; m.glow = g;
      const ny = 0.35 + up, l = Math.hypot(1, ny * 1.5);
      m.v(x + ox * f * j, y + h * up * j, z + oz * f * j, mx / nl / l, (ny * 1.5) / l, mz / nl / l, x + ox, z + oz);
    }
  }
  m.ao = 1; m.glow = g1;
  const top = m.v(x, y + h, z, 0, 1, 0, x, z);
  for (let k = 0; k < n; k++) {
    const a = base + k * 2, b = a + 2;
    m.tri(a, b + 1, a + 1); m.tri(a, b, b + 1); m.tri(a + 1, b + 1, top);
  }
  [m.glow, m.ao] = keep;
}
