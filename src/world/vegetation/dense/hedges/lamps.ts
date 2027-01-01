// Spill from nearby path lamps onto garden beds. Those lamps aim at the path, so the shared light misses the planting beside them.

type P3 = readonly [number, number, number];
export interface Fixture { p: P3; to: P3; lux: number; range: number }
interface Lamp { x: number; y: number; z: number; reach: number; level: number }

const CELL = 8;
const key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;

let made = 0;

export class LampIndex {
  /** Tells one set of lamps from another. */
  readonly id = ++made;
  readonly list: Fixture[];
  private cells = new Map<number, Lamp[]>();
  count = 0;
  constructor(list: Iterable<Fixture>) {
    this.list = [];
    for (const f of list) {
      this.list.push({ p: f.p, to: f.to, lux: f.lux, range: f.range });
      const h = f.p[1] - f.to[1];
      if (h < 0.3 || h > 12 || f.lux <= 0) continue;
      // Bollards are recorded a little above their heads.
      const low = h < 3.2;
      const L: Lamp = { x: f.p[0], y: low ? f.to[1] + Math.min(h, 1.1) : f.p[1], z: f.p[2], reach: low ? 5 : 7, level: Math.min(1.3, 0.5 + f.lux * 0.6) * (low ? 1 : 0.6) };
      this.count++;
      for (let i = Math.floor((L.x - L.reach) / CELL); i <= Math.floor((L.x + L.reach) / CELL); i++) for (let j = Math.floor((L.z - L.reach) / CELL); j <= Math.floor((L.z + L.reach) / CELL); j++) {
        const k = key(i, j), c = this.cells.get(k);
        if (c) c.push(L); else this.cells.set(k, [L]);
      }
    }
  }

  /** Per vertex: direction toward the lamps (xyz) and their strength (w, halved). */
  write(pos: ArrayLike<number>): Int8Array {
    const n = pos.length / 3, out = new Int8Array(n * 4);
    if (!this.count) return out;
    for (let v = 0; v < n; v++) {
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!c) continue;
      let sum = 0, dx = 0, dy = 0, dz = 0;
      for (const L of c) {
        const ax = L.x - x, ay = L.y - y, az = L.z - z, d = Math.hypot(ax, az);
        if (d >= L.reach || ay < -3) continue;
        const t = 1 - d / L.reach, w = L.level * t * t * (3 - 2 * t) * (0.2 + 0.8 * t), l = Math.hypot(ax, ay, az) || 1;
        sum += w; dx += (ax / l) * w; dy += (ay / l) * w; dz += (az / l) * w;
      }
      if (sum < 0.004) continue;
      const l = Math.hypot(dx, dy, dz) || 1;
      out[v * 4] = Math.round((dx / l) * 127); out[v * 4 + 1] = Math.round((dy / l) * 127); out[v * 4 + 2] = Math.round((dz / l) * 127);
      out[v * 4 + 3] = Math.round(Math.min(1, sum / 2) * 127);
    }
    return out;
  }
}
