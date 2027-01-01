import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { decodeBC } from '../../engine/assets/textures';
import { encodeKtx2 } from '../../../../scripts/assets/image.mjs';
import { casterReady, installCappedCaster } from './bake/caster';
import { applyBake, bakeable, geometryHash, gunzip, readHeader } from './bake/format';
import { inheritBake, inheritInstances, inheritMembers } from './bake/inherit';
import { meanChroma } from './bake/live';
// @ts-expect-error untyped tool module
import { encodeLightmap } from './bake/tool/encode.mjs';
import { defineBake, tierSurfaces } from './bake/spec';
import { bakeOne } from './bake/tool/run';
import { installShadowProxy } from './budget';
import { MeshBuilder } from './builder';
import { bakedVariant, extendUber, getShaderTier, setShaderTier, surface, surfaceAt } from './material';
import { budgetFor, defineMeta, type Lod, type QualityTier } from './meta';
import { buildLod, LandmarkInstance, type LandmarkDef } from './runtime';

const meta = defineMeta({ id: 'tier-sample', name: 'Sample', district: 'cbd', tier: 'standard', fidelity: true, origin: [0, 0, 0], bounds: { center: [0, 5, 0], radius: 20 }, height: 10, replaces: [], exclusion: [], colliders: [], surfaces: [], sources: [{ title: 'none' }] });
const M = { wall: surface({ color: 0xa39888, roughness: 0.8 }), trim: surface({ color: 0x776655 }) };
const spec = defineBake({
  size: [128, 0, 0], rays: 8, lights: [{ type: 'point', pos: [0, 3, 2], intensity: 2, reach: 2, range: 10 }],
  tiers: { high: { surfaces: tierSurfaces(M, { wall: { roughness: 0.5, scan: 'granite' } }) }, ultra: { surfaces: tierSurfaces(M, { wall: { roughness: 0.3 } }) } },
});
const def: LandmarkDef = { ...meta, build(b) {
  b.bakePart('bay', spec, () => {
    b.box(M.wall, [-4, 0, -2], [4, 6, 0]);
    b.at(1, 2, 0.1, 0, () => {
      b.detail('high', (d) => { d.block(M.trim, 0, 0, 0, 0.5 + d.rand() * 0.1, 0.5, 0.2); });
      b.detail('ultra', (d) => { d.block(M.trim, 1, 0, 0, 0.5, 0.5, 0.2); d.block(M.trim, 60, 0, 0, 0.5, 0.5, 0.2); });
    });
    b.box(M.wall, [5, 0, 0], [6, 1 + b.rand(), 1]);
  });
} };
const at = (tier: QualityTier, lod: Lod = 0) => buildLod(def, lod, 'high', tier);
const detail = (root: THREE.Object3D) => root.children.filter((c) => c.userData.lmDetail) as THREE.Mesh[];
const compile = (m: THREE.Material) => {
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  m.onBeforeCompile(sh as any, null as any);
  return sh;
};

