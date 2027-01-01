import { beforeAll, describe, expect, it } from 'vitest';
import { MeshoptEncoder } from 'meshoptimizer';
import { HeroMesh, LOCAL, frameOn } from './api';
import { decodeLod } from './decode';
import { bakeLod } from './tools/bake';
import { Bvh } from './tools/bvh';
import { Lighter } from './tools/light';
import { soup } from './tools/mesh';

const ab = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('hero pipeline', () => {
  beforeAll(() => MeshoptEncoder.ready);

  it('casts rays', () => {
    const m = new HeroMesh(); m.prism([[0, 0], [10, 0], [10, 10], [0, 10]], 0, 10);
    const b = new Bvh(soup(m));
    expect(b.cast(-5, 5, 5, 1, 0, 0, 100)).toBeCloseTo(5, 3);
    expect(b.cast(-5, 15, 5, 1, 0, 0, 100)).toBe(100);
  });

  it('round-trips static and instanced geometry', async () => {
    const m = new HeroMesh(), f = frameOn([100, 50], [100, 70]);
    m.use('granite'); m.rect(f, 0, 0, 20, 10);
    m.use('glass-clear'); m.rect(f, 0, 0, 5, 3, 1);
    const mod = m.module('bay', (q) => { q.use('paint'); q.box(LOCAL, 0, 0, 0, 2, 0.2, 0.5); q.pane(LOCAL, 0, 0.2, 2, 3, 0.1, { room: 'office', lit: 0 }); });
    for (let i = 0; i < 5; i++) m.place(mod, f, i * 4, 4, 0, { win: { lit: i % 2 } });
    const L = new Lighter(soup(m), [], 0, 8);
    L.addLight({ pos: [102, 2, 60], color: '#ffffff', intensity: 1, range: 8 });
    const r = bakeLod(m, 0, L, 0, null), d = await decodeLod(ab(r.data), [100, 0, 50]);
    expect((d.idx.length + d.clear.length) / 3).toBe(r.tris);
    expect(d.clear.length).toBe(6);
    expect(d.header.chunks[1].inst).toBe(5);
    let lit = 0; for (let i = 0; i < d.light.length; i += 4) if (d.light[i] > 20) lit++;
    expect(lit).toBeGreaterThan(0);
    for (let i = 0; i < d.pos.length; i += 3) { expect(d.pos[i + 2]).toBeGreaterThan(-0.01); expect(d.pos[i + 2]).toBeLessThan(20.01); }
  });
});
