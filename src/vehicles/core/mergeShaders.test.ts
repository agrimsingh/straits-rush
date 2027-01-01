import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITY_DIRECT } from '../../render/lighting/city/glsl';
import { CELL_CAP } from '../../render/lighting/city/layout';
import { addGlobalHook, installSharedShaders } from '../../render/lighting/shared/shader';
import { driverMaterial } from '../hero/herodriver/material';
import { hoist } from '../items/shared';
import { createCreatureMaterial } from '../racers/_creature/material';
import { farDriverGeometry, humanMaterial } from '../racers/_human/material';
import { addIridescence } from '../racers/kip/iridescence';
import { capLights, mergeShaders, setMergeShaders, uncappedLights } from './renderBridge';

const compile = (m: THREE.Material) => {
  const lib = THREE.ShaderLib.physical;
  const sh = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(sh, null as unknown as THREE.WebGLRenderer);
  return sh;
};
const creature = () => createCreatureMaterial(new THREE.Texture(), new THREE.Texture(), { sheen: 1, sheenColor: '#ffffff', wrap: 1, catchlight: 1 });
const t = new THREE.Texture(), maps = { albedo: t, normal: t, orm: t, detail: t };
const driver = (iridescence: number) => driverMaterial(maps, 'far', { iridescence, matte: false, detail: 4 });

// Item materials are module singletons, so each mode needs freshly loaded modules.
async function items(on: boolean) {
  vi.resetModules();
  (await import('./renderBridge')).setMergeShaders(on);
  const made = await import('../items/material'), baked = await import('../items/baked');
  // The generated material may exist before the baked set arrives.
  return { uber: made.itemMaterial(), film: made.filmMaterial(), solid: baked.bakedMaterial(), glass: baked.bakedGlassMaterial() };
}

afterEach(() => { setMergeShaders(null); vi.unstubAllGlobals(); });

describe('shared vehicle programs', () => {
  installSharedShaders();
  addGlobalHook('direct', 'citylight', '', CITY_DIRECT, { order: 10, anyLit: true });

  it('turns off with ?vehmerge=0', () => {
    vi.stubGlobal('location', { search: '?menu=1&vehmerge=0' });
    setMergeShaders(null);
    expect(mergeShaders()).toBe(false);
    vi.stubGlobal('location', { search: '?menu=1' });
    setMergeShaders(null);
    expect(mergeShaders()).toBe(true);
  });

  it('gives every creature one program', () => {
    setMergeShaders(true);
    expect(uncappedLights(CITY_DIRECT)).toBe(CELL_CAP);
    const a = creature(), b = capLights(creature()), c = capLights(creature());
    addIridescence(c);
    const [A, B, C] = [a, b, c].map(compile);
    for (const m of [b, c]) expect(m.customProgramCacheKey()).toBe(a.customProgramCacheKey());
    expect(C.fragmentShader).toBe(A.fragmentShader);
    expect(A.fragmentShader).toContain('#define SRC_CAP uVehCap');
    expect(A.fragmentShader).toContain('kipMark = mix(vCrSurf.z');
    expect([A, B, C].map((s) => s.uniforms.uVehCap.value)).toEqual([CELL_CAP, 3, 3]);
    expect([A, B, C].map((s) => s.uniforms.uKipIrid.value)).toEqual([0, 0, 1]);
  });

  it('keeps the shade response on shared drivers', () => {
    setMergeShaders(true);
    for (const m of [creature(), humanMaterial(maps, false), driver(0.3)]) expect(m.customProgramCacheKey()).toContain('veh-inshade-driver');
  });

  it('gives distant drivers one program', () => {
    setMergeShaders(true);
    const a = capLights(humanMaterial(maps, false)), b = capLights(driver(0.3)), c = capLights(driver(0.35));
    expect(b.customProgramCacheKey()).toBe(a.customProgramCacheKey());
    expect(c.customProgramCacheKey()).toBe(a.customProgramCacheKey());
    expect(compile(b).fragmentShader).toBe(compile(a).fragmentShader);
    expect([a, b].map((m) => compile(m).uniforms.uDriverBaked.value)).toEqual([0, 1]);
    const g = new THREE.BufferGeometry().setAttribute('tangent', new THREE.BufferAttribute(new Float32Array(4), 4));
    const far = farDriverGeometry(g);
    expect(far.attributes.tangent).toBeUndefined();
    expect(far.attributes.dTangent).toBe(g.attributes.tangent);
  });

  it('pairs baked pickups with generated items', async () => {
    const { uber, film, solid, glass } = await items(true);
    for (const [a, b] of [[uber, solid], [film, glass]]) {
      expect(b.customProgramCacheKey()).toBe(a.customProgramCacheKey());
      expect([b.side, b.defines]).toEqual([a.side, a.defines]);
      const A = compile(a), B = compile(b);
      expect(B.fragmentShader).toBe(A.fragmentShader);
      expect(B.vertexShader).toBe(A.vertexShader);
      expect([A, B].map((s) => s.uniforms.uItemBaked.value)).toEqual([0, 1]);
      expect(A.vertexShader).not.toContain('attribute vec4 bTanIn');
    }
    expect(compile(solid).fragmentShader).toContain('diffuseColor.rgb = min(alb, vec3(0.85 + 0.15 * mtl)) * mix(0.7, 1.0, ao);');
    // A patch layered over one side only returns both to their own programs.
    const key = solid.customProgramCacheKey;
    solid.customProgramCacheKey = () => `${key.call(solid)}|other`;
    expect(solid.customProgramCacheKey()).toContain('pickups-baked-2');
    expect(uber.customProgramCacheKey()).toContain('items-uber-2');
    solid.customProgramCacheKey = key;
    expect(uber.customProgramCacheKey()).toBe(solid.customProgramCacheKey());
  });

  it('keeps the separate programs when off', async () => {
    setMergeShaders(false);
    const a = creature(), b = capLights(creature()), c = creature();
    addIridescence(c);
    expect(a.customProgramCacheKey()).toContain('|creature-v1|');
    expect(compile(b).fragmentShader).toContain('#define SRC_CAP 3');
    expect(c.customProgramCacheKey()).toContain('kip-irid-v1');
    expect(humanMaterial(maps, false).customProgramCacheKey()).toContain('human-far-1');
    expect(driver(0.3).customProgramCacheKey()).toContain('herodriver-far-3');
    const { uber, film, solid, glass } = await items(false);
    expect([uber, film, solid, glass].map((m) => m.customProgramCacheKey().split('|')[1])).toEqual(['items-uber-2', 'items-film-1', 'pickups-baked-2', 'pickups-glass-2']);
    expect(glass.side).toBe(THREE.FrontSide);
  });

  it('lifts only top-level declarations', () => {
    const r = hoist('vec3 a = max(x, y), b = z; float c = 1.0;\n{\n  float d = 2.0;\n}\n{ float e = 3.0; }');
    expect(r.decl).toBe('vec3 a; vec3 b; float c;');
    expect(r.body).toBe('a = max(x, y); b = z; c = 1.0;\n{\n  float d = 2.0;\n}\n{ float e = 3.0; }');
  });
});
