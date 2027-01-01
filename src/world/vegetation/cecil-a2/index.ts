/**
 * Hand-fitted roadside trees along Cecil Street on chinatown-sprint, from Capital Tower to the Frasers Tower frontage.
 * Stock models go through the `cecil-a` planter; the streetscape's own young trees are felled, resized or copied,
 * and trees grown for single spots join its meshes.
 */
import type * as THREE from 'three';
import type { Track } from '../../../sim/track';
import { Crowd, crowdStamp, type Box } from '../cecil-a/crowd';
import { CecilFit } from '../cecil-a/index';
import type { Tree } from '../cecil-a/types';
import type { VegDriver } from '../runtime/driver';
import type { Plan2 } from './types';
import { VERGE, Verge, type Copy } from './verge';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class CecilFit2 {
  readonly verge: Verge;
  private fit: CecilFit;
  private gone = new Set<number>();
  private stamp: string | null = null;
  private box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  private grown = 0;
  private sig: string | null = null;
  private ms = 0;

  constructor(d: VegDriver, private t: Track, root: THREE.Object3D, private plan: Plan2) {
    const t0 = performance.now();
    this.verge = new Verge(root.getObjectByName(VERGE));
    if (plan.fits && this.verge.near(plan.fits[0], plan.fits[1]) < 0) this.plan = plan = { drop: [], trees: [], fell: [], over: [], saplings: [] };
    const ids = plan.fell.map(([x, z]) => this.verge.near(x, z));
    for (const i of ids) if (i >= 0) this.gone.add(i);
    const over: Tree[] = [];
    for (const { fell, ...q } of plan.over) if (ids[fell] >= 0) over.push(q);
    this.fit = new CecilFit(d, t, { drop: plan.drop, trees: [...plan.trees, ...over] });
    for (const q of plan.saplings) {
      const p = this.spot(q.s, q.side, q.e, q.xz), b = this.box;
      b[0] = Math.min(b[0], p.x - 8); b[1] = Math.min(b[1], p.z - 8); b[2] = Math.max(b[2], p.x + 8); b[3] = Math.max(b[3], p.z + 8);
    }
    this.lay();
    this.ms = Math.round(performance.now() - t0);
  }

  get stats() { return { ...this.fit.stats, felled: this.gone.size, saplings: this.grown, ms: this.ms }; }

  private spot(s: number, side: number, e: number, xz?: [number, number]) {
    const f = this.t.frameAt(0, s), o = side > 0 ? f.L + e : -(f.R + e);
    return { x: xz ? xz[0] : f.x + f.fz * o, y: f.y, z: xz ? xz[1] : f.z - f.fx * o };
  }

  private lay() {
    this.stamp = crowdStamp();
    const crowd = new Crowd(this.box), copies: Copy[] = [];
    let sig = '';
    this.plan.saplings.forEach((q, n) => {
      const p = this.spot(q.s, q.side, q.e, q.xz);
      const src = q.of ? this.verge.near(q.of[0], q.of[1]) : q.form ? this.verge.near(p.x, p.z, 80) : -1;
      if (src < 0) return;
      const g = this.verge.trees[src];
      const k = clamp(q.h / g.h, 0.6, 1.6), w = clamp(q.c / g.c, k * 0.7, k * 1.4);
      const stays = Math.hypot(p.x - g.x, p.z - g.z) < 0.8;
      const y = q.up !== undefined ? p.y + q.up : stays ? g.y : p.y + 0.3;
      // People can stand under a high crown.
      const berth = (q.clear ?? 0) >= 3 ? 0.9 : Math.max(0.9, (q.form ? q.c : g.c * w) * 0.4);
      if (!stays && crowd.near(p.x, y, p.z, berth)) return;
      const c: Copy = { src, x: p.x, y, z: p.z, k, w, turn: ((q.turn ?? 0) * Math.PI) / 180 };
      if (q.form) c.grow = {
        seed: q.s * 5.1 + q.e, tone: q.tone ?? 1,
        spec: { form: q.form, h: q.h, w: q.c, clear: q.clear ?? 1.8, tint: q.tint ?? 'cffresh', fill: q.fill ?? 1, lean: q.lean ?? 0.2 },
      };
      copies.push(c);
      sig += `${n},`;
    });
    if (sig === this.sig) return;
    this.sig = sig;
    this.grown = copies.length;
    this.verge.apply(this.gone, copies);
  }

  refresh() {
    this.fit.refresh();
    if (this.plan.saplings.length && crowdStamp() !== this.stamp) this.lay();
  }

  dispose() {
    this.fit.dispose();
    this.verge.restore();
  }
}
