// Facade toolkit. Inside a facade frame x runs left to right seen from outside and +z points outward.
import type { MeshBuilder, Surface, Vec2, Vec3 } from '../_kit/kit';
import { S } from './look';

export type B = MeshBuilder;

/** Flat convex face turned to face `n`. */
export function face(b: B, s: Surface, pts: readonly Vec3[], n: Vec3, uv?: (p: Vec3) => Vec2) {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
  }
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  const flip = nx * n[0] + ny * n[1] + nz * n[2] < 0, k = (flip ? -1 : 1) / l;
  nx *= k; ny *= k; nz *= k;
  const h = Math.hypot(nx, nz);
  const tx = h > 0.3 ? nz / h : 1, tz = h > 0.3 ? -nx / h : 0;
  const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
  b.begin(s);
  const ids = pts.map((p) => {
    const [u, v] = uv ? uv(p) : [p[0] * tx + p[2] * tz, p[0] * bx + p[1] * by + p[2] * bz];
    return b.vert(p[0], p[1], p[2], nx, ny, nz, u, v);
  });
  for (let i = 1; i < ids.length - 1; i++) flip ? b.tri(ids[0], ids[i + 1], ids[i]) : b.tri(ids[0], ids[i], ids[i + 1]);
}

/** Rectangle in the facade plane. */
export function rect(b: B, s: Surface, x0: number, y0: number, x1: number, y1: number, z = 0) {
  if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
  face(b, s, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, 1]);
}

/** Block standing proud of the wall, without a back. `skip` drops faces: t top, b bottom, l left, r right. */
export function blk(b: B, s: Surface, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, skip = '') {
  rect(b, s, x0, y0, x1, y1, z1);
  if (b.lod > 0 && z1 - z0 < 0.35 && !skip.includes('!')) return;
  skip = skip.replace('!', '');
  if (!skip.includes('t')) face(b, s, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0]);
  if (!skip.includes('b')) face(b, s, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
  if (!skip.includes('l')) face(b, s, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0]);
  if (!skip.includes('r')) face(b, s, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0]);
}

/** Moulding swept along x. Profile is [out, y] from bottom to top; ends extend by their projection. */
export function mould(b: B, s: Surface, x0: number, x1: number, prof: readonly Vec2[], ext: [boolean, boolean] = [false, false], z0 = 0) {
  const L = (o: number) => x0 - (ext[0] ? o : 0), R = (o: number) => x1 + (ext[1] ? o : 0);
  for (let i = 0; i + 1 < prof.length; i++) {
    const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
    const n: Vec3 = [0, -(o1 - o0), y1 - y0];
    face(b, s, [[L(o0), y0, z0 + o0], [R(o0), y0, z0 + o0], [R(o1), y1, z0 + o1], [L(o1), y1, z0 + o1]], n);
    const m0 = Math.max(0, o0), m1 = Math.max(0, o1);
    if (m0 + m1 === 0) continue;
    if (ext[0]) face(b, s, [[L(m0), y0, z0], [L(m0), y0, z0 + m0], [L(m1), y1, z0 + m1], [L(m1), y1, z0]], [-n[2], n[1], 0]);
    if (ext[1]) face(b, s, [[R(m0), y0, z0], [R(m0), y0, z0 + m0], [R(m1), y1, z0 + m1], [R(m1), y1, z0]], [n[2], n[1], 0]);
  }
}

/** Moulding following a path in the facade plane, left to right; projection [out, up]. */
export function rake(b: B, s: Surface, path: readonly Vec2[], prof: readonly Vec2[], z0 = 0) {
  const nor = path.map((_, i): Vec2 => {
    const a = path[Math.max(0, i - 1)], c = path[Math.min(path.length - 1, i + 1)];
    const dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy);
    return [-dy / l, dx / l];
  });
  const P = (i: number, [o, h]: Vec2): Vec3 => [path[i][0] + nor[i][0] * h, path[i][1] + nor[i][1] * h, z0 + o];
  for (let i = 0; i + 1 < path.length; i++) for (let k = 0; k + 1 < prof.length; k++) {
    const a = prof[k], c = prof[k + 1], up = -(c[0] - a[0]);
    face(b, s, [P(i, a), P(i + 1, a), P(i + 1, c), P(i, c)], [nor[i][0] * up, nor[i][1] * up, c[1] - a[1]]);
  }
}

