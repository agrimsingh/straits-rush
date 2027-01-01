// Loose planting after Singapore terrace beds and green walls: overlapping mounds of broad-leaved
// shrubs at mixed heights, with the odd upright clump.
import { Rng, mixHex } from '../../core/geom';
import { F_TOP, at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Vec3 } from '../../core/types';

export const LEAF: Hex[] = ['#3a5226', '#46602c', '#52702f', '#5e7a34', '#6c8438', '#7c8c40'];

/** A rounded, lumpy mound of leaves: 3 × seg triangles. */
function mound(g: Sink, x: number, y: number, z: number, rx: number, ry: number, rz: number, seg: number, rng: Rng) {
  const a0 = rng.range(0, 6.28), base = g.vertexCount;
  for (let j = 0; j < 2; j++) for (let i = 0; i < seg; i++) {
    const a = a0 + ((i + j * 0.5) / seg) * 6.2832, c = Math.cos(a), s = -Math.sin(a), k = rng.range(0.82, 1.15), w = j ? 0.78 : 1;
    g.vtx(x + c * rx * w * k, y + (j ? ry * 0.62 * rng.range(0.85, 1.15) : 0), z + s * rz * w * k, c * (j ? 0.75 : 0.97), j ? 0.66 : 0.25, s * (j ? 0.75 : 0.97), i * rx, j * ry, j ? 0.95 : 0.6);
  }
  const top = g.vtx(x + rng.range(-0.2, 0.2) * rx, y + ry, z + rng.range(-0.2, 0.2) * rz, 0, 1, 0, rx * seg * 0.5, ry * 1.6, 1);
  for (let i = 0; i < seg; i++) {
    const a = base + i, b = base + ((i + 1) % seg), c = a + seg, d = b + seg;
    g.tri(a, b, c); g.tri(b, d, c); g.tri(c, d, top);
  }
}

/** One broad leaf lying over the surface of a mound. */
function leaf(g: Sink, o: Vec3, a: number, len: number, rise: number, w: number) {
  const cx = Math.cos(a), cz = Math.sin(a), m: Vec3 = [o[0] + cx * len * 0.5, o[1] + rise * 0.7, o[2] + cz * len * 0.5];
  g.quad(o, [m[0] - cz * w, m[1], m[2] + cx * w], [o[0] + cx * len, o[1] + rise, o[2] + cz * len], [m[0] + cz * w, m[1], m[2] - cx * w], [0.75, 0.95, 1, 0.95]);
}

/** A shrub of several overlapping mounds. `n` sets how many lobes and leaves it gets. */
export function tuft(g: Sink, x: number, y: number, z: number, r: number, tall: number, rng: Rng, n = 7) {
  const i0 = rng.int(0, LEAF.length - 2), base = LEAF[i0], H = r * Math.min(1.5, 0.55 + tall * 0.55), a0 = rng.range(0, 6.28);
  g.surf({ mat: 'foliage', color: base, ao: 0.95 });
  mound(g, x, y, z, r * 0.85, H, r * 0.8, 6, rng);
  const lobes = n >= 8 ? 3 : n >= 5 ? 2 : 1;
  for (let i = 0; i < lobes; i++) {
    const a = a0 + (i / lobes) * 6.28 + rng.range(-0.5, 0.5), s = r * rng.range(0.45, 0.65);
    g.color(LEAF[Math.max(0, Math.min(LEAF.length - 1, i0 + rng.int(-1, 1)))]);
    mound(g, x + Math.cos(a) * r * 0.6, y, z + Math.sin(a) * r * 0.6, s, H * rng.range(0.5, 0.8), s, 5, rng);
  }
  g.color(mixHex(base, LEAF[5], 0.4));
  for (let i = 0; i < Math.ceil(n / 2); i++) {
    const a = a0 + i * 2.4;
    leaf(g, [x + Math.cos(a) * r * 0.3, y + H * rng.range(0.6, 0.85), z + Math.sin(a) * r * 0.3], a, r * 0.6, r * rng.range(-0.15, 0.15), r * 0.2);
  }
}

