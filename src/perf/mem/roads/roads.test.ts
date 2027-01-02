import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeMeshes, MeshBuilder, type MeshData } from '../../../world/roads/kit/mesh';
import { toGeometry } from '../../../world/roads/runtime/world';
import { dropConverted, dropHandedOver, mergeSources, packSource } from './tiles';
import { setMemSave } from '../flags';
import { roadsPart } from './flags';

describe('packed road sources', () => {
  const mesh = (x: number, over = false): MeshData => {
    const m = new MeshBuilder(); m.use(3, 0x806040).box(x, 2, 5, 4, 3, 2); m.use(5).cyl(x, 0, 0, 1, 0.5, 3, 9);
    const d = m.build(); if (over) d.color[0] = 1.5; return d;
  };
  const dump = (g: THREE.BufferGeometry) => ({
    index: [g.index!.array.constructor.name, Array.from(g.index!.array)],
    attrs: Object.entries(g.attributes).map(([k, v]) => [k, v.array.constructor.name, v.itemSize, v.normalized, Array.from(v.array)]),
    sphere: [g.boundingSphere!.center.toArray(), g.boundingSphere!.radius],
  });
  it('merges to the same geometry', () => {
    for (const list of [[mesh(0)], [mesh(0), mesh(20), mesh(40)], [mesh(0, true)]]) {
      expect(dump(mergeSources(list.map(packSource)))).toEqual(dump(toGeometry(mergeMeshes(list))));
    }
  });
  it('merges again from the shared arrays', () => {
    const list = [mesh(0), mesh(20), mesh(40)], wide = mesh(60, true), src = list.map(packSource);
    mergeSources(src);
    expect(dump(mergeSources([src[2], src[1]]))).toEqual(dump(toGeometry(mergeMeshes([list[2], list[1]]))));
    expect(dump(mergeSources([src[1], packSource(wide), src[0]]))).toEqual(dump(toGeometry(mergeMeshes([list[1], wide, list[0]]))));
    expect(dump(mergeSources([src[0], src[1]]))).toEqual(dump(toGeometry(mergeMeshes([list[0], list[1]]))));
  });
});

describe('road savings', () => {
  it('follow the memsave switch', () => {
    setMemSave(false); expect(roadsPart('sources')).toBe(false);
    setMemSave(true, ['roads']); expect(roadsPart('textures')).toBe(false);
    setMemSave(true); expect(roadsPart('sources')).toBe(true);
    setMemSave(false);
  });
  it('keep positions, uvs and indices of converted meshes', () => {
    const m = new MeshBuilder(); m.use(1).box(0, 0, 0, 1, 1, 1);
    const d = m.build(), n = d.position.length, i = d.index.length;
    dropConverted(d);
    expect([d.normal.length, d.color.length, d.position.length, d.index.length]).toEqual([0, 0, n, i]);
  });
  it('forget only what was handed over', () => {
    const b = { meshes: new Map(), instances: [{ prop: 'a', x: 0, y: 0, z: 0, heading: 0 }], lights: [{ x: 0, y: 0, z: 0, color: 0, intensity: 1, radius: 1 }], emitted: [{ layer: 'a', data: 1 }], stats: {} };
    dropHandedOver(b);
    expect([b.instances.length, b.lights.length, b.emitted.length]).toEqual([1, 0, 0]);
  });
});
