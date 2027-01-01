// Debris mesh and the glare around floodlights.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { sunReceiver } from '../../stretch/sunshade';
import type { Glow } from './works';

/** Welded mesh that filters to its average coverage with distance. `shaded` lets the sun shadow reach it. */
export function fenceMaterial(env: { value: THREE.Vector4 }, shaded = false) {
  return new THREE.ShaderMaterial({
    lights: shaded,
    uniforms: bindSharedUniforms({ ...(shaded ? sunReceiver.lightUniforms() : {}), cEnv: env }),
    vertexShader: `${shaded ? sunReceiver.vpars : ''}attribute vec2 dUv; varying vec2 vU; varying vec3 vW; void main(){ vU = dUv; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); ${shaded ? sunReceiver.vbody('position', 'vec3(0.0)') : ''}}`,
    fragmentShader: `${fogGlsl()}${shaded ? sunReceiver.fpars : ''}
uniform vec4 cEnv; varying vec2 vU; varying vec3 vW;
float wire(float x, float pitch, float w) {
  float q = x / pitch, fw = max(fwidth(q), 1e-4), duty = w / pitch;
  float l = clamp((duty * 0.5 - abs(fract(q) - 0.5)) / fw + 0.5, 0.0, 1.0) * min(1.0, duty / fw);
  return mix(l, duty, smoothstep(0.25, 0.7, fw));
}
void main(){
  float a = wire(vU.x, 0.1, 0.006), b = wire(vU.y, 0.15, 0.006), c = wire(vU.y - 0.3, 1.0, 0.012);
  float cov = 1.0 - (1.0 - a) * (1.0 - b) * (1.0 - c);
  vec3 day = (srSkyColor * 0.8 + srLightColor * srLightIntensity * 0.12${shaded ? ' * ldSunVis()' : ''}) * 0.45;
  vec3 night = vec3(1.0, 0.97, 0.92) * (0.5 + 0.3 * smoothstep(1.0, 3.5, vU.y)) * cEnv.y;
  gl_FragColor = vec4(srApplyFog(mix(day, night, cEnv.x), vW), cov * mix(1.0, 0.6, smoothstep(20.0, 120.0, distance(cameraPosition, vW))));
}`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

export function glowMesh(list: Glow[], env: { value: THREE.Vector4 }) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aG', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => [...l.p, l.size])), 4));
  g.setAttribute('aC', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.c.map((c) => c * l.k))), 3));
  g.instanceCount = list.length;
  const m = new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ cEnv: env }),
    vertexShader: `${fogGlsl()}
uniform vec4 cEnv; attribute vec4 aG; attribute vec3 aC; varying vec2 vQ; varying vec3 vC;
void main(){
  vec3 toE = cameraPosition - aG.xyz; float d = length(toE);
  vec4 v = viewMatrix * vec4(aG.xyz + toE / d * 0.6, 1.0);
  float px = aG.w * projectionMatrix[1][1] * 0.5 * srViewport.y / max(d, 1.0), grow = max(1.0, 5.0 / px);
  v.xy += position.xy * aG.w * grow;
  vQ = position.xy; vC = aC * cEnv.x * cEnv.y / (grow * grow) * (1.0 - smoothstep(250.0, 500.0, d));
  gl_Position = projectionMatrix * v;
}`,
    fragmentShader: `varying vec2 vQ; varying vec3 vC; void main(){ float r = dot(vQ, vQ); float a = (2.5 * exp(-r * 60.0) + 0.35 * exp(-r * 9.0) + 0.04 / (r * 8.0 + 0.1)) * (1.0 - smoothstep(0.4, 1.0, r)); gl_FragColor = vec4(vC * a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.name = 'causeway-glow';
  return mesh;
}
