import type { MeshBuilder } from '../kit/mesh';

// Small geometry helpers in the builder's local frame.

type V = ArrayLike<number>;

/** Bottom face. */
export function under(m: MeshBuilder, x: number, y: number, z: number, w: number, d: number) {
  m.quad([x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]);
}
export function over(m: MeshBuilder, x: number, y: number, z: number, w: number, d: number) {
  m.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]);
}
/** Vertical face facing -Z. */
export function front(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number) {
  m.quad([x + w / 2, y, z], [x - w / 2, y, z], [x - w / 2, y + h, z], [x + w / 2, y + h, z]);
}
/** Vertical face facing +Z. */
export function back(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number) {
  m.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]);
}
/** Vertical face facing +X (s=1) or -X (s=-1). */
export function side(m: MeshBuilder, x: number, y: number, z: number, d: number, h: number, s: 1 | -1) {
  const a = z + (s * d) / 2, b = z - (s * d) / 2;
  m.quad([x, y, a], [x, y, b], [x, y + h, b], [x, y + h, a]);
}
export function panel(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number) { front(m, x, y, z, w, h); back(m, x, y, z, w, h); }

/** Textured quad: bottom-left corner in viewer space given by centre, width direction (rx, rz). */
export function card(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, rx: number, rz: number, uv: readonly number[]) {
  const ax = x - (rx * w) / 2, az = z - (rz * w) / 2, bx = x + (rx * w) / 2, bz = z + (rz * w) / 2;
  const [u0, v0, u1, v1] = uv;
  m.quad([ax, y, az], [bx, y, bz], [bx, y + h, bz], [ax, y + h, az], [u0, v0, u1, v0, u1, v1, u0, v1]);
}

/** Thin prism bar between two points: rectangular section w across and t thick. */
export function bar(m: MeshBuilder, a: V, b: V, w: number, t = w, ax: V = [1, 0, 0], caps = false) {
  let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz); if (L < 1e-5) return;
  dx /= L; dy /= L; dz /= L;
  // u = ax made perpendicular, v = d x u
  const k = ax[0] * dx + ax[1] * dy + ax[2] * dz;
  let ux = ax[0] - dx * k, uy = ax[1] - dy * k, uz = ax[2] - dz * k;
  const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
  const C = (p: V, i: number, j: number) => [p[0] + (ux * i * w + vx * j * t) / 2, p[1] + (uy * i * w + vy * j * t) / 2, p[2] + (uz * i * w + vz * j * t) / 2];
  const S = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i < 4; i++) {
    const [p, q] = S[i], [r, s] = S[(i + 1) % 4];
    m.quad(C(a, p, q), C(a, r, s), C(b, r, s), C(b, p, q));
  }
  if (caps) { m.quad(C(b, 1, 1), C(b, -1, 1), C(b, -1, -1), C(b, 1, -1)); m.quad(C(a, -1, 1), C(a, 1, 1), C(a, 1, -1), C(a, -1, -1)); }
}

/** Tube through a polyline, open ends. */
export function pipe(m: MeshBuilder, pts: number[][], r0: number, r1 = r0, seg = 6) {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) m.tube(pts[i], pts[i + 1], r0 + ((r1 - r0) * i) / n, r0 + ((r1 - r0) * (i + 1)) / n, seg);
}
/** Quadratic curve samples. */
export function arc(a: number[], c: number[], b: number[], n: number) {
  const o: number[][] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([0, 1, 2].map((k) => u * u * a[k] + 2 * u * t * c[k] + t * t * b[k])); }
  return o;
}

/** Box with chamfered top edges. */
export function bevel(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, c = 0.02) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h - c, y2 = y + h;
  const o = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], i = [[x0 + c, z1 - c], [x1 - c, z1 - c], [x1 - c, z0 + c], [x0 + c, z0 + c]];
  for (let k = 0; k < 4; k++) {
    const a = o[k], b = o[(k + 1) % 4], e = i[k], f = i[(k + 1) % 4];
    m.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
    m.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [f[0], y2, f[1]], [e[0], y2, e[1]]);
  }
  over(m, x, y2, z, w - 2 * c, d - 2 * c);
}

/** Box without top. */
export function walls(m: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number) {
  back(m, x, y, z + d / 2, w, h); front(m, x, y, z - d / 2, w, h);
  side(m, x + w / 2, y, z, d, h, 1); side(m, x - w / 2, y, z, d, h, -1);
}

/** Triangular prism column: cheapest distant pole. */
export function spike(m: MeshBuilder, x: number, y: number, z: number, r: number, h: number, r1 = r) { m.cyl(x, y, z, r, r1, h, 3, false); }

/**
 * Extrude a (z, y) profile along X from x0 to x1. Profile order: increasing z over the top
 * (i.e. clockwise seen from +X) gives outward faces. Tops only; reverse order for undersides.
 */
