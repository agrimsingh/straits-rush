import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ShaderLib } from 'three';
import { expect, it } from 'vitest';
import { ATLAS_MAIN, ATLAS_PARS, ATLAS_VERT } from './atlas';
import { FRAG_AO, FRAG_MAIN, FRAG_PARS, FRAG_PHYS, VERT_PARS } from './glsl';
import { finishGlsl } from './reflections-glsl';
import { MAX_SAMPLERS, countSamplers, fitSamplers } from './sampler-limit';
import { patchSculpt } from './sculpt/runtime';

const engine = (n: number) => Array.from({ length: n }, (_, i) => `uniform sampler2D srX${i}; float x${i} = texture(srX${i}, vec2(0.0)).r;`).join('\n');
const whole = (S: { pars: string; main: string; phys: string; ao: string }) => ShaderLib.standard.fragmentShader.replace('void main() {', `${S.pars}\nvoid main() {${S.main}${S.phys}${S.ao}`);

it('keeps every hero variant within 16 samplers', () => {
  const stock = whole({ pars: FRAG_PARS, main: FRAG_MAIN, phys: FRAG_PHYS, ao: FRAG_AO });
  const atlas = whole({ pars: ATLAS_PARS, main: ATLAS_MAIN, phys: FRAG_PHYS, ao: FRAG_AO });
  const finish = [false, true].map((a) => whole(finishGlsl(a, true)));
  const p = { shadowMapEnabled: true, numSunLightShadows: 1 };
  expect(countSamplers(stock, p)).toBe(9);
  expect(countSamplers(atlas, p)).toBe(12);
  expect(fitSamplers(engine(4) + atlas, p)).toBe(engine(4) + atlas);
  for (const v of [stock, atlas, patchSculpt(VERT_PARS + ATLAS_VERT, atlas).f, ...finish]) {
    const f = fitSamplers(engine(7) + v, p);
    expect(countSamplers(f, p)).toBeLessThanOrEqual(MAX_SAMPLERS);
  }
  const idle = fitSamplers(engine(5) + atlas, p, ['hRelief']);
  expect(idle).toContain('hNo_hRelief'); expect(idle).not.toContain('hNo_hOrm');
  expect(fitSamplers(engine(7) + finish[1], p)).toContain('uniform sampler2D hRelief;');
});

it('publishes whole catalogues when several publishers overlap', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hero-publish-')), from = join(dir, 'from'), to = join(dir, 'to');
  const tool = 'src/world/buildings/hero/tools/publish.mjs', flags = [`--from=${from}`, `--to=${to}`, '--settle=100'];
  const names = ['a', 'b', 'c', 'd'];
  try {
    mkdirSync(join(to, 'sites'), { recursive: true });
    writeFileSync(join(to, 'index.json'), '{"version":1,"build');
    for (const n of names) {
      mkdirSync(join(from, 'local', n), { recursive: true });
      writeFileSync(join(from, 'local', n, `${n}.bin`), n);
      writeFileSync(join(from, 'local', n, 'site.json'), JSON.stringify({ version: 1, buildings: [{ id: n, lods: [{ file: `local/${n}/${n}.bin` }] }] }));
    }
    const codes = await Promise.all(names.map((n) => new Promise((ok) => spawn(process.execPath, [tool, n, ...flags]).on('exit', ok))));
    expect(codes).toEqual([0, 0, 0, 0]);
    const good = readFileSync(join(to, 'index.json'), 'utf8');
    expect(JSON.parse(good).buildings.map((b: { id: string }) => b.id)).toEqual(names);
    expect(readdirSync(to).sort()).toEqual(['index.json', 'sites']);
    writeFileSync(join(to, 'sites', 'a', 'site.json'), '{');
    expect(spawnSync(process.execPath, [tool, ...flags]).status).toBe(1);
    expect(readFileSync(join(to, 'index.json'), 'utf8')).toBe(good);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 20000);
