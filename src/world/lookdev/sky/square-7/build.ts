import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import type { BuildingIndex } from '../../../buildings/api';
import { distToRing } from '../../../buildings/core/geom';
import { HERO_MATS, HERO_ROOMS } from '../../../buildings/hero/api';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { roomsMode } from '../../../buildings/rooms/load';
import { atlasTexture } from './atlas';
import { FRAG_FOG_POST, FRAG_FOG_PRE, FRAG_LIGHT, FRAG_MAIN, FRAG_OUT, FRAG_PARS, FRAG_PHYS, ROOMS, SCANS, VERT_MAIN, VERT_PARS } from './glsl';
import { buildSite, onEastWing } from './mall';
import type { Mesh } from './mesh';
import { BOUNDS, FLAG, LOD_AT, LOOK, MALL_ID, PLANT_ID, SHAPE, SYSTEM, type Look, type Shape } from './plan';
import { EAST } from './site';

function geometry(m: Mesh) {
  const g = new THREE.BufferGeometry();
  const at = (n: string, a: number[], s: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
  at('position', m.pos, 3); at('normal', m.nrm, 3); at('qUv', m.uv, 2); at('qK', m.kind, 4); at('qC', m.col, 4); at('qL', m.lit, 4);
  g.setIndex(m.idx); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** Drop the triangles of the landed roof overlay that lie on the east wing. Returns an undo. */
function cutOverlay(root: THREE.Object3D) {
  const undo: (() => void)[] = [];
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!(o as THREE.Mesh).isMesh || !g?.index) return;
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements, P = g.attributes.position, I = g.index.array, keep: number[] = [];
    const ox = e[12], oz = e[14];
    for (let i = 0; i < I.length; i += 3) {
      const x = (P.getX(I[i]) + P.getX(I[i + 1]) + P.getX(I[i + 2])) / 3 + ox, z = (P.getZ(I[i]) + P.getZ(I[i + 1]) + P.getZ(I[i + 2])) / 3 + oz;
      if (onEastWing(x, z) || (x > 600 && z > -863 && distToRing(x, z, EAST.ring) < 0.6)) continue;
      keep.push(I[i], I[i + 1], I[i + 2]);
    }
    if (keep.length === I.length) return;
    const old = g.index;
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(keep), 1));
    undo.push(() => g.setIndex(old));
  });
  return () => undo.forEach((u) => u());
}

