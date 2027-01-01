import * as THREE from 'three';
import type { V } from '../../stretch/nature/mesh';

/** Soft contact shadows under people and hardware. */
export class Shades {
  private pos: number[] = []; private uv: number[] = []; private idx: number[] = [];
  /** Centred on `p`, `a` metres each way along `f` and `b` across. */
  add(p: V, f: V, a: number, b: number) {
    const i = this.pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { this.pos.push(p.x + f.x * u * a - f.z * v * b, p.y + 0.05, p.z + f.z * u * a + f.x * v * b); this.uv.push(u, v); }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.idx);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vU; void main(){ float a = 1.0 - smoothstep(0.2, 1.0, length(vU)); gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * 0.55); }',
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'grove-contact'; mesh.userData.bake = { exclude: true }; mesh.userData.noReflection = true;
    return { mesh, dispose() { g.dispose(); m.dispose(); } };
  }
}
