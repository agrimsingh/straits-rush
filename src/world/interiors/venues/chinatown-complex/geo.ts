import { BufferAttribute, BufferGeometry } from 'three';
import type { Rect } from '../../kit/atlas';
import { Batch, PAT, type Surf, type V3 } from '../../kit/batch';
import type { Colliders } from './collide';
import type { Blob } from './shade';
import type { Signs } from './signs';
import type { Opening } from './vista';

const memo = new Map<string, Surf>();
export function S(c: number, r = 0.6, p = 1, m = 0, e = 0): Surf {
  const k = `${c},${r},${p},${m},${e}`;
  let s = memo.get(k); if (!s) memo.set(k, (s = { c, r, p, m, e }));
  return s;
}
export type L4 = [number, number, number, number];
export const OUT: L4 = [1, 1, 0, 0];

export const C = {
  white: S(0xd6d0c6, 0.85, 26), slab: S(0xcac4ba, 0.9, 26), salmon: S(0xc46a4c, 0.8, PAT.plaster), salmon2: S(0xc87a60, 0.8, PAT.plaster),
  yellow: S(0xd2b45a, 0.8, PAT.plaster), tile: S(0xd8d4cc, 0.35, PAT.walltile), tilePink: S(0xcc9a8c, 0.35, PAT.walltile), tileGreen: S(0x3e8a68, 0.35, PAT.walltile),
  floor: S(0x96928c, 0.6, 16), floor2: S(0xb0aca4, 0.6, 16), steel: S(0xb8babc, 0.36, PAT.brushed, 0.9), dull: S(0x8c8e90, 0.5, PAT.brushed, 0.8),
  duct: S(0x9a9c9e, 0.45, 27, 0.7), ductW: S(0xc4c2bc, 0.6, 27, 0.1), iron: S(0x242528, 0.55, 23, 0.3), black: S(0x1a1a1c, 0.5),
  pipe: S(0xd8d4c8, 0.55, 23), red: S(0x9a2e26, 0.55, 23), tube: S(0xfff8f0, 0.3, 0, 0, 6), granite: S(0xa4a29e, 0.5, 29), nose: S(0xc49a30, 0.65, 23),
};

/** Everything a builder writes into. */
export interface Ctx { b: Batch; g: Batch; gl: Batch; d: Batch; /** Sign-atlas geometry that goes away after closing. */ m: Batch; col: Colliders; blobs: Blob[]; sg: Signs; detail: number; fans: { x: number; y: number; z: number; ry: number }[]; views?: Opening[] }

/** Quad facing roughly along n. */
export function face(b: Batch, a: V3, p: V3, c: V3, d: V3, n: V3, uv?: Rect) {
  const ux = p[0] - a[0], uy = p[1] - a[1], uz = p[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const s = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  return s >= 0 ? b.quad(a, p, c, d, uv) : b.quad(p, a, d, c, uv && [uv[2], uv[1], uv[0], uv[3]]);
}

/** Box with chamfered edges on all sides that show. */
export function bbox(b: Batch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c = 0.02, bottom = false, top = true) {
  c = Math.min(c, (x1 - x0) / 3, (z1 - z0) / 3, (y1 - y0) / 3);
  const ring = (i: number): [number, number][] => [[x1 - c, z1 - i], [x1 - i, z1 - c], [x1 - i, z0 + c], [x1 - c, z0 + i], [x0 + c, z0 + i], [x0 + i, z0 + c], [x0 + i, z1 - c], [x0 + c, z1 - i]];
  const o = ring(0), n = ring(c * 0.8), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  const ya = bottom ? y0 + c : y0, yb = top ? y1 - c : y1;
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = o[i], e = o[j], p = n[i], q = n[j], d: V3 = [(a[0] + e[0]) / 2 - mx, 0, (a[1] + e[1]) / 2 - mz], l = Math.hypot(d[0], d[2]);
    face(b, [a[0], ya, a[1]], [e[0], ya, e[1]], [e[0], yb, e[1]], [a[0], yb, a[1]], d);
    if (top) face(b, [a[0], yb, a[1]], [e[0], yb, e[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [d[0], l, d[2]]);
    if (bottom) face(b, [a[0], ya, a[1]], [e[0], ya, e[1]], [q[0], y0, q[1]], [p[0], y0, p[1]], [d[0], -l, d[2]]);
  }
  const cap = (r: [number, number][], y: number, s: number) => {
    const k = b.vert(r[0][0], y, r[0][1], 0, s, 0, r[0][0], r[0][1]);
    for (let i = 1; i < 8; i++) b.vert(r[i][0], y, r[i][1], 0, s, 0, r[i][0], r[i][1]);
    for (let i = 1; i < 7; i++) s > 0 ? b.tri(k, k + i, k + i + 1) : b.tri(k, k + i + 1, k + i);
  };
  if (top) cap(n, y1, 1);
  if (bottom) cap(n, y0, -1);
  return b;
}
export const bcube = (b: Batch, x: number, y: number, z: number, w: number, h: number, d: number, c = 0.02, bottom = false) => bbox(b, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, c, bottom);

/** Vertical wall facing (-dz, dx): running toward +x it faces +z. */
export function wall(b: Batch, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) {
  const l = Math.hypot(x1 - x0, z1 - z0), o = x0 + z0;
  return b.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [o, y0, o + l, y1]);
}

/** Offset that marks unwrapped coordinates of curved surfaces for the venue shader. */
export const UNWRAPPED = 1000;

/**
 * Curved vertical band around (x, z) from angle a0 to a1; `out` 1 faces outward.
 * Projecting along the turning normal would smear patterns, so the band carries its own unwrapped
 * coordinates, running the same way as the projection on flat walls and starting at `u0`.
 */
export function arc(b: Batch, x: number, z: number, r: number, a0: number, a1: number, y0: number, y1: number, out = 1, n = 10, u0 = 0) {
  const k = b.count;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a), s = Math.sin(a), u = UNWRAPPED + u0 - (a - a0) * r * out;
    b.vert(x + c * r, y0, z + s * r, c * out, 0, s * out, u, y0); b.vert(x + c * r, y1, z + s * r, c * out, 0, s * out, u, y1);
    if (i) { const p = k + i * 2 - 2; if ((a1 - a0) * out > 0) { b.tri(p, p + 1, p + 3); b.tri(p, p + 3, p + 2); } else { b.tri(p, p + 3, p + 1); b.tri(p, p + 2, p + 3); } }
  }
}
/** Red paper lantern hanging with its centre at y. */
export function lantern(b: Batch, x: number, y: number, z: number, r = 0.2, top = y + r) {
  b.use(S(0xc02818, 0.6, 25, 0, 0.5)).ball(x, y, z, r, 0.8, 10);
  b.use(S(0xc8a040, 0.5, 23)).cyl(x, y + r * 0.72, z, r * 0.4, r * 0.15, 8).cyl(x, y - r * 0.87, z, r * 0.4, r * 0.15, 8);
  b.use(S(0xa82018, 0.8)).cyl(x, y - r * 1.7, z, r * 0.08, r * 0.85, 5);
  if (top > y + r) b.use(C.dull).tube([x, y + r * 0.8, z], [x, top, z], 0.006, 3);
}

