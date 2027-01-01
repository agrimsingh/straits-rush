/** The ground as drawn around the camera: steps, kerbs, planters, terraces and planting the walkable map leaves out. Node-safe. */

export const N = 384, CELL = 0.25, SPAN = N * CELL;
/** How far above and below the mapped floor a drawn surface may carry a body. */
export const UP = 0.9, DOWN = 0.12;
/** What a triangle is: ground or wall by its slope, soil that nobody stands in, a fitting to keep out of, or part of a building and its terrace. */
export const SOLID = 0, SOIL = 1, FITTING = 2, BUILT = 3;

const OFF = [0, 0, 0.25, 0, -0.25, 0, 0, 0.25, 0, -0.25];

/** Height field over a square of the world. */
export class HeightField {
  readonly h = new Float32Array(N * N).fill(-Infinity);
  /** Top of soil and water in each cell. */
  private soil = new Float32Array(N * N);
  /** Lowest and highest steep geometry in each cell. */
  private lo = new Float32Array(N * N);
  private hi = new Float32Array(N * N);
  private shut = new Uint8Array(N * N);
  /** Top of thin geometry about waist high, such as a handrail. */
  private bar = new Float32Array(N * N);
  /** 1 where a walker would brush something. */
  private tight = new Uint8Array(N * N);
  x0 = 1e9; z0 = 1e9; ref = 0;

  reset(x: number, y: number, z: number) {
    this.x0 = Math.floor((x - SPAN / 2) / 4) * 4; this.z0 = Math.floor((z - SPAN / 2) / 4) * 4; this.ref = y;
    this.h.fill(-Infinity); this.soil.fill(-Infinity); this.lo.fill(Infinity); this.hi.fill(-Infinity); this.shut.fill(0); this.tight.fill(0); this.bar.fill(-Infinity);
  }

