import type * as THREE from 'three';
import { Grid } from '../../kit/collide';
import { G, place } from './geo';
import type { Occ } from './material';

export interface Inst { name: string; g: G; at: THREE.Matrix4[]; far?: boolean }

/** Everything the builders write into. */
export class B {
  /** Structure. */ a = new G();
  /** Small detail, dropped from outside and in reflections. */ d = new G();
  /** Alpha-cut ornament. */ c = new G();
  /** Sculpted figures. */ fig = new G();
  inst: Inst[] = [];
  grid = new Grid();
  occ: Occ[] = [];
  constructor(public detail = 1) {}
  solid(x0: number, z0: number, x1: number, z1: number, k = 0.7) {
    this.grid.box(x0, z0, x1, z1);
    this.occ.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), k });
  }
  post(x: number, z: number, r: number) { this.grid.post(x, z, r); this.occ.push({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }); }
  group(name: string, make: (g: G) => void, far = false) {
    const g = new G(); make(g);
    const i: Inst = { name, g, at: [], far }; this.inst.push(i);
    return (x: number, y: number, z: number, ry = 0, s = 1) => { i.at.push(place(x, y, z, ry, s)); };
  }
  /** Run with all main batches transformed. */
  at(x: number, y: number, z: number, ry: number, fn: () => void) {
    for (const g of [this.a, this.d, this.c]) g.push(x, y, z, ry);
    fn();
    for (const g of [this.a, this.d, this.c]) g.pop();
  }
}
