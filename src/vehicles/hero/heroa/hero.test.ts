import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIT, SKELETON } from '../../core/fit';
import { parseCreature } from '../../racers/_creature/format';
import type { BuildOpts, VehicleEnv } from '../../core/types';
import { decodeLod, parse } from './format';
import { textureSize } from './kart';

const dir = 'public/__cursor/assets/vehicles/hero/heroa/';
const read = (f: string) => { const b = readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };

describe('hero assets', () => {
  it('keeps rival textures near 3 MB at medium', () => {
    const env = (level: number) => ({ quality: { level }, studio: false }) as unknown as VehicleEnv;
    const o = (x: Partial<BuildOpts>) => ({ minLod: 0, ...x }) as BuildOpts;
    const n = textureSize(env(1), o({ rival: true, hero: false }));
    expect((2 * n * n * 4 * 4) / 3 / 1048576).toBeLessThan(3);
    expect(textureSize(env(1), o({ hero: true }))).toBe(1024);
    expect(textureSize(env(3), o({ hero: true }))).toBe(0);
  });
  it.skipIf(!existsSync(dir + 'quayside-kart-r2.bin'))('decodes the kart within budget and keeps the tail channel clear', async () => {
    const f = parse(read('quayside-kart-r2.bin'));
    const g = await decodeLod(f, f.header.lods[0], (j) => j);
    [40000, 6000, 1500, 70000, 25000].forEach((max, i) => expect(f.header.lods[i].indices / 3).toBeLessThanOrEqual(max));
    const P = g.attributes.position, J = g.attributes.skinIndex, t = FIT.tailChannel;
    let inside = 0;
    for (let i = 0; i < P.count; i++) if (J.getX(i) === 0 && Math.abs(P.getX(i)) < t.halfWidth && P.getZ(i) > 0.55 && P.getY(i) > t.floorY + 0.01) inside++;
    expect(inside).toBe(0);
  });
  it.skipIf(!existsSync(dir + 'mika-racer.bin'))('keeps the racer on the shared rig', () => {
    const h = parseCreature(read('mika-racer.bin')).header;
    expect(h.boneCount).toBe(SKELETON.length + h.bones.length);
    [24000, 5000, 1200, 50000].forEach((max, i) => expect(h.lods[i].indices / 3).toBeLessThanOrEqual(max));
  });
});
