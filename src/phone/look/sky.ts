import * as THREE from 'three';
import type { PhoneLook } from '../core/services';
import { SHOW_GLSL } from './grove';
import type { Look } from './presets';
import type { V3 } from './tone';

const v3 = () => ({ value: new THREE.Vector3() });
const v4 = () => ({ value: new THREE.Vector4() });
const set3 = (u: { value: THREE.Vector3 }, c: V3, k = 1) => u.value.set(c[0] * k, c[1] * k, c[2] * k);

/** Uniforms shared by the sky, the water and the reflection capture. */
export function skyUniforms(shared: PhoneLook['uniforms'], noise: THREE.Texture) {
  return {
    ...shared,
    uNoise: { value: noise as THREE.Texture },
    uSkyMap: { value: noise as THREE.Texture },
    uZenith: v3(), uGlow: v3(), uGlowDir: v3(), uDisc: v3(), uDiscDir: v3(), uCloudLit: v3(), uCloudShade: v3(), uLamps: v3(),
    uSkyGain: v3(),
    /** x turn, y photograph weight, z cover, w stars. */
    uSkyP: v4(),
    /** xyz centre of a light show on the ground, w strength of its glow in the sky. */
    uShow: v4(),
  };
}
export type SkyUniforms = ReturnType<typeof skyUniforms>;

export function writeSky(u: SkyUniforms, L: Look, range: number | null) {
  set3(u.uZenith, L.zenith); set3(u.uGlow, L.glow); set3(u.uGlowDir, L.glowDir); set3(u.uDisc, L.disc); set3(u.uDiscDir, L.sunDir);
  set3(u.uCloudLit, L.cloudLit); set3(u.uCloudShade, L.cloudShade); set3(u.uLamps, L.lamps);
  set3(u.uSkyGain, L.skyTint, L.skyLevel * (range ?? 1));
  u.uSkyP.value.set(L.skyTurn, range === null ? 0 : 1 - L.overcast, L.cover, L.night * (1 - L.overcast));
}

export const SKY_GLSL = /* glsl */ `
uniform sampler2D uNoise;
uniform sampler2D uSkyMap;
uniform vec3 uFogColor, uZenith, uGlow, uGlowDir, uSkyGain, uCloudLit, uCloudShade, uLamps;
uniform vec4 uSkyP;
uniform float uTime, uNight;

vec3 skyGradient(vec3 d) {
  float y = max(d.y, 0.0);
  vec3 c = mix(uFogColor, uZenith, 1.0 - exp(-y * 4.5));
  float g = max(dot(d, uGlowDir), 0.0);
  float g2 = g * g, g8 = g2 * g2; g8 *= g8;
  return c + uGlow * (g2 * g * 0.35 + g8 * 0.65) * (0.35 + 0.65 * exp(-y * 3.0));
}
vec2 skyUv(vec3 d) {
  float e = asin(clamp(d.y, 0.0, 1.0)) * 0.63661977;
  return vec2(fract(atan(d.x, -d.z) * 0.15915494 + 0.5 - uSkyP.x), clamp(1.0 - pow(e, 0.75), 0.004, 0.996));
}
vec3 skyPhoto(vec3 d) { return textureLod(uSkyMap, skyUv(d), 0.0).rgb * uSkyGain; }
`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
${SKY_GLSL}
${SHOW_GLSL}
uniform vec3 uDisc, uDiscDir;
uniform vec4 uShow;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 up = normalize(vec3(d.x, max(d.y, 0.0), d.z));
  vec3 c = vec3(0.0);
  float cloud = 0.0;
  if (uSkyP.y < 0.999) {
    c = skyGradient(up);
    vec2 uv = up.xz / (up.y + 0.12) * 0.22 + uTime * vec2(0.0016, 0.0006);
    float n = texture2D(uNoise, uv).b * 0.75 + texture2D(uNoise, uv * 3.1).a * 0.25;
    float th = 0.72 - uSkyP.z * 0.5;
    cloud = smoothstep(th, th + 0.22, n) * smoothstep(0.0, 0.12, up.y);
    float lit = clamp(0.5 + (texture2D(uNoise, uv + uGlowDir.xz * 0.02).b - n) * -4.0 + 0.2, 0.0, 1.0);
    c = mix(c, mix(uCloudShade, uCloudLit, lit), cloud * 0.9);
  }
  if (uSkyP.y > 0.001) c = mix(c, skyPhoto(up), uSkyP.y);
  float s = dot(up, uDiscDir);
  if (s > 0.99) {
    float disc = smoothstep(0.99985, 0.99993, s);
    float halo = pow(max(s - 0.99, 0.0) * 100.0, 6.0) * 0.06;
    c += uDisc * (disc + halo) * (1.0 - cloud);
  }
  if (uShow.w > 0.0) {
    vec3 to = uShow.xyz + vec3(0.0, 30.0, 0.0) - cameraPosition;
    float far = length(to);
    float k = max(dot(d, to / far), 0.0);
    float spread = mix(2.0, 10.0, smoothstep(50.0, 500.0, far));
    c += plShow(plShowT(uTime, d.xz * 60.0, 20.0)) * pow(k, spread) * 0.018 * uShow.w * exp(-max(d.y, 0.0) * 2.5) * mix(0.3, 1.0, smoothstep(40.0, 250.0, far));
  }
  c = mix(uFogColor, c, smoothstep(0.0, 0.06, d.y));
  c *= 1.0 - 0.45 * smoothstep(0.0, 0.25, -d.y);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`;

export function makeSky(u: SkyUniforms): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 2), new THREE.ShaderMaterial({
    name: 'phone-sky', uniforms: u, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, fog: false,
  }));
  m.name = 'phone-sky';
  m.frustumCulled = false;
  m.renderOrder = 1e6;
  m.matrixAutoUpdate = false;
  return m;
}
