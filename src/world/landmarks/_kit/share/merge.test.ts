import * as THREE from 'three';
import { afterEach, expect, it } from 'vitest';
import { bakedVariant, extendUber, kitMaterial, setUberShares, uberAfter, type UberExtension } from '../material';
import groups from './groups.json';
import { declared, mergeSources, pickGroups, shareable, uniformsFit, type ShareSource } from './merge';

afterEach(() => setUberShares(null));

const compile = (m: THREE.Material) => {
  const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as any, null as any);
  return sh;
};

it('finds file-scope names', () => {
  const n = declared('#define K 2.0\nuniform vec4 uA[4];\nconst float a = 1.0, b = max(1.0, 2.0);\nstruct S { float x; };\n// float hidden;\nfloat f(float q) { float inner = q; return inner; }\nflat varying vec2 v;');
  expect([...n!].sort()).toEqual(['K', 'S', 'a', 'b', 'f', 'uA', 'v']);
});

it('keeps members apart and shares identical uniforms', () => {
  const one = (id: string): ShareSource => ({ id, pars: 'uniform vec4 uF[2];\nfloat x = 0.0;\nfloat f() { return uF[0].x; }', code: 'x = f();', uniforms: ['uF'] });
  const m = mergeSources([one('a'), one('b')], '');
  expect(m.code).toContain('if (uLmSel == 1) {\nlmS1_x = lmS1_f();');
  expect(m.pars).toContain('return lmS0_uF[0].x;');
  expect(m.pars.match(/uniform vec4/g)).toHaveLength(1);
  expect(m.uniforms[1].uF).toBe('lmS0_uF');
});

it('refuses unsupplied or unusual samplers and early returns', () => {
  expect(shareable({ id: 'a', pars: 'uniform sampler2D t;', code: '' })).toBe(false);
  expect(shareable({ id: 'a', pars: 'uniform samplerCube t;', code: '', uniforms: ['t'] })).toBe(false);
  expect(shareable({ id: 'a', pars: 'uniform sampler2D t, u, v;', code: '', uniforms: ['t', 'u', 'v'] })).toBe(false);
  expect(shareable({ id: 'a', code: 'return;' })).toBe(false);
});

it('lets members reuse the same texture slots', () => {
  const a: ShareSource = { id: 'a', pars: 'uniform sampler2D tA, tB;', code: 'lmAO = texture2D(tB, vec2(0.0)).x;', uniforms: ['tA', 'tB'] };
  const b: ShareSource = { id: 'b', pars: 'uniform highp sampler2D tC;', code: 'lmAO = texture2D(tC, vec2(0.0)).x;', uniforms: ['tC'] };
  expect(shareable(a) && shareable(b)).toBe(true);
  const m = mergeSources([a, b], '');
  expect(m.pars.match(/sampler2D/g)).toHaveLength(2);
  expect(m.code).toContain('texture2D(uLmTex1,');
  expect(m.code).toContain('texture2D(uLmTex0,');
  expect(m.uniforms[1].tC).toBe('uLmTex0');
  expect(m.textures).toBe(2);
});

const group = (name: string, ...list: UberExtension[]) => {
  setUberShares({ [name]: list.map((e) => ({ ...e, uniforms: Object.keys(e.uniforms ?? {}), after: uberAfter(e) })) });
  const out = list.map((e) => { const m = extendUber(e); expect(m.customProgramCacheKey()).toContain(`share-${name}`); return compile(m); });
  for (const o of out) expect(o.fragmentShader).toBe(out[0].fragmentShader);
  return out[0];
};

