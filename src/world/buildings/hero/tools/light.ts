// Bakes ambient occlusion, sky visibility and night irradiance at surface points.
import { Rng } from '../../core/geom';
import type { Vec3 } from '../../core/types';
import type { HeroLight, HeroWindow } from '../api';
import { Bvh } from './bvh';
import { kelvin, lin } from './mesh';

interface Emitter { p: Vec3; c: Vec3; k: number; range: number; dir?: Vec3; cos?: number; area?: boolean; shadow: boolean }

export class Lighter {
  private near: Bvh; private far: Bvh;
  private dirs: Float32Array;
  private em: Emitter[] = [];
  private grid = new Map<number, Emitter[]>();
  private cache = new Map<number, Float32Array>();
  private static AO = 3.5; private static SKY = 220;

  constructor(near: ArrayLike<number>, far: ArrayLike<number>, private ground: number, private rays = 32, private cell = 0.2) {
    this.near = new Bvh(near); this.far = new Bvh(far);
    // cosine-weighted hemisphere, z up
    const r = new Rng(7); this.dirs = new Float32Array(rays * 3);
    for (let i = 0; i < rays; i++) {
      const u = (i + 0.5) / rays, a = i * 2.39996 + r.next() * 0.2, s = Math.sqrt(u);
      this.dirs.set([Math.cos(a) * s, Math.sin(a) * s, Math.sqrt(1 - u)], i * 3);
    }
  }

