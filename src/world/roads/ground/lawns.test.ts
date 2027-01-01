import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { setAssetReader } from '../../../core/assets-io';
import { Clearance } from '../kit/clearance';
import { footwayAt } from '../kit/footway';
import { inRing, lerp, signedArea } from '../kit/geom';
import { inDrawnLawn } from '../kit/lawn';
import { Composer } from '../runtime/compose';
import { loadRoads } from '../sim/api';
import { bed, garden, sections } from './beds';
import layer from './gen';
import { planOf } from './hero';
import { MAYBANK_BED, PARK, zoneAt, zonesOf } from './hero-plan';
import { H } from './hero-surf';
import { layoutOf } from './layout';
import { lawnsFrom } from './lawns';

const have = existsSync('public/__cursor/assets/roads/roads.bin');
const load = async () => {
  setAssetReader(async (f) => { const b = readFileSync('public/__cursor/assets/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
  return (await loadRoads())!;
};

describe('lawns', () => {
  it('joins stacked trapezoids', () => {
    const t = (z0: number, z1: number, r: number) => ({ z0, z1, l0: 0, l1: 0, r0: r, r1: r, le: null, re: null });
    const L = lawnsFrom([t(2, 5, 4), t(0, 2, 4), t(5, 6, 3)], 1);
    expect(L).toHaveLength(2);
    expect(L[0].polygon).toHaveLength(4);
    expect(Math.abs(signedArea(L[0].polygon.flat()))).toBeCloseTo(20);
  });

  it('registers lawn beds at their top', () => {
    const g = garden();
    bed(null, g, sections([0, 0, 10, 0], 2, () => 4), { kerb: 0.5, fill: 'lawn' });
    expect(g.lawns).toHaveLength(1);
    expect(g.lawns[0].y).toBeCloseTo(4.5);
  });

  it.skipIf(!have)('reports and registers the Fullerton lawns', async () => {
    const R = await load(), city = R.city, zs = zonesOf(city);
    for (let x = -50; x < 100; x += 1.3) for (let z = -455; z < -260; z += 1.3) if (!inRing(PARK, x, z)) expect(inDrawnLawn(city, x, z)).toBe(zoneAt(zs, x, z).id === H.lawn);
    expect(R.surfaceKind(66, -382)).toBe('grass');
    expect(R.surfaceAt(66, -382)?.kind).toBe('grass');

    const b = new Composer(city, new Clearance(), [layer], 'medium').build(0, -2, 0);
    const rings = (b.planting ?? []).flatMap((p) => p.lawns ?? []).map((l) => l.polygon.flat());
    expect(rings.some((r) => inRing(r, 66, -382))).toBe(true);
    for (let x = 30; x < 100; x += 3) for (let z = -450; z < -300; z += 3) if (rings.some((r) => inRing(r, x, z))) expect(footwayAt(city, x, z)).toBeNull();

    const race = new Clearance({ zones: [{ id: 'r', source: 'track', kinds: ['props', 'edges'], ring: [0, -512, 256, -512, 256, -256, 0, -256] }] });
    const c = new Composer(city, race, [layer], 'medium').build(0, -2, 0);
    expect((c.planting ?? []).flatMap((p) => p.lawns ?? [])).toHaveLength(0);
  }, 30000);

  it.skipIf(!have)('leaves the Maybank strip open to understory', async () => {
    const { city } = await load(), P = planOf(city, new Clearance(), layoutOf(city)).paved, M = MAYBANK_BED;
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 4; j++) {
      const x = lerp(lerp(M[0], M[6], i / 40), lerp(M[2], M[4], i / 40), j / 4), z = lerp(lerp(M[1], M[7], i / 40), lerp(M[3], M[5], i / 40), j / 4);
      for (let k = 0; k < P.length; k += 4) expect(x > P[k] && x < P[k + 2] && z > P[k + 1] && z < P[k + 3]).toBe(false);
    }
  }, 30000);
});
