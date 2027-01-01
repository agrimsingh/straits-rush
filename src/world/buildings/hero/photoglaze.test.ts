import { beforeAll, expect, it } from 'vitest';
import { MeshoptEncoder } from 'meshoptimizer';
import { HeroMesh, frameOn } from './api';
import { ATLAS_MAIN, ATLAS_PARS, ATLAS_VERT } from './atlas';
import { decodeLod } from './decode';
import { CLEAR_MAIN, CLEAR_OUT, FRAG_AO, FRAG_MAIN, FRAG_PARS, VERT_MAIN, VERT_PARS } from './glsl';
import { glazeShaders } from './photoglaze';
import { GLAZE_TEXELS, packGlaze } from './photoglaze-api';
import { bakeLod } from './tools/bake';
import { Lighter } from './tools/light';
import { soup } from './tools/mesh';
import { buildGlaze } from './tools/photoglaze';

beforeAll(() => MeshoptEncoder.ready);

const INC = '#include <clipping_planes_pars_fragment>\n';

it('patches the hero shaders', () => {
  const [, f] = glazeShaders(VERT_PARS + VERT_MAIN, FRAG_PARS + INC + FRAG_MAIN + FRAG_AO, false);
  expect(f).toContain('uniform sampler2D pgImg;');
  const [, s] = glazeShaders(VERT_PARS + ATLAS_VERT, ATLAS_PARS + INC + ATLAS_MAIN + FRAG_AO, false, true, true);
  expect(s).toContain('#define pgImg hAtA'); expect(s).not.toContain('hRelief');
  expect(glazeShaders(VERT_PARS + VERT_MAIN, FRAG_PARS + INC + CLEAR_MAIN + CLEAR_OUT, true, false, true)[1]).toContain('uniform sampler2D pgImg;');
});

it('bakes per-slot styles only for heroes that opt in', async () => {
  expect(packGlaze({})).toHaveLength(GLAZE_TEXELS * 4);
  const m = new HeroMesh(), f = frameOn([0, 0], [4, 0]);
  m.use({ mat: 'granite' }); m.rect(f, 0, 0, 4, 2);
  m.use({ mat: 'glass-clear', photo: 'lobby' }); m.rect(f, 0, 2, 4, 4);
  const g = buildGlaze({ styles: { lobby: { opacity: 0.3 } } }, '', 's', 's');
  const dec = (info?: typeof g.info) => { const b = bakeLod(m, 0, new Lighter(soup(m), [], 0, 4), 0, null, null, undefined, info).data; return decodeLod(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, [0, 0, 0]); };
  expect((await dec(g.info)).header.photoGlaze).toEqual([0, 2, 1, 1]);
  expect((await dec()).header.photoGlaze).toBeUndefined();
});