describe('landmark quality tiers', () => {
  it('adds detail by tier at LOD0 without changing the baked geometry', async () => {
    const base = await buildLod(def, 0), high = await at('high'), ultra = await at('ultra');
    const hash = geometryHash(bakeable(base.root, 'bay'));
    expect(detail(base.root)).toHaveLength(0);
    expect(detail((await at('low')).root)).toHaveLength(0);
    expect(detail((await at('ultra', 1)).root)).toHaveLength(0);
    for (const r of [high, ultra]) {
      expect(geometryHash(bakeable(r.root, 'bay'))).toBe(hash);
      expect(detail(r.root)).toHaveLength(1);
      expect(detail(r.root)[0].userData.lmPart).toBe('bay');
      expect(r.stats.drawCalls).toBe(base.stats.drawCalls + 1);
    }
    expect(high.stats.tris).toBeGreaterThan(base.stats.tris);
    expect(ultra.stats.tris).toBeGreaterThan(high.stats.tris);
    const g = detail(high.root)[0].geometry; g.computeBoundingBox();
    expect(g.boundingBox!.min.y).toBeCloseTo(2);
  });

  it('overlays chosen surfaces without changing the baked geometry', async () => {
    const skin = surface({ color: 0x808080, uber: extendUber({ id: 'overlay-sample', code: '' }) });
    const draw = (b: MeshBuilder) => { b.box(M.trim, [0, 0, 0], [1, 1, 1]); b.at(10, 0, 0, 0, () => b.shade({ glow: 0.5 }, () => b.box(M.wall, [0, 0, 0], [2, 2, 2]))); };
    const make = (on: boolean): LandmarkDef => ({ ...meta, build(b) { b.bakePart('bay', spec, () => (on ? b.overlay('medium', new Map([[M.wall, skin]]), 0.01, () => draw(b)) : draw(b))); } });
    const plain = await buildLod(make(false), 0), over = await buildLod(make(true), 0);
    expect(geometryHash(bakeable(over.root, 'bay'))).toBe(geometryHash(bakeable(plain.root, 'bay')));
    expect(detail((await buildLod(make(true), 0, 'high', 'low')).root)).toHaveLength(0);
    const [d] = detail(over.root);
    expect(d.renderOrder).toBeLessThan(0);
    d.geometry.computeBoundingBox();
    expect(d.geometry.boundingBox!.min.x).toBeCloseTo(9.99);
    expect(d.geometry.boundingBox!.max.x).toBeCloseTo(12.01);
    expect(d.geometry.attributes.lmInfo.getY(0)).toBe(0.5);
    expect(Math.max(...Array.from(d.geometry.index!.array))).toBe(d.geometry.attributes.position.count - 1);
  });

  it('applies tier surfaces cumulatively', async () => {
    const wall = async (t: QualityTier) => surfaceAt(bakeable((await at(t)).root, 'bay')[0].geometry.attributes.lmInfo.getX(0)).spec;
    expect((await wall('medium')).roughness).toBe(0.8);
    expect((await wall('high')).roughness).toBe(0.5);
    const u = await wall('ultra');
    expect(u.roughness).toBe(0.3); expect(u.scan).toBe('granite');
  });

  it('borrows baked light from nearby surfaces', async () => {
    const r = await bakeOne((await at('medium')).root, 'tier-sample/bay', 'bay', 0, spec, { threads: 1 });
    const { header, body } = readHeader(r.file.slice().buffer as ArrayBuffer)!;
    const { root } = await at('ultra'), meshes = bakeable(root, 'bay');
    expect(geometryHash(meshes)).toBe(header.hash);
    applyBake(meshes[0].geometry, header.meshes[0], await gunzip(body));
    const [d] = detail(root);
    const lit = inheritBake(meshes, [d]);
    const L = d.geometry.attributes.lmBake, P = d.geometry.attributes.position;
    expect(lit).toBeGreaterThan(0); expect(lit).toBeLessThan(P.count);
    for (let i = 0; i < P.count; i++) {
      if (P.getX(i) > 50) { expect(L.getX(i)).toBe(0); continue; }
      const x = Math.floor(L.getX(i) * r.image.width), y = Math.floor(L.getY(i) * r.image.height);
      expect(r.image.data[(y * r.image.width + x) * 4]).toBeGreaterThan(0);
    }
  });

  it('keeps detail out of shadow proxies', async () => {
    await casterReady();
    const b = new MeshBuilder(0, 'x', 'high');
    b.block(M.wall, 0, 0, 0, 4, 4, 4);
    b.detail('high', (d) => d.block(M.trim, 0, 4, 0, 1, 1, 1));
    b.detail('high', (d) => d.block(M.trim, 1, 4, 0, 1, 1, 1), { shadow: true });
    const root = b.finish(), [plain, cast] = detail(root);
    expect(plain.castShadow).toBe(false); expect(cast.castShadow).toBe(true);
    installCappedCaster(root, null, 1000);
    expect(cast.castShadow).toBe(true);
    expect((root.getObjectByName('lm-shadow-proxy') as THREE.Mesh).geometry.index!.count).toBe((root.children[0] as THREE.Mesh).geometry.index!.count);
    expect(installShadowProxy(root, root)).toBeNull();
  });

  it('compiles shader features per tier only where used', () => {
    const prev = getShaderTier();
    const m = extendUber({ id: 'tier-test', code: '#if LM_TIER >= 2\nroughnessFactor = 0.2;\n#endif' });
    const plain = extendUber({ id: 'tier-test-plain', code: '' });
    const v = bakedVariant(m, {})!;
    setShaderTier(1);
    const k1 = m.customProgramCacheKey(), kp = plain.customProgramCacheKey();
    expect(compile(m).fragmentShader).toContain('#define LM_TIER 1');
    setShaderTier(3);
    expect(m.customProgramCacheKey()).not.toBe(k1);
    expect(compile(v).fragmentShader).toContain('#define LM_TIER 3');
    expect(compile(m).vertexShader).toContain('#define LM_TIER 3');
    expect(plain.customProgramCacheKey()).toBe(kp);
    expect(compile(plain).fragmentShader).not.toContain('LM_TIER');
    setShaderTier(prev);
  });

  it('scales LOD0 budgets and reports the tier', async () => {
    expect(budgetFor(meta)[0].tris).toBe(160_000);
    expect(budgetFor(meta, 'high')[0]).toMatchObject({ tris: 240_000, drawCalls: 12 });
    expect(budgetFor(meta, 'ultra')[0]).toMatchObject({ tris: 320_000, drawCalls: 16 });
    expect(budgetFor(meta, 'ultra')[1]).toEqual(budgetFor(meta)[1]);
    const seen: string[] = [];
    const i = new LandmarkInstance({ ...def, build(b, l, c) { seen.push(c.tier, b.tier, String(b.atLeast('high'))); return def.build(b, l, c); }, update(_r, _l, e) { seen.push(e.tier!); } }, 'high', 'ultra');
    await i.ensure(0); i.show(0); i.tick({ t: 0, night: 0, wet: 0, quality: 'high' });
    expect(seen).toEqual(['ultra', 'ultra', 'true', 'ultra']);
  });

  it('lets animated instances keep their shadows', async () => {
    await casterReady();
    const b = new MeshBuilder(0, 'x');
    b.block(M.wall, 0, 0, 0, 4, 4, 4);
    const one = [new THREE.Matrix4()], mk = (d: MeshBuilder) => { d.block(M.trim, 0, 0, 0, 1, 1, 1); };
    b.instances(one, mk, 'moving', { animated: true }); b.instances(one, mk, 'later');
    const root = b.finish(), moving = root.getObjectByName('moving')!, later = root.getObjectByName('later') as THREE.InstancedMesh;
    installCappedCaster(root, null, 1000);
    expect(moving.castShadow).toBe(true); expect(later.castShadow).toBe(false);
    root.userData.lmWatchCasters(); expect(later.castShadow).toBe(false);
    later.instanceMatrix.needsUpdate = true; root.userData.lmWatchCasters();
    expect(later.castShadow).toBe(true);
  });

  it('lends baked light to small members and instances', async () => {
    const rail = surface({ color: 0x999999, bake: { inherit: true } });
    const s2 = defineBake({ size: [128, 0, 0], rays: 8, lights: [{ type: 'point', pos: [0, 3, 2], intensity: 0.5, reach: 2, range: 10 }] });
    const { root } = await buildLod({ ...meta, bake: s2, build(b) {
      b.box(M.wall, [-4, 0, -2], [4, 6, 0]);
      b.block(rail, 0, 2, 0.2, 0.2, 1, 0.2);
      b.instances([new THREE.Matrix4().makeTranslation(1, 2, 0.3)], (d) => { d.block(rail, 0, 0, 0, 0.2, 0.2, 0.2); }, 'posts');
    } }, 0);
    const r = await bakeOne(root, 'tier-sample', '', 0, s2, { threads: 1 });
    const { header, body } = readHeader(r.file.slice().buffer as ArrayBuffer)!;
    expect(header.maxLight).toBeLessThan(12);
    const meshes = bakeable(root), g = meshes[0].geometry;
    applyBake(g, header.meshes[0], await gunzip(body));
    const info = g.attributes.lmInfo, isRail = (i: number) => info.getX(i) === rail.index;
    const before = Array.from(g.attributes.lmBake.array as Uint16Array);
    for (let i = 0; i < info.count; i++) if (isRail(i)) expect(before[i * 2]).toBe(0);
    const spare = new THREE.Mesh(g.clone());
    expect(inheritMembers(meshes, [spare], true)).toBeGreaterThan(0);
    expect(inheritMembers(meshes, meshes)).toBeGreaterThan(0);
    for (let i = 0; i < info.count; i++) {
      if (isRail(i)) expect(g.attributes.lmBake.getX(i)).toBeGreaterThan(0);
      else expect((g.attributes.lmBake.array as Uint16Array)[i * 2]).toBe(before[i * 2]);
    }
    const posts = root.getObjectByName('posts') as THREE.InstancedMesh;
    expect(inheritInstances(meshes, [posts])).toBe(1);
  });

  it('encodes dim gradients finely and reads the mean hue of older bakes', () => {
    const d = new Float32Array(16 * 4 * 4);
    for (let i = 0; i < 64; i++) d.set([120, 200, 50, 10 + (i % 16)], i * 4);
    const px = decodeBC(encodeLightmap(d, 16, 4), 16, 4, true);
    for (let i = 0; i < 64; i++) for (let k = 0; k < 4; k++) expect(Math.abs(px[i * 4 + k] - d[i * 4 + k])).toBeLessThanOrEqual(k === 3 ? 1 : 3);
    const old = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 64; i++) old.set([160, 120, 80, 200], i * 4);
    const k = encodeKtx2({ width: 8, height: 8, data: old }, { kind: 'linear', format: 'bc', mips: false });
    const c = meanChroma(k.buffer.slice(k.byteOffset, k.byteOffset + k.length) as ArrayBuffer)!;
    expect(c[0]).toBeGreaterThan(c[1]); expect(c[1]).toBeGreaterThan(c[2]); expect(c[3]).toBe(1);
  });

  it('guards probe and exposure helpers for builds without them', () => {
    const sh = compile(extendUber({ id: 'tier-test-exp', code: '', exposure: 0.5 }));
    expect(sh.fragmentShader).toContain('#if defined(SR_BAKE_API) && defined(SR_LIT)');
    expect(sh.fragmentShader).toContain('lmExposure(0.500, 4.000)');
  });
});
