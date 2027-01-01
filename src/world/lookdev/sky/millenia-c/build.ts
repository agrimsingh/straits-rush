import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { env, extendMaterial, inject } from '../../../../render/lighting/shared';
import { HERO_MATS, HERO_ROOMS } from '../../../buildings/hero/api';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { CELLS_H, CELLS_W, cellTable, CENTENNIAL_ID, LOOK, MILLENIA_ID } from './fit';
import type { Look } from './fit';
import { STRENGTH } from './night';
import { FRAG_AO, FRAG_MAIN, FRAG_PARS, FRAG_PHYS, VERT_MAIN, VERT_PARS } from './glsl';
import type { Mesh } from './mesh';
import { buildTowers, ORIGIN } from './towers';

/** Distances at which LOD1 and LOD2 take over. */
export const LOD_AT = [320, 760];

function geometry(m: Mesh) {
  const g = new THREE.BufferGeometry();
  const at = (n: string, a: number[], s: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
  at('position', m.pos, 3); at('normal', m.nrm, 3); at('mUv', m.uv, 2); at('mKind', m.kind, 4); at('mCol', m.col, 4); at('mLit', m.lit, 4);
  g.setIndex(m.idx); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export async function build(ctx: WorldContext) {
  const index = ctx.services.get('buildings'), rt = ctx.services.get('buildingsRuntime');
  const a = index?.getBuilding(MILLENIA_ID), b = index?.getBuilding(CENTENNIAL_ID);
  if (!index || !rt || !a || !b || a.excluded) return null;
  const level = ctx.quality.level;
  const tex = await loadHeroTextures(ctx.renderer, level);

  const cells = new THREE.DataTexture(cellTable(), CELLS_W, CELLS_H);
  cells.magFilter = THREE.LinearFilter; cells.minFilter = THREE.LinearMipmapLinearFilter; cells.generateMipmaps = true; cells.needsUpdate = true;
  const noise = noiseTexture();
  const r = HERO_ROOMS.indexOf('office') * 8, s = HERO_MATS.indexOf('limestone') * 12;
  const S = tex.sets, Mt = tex.mats;
  const u = {
    mCells: { value: cells }, mNoise: { value: noise }, mRooms: { value: tex.rooms }, mAlb: { value: tex.albedo },
    bEnv: rt.mats.env, bSun: rt.mats.sun,
    mL0: { value: new THREE.Vector4() }, mL1: { value: new THREE.Vector4() }, mL2: { value: new THREE.Vector4() }, mL3: { value: new THREE.Vector4(STRENGTH, 0, 0, 0) },
    mRoom: { value: new THREE.Vector4(S[r], S[r + 1], S[r + 2], S[r + 3]) },
    mRoomAvg: { value: new THREE.Vector4(S[r + 4], S[r + 5], S[r + 6], S[r + 7]) },
    mScan: { value: new THREE.Vector4(0.2126 * Mt[s] + 0.7152 * Mt[s + 1] + 0.0722 * Mt[s + 2], 0, Mt[s + 7], Mt[s + 3]) },
  };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  mat.name = 'lookdev-millenia-c'; mat.userData.pbr = 'own'; mat.shadowSide = THREE.FrontSide;
  extendMaterial(mat, {
    id: 'lookdev-millenia-c-1', order: -10, uniforms: u,
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
      let f = inject(sh.fragmentShader, 'clipping_planes_pars_fragment', FRAG_PARS, 'before');
      f = inject(f, 'emissivemap_fragment', FRAG_MAIN);
      f = inject(f, 'lights_physical_fragment', FRAG_PHYS);
      sh.fragmentShader = inject(f, 'aomap_fragment', FRAG_AO);
    },
  });
  ctx.materials.extend?.(mat, { wettable: 1, kind: 'buildings' });

  const geos: (THREE.BufferGeometry | null)[] = [null, null, null];
  const geo = (l: number) => (geos[l] ??= geometry(buildTowers(l, a.groundY, b.groundY)));
  const mesh = new THREE.Mesh(geo(2), mat);
  mesh.name = 'lookdev-millenia-c'; mesh.position.set(ORIGIN[0], 0, ORIGIN[1]);
  mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.receiveShadow = true;
  mesh.userData.surface = true; mesh.userData.perfLayer = 'lookdev';

  const look: Look = { ...LOOK };
  const fixed = ctx.params.raw.get('sky.millenia-c.lod');
  const stats = { lod: 2, tris: 0, draws: 1 };
  const apply = () => {
    u.mL0.value.set(look.wash, look.window, look.crown, look.lamp);
    u.mL1.value.set(1 / Math.max(0.2, env.baseExposure), look.day, look.glass, look.relief);
    u.mL2.value.set(look.accent, 1 / tex.roomBack - 1, look.centWash / 0.45, look.proxy);
  };
  const update = (x: number, z: number) => {
    apply();
    const d = Math.hypot(x - ORIGIN[0], z - ORIGIN[1]);
    let l = d < LOD_AT[0] ? 0 : d < LOD_AT[1] ? 1 : 2;
    if (level < 1) l = Math.max(1, l);
    if (fixed !== null) l = Math.min(2, Math.max(0, Number(fixed) || 0));
    mesh.geometry = geo(l);
    mesh.castShadow = l === 0 && ctx.quality.shadows;
    stats.lod = l; stats.tris = mesh.geometry.index!.count / 3;
  };
  update(ctx.camera.position.x, ctx.camera.position.z);
  ctx.cityRoot.add(mesh);
  for (const id of [MILLENIA_ID, CENTENNIAL_ID]) index.setBuildingOverride(id, { hideVisual: true });
  const api = {
    look, stats, mesh, update, apply,
    tris: () => [0, 1, 2].map((l) => geo(l).index!.count / 3),
    dispose() {
      for (const id of [MILLENIA_ID, CENTENNIAL_ID]) index.setBuildingOverride(id, null);
      mesh.removeFromParent(); geos.forEach((g) => g?.dispose()); mat.dispose(); cells.dispose(); noise.dispose(); tex.dispose();
    },
  };
  return api;
}
