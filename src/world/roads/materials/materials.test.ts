import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { MaterialService } from '../../../core/world-types';
import { SURFACE_ID, SURFACE_NAMES } from '../kit/surfaces';
import { hostWets, inject } from './hooks';
import { scanIndex } from '../../../render/materials/pbr/catalog';
import { FAMILIES, FAMILY, SCAN_LOOKS } from './scans';
import { Zone, zoneAt } from './zones';
import { sharePropProgram, type PropKind } from './props';
import { buildTable, createMaterials } from './index';
import { LOOKS } from './looks';
import { grainMask, lawnGain, macroSteps, richMask } from './macro';

function compile(m: THREE.Material) {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(sh, null as unknown as THREE.WebGLRenderer);
  return sh;
}
const KEPT = ['fog_vertex', 'fog_pars_fragment', 'fog_fragment', 'lights_pars_begin', 'lights_fragment_begin', 'lights_fragment_end', 'clipping_planes_pars_fragment', 'opaque_fragment'];

function withHost(fn: () => void, direct = false) {
  const c = THREE.ShaderChunk as Record<string, string>, a = c.clipping_planes_pars_fragment, b = c.lights_fragment_begin;
  c.clipping_planes_pars_fragment = a + '\n#ifdef SR_LIT\nfloat srWetMask = 1.0;\n' + (direct ? '#ifndef SR_NO_DIRECT\n#ifdef STANDARD\nfloat q(){return srWetMask;}\n#endif\n#endif\n' : '') + '#endif\n';
  c.lights_fragment_begin = direct ? b : '#ifndef SR_NO_SURFACE\n#ifdef STANDARD\n{ diffuseColor.rgb *= srWetMask; }\n#endif\n#endif\n' + b;
  try { fn(); } finally { c.clipping_planes_pars_fragment = a; c.lights_fragment_begin = b; }
}

