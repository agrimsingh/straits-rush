const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Footprint { footprint: readonly (readonly [number, number])[]; height: number }
/** `up` is metres above ground. */
export interface Site { x: number; z: number; up: number }

export const cellKey = (i: number, j: number) => `${i},${j}`;

/** The `count` grid cells whose centres lie nearest (x, z). Cells in `held` are favoured, which avoids flicker and limits recaptures while moving. */
export function nearestCells(x: number, z: number, cell: number, count: number, held: ReadonlySet<string> = new Set()): [number, number][] {
  const ci = Math.floor(x / cell), cj = Math.floor(z / cell);
  const out: { c: [number, number]; d: number }[] = [];
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    const d = Math.hypot((i + 0.5) * cell - x, (j + 0.5) * cell - z);
    out.push({ c: [i, j], d: held.has(cellKey(i, j)) ? d - cell * 0.35 : d });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, count).map((o) => o.c);
}

/** Mirror of the shader's blend: share of each [x, z, life] probe at (x, z). */
export function probeWeights(pts: readonly (readonly [number, number, number])[], cell: number, x: number, z: number): number[] {
  const s = cell * 0.45;
  const w = pts.map(([px, pz, life]) => { const q = 1 + ((x - px) ** 2 + (z - pz) ** 2) / (s * s); return life / (q * q); });
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((v) => (sum > 0 ? v / sum : 0));
}

function inside(poly: Footprint['footprint'], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!, [xj, zj] = poly[j]!;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function edgeDistance(poly: Footprint['footprint'], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j]!, [bx, bz] = poly[i]!;
    const dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / Math.max(dx * dx + dz * dz, 1e-9)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Where the probe of cell (i, j) stands: open ground near the centre facing the surrounding facades, raised among towers. */
export function placeInCell(i: number, j: number, cell: number, all: readonly Footprint[]): Site {
  const cx = (i + 0.5) * cell, cz = (j + 0.5) * cell;
  const bs = all.filter((b) => b.footprint?.length >= 3 && b.height > 5).map((b) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of b.footprint) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return { b, x0, z0, x1, z1 };
  });
  let best: Site | null = null, top = -Infinity, roof = 0;
  const N = 8, span = cell * 0.36;
  for (let a = 0; a <= N; a++) for (let c = 0; c <= N; c++) {
    const x = cx + ((a / N) * 2 - 1) * span, z = cz + ((c / N) * 2 - 1) * span;
    let clear = Infinity, view = 0, high = 0, blocked = false;
    for (const { b, x0, z0, x1, z1 } of bs) {
      const gap = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
      if (gap > 70) continue;
      if (gap === 0 && inside(b.footprint, x, z)) { blocked = true; roof = Math.max(roof, b.height); break; }
      const d = edgeDistance(b.footprint, x, z);
      clear = Math.min(clear, d);
      if (d < 70) { view += Math.min(b.height, 120) * (1 - d / 70); high = Math.max(high, b.height); }
    }
    if (blocked || clear < 7) continue;
    const s = Math.min(view, 250) / 250 + 0.8 * smooth(7, 20, clear) - 0.5 * (Math.hypot(x - cx, z - cz) / span);
    if (s > top) { top = s; best = { x, z, up: 9 + 19 * smooth(40, 140, high) }; }
  }
  // A cell filled by one building looks out from above its roof.
  return best ?? { x: cx, z: cz, up: Math.min(roof + 10, 120) };
}
