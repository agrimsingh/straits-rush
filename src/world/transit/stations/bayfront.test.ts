import { describe, expect, it } from 'vitest';
import type { Atlas } from '../kit/atlas';
import { Network } from '../network';
import { Frame, WalkModel } from '../walk';
import { buildBayfront } from './bayfront';
import { B1, B2, B3, XA, XB } from './bayfront-site';

const atlas = { add: () => [0, 0, 1, 1], slot: () => ({ uv: [0, 0, 1, 1], paint() {} }) } as unknown as Atlas;

function load() {
  const g = buildBayfront(atlas, new Network(), 4, () => 1);
  let r = g.next(); while (!r.done) r = g.next();
  return r.value;
}

describe('bayfront', () => {
  const def = load(), W = def.build.walk;
  // Walk in the station frame through an identity copy.
  const L = Object.assign(Object.create(WalkModel.prototype), W, { f: new Frame(0, 0, 0, 0) }) as WalkModel;

  const walk = (pts: [number, number, number][]) => {
    const p = { x: pts[0][0], y: pts[0][1], z: pts[0][2] };
    for (const [tx, ty, tz] of pts.slice(1)) {
      for (const g of def.build.gates) g.open = 1;
      for (let i = 0; i < 4000 && Math.hypot(tx - p.x, tz - p.z) > 0.15; i++) {
        const d = Math.hypot(tx - p.x, tz - p.z), s = Math.min(0.08, d);
        p.x += ((tx - p.x) / d) * s; p.z += ((tz - p.z) / d) * s;
        for (let k = 0; k < 4; k++) { const w = L.wallAt(p, 0.28, 1.75); if (!w) break; p.x += w.nx * w.depth; p.z += w.nz * w.depth; }
        const y = L.floorLocal(p.x, p.y, p.z, 0.45);
        expect(Math.abs(y - p.y), `floor at ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBeLessThan(0.5);
        p.y = y;
      }
      expect(Math.hypot(tx - p.x, tz - p.z), `stuck at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} going to ${tx},${tz}`).toBeLessThan(0.3);
      expect(p.y).toBeCloseTo(ty, 1);
    }
  };
  const gate = def.build.gates[4].x;

  it('has four platform faces matching the timetable', () => {
    const net = new Network();
    for (const f of def.build.faces) { const r = net.route(f.route)!; expect(r.stops[r.stopIndex('bayfront')].platform).toBe(f.plat.letter); }
  });
  it('walks from exit A to platform C', () => {
    walk([[20.6, 0, 64.8], [XA.x - 0.85, 0, 65], [XA.x - 0.85, B1, 85], [0, B1, 85], [0, B1, 70], [gate, B1, 55], [gate, B1, 45], [-2.55, B1, 31], [-2.55, B2, 13], [-4.3, B2, 12], [-4.3, B2, 5], [2.15, B2, 5], [2.15, B3, -12.5], [-8.5, B3, -14.25]]);
  });
  it('walks from exit B to platform B and back up', () => {
    walk([[XB.x, 0, -121.5], [XB.x - 0.85, 0, -116], [XB.x - 0.85, B1, -95], [12, B1, -94], [5, B1, -60], [gate, B1, -53], [gate, B1, -47], [2.15, B1, -45], [2.15, B2, -28], [4.3, B2, -28], [4.3, B2, 8], [0.6, B2, 4], [0.6, B1, -12]]);
    walk([[XB.x + 0.85, B1, -97], [XB.x + 0.85, 0, -116]]);
    walk([[2.55, B2, 13], [2.55, B1, 30]]);
    walk([[-2.15, B3, -12.5], [-2.15, B2, 4.5]]);
    walk([[-0.85, B2, 31], [-0.85, B3, 48]]);
  });
});