let paneId = 1;
export const resetPanes = () => { paneId = 1; };
/** Glazed opening with a room behind. */
export function pane(b: B, s: Surface, x0: number, y0: number, x1: number, y1: number, z: number, pts?: readonly Vec2[]) {
  const pk = Math.round((x1 - x0) * 20) + 512 * Math.round((y1 - y0) * 20);
  const poly = (pts ?? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]).map(([x, y]): Vec3 => [x, y, z]);
  b.shade({ glow: pk, phase: paneId++ }, () => face(b, s, poly, [0, 0, 1], (p) => [p[0] - x0, p[1] - y0]));
}

export const arc = (cx: number, cy: number, r: number, n: number, a0 = Math.PI, a1 = 0, ry = r): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry]; });

export interface Hole { x0: number; x1: number; y0: number; y1: number; arch?: number; d?: number; fill: (z: number, outline: Vec2[]) => void; reveal?: Surface }

/** Outline of an opening, clockwise from the lower left. */
export function outline(b: B, h: Hole): Vec2[] {
  const r = (h.x1 - h.x0) / 2, rise = h.arch ?? 0;
  const top: Vec2[] = rise > 0 ? arc(h.x0 + r, h.y1 - rise, r, b.pick(10, 4, 2), Math.PI, 0, rise) : [[h.x0, h.y1], [h.x1, h.y1]];
  return [[h.x0, h.y0], ...top, [h.x1, h.y0]];
}

/** Wall with openings. Openings in one call must not overlap in x. */
export function wall(b: B, s: Surface, x0: number, x1: number, y0: number, y1: number, holes: Hole[], z = 0) {
  if (b.lod === 2) {
    rect(b, s, x0, y0, x1, y1, z);
    for (const h of holes) h.fill(z + 0.06, outline(b, h));
    return;
  }
  let x = x0;
  for (const h of [...holes].sort((p, q) => p.x0 - q.x0)) {
    const d = h.d ?? 0.3, o = outline(b, h), rs = h.reveal ?? s;
    rect(b, s, x, y0, h.x0, y1, z);
    rect(b, s, h.x0, y0, h.x1, h.y0, z);
    if (h.arch) for (let i = 1; i < o.length - 2; i++) {
      const p = o[i], q = o[i + 1];
      if (y1 - Math.max(p[1], q[1]) > 1e-3) face(b, s, [[p[0], p[1], z], [q[0], q[1], z], [q[0], y1, z], [p[0], y1, z]], [0, 0, 1]);
    } else rect(b, s, h.x0, h.y1, h.x1, y1, z);
    b.shade({ ao: (_x, _y, zz) => (zz < z - 0.01 ? 0.7 : 0.95) }, () => {
      for (let i = 0; i < o.length; i++) {
        if (i === o.length - 1 && h.y0 <= y0 + 1e-3) break;
        const p = o[i], q = o[(i + 1) % o.length];
        face(b, rs, [[p[0], p[1], z], [q[0], q[1], z], [q[0], q[1], z - d], [p[0], p[1], z - d]], [q[1] - p[1], p[0] - q[0], 0]);
      }
    });
    h.fill(z - d, o);
    x = h.x1;
  }
  rect(b, s, x, y0, x1, y1, z);
}

export const fillPane = (b: B, s: Surface, x0: number, y0: number, x1: number, y1: number) => (z: number, o: Vec2[]) => pane(b, s, x0, y0, x1, y1, z, o);
export const fillFlat = (b: B, s: Surface) => (z: number, o: Vec2[]) => face(b, s, o.map(([x, y]): Vec3 => [x, y, z]), [0, 0, 1]);

