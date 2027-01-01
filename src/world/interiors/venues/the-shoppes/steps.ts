import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import * as L from './layout';
import type { Uniforms } from './material';

const PITCH = 0.4, N = Math.floor(L.ELEN / PITCH), W = L.LANE / 2 - 0.01;

function stepGeometry() {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const q = (a: number[], b: number[], c: number[], d: number[], n: number[], k: number) => { for (const v of [a, b, c, a, c, d]) { pos.push(...v); nor.push(...n); col.push(v[0], v[2], k); } };
  const h = PITCH / 2;
  q([-W, 0, h], [W, 0, h], [W, 0, -h], [-W, 0, -h], [0, 1, 0], 0);
  q([-W, -0.26, h], [W, -0.26, h], [W, 0, h], [-W, 0, h], [0, 0, 1], 1);
  q([W, -0.26, -h], [-W, -0.26, -h], [-W, 0, -h], [W, 0, -h], [0, 0, -1], 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aStep', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Moving escalator treads. */
export class Steps {
  readonly mesh: THREE.InstancedMesh;
  constructor(u: Uniforms) {
    const m = new THREE.ShaderMaterial({
      uniforms: bindSharedUniforms({ uSun: u.uSun, uSunL: u.uSunL, uSky: u.uSky, uGain: u.uGain, uToLocal: u.uToLocal }),
      vertexShader: `attribute vec3 aStep; varying vec3 vS, vN, vW; void main(){ vec4 p = instanceMatrix * vec4(position,1.0); vec4 w = modelMatrix*p; vW=w.xyz; vN=normal; vS=aStep; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: fogGlsl() + /* glsl */ `
uniform vec4 uSun, uGain; uniform vec3 uSunL, uSky; varying vec3 vS, vN, vW;
void main(){
  float fw = fwidth(vS.x);
  float g = mix(0.55 + 0.45 * step(0.45, fract(vS.x / 0.025)), 0.8, smoothstep(0.005, 0.02, fw));
  vec3 alb = vec3(0.24, 0.24, 0.25) * g * (1.0 + 0.15 * (1.0 - abs(vS.x) * 1.6));
  if (vS.z < 0.5) { float e = max(step(${(W - 0.05).toFixed(3)}, abs(vS.x)), step(0.16, abs(vS.y))); alb = mix(alb, vec3(0.6, 0.45, 0.05), e * 0.8); alb *= 0.6 + 0.4 * smoothstep(0.2, 0.12, vS.y); }
  else alb *= 0.6;
  vec3 irr = uSky * (0.45 + 0.4 * vN.y) + vec3(1.0, 0.85, 0.7) * 0.6 * uGain.x + uSun.rgb * max(dot(vN, uSunL), 0.0) * 0.3;
  gl_FragColor = vec4(srApplyFog(alb * irr * 0.318 * uGain.y, vW), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.InstancedMesh(stepGeometry(), m, N * L.ESCALATORS.length);
    this.mesh.frustumCulled = false;
    this.update(0);
  }
  update(t: number) {
    const a = this.mesh.instanceMatrix.array as Float32Array, len = N * PITCH, ph = (t * L.ESC_SPEED) % PITCH;
    let i = 0;
    for (const e of L.ESCALATORS) for (let j = 0; j < N; j++, i++) {
      const s = j * PITCH + (e.up ? ph : PITCH - ph) + (L.ELEN - len) / 2;
      const y = L.escY(s) + (s < 0.3 || s > L.ELEN - 0.3 ? 0 : 0.02);
      a[i * 16 + 12] = e.x; a[i * 16 + 13] = y; a[i * 16 + 14] = L.escBase(e) + e.dir * s;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
