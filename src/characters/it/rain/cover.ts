/** Where the drawn city keeps rain off people. Node-safe. */

export const N = 192, CELL = 0.5, SPAN = N * CELL;
/** Least and most headroom under a roof that shelters. */
const LOW = 2.1, HIGH = 8, SKY = 60;

export class CoverMap {
  /** Height of the ground. */
  readonly floor = new Float32Array(N * N);
  /** Lowest roof overhead. */
  readonly roof = new Float32Array(N * N);
  /** 1 where something stands in the way. */
  readonly shut = new Uint8Array(N * N);
  x0 = 1e9; z0 = 1e9; ref = 0;

  reset(x: number, y: number, z: number) {
    this.x0 = Math.floor((x - SPAN / 2) / 4) * 4; this.z0 = Math.floor((z - SPAN / 2) / 4) * 4; this.ref = y;
    this.floor.fill(-Infinity); this.roof.fill(Infinity); this.shut.fill(0);
  }

  /** Adds triangles. `ground` marks surfaces people may stand on; anything else low down is in the way. */
  add(P: ArrayLike<number>, I: ArrayLike<number> | null, m: ArrayLike<number> | null, from: number, to: number, ground: boolean, soft?: (v: number) => boolean) {
    const { x0, z0, ref, floor, roof, shut } = this, top = ref + SKY, bot = ref - 1.5, ceil = ref + LOW;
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
      if (l < 1e-6) continue;
      const slope = Math.abs(ny) / l, det = ux * vz - vx * uz;
      const i0 = Math.max(0, Math.floor(minX / CELL)), i1 = Math.min(N - 1, Math.floor(maxX / CELL));
      const j0 = Math.max(0, Math.floor(minZ / CELL)), j1 = Math.min(N - 1, Math.floor(maxZ / CELL));
      const over = minY > ceil - 0.1;
      if (over ? slope > 0.45 : slope > 0.75) {
        const bad = !over && ((soft && soft(ia)) || (!ground && maxY > ref + 0.6));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const px = (i + 0.5) * CELL - ax, pz = (j + 0.5) * CELL - az, p = (px * vz - vx * pz) / det, q = (ux * pz - px * uz) / det;
          if (p < -0.02 || q < -0.02 || p + q > 1.02) continue;
          const y = ay + uy * p + vy * q, k = j * N + i;
          if (over) { if (y < roof[k]!) roof[k] = y; }
          else if (bad || y > ref + 1.0) shut[k] = 1;
          else if (y > floor[k]!) floor[k] = y;
        }
        // Small pieces that miss every cell centre still count where they are.
        if (!over && (bad || maxY > ref + 1.0) && l < 0.5) shut[j0 * N + i0] = 1;
        if (over && l < 0.5 && l > 0.04 && minY < ref + HIGH) { const k = ((j0 + j1) >> 1) * N + ((i0 + i1) >> 1); if (minY < roof[k]!) roof[k] = minY; }
      } else if (!over && maxY > ref + 0.35 && (maxY - minY > 0.25 || !ground)) {
        // Upright faces mark the cells they cross.
        const ab = Math.hypot(ux, uz), ac = Math.hypot(vx, vz), bc = Math.hypot(cx - bx, cz - bz);
        let sx = ax, sz = az, ex = bx, ez = bz, L = ab;
        if (ac > ab && ac >= bc) { ex = cx; ez = cz; L = ac; } else if (bc > ab && bc > ac) { sx = bx; sz = bz; ex = cx; ez = cz; L = bc; }
        const n = Math.min(800, Math.ceil(L / (CELL * 0.5)) + 1);
        for (let s = 0; s <= n; s++) {
          const i = Math.floor((sx + ((ex - sx) * s) / n) / CELL), j = Math.floor((sz + ((ez - sz) * s) / n) / CELL);
          if (i >= 0 && j >= 0 && i < N && j < N) shut[j * N + i] = 1;
        }
      }
    }
  }

  block(x: number, z: number, r: number) {
    const cx = (x - this.x0) / CELL, cz = (z - this.z0) / CELL, R = r / CELL;
    for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(N - 1, Math.floor(cz + R)); j++) for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(N - 1, Math.floor(cx + R)); i++)
      if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2 < R * R) this.shut[j * N + i] = 1;
  }

  cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  }
  knows(x: number, y: number, z: number) { return this.cell(x, z) >= 0 && Math.abs(y - this.ref) < 1.5; }
  /** Whether a roof hangs over someone standing here. */
  covered(x: number, y: number, z: number) {
    const k = this.cell(x, z);
    return k >= 0 && this.roof[k]! < y + HIGH && this.roof[k]! > y + 1.9;
  }
  /** Whether a roof, even a high hall roof, keeps the rain off here. */
  roofed(x: number, y: number, z: number, most = 16) {
    const k = this.cell(x, z);
    return k >= 0 && this.roof[k]! < y + most && this.roof[k]! > y + 1.9;
  }
  /** Ground height where someone can stand, or NaN. */
  stand(x: number, z: number) {
    const k = this.cell(x, z);
    if (k < 0 || this.shut[k]) return NaN;
    const f = this.floor[k]!;
    return f > -Infinity ? f : NaN;
  }
  /** Whether there is room for a body, on level ground. */
  roomy(x: number, y: number, z: number, r = 0.4) {
    for (let q = 0; q < 5; q++) {
      const f = this.stand(x + (q === 1 ? r : q === 2 ? -r : 0), z + (q === 3 ? r : q === 4 ? -r : 0));
      if (!(Math.abs(f - y) < 0.15)) return false;
    }
    return true;
  }
}

