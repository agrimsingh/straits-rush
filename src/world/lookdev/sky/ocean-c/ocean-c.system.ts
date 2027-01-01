import * as THREE from 'three';
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { cellTexture } from './cells';
import { defaultLook, towerMaterial } from './material';
import type { Look } from './material';
import { BUILDING, CENTRE } from './plan';
import { buildShell } from './shell';

interface Buildings { getBuilding(id: string): unknown; setBuildingOverride(id: string, s: { hideVisual?: boolean } | null): void }

/** Distances at which the shell drops to its mid and far levels. */
const RANGE = [250, 1100];

/** Ocean Financial Centre, refitted to photographs. `?sky.ocean-c=0` keeps the kit tower. */
export default (): GameSystem => {
  let mesh: THREE.Mesh | null = null, mat: THREE.MeshStandardMaterial | null = null, tex: THREE.Texture | null = null;
  let blds: Buildings | undefined, lod = -1, fixed = -1, look: Look;
  const geos: (THREE.BufferGeometry | undefined)[] = [];
  const geo = (i: number) => (geos[i] ??= buildShell(i));

  const setLod = (i: number, ctx: WorldContext) => {
    if (!mesh || i === lod) return;
    lod = i; mesh.geometry = geo(i);
    mesh.castShadow = i === 0 && !!ctx.quality.shadows;
  };

  const start = (ctx: WorldContext) => {
    const flag = ctx.params.raw.get('sky.ocean-c');
    if (mesh || flag === '0' || !ctx.inCity) return;
    blds = ctx.services.get('buildings') as Buildings | undefined;
    if (!blds?.getBuilding(BUILDING)) return;
    look = defaultLook();
    const l = ctx.params.raw.get('sky.ocean-c.lod');
    fixed = l === null ? -1 : Number(l);
    tex = cellTexture();
    mat = towerMaterial(tex, look);
    ctx.materials.extend?.(mat, { wettable: 1, kind: 'buildings' });
    mesh = new THREE.Mesh(geo(2), mat);
    mesh.name = 'sky-ocean-c';
    mesh.position.set(CENTRE[0], 0, CENTRE[1]);
    mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.userData.surface = true;
    mesh.visible = ctx.surfaceVisible !== false;
    ctx.cityRoot.add(mesh);
    blds.setBuildingOverride(BUILDING, { hideVisual: true });
    if (ctx.params.manual) (window as unknown as Record<string, unknown>).__oceanC = {
      look, mesh, lod: () => lod, fix: (i: number) => { fixed = i; if (i >= 0) setLod(i, ctx); },
      tris: () => [0, 1, 2].map((i) => geo(i).index!.count / 3),
      show: (on: boolean) => { mesh!.visible = on; blds!.setBuildingOverride(BUILDING, on ? { hideVisual: true } : null); },
    };
  };

  return {
    id: 'sky-ocean-c', order: 25, inSandbox: false,
    init: start,
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(fr, ctx) {
      if (!ctx.inCity) return;
      if (!mesh) { start(ctx); return; }
      const p = fr.focus ?? ctx.camera.position;
      const d = Math.hypot(p.x - CENTRE[0], p.z - CENTRE[1]) / (ctx.quality.distanceScale || 1);
      const i = fixed >= 0 ? fixed : d < RANGE[0]! ? 0 : d < RANGE[1]! ? 1 : 2;
      setLod(Math.max(i, ctx.quality.level < 1 ? 1 : 0), ctx);
    },
    dispose() {
      if (!mesh) return;
      blds?.setBuildingOverride(BUILDING, null);
      mesh.removeFromParent();
      for (const g of geos) g?.dispose();
      geos.length = 0; mat?.dispose(); tex?.dispose();
      mesh = null; lod = -1;
    },
  };
};