export async function build(ctx: WorldContext) {
  const index = ctx.services.get('buildings') as BuildingIndex | undefined;
  const a = index?.getBuilding(MALL_ID), b = index?.getBuilding(PLANT_ID);
  if (!index || !a || !b || a.excluded || b.excluded) return null;
  const gy = a.groundY, level = ctx.quality.level;
  const tex = await loadHeroTextures(ctx.renderer, level);
  const atlas = atlasTexture(), noise = noiseTexture();
  const v4 = () => ({ value: new THREE.Vector4() });
  const scan = SCANS.map((n) => { const i = HERO_MATS.indexOf(n) * 12, M = tex.mats; return new THREE.Vector4(1 / (0.2126 * M[i] + 0.7152 * M[i + 1] + 0.0722 * M[i + 2]), 1 / M[i + 3], M[i + 7], 0); });
  const set = (o: number) => ROOMS.map((n) => { const i = HERO_ROOMS.indexOf(n) * 8 + o, S = tex.sets; return new THREE.Vector4(S[i], S[i + 1], S[i + 2], S[i + 3]); });
  const U = {
    qAtlas: { value: atlas }, qNoise: { value: noise }, qAlb: { value: tex.albedo }, qRooms: { value: tex.rooms },
    qU0: v4(), qU1: v4(), qU2: v4(), qU3: v4(), qU4: v4(), qU5: v4(), qU6: v4(), qU7: { value: new THREE.Vector4(gy, 1 / tex.roomBack - 1, roomsMode(tex.manifest?.rooms), 0) },
    qScan: { value: scan }, qSet: { value: set(0) }, qAvg: { value: set(4) },
  };
  const apply = (o: Partial<Look>) => {
    const t = { ...LOOK, ...o };
    U.qU0.value.set(t.amb, t.truss, t.trussReach, t.authored); U.qU1.value.set(t.shop, t.ribbon, t.lobby, t.park);
    U.qU2.value.set(t.sign, t.lamp, t.accent, t.fixture); U.qU3.value.set(t.scene, t.knee, t.sat, t.meshGlow);
    U.qU4.value.set(t.day, t.glass, t.lift, t.see); U.qU5.value.set(t.mall, t.east, t.plant, t.warm);
    U.qU6.value.set(t.wash, t.grain, t.slat, t.haze);
  };
  apply({});

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  mat.name = SYSTEM; mat.userData.pbr = 'own';
  extendMaterial(mat, {
    id: 'sky-square-7-1', order: -10, uniforms: U,
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
      let f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', FRAG_PARS, 'before');
      f = inject(f, 'emissivemap_fragment', FRAG_MAIN);
      f = inject(f, 'lights_physical_fragment', FRAG_PHYS);
      f = inject(f, 'aomap_fragment', FRAG_LIGHT);
      f = inject(f, 'opaque_fragment', FRAG_OUT, 'before');
      if (f.includes('#include <fog_fragment>')) f = inject(inject(f, 'fog_fragment', FRAG_FOG_PRE, 'before'), 'fog_fragment', FRAG_FOG_POST);
      s.fragmentShader = f;
    },
  });

  let shape: Shape = { ...SHAPE };
  let geos: (THREE.BufferGeometry | null)[] = [null, null, null];
  const geo = (l: number) => (geos[l] ??= geometry(buildSite(l, gy, shape)));
  const mesh = new THREE.Mesh(geo(2), mat);
  mesh.name = SYSTEM; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
  mesh.userData.noMerge = true; mesh.userData.surface = true; mesh.userData.perfLayer = 'buildings';
  const root = new THREE.Group(); root.name = 'square-7'; root.matrixAutoUpdate = false; root.add(mesh);

  const q = ctx.params.raw.get(`${FLAG}.lod`);
  let fixed = q === null ? -1 : Math.min(2, Math.max(0, Number(q) || 0)), lod = -1, off = false;
  let restore: (() => void) | null = null, wait = 0, tries = 60;
  const reach = Math.max(1, ctx.quality.distanceScale || 1);
  const ids = [MALL_ID, PLANT_ID];
  const update = (p: THREE.Vector3) => {
    if (!restore && !off && tries > 0 && wait-- <= 0) {
      wait = 30; tries--;
      const o = ctx.cityRoot.getObjectByName('lookdev-sky:marinactr-b');
      if (o) restore = cutOverlay(o);
    }
    const d = Math.hypot(Math.max(BOUNDS[0] - p.x, 0, p.x - BOUNDS[2]), Math.max(BOUNDS[1] - p.z, 0, p.z - BOUNDS[3])) / reach;
    let l = d < LOD_AT[0] ? 0 : d < LOD_AT[1] ? 1 : d < LOD_AT[2] ? 2 : 3;
    if (lod >= 0 && lod < 3 && l !== lod && l < 3 && Math.abs(d - LOD_AT[Math.min(l, lod)]) < 15) l = lod;
    if (level < 1) l = Math.max(l, 1);
    if (fixed >= 0) l = fixed;
    if (l === lod) return;
    lod = l; mesh.visible = l < 3;
    if (l < 3) { mesh.geometry = geo(l); mesh.castShadow = l === 0 && !!ctx.quality.shadows; }
  };
  update(ctx.camera.position);
  ctx.cityRoot.add(root);
  for (const id of ids) index.setBuildingOverride(id, { hideVisual: true });

  // Look controls for capture runs.
  root.userData.tune = async (o: (Partial<Look> & { shape?: Partial<Shape>; lod?: number }) | 'off') => {
    const want = o === 'off';
    if (want !== off) {
      off = want; root.visible = !off;
      for (const id of ids) index.setBuildingOverride(id, off ? null : { hideVisual: true });
      if (off) { restore?.(); restore = null; } else { wait = 0; tries = 60; }
      await (ctx.services.get('buildingsRuntime') as { settle?: () => Promise<void> } | undefined)?.settle?.();
    }
    if (o === 'off') return;
    apply(o);
    const next = { ...SHAPE, ...o.shape };
    if (JSON.stringify(next) !== JSON.stringify(shape)) { shape = next; geos.forEach((g) => g?.dispose()); geos = [null, null, null]; lod = -1; }
    fixed = o.lod ?? -1; update(ctx.camera.position);
  };
  root.userData.stats = () => ({ lod, tris: [0, 1, 2].map((l) => geo(l).index!.count / 3), draws: 1 });

  return {
    update,
    dispose() {
      restore?.();
      for (const id of ids) index.setBuildingOverride(id, null);
      root.removeFromParent(); geos.forEach((g) => g?.dispose()); mat.dispose(); atlas.dispose(); noise.dispose(); tex.dispose();
    },
  };
}