  /** Adds triangles. `m` is an optional column-major transform; `kind` classifies a triangle by its first vertex. */
  add(P: ArrayLike<number>, I: ArrayLike<number> | null, m: ArrayLike<number> | null, from: number, to: number, kind?: (v: number) => number) {
    const { x0, z0, h, lo, hi, soil, bar } = this, top = this.ref + 4, bot = this.ref - 4, ceil = this.ref + 2.0;
    const A = m ? m[0]! : 1, B = m ? m[1]! : 0, C = m ? m[2]! : 0, D = m ? m[4]! : 0, E = m ? m[5]! : 1, F = m ? m[6]! : 0, G = m ? m[8]! : 0, H = m ? m[9]! : 0, J = m ? m[10]! : 1;
    const X = (m ? m[12]! : 0) - x0, Y = m ? m[13]! : 0, Z = (m ? m[14]! : 0) - z0;
    for (let t = from; t + 2 < to; t += 3) {
      const ia = I ? I[t]! : t, a = ia * 3, b = (I ? I[t + 1]! : t + 1) * 3, c = (I ? I[t + 2]! : t + 2) * 3;
      const ay = B * P[a]! + E * P[a + 1]! + H * P[a + 2]! + Y, by = B * P[b]! + E * P[b + 1]! + H * P[b + 2]! + Y, cy = B * P[c]! + E * P[c + 1]! + H * P[c + 2]! + Y;
      const minY = Math.min(ay, by, cy), maxY = Math.max(ay, by, cy);
      if (minY > top || maxY < bot) continue;
      const ax = A * P[a]! + D * P[a + 1]! + G * P[a + 2]! + X, bx = A * P[b]! + D * P[b + 1]! + G * P[b + 2]! + X, cx = A * P[c]! + D * P[c + 1]! + G * P[c + 2]! + X;
      const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx);
      if (maxX < 0 || minX > SPAN) continue;
      const az = C * P[a]! + F * P[a + 1]! + J * P[a + 2]! + Z, bz = C * P[b]! + F * P[b + 1]! + J * P[b + 2]! + Z, cz = C * P[c]! + F * P[c + 1]! + J * P[c + 2]! + Z;
      const minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
      if (maxZ < 0 || minZ > SPAN) continue;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-7) continue;
      const what = kind ? kind(ia) : SOLID, flat = Math.abs(ny) / l > 0.75;
      if (what === BUILT) {
        // Awnings and upper floors hang clear of heads; tables, chairs and walls do not.
        if (minY > ceil) continue;
        if (!flat || maxY > this.ref + 0.45) { this.mark(ax, az, bx, bz, cx, cz, minY, Math.min(maxY, ceil), flat); continue; }
      }
      // Thin bars and the tops of parapets.
      const thin = maxY - minY < 0.2 && maxY > this.ref + 0.6 && what !== SOIL && (!flat || l < 0.6 || Math.min(maxX - minX, maxZ - minZ) < 0.7 || what === FITTING);
      if (thin) {
        const ab = Math.hypot(ux, uz), ac = Math.hypot(vx, vz), L = Math.max(ab, ac), ex = ab > ac ? bx : cx, ez = ab > ac ? bz : cz, n = Math.min(600, Math.ceil(L / (CELL * 0.7)) + 1);
        for (let s = 0; s <= n; s++) {
          const i = Math.floor((ax + ((ex - ax) * s) / n) / CELL), j = Math.floor((az + ((ez - az) * s) / n) / CELL);
          if (i >= 0 && j >= 0 && i < N && j < N && maxY > bar[j * N + i]!) bar[j * N + i] = maxY;
        }
      }
      if (flat && what !== FITTING) {
        if (minY > ceil) continue;
        const out = what === SOIL ? soil : h;
        const i0 = Math.max(0, Math.floor(minX / CELL)), i1 = Math.min(N - 1, Math.floor(maxX / CELL));
        const j0 = Math.max(0, Math.floor(minZ / CELL)), j1 = Math.min(N - 1, Math.floor(maxZ / CELL));
        const det = ux * vz - vx * uz;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const px = (i + 0.5) * CELL - ax, pz = (j + 0.5) * CELL - az, p = (px * vz - vx * pz) / det, q = (ux * pz - px * uz) / det;
          if (p < -0.01 || q < -0.01 || p + q > 1.01) continue;
          const y = ay + uy * p + vy * q, k = j * N + i;
          if (y > out[k]! && y < ceil) out[k] = y;
        }
      } else if (what === FITTING || maxY - minY > 0.3) {
        // Steep faces mark the cells they cross.
        const ab = Math.hypot(ux, uz), ac = Math.hypot(vx, vz), bc = Math.hypot(cx - bx, cz - bz);
        let sx = ax, sz = az, ex = bx, ez = bz, L = ab;
        if (ac > ab && ac >= bc) { ex = cx; ez = cz; L = ac; } else if (bc > ab && bc > ac) { sx = bx; sz = bz; ex = cx; ez = cz; L = bc; }
        const n = Math.min(600, Math.ceil(L / (CELL * 0.7)) + 1);
        for (let s = 0; s <= n; s++) {
          const i = Math.floor((sx + ((ex - sx) * s) / n) / CELL), j = Math.floor((sz + ((ez - sz) * s) / n) / CELL);
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const k = j * N + i;
          if (minY < lo[k]!) lo[k] = minY;
          if (maxY > hi[k]!) hi[k] = maxY;
        }
      }
    }
  }

  private mark(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, lo: number, hi: number, flat: boolean) {
    if (flat) {
      const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) / CELL)), i1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, cx) / CELL));
      const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz) / CELL)), j1 = Math.min(N - 1, Math.floor(Math.max(az, bz, cz) / CELL));
      if ((i1 - i0) * (j1 - j0) > 400) return;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.block(j * N + i, lo, hi);
      return;
    }
    const ab = Math.hypot(bx - ax, bz - az), ac = Math.hypot(cx - ax, cz - az), bc = Math.hypot(cx - bx, cz - bz);
    let sx = ax, sz = az, ex = bx, ez = bz, L = ab;
    if (ac > ab && ac >= bc) { ex = cx; ez = cz; L = ac; } else if (bc > ab && bc > ac) { sx = bx; sz = bz; ex = cx; ez = cz; L = bc; }
    const n = Math.min(400, Math.ceil(L / (CELL * 0.8)) + 1);
    for (let s = 0; s <= n; s++) {
      const i = Math.floor((sx + ((ex - sx) * s) / n) / CELL), j = Math.floor((sz + ((ez - sz) * s) / n) / CELL);
      if (i >= 0 && j >= 0 && i < N && j < N) this.block(j * N + i, lo, hi);
    }
  }
  private block(k: number, lo: number, hi: number) { if (lo < this.lo[k]!) this.lo[k] = lo; if (hi > this.hi[k]!) this.hi[k] = hi; }

  /** Keeps people out of a disc, such as a shrub or a trunk. */
  plant(x: number, z: number, r: number) {
    const cx = (x - this.x0) / CELL, cz = (z - this.z0) / CELL, R = r / CELL;
    for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(N - 1, Math.floor(cz + R)); j++) for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(N - 1, Math.floor(cx + R)); i++)
      if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2 < R * R) this.shut[j * N + i] = 3;
  }

  /** Closes off planters with their coping and notes where walkers fit. Call once after adding. */
  finish() {
    const { h, soil, shut, lo, hi, tight } = this, R = 3;
    for (let k = 0; k < h.length; k++) {
      const s = soil[k]!;
      if (s === -Infinity || h[k]! > s + 0.1) continue;
      if (s > h[k]!) h[k] = s;
      shut[k] = 2;
    }
    for (let k = 0; k < h.length; k++) {
      if (shut[k] !== 2 || (shut[k - 1] === 2 && shut[k + 1] === 2 && shut[k - N] === 2 && shut[k + N] === 2)) continue;
      const i = k % N, j = (k - i) / N, s = soil[k]!;
      for (let v = Math.max(0, j - R); v <= Math.min(N - 1, j + R); v++) for (let u = Math.max(0, i - R); u <= Math.min(N - 1, i + R); u++) {
        const q = v * N + u;
        if (!shut[q] && h[q]! > s - 0.05 && h[q]! < s + 0.3) shut[q] = 1;
      }
    }
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i, f = Math.max(h[k]!, this.ref - 1);
      const hard = shut[k] === 3 || (hi[k]! > f + 0.5 && lo[k]! < f + 1.5) || h[k]! > this.ref + UP + 0.3;
      if (!hard) continue;
      tight[k] = tight[k - 1] = tight[k + 1] = tight[k - N] = tight[k + N] = 1;
    }
  }

  private cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  }
  /** Drawn height under (x, z) for someone the map puts at `y`. NaN inside a planter or under something taller. */
  at(x: number, y: number, z: number) {
    const k = this.cell(x, z);
    if (k < 0) return y;
    const f = this.h[k]!, s = this.shut[k]!;
    // People on a deck or a rise well away from the sampled ground keep their own floor.
    if (Math.abs(y - this.ref) > 2.5) return y;
    if (s === 3 || f > y + UP || (s && f > y + 0.08)) return NaN;
    return f > y - DOWN ? f : y;
  }
  /** Whether someone can walk through (x, z) without brushing a wall. */
  open(x: number, y: number, z: number) {
    const k = this.cell(x, z);
    if (k < 0 || Math.abs(y - this.ref) > 2.5) return true;
    const f = this.at(x, y, z);
    return f === f && !this.tight[k];
  }
  covers(x: number, z: number) { return this.cell(x, z) >= 0; }
  /** Whether ground measured ahead of time vouches for standing here, whatever the map says. */
  vouches(_x: number, _y: number, _z: number): boolean { return false; }
  /** Distance ahead to a drawn handrail, or -1. */
  rail(x: number, y: number, z: number, dx: number, dz: number, reach = 3) {
    for (let d = 0; d <= reach; d += 0.1) {
      const k = this.cell(x + dx * d, z + dz * d);
      if (k < 0) return -1;
      const b = this.bar[k]! - y, w = this.hi[k]! - y;
      if ((b > 0.8 && b < 1.35) || (w > 0.85 && w < 1.35 && this.lo[k]! < y + 1.2)) return d;
    }
    return -1;
  }
  /** Where the feet go: the drawn height, or the mapped one where that is unusable. */
  feet(x: number, y: number, z: number) { const f = this.at(x, y, z); return f === f ? f : y; }
  /** Whether a body fits at (x, z) standing on `y`. */
  clear(x: number, y: number, z: number) {
    if (Math.abs(y - this.ref) > 2.5) return true;
    for (let q = 0; q < 10; q += 2) {
      const k = this.cell(x + OFF[q]!, z + OFF[q + 1]!);
      if (k < 0) continue;
      if (this.h[k]! > y + 0.4 || (this.hi[k]! > y + 0.5 && this.lo[k]! < y + 1.5)) return false;
    }
    return true;
  }
  /** Whether the ground under both feet is level. */
  level(x: number, y: number, z: number) {
    for (let q = 2; q < 10; q += 2) {
      const k = this.cell(x + OFF[q]!, z + OFF[q + 1]!);
      if (k >= 0 && this.h[k]! > y - 1 && Math.abs(this.h[k]! - y) > 0.1) return false;
    }
    return true;
  }
}
