import type { Vec3 } from '../../../core/math';
import type { Floor, WalkSpace, WalkWall } from '../../../explore/api';
import { boxContact } from '../../../explore/geom';
import { Frame } from '../../../explore/blocks';

export interface Solid { x0: number; z0: number; x1: number; z1: number; y0?: number; y1?: number }
export interface Post { x: number; z: number; r: number }

type Item = Solid | Post;
const C = 4;

/** Axis-aligned local collision for a single-level venue. For several levels use `src/explore/blocks.ts`. */
export class Grid {
  private cells = new Map<number, Item[]>();
  private add(it: Item, x0: number, z0: number, x1: number, z1: number) {
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) {
      const k = i * 4096 + j; let l = this.cells.get(k); if (!l) this.cells.set(k, (l = [])); l.push(it);
    }
  }
  box(x0: number, z0: number, x1: number, z1: number, y0 = -10, y1 = 50) { const s = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y0, y1 }; this.add(s, s.x0, s.z0, s.x1, s.z1); }
  post(x: number, z: number, r: number) { this.add({ x, z, r }, x - r, z - r, x + r, z + r); }
  /** Called for every nearby item; an item in several cells may repeat. */
  each(x: number, z: number, r: number, f: (it: Item) => void) {
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
      const l = this.cells.get(i * 4096 + j); if (l) for (const it of l) f(it);
    }
  }
  contact(x: number, y: number, z: number, r: number, h: number, out: WalkWall): boolean {
    out.depth = 0;
    this.each(x, z, r, (it) => {
      if ('r' in it) {
        const dx = x - it.x, dz = z - it.z, d = Math.hypot(dx, dz), depth = it.r + r - d;
        if (depth > out.depth) { out.depth = depth; out.nx = d > 1e-6 ? dx / d : 1; out.nz = d > 1e-6 ? dz / d : 0; }
      } else {
        if (it.y1! <= y + 0.45 || it.y0! >= y + h) return;
        const c = boxContact(x, z, r, (it.x0 + it.x1) / 2, (it.z0 + it.z1) / 2, (it.x1 - it.x0) / 2, (it.z1 - it.z0) / 2, 0);
        if (c && c.depth > out.depth) { out.depth = c.depth; out.nx = c.nx; out.nz = c.nz; }
      }
    });
    return out.depth > 0;
  }
}

export function localSpace(f: Frame, ring: [number, number][], grid: Grid, height: (x: number, z: number) => number | null,
  o: Omit<WalkSpace, 'id' | 'ring' | 'groundAt' | 'wallAt'>): WalkSpace {
  const l: Vec3 = { x: 0, y: 0, z: 0 }, fl: Floor = { y: 0, surface: 'tile' }, w: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const c = Math.cos(f.heading), s = Math.sin(f.heading);
  return {
    id: f.id, ring: ring.map(([x, z]) => { const p = f.toWorld({ x, y: 0, z }, { x: 0, y: 0, z: 0 }); return [p.x, p.z] as [number, number]; }),
    ...o,
    groundAt(p, step) {
      f.toLocal(p, l);
      const h = height(l.x, l.z);
      if (h === null || h > l.y + step) return null;
      l.y = h; fl.y = f.toWorld(l, l).y; return fl;
    },
    wallAt(p, r, h) {
      f.toLocal(p, l);
      if (!grid.contact(l.x, l.y, l.z, r, h, w)) return null;
      const nx = w.nx, nz = w.nz; w.nx = nx * c + nz * s; w.nz = -nx * s + nz * c;
      return w;
    },
  };
}
