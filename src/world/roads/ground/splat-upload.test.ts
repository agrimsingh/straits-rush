import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SplatUpload } from './splat-upload';

function rig() {
  const tex = new THREE.DataTexture(new Uint8Array(8 * 8 * 4), 8, 8, THREE.RGBAFormat);
  tex.needsUpdate = true;
  const calls: unknown[][] = [], props = { __webglTexture: {}, __version: tex.version };
  const gl = { isContextLost: () => false, getParameter: () => { throw new Error('readback'); } };
  const r = { properties: { get: () => props }, getContext: () => gl, state: { bindTexture() {}, pixelStorei() {}, texSubImage2D: (...a: unknown[]) => calls.push(a) } };
  return { tex, calls, props, up: new SplatUpload(tex, r as unknown as THREE.WebGLRenderer) };
}

describe('SplatUpload', () => {
  it('sends patches written together in one batch without reading GL state', async () => {
    const { tex, calls, up } = rig();
    up.write(new Uint8Array(16).fill(7), 2, 4, 2);
    up.write(new Uint8Array(16).fill(9), 2, 0, 0);
    expect(calls.length).toBe(0);
    await Promise.resolve();
    expect(calls.map((c) => [c[2], c[3], c[9]])).toEqual([[4, 2, 80], [0, 0, 0]]);
    expect((tex.image.data as Uint8Array)[(3 * 8 + 5) * 4]).toBe(7);
  });
  it('falls back to a full upload when the GPU copy is stale', async () => {
    const { tex, calls, up } = rig();
    tex.needsUpdate = true;
    const v = tex.version;
    up.write(new Uint8Array(16), 2, 0, 0);
    await Promise.resolve();
    expect(calls.length).toBe(0);
    expect(tex.version).toBe(v + 1);
  });
});
