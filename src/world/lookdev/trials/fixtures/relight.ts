// Carries the circuit's floodlights onto the spectators and pickups the game already draws.
// The nearest floodlights travel as uniforms, so no texture unit is taken from the host material.
import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Fixture } from './light';

const N = 8;
export type Role = 'people' | 'pickup';
/** gain on fixture light, share of the host's own light kept, wrap, saturation kept. */
export const ROLES: Record<Role, [number, number, number, number]> = {
  people: [0.6, 0.65, 0.4, 1],
  pickup: [0.25, 0.65, 0.3, 1],
};

const PARS = /* glsl */ `
uniform vec4 fxA[${N}]; uniform vec4 fxB[${N}]; uniform vec4 fxC[${N}]; uniform vec4 fxRole; uniform vec4 fxBox;
vec3 fxSum(vec3 P, vec3 N, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${N}; i++) {
    vec4 A = fxA[i]; vec3 D = A.xyz - P; float d2 = dot(D, D), r2 = A.w * A.w;
    if (d2 >= r2) continue;
    vec3 L = D * inversesqrt(d2);
    float nd = max((dot(N, L) + wrap) / (1.0 + wrap), 0.0);
    if (nd <= 0.0) continue;
    vec4 B = fxB[i], C = fxC[i];
    float beam = mix(0.15, 1.0, smoothstep(C.w, B.w, dot(-L, C.xyz)));
    float w = 1.0 - (d2 / r2) * (d2 / r2);
    sum += B.rgb * (beam * w * w * nd * min(pow(d2 / 196.0, 0.8), 3.0) / (d2 + 1.25));
  }
  return sum;
}
`;

function body(role: Role, src: string) {
  // Height above the feet, where the spectator shader carries it.
  const h = src.includes('varying vec4 vT0;') ? 'vT0.z' : src.includes('varying vec4 vT3; // local xy') ? 'vT3.y' : '';
  const shade = (h ? ` * mix(0.55, 1.0, smoothstep(0.2, 1.6, ${h}))` : '') + (/float tAO\b/.test(src) ? ' * tAO' : '');
  const keep = role === 'pickup'
    ? `totalEmissiveRadiance *= mix(1.0, fxRole.y, fxIn); reflectedLight.indirectDiffuse *= mix(1.0, fxRole.y, fxIn); reflectedLight.directDiffuse *= mix(1.0, fxRole.y, fxIn);
       reflectedLight.indirectSpecular *= mix(1.0, 0.6, fxIn);`
    : `reflectedLight.indirectDiffuse *= mix(1.0, fxRole.y, fxIn); reflectedLight.directDiffuse *= mix(1.0, fxRole.y, fxIn);`;
  return `#ifdef SR_LIT
{
  vec3 fxP = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  vec3 fxN = transpose(mat3(viewMatrix)) * normal;
  float fxIn = (1.0 - smoothstep(fxBox.z * 0.8, fxBox.z, distance(fxP.xz, fxBox.xy))) * step(0.0001, fxBox.w);
  if (fxIn > 0.0) {
    vec3 fxE = fxSum(fxP, fxN, fxRole.z) * fxRole.x * fxBox.w * fxIn;
    ${keep}
    #ifdef STANDARD
    vec3 fxAlb = material.diffuseColor * (1.0 - 0.6 * material.metalness);
    #else
    vec3 fxAlb = material.diffuseColor;
    #endif
    ${role === 'people' && shade ? `fxE *= 1.0${shade};` : ''}
    reflectedLight.directDiffuse += fxAlb * fxE;
    ${role === 'pickup' ? `totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(dot(totalEmissiveRadiance, vec3(0.3, 0.6, 0.1))), (1.0 - fxRole.w) * fxIn);
    reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, vec3(dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1))), (1.0 - fxRole.w) * fxIn);
    reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, vec3(0.3, 0.6, 0.1))), (1.0 - fxRole.w) * fxIn);` : ''}
  }
}
#endif
`;
}

export class Relight {
  private A = Array.from({ length: N }, () => new THREE.Vector4());
  private B = Array.from({ length: N }, () => new THREE.Vector4());
  private C = Array.from({ length: N }, () => new THREE.Vector4());
  /** Centre x, z, radius and output scale. */
  readonly box = new THREE.Vector4();
  readonly roles = Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, new THREE.Vector4(...v)])) as Record<Role, THREE.Vector4>;
  private done = new WeakSet<THREE.Material>();
  count = 0;
  constructor(readonly list: Fixture[]) {}

  /** Hand the floodlights nearest `at` to the shaders. */
  focus(at: THREE.Vector3, scale: number, radius = 110) {
    this.box.set(at.x, at.z, radius, scale);
    const near = this.list.map((l) => [Math.hypot(l.p[0] - at.x, l.p[2] - at.z), l] as const).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < N; i++) {
      const l = near[i]?.[1];
      if (!l) { this.A[i].set(0, 0, 0, 0); continue; }
      const d = l.dir ?? [0, -1, 0], cone = Math.min(1.5, (l.cone ?? 1) + 0.3);
      this.A[i].set(l.p[0], l.p[1], l.p[2], l.range * 1.2);
      this.B[i].set(l.c[0] * l.k, l.c[1] * l.k, l.c[2] * l.k, Math.cos(l.inner ?? 0.4));
      this.C[i].set(d[0], d[1], d[2], Math.cos(cone));
    }
  }

  add(root: THREE.Object3D | undefined, role: Role, only?: (m: THREE.Material, o: THREE.Mesh) => boolean) {
    root?.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh || !mesh.material) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (this.done.has(m)) continue;
        const lit = m as THREE.MeshStandardMaterial & THREE.MeshLambertMaterial;
        if (!(lit.isMeshStandardMaterial || lit.isMeshLambertMaterial) || m.transparent || (only && !only(m, mesh))) continue;
        this.done.add(m); this.count++;
        extendMaterial(m, {
          id: `fixtures-${role}`, order: 1000,
          uniforms: { fxA: { value: this.A }, fxB: { value: this.B }, fxC: { value: this.C }, fxRole: { value: this.roles[role] }, fxBox: { value: this.box } },
          apply(s) {
            const tag = '#include <aomap_fragment>';
            if (!s.fragmentShader.includes(tag) || !s.fragmentShader.includes('#include <common>')) return;
            s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`).replace(tag, `${tag}\n${body(role, s.fragmentShader)}`);
          },
        });
      }
    });
  }
}