/** Planting along a ledge in loose drifts of mixed height. */
export function bed(g: Sink, f: Frame, s0: number, s1: number, h: number, d: number, rng: Rng, size = 0.7, n = 6) {
  g.surf({ mat: 'gravel', color: '#3a3028', ao: 0.8 });
  g.box(f, s0, h, d - size * 0.5, s1, h + 0.12, d + size * 0.4, F_TOP, 0.8);
  const ph = rng.range(0, 6);
  for (let s = s0 + size * 0.6; s < s1 - size * 0.4; s += size * rng.range(1.2, 1.9)) {
    const wave = 0.5 + 0.5 * Math.sin(s * 0.45 + ph);
    const q = at(f, s, h + 0.05, d + rng.range(-0.15, 0.1) * size);
    tuft(g, q[0], q[1], q[2], size * rng.range(0.8, 1.15), 0.4 + wave * 1.1 + rng.range(0, 0.4), rng, n);
  }
}

/** A green wall of soft, overlapping leaf clusters in drifting patches of colour. */
export function greenWall(g: Sink, f: Frame, s0: number, s1: number, h0: number, h1: number, d: number, rng: Rng, step = 0.9, foot?: (s: number) => number) {
  g.surf({ mat: 'foliage', color: '#2e3e22', ao: 0.85 });
  if (foot) { const n = Math.max(1, Math.round((s1 - s0) / 1.5)), w = (s1 - s0) / n; for (let i = 0; i < n; i++) { const x = s0 + i * w; g.quad(at(f, x, foot(x), d), at(f, x + w, foot(x + w), d), at(f, x + w, h1, d), at(f, x, h1, d)); } }
  else g.rect(f, s0, h0, s1, h1, d);
  const ph = rng.range(0, 9), N = 6;
  g.surf({ mat: 'foliage', color: LEAF[0], ao: 0.95 });
  const V = (x: number, y: number, o: number, nx: number, ny: number, ao: number) => {
    const q = at(f, Math.min(s1, Math.max(s0, x)), Math.min(h1, foot ? y : Math.max(h0, y)), d + o);
    return g.vtx(q[0], q[1], q[2], f.nx * 0.8 + f.tx * nx, ny, f.nz * 0.8 + f.tz * nx, x, y, ao);
  };
  for (let h = h0 + step * 0.4; h < h1 - step * 0.2; h += step * 0.8) for (let s = s0 + step * 0.4; s < s1 - step * 0.2; s += step) {
    const x = s + rng.range(-0.3, 0.3) * step, y = h + rng.range(-0.3, 0.3) * step, k = step * rng.range(0.6, 0.95);
    if (foot && y < foot(x)) continue;
    const v = Math.sin(x * 0.35 + y * 0.5 + ph) + Math.sin(x * 0.9 - y * 0.7 + ph * 2) * 0.6 + rng.range(-0.7, 0.7);
    g.color(LEAF[Math.max(0, Math.min(LEAF.length - 1, Math.floor((v + 1.8) * 1.6)))]);
    const c = V(x, y, 0.12 + rng.range(0, 0.12), 0, 0.2, 1), a = rng.range(0, 1);
    for (let i = 0; i < N; i++) { const t = a + (i / N) * 6.2832, q = k * rng.range(0.75, 1.15); V(x + Math.cos(t) * q, y + Math.sin(t) * q, 0.02, Math.cos(t) * 0.6, Math.sin(t) * 0.6, 0.8); }
    for (let i = 0; i < N; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % N));
  }
}

/** One soft cluster of leaves hanging over a lip, centred at (s, h, d) on a wall frame: 5 triangles. */
export function cluster(g: Sink, f: Frame, s: number, h: number, d: number, rx: number, ry: number, rng: Rng) {
  const V = (x: number, y: number, o: number, nx: number, ny: number, ao: number) => {
    const q = at(f, s + x, h + y, d + o);
    return g.vtx(q[0], q[1], q[2], f.nx * 0.75 + f.tx * nx, ny, f.nz * 0.75 + f.tz * nx, s + x, h + y, ao);
  };
  const c = V(0, 0, 0.25, 0, 0.35, 1), a = rng.range(0, 1.2);
  for (let i = 0; i < 5; i++) {
    const t = a + (i / 5) * 6.2832, k = rng.range(0.7, 1.2), cx = Math.cos(t), cy = Math.sin(t);
    V(cx * rx * k, cy * ry * k, -0.05, cx * 0.6, cy * 0.6 + 0.2, cy > 0 ? 0.9 : 0.65);
  }
  for (let i = 0; i < 5; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % 5));
}
