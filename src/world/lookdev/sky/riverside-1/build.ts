// Photo-fitted replacement for Riverside Point, loaded only for races on river-run.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { BuildingIndex } from '../../../buildings/api';
import { facadeMaterial } from './material';
import { buildModel } from './model';
import { at, BUILDING, LOOK, ORIGIN } from './plan';
import type { Look, V2 } from './plan';

const REACH = [220, 600], HIDE = 2400;
const A: V2 = at(0, 10), B: V2 = at(160, 8);

/** Distance in plan to the spine of the block. */
function reach(x: number, z: number) {
  const dx = B[0] - A[0], dz = B[1] - A[1];
  const t = Math.min(1, Math.max(0, ((x - A[0]) * dx + (z - A[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - A[0] - dx * t, z - A[1] - dz * t);
}

export interface Live { update(ctx: WorldContext): void; dispose(): void }

export function build(ctx: WorldContext, name: string): Live {
  let index: BuildingIndex | null = null, mesh: THREE.Mesh | null = null, mat: ReturnType<typeof facadeMaterial> | null = null;
  let lods: (THREE.BufferGeometry | null)[] = [], cur = -1, tried = false, off = false;
  const eye = new THREE.Vector3();
  const lod = (i: number) => (lods[i] ??= buildModel(i).geometry());

  const start = () => {
    const b = (ctx.services.get('buildings') ?? ctx.world.services.get('buildings')) as BuildingIndex | undefined;
    if (!b) return;
    tried = true;
    const info = b.getBuilding(BUILDING);
    if (!info || info.excluded) return;
    mat = facadeMaterial(LOOK, info.groundY);
    ctx.materials.extend?.(mat.material, { wettable: 0.5, kind: 'buildings' });
    lods = [null, null, null];
    mesh = new THREE.Mesh(lod(2), mat.material); cur = 2;
    mesh.name = name; mesh.position.set(ORIGIN[0], info.groundY, ORIGIN[1]);
    mesh.receiveShadow = true; mesh.userData.surface = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    ctx.cityRoot.add(mesh);
    index = b; b.setBuildingOverride(BUILDING, { hideVisual: true });
    const m = mesh, f = mat;
    // Inspection hook: retune the look, or show the kit building, without reloading.
    (window as unknown as Record<string, unknown>).__riverside1 = {
      mesh: m, ground: info.groundY, tris: () => [0, 1, 2].map((i) => lod(i).index!.count / 3),
      set: (over: Partial<Look>) => f.set({ ...LOOK, ...over }),
      async show(on: boolean) {
        off = !on; m.visible = on; b.setBuildingOverride(BUILDING, on ? { hideVisual: true } : null);
        await new Promise((r) => setTimeout(r, 300));
        await (ctx.services.get('buildingsRuntime') as { settle?(ms: number, all: boolean): Promise<unknown> } | undefined)?.settle?.(15000, true);
      },
    };
  };

  start();
  return {
    update(ctx) {
      if (!tried) start();
      if (!mesh || off) return;
      ctx.camera.getWorldPosition(eye);
      const d = reach(eye.x, eye.z) / (ctx.quality.distanceScale || 1);
      mesh.visible = d < HIDE;
      const k = (i: number) => REACH[i] * (cur > i ? 0.93 : 1.07);
      let want = d < k(0) ? 0 : d < k(1) ? 1 : 2;
      if (ctx.quality.level < 1) want = Math.max(1, want);
      if (want === cur) return;
      cur = want; mesh.geometry = lod(want);
      mesh.castShadow = want === 0;
    },
    dispose() {
      const w = window as unknown as Record<string, { mesh?: unknown } | undefined>;
      if (mesh && w.__riverside1?.mesh === mesh) delete w.__riverside1;
      index?.setBuildingOverride(BUILDING, null); index = null;
      mesh?.removeFromParent(); mesh = null;
      for (const g of lods) g?.dispose();
      lods = []; mat?.dispose(); mat = null;
    },
  };
}
