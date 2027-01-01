import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { makeGround, WalkWorld } from '../../../explore/walkWorld';
import { Clearance } from '../kit/clearance';
import { FORECOURT_RAMP, FORECOURT_RISE, forecourtRise } from '../kit/fullerton';
import { inRing } from '../kit/geom';
import { loadRoads } from '../sim/api';
import { layoutOf } from './layout';
import { gangwayOf } from './pier-plan';
import { pierSpaces } from './pier-walk';

const have = existsSync('public/__cursor/assets/roads/roads.bin');
const load = async () => {
  setAssetReader(async (f) => { const b = readFileSync('public/__cursor/assets/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
  return (await loadRoads())!;
};

describe.skipIf(!have)('piers and forecourt', () => {
  it('lets walkers stand on the jetties and climb their gangways', async () => {
    const R = await load(), L = layoutOf(R.city), C = R.collision, W = new WalkWorld(), g = makeGround();
    W.city = {
      groundAt: (p, s) => { const h = C.groundAt(p, s); return h && h.surface !== 'water' ? { y: h.y } : null; },
      wallAt: (p, r, _h, pass) => { const h = C.wallsAt(p, r).find((w) => !pass?.includes(w.kind!)); return h ? { nx: h.normal.x, nz: h.normal.z, depth: h.depth } : null; },
    };
    for (const s of pierSpaces(L, new Clearance())) W.add(s);
    expect(W.groundAt({ x: 100.5, y: 4.6, z: -148 }, 1, null, g)?.y).toBeCloseTo(3.98, 1);
    expect(W.groundAt({ x: 411, y: 4.6, z: 92 }, 1, null, g)?.y).toBeCloseTo(1.55, 1);
    const G = gangwayOf(L, L.piers.find((p) => p.f.geo === 'w172471577')!)!;
    expect(inRing(L.piers.find((p) => p.f.geo === 'w172471577')!.ring, G.bx, G.bz)).toBe(true);
    const w = { nx: 0, nz: 0, depth: 0 };
    let y = G.y0;
    for (let t = 0; t <= 1.1; t += 0.02) {
      const p = { x: G.bx + (G.tx - G.bx) * t, y, z: G.bz + (G.tz - G.bz) * t };
      const f = W.groundAt(p, 0.45, null, g);
      expect(f).not.toBeNull();
      expect(Math.abs(f!.y - y)).toBeLessThan(0.45);
      y = p.y = f!.y;
      expect(W.wallAt(p, 0.28, 1.75, null, w)).toBeNull();
    }
  });

  it('ramps the forecourt down at its north end', async () => {
    const { city } = await load();
    expect(forecourtRise(city.data, 28, -299.99)).toBeLessThan(0.001);
    expect(forecourtRise(city.data, 28, -300 + FORECOURT_RAMP / 2)).toBeCloseTo(FORECOURT_RISE / 2);
    expect(forecourtRise(city.data, 10, -270)).toBeCloseTo(FORECOURT_RISE);
  });
});
