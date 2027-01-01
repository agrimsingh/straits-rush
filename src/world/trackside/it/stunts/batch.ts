// Draws every stunt structure of one kind in a single call, choosing each part's level of detail by distance.
import * as THREE from 'three';
import { Geo } from '../../geo';

export interface Piece { near: Geo; far?: Geo }

export class Batch {
  readonly mesh: THREE.Mesh;
  private full: Uint16Array | Uint32Array;
  private live: THREE.BufferAttribute;
  private parts: { box: THREE.Box3; near: [number, number]; far: [number, number]; state: number }[] = [];
  /** Triangles drawn at the near level. */
  near = 0;

  constructor(pieces: Piece[], material: THREE.Material, private reach: number, private limit: number) {
    const all = new Geo(), v = new THREE.Vector3();
    const add = (g: Geo | undefined, box: THREE.Box3): [number, number] => {
      const a = all.idx.length;
      if (g?.idx.length) {
        for (let i = 0; i < g.count; i++) box.expandByPoint(v.fromArray(g.pos.a, i * 3));
        g.split(() => true, all);
      }
      return [a, all.idx.length - a];
    };
    for (const p of pieces) {
      const box = new THREE.Box3(), near = add(p.near, box), far = add(p.far, box);
      if (near[1] || far[1]) this.parts.push({ box, near, far, state: -1 });
    }
    const geo = all.build();
    this.full = geo.index!.array as Uint16Array | Uint32Array;
    this.live = new THREE.BufferAttribute(this.full.slice(), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(this.live);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
  }

  update(cam: THREE.Vector3) {
    let changed = false;
    for (const p of this.parts) {
      const d = p.box.distanceToPoint(cam), s = d < this.reach ? 2 : d < this.limit ? 1 : 0;
      if (s !== p.state) { p.state = s; changed = true; }
    }
    if (!changed) return;
    const dst = this.live.array as Uint16Array | Uint32Array;
    let n = 0; this.near = 0;
    for (const p of this.parts) {
      if (!p.state) continue;
      const [a, len] = p.state === 2 ? p.near : p.far;
      dst.set(this.full.subarray(a, a + len), n); n += len;
      if (p.state === 2) this.near += len / 3;
    }
    this.live.clearUpdateRanges(); this.live.addUpdateRange(0, Math.max(1, n)); this.live.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, n);
    this.mesh.visible = n > 0;
  }
}
