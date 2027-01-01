import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial, ShaderChunk } from 'three';
import { addLight, attachBackend, env, extendMaterial, installSharedShaders, inject, setCoverage, sharedSlotData, slotIndex, syncSharedUniforms } from './index';
import type { CityBackend } from './index';

describe('render kernel', () => {
  it('publishes bake coverage', () => {
    setCoverage('bake', [0, 0, 100, 100], 1, 10);
    expect(Array.from(sharedSlotData().slice(128, 139))).toEqual([0, 0, 100, 100, 0, 0, 0, 0, 1, 0, 10]);
    setCoverage('bake', [0, 0, 0, 0], 0);
    expect(slotIndex('bake', 0)).toBe(35);
  });
  it('syncs env into shared uniforms', () => {
    env.night = 0.75; syncSharedUniforms();
    expect(sharedSlotData()[1]).toBeCloseTo(0.75);
    expect(() => slotIndex('sky', 6)).toThrow();
  });
  it('replays queued lights and honours early release', () => {
    const live: number[] = [];
    addLight({ position: { x: 1, y: 0, z: 0 } });
    addLight({ position: { x: 2, y: 0, z: 0 } })();
    attachBackend.city({ addLight: (d) => { live.push(d.position.x); return () => {}; } } as Partial<CityBackend> as CityBackend);
    expect(live).toEqual([1]);
  });
  it('chains extensions and keeps existing patches', () => {
    installSharedShaders();
    expect(ShaderChunk.lights_pars_begin).toContain('srEnv');
    for (const c of ['lights_pars_begin', 'lights_fragment_end', 'clipping_planes_pars_fragment'] as const) expect(ShaderChunk[c]).not.toMatch(/[;}][ \t]*#(if|endif|else)/);
    expect(ShaderChunk.lights_fragment_begin.match(/\*= srSunVis;/g)).toHaveLength(1);
    const m = new MeshStandardMaterial(), seen: string[] = [];
    m.onBeforeCompile = () => { seen.push('own'); };
    extendMaterial(m, { id: 'b', order: 2, apply: () => seen.push('b') });
    extendMaterial(m, { id: 'a', order: 1, apply: () => seen.push('a') });
    m.onBeforeCompile({ uniforms: {} } as any, {} as any);
    expect(seen).toEqual(['own', 'a', 'b']);
    expect(m.customProgramCacheKey()).toContain('a|b');
    expect(inject('#include <x>', 'x', 'y')).toContain('#include <x>');
  });
});
