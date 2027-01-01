// Cladding of one face of the tower. Faces with a baked elevation map every piece into it, so that the light
// painted there runs unbroken across piers, spandrels and the infill around octagonal windows.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit, P2 } from './kit';
import { LV } from './layout';
import { TOP } from './plan';

export class Skin {
  private pos: Vec3[] = []; private uv: Vec2[] = []; private idx: number[] = [];
  /** `width` is the span of the baked elevation; leave it out for repeating cladding. */
  constructor(private k: Kit, readonly f: HeroFrame, readonly m: HeroSurface, private width = 0, private foot = LV.E0, private top = TOP, private flip = false) {}
  get baked() { return this.width > 0 && !this.k.far; }
  /** Convex counter-clockwise polygon in the face. */
  poly(p: P2[], d = 0) {
    if (!this.baked) { this.k.use(this.m); this.k.shape(this.f, p, d); return; }
    const o = this.pos.length;
    for (const [s, h] of p) {
      const u = s / this.width;
      this.pos.push(this.k.p(this.f, s, h, d)); this.uv.push([this.flip ? 1 - u : u, Math.max(0, (h - this.foot) / (this.top - this.foot))]);
    }
    // Starting on the second corner keeps a lone quad's own UVs.
    for (let j = 1; j < p.length - 1; j++) this.idx.push(o + j, o + j + 1, o);
  }
  rect(s0: number, h0: number, s1: number, h1: number, d = 0) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    if (!this.baked) { this.k.use(this.m); this.k.rect(this.f, s0, h0, s1, h1, d); return; }
    if (h0 < this.foot - 1e-3 && h1 > this.foot + 1e-3) { this.rect(s0, h0, s1, this.foot, d); h0 = this.foot; }
    this.poly([[s0, h0], [s1, h0], [s1, h1], [s0, h1]], d);
  }
  flush() {
    if (!this.pos.length) return;
    const n: Vec3 = [this.f.n[0], 0, this.f.n[1]];
    this.k.use(this.m); this.k.m.raw(this.pos, this.pos.map(() => n), this.uv, this.idx);
    this.pos = []; this.uv = []; this.idx = [];
  }
}
