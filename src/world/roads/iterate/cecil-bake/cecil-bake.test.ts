import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/chinatown-sprint/track';
import { BED, BRIDGE, CUTS, GROUND_END, PROPS, RUNS, S0, TREES } from './layout';
import { PACK, merge, readPack, type Pack } from './pack';

const FILE = `public/__cursor/assets/${PACK}`;

describe('cecil-bake streetscape', () => {
  it('stays inside its span and outside the corridor', () => {
    for (const [a, b] of CUTS) { expect(a).toBeGreaterThanOrEqual(S0); expect(b).toBeLessThanOrEqual(GROUND_END); }
    for (const r of RUNS) { expect(r.s0).toBeGreaterThanOrEqual(S0); expect(r.s1).toBeLessThanOrEqual(GROUND_END); expect(r.s1).toBeGreaterThan(r.s0); }
    for (const [, s, , e] of [...PROPS, ...TREES]) { expect(s).toBeGreaterThanOrEqual(S0); expect(e).toBeGreaterThan(0.5); }
  });

  it('keeps faces outward when a copy is mirrored', () => {
    const pack: Pack = {
      mats: [{ name: 'a', scan: 0, col: [128, 128, 128], rough: 0.5, metal: 0, kind: 0 }],
      models: new Map([['tri', { len: 1, pos: new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0]), nrm: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), mat: new Uint8Array(3), aux: new Uint8Array(9).fill(200), uv: new Float32Array(6), idx: new Uint16Array([0, 1, 2]) }]]),
    };
    for (const oz of [1, -1]) {
      const g = merge(pack, [{ model: 'tri', frame: { x: 5, y: 0, z: 0, ax: 1, az: 0, ox: 0, oz } }])!;
      const P = g.attributes.position!, I = g.index!;
      const [a, b, c] = [0, 1, 2].map((i) => [P.getX(I.getX(i)), P.getZ(I.getX(i))] as const);
      expect((b![1] - a![1]) * (c![0] - a![0]) - (b![0] - a![0]) * (c![1] - a![1])).toBeGreaterThan(0);
    }
  });

  it.runIf(existsSync(FILE))('has every model and leaves headroom under the bridge', async () => {
    const f = readFileSync(FILE), pack = await readPack(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer);
    const need = [...PROPS.map((p) => p[0]), ...RUNS.flatMap((r) => [r.bed, ...(BED[r.bed] ? [r.bed + 'cap', `${r.bed}-${r.plants}`] : [])]), 'gnetum2', 'keruntum2', 'narrow-hedge-low', 'stakes', 'stopfit'];
    for (const n of need) { expect(pack.models.has(n), n).toBe(true); expect(pack.models.has(n + '_far'), n).toBe(true); }
    const t = trackOf(def)!, P = merge(pack, [{ model: 'bridge', frame: BRIDGE }])!.attributes.position!;
    let low = Infinity;
    for (let i = 0; i < P.count; i += 3) { const l = t.locateOn(0, P.getX(i), 4, P.getZ(i)); if (Math.abs(l.offset) < l.halfWidth - 1.5) low = Math.min(low, P.getY(i) - l.y); }
    expect(low).toBeGreaterThan(5.5);
  });
});