/** Ring band in the facade plane. */
export function band(b: B, s: Surface, cx: number, cy: number, r0: number, r1: number, z: number, depth: number, n: number, a0 = Math.PI, a1 = 0, k = 1) {
  const i = arc(cx, cy, r0, n, a0, a1, r0 * k), o = arc(cx, cy, r1, n, a0, a1, r1 * k);
  for (let j = 0; j < n; j++) {
    const A = (p: Vec2, zz: number): Vec3 => [p[0], p[1], zz];
    face(b, s, [A(i[j], z + depth), A(o[j], z + depth), A(o[j + 1], z + depth), A(i[j + 1], z + depth)], [0, 0, 1]);
    if (depth > 0 && b.near) {
      const m: Vec3 = [i[j][0] + i[j + 1][0] - 2 * cx, i[j][1] + i[j + 1][1] - 2 * cy, 0];
      face(b, s, [A(o[j], z), A(o[j + 1], z), A(o[j + 1], z + depth), A(o[j], z + depth)], m);
      face(b, s, [A(i[j], z), A(i[j + 1], z), A(i[j + 1], z + depth), A(i[j], z + depth)], [-m[0], -m[1], 0]);
    }
  }
}

export function disc(b: B, s: Surface, cx: number, cy: number, r: number, z: number, n: number) {
  face(b, s, arc(cx, cy, r, n, 0, Math.PI * 2).slice(0, n).map(([x, y]): Vec3 => [x, y, z]), [0, 0, 1], (p) => [p[0] - cx, p[1] - cy]);
}

/** Tapered keystone. */
export function key(b: B, s: Surface, cx: number, y0: number, y1: number, w: number, z: number, d = 0.16) {
  const f: Vec2[] = [[cx - w * 0.35, y0], [cx + w * 0.35, y0], [cx + w * 0.55, y1], [cx - w * 0.55, y1]];
  slab(b, s, f, z, d);
}

/** Convex polygon extruded from the facade plane. */
export function slab(b: B, s: Surface, f: readonly Vec2[], z: number, d: number, back = false) {
  face(b, s, f.map(([x, y]): Vec3 => [x, y, z + d]), [0, 0, 1]);
  if (back) face(b, s, f.map(([x, y]): Vec3 => [x, y, z]), [0, 0, -1]);
  if (b.lod === 2 || (b.lod === 1 && d < 0.5)) return;
  const cx = f.reduce((a, p) => a + p[0], 0) / f.length, cy = f.reduce((a, p) => a + p[1], 0) / f.length;
  f.forEach((p, i) => {
    const q = f[(i + 1) % f.length];
    face(b, s, [[p[0], p[1], z], [q[0], q[1], z], [q[0], q[1], z + d], [p[0], p[1], z + d]], [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cy, 0]);
  });
}

/** Balustrade between x0 and x1 standing on y. */
export function rail(b: B, x0: number, x1: number, y: number, h: number, z = 0, t = 0.3) {
  if (x1 - x0 < 0.2) return;
  if (!b.near) {
    const uv = (p: Vec3): Vec2 => [p[0], (p[1] - y) / h];
    face(b, S.railFar, [[x0, y, z], [x1, y, z], [x1, y + h, z], [x0, y + h, z]], [0, 0, 1], uv);
    if (b.lod === 2) return;
    face(b, S.railFar, [[x0, y, z - t], [x1, y, z - t], [x1, y + h, z - t], [x0, y + h, z - t]], [0, 0, -1], uv);
    face(b, S.white, [[x0, y + h, z - t], [x1, y + h, z - t], [x1, y + h, z], [x0, y + h, z]], [0, 1, 0]);
    return;
  }
  const lo = y + h * 0.16, hi = y + h * 0.84;
  b.box(S.white, [x0, y, z - t], [x1, lo, z]);
  b.box(S.white, [x0, hi, z - t - 0.04], [x1, y + h, z + 0.04], { bottom: true });
  const n = Math.max(1, Math.round((x1 - x0) / 0.34)), H = hi - lo, r = Math.min(0.11, H * 0.17);
  for (let i = 0; i < n; i++) {
    b.lathe(S.baluster, [[r * 0.9, 0], [r * 1.15, H * 0.3], [r * 0.45, H * 0.78], [r * 0.8, H]], x0 + ((i + 0.5) * (x1 - x0)) / n, lo, z - t / 2, 5);
  }
}

