import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MeshoptEncoder } from 'meshoptimizer';
import { encodePng } from '../../../../../scripts/assets/image.mjs';
import { HeroMesh, frameOn } from '../api';
import { ATLAS_MAIN, ATLAS_PARS, ATLAS_VERT } from '../atlas';
import { decodeLod } from '../decode';
import { FRAG_AO, VERT_PARS } from '../glsl';
import { buildAtlas } from '../tools/atlas';
import { bakeLod } from '../tools/bake';
import { Lighter } from '../tools/light';
import { soup } from '../tools/mesh';
import { sculptAtlas, sculptLod } from './bake';
import type { HeroFinish } from '../reflections';
import { FINISH_ATLAS_GLSL as FG } from '../reflections-glsl';
import { patchSculpt } from './runtime';

it('patches the atlas shader', () => {
  expect(patchSculpt(VERT_PARS + ATLAS_VERT, ATLAS_PARS + ATLAS_MAIN + FRAG_AO).f).toContain('kSun');
});

it('composes with the finish variant', () => {
  const f = patchSculpt(FG.vertPars + FG.vertMain, FG.pars + FG.main + FG.phys + FG.ao).f;
  expect(f.indexOf('indirectSpecular *= kGain')).toBeGreaterThan(f.indexOf('fMirror * ho.metal'));
});

it('stores sculpt descriptors only when opted in', async () => {
  await MeshoptEncoder.ready;
  const d = mkdtempSync(join(tmpdir(), 'sculpt-')), png = join(d, 'a.png'), man = join(d, 'sculpt.json');
  writeFileSync(png, encodePng({ width: 8, height: 8, data: new Uint8Array(256).fill(200) }));
  writeFileSync(man, JSON.stringify({ albedo: png, normal: png, orm: png, tiles: { t: { rect: [0, 0, 0.5, 0.5], size: [2, 2], depth: 0.05, map: 'world' } } }));
  const h = { id: 'x', replaces: [], build() {} }, { info } = buildAtlas(sculptAtlas({ ...h, sculpt: man })!);
  const m = new HeroMesh(); m.use({ mat: 'plaster', sculpt: 't', fill: 0.2 }); m.rect(frameOn([0, 0], [4, 0]), 0, 0, 4, 4);
  const bake = async (fin?: HeroFinish) => { const b = bakeLod(m, 0, new Lighter(soup(m), [], 0, 4), 0, null, info, fin).data; return decodeLod(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, [0, 0, 0]); };
  sculptLod(true); const on = await bake(); sculptLod(false);
  expect(on.header.sculpt!.desc[0][7]).toBe(1);
  expect(on.table[on.misc[0] * 24 + 19]).toBe(1);
  expect(Math.max(...on.uv)).toBeCloseTo(0.5);
  m.use({ mat: 'plaster', fill: 0.3, weather: 0.5 }); m.rect(frameOn([0, 0], [4, 0]), 4, 0, 8, 4);
  sculptLod(true); const both = await bake({ weather: 1 }); sculptLod(false);
  const plain = Array.from({ length: both.header.nslots }, (_, i) => both.table.slice(i * 24, i * 24 + 24)).find((t) => t[3] < 199.5 && t[15] === 0 && t[18] > 0)!;
  expect([plain[15], plain[18], plain[20]]).toEqual([0, 128 * 51, 2]);
  m.use({ mat: 'plaster', sculpt: { tile: 't', far: true, recess: [0.8, 0.2] }, bounce: 0.7, age: 0.2 }); m.rect(frameOn([0, 0], [4, 0]), 8, 0, 12, 4);
  m.pane(frameOn([0, 0], [4, 0]), 0, 5, 4, 9, 0, { room: 'office', lit: 0, bars: [3, 1], depth: 5, grade: { steady: 1, bar: 0.3, recess: [1, 0.5] } });
  sculptLod(true, true); const c1 = await bake(); sculptLod(false);
  expect(c1.header.sculpt!.desc.some((q) => q[10] === 0.2 && q[11] === 0.7 && q[12] === 0.8 && q[13] === 0.2)).toBe(true);
  const w1 = Array.from({ length: c1.header.nslots }, (_, i) => c1.table.slice(i * 24, i * 24 + 24)).find((t) => t[3] >= 200)!;
  expect(Math.floor(w1[19] / 16384)).toBe(15 + 16 * 30);
  expect(w1[7]).toBe(5 + 256 * (20 + 64 * 10));
  sculptAtlas(h);
  expect((await bake()).header.sculpt).toBeUndefined();
});
