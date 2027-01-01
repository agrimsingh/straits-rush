import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FIT } from '../../core/fit';
import { KARTS } from '../../core/catalog';
import { neutralState } from '../../core/drive';
import { QUALITY_PRESETS } from '../../../core/quality';
import { createEnv } from '../../../core/env';
import type { BuildOpts, VehicleEnv } from '../../core/types';
import { BODY_FLAG, TYRE_FLAG, layoutDetail } from './detail';
import { DETAIL_BONE, kartMaterial } from './material';
import { Builder, heroStats, packParts, KART_BUDGET, assembleKart, defineKart, box, buildSeat, cyl, generateParts, kartStats, projector, sphere, torus, tube, withDetail, type Geo, type KartSpec } from './index';

const env = { renderer: null, assets: null, quality: QUALITY_PRESETS.high, env: createEnv(12, 'clear'), studio: true } as unknown as VehicleEnv;
const opts: BuildOpts = { livery: KARTS[0].defaultPaint, number: 7, minLod: 0, seed: 1, kart: KARTS[0], racer: null };
const spec: KartSpec = { id: 'test-kart', body: (b) => { b.add('primary', box(0.7, 0.2, 0.4, 0).move(0, 0.28, 0.72)); } };

/** Share of triangles whose winding agrees with their normals. */
function agree(g: Geo) {
  let ok = 0;
  for (let i = 0; i < g.idx.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3(...g.p(g.idx[i + k])));
    if (b.sub(a).cross(c.sub(a)).dot(new THREE.Vector3(...g.n(g.idx[i]))) > 0) ok++;
  }
  return ok / g.triangles;
}

