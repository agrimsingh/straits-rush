// Seats the pickups under the floodlights: less self-glow, a matte finish and shading from above.
import { wrapMaterial } from '../../../../core/wrap';
import * as THREE from 'three';

const TAG = '#include <opaque_fragment>';
const RING = 'else { a = bump((r - 0.72) / 0.16) * 0.6 + (1.0 - smoothstep(0.0, 0.8, r)) * 0.12; cover = 0.35; }';

export class Pickups {
  /** x weight, y glow kept, z shading strength. */
  readonly k = { value: new THREE.Vector3(0, 0.5, 1) };
  private done = new Set<THREE.Material>();
  private undo: (() => void)[] = [];
  constructor(private root: THREE.Object3D) {}

  find() {
    this.root.getObjectByName('items')?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || Array.isArray(m) || this.done.has(m) || m.transparent && o.name !== 'item-decals') return;
      this.done.add(m);
      if (o.name === 'item-decals') this.layer(m, 'decal', (f) => f.replace(RING, `else if (fxPick.x > 0.5) {
    float sh = (1.0 - smoothstep(0.0, 0.9, r)) * 0.5, gl = bump((r - 0.72) / 0.2) * 0.18 * vC.a;
    gl_FragColor = vec4(c * iLook.x * gl, sh * min(1.0, vC.a * 2.0)); return;
  } ${RING}`));
      else if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) this.layer(m, 'body', (f) => f.replace(TAG, `if (fxPick.x > 0.0) {
  vec3 fxUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float fxTop = dot(normal, fxUp) * 0.5 + 0.5;
  float fxShape = mix(1.0, 0.55 + 0.6 * fxTop, fxPick.z);
  vec3 fxD = (totalDiffuse * 0.85 + totalEmissiveRadiance * fxPick.y) * fxShape;
  fxD = mix(vec3(dot(fxD, vec3(0.2126, 0.7152, 0.0722))), fxD, 0.9);
  outgoingLight = mix(outgoingLight, fxD + totalSpecular * 0.45, fxPick.x);
}
${TAG}`));
    });
  }
  private layer(m: THREE.Material, id: string, fn: (f: string) => string) {
    const k = this.k;
  const off = wrapMaterial(m, (prev) => (s, r) => { prev.call(m, s, r); s.uniforms.fxPick = k; s.fragmentShader = 'uniform vec3 fxPick;\n' + fn(s.fragmentShader); }, (key) => () => `${key.call(m)}|fixtures2:${id}`);
  m.needsUpdate = true;
  this.undo.push(() => { off(); m.needsUpdate = true; });
  }
  dispose() { for (const u of this.undo.splice(0)) u(); }
}
