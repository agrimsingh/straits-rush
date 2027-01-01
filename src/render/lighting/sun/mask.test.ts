import { describe, expect, it } from 'vitest';
import { DataTexture, HalfFloatType, Matrix4, RGBAFormat, Vector3 } from 'three';
import { addSunMask, registerSharedTexture, setLiveSunMasks, setSlot, sunMaskExcludes, sunMaskMatrix, sunMaskUv } from '../shared';
import type { SunMaskDesc } from '../shared';
import { SUN_MASK_GLSL, SunMaskReceiver } from './mask';

const sun = new Vector3(0.6, 0.7, 0.3).normalize();
const desc: SunMaskDesc = {
  id: 't', sun: [sun.x, sun.y, sun.z], groundY: 4, origin: [10, -20], axisU: [30, 40], axisV: [-16, 12],
  width: 4, height: 2, channels: 1, data: new Uint8Array(8), casters: { roots: [5, 6], polygon: [[100, 100], [110, 100], [110, 110]] },
};

describe('sun masks', () => {
  it('does not break out of its loop', () => {
    expect(SUN_MASK_GLSL).not.toMatch(/\bbreak\s*;/);
  });

  it('projects along the sun and matches the bake matrix', () => {
    const g = new Vector3(20, 4, -5), p = g.clone().addScaledVector(sun, 12);
    const [u, v] = sunMaskUv(desc, p.x, p.y, p.z), [u0, v0] = sunMaskUv(desc, g.x, g.y, g.z);
    expect(u).toBeCloseTo(u0); expect(v).toBeCloseTo(v0);
    const c = p.clone().applyMatrix4(new Matrix4().fromArray(sunMaskMatrix(desc)));
    expect(c.x * 0.5 + 0.5).toBeCloseTo(u); expect(c.y * 0.5 + 0.5).toBeCloseTo(v);
  });

  it('borrows the idle pool texture and hands it back', () => {
    const host = new DataTexture(new Uint16Array(16), 2, 2, RGBAFormat, HalfFloatType);
    registerSharedTexture('srCityPools', host);
    const r = new SunMaskReceiver(), off = addSunMask(desc), cam = { x: 20, z: -5 };
    r.update(cam, sun, true);
    expect(host.image.width).toBe(4);
    expect(sunMaskExcludes(5.2, 4, 6)).toBe(true);
    expect(sunMaskExcludes(108, 4, 102)).toBe(true);
    expect(sunMaskExcludes(8, 4, 6)).toBe(false);
    setSlot(21, 0, 0, 0, 1);
    r.update(cam, sun, true);
    expect(host.image.width).toBe(2); expect(host.type).toBe(HalfFloatType);
    expect(sunMaskExcludes(5, 4, 6)).toBe(false);
    setSlot(21, 0);
    r.update(cam, new Vector3(-0.6, 0.7, 0.3), true);
    expect(sunMaskExcludes(5, 4, 6)).toBe(false);
    off(); setLiveSunMasks([]);
  });
});
