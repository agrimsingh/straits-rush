import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { trackOf } from '../../../../sim/track';
import def from '../../../../tracks/chinatown-sprint/track';
import { PACK, merge, readPack, type Frame } from '../../../roads/iterate/cecil-bake/pack';
import { createFit } from '../../../roads/iterate/cecil-fit/fit';
import type { CecilHost } from '../../../roads/iterate/edges-fix/cecil';
import type { Trackside } from '../../types';
import { LOOKS, nose, openOf } from './flag';
import { cecilBoundary, stretches } from './open';

const FILE = `public/__cursor/assets/${PACK}`;

describe('cecil-rails boundary', () => {
  it('reads its switch', () => {
    expect(openOf('0')).toBeNull();
    expect(openOf(null)).toBe('posts');
    expect(openOf('rail')).toBe('rail');
    expect(openOf('dev')).toBe('dev');
  });

  it('joins short stretches to a neighbour', () => {
    expect(stretches(0, 60, (s) => s < 30 || s > 57)).toEqual([[0, 30, true], [30, 60, false]]);
  });

  it.runIf(existsSync(FILE))('keeps the shoulder drivable and opens the nose of the park shortcut', async () => {
    const f = readFileSync(FILE), pack = await readPack(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer);
    createFit(pack, 'full');
    const t = trackOf(def)!;
    const edge = (s: number, side: number, out: Frame = { x: 0, y: 0, z: 0, ax: 0, az: 0, ox: 0, oz: 0 }) => {
      const q = t.frameAt(0, s), d = side > 0 ? q.L : -q.R;
      return Object.assign(out, { x: q.x + q.fz * d, y: t.pointAt(0, s, d).y, z: q.z - q.fx * d, ax: q.fx, az: q.fz, ox: q.fz * side, oz: -q.fx * side });
    };
    const ts = { group: { getObjectByName: () => undefined }, spectators: [] } as unknown as Trackside;
    for (const look of LOOKS) {
      const placed: CecilHost['placed'] = [];
      for (let s = 1500; s < 1560; s += 6) placed.push({ model: 'mid', s, frame: edge(s, 1), bend: (k) => edge(s + k, 1) });
      const b = cecilBoundary({ t, ts, pack, placed, spots: [], cut: true, entry: true, edge }, look);
      expect(b.metres).toBeGreaterThan(400);
      expect(nose.mode).toBe('open');
      let least = Infinity;
      for (const p of placed.filter((q) => q.model.startsWith('cr-') && q.s < 1600)) for (const leaves of [false, true]) {
        const P = merge(pack, [p], '', leaves)?.attributes.position;
        for (let i = 0; P && i < P.count; i += 5) {
          const l = t.locateOn(0, P.getX(i), 4, P.getZ(i)), q = t.frameAt(0, l.s);
          least = Math.min(least, l.offset > 0 ? l.offset - q.L : -l.offset - q.R);
        }
      }
      expect(least).toBeGreaterThan(-0.2);
      b.bind([], [])();
      expect(nose.mode).toBe('keep');
    }
  });
});
