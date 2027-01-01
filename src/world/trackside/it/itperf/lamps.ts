// Lamps binned for baking, with each lamp's constants laid out flat.

type V = readonly [number, number, number];
export interface BakeLamp { p: V; c: V; I: number; r: number; dir?: V; cone?: number; soft?: number; leaf?: number; hard?: number }

/** Floats per lamp: x y z r² I soft leaf hard r g b dx dy dz cone spot. */
export const LS = 16;
const C = 6;

export interface LampGrid { data: Float64Array; cells: Map<number, Int32Array> }

const made = new WeakMap<readonly BakeLamp[], { n: number; grid: LampGrid }>();

/** Bins lamps into 6 m cells, keeping their order in each cell. Reused while the list stays the same. */
export function lampGrid(lamps: readonly BakeLamp[], soft: number): LampGrid {
  const had = made.get(lamps);
  if (had && had.n === lamps.length) return had.grid;
  const data = new Float64Array(lamps.length * LS), lists = new Map<number, number[]>();
  lamps.forEach((l, n) => {
    const o = n * LS;
    data[o] = l.p[0]; data[o + 1] = l.p[1]; data[o + 2] = l.p[2]; data[o + 3] = l.r * l.r;
    data[o + 4] = l.I; data[o + 5] = l.soft ?? soft; data[o + 6] = l.leaf ?? 1; data[o + 7] = l.hard ?? 1;
    data[o + 8] = l.c[0]; data[o + 9] = l.c[1]; data[o + 10] = l.c[2];
    if (l.dir) { data[o + 11] = l.dir[0]; data[o + 12] = l.dir[1]; data[o + 13] = l.dir[2]; data[o + 15] = 1; }
    data[o + 14] = l.cone ?? 0.5;
    for (let i = Math.floor((l.p[0] - l.r) / C); i <= Math.floor((l.p[0] + l.r) / C); i++) for (let j = Math.floor((l.p[2] - l.r) / C); j <= Math.floor((l.p[2] + l.r) / C); j++) {
      const key = i * 8192 + j; let q = lists.get(key); if (!q) lists.set(key, (q = [])); q.push(o);
    }
  });
  const cells = new Map<number, Int32Array>();
  for (const [k, q] of lists) cells.set(k, Int32Array.from(q));
  const grid = { data, cells };
  made.set(lamps, { n: lamps.length, grid });
  return grid;
}

const SUB = 4, S = C / SUB, PAD = 1e-3;

/**
 * Returns the lamps that may reach a point, in the order of the 6 m cells. Each cell is split into
 * smaller boxes on first use, holding only the lamps whose reach touches that box.
 */
export function lampLookup({ data: D, cells }: LampGrid): (x: number, y: number, z: number) => Int32Array | undefined {
  const subs = new Map<number, Map<number, Int32Array | null>>(), tmp: number[] = [];
  let lc = NaN, ls = NaN, last: Int32Array | undefined, cell: Map<number, Int32Array | null> | undefined;
  return (x, y, z) => {
    const ci = Math.floor(x / C), cj = Math.floor(z / C), c = ci * 8192 + cj;
    const i = Math.floor(x / S), j = Math.floor(z / S), k = Math.floor(y / S), s = ((i - ci * SUB + 1) * 8 + (j - cj * SUB + 1)) * 65536 + k + 32768;
    if (c === lc && s === ls) return last;
    if (c !== lc) { lc = c; cell = subs.get(c); if (!cell) subs.set(c, (cell = new Map())); }
    ls = s;
    const had = cell!.get(s);
    if (had !== undefined) return (last = had ?? undefined);
    const L = cells.get(c);
    tmp.length = 0;
    if (L) {
      const x0 = i * S - PAD, x1 = (i + 1) * S + PAD, y0 = k * S - PAD, y1 = (k + 1) * S + PAD, z0 = j * S - PAD, z1 = (j + 1) * S + PAD;
      for (let q = 0; q < L.length; q++) {
        const l = L[q], px = D[l], py = D[l + 1], pz = D[l + 2];
        const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0, dy = py < y0 ? y0 - py : py > y1 ? py - y1 : 0, dz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
        if (!(dx * dx + dy * dy + dz * dz >= D[l + 3])) tmp.push(l);
      }
    }
    last = tmp.length ? Int32Array.from(tmp) : undefined;
    cell!.set(s, last ?? null);
    return last;
  };
}
