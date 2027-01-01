import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/chinatown-sprint/track';
import { across, along } from '../../../lookdev/stretches/southbridge/frame';
import { merge, readPack } from '../cecil-bake/pack';
import { PACK, bakeVariant } from './flag';
import { BEDS, ROBINSON, SOUTHBRIDGE, SPANS, STOP_A, STOP_B, STOP_B_LEN, TAXI } from './layout';

const FILE = `public/__cursor/assets/${PACK}`;

describe('southbridge-bake furniture', () => {
  const t = trackOf(def)!;

  it('can be switched off', () => {
    expect(bakeVariant(new URLSearchParams('roadsit.southbridge-bake=0'))).toBeNull();
  });

  it('stays inside its spans and clear of the wall ride', () => {
    const wall = t.data.wallRides.find((w) => w.path === 0)!;
    for (const [, s, side, e] of ROBINSON) {
      expect(s).toBeGreaterThanOrEqual(SPANS[1]![0]); expect(s).toBeLessThanOrEqual(SPANS[1]![1]);
      expect(e).toBeGreaterThan(0.5);
      if (side < 0) expect(s < wall.s0 - 10 || s > wall.s1 + 5).toBe(true);
    }
    for (const [, s0, s1, e] of BEDS) { expect(s0).toBeGreaterThanOrEqual(SPANS[1]![0]); expect(s1).toBeGreaterThan(s0); expect(e).toBeGreaterThan(0.4); }
    expect(STOP_B + STOP_B_LEN).toBeLessThan(1984);
    for (const f of [STOP_A, TAXI]) { const l = t.locateOn(0, f.x, 4, f.z); expect(l.s).toBeGreaterThan(SPANS[0]![0]); expect(l.s).toBeLessThan(SPANS[0]![1]); }
    expect(along(STOP_A.x, STOP_A.z)).toBeCloseTo(167.7, 0);
    expect(across(TAXI.x, TAXI.z)).toBeGreaterThan(18);
  });

  it.runIf(existsSync(FILE))('has every model and keeps the shelters off the carriageway', async () => {
    const f = readFileSync(FILE), pack = await readPack(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer);
    const need = [...[...SOUTHBRIDGE, ...ROBINSON, ...BEDS].map((p) => p[0]), 'stop05189', 'stop05189o', 'stop03071', 'stop03071o', 'taxi', 'arch', 'apron', 'runcap'];
    for (const n of need) { expect(pack.models.has(n), n).toBe(true); expect(pack.models.has(n + '_far'), n).toBe(true); }
    for (const [model, o] of [['stop05189o', STOP_A], ['taxi', TAXI]] as const) {
      const P = merge(pack, [{ model, frame: { ...o, y: 0, ox: -o.az, oz: o.ax } }])!.attributes.position!;
      let inside = 0;
      for (let i = 0; i < P.count; i++) if (P.getY(i) > 0.2 && P.getY(i) < 2.2 && t.locateOn(0, P.getX(i), 4, P.getZ(i)).outside <= 0) inside++;
      expect(inside, model).toBe(0);
    }
  });
});
