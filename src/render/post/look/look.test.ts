import { Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import type { EnvState } from '../../lighting/shared';
import * as S from '../shaders';
import { createLook, lookAdapt, lookMeter, LOOKS, lookAt, lookReduce } from './index';

const env = (y: number, indoor = 0) => ({ sunDir: { y }, indoor, overcast: 0, rain: 0 }) as unknown as EnvState;

describe('look', () => {
  it('moves smoothly from day to night', () => {
    expect(lookAt(0.8)).toEqual(LOOKS.day);
    expect(lookAt(-0.5).aim).toBeCloseTo(LOOKS.night.aim);
    for (let y = 0.7; y > -0.3; y -= 0.002) expect(Math.abs(lookAt(y).aim - lookAt(y - 0.002).aim)).toBeLessThan(0.05);
  });

  it('stays out of the way without grading or indoors', () => {
    for (const [e, g] of [[env(0.8), false], [env(0.8, 1), true]] as const) {
      const l = createLook(), a = new Vector4(-2.3, 0.55, -1, 1);
      l.update(e, a, g, true, [-1, 1]);
      expect(a.toArray()).toEqual([-2.3, 0.55, -1, 1]);
      expect(l.uniforms.uLookB.value.toArray()).toEqual([1, 1, 1, 1]);
    }
  });

  it('extends the stock metering passes', () => {
    expect(lookMeter(S.METER)).toContain('ext');
    expect(lookReduce(S.REDUCE)).not.toBe(S.REDUCE);
    expect(lookAdapt(S.ADAPT)).toContain('gain');
  });

  it('warms less under the photographic sky', () => {
    expect(lookAt(0.2, undefined, 1).warm).toBeLessThan(lookAt(0.2).warm);
  });

  it('respects a custom exposure range', () => {
    const a = new Vector4(-2.3, 0.55, -0.5, 0.5);
    createLook().update(env(0.8), a, true, true, [-0.5, 0.5]);
    expect([a.z, a.w]).toEqual([-0.5, 0.5]);
  });
});
