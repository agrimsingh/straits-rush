import * as THREE from 'three';
import type { WorldLayer } from '../../../core/world-types';
import type { Lod } from '../kit/layer';
import { startEngine, type RoadsEngine } from './engine';
import type { RoadsJob, RoadsTile } from './roads.builder';

let engine: RoadsEngine | null = null;
const current = new Map<string, RoadsTile>();

/** Streams terrain, roads and streetscape through the engine's tile workers. */
const layer: WorldLayer = {
  id: 'roads',
  slot: 'ground',
  priority: 10,
  lodDistances: [150, 700, 2600],
  bounds: { minX: -2560, minZ: -2048, maxX: 2304, maxZ: 2560 },
  worker: { builder: 'world/roads/runtime/roads.builder.ts', params: (): RoadsJob => ({ ...engine!.spec(), only: engine!.only }) },
  async init(ctx) {
    engine = await ctx.track(startEngine(ctx));
    if (engine) layer.bounds = { ...engine.world.city.data.coverage };
    else delete layer.worker;
  },
  build(ctx, tile, lod, out) {
    if (!engine) {
      const s = tile.size;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2).translate(s / 2, 4, s / 2), ctx.materials.get('concrete', { color: 0x7a7872 }));
      m.receiveShadow = true;
      m.userData.noReflection = true;
      return { object: m, space: 'tile' };
    }
    const t = out?.data as RoadsTile | undefined;
    if (!t) return null;
    let bytes = 0;
    for (const m of [...t.build.meshes.values(), ...(t.build.chunks ?? []).map((c) => c.data)]) bytes += (m.position.length / 3) * 36 + m.index.length * 2;
    const e = engine, release = e.world.add(tile.tx, tile.tz, Math.min(lod, 2) as Lod, t.build);
    e.built.set(tile.id, t.specKey);
    current.set(tile.id, t);
    return { object: new THREE.Group(), memoryBytes: bytes, dispose: () => { release(); if (current.get(tile.id) === t) { current.delete(tile.id); e.built.delete(tile.id); } } };
  },
};
export default layer;
