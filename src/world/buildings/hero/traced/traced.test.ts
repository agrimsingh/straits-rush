import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MeshoptEncoder } from 'meshoptimizer';
import { encodePng } from '../../../../../scripts/assets/image.mjs';
import { HeroMesh } from '../api';
import type { HeroCtx } from '../api';
import { ATLAS_MAIN, ATLAS_PARS, ATLAS_VERT } from '../atlas';
import { decodeLod } from '../decode';
import { FRAG_AO, VERT_PARS } from '../glsl';
import { buildAtlas } from '../tools/atlas';
import { bakeLod } from '../tools/bake';
import { Lighter } from '../tools/light';
import { soup } from '../tools/mesh';
import { loadTraced } from './api';
import { tracedAtlas, tracedLod, tracedOccluders } from './bake';
import { patchTraced } from './runtime';

it('patches the atlas shader', () => {
  expect(patchTraced(VERT_PARS + ATLAS_VERT, ATLAS_PARS + ATLAS_MAIN + FRAG_AO).f).toContain('tSun');
});

it('loads a manifest and stores descriptors only when opted in', async () => {
  await MeshoptEncoder.ready;
  const d = mkdtempSync(join(tmpdir(), 'traced-')), man = join(d, 'traced.json');
  writeFileSync(join(d, 'a.png'), encodePng({ width: 8, height: 8, data: new Uint8Array(256).fill(200) }));
  const group = (s: number, x: number) => Buffer.concat([
    Buffer.from(Uint32Array.of(s, 4, 6).buffer),
    Buffer.from(Float32Array.of(x, 0, 0, x + 4, 0, 0, x + 4, 4, 0, x, 4, 0, ...[0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 0, 0, 1, 0, 1, 1, 0, 1).buffer),
    Buffer.from(Uint32Array.of(0, 1, 2, 0, 2, 3).buffer),
  ]);
  writeFileSync(join(d, 'lod0.bin'), Buffer.concat([Buffer.from(Uint32Array.of(2).buffer), group(0, 0), group(1, 4)]));
  writeFileSync(man, JSON.stringify({
    albedo: 'a.png', normal: 'a.png', orm: 'a.png', look: { fill: 0.1, glass: 0.5 },
    surfaces: [{ mat: 'plaster', traced: { lamp: 1.5, vertex: 0.25 } }, { mat: 'paint', traced: { cut: true, ghost: true } }],
    lods: [{ mesh: 'lod0.bin' }],
  }));
  const h = { id: 'x', replaces: [], traced: man, build() {} }, { info } = buildAtlas(tracedAtlas(h)!);
  const m = new HeroMesh(); loadTraced({ lod: 0, m } as HeroCtx, man);
  expect(m.faces.length).toBe(2);
  expect(tracedOccluders(m).faces.length).toBe(1);
  const bake = async () => { const b = bakeLod(m, 0, new Lighter(soup(m), [], 0, 4), 0, null, info).data; return decodeLod(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, [0, 0, 0]); };
  tracedLod(h); const on = await bake(); tracedLod(null);
  expect(on.header.traced!.look).toEqual([0.1, 0, 0.5, 0]);
  expect(on.header.traced!.desc.map((q) => [q[6], q[11]])).toEqual([[8, 0.75], [2, 0]]);
  expect(on.table[on.misc[0] * 24 + 19]).toBe(1);
  expect((await bake()).header.traced).toBeUndefined();
});