/** Sign quad facing +z. */
export function decal(g: Batch, r: Rect, x: number, y: number, z: number, w: number, h: number, e = 0.15) {
  return g.use(S(e > 0.6 ? 0x808080 : 0xc8c8c8, 0.4, 0, 0, e)).quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], r);
}
export const decalAt = (g: Batch, r: Rect, x: number, y: number, z: number, ry: number, w: number, h: number, e = 0.15) => g.at(x, y, z, ry, () => decal(g, r, 0, 0, 0.012, w, h, e));

/** Two-sided hanging board. */
export function hang(c: Ctx, r: Rect, x: number, y: number, z: number, ry: number, w: number, h: number, top: number, e = 0.9) {
  c.b.at(x, y, z, ry, () => {
    c.b.use(C.iron).box(-w / 2 - 0.02, -0.02, -0.03, w / 2 + 0.02, h + 0.02, 0.03);
    for (const s of [-0.35, 0.35]) c.b.use(C.dull).tube([s * w, h, 0], [s * w, top - y, 0], 0.006, 3);
  });
  decalAt(c.g, r, x + Math.sin(ry) * 0.025, y, z + Math.cos(ry) * 0.025, ry, w, h, e);
  decalAt(c.g, r, x - Math.sin(ry) * 0.025, y, z - Math.cos(ry) * 0.025, ry + Math.PI, w, h, e);
}

const TUBES = [S(0xfff6ec, 0.3, 0, 0, 6), S(0xf2f6ff, 0.3, 0, 0, 5.4), S(0xfff0dc, 0.3, 0, 0, 6.4), S(0xf6fff4, 0.3, 0, 0, 5)];
/** Suspended fluorescent batten. */
export function batten(b: Batch, x: number, y: number, z: number, alongX: boolean, top: number) {
  // No two fittings hang quite alike or burn at quite the same colour.
  const h = Math.abs(Math.sin(x * 12.9 + z * 78.2) * 437.5) % 1, v = Math.floor(h * 4);
  b.at(x, y + (h - 0.5) * 0.05, z, (alongX ? 0 : Math.PI / 2) + (h - 0.5) * 0.04, () => {
    b.use(S(0xd8d6d0, 0.55, 23)).box(-0.63, 0.03, -0.06, 0.63, 0.09, 0.06);
    b.use(TUBES[v]).tube([-0.6, 0.012, 0], [0.6, 0.012, 0], 0.024, 6);
    b.use(C.dull);
    for (const s of [-0.45, 0.45]) if (top - y > 0.1) b.tube([s, 0.08, 0], [s, top - y, 0], 0.005, 3);
  });
}

