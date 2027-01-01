import * as THREE from 'three';
import type { Look } from './presets';
import { PROBE_GLSL, type WaterProbe } from './probe';
import { SKY_GLSL, type SkyUniforms } from './sky';
import { GLOW_GLSL } from './glow';
import { UNTONE_GLSL } from './tone';

const VERT = /* glsl */ `
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
${SKY_GLSL}
${PROBE_GLSL}
${UNTONE_GLSL}
${GLOW_GLSL}
uniform vec2 uMark;
uniform sampler2D uBank; uniform vec4 uBankR;
uniform vec3 uSunDir, uSunColor, uSkyColor, uBody, uShoreCol;
uniform vec2 uFogRange;
uniform vec4 uWaterP; // x chop, y mirror, z shore, w glint
uniform vec4 uFlow;   // xy flow, z 1/exposure, w streak
varying vec3 vWorld;
varying float vDepth;

vec3 decode(vec4 c) {
  vec3 x = c.rgb / max(c.a, 0.05);
  return phoneUntone(sRGBTransferEOTF(vec4(x, 1.0)).rgb) * uFlow.z;
}

void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec2 p = vWorld.xz - uFlow.xy * uTime;
  vec2 a = texture2D(uNoise, p * 0.13 + uTime * vec2(0.021, 0.013)).rg - 0.5;
  vec2 q = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8);
  vec2 b = texture2D(uNoise, q * 0.37 - uTime * vec2(0.04, -0.03)).rg - 0.5;
  vec2 w = texture2D(uNoise, p.yx * 0.031 + uTime * vec2(0.006, -0.004)).rg - 0.5;
  float broad = texture2D(uNoise, p * 0.008 + uTime * 0.002).b;
  float fade = 1.0 / (1.0 + dist * 0.025);
  vec2 s = (a * 0.75 + b * 0.65 + w.yx * 0.35) * uWaterP.x * (0.9 + 0.2 * broad) * mix(0.2, 1.0, fade);
  // Waves tilt reflections mostly along the line of sight, which draws them out into streaks.
  vec2 vh = normalize(V.xz + 1e-5), vt = vec2(-vh.y, vh.x);
  s = vh * dot(s, vh) * uFlow.w + vt * dot(s, vt) * 0.6;
  vec3 N = normalize(vec3(s.x, 1.0, s.y));
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.005;
  R = normalize(R);
  float ndv = max(dot(N, V), 0.0);
  float F = clamp((0.04 + 0.96 * pow(1.0 - ndv, 5.0)) * uWaterP.y, 0.0, 0.92);

  vec3 sky = skyGradient(R);
  if (uSkyP.y > 0.001) {
    // A softened sky, so single clouds do not break into pale blotches.
    vec3 soft = (skyPhoto(R) + skyPhoto(normalize(R + vec3(0.08, 0.06, 0.05))) + skyPhoto(normalize(R - vec3(0.07, -0.03, 0.08)))) / 3.0;
    sky = mix(sky, soft, uSkyP.y * 0.6);
  }
  float open = 1.0;

  float seen = uProbeQ.y;
  if (seen > 0.0) {
    vec4 pa = probeFace(uProbeA, uProbeP.xy, vWorld, R);
    if (uProbeQ.x > 0.0) pa = mix(pa, probeFace(uProbeB, uProbeP.zw, vWorld, R), uProbeQ.x);
    float cov = clamp(pa.a, 0.0, 1.0) * uProbeQ.y;
    if (cov > 0.01) { sky = mix(sky, decode(pa), cov); open = 1.0 - cov; }
  }
  if (seen < 1.0) {
    float az = atan(R.x, -R.z) * 0.15915494;
    float bank = textureLod(uNoise, vec2(az * 3.0, 0.31), 0.0).b;
    float h = (0.02 + 0.16 * smoothstep(0.35, 0.8, bank)) * uWaterP.z;
    float inBank = (1.0 - smoothstep(h * 0.4, h + 0.03, R.y)) * min(1.0, uWaterP.z * 1.4) * (1.0 - seen);
    sky = mix(sky, uShoreCol * (0.7 + 0.6 * bank), inBank);
    open *= 1.0 - inBank;
  }

  vec3 body = uBody * (uSkyColor + uSunColor * max(uSunDir.y, 0.0) * 0.6) * (0.95 + 0.1 * broad + dot(a, vh) * 0.8);
  vec3 c = mix(body, sky, F);
  if (uWaterP.w > 0.0) {
    vec2 g = texture2D(uNoise, p * 0.61 + uTime * vec2(-0.05, 0.04)).rg - 0.5;
    vec3 G = reflect(-V, normalize(vec3(s.x + g.x * 0.35, 1.0, s.y + g.y * 0.35)));
    float sp = max(dot(G, uSunDir), 0.0);
    c += uSunColor * (pow(sp, 1200.0) * 3.0 * fade + pow(max(dot(R, uSunDir), 0.0), 80.0) * 0.04) * uWaterP.w * open;
  }
  if (uBankR.w > 0.0 && dist < 250.0) {
    vec2 bu = (vWorld.xz - uBankR.xy) * uBankR.z;
    float bank = textureLod(uBank, bu, 0.0).r;
    if (bank > 0.02) {
      // The visible waterline sits a little out from the baked edge.
      float n = texture2D(uNoise, p * 0.11 + uTime * 0.01).a;
      float lap = 0.5 + 0.5 * sin(bank * 40.0 + uTime * 1.6 + n * 5.0);
      float nearK = (1.0 - smoothstep(120.0, 250.0, dist)) * (1.0 - smoothstep(0.44, 0.5, max(abs(bu.x - 0.5), abs(bu.y - 0.5))));
      float foam = smoothstep(0.15, 0.24, bank + (n - 0.5) * 0.12) * (0.6 + 0.4 * lap) * nearK;
      c = mix(c, (uSkyColor + uSunColor * 0.5) * 0.85, foam * 0.7 * (1.0 - 0.8 * uNight));
    }
  }
  c = mix(c, uFogColor, smoothstep(uFogRange.x, uFogRange.y, vDepth));
  gl_FragColor = vec4(c, uMark.x > 0.0 ? 1.0 - phoneGlow(c, uMark.y) * uMark.x : 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Water {
  readonly material: THREE.ShaderMaterial;
  readonly u;

  constructor(sky: SkyUniforms) {
    this.u = {
      ...sky, uBody: { value: new THREE.Vector3() }, uShoreCol: { value: new THREE.Vector3() }, uWaterP: { value: new THREE.Vector4() }, uFlow: { value: new THREE.Vector4() }, uMark: { value: new THREE.Vector2() }, uBank: { value: sky.uNoise.value }, uBankR: { value: new THREE.Vector4() },
      uProbeA: { value: sky.uNoise.value }, uProbeB: { value: sky.uNoise.value }, uProbeP: { value: new THREE.Vector4() }, uProbeQ: { value: new THREE.Vector4(0, 0, 300, 0) },
    };
    this.material = new THREE.ShaderMaterial({ name: 'phone-water', uniforms: { ...this.u }, vertexShader: VERT, fragmentShader: FRAG, fog: false });
    this.material.userData.shared = true;
  }

  setShore(m: { texture: THREE.Texture; rect: THREE.Vector4 } | null) {
    if (m) { this.u.uBank.value = m.texture; this.u.uBankR.value.copy(m.rect); }
    else { this.u.uBank.value = this.u.uNoise.value; this.u.uBankR.value.w = 0; }
  }

  bind(p: WaterProbe | null) {
    const U = this.material.uniforms;
    const src = p ? p.uniforms : this.u;
    U.uProbeA = src.uProbeA; U.uProbeB = src.uProbeB; U.uProbeP = src.uProbeP; U.uProbeQ = src.uProbeQ;
    this.material.uniformsNeedUpdate = true;
  }

  apply(L: Look, exposure = L.exposure) {
    const w = L.water, u = this.u;
    u.uBody.value.set(...w.body);
    // After dark the body of water sees far less of the key light than the floodlit road.
    u.uBody.value.multiplyScalar(1 - 0.6 * L.night);
    const day = 1 - L.night;
    u.uShoreCol.value.set(
      (L.sky[0] + L.sun[0] * 0.25 * day) * 0.22 + L.horizon[0] * 0.12,
      (L.sky[1] + L.sun[1] * 0.25 * day) * 0.25 + L.horizon[1] * 0.12,
      (L.sky[2] + L.sun[2] * 0.25 * day) * 0.2 + L.horizon[2] * 0.12,
    ).multiplyScalar(1 - 0.8 * L.night);
    u.uWaterP.value.set(0.3 * w.chop * (1 + L.rain * 0.6), w.mirror, w.shore, day * (1 - L.overcast));
    u.uFlow.value.set(w.flow[0], w.flow[1], 1 / exposure, 0.9 + 0.8 * L.night);
  }

  makePlane(y: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000, 8, 8).rotateX(-Math.PI / 2), this.material);
    m.name = 'water';
    m.position.y = y;
    m.userData.surface = true;
    m.frustumCulled = false;
    m.renderOrder = 10;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    return m;
  }
}
