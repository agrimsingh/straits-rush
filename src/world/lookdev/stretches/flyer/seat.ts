// Seats karts and pickups in the floodlight: cast shadows for the nearest karts, calmer pickups
// and contact shadows in place of their coloured halo.
import { wrapMaterial } from '../../../../core/wrap';
import * as THREE from 'three';
import type { V } from '../../stretch/dress/geo';
import { KARTS, reach, type Fixture, type Rig } from './light';

function layer(m: THREE.Material, id: string, k: THREE.IUniform, apply: (s: string) => string, vert?: (s: string) => string) {
  const off = wrapMaterial(m, (prev) => (s, r) => { prev.call(m, s, r); s.uniforms.flyK = k; if (s.fragmentShader.includes('uniform vec2 flyK;')) return; /* an earlier layer is still chained */ s.fragmentShader = 'uniform vec2 flyK;\n' + apply(s.fragmentShader); if (vert) s.vertexShader = 'uniform vec2 flyK;\n' + vert(s.vertexShader); }, (key) => () => `${key.call(m)}|flyer:${id}`);
  m.needsUpdate = true;
  return() => { off(); m.needsUpdate = true; };
}

const calm = (s: string) => `${s}\ndiffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.7) * 0.85, flyK.x);`;
const lit = (s: string) => `totalEmissiveRadiance += flyK.x > 0.0 ? vec3(0.0) : ${s};
if (flyK.x > 0.0) {
  vec3 flyN = transpose(mat3(viewMatrix)) * normal;
  float flyUp = clamp(dot(flyN, normalize(vec3(0.55, 0.75, 0.35))) * 0.6 + 0.4, 0.0, 1.0);
  totalEmissiveRadiance *= 0.35;
  reflectedLight.directDiffuse *= 0.6; reflectedLight.indirectDiffuse *= 0.6; reflectedLight.indirectSpecular *= 0.6;
  reflectedLight.directDiffuse += diffuseColor.rgb * (0.25 + 1.5 * flyUp * flyUp) * flyK.y * ao * (1.0 - 0.5 * metalnessFactor);
  totalEmissiveRadiance += (${s}) * (0.25 + 0.3 * farK);
}`;

export class Seating {
  /** x: on, y: floodlight in engine units. */
  private k = { value: new THREE.Vector2() };
  private seen = new Set<THREE.Material>();
  private undo: (() => void)[] = [];
  private blobs: THREE.InstancedMesh | null = null;
  private near: [number, THREE.InstancedMesh, number][] = [];
  constructor(private root: THREE.Object3D, private floods: Fixture[], private inside: (x: number, y: number, z: number) => boolean) {}

