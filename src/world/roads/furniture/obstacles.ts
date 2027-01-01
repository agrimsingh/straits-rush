import { Grid } from '../kit/geom';
import type { Rect } from '../kit/types';
import { type Item, type Plan } from './plan';
import { isLamp, sizeOf, type ItemKind, type ShelterStyle } from './specs';

// The part of the furniture plan that pedestrians care about, packed so a worker can build it.

/** What `obstaclesIn` needs of a planned item. */
export type Obstacle = Pick<Item, 'k' | 'x' | 'y' | 'z' | 'h' | 'len' | 'depth' | 'style'> & { services?: number };
export interface Obstacles { query(r: Rect): Obstacle[] }

const ROW = 8;
export interface PackedObstacles { kinds: ItemKind[]; styles: ShelterStyle[]; rows: Float64Array }

/** Ground-level shelters, lamps and bulkier objects. */
const counts = (it: Item) => !it.fixed && (it.k === 'shelter' || sizeOf(it.k)[0] >= 0.3 || isLamp(it.k));

export function packObstacles(plan: Plan): PackedObstacles {
  const list = plan.items.filter(counts), kinds: ItemKind[] = [], styles: ShelterStyle[] = [], rows = new Float64Array(list.length * ROW);
  const id = <T>(a: T[], v: T) => { const i = a.indexOf(v); return i < 0 ? a.push(v) - 1 : i; };
  list.forEach((it, i) => {
    const o = i * ROW;
    rows[o] = id(kinds, it.k); rows[o + 1] = it.x; rows[o + 2] = it.y; rows[o + 3] = it.z; rows[o + 4] = it.h;
    if (it.k !== 'shelter') return;
    rows[o + 5] = it.len ?? NaN; rows[o + 6] = it.depth ?? NaN;
    rows[o + 7] = id(styles, it.style ?? 'modern') * 4096 + ((plan.signs[it.sign ?? -1]?.services.length ?? -1) + 1);
  });
  return { kinds, styles, rows };
}

export function unpackObstacles({ kinds, styles, rows }: PackedObstacles): Obstacles {
  const g = new Grid<Obstacle>(128);
  for (let o = 0; o < rows.length; o += ROW) {
    const it: Obstacle = { k: kinds[rows[o]], x: rows[o + 1], y: rows[o + 2], z: rows[o + 3], h: rows[o + 4] };
    if (it.k === 'shelter') {
      if (!Number.isNaN(rows[o + 5])) it.len = rows[o + 5];
      if (!Number.isNaN(rows[o + 6])) it.depth = rows[o + 6];
      it.style = styles[Math.floor(rows[o + 7] / 4096)];
      const n = (rows[o + 7] % 4096) - 1;
      if (n >= 0) it.services = n;
    }
    g.insert({ minX: it.x, maxX: it.x, minZ: it.z, maxZ: it.z }, it);
  }
  return g;
}
