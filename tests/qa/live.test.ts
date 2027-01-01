import { describe, expect, it } from 'vitest';
import { affectsRendering, gpuError, liveQueries, liveVerdict, wantsLive } from '../../scripts/qa/lib/live.mjs';

const metal = '[.WebGL-0x13400b68400] GL_INVALID_OPERATION: Error: 0x00000502, in ../../third_party/angle/src/libANGLE/renderer/metal/ContextMtl.mm, checkCommandBufferError:2947. Metal command buffer execution failed.';
const good = { lost: false, gpuErrors: [], frames: 300, drawCalls: 280, emptyMs: 0 };

describe('live check', () => {
  it('recognises GPU failures in console output', () => {
    expect(gpuError(metal)).toContain('Metal command buffer');
    expect(gpuError('[.WebGL-0x1]GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels')).toBeNull();
    expect(gpuError('THREE.WebGLRenderer: Context Lost.')).not.toBeNull();
    expect(gpuError('[.WebGL-0x1] GL_CONTEXT_LOST_KHR: glUseProgram: Context has been lost.')).not.toBeNull();
    expect(gpuError('Failed to load resource: the server responded with a status of 404 (Not Found)')).toBeNull();
  });

  it('fails on context loss, GPU errors and missing draws', () => {
    expect(liveVerdict(good)).toEqual([]);
    expect(liveVerdict({ ...good, emptyMs: 200 })).toEqual([]);
    expect(liveVerdict({ ...good, lost: true })).toEqual(['WebGL context lost']);
    expect(liveVerdict({ ...good, gpuErrors: ['x'] })).toEqual(['GPU error: x']);
    expect(liveVerdict({ ...good, drawCalls: 0 })).toEqual(['0 draw calls']);
    expect(liveVerdict({ ...good, emptyMs: 3000 })).toEqual(['0 draw calls']);
    expect(liveVerdict({ ...good, frames: 0 })).toEqual(['no frames after ready']);
    expect(liveVerdict({ error: 'ready timed out after 180s' })).toEqual(['ready timed out after 180s']);
  });

  it('picks out rendering-related changes', () => {
    for (const f of ['src/render/post/bloom.ts', 'src/world/landmarks/a/index.ts', 'src/app/app.ts', 'src/main.ts', 'vite.config.ts']) expect(affectsRendering(f)).toBe(true);
    for (const f of ['src/render/post/bloom.test.ts', 'src/world/buildings/tools/bake.ts', 'src/audio/a.ts', 'src/sim/kart/a.ts', 'docs/a.md', 'scripts/land.mjs', '']) expect(affectsRendering(f)).toBe(false);
  });

  it('adds query params and splits variants', () => {
    expect(liveQueries('a=1&b=2')).toEqual([{ extra: '', query: 'a=1&b=2' }]);
    expect(liveQueries('a=1&b=2', '&c=3,4').map((v) => v.query)).toEqual(['a=1&b=2&c=3,4']);
    expect(liveQueries('a=1&b=2', '|b=5&c=0').map((v) => v.query)).toEqual(['a=1&b=2', 'a=1&b=5&c=0']);
  });

  it('decides when landing runs it', () => {
    const files = ['src/render/a.ts'];
    expect(wantsLive({ mac: true, files })).toBe(true);
    expect(wantsLive({ mac: true, files: ['src/ui/a.ts'] })).toBe(false);
    expect(wantsLive({ mac: false, files })).toBe(false);
    expect(wantsLive({ smoke: true, mac: true, files: [] })).toBe(true);
    expect(wantsLive({ smoke: true, skip: true, mac: true, files })).toBe(false);
  });
});