  scan() {
    if (!this.blobs?.parent) this.blobs = (this.root.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined) ?? null;
    this.root.getObjectByName('items')?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || Array.isArray(m) || this.seen.has(m)) return;
      this.seen.add(m);
      const add = (id: string, f: (s: string) => string, v?: (s: string) => string) => this.undo.push(layer(m, id, this.k, f, v));
      if (o.name === 'item-ground') add('ground', (s) => s.replace('gl_FragColor = vec4(add * edge, dark * edge);', `if (flyK.x > 0.0) { add = vec3(0.0); dark = clamp((occ * 1.25 + 0.25 * (1.0 - smoothstep(R * 0.8, R * 1.9, d))) * vGB.x, 0.0, 0.9); }
  gl_FragColor = vec4(add * edge, dark * edge);`), (s) => s.replace('vGA = gA;', 'transformed.y += 0.06 * flyK.x; vGA = gA;'));
      else if (m.name === 'pickups' || m.name === 'pickups-rich') add('enamel', (s) => s
        .replace('diffuseColor.rgb = clamp(alb, 0.0, 0.85 + 0.15 * mtl) * mix(0.6, 1.0, ao);', calm)
        .replace('roughnessFactor = clamp(rgh, 0.05, 1.0);', 'roughnessFactor = clamp(rgh + 0.18 * flyK.x, 0.05, 1.0);')
        .replace('totalEmissiveRadiance += vC.rgb * (night * 0.22 + 0.06 * farK + max(vI.x - 1.0, 0.0) * 0.25) * gain * ao;', lit('vC.rgb * (night * 0.22 + 0.06 * farK + max(vI.x - 1.0, 0.0) * 0.25) * gain * ao')));
      else if (m.name === 'pickups-baked') add('body', (s) => s
        .replace('diffuseColor.rgb = min(alb, vec3(0.85 + 0.15 * mtl)) * mix(0.7, 1.0, ao);', calm)
        .replace('roughnessFactor = clamp(rgh, 0.06, 1.0);', 'roughnessFactor = clamp(rgh + 0.15 * flyK.x, 0.06, 1.0);')
        .replace('totalEmissiveRadiance += vane * (night * (0.3 + 0.25 * band) + 0.08 * farK + 0.1 * band + max(bI.x - 1.0, 0.0) * 0.25) * gain * ao;', lit('vane * (night * (0.3 + 0.25 * band) + 0.08 * farK + 0.1 * band + max(bI.x - 1.0, 0.0) * 0.25) * gain * ao')));
    });
  }

  update(cam: THREE.Vector3, rig: Rig, light: number) {
    this.k.value.set(light > 0 ? 1 : 0, light);
    const K = rig.uniforms.fKart.value as THREE.Vector4[], C = rig.uniforms.fCast.value as THREE.Vector4[], S = rig.uniforms.fCastK.value as THREE.Vector4[];
    for (const s of S) s.set(0, 0, 0, 0);
    if (!this.blobs || light <= 0) return;
    this.near.length = 0;
    for (const src of [this.blobs, this.blobs.children[0] as THREE.InstancedMesh | undefined]) {
      if (!src?.instanceColor) continue;
      const M = src.instanceMatrix.array, I = src.instanceColor.array;
      for (let i = 0; i < src.count; i++) {
        const o = i * 16;
        if (I[i * 3] <= 0.005 || M[o + 15] === 0 || Math.hypot(M[o + 8], M[o + 10]) < 0.1) continue;
        const d = Math.hypot(M[o + 12] - cam.x, M[o + 14] - cam.z);
        if (d < 70 && this.inside(M[o + 12], M[o + 13], M[o + 14])) this.near.push([d, src, i]);
      }
    }
    this.near.sort((a, b) => a[0] - b[0]);
    for (let n = 0; n < Math.min(KARTS, this.near.length); n++) {
      const [, src, i] = this.near[n], M = src.instanceMatrix.array, o = i * 16, fl = Math.hypot(M[o + 8], M[o + 10]), w = src.instanceColor!.array[i * 3];
      const p: V = [M[o + 12], M[o + 13], M[o + 14]];
      K[n].set(p[0], p[2], -M[o + 8] / fl, -M[o + 10] / fl);
      let a: Fixture | null = null, b: Fixture | null = null, ea = 0, eb = 0, sum = 0;
      for (const l of this.floods) {
        const e = reach(l, p) * l.k; if (e <= 0) continue;
        sum += e;
        if (e > ea) { b = a; eb = ea; a = l; ea = e; } else if (e > eb) { b = l; eb = e; }
      }
      const shift = (l: Fixture | null): [number, number] => {
        if (!l) return [0, 0];
        const h = Math.max(3, l.p[1] - p[1]), x = (p[0] - l.p[0]) / h, z = (p[2] - l.p[2]) / h, c = Math.min(1, 1.3 / (Math.hypot(x, z) || 1));
        return [x * c, z * c];
      };
      // Overlapping banks would wash each other's shadow out; the leading two keep a readable share.
      const ka = sum ? Math.min(0.65, 0.35 + (0.7 * ea) / sum) : 0, kb = sum ? Math.min(0.3, (0.7 * eb) / sum) : 0;
      C[n].set(...shift(a), ...shift(b)); S[n].set(ka * w, kb * w, w, 0);
    }
  }
  dispose() { this.k.value.set(0, 0); for (const f of this.undo.splice(0).reverse()) f(); }
}
