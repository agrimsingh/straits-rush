import { describe, expect, it } from 'vitest';
import { parseParams } from '../core/params';
import { wantsShaderCheck } from './glSetup';

describe('wantsShaderCheck', () => {
  const on = (q: string, dev = false) => wantsShaderCheck(parseParams(q), dev, false);
  it('is off in production play', () => {
    expect(on('')).toBe(false);
    expect(on('?track=marina-night&quality=high')).toBe(false);
  });
  it('stays on for dev, capture, sandbox and the flag', () => {
    expect(on('', true)).toBe(true);
    expect(wantsShaderCheck(parseParams(''), false, true)).toBe(true);
    expect(on('?capture=1')).toBe(true);
    expect(on('?manual=1')).toBe(true);
    expect(on('?sandbox=x')).toBe(true);
    expect(on('?shadercheck=1')).toBe(true);
    expect(on('?shadercheck=0', true)).toBe(false);
  });
});
