import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bakedVariant, CALM_HELPER, calmFrom, extendUber, kitMaterial, landmarkUniforms, NIGHT_CALM, patchStandard, surface } from './material';
import { finishRow, REALISM, realismFrom, setRealism } from './finish';

const compile = (m: THREE.Material) => {
  const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as any, null as any);
  return sh;
};

describe('landmark realism', () => {
  it('leaves authored roughness and pane variation alone under probes', () => {
    const f = compile(kitMaterial('opaque')).fragmentShader;
    expect(f).not.toMatch(/lmFake|lmProbeK/);
    expect(f).not.toMatch(/roughnessFactor = mix\(roughnessFactor, eased/);
    expect(compile(kitMaterial('glass')).fragmentShader).toContain('smoothstep(0.3, 0.7, metalnessFactor)');
  });

  it('declares lmS0, lmS1 and uLmScanOn without a bake', () => {
    const f = compile(extendUber({ id: 'real-test-s', code: 'lmS1.y = lmS0.x * uLmScanOn * uLmBakeK.x;' })).fragmentShader;
    expect(f).toContain('const float uLmScanOn = 0.0;');
    expect(f).toContain('const vec4 uLmBakeK = vec4(0.0);');
    expect(f.indexOf('vec4 lmS0')).toBeGreaterThan(0);
    expect(f.indexOf('vec4 lmS0')).toBeLessThan(f.indexOf('lmS1.y = lmS0.x'));
    // That spelling would switch off render's shared scans.
    expect(f).not.toContain('lmT(12, lmRow)');
    const b = compile(bakedVariant(extendUber({ id: 'real-test-s', code: '' }), { uLmBakeDebug: { value: 0 } })!).fragmentShader;
    expect(b).not.toContain('const float uLmScanOn');
    expect(b.match(/vec4 lmS0/g)).toHaveLength(1);
  });

  it('applies calibration after custom code and lets authors opt out', () => {
    const f = compile(extendUber({ id: 'real-test-a', code: 'roughnessFactor = 0.61;' })).fragmentShader;
    expect(f.indexOf('= lmCalibrate(')).toBeGreaterThan(f.indexOf('roughnessFactor = 0.61;'));
    expect(f).toContain('min(lmAO, srAO * srSkyVis)');
    const off = compile(extendUber({ id: 'real-test-b', code: '', realism: false })).fragmentShader;
    expect(off).not.toContain('= lmCalibrate(');
    expect(off).not.toContain('lmOpen');
    const s = surface({ color: 0x808080, realism: 0.25 });
    const t = landmarkUniforms.uLmTable.value.image;
    expect((t.data as Float32Array)[s.index * t.width * 4 + 58]).toBe(0.25);
  });

  it('stores the bounce weight per surface and extension', () => {
    const t = landmarkUniforms.uLmTable.value.image, at = (i: number) => (t.data as Float32Array)[i * t.width * 4 + 39];
    const uber = extendUber({ id: 'real-test-bounce', code: '', bounce: 0.5 });
    expect(at(surface({ color: 0x808081 }).index)).toBe(1);
    expect(at(surface({ color: 0x808081, uber }).index)).toBe(0.5);
    expect(at(surface({ color: 0x808081, uber, bounce: 0.5 }).index)).toBe(0.25);
  });

  it('maps surfaces to wear classes', () => {
    expect(finishRow({ pattern: 'concrete' }, false)[0]).toBe(5);
    expect(finishRow({ pattern: 'plain', scan: 'timber' }, false)[0]).toBe(7);
    expect(finishRow({ pattern: 'plain' }, false)[0]).toBe(8);
    expect(finishRow({ pattern: 'foliage' }, false)[0]).toBe(-1);
    expect(finishRow({ wearClass: false }, false)[0]).toBe(-1);
    expect(finishRow({}, true)[0]).toBe(-1);
  });

  it('reads overrides from the query', () => {
    expect(realismFrom(null)).toEqual(REALISM);
    expect(realismFrom('0')).toMatchObject({ wear: 0, grade: 0, bounce: 0 });
    expect(realismFrom('0.5,,2')).toMatchObject({ wear: 0.5, grade: REALISM.grade, bounce: 2 });
  });

  it('adds the shared wear layer once enabled', () => {
    const early = extendUber({ id: 'real-test-e', code: '' });
    expect(compile(early).fragmentShader).not.toContain('WEAR_API');
    setRealism({ ...REALISM, wear: 1 });
    expect(compile(early).fragmentShader).toContain('wearO = wearApply(');
    const sh = compile(extendUber({ id: 'real-test-w', code: '' }));
    expect(sh.fragmentShader).toContain('wearO = wearApply(');
    expect(sh.uniforms.wearState).toBeTruthy();
    expect(compile(extendUber({ id: 'real-test-n', code: '', wear: false })).fragmentShader).not.toContain('WEAR_API');
    expect(compile(extendUber({ id: 'real-test-g', code: '', pass: 'glass' })).fragmentShader).not.toContain('WEAR_API');
    setRealism(realismFrom('0'));
    expect(landmarkUniforms.uLmReal.value.toArray()).toEqual([0, 0, 0, 0]);
  });

  it('shares one form of the night restraint', () => {
    expect(calmFrom(null)).toEqual(NIGHT_CALM);
    expect(calmFrom('0')).toEqual([1, 0]);
    const m = new THREE.MeshStandardMaterial();
    patchStandard(m);
    expect(compile(m).fragmentShader).toContain('uLmNight * uLmGlow * lmCalmGain()');
    expect(CALM_HELPER.uniforms.uLmCalm).toBe(landmarkUniforms.uLmCalm);
    expect(CALM_HELPER.declared).not.toContain('uniform float uLmNight');
  });
});
