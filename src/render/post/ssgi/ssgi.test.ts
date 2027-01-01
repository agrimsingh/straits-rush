import { AdditiveBlending, CustomBlending, OneFactor, ShaderChunk, ShaderMaterial, SrcAlphaFactor, ZeroFactor } from 'three';
import type { Material, WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { env } from '../../lighting/shared';
import { COMPOSITE } from '../shaders';
import { injectSsgi, ssgiLight, ssgiTier } from './index';
import { installSsgiMask, keepMaskUnderGlow, uninstallSsgiMask } from './mask';

describe('ssgi', () => {
  it('runs on high and above only', () => {
    expect(ssgiTier('low')).toBeNull();
    expect(ssgiTier('medium')).toBeNull();
    expect(ssgiTier('high')).toBe('high');
    expect(ssgiTier('ultra')).toBe('ultra');
    expect(ssgiTier('ultra', true)).toBe('cinematic');
  });

  it('hosts its resolve in the stock composite', () => {
    const src = injectSsgi(COMPOSITE);
    expect(src).toContain('sgApply( c, a, sgG');
    expect(injectSsgi('void main() {}')).toBeNull();
  });

  it('restores shader chunks', () => {
    const before = ShaderChunk.premultiplied_alpha_fragment;
    expect(installSsgiMask()).toBe(true);
    expect(uninstallSsgiMask()).toBe(true);
    expect(ShaderChunk.premultiplied_alpha_fragment).toBe(before);
  });

  it('estimates finite light at every hour', () => {
    for (const night of [0, 0.5, 1]) {
      const l = ssgiLight({ ...env, night, lightIntensity: 4 * (1 - night) });
      expect(l.ambient).toBeGreaterThan(0);
      expect(l.direct).toBeGreaterThan(0);
    }
  });

  it('keeps destination alpha under additive draws and restores the material', () => {
    const seen: number[][] = [];
    const orig = (...a: unknown[]) => { const m = a[3] as Material; seen.push([m.blending, m.blendSrc, m.blendDst, m.blendSrcAlpha!, m.blendDstAlpha!]); };
    const r = { renderBufferDirect: orig } as unknown as WebGLRenderer;
    const m = new ShaderMaterial({ blending: AdditiveBlending });
    keepMaskUnderGlow(r, () => (r.renderBufferDirect as (...a: unknown[]) => void)(null, null, null, m));
    expect(seen[0]).toEqual([CustomBlending, SrcAlphaFactor, OneFactor, ZeroFactor, OneFactor]);
    expect(m.blending).toBe(AdditiveBlending);
    expect(r.renderBufferDirect).toBe(orig);
  });
});