describe('kart kit', () => {
  it('winds primitives outward', () => {
    for (const g of [box(1, 1, 1), cyl(0.5, 1), sphere(0.5), torus(1, 0.2), tube([[0, 0, 0], [1, 0, 0], [2, 0.5, 0]], 0.1), box(1, 1, 1).move(1, 0, 0).mirrored()]) expect(agree(g)).toBeGreaterThan(0.98);
    expect(tube([[0, 0, 0], [1, 0, 0]], 0.1).n(1)[1]).toBeGreaterThan(0);
  });
  it('fits budgets with kit parts alone', () => {
    for (const l of [0, 1, 2] as const) { const m: Record<string, number> = {}; const g = generateParts(spec, l); for (const r of g.recs) m[r.o.tag ?? '?'] = (m[r.o.tag ?? '?'] ?? 0) + r.geo.triangles; expect(g.triangles, JSON.stringify(m)).toBeLessThan(KART_BUDGET.triangles[l] * [0.6, 0.55, 0.5][l]); }
  });
  it('keeps the tail port clear through every open seat back', () => {
    const { halfWidth: w, low, high } = FIT.tailPort;
    for (const back of ['tunnel', 'notched', 'low'] as const) for (const lod of [0, 1, 2] as const) {
      const b = withDetail([1, 0.45, 0.2][lod], () => { const x = new Builder(lod); buildSeat(x, { back, height: 0.76 }); return x; });
      const pr = projector(...b.recs.filter((r) => r.o.tag !== 'seatFill').map((r) => r.geo));
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
        const hit = pr.hit([-w + (2 * w * i) / 6, low + ((high - low) * j) / 6, 0.2], [0, 0, 1]);
        expect(hit, `${back} lod ${lod} at ${hit?.p}`).toBeNull();
      }
    }
  });
  it('marks bodywork and tyres and records the finish', async () => {
    const b = generateParts(spec, 1);
    layoutDetail(b.recs);
    expect(b.recs[0].detail).toBe(BODY_FLAG);
    expect(b.recs.some((r) => r.detail === TYRE_FLAG)).toBe(true);
    const d = packParts(b, { ao: false, finish: 'work', lids: [[0.5, 0.9, 0.2, 0.25]] }).detail;
    expect(d[0]).toBe(2);
    expect(d[3]).toBeGreaterThan(0.4);
    expect([d[11], d[15]]).toEqual([0, 0.25]);
    const k = await assembleKart(spec, env, { ...opts, minLod: 1 });
    const m = k.object.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.SkinnedMesh;
    expect(m.skeleton.bones[DETAIL_BONE].name).toBe('detail');
    k.dispose!();
  });
  it('samples the full-detail shaders on low-detail geometry', async () => {
    const k = await defineKart({ ...spec, id: 'test-sample' }).sample!(env, { ...opts, hero: true });
    const m = k.object.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.SkinnedMesh;
    const extra = m.userData.prewarmMaterials as THREE.Material[];
    expect((m.material as THREE.Material).name).toBe('kart-mid');
    expect(heroStats('test-sample')).toBeUndefined();
    const hero = extra.find((x) => x.name === 'kart-hero')!;
    expect(extra.map((x) => x.name)).toEqual(['kart-glass', 'kart-hi', 'kart-hero']);
    expect(hero.customProgramCacheKey()).toBe(kartMaterial('hero').customProgramCacheKey());
    k.dispose!();
  });
  it('gives the focused kart finer geometry and richer shading on high tiers only', async () => {
    const mesh = (k: { object: THREE.Object3D }) => k.object.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.SkinnedMesh;
    const mat = (k: { object: THREE.Object3D }) => (mesh(k).material as THREE.Material).name;
    const mid = await assembleKart(spec, { ...env, quality: QUALITY_PRESETS.medium }, { ...opts, hero: true });
    expect(mat(mid)).toBe('kart-hi');
    expect(heroStats(spec.id)).toBeUndefined();
    const hero = await assembleKart(spec, env, { ...opts, hero: true });
    expect(mat(hero)).toBe('kart-hero');
    expect(heroStats(spec.id)!.triangles).toBeGreaterThan(kartStats(spec.id)![0]!.triangles);
    hero.setLod(1);
    expect(hero.object.children.filter((c) => (c as THREE.Mesh).isMesh && c.visible).length).toBeGreaterThan(0);
    mid.dispose!(); hero.dispose!();
  });
  it('shares geometry and materials and animates', async () => {
    const a = await assembleKart(spec, env, opts), b = await assembleKart(spec, env, { ...opts, number: 12 });
    const meshes = (o: THREE.Object3D) => o.children.filter((c) => (c as THREE.Mesh).isMesh && c.visible) as THREE.SkinnedMesh[];
    expect(meshes(a.object)[0].material).toBe(meshes(b.object)[0].material);
    expect(meshes(a.object)[0].geometry).toBe(meshes(b.object)[0].geometry);
    const s = { ...neutralState(), heave: 0.03, glide: 0.6, water: 0.5, steer: 1, wheelTurn: 0.85, speed: 20 };
    const sk = meshes(a.object)[0].skeleton; sk.computeBoneTexture();
    a.update!(1 / 60, s);
    expect(sk.boneMatrices![16 + 13]).toBeCloseTo(0.03);
    expect(new THREE.Vector3().applyMatrix4(a.seat!.matrix).y).toBeCloseTo(0.03);
    expect(Array.from(meshes(a.object)[0].skeleton.boneMatrices!).every(Number.isFinite)).toBe(true);
    a.update!(1 / 60, { ...s, glide: 0, water: 1 });
    const fin = sk.bones.find((x) => x.name === 'finFR')!.matrixWorld;
    expect(Array.from(sk.boneMatrices!).every(Number.isFinite)).toBe(true);
    expect(new THREE.Vector3(1, 0, 0).transformDirection(fin).y).toBeCloseTo(0);
    a.setLod(2);
    expect(meshes(a.object).length).toBe(1);
    expect(kartStats(spec.id)![2]!.draws).toBe(1);
    a.dispose!();
  });
});