/** A dry place just inside the edge of cover, facing out. */
export interface Nook { x: number; y: number; z: number; ox: number; oz: number; key: number }

const DIRS = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2), Math.sin((i / 16) * Math.PI * 2)] as const);

/** Finds places to wait out the rain, about `gap` metres apart. `ok` vets each one. */
export function nooks(M: CoverMap, ok: (x: number, y: number, z: number, ox: number, oz: number, deep?: number) => boolean, gap = 1.1): Nook[] {
  const out: Nook[] = [];
  for (let j = 4; j < N - 4; j++) for (let i = 4; i < N - 4; i++) {
    const k = j * N + i, y = M.floor[k]!;
    if (M.shut[k] || !(M.roof[k]! < y + HIGH) || !(y > -Infinity)) continue;
    const x = M.x0 + (i + 0.5) * CELL, z = M.z0 + (j + 0.5) * CELL;
    // Under the roof, with open sky a few steps off.
    if (!M.covered(x + 0.5, y, z) || !M.covered(x - 0.5, y, z) || !M.covered(x, y, z + 0.5) || !M.covered(x, y, z - 0.5)) continue;
    let ox = 0, oz = 0, n = 0;
    for (const [dx, dz] of DIRS) {
      const px = x + dx * 2.5, pz = z + dz * 2.5, q = M.cell(px, pz);
      if (q < 0 || M.roof[q]! < Infinity || M.shut[q]) continue;
      // The way out is open.
      let way = true;
      for (let s = 0.3; s < 2.5 && way; s += 0.3) if (M.shut[M.cell(x + dx * s, z + dz * s)]) way = false;
      if (!way) continue;
      ox += dx; oz += dz; n++;
    }
    const l = Math.hypot(ox, oz);
    if (n < 2 || l < 1.5 || !M.roomy(x, y, z)) continue;
    ox /= l; oz /= l;
    const sky = M.cell(x + ox * 3, z + oz * 3);
    if (sky < 0 || M.roof[sky]! < Infinity) continue;
    let way = true;
    for (let s = 0.3; s < 3 && way; s += 0.3) if (M.shut[M.cell(x + ox * s, z + oz * s)]) way = false;
    if (!way) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < gap)) continue;
    if (!ok(x, y, z, ox, oz)) continue;
    // Rain blows further in under a high roof.
    const deep = Math.min(2, Math.max(0, (M.roof[k]! - y - 3.5) * 0.5));
    let back = 0;
    while (back + 0.25 <= deep && M.covered(x - ox * (back + 0.25), y, z - oz * (back + 0.25)) && M.roomy(x - ox * (back + 0.25), y, z - oz * (back + 0.25), 0.6)) back += 0.25;
    if (back && !ok(x - ox * back, y, z - oz * back, ox, oz, back)) back = 0;
    const px = x - ox * back, pz = z - oz * back;
    if (back && out.some((o) => Math.hypot(o.x - px, o.z - pz) < gap)) continue;
    out.push({ x: px, y, z: pz, ox, oz, key: (Math.imul(Math.round(x * 2), 73856093) ^ Math.imul(Math.round(z * 2), 19349663)) | 0 });
  }
  return out;
}