  private glass: Bvh | null = null;
  setNear(t: ArrayLike<number>, glass?: ArrayLike<number>) { this.near = new Bvh(t); this.glass = glass?.length ? new Bvh(glass) : null; }
  /** Whether a hairline joint with backing lies just past a panel edge. */
  joint(p: Vec3, n: Vec3, e: Vec3) {
    const at = (k: number) => this.near.cast(p[0] + e[0] * k + n[0] * 0.05, p[1] + e[1] * k + n[1] * 0.05, p[2] + e[2] * k + n[2] * 0.05, -n[0], -n[1], -n[2], 0.3) - 0.05;
    return at(0.008) > 0.008 && Math.abs(at(0.05)) < 0.008;
  }
  /** Enclosure of a roofed point that sits behind clear glass. */
  private inside(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const G = this.glass!, R = 18;
    if (this.near.cast(x, y, z, 0, 1, 0, 25, true) >= 25) return 0;
    let hits = 0, open = 0;
    for (let i = 0; i < 8; i++) {
      const a = i * 0.785398 + 0.3, dx = Math.cos(a), dz = Math.sin(a);
      if (dx * nx + dz * nz < -0.1 && Math.abs(ny) < 0.7) continue;
      const dy = ny < -0.7 ? -0.25 : ny > 0.7 ? 0.15 : 0;
      const tg = G.cast(x, y, z, dx, dy, dz, R), back = G.back;
      const to = this.near.cast(x, y, z, dx, dy, dz, tg, true);
      if (to < tg) continue;
      if (tg < R) { if (back) hits++; else open++; } else open++;
    }
    return hits > 0 && open === 0 ? 1 : 0;
  }
  addLight(l: HeroLight) {
    let dir: Vec3 | undefined, cos: number | undefined;
    if (l.dir) {
      const n = Math.hypot(...l.dir) || 1; dir = [l.dir[0] / n, l.dir[1] / n, l.dir[2] / n];
      const c = l.cone ?? 0.8; cos = Math.cos(Math.min(1.55, c > 3.2 ? (c * Math.PI) / 180 : c));
    }
    this.push({ p: l.pos, c: lin(l.color), k: l.intensity, range: Math.max(0.5, l.range), dir, cos, shadow: true });
  }
  addWindow(q: Vec3[], n: Vec3, w: HeroWindow) {
    const lit = w.cell ? w.lit * (w.litShare ?? 0.25) : w.lit;
    if (lit <= 0.05) return;
    const W = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]), H = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1], q[3][2] - q[0][2]);
    const nu = Math.min(12, Math.max(1, Math.round(W / 4))), nv = Math.min(30, Math.max(1, Math.round(H / 4)));
    const area = (W * H) / (nu * nv), c = kelvin(w.kelvin ?? 3800);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const s = (i + 0.5) / nu, t = (j + 0.5) / nv;
      const p = [0, 1, 2].map((k) => q[0][k] + (q[1][k] - q[0][k]) * s + (q[3][k] - q[0][k]) * t + n[k] * 0.6) as Vec3;
      this.push({ p, c, k: lit * (1 - 0.5 * (w.blind ?? 0)) * Math.min(0.6, 0.08 + area * 0.04), range: Math.min(7, 2.5 + Math.sqrt(area)), dir: n, area: true, shadow: false });
    }
  }
  private key(x: number, y: number, z: number) { return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512); }
  private push(e: Emitter) {
    this.em.push(e); const G = 8, r = e.range;
    for (let x = Math.floor((e.p[0] - r) / G); x <= Math.floor((e.p[0] + r) / G); x++)
      for (let y = Math.floor((e.p[1] - r) / G); y <= Math.floor((e.p[1] + r) / G); y++)
        for (let z = Math.floor((e.p[2] - r) / G); z <= Math.floor((e.p[2] + r) / G); z++) {
          const k = this.key(x, y, z), l = this.grid.get(k); if (l) l.push(e); else this.grid.set(k, [e]);
        }
  }
  lit(x: number, y: number, z: number) { return this.grid.get(this.key(Math.floor(x / 8), Math.floor(y / 8), Math.floor(z / 8)))?.some((e) => e.shadow && Math.hypot(e.p[0] - x, e.p[1] - y, e.p[2] - z) < e.range * 0.5) ?? false; }

  /** Whether a surface point is buried inside other geometry. */
  buried(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const t = this.near.cast(x + nx * 0.003, y + ny * 0.003, z + nz * 0.003, nx, ny, nz, 3);
    return t > 0.12 && t < 3 && this.near.back;
  }

  /** [ao, sky, r, g, b, indoor] */
  sample(x: number, y: number, z: number, nx: number, ny: number, nz: number): Float32Array {
    const c = this.cell, q = (v: number) => Math.floor(v / c) & 1023;
    // plane depth is keyed finely so parallel layers never share a sample
    const depth = Math.floor((x * nx + y * ny + z * nz) / 0.03) & 255;
    const key = (((q(x) * 1024 + q(y)) * 1024 + q(z)) * 256 + depth) * 512 + ((Math.round(nx * 3) + 3) * 64 + (Math.round(ny * 3) + 3) * 8 + Math.round(nz * 3) + 3);
    const hit = this.cache.get(key); if (hit) return hit;
    let ox = x + nx * 0.02, oy = Math.max(y + ny * 0.02, this.ground + 0.03), oz = z + nz * 0.02;
    // backing seen only through narrow joints: light it like the cladding in front
    const cover = this.near.cast(x + nx * 0.003, y + ny * 0.003, z + nz * 0.003, nx, ny, nz, 0.12);
    if (cover < 0.12) { const k = cover + 0.03; ox = x + nx * k; oy = Math.max(y + ny * k, this.ground + 0.03); oz = z + nz * k; }
    // tangent frame
    let tx = -nz, ty = 0, tz = nx; if (Math.abs(ny) > 0.95) { tx = 1; ty = 0; tz = 0; }
    const d = tx * nx + ty * ny + tz * nz; tx -= nx * d; ty -= ny * d; tz -= nz * d; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const rot = ((key % 997) / 997) * 6.283, cr = Math.cos(rot), sr = Math.sin(rot);
    let ao = 0, sky = 0, skyW = 0;
    const R = Lighter.AO, F = Lighter.SKY;
    for (let i = 0; i < this.rays; i++) {
      const a0 = this.dirs[i * 3], b0 = this.dirs[i * 3 + 1], h = this.dirs[i * 3 + 2], a = a0 * cr - b0 * sr, b = a0 * sr + b0 * cr;
      const dx = tx * a + bx * b + nx * h, dy = ty * a + by * b + ny * h, dz = tz * a + bz * b + nz * h;
      const tg = dy < -1e-4 ? (this.ground - oy) / dy : Infinity;
      let t = Math.min(tg, this.near.cast(ox, oy, oz, dx, dy, dz, Math.min(R, tg)));
      ao += t >= R ? 1 : Math.sqrt(t / R);
      if (dy > 0.02) {
        const w = 0.4 + dy; skyW += w;
        if (t >= R) {
          t = this.near.cast(ox, oy, oz, dx, dy, dz, F, true);
          if (t >= F) t = this.far.cast(ox, oy, oz, dx, dy, dz, F, true);
          sky += w * (t >= F ? 1 : 0.35 * Math.min(1, t / 120));
        }
      }
    }
    ao /= this.rays;
    // downward faces see little sky; keep a floor for bounce
    const vis = skyW > this.rays * 0.05 ? sky / skyW : 0.25 * ao;
    const out = new Float32Array([ao, vis, 0, 0, 0, this.glass && vis < 0.3 ? this.inside(ox, oy, oz, nx, ny, nz) : 0]);
    const L = this.grid.get(this.key(Math.floor(x / 8), Math.floor(y / 8), Math.floor(z / 8)));
    if (L) for (const e of L) {
      let dx = e.p[0] - ox, dy = e.p[1] - oy, dz = e.p[2] - oz; const dist = Math.hypot(dx, dy, dz);
      if (dist >= e.range || dist < 1e-3) continue;
      dx /= dist; dy /= dist; dz /= dist;
      const ndl = dx * nx + dy * ny + dz * nz;
      const lam = e.area ? Math.max(0, ndl * 0.8 + 0.2) : Math.max(0, ndl);
      if (lam <= 0 && !e.shadow) continue;
      let f = 1 - (dist / e.range) ** 2; f *= f;
      if (e.dir) {
        const cs = -(dx * e.dir[0] + dy * e.dir[1] + dz * e.dir[2]);
        if (e.area) f *= Math.max(0, cs * 0.7 + 0.3);
        else f *= Math.min(1, Math.max(0, (cs - e.cos!) / ((1 - e.cos!) * 0.5)));
      }
      if (f <= 0.002) continue;
      let k: number;
      if (e.area) k = e.k * f * lam;
      else {
        // intensity 1 gives about 1 at a third of the range
        const r0 = e.range / 3, att = (1.6 * r0 * r0) / (dist * dist + 0.8 * r0 * r0) * f;
        // soft shadow from two taps across the fixture
        const j = Math.min(0.6, 0.15 + dist * 0.04), far = Math.max(0, dist - 0.2);
        let vis2 = this.near.cast(ox, oy, oz, dx, dy, dz, far, true) < far ? 0 : 0.5;
        const ex = dx * dist + tx * j * (cr), ey = dy * dist + by * j * sr + 0.1, ez = dz * dist + tz * j * cr, el = Math.hypot(ex, ey, ez);
        if (this.near.cast(ox, oy, oz, ex / el, ey / el, ez / el, Math.max(0, el - 0.2), true) >= el - 0.2) vis2 += 0.5;
        k = e.k * att * (0.08 + vis2 * (0.15 + 0.85 * lam));
      }
      out[2] += e.c[0] * k; out[3] += e.c[1] * k; out[4] += e.c[2] * k;
    }
    // soft knee so overlapping fixtures keep detail
    const mx = Math.max(out[2], out[3], out[4]);
    if (mx > 0.8) { const s = (0.8 + (mx - 0.8) / (1 + (mx - 0.8) * 0.9)) / mx; out[2] *= s; out[3] *= s; out[4] *= s; }
    this.cache.set(key, out);
    return out;
  }
}
