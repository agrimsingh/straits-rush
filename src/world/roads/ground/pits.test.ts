import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { Clearance } from '../kit/clearance';
import { footwayAt } from '../kit/footway';
import { inRing, tileRect } from '../kit/geom';
import { loadCity } from '../sim/data';
import { floorY } from './hero';
import { TREE_CLEARING } from './hero-planting';
import { zoneAt, zonesOf } from './hero-plan';
import { inStretch } from './hero-surf';
import { layoutOf } from './layout';
import { PitFitter, pitGround, type Pit } from './pits';

describe('tree pits', () => {
  it.skipIf(!existsSync('public/__cursor/assets/roads/roads.bin'))('match direct queries of the ground and street surface', async () => {
    setAssetReader(async (f) => { const b = readFileSync('public/__cursor/assets/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
    const city = await loadCity(), L = layoutOf(city), zs = zonesOf(city), ring = TREE_CLEARING.flat();
    const fitter = new PitFitter(city), trunks: Pit[] = [];
    const hard = new Uint8Array(4096).map((_, i) => ((i >> 3) % 3 ? 1 : 0));
    const direct = (clear: Clearance) => trunks.flatMap(({ x, y, z, radius }) => {
      const tx = Math.floor(x / 256), tz = Math.floor(z / 256), g = L.groundY(x, z);
      const at = (u: number, v: number) => hard[Math.min(63, Math.max(0, Math.floor((v - tz * 256) / 4))) * 64 + Math.min(63, Math.max(0, Math.floor((u - tx * 256) / 4)))];
      if (!L.land(x, z) || Math.abs(y - g) > 0.65) return [];
      if (inStretch(x, z) ? zoneAt(zs, x, z).soft : !(at(x, z) && at(x + 3, z) && at(x - 3, z) && at(x, z + 3) && at(x, z - 3)) || clear.blocked('edges', x, z, 1.5)) return [];
      const f = footwayAt(city, x, z), floor = floorY(city, g, x, z);
      if (inRing(ring, x, z) && f?.kind === 'footway') return clear.blocked('edges', x, z, 1) ? [] : [{ x, y: Math.max(floor, f.y), z, radius }];
      for (const [ox, oz] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) if (footwayAt(city, x + ox, z + oz) || city.buildingAt(x + ox, z + oz)) return [];
      return [{ x, y: floor, z, radius }];
    });
    const tiles = [[0, -2], [-3, -1]];
    for (const [tx, tz] of tiles) {
      const r = tileRect(tx, tz);
      for (let i = 0; i < 1500; i++) {
        const x = r.minX + ((i * 97.31) % 256), z = r.minZ + ((i * 61.77 + i * i * 0.013) % 256);
        trunks.push({ x, y: L.groundY(x, z) + (i % 10 ? 0 : 1), z, radius: 0.3 });
      }
    }
    for (let x = 0.5; x < 44; x += 2.3) for (let z = -306; z < -257; z += 2.1) trunks.push({ x, y: L.groundY(x, z), z, radius: 0.3 });
    const clear = new Clearance();
    // Trunks wait for their tile.
    expect(fitter.fit(trunks, clear, true)).toEqual([]);
    for (const [tx, tz] of tiles) fitter.addTile(tx, tz, hard, pitGround(city, tileRect(tx, tz), hard));
    const a = direct(clear), b = fitter.fit(trunks, clear, true);
    expect(a.length).toBeGreaterThan(200);
    expect(b.length).toBe(a.length);
    let walks = 0;
    a.forEach((p, i) => {
      expect([b[i].x, b[i].z]).toEqual([p.x, p.z]);
      if (footwayAt(city, p.x, p.z)) { walks++; expect(Math.abs(b[i].y - p.y)).toBeLessThan(0.05); }
      else expect(b[i].y).toBeCloseTo(p.y, 6);
    });
    expect(walks).toBeGreaterThan(0);
    expect(fitter.fit(trunks, clear, true)).toEqual(b);

    // A new clearance or a new mask forgets remembered answers.
    const all = new Clearance({ zones: [{ id: 'all', source: 'track', kinds: ['edges'], ring: [-2000, -2000, 2000, -2000, 2000, 2000, -2000, 2000] }] });
    expect(fitter.fit(trunks, all, true).map((p) => [p.x, p.z])).toEqual(direct(all).map((p) => [p.x, p.z]));
    fitter.addTile(-3, -1, new Uint8Array(4096), undefined);
    expect(fitter.fit(trunks, clear, true).some((p) => p.x < -512)).toBe(false);
  }, 30000);
});
