import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { extendMaterial, type CompileParams } from '../../lighting/shared/shader';
import { pbrGlsl } from '../pbr/glsl';
import { attachWear, wearExtension } from './attach';
import { WEAR_ZONES, wearGlsl } from './glsl';
import { findFloors, libraryWear, offerWear, offerWearEarly } from './hosts';
import { WEAR_CLASSES, WEAR_PRESETS, wearClass } from './presets';
import { addWearZone, updateWearZones, wearUniforms, wearZoneCount } from './state';

const compile = (m: THREE.Material, pre = '') => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: pre + THREE.ShaderLib.physical.fragmentShader } as unknown as CompileParams;
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  return sh;
};

describe('wear', () => {
  it('knows every class and common names', () => {
    for (const c of WEAR_CLASSES) {
      expect(wearGlsl).toContain(`#define WEAR_${c.toUpperCase()} ${wearClass(c)}`);
      expect(WEAR_PRESETS[c].floor).toBeLessThan(0.5);
    }
    expect(wearClass('granite-polished')).toBe(wearClass('stone'));
    expect(wearClass('painted-metal')).toBe(wearClass('paint'));
    expect(wearClass('nonsense')).toBe(-1);
  });

  it('adds no sampler by default and shares programs', () => {
    expect(wearGlsl).not.toContain('sampler');
    const a = attachWear(new THREE.MeshStandardMaterial(), 'stone'), b = attachWear(new THREE.MeshStandardMaterial(), { preset: 'metal', floors: [4] });
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    const sh = compile(a);
    expect(sh.fragmentShader.indexOf('wearO = wearApply')).toBeLessThan(sh.fragmentShader.indexOf('#include <lights_physical_fragment>'));
    expect(sh.uniforms.pbrData).toBeUndefined();
  });

  it('reuses scans already in the host', () => {
    const sh = compile(attachWear(new THREE.MeshStandardMaterial(), 'tile'), pbrGlsl);
    expect(sh.fragmentShader.indexOf('#define WEAR_API')).toBeGreaterThan(sh.fragmentShader.indexOf('#define PBR_API'));
    expect(sh.uniforms.pbrData).toBeDefined();
  });

  it('treats lightmapped and locally lit materials as indoors', () => {
    const m = new THREE.MeshStandardMaterial({ lightMap: new THREE.Texture() });
    expect(wearExtension(m, 'wood')!.uniforms!.wearCfg!.value.z).toBe(1);
    const e = new THREE.MeshStandardMaterial(); e.defines = { SR_LOCAL_ENV: '' };
    expect(wearExtension(e, 'wood')!.uniforms!.wearCfg!.value.z).toBe(1);
  });

  it('passes the satin multiplier', () => {
    const m = new THREE.MeshStandardMaterial();
    expect(wearExtension(m, 'stone')!.uniforms!.wearPanel!.value.w).toBe(1);
    expect(wearExtension(m, { preset: 'stone', satin: 1.6 })!.uniforms!.wearPanel!.value.w).toBe(1.6);
  });

  it('keeps the nearest zones', () => {
    const off = Array.from({ length: 12 }, (_, i) => addWearZone({ kind: 'walk', from: [i * 3, 0, 0], to: [i * 3, 0, 10] }));
    updateWearZones({ x: 0, y: 1, z: 0 });
    expect(wearUniforms.wearState.value.z).toBe(WEAR_ZONES);
    expect(wearUniforms.wearZones.value[0]).toBe(0);
    off.forEach((f) => f());
    updateWearZones({ x: 0, y: 1, z: 0 });
    expect(wearZoneCount()).toBe(0);
    expect(wearUniforms.wearState.value.z).toBe(0);
  });

  it('finds floor levels', () => {
    const g = (y: number, s = 20) => ({ g: new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2).translate(0, y, 0) });
    expect(findFloors([g(-8), g(-14), g(-7, 1)])).toEqual([-8, -14]);
  });

  it('leaves foliage and asphalt alone', () => {
    const m = new THREE.MeshStandardMaterial();
    expect(libraryWear(m, 'foliage', 4)).toBeNull();
    expect(libraryWear(m, 'asphalt', 4)).toBeNull();
    expect(libraryWear(m, 'marble', 4)).not.toBeNull();
  });
});

it('skips wear that would not apply and attaches interior wear before precompiling', () => {
  const host = (id: string, name = '') => { const m = extendMaterial(new THREE.MeshStandardMaterial(), { id, apply() {} }); m.name = name; return m; };
  const root = new THREE.Group(); root.name = 'transit-exits';
  const t = host('transit-uber2', 'transit-uber'), o = new THREE.Mesh(new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), t);
  root.add(o); offerWear(t, o);
  expect(t.customProgramCacheKey()).toBe('sr:|transit-uber2');
  const i = host('interior-base'); o.material = i;
  offerWearEarly(i, o);
  expect(i.customProgramCacheKey()).toContain('wear:interior-kit');
  const floors = (compile(i).uniforms as Record<string, THREE.IUniform>).wearFloors!.value as THREE.Vector4;
  expect(floors.x).toBe(-1e5);
  offerWear(i, o);
  expect(floors.x).toBe(0);
});