/** Row of small blocks under a cornice. */
export function dentils(b: B, x0: number, x1: number, y: number, z: number, step = 0.5, w = 0.16, h = 0.14, d = 0.3) {
  if (!b.near) return;
  const n = Math.max(1, Math.round((x1 - x0) / step));
  for (let i = 0; i < n; i++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / n; blk(b, S.small, x - w / 2, y - h, x + w / 2, y, z, z + d, 't'); }
}

/** Corinthian-like capital on a square. */
export function capital(b: B, cx: number, y1: number, w: number, z0: number, z1: number, s = S.white) {
  const h = w * 1.05, y0 = y1 - h;
  if (b.lod === 2) return;
  if (!b.near) { blk(b, s, cx - w * 0.62, y0 + h * 0.4, cx + w * 0.62, y1, z0, z1 + w * 0.1, 't'); return; }
  blk(b, s, cx - w * 0.5, y0, cx + w * 0.5, y1 - h * 0.18, z0, z1, 'tb');
  blk(b, s, cx - w * 0.7, y1 - h * 0.2, cx + w * 0.7, y1, z0 - (z1 - z0 > w * 0.6 ? w * 0.15 : 0), z1 + w * 0.2, 't');
  for (const k of [-1, 1]) {
    b.ellipsoid(S.small, [cx + k * w * 0.52, y1 - h * 0.32, z1 + w * 0.06], [w * 0.17, w * 0.15, w * 0.14], 6, 4);
    b.ellipsoid(S.small, [cx + k * w * 0.3, y0 + h * 0.3, z1], [w * 0.2, h * 0.26, w * 0.12], 5, 3);
  }
  b.ellipsoid(S.small, [cx, y0 + h * 0.52, z1], [w * 0.18, h * 0.24, w * 0.13], 5, 3);
}

/** Pilaster with base and capital. */
export function pilaster(b: B, cx: number, y0: number, y1: number, w = 0.75, d = 0.22) {
  if (b.lod === 2) { rect(b, S.white, cx - w / 2, y0, cx + w / 2, y1, 0.08); return; }
  const h = w * 1.05;
  blk(b, S.white, cx - w / 2, y0 + 0.4, cx + w / 2, b.near ? y1 - h : y1, 0, d, 'tb');
  blk(b, S.white, cx - w / 2 - 0.1, y0, cx + w / 2 + 0.1, y0 + 0.4, 0, d + 0.1, 'b');
  if (b.near) blk(b, S.white, cx - w / 2 - 0.05, y0 + 0.4, cx + w / 2 + 0.05, y0 + 0.55, 0, d + 0.05, 'b');
  capital(b, cx, y1, w, 0, d);
}

/** Round column. */
export function column(b: B, x: number, z: number, y0: number, y1: number, r: number) {
  const seg = b.pick(14, 7, 4), cap = r * 2.1;
  if (b.lod === 2) { b.cylinder(S.white, x, y0, z, r, y1 - y0, 4, { top: false }); return; }
  b.lathe(S.white, b.near
    ? [[r * 1.35, 0], [r * 1.35, 0.12], [r * 1.15, 0.2], [r * 1.22, 0.3], [r, 0.4], [r * 0.98, (y1 - y0) * 0.4], [r * 0.86, y1 - y0 - cap - 0.08], [r * 0.98, y1 - y0 - cap], [r * 0.88, y1 - y0 - cap + 0.06], [r * 1.25, y1 - y0 - 0.15]]
    : [[r * 1.25, 0], [r, 0.4], [r * 0.88, y1 - y0 - cap], [r * 1.3, y1 - y0]], x, y0, z, seg);
  if (!b.near) return;
  b.block(S.white, x, y1 - 0.17, z, r * 2.9, 0.17, r * 2.9, { top: false, bottom: true });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39, up = i % 2 ? 0.55 : 0.28;
    b.ellipsoid(S.small, [x + Math.cos(a) * r * 1.02, y1 - cap + cap * up, z + Math.sin(a) * r * 1.02], [r * 0.3, cap * 0.25, r * 0.3], 5, 3);
  }
  for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.ellipsoid(S.small, [x + i * r * 1.05, y1 - 0.32, z + j * r * 1.05], r * 0.32, 6, 4);
}