it('chooses the bay light per member of a shared program', () => {
  const f = group('bay', { id: 'mbfc-test', code: 'lmAO = 0.5;' }, { id: 'bay-b', code: 'lmAO = 0.4;' }, { id: 'the-sail-night-test', code: 'lmAO = 0.3;' });
  expect(f.fragmentShader).toContain('if (uLmSel != 0 && uLmSel != 2) {');
  expect(f.uniforms.uBay).toBeDefined();
  const none = group('nobay', { id: 'mbfc-test2', code: 'lmAO = 0.5;' }, { id: 'one-raffles-quay-facade-test', code: 'lmAO = 0.4;' });
  expect(none.fragmentShader).not.toContain('uBay[');
  expect(none.uniforms.uBay).toBeUndefined();
  const all = group('allbay', { id: 'bay-c', code: 'lmAO = 0.5;' }, { id: 'bay-d', code: 'lmAO = 0.4;' });
  expect(all.fragmentShader).toContain('bbK = uBay[0].w');
  expect(all.fragmentShader).not.toContain('uLmSel !=');
});

it('keeps landmark light that follows the bay light inside a shared program', () => {
  const e = group('esp', { id: 'mbfc-test3', code: 'lmAO = 0.5;' }, { id: 'esplanade-skin', pars: 'vec3 ebC = vec3(0.0); float ebK = 0.0; vec3 ebMul = vec3(1.0);', code: 'ebK = 1.0;' });
  expect(e.fragmentShader).toMatch(/if \(uLmSel == 1\) \{\s*\{\s*if \(lmS1_ebK > 0.0/);
  const f = group('fit', { id: 'mbfc-test4', code: 'lmAO = 0.5;' }, { id: 'fullerton-grounds', code: 'lmAO = 0.4;' });
  expect(f.fragmentShader).toContain('if (uLmSel != 0) {');
  expect(f.fragmentShader).toContain('ffK > 0.0 && (uLmSel == 1)');
  expect(f.uniforms.uFfC).toBeDefined();
});

it('gives grouped extensions one program and edited ones their own', () => {
  const u = { value: 1 };
  const a: UberExtension = { id: 'share-a', pars: 'uniform float uK;', code: 'lmAO *= uK;', uniforms: { uK: u } };
  const b: UberExtension = { id: 'share-b', code: 'lmAO *= 0.5;' };
  const c: UberExtension = { id: 'share-c', code: 'lmAO *= 0.25;' };
  setUberShares({ g: [{ ...a, uniforms: ['uK'] }, { ...b, uniforms: [] }, { id: 'share-c', code: 'lmAO = 0.0;', uniforms: [] }] });
  const [ma, mb, mc] = [a, b, c].map(extendUber);
  expect(ma.customProgramCacheKey()).toBe(mb.customProgramCacheKey());
  expect(mc.customProgramCacheKey()).toContain('share-c');
  const sa = compile(ma), sb = compile(mb);
  expect(sa.fragmentShader).toBe(sb.fragmentShader);
  expect(sa.uniforms.lmS0_uK).toBe(u);
  expect(sb.uniforms.uLmSel.value).toBe(1);
});

it('lists each extension once', () => {
  const all = (Object.values(groups) as ShareSource[][]).flat();
  expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
  expect(all.every((e) => shareable(e, true))).toBe(true);
});

it('shares only in the variant a group was made for', () => {
  const a: UberExtension = { id: 'var-a', code: 'lmAO *= 0.5;' }, b: UberExtension = { id: 'var-b', code: 'lmAO *= 0.25;' };
  setUberShares({ v: [{ ...a, uniforms: [], baked: true }, { ...b, uniforms: [], baked: true }] });
  const m = extendUber(a);
  expect(m.customProgramCacheKey()).toContain('var-a');
  expect(bakedVariant(m, {})!.customProgramCacheKey()).toContain('share-v');
});

it('carries the shared finish and leaves out extensions without it', () => {
  const a = { id: 'share-ra', code: 'lmAO = 0.5;' }, b = { id: 'share-rb', code: 'lmAO = 0.4;' }, c = { id: 'share-rc', code: 'lmAO = 0.3;', realism: false as const };
  setUberShares({ r: [a, b, c].map((e) => ({ ...e, uniforms: [] })) });
  const m = extendUber(a);
  expect(m.customProgramCacheKey()).toContain('share-r');
  expect(compile(m).fragmentShader).toContain('diffuseColor.rgb = lmCalibrate(');
  expect(compile(m).fragmentShader).toContain('uLmReal.z > 0.0');
  expect(extendUber(c).customProgramCacheKey()).toContain('share-rc');
});

it('puts all glass, plain glass included, in one program and can restore the smaller groups', () => {
  const all = groups as Record<string, ShareSource[]>;
  const a: UberExtension = { id: 'wg-a', pass: 'glass', code: 'lmAO = 0.5;' }, b: UberExtension = { id: 'wg-b', pass: 'glass', probes: false, code: 'lmAO = 0.4;' };
  expect(shareable(b as ShareSource)).toBe(false);
  expect(shareable(b as ShareSource, true)).toBe(true);
  const g = { glassp0: [{ ...a, uniforms: [], baked: false, narrow: 0 }, { ...b, uniforms: [], baked: false, narrow: -1 }] };
  setUberShares(pickGroups(g, true));
  const ma = extendUber(a), mb = extendUber(b), plain = kitMaterial('glass');
  expect(mb.customProgramCacheKey()).toBe(ma.customProgramCacheKey());
  expect(plain.customProgramCacheKey()).toBe(ma.customProgramCacheKey());
  const f = compile(plain).fragmentShader;
  expect(f).toBe(compile(ma).fragmentShader);
  expect(compile(plain).uniforms.uLmSel.value).toBe(2);
  expect(f).not.toContain('if (uLmSel == 1) {\n\n');
  setUberShares(pickGroups(g, false));
  expect(plain.customProgramCacheKey()).toBe('landmark-uber-1:');
  expect(Object.values(pickGroups(all, false)).flat().every((e) => shareable(e))).toBe(true);
});

it('carries the Fullerton atlas pass into a shared program', () => {
  const fm = () => ({ uFmTex: { value: null }, uFmOn: { value: 1 } });
  const pars = 'uniform sampler2D uFmTex;\nuniform float uFmOn;\n#define FM_SKIP false\n';
  const f = group('fit2', { id: 'fullerton-roof', pars, code: 'lmAO = 0.5;', uniforms: fm() }, { id: 'one-fullerton-1', pars, code: 'lmAO = 0.4;', uniforms: fm() });
  expect(f.fragmentShader).toContain('#define lmS0_FM_SKIP (lmS0_uFmOn > 0.5');
  expect(f.fragmentShader).toContain('#define lmS1_FM_SKIP (lmS0_uFmOn > 0.5');
  expect(f.fragmentShader).toContain('lmS0_fmRelief(');
  expect(f.fragmentShader).not.toMatch(/[^\w]fmRelief\(/);
});

it('drops a member whose added light or uniform arrays no longer match, and keeps its neighbours shared', () => {
  const a: UberExtension = { id: 'fullerton-body', code: 'lmAO = 0.5;' }, b: UberExtension = { id: 'after-b', code: 'lmAO = 0.4;' };
  setUberShares({ st: [{ ...a, uniforms: [], after: { pars: '', body: 'ffC = uFfC[999].rgb;' } }, { ...b, uniforms: [] }] });
  expect(extendUber(a).customProgramCacheKey()).toContain(':fullerton-body');
  const mb = extendUber(b);
  expect(mb.customProgramCacheKey()).toContain('share-st');
  expect(compile(mb).fragmentShader).toContain('uFfC[999]');
  const pars = 'uniform vec4 uArr[3];', vals = (n: number) => ({ uArr: { value: Array.from({ length: n }, () => new THREE.Vector4()) } });
  expect(uniformsFit(pars, vals(3))).toBe(true);
  expect(uniformsFit(pars, vals(4))).toBe(false);
  setUberShares({ ar: [{ id: 'arr-a', pars, code: '', uniforms: ['uArr'] }, { id: 'arr-b', code: '', uniforms: [] }] });
  expect(extendUber({ id: 'arr-a', pars, code: '', uniforms: vals(4) }).customProgramCacheKey()).toContain(':arr-a');
});
