import { describe, expect, it } from 'vitest';
import { getTrackDef } from '../../../../sim/registry';
import { trackOf } from '../../../../sim/track/adapter';
import { Route } from '../../../lookdev/stretch/dress/site';
import { FROM, LEFT_END, RIGHT_END, layOut } from './layout';
import { VARIANTS, bakeVariant } from './plan';
import { merge, readPack } from './pack';

function fakePack(): ArrayBuffer {
  const head = JSON.stringify({ mats: [['stone', 'granite-grain', 0x808080, 0.7, 0, 1]], models: { tri: { v: 3, i: 3, o: 0, len: 1 } } });
  const h = new TextEncoder().encode(head + ' '.repeat((4 - (head.length % 4)) % 4));
  const buf = new ArrayBuffer(8 + h.length + 48 + 4 + 8), dv = new DataView(buf);
  dv.setUint32(0, 0x42544952, true); dv.setUint32(4, h.length, true);
  new Uint8Array(buf, 8).set(h);
  const o = 8 + h.length;
  [[0, 0, 0], [0, 0, 1], [1, 0, 0]].forEach((p, i) => { p.forEach((c, k) => dv.setFloat32(o + i * 16 + k * 4, c, true)); dv.setInt8(o + i * 16 + 13, 127); });
  new Uint8Array(buf, o + 48, 3).fill(200);
  new Uint16Array(buf, o + 52, 3).set([0, 1, 2]);
  return buf;
}

describe('baked street furniture', () => {
  it('keeps faces outward when a copy is mirrored', async () => {
    const pack = await readPack(fakePack());
    for (const oz of [1, -1]) {
      const g = merge(pack, [{ model: 'tri', x: 5, y: 0, z: 0, ax: 1, az: 0, ox: 0, oz }])!;
      const P = g.attributes.position, I = g.index!;
      const [a, b, c] = [0, 1, 2].map((i) => [P.getX(I.getX(i)), P.getZ(I.getX(i))]);
      const ny = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      expect(ny).toBeGreaterThan(0);
    }
  });

  it('answers its switch', () => {
    expect(bakeVariant(new URLSearchParams('roadsit.central-bake=0'))).toBeNull();
    expect(bakeVariant(new URLSearchParams(''))).toBe(VARIANTS[0]);
  });

  it('keeps models and people clear of the corridor and inside its span', () => {
    const R = new Route(trackOf(getTrackDef('skyline-glide')!)!, FROM, RIGHT_END);
    for (const v of VARIANTS) {
      const L = layOut(R, { ground: () => 4, solid: () => false, branch: () => false, wall: { s0: 3910, s1: 3975 }, joined: true }, v, []);
      for (const q of L.runs) {
        expect(q.e0).toBeGreaterThan(0);
        expect(q.s1).toBeLessThanOrEqual(q.side > 0 ? LEFT_END : RIGHT_END);
        if (q.side < 0) expect(q.s1 <= 3910 || q.s0 >= 3975).toBe(true);
      }
      expect(L.fans.length).toBeGreaterThan(500);
      for (const f of L.fans) expect(R.loc(f.pos.x, f.pos.z, 4020).outside).toBeGreaterThan(1);
    }
  });
});