describe('road materials', () => {
  it('describes every surface', async () => {
    const t = buildTable();
    expect(t.every(Number.isFinite)).toBe(true);
    for (const n of SURFACE_NAMES) expect(LOOKS[n], n).toBeDefined();
    expect(Array.from(t.slice(SURFACE_ID.grass * 16, SURFACE_ID.grass * 16 + 3)).map((v) => +v.toFixed(2))).toEqual([0.07, 0.11, 0.03]);
    for (const n of FAMILIES) expect(scanIndex(FAMILY[n].scan)).toBeGreaterThanOrEqual(0);
    for (const L of Object.values(SCAN_LOOKS)) if (L.scan) expect(scanIndex(L.scan)).toBeGreaterThanOrEqual(0);
  });

  it('keeps costly shading off the medium tier', () => {
    const at = (quality: 'medium' | 'high' | 'ultra') => createMaterials({ quality }).solid.material;
    const [m, h, u] = [at('medium'), at('high'), at('ultra')];
    expect(new Set([m, h, u].map((x) => x.customProgramCacheKey())).size).toBe(3);
    expect(compile(m).fragmentShader).not.toContain('if (blend > 0.0)');
    expect(compile(h).fragmentShader).toContain('rdCell(q, size, shift)');
    expect(compile(u).fragmentShader).toContain('if (blend > 0.0)');
    expect(compile(u).fragmentShader).toContain('rdPave(huv');
    expect(compile(h).fragmentShader).not.toContain('rdPave(huv');
    expect(compile(m).fragmentShader + compile(m).vertexShader).not.toMatch(/rdShade|WEAR_API/);
    for (const x of [h, u]) {
      const sh = compile(x);
      expect(sh.fragmentShader).toContain('float rdAO =');
      expect(sh.fragmentShader.match(/#define PBR_API/g)).toHaveLength(1);
      expect(sh.uniforms.wearState).toBeDefined();
      expect(x.userData.pbrTune).toBe(false);
      expect(sh.fragmentShader).not.toContain('${');
      for (const k of KEPT) expect(sh.vertexShader + sh.fragmentShader).toContain(`#include <${k}>`);
    }
  });

  it('generates finite high-tier masks', () => {
    for (const c of [...richMask(64), ...grainMask(64)]) expect(c.every(Number.isFinite)).toBe(true);
  });

  it('maps the city onto district styles', () => {
    expect(zoneAt(60, -300)).toBe(Zone.fullerton);
    expect(zoneAt(800, -200)).toBe(Zone.bay);
    expect(zoneAt(-900, 0)).toBe(Zone.heritage);
    expect(zoneAt(-1600, -1700)).toBe(Zone.orchard);
  });

  it('keeps the shared lighting includes and switches wetness ownership', async () => {
    let ext = 0;
    const materials: MaterialService = { get: () => new THREE.MeshStandardMaterial(), extend: (m) => { ext++; return m; } };
    const mats = createMaterials({ quality: 'medium', materials, renderer: null });
    await mats.ready;
    expect(ext).toBe(1);
    const sh = compile(mats.solid.material), all = sh.vertexShader + sh.fragmentShader;
    for (const k of KEPT) expect(all).toContain(`#include <${k}>`);
    expect(sh.fragmentShader).toContain('srPuddleMask = rdPuddleMask');
    expect(sh.fragmentShader).toContain('rdWet > 0.001');
    withHost(() => expect(hostWets()).toBe(false), true);
    withHost(() => expect(compile(mats.solid.material).fragmentShader).not.toContain('rdWet > 0.001'));
    mats.solid.update!({ time: 3, night: 1, wet: 0.5, quality: 'low' });
    expect([mats.uniforms.rdTime.value, mats.uniforms.rdNight.value, mats.uniforms.rdWet.value]).toEqual([3, 1, 0.5]);
    expect(mats.variant!('solid:flat')!.material).toBe(mats.solid.material);
    expect(mats.variant!('solid:ground:flat')!.material).not.toBe(mats.solid.material);
    expect(mats.variant!('markings')).toBeNull();
  });

  it('adopts once and preserves earlier patches', () => {
    const calls: unknown[] = [];
    const materials: MaterialService = { get: () => new THREE.MeshStandardMaterial(), extend: (m, o) => { calls.push(o); const p = m.onBeforeCompile.bind(m); m.onBeforeCompile = (s, r) => { p(s, r); s.fragmentShader += '// host'; }; return m; } };
    const mats = createMaterials({ materials });
    const m = new THREE.MeshStandardMaterial();
    m.onBeforeCompile = (s) => { s.fragmentShader = inject(s.fragmentShader, 'common', '// mine'); };
    m.customProgramCacheKey = () => 'mine';
    expect(mats.adopt(m, { wettable: 0.5 })).toBe(m);
    expect(mats.adopt(m)).toBe(m);
    expect(calls.slice(1)).toEqual([{ wettable: 0.5 }]);
    expect(m.customProgramCacheKey()).toContain('mine');
    const sh = compile(m);
    expect(sh.fragmentShader).toContain('// mine');
    expect(sh.fragmentShader).toContain('// host');
    expect(sh.fragmentShader).toContain('float rdF = rdAdoptWet * rdAdopted.x;');
    expect(sh.fragmentShader).toContain('smoothstep(0.3, 0.7, rdAdoptNight)');
    expect(sh.uniforms.rdWet).toBe(mats.uniforms.rdWet);
    const own = new THREE.MeshStandardMaterial();
    own.onBeforeCompile = (c) => { c.uniforms.gWetU = mats.uniforms.rdWet; c.fragmentShader = inject(c.fragmentShader, 'common', 'uniform float gWetU;'); };
    const c = compile(mats.adopt(own, { wettable: 1 }));
    expect(c.fragmentShader).not.toContain('float rdF');
    expect(c.fragmentShader).toContain('smoothstep(0.3, 0.7, rdAdoptNight)');
  });

  it('generates balanced wear masks', () => {
    const layers = [...macroSteps(128)];
    expect(layers.length).toBe(4);
    for (const g of lawnGain(layers[2])) { expect(g).toBeGreaterThan(0.6); expect(g).toBeLessThan(1.3); }
  });

  it('draws the small props with one program', () => {
    const mats = createMaterials({ quality: 'medium' });
    for (const quality of ['medium', 'high'] as const) {
      const list = (['kit', 'board', 'sign'] as PropKind[]).map((k) => {
        const m = new THREE.MeshStandardMaterial();
        sharePropProgram(m, k, { quality, renderer: null }, { night: { value: 0 } });
        return mats.adopt(m, { wettable: 0.4 });
      });
      const [a, ...rest] = list.map(compile);
      for (const m of list) expect(m.customProgramCacheKey()).toBe(list[0].customProgramCacheKey());
      for (const b of rest) { expect(b.vertexShader).toBe(a.vertexShader); expect(b.fragmentShader).toBe(a.fragmentShader); }
      expect([a, ...rest].map((x) => x.uniforms.rpKind.value)).toEqual([0, 1, 2]);
      expect(a.fragmentShader.includes('sgnNoise')).toBe(quality === 'high');
    }
  });
});
