import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { addLights, extendMaterial } from '../../../../render/lighting/shared';
import { HERO_MATS, HERO_ROOMS } from '../../../buildings/hero/api';
import { buildHero, fingerprint } from '../../../buildings/hero/share';
import { loadHeroTextures } from '../../../buildings/hero/textures';
import { addClearance } from '../../../vegetation/core/api';
import { buildAtlas } from './atlas';
import { FRAG_AO, FRAG_MAIN, FRAG_PARS, FRAG_PHYS, ROOMS, VERT_MAIN, VERT_PARS } from './glsl';
import { ORIGIN, SCANS, toWorld } from './mesh';
import { buildModel } from './model';
import { BUILDINGS, CLEAR, DEFAULT_LOOK, LOT, LOOKS, MASTS } from './plan';
import type { Look } from './plan';

/** Metres from the site at which LOD0 and LOD1 end, and beyond which nothing is drawn. */
export const LOD_DIST = [260, 700, 2400];
const OWNER = 'lookdev-sky-pits-6';

export interface Pits {
  stats: { lod: number[]; draws: number; shown: number; look: string };
  root: THREE.Group;
  update(p: THREE.Vector3): void;
  /** Show or hide the rebuild together with everything it replaces. */
  show(on: boolean): void;
  dispose(): void;
}

export async function buildPits(ctx: WorldContext, name = DEFAULT_LOOK, extra: Partial<Look> & { lod?: number } = {}): Promise<Pits | null> {
  const blds = ctx.services.get('buildings'), rt = ctx.services.get('buildingsRuntime');
  const info = blds?.getBuilding(BUILDINGS[0]);
  if (!blds || !rt?.mats || !info || info.excluded) return null;
  const look: Look = { ...(LOOKS[name] ?? LOOKS[DEFAULT_LOOK]), ...extra };
  const tex = await loadHeroTextures(ctx.renderer, ctx.quality.level);
  const atlas = buildAtlas();

  const rooms = ROOMS.flatMap((r) => [0, 4].map((o) => new THREE.Vector4().fromArray(tex.sets, HERO_ROOMS.indexOf(r) * 8 + o)));
  const scans = SCANS.map((s) => {
    const i = HERO_MATS.indexOf(s) * 12, M = tex.mats;
    return new THREE.Vector4(1 / Math.max(0.02, 0.2126 * M[i] + 0.7152 * M[i + 1] + 0.0722 * M[i + 2]), M[i + 7], 1 / Math.max(0.5, M[i + 3]), 0);
  });
  const L = [
    new THREE.Vector4(look.gain, look.garage, look.suite, look.flood),
    new THREE.Vector4(look.tent, look.fill, look.open, look.knee),
    new THREE.Vector4(1 / tex.roomBack - 1, 0, 0, 0),
  ];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  mat.name = 'pits-6'; mat.userData.pbr = 'own';
  extendMaterial(mat, {
    id: 'pits-6-' + fingerprint(VERT_MAIN + FRAG_PARS + FRAG_MAIN + FRAG_AO), order: -10,
    uniforms: { hNoise: { value: atlas.tex }, pWordW: { value: atlas.widths }, hRooms: { value: tex.rooms }, hAlb: { value: tex.albedo }, bEnv: rt.mats.env, bSun: rt.mats.sun, pRoom: { value: rooms }, pScan: { value: scans }, pL: { value: L } },
    apply: buildHero({ vertPars: VERT_PARS, vertMain: VERT_MAIN, pars: FRAG_PARS, main: FRAG_MAIN, phys: FRAG_PHYS, ao: FRAG_AO }),
  });
  ctx.materials.extend?.(mat, { wettable: 1, kind: 'buildings' });

  const root = new THREE.Group(); root.name = 'lookdev:pits-6'; root.userData.perfLayer = 'buildings';
  root.position.set(ORIGIN[0], info.groundY, ORIGIN[1]);
  const geos: THREE.BufferGeometry[] = [];
  const stats = { lod: [0, 0, 0], draws: 1, shown: -1, look: name };
  const geo = (l: number) => {
    if (geos[l]) return geos[l];
    const s = buildModel(l, look.units > 0), g = new THREE.BufferGeometry();
    const at = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    at('position', s.pos, 3); at('normal', s.nrm, 3); at('pUv', s.uv, 2); at('pA', s.a, 4); at('pB', s.b, 4); at('pC', s.c, 4);
    g.setIndex(s.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    stats.lod[l] = s.tris;
    return (geos[l] = g);
  };
  const mesh = new THREE.Mesh(geo(2), mat);
  mesh.name = 'pits-6'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
  geo(1);
  root.add(mesh);
  ctx.cityRoot.add(root);

  const ids = BUILDINGS.filter((id) => { const b = blds.getBuilding(id); return b && !b.excluded; });
  const rings = (look.units > 0 ? [CLEAR, LOT] : [CLEAR]).map((r) => r.map(([u, v]) => toWorld(u, v)));
  let undo: (() => void)[] | null = null;
  const show = (on: boolean) => {
    root.visible = on;
    if (on === !!undo) return;
    if (!on) { for (const f of undo!) f(); undo = null; return; }
    for (const id of ids) blds.setBuildingOverride(id, { hideVisual: true });
    const clear = rings.map((ring) => {
      ctx.exclusions.addMask(OWNER, { ring, appliesTo: ['props', 'clearProps'] });
      return addClearance({ polygon: ring, affects: 'all', margin: 1 });
    });
    // The same masts light the trees and ground around the compound.
    const off = addLights(MASTS.map(([u, v, h]) => {
      const [x, z] = toWorld(u, v);
      return { position: { x, y: info.groundY + h, z }, color: 0xfff8f0, intensity: 160, range: 40, preset: 'flood' as const, mode: 'night' as const, direction: { x: 0, y: -1, z: 0 }, cone: 1.3, ownerBaked: true, halo: 0.5 };
    }));
    undo = [() => { for (const id of ids) blds.setBuildingOverride(id, null); }, () => clear.forEach((c) => c.remove()), () => ctx.exclusions.removeOwner(OWNER), off];
  };
  show(true);

  const low = ctx.quality.level < 1, reach = ctx.quality.distanceScale || 1;
  const [ax, az] = toWorld(20, 40), [bx, bz] = toWorld(310, 40);
  const update = (p: THREE.Vector3) => {
    const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.max(0, Math.hypot(p.x - ax - dx * t, p.z - az - dz * t) - 40);
    mesh.visible = d < LOD_DIST[2] * Math.max(1, reach);
    let l = extra.lod ?? (d < LOD_DIST[0] * reach ? 0 : d < LOD_DIST[1] * reach ? 1 : 2);
    if (low && l === 0) l = 1;
    if (l === stats.shown) return;
    stats.shown = l; mesh.geometry = geo(l);
    mesh.castShadow = l === 0 && !!ctx.quality.shadows;
  };
  update(ctx.camera.position);
  return {
    stats, root, update, show,
    dispose() {
      show(false);
      root.removeFromParent();
      for (const g of geos) g?.dispose();
      mat.dispose(); atlas.tex.dispose(); tex.dispose();
    },
  };
}
