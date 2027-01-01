import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { patchSunShadowChunk } from '../../../render/lighting/sun/cascades';
import { roofCover } from './dress/structures';
import { bakeCover, sunReceiver, withSunAround } from './sunshade';

describe('shared sun shade', () => {
  it('projects cover along the sun onto the ground', () => {
    const sun = new THREE.Vector3(0.5, 1, 0).normalize();
    const m = bakeCover('t', [{ x: 100, y: 10, z: 50, ax: 0, az: 1, hw: 4, hl: 10, block: 0.4 }], sun, 0);
    const at = (x: number, z: number) => {
      const dx = x - m.origin[0], dz = z - m.origin[1];
      const f = (a: [number, number]) => (dx * a[0] + dz * a[1]) / (a[0] ** 2 + a[1] ** 2);
      return m.data[(Math.floor(f(m.axisV) * m.height) * m.width + Math.floor(f(m.axisU) * m.width)) * 2]!;
    };
    expect(at(95, 50)).toBeLessThan(180);
    expect(at(100, 50)).toBe(255);
    expect(bakeCover('r', roofCover(), sun, 4).data.length).toBeGreaterThan(0);
  });

  it('reads the sun shadow at an offset', () => {
    patchSunShadowChunk();
    const src = withSunAround(THREE.ShaderLib.physical.fragmentShader);
    expect(src).toContain('float ldSunAround(');
    expect(src).toContain('ldAt = vSunShadowWorldPosition;\n#endif');
    expect(sunReceiver.fpars).toContain('return getSunShadow(');
    expect(sunReceiver.fpars).toContain('float srSunPcf(');
    expect(sunReceiver.fpars).not.toContain('PI2');
  });
});
