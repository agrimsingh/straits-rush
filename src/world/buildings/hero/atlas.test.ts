import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { MeshoptEncoder } from 'meshoptimizer';
import { encodePng } from '../../../../scripts/assets/image.mjs';
import { HeroMesh, frameOn } from './api';
import { ATLAS_MAIN } from './atlas';
import { decodeLod } from './decode';
import { ATLAS_ALBEDO, ATLAS_AO, ATLAS_ORM } from './format';
import { buildAtlas } from './tools/atlas';
import { bakeLod } from './tools/bake';
import { embedded, importGlb } from './tools/glb';
import { Lighter } from './tools/light';
import { soup } from './tools/mesh';

const img = encodePng({ width: 8, height: 8, data: new Uint8Array(256).fill(200) });
beforeAll(() => MeshoptEncoder.ready);

it('bakes atlas regions and flags', async () => {
  expect(ATLAS_MAIN).toContain('hAtA');
  const { info } = buildAtlas({ albedo: img, ao: img, regions: { r: [0.5, 0.5, 1, 1] } });
  expect(info.maps).toBe(ATLAS_ALBEDO | ATLAS_AO);
  const m = new HeroMesh(); m.use({ mat: 'granite', atlas: 'r' }); m.rect(frameOn([0, 0], [4, 0]), 0, 0, 4, 4);
  const b = bakeLod(m, 0, new Lighter(soup(m), [], 0, 4), 0, null, info).data, d = await decodeLod(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, [0, 0, 0]);
  expect(Math.min(...d.uv)).toBeCloseTo(0.5); expect(Math.max(...d.uv)).toBeCloseTo(1);
  expect(d.table[d.misc[0] * 24 + 15]).toBe(info.maps);
});

it('imports embedded glb textures and UVs', () => {
  const geo = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0]).buffer), idx = Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3]).buffer);
  let bin = Buffer.concat([geo, idx, img]); bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const j = { scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 0 } } }], textures: [{ source: 0 }], images: [{ bufferView: 3 }],
    bufferViews: [{ byteOffset: 0, byteLength: 48 }, { byteOffset: 48, byteLength: 32 }, { byteOffset: 80, byteLength: 12 }, { byteOffset: 92, byteLength: img.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' }, { bufferView: 1, componentType: 5126, count: 4, type: 'VEC2' }, { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' }] };
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(20); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(js.length, 12);
  const f = join(mkdtempSync(join(tmpdir(), 'glb-')), 'a.glb'); writeFileSync(f, Buffer.concat([h, js, Buffer.alloc(8), bin]));
  const m = new HeroMesh(); importGlb(m, f, { atlas: 'embed' });
  expect(m.surfs[m.faces[0].surf].atlas).toBe(true);
  expect(m.uv[(m.pos.findIndex((v, i) => i % 3 === 1 && v === 1) - 1) / 3 * 2 + 1]).toBe(1);
  expect(buildAtlas(embedded.get(m)!).info.maps).toBe(ATLAS_ALBEDO | ATLAS_ORM | ATLAS_AO);
});