/** Paired half columns tied with square bands. */
export function bandedPair(b: B, cx: number, y0: number, y1: number, r = 0.24, z = 0, bands = 3) {
  const gap = r * 1.25, w = gap + r + 0.1;
  if (b.lod === 2) { if (z < 0) blk(b, S.white, cx - w, y0, cx + w, y1, z, z + 0.1); else rect(b, S.white, cx - w, y0, cx + w, y1, z + 0.1); return; }
  for (const k of [-1, 1]) {
    b.lathe(S.white, [[r, 0], [r, y1 - y0]], cx + k * gap, y0, z + 0.02, b.pick(7, 4), { from: Math.PI, to: Math.PI * 2 });
  }
  for (let i = 0; i <= bands + 1; i++) {
    if (!b.near && i > 0 && i <= bands && i % 2) continue;
    const y = y0 + ((y1 - y0 - 0.3) * i) / (bands + 1);
    blk(b, i === 0 || i > bands ? S.white : S.small, cx - w, y, cx + w, y + 0.3, z, z + r + 0.12);
  }
}

/** Festoon hanging between two points. */
export function swag(b: B, x0: number, x1: number, y: number, sag: number, z: number, r = 0.09) {
  if (!b.near) return;
  const pts: Vec3[] = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [x0 + (x1 - x0) * t, y - sag * 4 * t * (1 - t), z + r * 0.5]; });
  b.tube(S.smallBase, pts, (t) => r * (0.5 + 0.7 * Math.sin(t * Math.PI)), { radial: 4 });
}

/** Simplified coat of arms in relief. */
export function crest(b: B, cx: number, cy: number, k: number, z: number) {
  if (b.lod === 2) return;
  const s = b.near ? S.small : S.white;
  if (!b.near) { slab(b, s, [[cx - k, cy - k * 0.6], [cx + k, cy - k * 0.6], [cx + k * 0.7, cy + k * 0.6], [cx - k * 0.7, cy + k * 0.6]], z, 0.1); return; }
  slab(b, s, [[cx - 0.36 * k, cy + 0.4 * k], [cx + 0.36 * k, cy + 0.4 * k], [cx + 0.34 * k, cy - 0.1 * k], [cx, cy - 0.45 * k], [cx - 0.34 * k, cy - 0.1 * k]], z, 0.14);
  disc(b, S.whiteFar, cx, cy + 0.08 * k, 0.18 * k, z + 0.15, 8);
  b.ellipsoid(s, [cx, cy + 0.55 * k, z + 0.08], [0.25 * k, 0.14 * k, 0.1], 6, 4);
  for (const d of [-1, 1]) {
    b.ellipsoid(s, [cx + d * 0.68 * k, cy, z + 0.06], [0.2 * k, 0.45 * k, 0.12], 6, 5);
    b.ellipsoid(s, [cx + d * 0.62 * k, cy + 0.55 * k, z + 0.08], [0.18 * k, 0.18 * k, 0.13], 6, 4);
    b.tube(s, [[cx + d * 0.75 * k, cy - 0.4 * k, z + 0.08], [cx + d * 0.8 * k, cy - 0.6 * k, z + 0.08]], 0.08 * k, { radial: 4 });
  }
  b.tube(s, [[cx - k, cy - 0.55 * k, z + 0.06], [cx, cy - 0.72 * k, z + 0.08], [cx + k, cy - 0.55 * k, z + 0.06]], 0.09 * k, { radial: 4 });
}
