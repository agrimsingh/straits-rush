import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import { addLights } from '../../../render/lighting/shared';
import { Atlas } from '../kit/atlas';
import { makeGlass, makeMaterial, toGeometry, type Shared } from '../kit/material';
import type { Network } from '../network';
import type { ExteriorBuilder } from '../stations/types';
import { dress, type Dressing } from './dress';
import { canvasTexture } from './texture';

export type Exterior = { root: THREE.Group; bytes: number; texBytes: number; dispose(): void };

export function loadExterior(...a: Parameters<typeof exteriorSteps>): Exterior {
  const g = exteriorSteps(...a); let r = g.next(); while (!r.done) r = g.next(); return r.value;
}

/** Builds an exterior in slices. Nothing is added to the scene before the last step. */
export function* exteriorSteps(ctx: WorldContext, net: Network, base: Shared, ground: number, id: string, build: ExteriorBuilder, dressing?: Dressing): Generator<void, Exterior> {
  const atlas = new Atlas(1024);
  const { B, lamps } = build(atlas, net.stations.get(id)!, ground);
  yield;
  const f = B.f, c = B.chunks.get('exterior')!;
  const a = c.o.build(); yield* B.bakes.bake(a, 3000);
  const tex = canvasTexture(atlas.canvas), sh: Shared = { ...base, uAtlas: { value: tex } };
  const root = new THREE.Group(); root.name = 'transit-exits'; root.userData.surface = true; root.userData.perfLayer = 'transit';
  root.position.set(f.x, f.y, f.z); root.rotation.y = f.h;
  const solid = new THREE.Mesh(toGeometry(a), makeMaterial(sh)); solid.castShadow = true; solid.receiveShadow = true;
  const glass = new THREE.Mesh(toGeometry(c.g.build()), makeGlass(sh));
  dress(solid.material, dressing); dress(glass.material, dressing);
  root.add(solid); if (c.g.count) root.add(glass);
  const extra = dressing?.attach?.({ ctx, parent: root, chunk: () => root, frame: f, shared: sh });
  root.updateMatrixWorld(true);
  ctx.cityRoot.add(root);
  const off = addLights(lamps.map((p) => ({ position: f.w(...p), preset: 'arcade' as const, intensity: 12 })));
  const texBytes = 1024 * 1024 * 4 * 1.33;
  return {
    root, texBytes, bytes: texBytes + (a.pos.length / 3) * 44 + a.idx.byteLength,
    dispose() { extra?.dispose(); off(); root.removeFromParent(); tex.dispose(); for (const m of [solid, glass]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
