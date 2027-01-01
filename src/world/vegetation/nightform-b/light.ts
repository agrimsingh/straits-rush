/** Bakes floodlight, sky glow and bounce off the lit road into a tree's vertices. Pure. */
import { ST, clamp, smooth, type Mesh, type V } from './mesh';

/** A bank of floodlights in the tree's frame. */
export interface Lamp { p: V; dir: V; k: number }

export interface LightOpts {
  lamps: Lamp[];
  /** Point on the lit road nearest the tree. */
  road: V;
  /** Extinction per metre through full foliage. */
  density: number;
  /** Share of output that spills outside the beam. */
  spill: number;
}

/** Optical depth of foliage on a coarse grid around one tree. */
class Grid {
  lo: V; n: [number, number, number]; d: Float32Array; cell: number;
  constructor(blobs: { p: V; r: number }[], density: number) {
    const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9];
    for (const b of blobs) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.p[k] - b.r); hi[k] = Math.max(hi[k], b.p[k] + b.r); }
    this.cell = Math.max(0.4, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 28);
    this.lo = lo; this.n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k] - lo[k]) / this.cell))) as [number, number, number];
    this.d = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
    for (const b of blobs) {
      const c = this.cell, r = Math.max(b.r, c * 0.6);
      const i0 = [0, 1, 2].map((k) => Math.max(0, Math.floor((b.p[k] - r - lo[k]) / c))), i1 = [0, 1, 2].map((k) => Math.min(this.n[k] - 1, Math.floor((b.p[k] + r - lo[k]) / c)));
      for (let z = i0[2]; z <= i1[2]; z++) for (let y = i0[1]; y <= i1[1]; y++) for (let x = i0[0]; x <= i1[0]; x++) {
        const q = Math.hypot(lo[0] + (x + 0.5) * c - b.p[0], lo[1] + (y + 0.5) * c - b.p[1], lo[2] + (z + 0.5) * c - b.p[2]) / (r + c * 0.5);
        if (q < 1) this.d[(z * this.n[1] + y) * this.n[0] + x] += density * (1 - q * q) * 0.5;
      }
    }
    for (let i = 0; i < this.d.length; i++) this.d[i] = Math.min(this.d[i], density * 1.5);
  }
  /** Light left after travelling from p along unit d. */
  through(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, skip = 0.5) {
    const c = this.cell, step = c * 0.9, nx = this.n[0], ny = this.n[1], nz = this.n[2];
    let tau = 0;
    for (let t = skip; t < max; t += step) {
      const i = Math.floor((x + dx * t - this.lo[0]) / c), j = Math.floor((y + dy * t - this.lo[1]) / c), k = Math.floor((z + dz * t - this.lo[2]) / c);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) {
        // Leaving for good once outside and heading away.
        if ((i < 0 && dx <= 0) || (i >= nx && dx >= 0) || (j < 0 && dy <= 0) || (j >= ny && dy >= 0) || (k < 0 && dz <= 0) || (k >= nz && dz >= 0)) break;
        continue;
      }
      tau += this.d[(k * ny + j) * nx + i] * step;
      if (tau > 5) break;
    }
    return Math.exp(-tau);
  }
}

/** Irradiance of one bank at a point, before facing and shadow. 1 is about what a crown beside the rig receives. */
export function irradiance(l: Lamp, x: number, y: number, z: number, spill: number) {
  const dx = x - l.p[0], dy = y - l.p[1], dz = z - l.p[2], d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1;
  const c = (dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / d;
  const beam = spill + (1 - spill) * smooth(-0.2, 0.6, c);
  return (l.k * beam * 260) / (d2 + 60) * (1 - smooth(35, 60, d));
}

const SKY: V[] = [[0, 1, 0], [0.8, 0.6, 0], [-0.8, 0.6, 0], [0, 0.6, 0.8], [0, 0.6, -0.8], [0.7, 0.1, 0.7], [-0.7, 0.1, -0.7], [0.7, 0.1, -0.7], [-0.7, 0.1, 0.7]];

export function baker(blobs: { p: V; r: number }[], o: LightOpts) {
  const g = blobs.length ? new Grid(blobs, o.density) : null;
  return (m: Mesh, wood: boolean) => {
    const a = m.a;
    for (let i = 0; i < m.n; i++) {
      const q = i * ST, x = a[q], y = a[q + 1], z = a[q + 2], nx = a[q + 3], ny = a[q + 4], nz = a[q + 5];
      let e = 0;
      for (const l of o.lamps) {
        const E = irradiance(l, x, y, z, o.spill);
        if (E < 0.01) continue;
        let dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z; const d = Math.hypot(dx, dy, dz) || 1;
        dx /= d; dy /= d; dz /= d;
        const nd = nx * dx + ny * dy + nz * dz;
        const face = wood ? clamp(nd * 0.9 + 0.1) : 0.04 + 0.96 * clamp(nd * 0.85 + 0.2) ** 1.8;
        if (face <= 0) continue;
        e += E * face * (g ? 0.05 + 0.95 * g.through(x, y, z, dx, dy, dz, Math.min(d, 16), wood ? 0.2 : 0.6) : 1);
      }
      let sky = 1;
      if (g) { sky = 0; for (const s of SKY) sky += g.through(x, y, z, s[0], s[1], s[2], 10, 0.4); sky /= SKY.length; }
      // Bounce off the floodlit road, from below on the track side.
      let bx = o.road[0] - x, by = o.road[1] - y, bz = o.road[2] - z; const bd = Math.hypot(bx, by, bz) || 1;
      bx /= bd; by /= bd; bz /= bd;
      const bf = wood ? clamp((nx * bx + ny * by + nz * bz) * 0.8 + 0.2) : clamp((nx * bx + ny * by + nz * bz) * 0.6 + 0.45);
      const bounce = (bf * 200) / (bd * bd + 150) * (g ? 0.2 + 0.8 * g.through(x, y, z, bx, by, bz, 10, 0.5) : 1);
      a[q + 11] = e; a[q + 12] = sky; a[q + 13] = bounce;
    }
  };
}
