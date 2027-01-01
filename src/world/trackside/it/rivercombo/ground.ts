// What the quay layers build out over the water, so the moored fleet can lie alongside it.

const CELL = 0.5, WATER = 1, CEIL = WATER + 3.2;
const key = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;
const cell = (v: number) => Math.floor(v / CELL);

/** Footprint of masonry and decks on a half-metre grid, with the height of the top in each cell. */
export class Footprint {
  readonly top = new Map<number, number>();
  /** Water kept open in front of landings and stairs. */
  readonly open = new Set<number>();

  /** Adds triangles between the water and the quay top. Without `idx` the positions are a plain triangle list. */
  add(P: ArrayLike<number>, idx?: ArrayLike<number>) {
    const n = idx ? idx.length : P.length / 3;
    for (let i = 0; i + 2 < n; i += 3) {
      const a = (idx ? idx[i]! : i) * 3, b = (idx ? idx[i + 1]! : i + 1) * 3, c = (idx ? idx[i + 2]! : i + 2) * 3;
      const lo = Math.min(P[a + 1]!, P[b + 1]!, P[c + 1]!), hi = Math.max(P[a + 1]!, P[b + 1]!, P[c + 1]!);
      if (lo > CEIL || hi < WATER) continue;
      const ax = P[a]!, ay = P[a + 1]!, az = P[a + 2]!;
      const ux = P[b]! - ax, uy = P[b + 1]! - ay, uz = P[b + 2]! - az, vx = P[c]! - ax, vy = P[c + 1]! - ay, vz = P[c + 2]! - az;
      const m = Math.min(120, Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz), Math.hypot(ux - vx, uz - vz)) / (CELL * 0.7))));
      for (let j = 0; j <= m; j++) for (let k = 0; k <= m - j; k++) {
        const s = j / m, t = k / m, y = Math.min(CEIL, ay + uy * s + vy * t), id = key(cell(ax + ux * s + vx * t), cell(az + uz * s + vz * t));
        const was = this.top.get(id);
        if (was === undefined || y > was) this.top.set(id, y);
      }
    }
    return this;
  }

  /** Keeps a quadrilateral of water open. */
  reserve(ring: [number, number][]) {
    const [a, b, c, d] = ring as [[number, number], [number, number], [number, number], [number, number]];
    const nu = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.7)) || 1, nv = Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1]) / (CELL * 0.7)) || 1;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv;
      const x0 = a[0] + (b[0] - a[0]) * u, z0 = a[1] + (b[1] - a[1]) * u, x1 = d[0] + (c[0] - d[0]) * u, z1 = d[1] + (c[1] - d[1]) * u;
      this.open.add(key(cell(x0 + (x1 - x0) * v), cell(z0 + (z1 - z0) * v)));
    }
    return this;
  }

  has(x: number, z: number) { return this.top.has(key(cell(x), cell(z))); }
  reserved(x: number, z: number) { return this.open.has(key(cell(x), cell(z))); }
  /** Highest top within about a metre. */
  height(x: number, z: number): number | null {
    let y: number | null = null;
    const i = cell(x), j = cell(z);
    for (let p = -2; p <= 2; p++) for (let q = -2; q <= 2; q++) { const h = this.top.get(key(i + p, j + q)); if (h !== undefined && (y === null || h > y)) y = h; }
    return y;
  }
  cells(): [number, number, number][] {
    const at = (k: number, v: number): [number, number, number] => [(Math.floor(k / 16384) - 8192) * CELL, ((k % 16384) - 8192) * CELL, v];
    return [...[...this.open].map((k) => at(k, -1)), ...[...this.top].map(([k, y]) => at(k, y))];
  }
}

/** Footprints of the layers built for the current race. `afloat` holds course furniture standing off the lanes. */
export const built = { quay: null as Footprint | null, steps: null as Footprint | null, afloat: null as Footprint | null };
