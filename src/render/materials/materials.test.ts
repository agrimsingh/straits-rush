import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { extendMaterial } from '../lighting/shared/shader';
import { LibraryMaterials } from '../lighting/materialService';
import { BAKED } from './baked';
import { CATALOG } from './catalog';
import { applyRenderHooks, createMaterialsSystem, getEmissive, getMaterial, glsl, listMaterials, preloadMaterials, whenSettled } from './index';
import { generateMaps } from './procedural';
import { computeRects, ensureRects } from './rects';

const REQUIRED = `asphalt asphalt-wet asphalt-worn road-paint concrete concrete-board kerb paving granite granite-polished granite-sett
terracotta-roof brick plaster plaster-weathered timber timber-deck brushed-metal stainless painted-metal cast-iron aluminium glass-curtain
glass-window roof-membrane roof-metal grass soil rubber carbon ceramic-tile terrazzo paint plastic fabric foliage bark`.split(/\s+/);

function compile(m: THREE.Material) {
  const lib = THREE.ShaderLib.physical;
  const sh = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} } as any;
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  return sh;
}

describe('materials', () => {
  it('ships every required id with baked data', () => {
    const ids = new Set(listMaterials().map((m) => m.id));
    for (const id of REQUIRED) expect(ids.has(id), id).toBe(true);
    for (const d of CATALOG) if (d.set) expect(BAKED[d.set], d.id).toBeDefined();
  });
  it('caches, clones on request and resolves aliases', () => {
    expect(getMaterial('asphalt')).toBe(getMaterial('asphalt', { uv: 'world' }));
    expect(getMaterial('asphalt').userData.shared).toBe(true);
    expect(getMaterial('asphalt', { unique: true })).not.toBe(getMaterial('asphalt'));
    expect(getMaterial('pavement')).toBe(getMaterial('paving'));
    expect(getMaterial('wood.dark')).toBe(getMaterial('timber'));
    expect(getMaterial('concrete', { color: '#777777' }).color.getHex()).toBe(0x777777);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    getMaterial('nope'); getMaterial('nope');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  it('patches shaders for every variant and keeps foreign patches', () => {
    for (const d of CATALOG) for (const uv of ['world', 'mesh', 'triplanar', 'object'] as const) expect(compile(getMaterial(d.id, { uv })).fragmentShader).toContain('srmFrame(');
    expect(compile(getEmissive(0xff0000, { kind: 'neon' })).fragmentShader).toContain('srmE');
    const m = new THREE.MeshStandardMaterial();
    m.onBeforeCompile = (s) => { s.fragmentShader = '//mine\n' + s.fragmentShader; };
    const src = compile(applyRenderHooks(m, { shelter: true })).fragmentShader;
    expect(src).toContain('//mine'); expect(src).toContain('srmH');
    expect(glsl).toContain('srNightGate');
  });
  it('keeps shader patches on clones', () => {
    const src = getMaterial('asphalt', { unique: true });
    applyRenderHooks(src, { macro: 1 });
    const a = src.clone(), b = a.clone();
    for (const c of [a, b]) {
      expect(c.customProgramCacheKey()).toBe(src.customProgramCacheKey());
      const sh = compile(c), orig = compile(src);
      expect(sh.fragmentShader).toBe(orig.fragmentShader);
      expect(sh.uniforms.srmAlbedo).toBe(orig.uniforms.srmAlbedo);
      expect(sh.uniforms.srmA.value).toEqual(orig.uniforms.srmA.value);
      expect(sh.uniforms.srmA.value).not.toBe(orig.uniforms.srmA.value);
    }
    const shared = getMaterial('paint').clone();
    expect(shared.userData.shared).toBeUndefined();
    expect(shared.userData.materialId).toBe('paint');
    expect(compile(getEmissive(0x00ff00).clone()).fragmentShader).toContain('srmE');

    const wrapped = getMaterial('brick', { unique: true }), prev = wrapped.onBeforeCompile.bind(wrapped);
    wrapped.onBeforeCompile = (s, r) => { prev(s, r); s.fragmentShader = '//mine\n' + s.fragmentShader; };
    expect(compile(wrapped.clone()).fragmentShader).toContain('//mine');
    const extended = extendMaterial(getMaterial('brick', { unique: true }), { id: 'other', apply: (s) => { s.fragmentShader = '//other\n' + s.fragmentShader; } });
    const out = compile(extended.clone().clone()).fragmentShader;
    expect(out).toContain('//other'); expect(out).toContain('srmFrame(');
  });
  it('puts prop materials in object space by default', () => {
    for (const id of ['paint', 'plastic', 'rubber', 'metal', 'steel']) expect(compile(getMaterial(id)).fragmentShader, id).toContain('#define SRM_OBJ');
    expect(compile(getMaterial('paint', { uv: 'world' })).fragmentShader).not.toContain('#define SRM_OBJ');
    expect(compile(getMaterial('asphalt').clone()).vertexShader).toContain('attribute vec4 srmRect');
  });
  it('measures flat faces', () => {
    const g = new THREE.BoxGeometry(16, 0.2, 2400).rotateY(0.5);
    const top = computeRects(new THREE.BoxGeometry(16, 0.2, 2400))!.rect;
    expect([top[34], top[35]]).toEqual([2400, 16]);
    const r = computeRects(g)!.rect;
    expect([r[34], r[35]].sort((x, y) => x! - y!)[0]).toBeCloseTo(16, 1);
    // Stale copies from a merge are rebuilt.
    g.setAttribute('srmRect', new THREE.BufferAttribute(new Float32Array(96).fill(7), 4));
    ensureRects(g, new THREE.Mesh(g));
    expect(g.attributes.srmRect!.getZ(0)).not.toBe(7);
    expect(computeRects(new THREE.SphereGeometry(1, 16, 12))).toBeNull();
  });
  it('works through the engine adapter', async () => {
    const svc = new LibraryMaterials({ getMaterial, listMaterials, getEmissive, applyRenderHooks } as any);
    expect(svc.get('metal', { scale: 3, instanced: true }).name).toBe('brushed-metal');
    await preloadMaterials(['asphalt']); await whenSettled();
    expect(createMaterialsSystem().name).toBe('materials');
  });
  it('generates fallback maps for every pattern', () => {
    for (const d of CATALOG.filter((c) => c.set)) expect(generateMaps(d, [0.2, 0.2, 0.2], 0.5, 64).albedo.length).toBe(64 * 64 * 4);
  });
});