export function extrudeX(m: MeshBuilder, prof: [number, number][], x0: number, x1: number) {
  let v = 0;
  for (let i = 0; i + 1 < prof.length; i++) {
    const [za, ya] = prof[i], [zb, yb] = prof[i + 1], l = Math.hypot(zb - za, yb - ya);
    m.quad([x0, yb, zb], [x1, yb, zb], [x1, ya, za], [x0, ya, za], [x0, v + l, x1, v + l, x1, v, x0, v]);
    v += l;
  }
}
/** Close the strip between two parallel profiles at x, facing sx. */
export function capX(m: MeshBuilder, top: [number, number][], bot: [number, number][], x: number, sx: 1 | -1) {
  for (let i = 0; i + 1 < top.length; i++) {
    const A = [x, top[i][1], top[i][0]], B = [x, top[i + 1][1], top[i + 1][0]], C = [x, bot[i + 1][1], bot[i + 1][0]], D = [x, bot[i][1], bot[i][0]];
    if (sx > 0) m.quad(D, C, B, A); else m.quad(C, D, A, B);
  }
}
/** Slab roof from a top profile going +z. */
export function slab(m: MeshBuilder, prof: [number, number][], t: number, x0: number, x1: number, top: () => void, soffit: () => void, edge: () => void) {
  const bot = prof.map(([z, y]) => [z, y - t] as [number, number]);
  top(); extrudeX(m, prof, x0, x1);
  soffit(); extrudeX(m, bot.slice().reverse(), x0, x1);
  edge(); capX(m, prof, bot, x1, 1); capX(m, prof, bot, x0, -1);
  const n = prof.length - 1;
  extrudeX(m, [bot[0], prof[0]], x0, x1); extrudeX(m, [prof[n], bot[n]], x0, x1);
}

/** Lumpy low dome of foliage. */
export function shrub(m: MeshBuilder, x: number, y: number, z: number, rx: number, h: number, rz: number, seg = 7, seed = 0) {
  const ring = (k: number, r: number, yy: number) => {
    const a = (k / seg) * Math.PI * 2 + seed, j = 0.85 + 0.3 * (((Math.sin((k % seg) * 12.9 + seed * 7.1 + r) * 437.5) % 1 + 1) % 1);
    return [Math.cos(a), yy, -Math.sin(a), j];
  };
  const base = m.vertexCount;
  const L = [[0.9, 0, 0.55], [1.05, 0.45, 0.85], [0.65, 0.85, 1]];
  for (const [r, yy, ao] of L) {
    m.ao = ao;
    for (let k = 0; k <= seg; k++) {
      const [cx, , cz, j] = ring(k, r, yy);
      const n = Math.hypot(cx * r, yy + 0.1, cz * r);
      m.v(x + cx * rx * r * j, y + yy * h * (0.9 + 0.1 * j), z + cz * rz * r * j, (cx * r) / n, (yy + 0.1) / n, (cz * r) / n, k * 0.6, yy * h + seed);
    }
  }
  m.ao = 1;
  const top = m.v(x, y + h, z, 0, 1, 0, x, z), w = seg + 1;
  for (let l = 0; l < 2; l++) for (let k = 0; k < seg; k++) { const a = base + l * w + k; m.tri(a, a + 1, a + w + 1); m.tri(a, a + w + 1, a + w); }
  for (let k = 0; k < seg; k++) m.tri(base + 2 * w + k, base + 2 * w + k + 1, top);
}

/** Lathe: profile of [r, y] from bottom to top. */
export function lathe(m: MeshBuilder, x: number, z: number, prof: [number, number][], seg = 10) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [ra, ya] = prof[i], [rb, yb] = prof[i + 1];
    const dr = rb - ra, dy = yb - ya, L = Math.hypot(dr, dy) || 1, base = m.vertexCount;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = -Math.sin(a);
      const nr = dy / L, ny = -dr / L;
      m.v(x + c * ra, ya, z + s * ra, c * nr, ny, s * nr, a * Math.max(ra, rb), ya);
      m.v(x + c * rb, yb, z + s * rb, c * nr, ny, s * nr, a * Math.max(ra, rb), ya + L);
      if (k < seg) { const q = base + k * 2; m.tri(q, q + 2, q + 3); m.tri(q, q + 3, q + 1); }
    }
  }
}

/** Continuous smooth tube along a polyline in the YZ plane, without gaps at the joints. */
export function bend(m: MeshBuilder, pts: number[][], r0: number, r1 = r0, seg = 8) {
  const n = pts.length - 1, base = m.vertexCount, w = seg + 1;
  let v = 0;
  for (let i = 0; i <= n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], p = pts[i];
    let dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dy, dz) || 1; dy /= l; dz /= l;
    if (i) v += Math.hypot(p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
    const r = r0 + ((r1 - r0) * i) / n;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const nx = c, ny = dz * s, nz = -dy * s;
      m.v(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, t * r0, v);
      if (i < n && k < seg) { const q = base + i * w + k; m.tri(q, q + 1, q + w + 1); m.tri(q, q + w + 1, q + w); }
    }
  }
}

/** Smoothly shaded lathe. Each ring is [r, y, ao]. */
export function turned(m: MeshBuilder, x: number, z: number, prof: [number, number, number?][], seg = 12) {
  const base = m.vertexCount, w = seg + 1, ao = m.ao;
  for (let i = 0; i < prof.length; i++) {
    const [r, y, o = 1] = prof[i], a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)];
    const dr = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dr, dy) || 1;
    m.ao = ao * o;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = -Math.sin(t);
      m.v(x + c * r, y, z + s * r, (c * dy) / L, -dr / L, (s * dy) / L, t * 0.4, y);
      if (i + 1 < prof.length && k < seg) { const q = base + i * w + k; m.tri(q, q + 1, q + w + 1); m.tri(q, q + w + 1, q + w); }
    }
  }
  m.ao = ao;
}
