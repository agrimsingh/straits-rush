// Cheap wall-frame primitives with baked occlusion and soft weathering gradients.
import { at } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Vec3 } from '../../core/types';

/**
 * Projecting member with optional faces. Faces: 1 front, 2 sides, 4 top, 8 bottom.
 * `k` darkens the inner end of reveals.
 */
export function member(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, faces: number, k = 0.6, d0 = 0, aoLo = 1) {
  const x0 = f.x + f.tx * s0, z0 = f.z + f.tz * s0, x1 = f.x + f.tx * s1, z1 = f.z + f.tz * s1;
  const ax = f.nx * d0, az = f.nz * d0, bx = f.nx * d, bz = f.nz * d, y0 = f.y + h0, y1 = f.y + h1, vo = f.y - g.groundY;
  if (faces & 1) {
    const i = g.vtx(x0 + bx, y0, z0 + bz, f.nx, 0, f.nz, s0, vo + h0, aoLo);
    g.vtx(x1 + bx, y0, z1 + bz, f.nx, 0, f.nz, s1, vo + h0, aoLo);
    g.vtx(x1 + bx, y1, z1 + bz, f.nx, 0, f.nz, s1, vo + h1, 1);
    g.vtx(x0 + bx, y1, z0 + bz, f.nx, 0, f.nz, s0, vo + h1, 1);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  if (faces & 2) {
    let i = g.vtx(x0 + ax, y0, z0 + az, -f.tx, 0, -f.tz, d0, vo + h0, k);
    g.vtx(x0 + bx, y0, z0 + bz, -f.tx, 0, -f.tz, d, vo + h0, 1);
    g.vtx(x0 + bx, y1, z0 + bz, -f.tx, 0, -f.tz, d, vo + h1, 1);
    g.vtx(x0 + ax, y1, z0 + az, -f.tx, 0, -f.tz, d0, vo + h1, k);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
    i = g.vtx(x1 + bx, y0, z1 + bz, f.tx, 0, f.tz, d, vo + h0, 1);
    g.vtx(x1 + ax, y0, z1 + az, f.tx, 0, f.tz, d0, vo + h0, k);
    g.vtx(x1 + ax, y1, z1 + az, f.tx, 0, f.tz, d0, vo + h1, k);
    g.vtx(x1 + bx, y1, z1 + bz, f.tx, 0, f.tz, d, vo + h1, 1);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  if (faces & 4) {
    const i = g.vtx(x0 + bx, y1, z0 + bz, 0, 1, 0, s0, d, 1);
    g.vtx(x1 + bx, y1, z1 + bz, 0, 1, 0, s1, d, 1);
    g.vtx(x1 + ax, y1, z1 + az, 0, 1, 0, s1, d0, k + 0.15);
    g.vtx(x0 + ax, y1, z0 + az, 0, 1, 0, s0, d0, k + 0.15);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
  if (faces & 8) {
    const i = g.vtx(x0 + ax, y0, z0 + az, 0, -1, 0, s0, d0, k * 0.8);
    g.vtx(x1 + ax, y0, z1 + az, 0, -1, 0, s1, d0, k * 0.8);
    g.vtx(x1 + bx, y0, z1 + bz, 0, -1, 0, s1, d, 0.85);
    g.vtx(x0 + bx, y0, z0 + bz, 0, -1, 0, s0, d, 0.85);
    g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
  }
}

/** Soft rain stain: a fan darkest at `s, h - len*0.15` fading to `clear` on every side. 6 tris. */
export function stain(g: Sink, f: Frame, s: number, h: number, w: number, len: number, d: number, dark: Hex, clear: Hex, lean: number, u0 = 0) {
  const vo = f.y - g.groundY;
  const V = (u: number, v: number) => g.vtx(f.x + f.tx * u + f.nx * d, f.y + v, f.z + f.tz * u + f.nz * d, f.nx, 0, f.nz, u + u0, vo + v);
  g.color(dark); const i = V(s, h - len * 0.2);
  g.color(clear);
  V(s + w, h - len * 0.25); V(s + w * 0.6, h); V(s - w * 0.6, h); V(s - w, h - len * 0.25); V(s - w * 0.4 + lean, h - len); V(s + w * 0.4 + lean, h - len);
  for (let k = 0; k < 6; k++) g.tri(i, i + 1 + k, i + 1 + ((k + 1) % 6));
}

/** Band fading from colour `lo` at h0 to `hi` at h1. */
export function grad(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, lo: Hex, hi: Hex, u = 0, aoLo = 1, aoHi = 1) {
  if (s1 - s0 < 0.01 || h1 - h0 < 0.01) return;
  const A = at(f, s0, 0, d), B = at(f, s1, 0, d), vo = f.y - g.groundY;
  g.color(lo);
  const i = g.vtx(A[0], f.y + h0, A[2], f.nx, 0, f.nz, u + s0, vo + h0, aoLo);
  g.vtx(B[0], f.y + h0, B[2], f.nx, 0, f.nz, u + s1, vo + h0, aoLo);
  g.color(hi);
  g.vtx(B[0], f.y + h1, B[2], f.nx, 0, f.nz, u + s1, vo + h1, aoHi);
  g.vtx(A[0], f.y + h1, A[2], f.nx, 0, f.nz, u + s0, vo + h1, aoHi);
  g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
}

/** Downward-facing light panel in a wall frame. */
export function downlight(g: Sink, f: Frame, s: number, h: number, d: number, ws: number, wd: number) {
  const q: Vec3[] = [at(f, s - ws, h, d - wd), at(f, s + ws, h, d - wd), at(f, s + ws, h, d + wd), at(f, s - ws, h, d + wd)];
  g.quad(q[0], q[1], q[2], q[3]);
}

/** Split-unit condenser with a hexagonal fan grille. */
export function condenser(g: Sink, f: Frame, s: number, h: number, tone: Hex, full: boolean) {
  g.surf('paint', tone, 1);
  member(g, f, s - 0.42, h, s + 0.42, h + 0.6, 0.4, full ? 15 : 7, 0.55, 0.08, 0.85);
  g.surf('louvre', '#3e4042');
  const c = at(f, s - 0.12, h + 0.3, 0.42), i = g.vtx(c[0], c[1], c[2], f.nx, 0, f.nz, 0, 0);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, u = Math.cos(a) * 0.23, v = Math.sin(a) * 0.23;
    g.vtx(c[0] + f.tx * u, c[1] + v, c[2] + f.tz * u, f.nx, 0, f.nz, u * 2, v * 2);
    g.tri(i, i + 1 + k, i + 1 + ((k + 1) % 6));
  }
}
