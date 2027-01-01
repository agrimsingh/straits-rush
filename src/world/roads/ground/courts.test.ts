import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { Clearance } from '../kit/clearance';
import { MeshBuilder } from '../kit/mesh';
import { Composer } from '../runtime/compose';
import { loadRoads } from '../sim/api';
import { NETTING } from './court-fittings';
import { BOWLS, centres, courtsOf, courtSurface, MULTI, SPORT } from './courts';
import layer from './gen';
import { obb } from './paths';
import { CHANNEL, M } from './surf';

const have = existsSync('public/__cursor/assets/roads/roads.bin');
const load = async () => {
  setAssetReader(async (f) => { const b = readFileSync('public/__cursor/assets/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
  return (await loadRoads())!;
};

describe.skipIf(!have)('courts', () => {
  it('fits marked courts inside their enclosures and fences them', async () => {
    const { city } = await load(), courts = [...courtsOf(city, obb).values()];
    const at = (geo: string) => courts.find((q) => q.ci.c.geo === geo)!;
    const club = at('w335020663');
    expect([club.sport, club.n, club.m]).toEqual([0, 2, 1]);
    expect(at('w335020664').sport).toBe(MULTI);
    const green = at('w335020666');
    expect(green.sport).toBe(BOWLS);
    // the wide side of the green's surround faces the road to the north-west
    expect(green.f.dx).toBeGreaterThan(0);
    expect(club.f.hl - SPORT[0].hl * club.k).toBeGreaterThan(4);
    for (const q of courts) {
      const m = new MeshBuilder();
      courtSurface(m, q, 0);
      expect(Math.fround(m.glow)).toBe(m.glow);
      if (q.k > 0.5) for (const [u, v] of centres(q)) {
        expect(Math.abs(u) + SPORT[q.sport].hl * q.k).toBeLessThanOrEqual(q.f.hl + q.apron + 0.01);
        expect(Math.abs(v) + SPORT[q.sport].hw * q.k).toBeLessThanOrEqual(q.f.hw + q.apron + 0.01);
      }
    }
    const b = new Composer(city, new Clearance(), [layer], 'high').build(-1, -3, 0);
    const g = b.meshes.get(CHANNEL)!;
    expect(g.surf.some((c, i) => i % 2 === 0 && c % 32 === M.pitch)).toBe(true);
    expect(b.meshes.get('solid')!.index.length).toBeGreaterThan(0);
    expect(b.meshes.get(NETTING)!.index.length).toBeGreaterThan(0);
    // four masts at each of the three club enclosures
    expect(b.lights.filter((l) => Math.hypot(l.x + 85, l.z + 692) < 60)).toHaveLength(12);
  });
});
