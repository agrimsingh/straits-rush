import * as THREE from 'three';
import type { MeshData } from '../kit/mesh';
import { roadsPart } from '../../../perf/mem/roads/flags';
import { dropConverted } from '../../../perf/mem/roads/tiles';
import { assembleNear, chunkLevel, selectCasters, selectChunks, STRIDE, type KitTile } from './kit-chunks';

function geometry(m: MeshData) {
  const g = new THREE.BufferGeometry(), n = m.position.length / 3;
  const nor = new Int8Array(n * 4), col = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nor[i * 4 + k] = Math.round(m.normal[i * 3 + k] * 127);
  for (let i = 0; i < n * 4; i++) col[i] = Math.round(Math.min(1, m.color[i]) * 255);
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('surf', new THREE.BufferAttribute(m.surf, 2));
  return g;
}

/** Empty geometry that still carries normals, or precompiling it would build a flat-shaded program that is never drawn. */
function blank() {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(0), 3));
  return g;
}

function meshOf(g: THREE.BufferGeometry, material: THREE.Material, name: string) {
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.userData.noReflection = true;
  return mesh;
}

const shared = new Map<string, MeshData>();

/** One tile of the kit: at most two draws whose contents follow the focus chunk by chunk. */
export class KitView {
  readonly mesh: THREE.Mesh;
  readonly near: THREE.Mesh;
  private levels: Int8Array;
  private index: THREE.BufferAttribute;
  private count = 0;
  private casters = 0;
  private fx = Infinity;
  private fz = Infinity;

  constructor(private tile: KitTile, material: THREE.Material) {
    tile.models = tile.models.map((d, i) => {
      const k = tile.keys[i];
      if (!k) return d;
      const s = shared.get(k);
      if (!s) shared.set(k, d);
      return s ?? d;
    });
    const m = tile.mesh, g = geometry(m);
    if (roadsPart('sources')) dropConverted(m);
    const sn = tile.shadow[1], buf = new Uint32Array(tile.capacity + sn);
    this.index = new THREE.BufferAttribute(buf, 1).setUsage(THREE.DynamicDrawUsage);
    g.setIndex(this.index);
    this.levels = new Int8Array(tile.chunks.length / STRIDE).fill(-1);
    const mesh = (this.mesh = meshOf(g, material, 'roads:furniture:kit'));
    mesh.castShadow = sn > 0;
    mesh.onBeforeShadow = () => g.setDrawRange(tile.capacity, this.casters);
    mesh.onAfterShadow = () => g.setDrawRange(0, this.count);
    mesh.onBeforeRender = () => g.setDrawRange(0, this.count);
    this.near = new THREE.Mesh(blank(), material);
    this.near.name = 'roads:furniture:kit-near';
    this.near.receiveShadow = true; this.near.matrixAutoUpdate = false; this.near.visible = false;
    this.near.userData.noReflection = true;
  }

  update(x: number, z: number) {
    if (Math.abs(x - this.fx) + Math.abs(z - this.fz) < 2) return;
    this.fx = x; this.fz = z;
    let dirty = false, moved = false;
    for (let i = 0; i < this.levels.length; i++) {
      const was = this.levels[i], l = chunkLevel(this.tile, i, x, z, was);
      if (l === was) continue;
      this.levels[i] = l; dirty = true;
      if (l === 0 || was === 0) moved = true;
    }
    if (!dirty) return;
    this.count = selectChunks(this.tile, this.levels, this.index.array as Uint32Array);
    this.mesh.geometry.setDrawRange(0, this.count);
    // stays in the scene while it has shadows to cast
    this.casters = selectCasters(this.tile, this.levels, this.index.array as Uint32Array, this.tile.capacity);
    this.mesh.castShadow = this.casters > 0;
    this.mesh.visible = this.count > 0 || this.casters > 0;
    if (this.count || this.casters) {
      this.index.clearUpdateRanges();
      if (this.count) this.index.addUpdateRange(0, this.count);
      if (this.casters) this.index.addUpdateRange(this.tile.capacity, this.casters);
      this.index.needsUpdate = true;
    }
    if (!moved) return;
    this.near.geometry.dispose();
    const d = assembleNear(this.tile, this.levels);
    this.near.visible = !!d;
    this.near.geometry = d ? geometry(d).setIndex(new THREE.BufferAttribute(d.index, 1)) : blank();
    if (d) this.near.geometry.computeBoundingSphere();
  }
}
