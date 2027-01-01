import * as THREE from 'three';
import { expect, it } from 'vitest';
import { VERT_MAIN } from './glsl';
import { CUT_GLAZE, CUT_GRID, HeroPrepass, admit, audit, auditProgram, covers, plainState, prepassable } from './prepass';
import { glazeShaders } from './photoglaze';
import { finishGlsl } from './reflections-glsl';
import { ATLAS_SRC, PLAIN_SRC, buildHero, finishFamily, plainFamily } from './share';
import { patchSculpt } from './sculpt/runtime';
import { patchTraced } from './traced/runtime';
import type { HeroSrc } from './share';

const resolve = (s: string): string => s.replace(/#include <(\w+)>/g, (_, k) => resolve((THREE.ShaderChunk as Record<string, string>)[k]));
function linked(build: (s: any) => void) {
  const s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  build(s);
  return { v: resolve(s.vertexShader), f: '#define gl_FragDepthEXT gl_FragDepth\n' + resolve(s.fragmentShader).replace(/NUM_CLIPPING_PLANES/g, '0') };
}
const verdict = (s: { v: string; f: string }) => auditProgram(s.v, s.f);

it('accepts only known hero extensions', () => {
  expect(prepassable('sr:|hero-finish-shared-1|hero-sculpt-3|srm-hooks|bn-pertower|hero-samplers')).toBe(true);
  expect(prepassable('sr:|hero-shared-1|srm-hooks|hero-samplers-hRelief.hAtN')).toBe(true);
  expect(prepassable('sr:|hero-finish-grid-1|srm-hooks')).toBe(true);
  expect(prepassable('sr:|hero-atlas-1|hero-photoglaze-hs1|srm-hooks|bn-pertower')).toBe(true);
  for (const k of ['sr:|hero-baked-0|srm-hooks', 'sr:|hero-shared-1|hero-traced-1|srm-hooks', 'sr:|hero-clear-1|srm-hooks', 'sr:|hero-shared-1|new-fade|srm-hooks', 'other']) expect(prepassable(k)).toBe(false);
});

it('passes the stock, finish and sculpt programs and refuses discarding ones', () => {
  expect(verdict(linked(buildHero(PLAIN_SRC)))).toBe('ok');
  expect(verdict(linked(buildHero(ATLAS_SRC)))).toBe('ok');
  expect(verdict(linked(buildHero(finishGlsl(true, false) as HeroSrc)))).toBe('ok');
  expect(verdict(linked(buildHero(finishGlsl(true, true) as HeroSrc)))).toBe('cut');
  const A = linked(buildHero(ATLAS_SRC));
  expect(verdict(patchSculpt(A.v, A.f))).toBe('ok');
  expect(verdict(patchTraced(A.v, A.f))).toBeNull();
  const P = plainFamily(), F = finishFamily();
  if (P) expect(verdict(linked(P.build))).toBe('ok');
  if (F) expect(verdict(linked(F.build))).toBe('gated');
});

it('refuses any other displacement, discard or depth write', () => {
  const A = linked(buildHero(PLAIN_SRC));
  expect(auditProgram(A.v + '\nvoid x(){ transformed.y += 1.0; }', A.f)).toBeNull();
  expect(auditProgram(A.v + '\nvoid x(){ gl_Position.z -= 0.1; }', A.f)).toBeNull();
  expect(auditProgram(A.v, A.f + '\nvoid x(){ discard; }')).toBeNull();
  expect(auditProgram(A.v, A.f + '\nvoid x(){ gl_FragDepth = 0.5; }')).toBeNull();
  expect(auditProgram(A.v, '#define USE_ALPHATEST\n' + A.f)).toBeNull();
  expect(auditProgram(A.v, '#define NUM_CLIPPING_PLANES 1\n' + A.f)).toBeNull();
});

it('refuses unusual render state', () => {
  expect(plainState(new THREE.MeshStandardMaterial())).toBe(true);
  for (const o of [{ alphaTest: 0.5 }, { alphaHash: true }, { alphaToCoverage: true }, { polygonOffset: true }, { transparent: true }, { side: THREE.DoubleSide }, { depthWrite: false }, { colorWrite: false }, { depthFunc: THREE.LessDepth }, { wireframe: true }])
    expect(plainState(new THREE.MeshStandardMaterial(o as THREE.MeshStandardMaterialParameters))).toBe(false);
});

it('places vertices as the hero shader does', () => {
  const p = new HeroPrepass(), v = (p.carrier.material as THREE.ShaderMaterial).vertexShader;
  const moves = VERT_MAIN.match(/transformed \+=[^;]*;/g)!;
  expect(moves).toHaveLength(1);
  expect(v).toContain(moves[0]);
  p.dispose();
});

it('admits per-slot exceptions only when the depth draw leaves them out', () => {
  const of = (s: { v: string; f: string }) => audit(s.v, s.f);
  const G = linked(buildHero(finishGlsl(true, true) as HeroSrc)), g = of(G);
  expect(covers(g, 0, false)).toBe(false);
  expect(covers(g, CUT_GRID, false)).toBe(true);
  expect(of(patchSculpt(G.v, G.f)).cut).toBe(CUT_GRID);
  expect(of({ v: G.v, f: G.f + '\nvoid x(){ fMode = 1.0; }' }).verdict).toBeNull();
  const F = finishFamily();
  if (F) {
    const f = of(linked(F.build));
    expect(covers(f, 0, true)).toBe(true);
    expect(covers(f, 0, false)).toBe(false);
    expect(covers(f, CUT_GRID, false)).toBe(true);
  }
  const { v, f } = linked((s) => { buildHero(ATLAS_SRC)(s); [s.vertexShader, s.fragmentShader] = glazeShaders(s.vertexShader, s.fragmentShader, false); }), z = of({ v, f });
  expect(z.verdict).toBe('cut');
  expect(covers(z, CUT_GRID, true)).toBe(false);
  expect(covers(z, CUT_GLAZE, false)).toBe(true);
  expect(of({ v: v.replace('if (rt > 0.0)', 'if (rt > -1.0)'), f }).verdict).toBeNull();
});

it('lays no depth for a program that failed to link', () => {
  const { v, f } = linked(buildHero(PLAIN_SRC)), key = 'sr:|hero-shared-1|srm-hooks';
  const run = (ok: boolean) => {
    const pp = new HeroPrepass(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
    const m = new THREE.MeshStandardMaterial(); m.customProgramCacheKey = () => key;
    const g = new THREE.BoxGeometry(), o = new THREE.Mesh(g, m); let n = 0;
    admit(o);
    const gl = { LINK_STATUS: 1, getShaderSource: (s: string) => s, getProgramParameter: () => ok };
    const r = { getContext: () => gl, getRenderTarget: () => ({ texture: { name: 'post.scene' } }), clippingPlanes: [],
      properties: { get: () => ({ currentProgram: { id: 1, program: {}, vertexShader: v, fragmentShader: f, cacheKey: key }, __version: m.version }) },
      renderLists: { get: () => ({ opaque: [{ object: o, geometry: g, material: m, group: null }] }) }, renderBufferDirect: () => { n++; } };
    (pp.carrier.onBeforeRender as (...a: unknown[]) => void)(r, scene, cam);
    pp.dispose();
    return n;
  };
  expect(run(true)).toBe(1);
  expect(run(false)).toBe(0);
});
