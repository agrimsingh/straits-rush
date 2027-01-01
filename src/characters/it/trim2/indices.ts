/** An index buffer that starts small and grows as more triangles are drawn, up to a fixed limit. */
import * as THREE from 'three';

export class Indices {
  data: Uint32Array;
  private attr: THREE.BufferAttribute;
  constructor(private geo: THREE.BufferGeometry, readonly max: number, first: number) {
    this.data = new Uint32Array(Math.min(max, first));
    this.attr = this.bind();
  }
  private bind() {
    const a = new THREE.BufferAttribute(this.data, 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setIndex(a);
    return a;
  }
  get bytes() { return this.data.byteLength; }
  /** Makes room for `n` indices. What was held is dropped. */
  room(n: number) {
    if (n <= this.data.length) return this.data;
    let k = this.data.length;
    while (k < n) k = Math.min(this.max, Math.ceil(k * 1.5));
    // Frees the old buffer on the GPU.
    this.geo.dispose();
    this.data = new Uint32Array(k);
    this.attr = this.bind();
    return this.data;
  }
  flush(n: number) {
    this.attr.clearUpdateRanges();
    if (n) { this.attr.addUpdateRange(0, n); this.attr.needsUpdate = true; }
    this.geo.setDrawRange(0, n);
  }
}