/** Railing with balusters between two points at floor level. */
export function rail(b: Batch, a: V3, c: V3, s: Surf = C.steel, h = 1.05, gap = 0.14) {
  const l = Math.hypot(c[0] - a[0], c[2] - a[2]), n = Math.max(1, Math.round(l / gap));
  const at = (t: number, y: number): V3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t + y, a[2] + (c[2] - a[2]) * t];
  b.use(s).tube(at(0, h), at(1, h), 0.025, 6).beam(at(0, 0.1), at(1, 0.1), 0.03);
  for (let i = 0; i <= n; i++) { const post = i % 10 === 0 || i === n; b.beam(at(i / n, post ? 0 : 0.1), at(i / n, h), post ? 0.045 : 0.016); }
}

/** Industrial wall fan: a wide wire cage on a bent arm. Blades are instanced separately. */
export function wallFan(c: Ctx, x: number, y: number, z: number, ry: number) {
  const b = c.d;
  b.at(x, y, z, ry, () => {
    b.use(C.iron).cube(0, -0.45, 0.02, 0.1, 0.24, 0.04).tube([0, -0.33, 0.02], [0, -0.3, 0.25], 0.02, 5).tube([0, -0.3, 0.25], [0, -0.08, 0.3], 0.02, 5);
    b.push(0, 0, 0.36, 0, 1.85);
    b.use(C.iron).cyl(0, -0.18, 0, 0.08, 0.14, 8);
    b.use(S(0x2a4a90, 0.4)).cyl(0, 0.1, 0, 0.06, 0.015, 8);
    b.use(S(0x34363a, 0.6, 0));
    const dome = (r: number) => 0.11 * (1 - (r / 0.4) ** 2);
    for (const r of [0.4, 0.33, 0.25, 0.16]) b.lathe(0, dome(r), 0, [[r, -0.004], [r, 0.004], [r - 0.006, 0.004]], 18);
    b.lathe(0, -0.07, 0, [[0.3, -0.004], [0.3, 0.004], [0.294, 0.004]], 14);
    // Spokes as flat double-sided strips keep the dense cage affordable.
    const n = c.detail > 0 ? 28 : 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a), w = 0.0035;
      const P = (r: number, s: number): V3 => [cs * r - sn * w * s, dome(r), sn * r + cs * w * s];
      for (const [r0, r1] of [[0.06, 0.25], [0.25, 0.4]]) { b.quad(P(r0, -1), P(r1, -1), P(r1, 1), P(r0, 1)); b.quad(P(r0, 1), P(r1, 1), P(r1, -1), P(r0, -1)); }
    }
    b.pop();
  });
  c.fans.push({ x: x + Math.sin(ry) * 0.36, y, z: z + Math.cos(ry) * 0.36, ry });
}

export function sized(verts: number) {
  const b = new Batch();
  b.pos.reserve(verts * 3); b.nor.reserve(verts * 3); b.uv.reserve(verts * 2); b.colr.reserve(verts * 3); b.surf.reserve(verts * 4);
  b.idx = new Uint32Array(verts * 5);
  return b;
}

/** Build geometry in slices. Vertices without fixed light take the plan lighting. */
export function* bake(b: Batch): Generator<void, BufferGeometry> {
  const g = new BufferGeometry(), n = b.count, N = 1 << 14;
  g.setAttribute('position', new BufferAttribute(b.pos.out(), 3));
  g.setAttribute('normal', new BufferAttribute(b.nor.out(), 3));
  yield;
  g.setAttribute('uv', new BufferAttribute(b.uv.out(), 2));
  g.setAttribute('color', new BufferAttribute(b.colr.out(), 3));
  const s = b.surf.a, s8 = new Uint8Array(n * 4), l8 = new Uint8Array(n * 4), lit = b.lit;
  new Uint32Array(l8.buffer).fill(new Uint32Array(new Uint8Array([0, 255, 0, 0]).buffer)[0]);
  for (let i = 0; i < n * 4; i += 4) {
    s8[i] = s[i] * 255; s8[i + 1] = s[i + 1] * 255; s8[i + 2] = Math.min(255, s[i + 2] * 32); s8[i + 3] = s[i + 3] * 8;
    if (i % (N * 4) === N * 4 - 4) yield;
  }
  const c8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0; i < lit.length; i += 5) {
    const o = lit[i] * 4;
    l8[o] = c8(lit[i + 1] * 255); l8[o + 1] = c8(lit[i + 2] * 255); l8[o + 2] = c8(lit[i + 3] * 100); l8[o + 3] = c8(lit[i + 4] * 255);
    if (i % (N * 5) === N * 5 - 5) yield;
  }
  g.setAttribute('aSurf', new BufferAttribute(s8, 4, true));
  g.setAttribute('aLight', new BufferAttribute(l8, 4, true));
  g.setIndex(new BufferAttribute(b.idx.slice(0, b.ni), 1));
  yield;
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
