import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { MeshBuilder } from '../builder';
import { bakedVariant, extendUber, kitMaterial, surface, surfaceAt } from '../material';
import { defineMeta } from '../meta';
import { buildLod } from '../runtime';
import { casterReady, installCappedCaster } from './caster';
import { applyBake, bakeable, geometryHash, gunzip, readHeader } from './format';
import { instanceGlb, mergeInstances, patchGlb } from './glb';
import { attachBake } from './live';
import { scanSources } from './scans';
import { defineBake, surfaces } from './spec';
import { bakeOne } from './tool/run';

const meta = defineMeta({ id: 'bake-sample', name: 'Sample', district: 'cbd', tier: 'standard', origin: [0, 0, 0], bounds: { center: [0, 5, 0], radius: 20 }, height: 10, replaces: [], exclusion: [], colliders: [], surfaces: [], sources: [{ title: 'none' }] });
const M = { wall: surface({ color: 0xb3a693, roughness: 0.8 }) };
const spec = defineBake({
  size: [128, 0, 0], rays: 16, surfaces: surfaces(M, { wall: 'shanghai-plaster' }),
  lights: [{ type: 'spot', pos: [0, 1, 3], target: [0, 2, 0], intensity: 3, reach: 2, range: 8 }],
});
const make = (other: number, h = 6) => buildLod({ ...meta, build(b: MeshBuilder) {
  b.box(M.wall, [20, 0, 0], [22, other, 2]);
  b.bakePart('bay', spec, () => { b.box(M.wall, [-4, 0, -2], [4, h, 0]); b.cylinder(M.wall, 3, 0, 2, 0.5, 5); });
} }, 0);

describe('landmark baking', () => {
  it('keeps parts independent and round-trips a bake', async () => {
    const { root } = await make(2);
    const meshes = bakeable(root, 'bay');
    expect(meshes).toHaveLength(1);
    expect(surfaceAt(meshes[0].geometry.attributes.lmInfo.getX(0)).spec.scan).toBe('shanghai-plaster');
    expect(surfaceAt(bakeable(root)[0].geometry.attributes.lmInfo.getX(0)).spec.scan).toBeUndefined();
    const hash = geometryHash(meshes);
    expect(geometryHash(bakeable((await make(5)).root, 'bay'))).toBe(hash);
    expect(geometryHash(bakeable((await make(2, 7)).root, 'bay'))).not.toBe(hash);
    expect(attachBake(root, meta.id, 0, undefined)).toBeUndefined();

    const r = await bakeOne(root, 'bake-sample/bay', 'bay', 0, spec, { threads: 1 });
    let lit = 0, dark = 0;
    for (let i = 0; i < r.image.data.length; i += 4) { if (r.image.data[i] > 60) lit++; if (r.image.data[i + 3] < 200) dark++; }
    expect(lit).toBeGreaterThan(20); expect(dark).toBeGreaterThan(20);
    const { header, body } = readHeader(r.file.slice().buffer as ArrayBuffer)!;
    expect(header.hash).toBe(hash);
    applyBake(meshes[0].geometry, header.meshes[0], await gunzip(body));
    const g = meshes[0].geometry;
    expect(g.attributes.lmBake.count).toBe(g.attributes.position.count);
    expect(g.attributes.normal.count).toBe(g.attributes.position.count);
  });

  it('keeps bake inputs declared when baking is off', () => {
    const m = extendUber({ id: 'test-bake-off', code: 'lmScanMask = lmBakeOn;' });
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile(sh as any, null as any);
    expect(sh.fragmentShader).toContain('float lmScanMask');
    expect(sh.fragmentShader).toContain('struct LmScan');
  });

  it('shares one program between baked variants', () => {
    const a = bakedVariant(kitMaterial('opaque'), {})!, b = bakedVariant(kitMaterial('opaque'), {})!;
    expect(a).not.toBe(b); expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    expect(scanSources(['timber'])[0].license).toBe('CC0');
  });

  it('casts kit, instanced and glb meshes through one capped proxy', async () => {
    await casterReady();
    const { root } = await make(2);
    const mat = new THREE.MeshStandardMaterial(); mat.userData.lmAsset = true;
    const glb = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), mat, 4);
    glb.castShadow = true; root.add(glb);
    const off = installCappedCaster(root, null, 200)!;
    const proxy = root.getObjectByName('lm-shadow-proxy') as THREE.Mesh;
    expect(proxy.geometry.index!.count / 3).toBeLessThanOrEqual(200);
    expect(proxy.geometry.index!.count).toBeGreaterThan(0);
    expect(root.children.filter((c) => c.castShadow)).toEqual([proxy]);
    off(); expect(glb.castShadow).toBe(true);
  });

  it('turns glb emission into irradiance and instances copies', () => {
    const g = new THREE.PlaneGeometry(), tex = new THREE.Texture();
    const m = new THREE.MeshStandardMaterial({ emissiveMap: tex });
    m.userData.lm_light = 3;
    expect(patchGlb(m, g)).toBe(true);
    expect(m.lightMap).toBe(tex); expect(m.emissiveMap).toBeNull(); expect(m.lightMapIntensity).toBe(3);
    const root = new THREE.Group();
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(g, m); o.position.x = i; root.add(o); }
    mergeInstances(root);
    expect(root.children).toHaveLength(1);
    const many = instanceGlb(root, [new THREE.Matrix4(), new THREE.Matrix4().makeTranslation(0, 5, 0)]);
    expect((many.children[0] as THREE.InstancedMesh).count).toBe(6);
  });
});
