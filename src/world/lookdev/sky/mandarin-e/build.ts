import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { extendMaterial, inject, type RenderSystem } from '../../../../render/lighting/shared';
import type { BuildingIndex } from '../../../buildings/api';
import { FRAG_FOG_POST, FRAG_FOG_PRE, FRAG_LIGHT, FRAG_MAIN, FRAG_OUT, FRAG_PARS, FRAG_PHYS, VERT_MAIN, VERT_PARS } from './glsl';
import { buildHotel, type Mesh, type Part } from './mesh';
import { BUILDING, LOD_AT, SLAB, SYSTEM, roomCells } from './plan';
import { atlasTexture, fillRooms } from './textures';

export const TUNE = {
  glass: 0.75, see: 0.8, depth: 0.5, lift: 0.22,
  reveal: 0.3, white: 1, letters: 0.6, glassSun: 0.4,
  rooms: 1.1, frame: 0.17, sign: 1.2, warm: 0.78,
  sides: 0.22, spill: 0.012, scene: 0.3, sat: 0.9,
  halo: 0.03, haze: 0.6, extra: 0.52,
  dark: 0.008, green: 1.3, stair: 0.6,
  farFrame: 1.7, farRooms: 1.65, grow: -0.02, shade: 1.35,
  foot: 0.95, dayGrow: 0.05, pier: 0.7, pierFade: 0.3,
  footN: 0.68, inset: 0.165, shift: 0.08, transom: 0.2,
  sheer: 0.45, vary: 0.35, detail: 1.0, glyph: 1.3,
  loggia: 0.7, ledge: 0.9, pierN: 0.7, greenDay: 1.0,
  stairE: 0.75, knee: 1.4, crown: 0.72, greenSun: 0.5,
  // by day only
  neutral: 0.15, recess: 1.2, soffit: 0.7, jamb: 0.5,
  crisp: 0.3, pane: 0.6, brow: 0.6, skyGrey: 0.15,
  glassDay: 0.56, seeDay: 0.45, bayShade: 0.9, roomsDay: 1.0,
};
export type Tune = typeof TUNE;
export const VARIANTS: Record<string, Partial<Tune>> = { '1': {} };

function geometry(m: Mesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nrm, 3));
  g.setAttribute('mUv', new THREE.Float32BufferAttribute(m.uv, 2));
  g.setAttribute('mK', new THREE.Float32BufferAttribute(m.kind, 4));
  g.setAttribute('mC', new THREE.Float32BufferAttribute(m.col, 4));
  g.setIndex(m.idx); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export interface Live { update(): void; dispose(): void }

export function build(ctx: WorldContext, idx: BuildingIndex, variant: string): Live | null {
  const b = idx.getBuilding(BUILDING);
  if (!b || b.excluded || !b.parts.some((p) => p.id === SLAB)) return null;
  const parts = b.parts as Part[], gy = b.groundY;
  const geos = [0, 1, 2].map((l) => geometry(buildHotel(parts, gy, l)));
  let extra = TUNE.extra;
  const atlas = atlasTexture(roomCells(extra));
  const v4 = () => ({ value: new THREE.Vector4() });
  const U = { mAtlas: { value: atlas as THREE.Texture }, mDay: v4(), mDay2: v4(), mNight: v4(), mNight2: v4(), mMisc: v4(), mMisc2: v4(), mFar: v4(), mG1: v4(), mG2: v4(), mG3: v4(), mG4: v4(), mG5: v4(), mG6: v4(), mG7: v4(), mG8: v4() };
  const tune = (o: Partial<Tune>) => {
    const t = { ...TUNE, ...o };
    U.mDay.value.set(t.glass, t.see, t.depth, t.lift); U.mDay2.value.set(t.reveal, t.white, t.letters, t.glassSun);
    U.mNight.value.set(t.rooms, t.frame, t.sign, t.warm); U.mNight2.value.set(t.sides, t.spill, t.scene, t.sat);
    U.mMisc.value.set(gy, 0, t.halo, t.haze); U.mMisc2.value.set(0, t.dark, t.green, t.stair); U.mFar.value.set(t.farFrame, t.farRooms, t.grow, t.shade);
    U.mG1.value.set(t.foot, t.dayGrow, t.pier, t.pierFade); U.mG2.value.set(t.footN, t.inset, t.shift, t.transom);
    U.mG3.value.set(t.sheer, t.vary, t.detail, t.glyph); U.mG4.value.set(t.loggia, t.ledge, t.pierN, t.greenDay);
    U.mG5.value.set(t.stairE, t.knee, t.crown, t.greenSun);
    U.mG6.value.set(t.neutral, t.recess, t.soffit, t.jamb); U.mG7.value.set(t.crisp, t.pane, t.brow, t.skyGrey);
    U.mG8.value.set(1 - t.glassDay, 1 - t.seeDay, t.bayShade, t.roomsDay);
    if (t.extra !== extra) { extra = t.extra; fillRooms(atlas, roomCells(extra)); }
  };
  tune(VARIANTS[variant] ?? {});

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  mat.name = SYSTEM; mat.userData.pbr = 'own';
  extendMaterial(mat, {
    id: 'sky-mandarin-e-1', order: -10, uniforms: U,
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
  const mesh = new THREE.Mesh(geos[1], mat);
  mesh.name = SYSTEM; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
  mesh.userData.noMerge = true; mesh.userData.surface = true; mesh.userData.perfLayer = 'buildings';
  const [cx, cz] = b.centroid, reach = ctx.quality.distanceScale || 1, low = ctx.quality.level < 1;
  let lod = -1, fixed = -1;
  const pick = (p: THREE.Vector3) => {
    const d = Math.max(0, Math.hypot(p.x - cx, p.y - gy - 40, p.z - cz) - 40) / reach;
    let l = d < LOD_AT[0] ? 0 : d < LOD_AT[1] ? 1 : 2;
    if (lod >= 0 && l !== lod && Math.abs(d - LOD_AT[Math.min(l, lod)]) < 15) l = lod;
    if (low) l = Math.max(l, 1);
    if (fixed >= 0) l = fixed;
    if (l === lod) return;
    lod = l; mesh.geometry = geos[l]; mesh.castShadow = l === 0 && !!ctx.quality.shadows;
  };
  pick(ctx.camera.position);
  ctx.cityRoot.add(mesh);
  idx.setBuildingOverride(BUILDING, { hideVisual: true });

  const pipe = ctx.services.get<{ pipeline?: { systems: RenderSystem[] } }>('render')?.pipeline;
  const sys: RenderSystem = { name: SYSTEM, init() {}, update() {}, preRender(c) { pick(c.camera.position); } };
  pipe?.systems.push(sys);

  const win = window as unknown as Record<string, unknown>;
  win.__mandarinE = { mesh, tune, stats: { tris: geos.map((g) => g.index!.count / 3), draws: 1 }, lod: (l: number) => { fixed = l; pick(ctx.camera.position); }, get current() { return lod; } };
  return {
    update() { if (!pipe) pick(ctx.camera.position); },
    dispose() {
      delete win.__mandarinE;
      if (pipe) { const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1); }
      mesh.removeFromParent(); idx.setBuildingOverride(BUILDING, null);
      for (const g of geos) g.dispose();
      mat.dispose();
      atlas.dispose();
    },
  };
}
