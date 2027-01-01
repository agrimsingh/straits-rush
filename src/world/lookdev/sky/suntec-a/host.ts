// Puts the modelled towers in place of the kit buildings and switches between three levels of detail.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { BuildingIndex } from '../../../buildings/api';
import { LOOK, makeMaterial, type Look } from './material';
import { buildTowers } from './model';
import { planOf, TOWERS } from './plan';
import type { Occupancy } from './spec';

const CENTRE = new THREE.Vector3(670, 90, -1340);
/** Metres from the middle of the cluster at which LOD1 and LOD2 take over, and beyond which nothing is drawn. */
const SWITCH = [350, 950], HIDE = 2600;

export interface Host {
  ctx: WorldContext; mesh: THREE.Mesh; tris: number[];
  update(): void; show(on: boolean): void; force(l: number | null): void;
  tune(o: Partial<Look>): Look; fill(o: Partial<Occupancy>): void; dispose(): void;
}

export function install(ctx: WorldContext, index: BuildingIndex): Host | null {
  const plans = TOWERS.map((id) => index.getBuilding(id)).flatMap((b) => (b && !b.excluded ? [planOf(b)] : []));
  if (!plans.length) return null;
  const shells = [0, 1, 2].map((l) => buildTowers(plans, l));
  const geos = shells.map((s) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.nrm, 3));
    g.setAttribute('sUv', new THREE.BufferAttribute(s.uv, 2)); g.setAttribute('sFace', new THREE.BufferAttribute(s.face, 4)); g.setAttribute('sAux', new THREE.BufferAttribute(s.aux, 4));
    g.setIndex(new THREE.BufferAttribute(s.idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  });
  const mat = makeMaterial(shells[2].spans, LOOK);
  const size = new THREE.Vector2();
  ctx.materials.extend?.(mat.m, { wettable: 0.5 });
  const mesh = new THREE.Mesh(geos[1], mat.m);
  mesh.name = 'lookdev-sky-suntec-a'; mesh.matrixAutoUpdate = false; mesh.receiveShadow = false; mesh.castShadow = false;
  mesh.userData.perfLayer = 'lookdev'; mesh.userData.surface = true;
  ctx.cityRoot.add(mesh);
  const fixed = ctx.params.raw.get('sky.suntec-a.lod');
  let lod = 1, on = false, forced: number | null = fixed === null ? null : Math.min(2, Math.max(0, Number(fixed) | 0));
  const show = (v: boolean) => {
    if (v === on) return; on = v; mesh.visible = v;
    for (const p of plans) index.setBuildingOverride(p.id, v ? { hideVisual: true } : null);
  };
  const update = () => {
    const e = ctx.env;
    // Pixels per unit of view slope, so the grid follows its size on screen.
    const hpx = ctx.renderer.getDrawingBufferSize(size).y || 720;
    mat.u.sEnv.value.set(e.night, e.wetness, 0.5 * hpx * ctx.camera.projectionMatrix.elements[5], 0); mat.u.sSun.value.set(e.sunDir.x, e.sunDir.y, e.sunDir.z);
    const d = ctx.camera.position.distanceTo(CENTRE), k = ctx.quality.level >= 2 ? 1.3 : 1;
    let n = lod;
    if (forced !== null) n = forced;
    else {
      while (n < 2 && d > SWITCH[n] * k + 40) n++;
      while (n > 0 && d < SWITCH[n - 1] * k - 40) n--;
      if (ctx.quality.level < 1) n = Math.max(n, 1);
    }
    mesh.visible = on && (forced !== null || d < HIDE);
    if (n !== lod) { lod = n; mesh.geometry = geos[n]; mesh.castShadow = n === 0 && ctx.quality.shadows; mesh.receiveShadow = n === 0; }
  };
  show(true); update();
  return {
    ctx, mesh, tris: shells.map((s) => s.tris), update, show, fill: mat.fill,
    force(l) { forced = l; update(); },
    tune(o) { const t = { ...LOOK, ...o }; mat.set(t); return t; },
    dispose() { show(false); mesh.removeFromParent(); geos.forEach((g) => g.dispose()); mat.dispose(); },
  };
}
