import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { extendMaterial } from '../../../../render/lighting/shared/shader';
import { tableData } from '../../../buildings/hero/batch';
import { TABLE_W } from '../../../buildings/hero/format';
import { PLAIN_SRC, buildHero, extendHero, plainFamily, plainId } from '../../../buildings/hero/share';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { perTower } from '../../../buildings/night/pertower/look';
import '../../../buildings/buildings.system';
import { TUNES } from './fit';
import type { Tune } from './fit';
import { GROUPS, ORIGIN, model } from './model';

export interface Built { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

/** Distances in metres at which a group leaves LOD0, LOD1 and view. */
const REACH = [160, 900, 2400];

export async function build(ctx: WorldContext, v: string, over: Partial<Tune> = {}): Promise<Built | null> {
  const index = ctx.services.get('buildings'), rt = ctx.services.get('buildingsRuntime');
  if (!index || !rt) return null;
  const groups = GROUPS.filter((g) => g.ids.every((id) => { const b = index.getBuilding(id); return b && !b.excluded; }));
  if (!groups.length) return null;
  const tune = { ...(TUNES[v] ?? TUNES['1']), ...over };
  const tex = await loadHeroTextures(ctx.renderer, ctx.quality.level);
  const { m, spans, tris } = model(tune, groups);

  const td = tableData(Float32Array.from(m.t.data));
  const table = new THREE.DataTexture(td, TABLE_W, td.length / (TABLE_W * 4), THREE.RGBAFormat, THREE.FloatType); table.needsUpdate = true;
  const noise = noiseTexture();
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); blank.needsUpdate = true;
  const uniforms = { hAlb: { value: tex.albedo }, hNrm: { value: tex.normal }, hOrm: { value: tex.orm }, hRooms: { value: tex.rooms }, hNoise: { value: noise },
    hEnv: rt.mats.env, bSun: rt.mats.sun, hMat: { value: tex.mats }, hSet: { value: tex.sets },
    hTable: { value: table }, hRelief: { value: blank }, hBld: { value: new THREE.Vector4(0, 0, 2, 1 / tex.roomBack - 1) } };

  // The shared hero program, so the cluster adds no shader of its own.
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  mat.name = 'hero-uber'; mat.userData.pbr = 'own'; mat.shadowSide = THREE.FrontSide;
  const limit = extendHero(mat, { id: plainId(false), family: plainFamily(), uniforms, idle: ['hRelief'], own: buildHero(PLAIN_SRC) });
  ctx.materials.extend?.(mat, { wettable: 1, kind: 'buildings' });
  perTower(mat);
  // Keep the same program while the fitted windows replace the generic night overlay.
  if (mat.customProgramCacheKey().includes('|bn-pertower')) {
    const probe = new THREE.MeshStandardMaterial(); perTower(probe);
    const off = { value: new THREE.Vector4(0, 1, 1, 1) };
    extendMaterial(mat, { id: 'bn-pertower', order: 60, apply: (s, r) => { probe.onBeforeCompile(s, r); s.uniforms.ptOn = off; } });
  }
  limit();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.pos), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(m.nrm), 4, true));
  geo.setAttribute('hUv', new THREE.BufferAttribute(Float32Array.from(m.uv), 2));
  geo.setAttribute('hLight', new THREE.BufferAttribute(Uint8Array.from(m.light), 4, true));
  geo.setAttribute('hMisc', new THREE.BufferAttribute(Uint16Array.from(m.misc), 4, false));
  const all = Uint32Array.from(m.idx), live = new THREE.BufferAttribute(new Uint32Array(tris[0] * 3), 1);
  live.setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(live);
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'lookdev-sky-quay-c'; mesh.position.fromArray(ORIGIN); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true; mesh.castShadow = false; mesh.userData.surface = true;

  const shown = groups.map(() => -1), eye = new THREE.Vector3(), k = ctx.quality.distanceScale || 1, first = ctx.quality.level < 1 ? 1 : 0;
  const stats: Record<string, unknown> = { tris, draws: 1, slots: m.t.data.length / 24, shown, program: mat.customProgramCacheKey() };
  const api = {
    stats, mesh, force: -1,
    update(cam: THREE.Camera) {
      cam.getWorldPosition(eye);
      let dirty = false;
      groups.forEach((g, i) => {
        const d = Math.max(0, Math.hypot(eye.x - g.at[0], eye.z - g.at[1]) - g.r) / k, was = shown[i];
        const lim = (l: number) => REACH[l] * (was > l ? 0.92 : 1);
        const l = api.force >= 0 ? api.force : Math.max(first, d < lim(0) ? 0 : d < lim(1) ? 1 : d < lim(2) ? 2 : 3);
        if (l !== was) { shown[i] = l; dirty = true; }
      });
      if (!dirty) return;
      let n = 0;
      shown.forEach((l, i) => { if (l > 2) return; const s = spans[i][l]; (live.array as Uint32Array).set(all.subarray(s.start, s.start + s.count), n); n += s.count; });
      if (n) { live.clearUpdateRanges(); live.addUpdateRange(0, n); live.needsUpdate = true; }
      geo.setDrawRange(0, n);
      stats.live = n / 3;
    },
    dispose() {
      mesh.removeFromParent();
      for (const g of groups) for (const id of g.ids) index.setBuildingOverride(id, null);
      geo.dispose(); mat.dispose(); table.dispose(); noise.dispose(); blank.dispose(); tex.dispose();
    },
  };
  api.update(ctx.camera);
  ctx.cityRoot.add(mesh);
  for (const g of groups) for (const id of g.ids) index.setBuildingOverride(id, { hideVisual: true });
  return api;
}
