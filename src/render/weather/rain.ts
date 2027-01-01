import * as THREE from 'three';
import { cityLightGlsl } from '../lighting/city';
import { bindSharedUniforms, fogGlsl } from '../lighting/shared';
import type { QualityTier } from '../lighting/shared';
import { rand } from './noise';
import { COMMON_GLSL, TEX } from './wetness';

export const BUDGETS: Record<QualityTier, { drops: number; splashes: number; sheets: number }> = {
  low: { drops: 8000, splashes: 700, sheets: 1 },
  medium: { drops: 16000, splashes: 1400, sheets: 2 },
  high: { drops: 24000, splashes: 2000, sheets: 2 },
  ultra: { drops: 32000, splashes: 2800, sheets: 3 },
};

export const FALL_SPEED = 9;
/** Multiple of every drop volume divided by the smallest speed step. */
export const DRIFT_PERIOD = 768;

const UNIFORMS = /* glsl */ `
uniform float uAmount;
uniform vec3 uCam;
uniform vec3 uCenter;
uniform vec3 uDrift;
uniform vec3 uWindVel;
uniform vec3 uCamVel;
uniform float uShutter;
uniform vec2 uLayer[3];

// Water in the air gathers light from a wide cone, mostly sky and horizon.
vec3 skyScatter() {
  vec3 amb = mix(srSkyColor, srHorizonColor, 0.55);
  amb += srLightColor * srLightIntensity * 0.03 * (1.0 - srOvercast * 0.8);
  return amb + vec3(0.7, 0.78, 1.0) * srLightning * 0.8 / max(srExposure, 1.0);
}
`;

const DROP_VERT = /* glsl */ `
attribute vec4 aSeed;
varying vec2 vUv;
varying vec4 vCol;
${UNIFORMS}
void main() {
  // Two nested volumes: a dense near one and a sparser middle distance.
  float outer = step(0.6, fract(aSeed.w * 7.13));
  vec3 box = mix(vec3(16.0, 12.0, 16.0), vec3(48.0, 24.0, 48.0), outer);
  float speed = 0.875 + 0.125 * floor(fract(aSeed.w * 13.7) * 3.0);
  vec3 rel = mod(aSeed.xyz * box + uDrift * speed - uCenter + box * 0.5, box) - box * 0.5;
  vec3 head = uCenter + rel;
  float dist = distance(head, cameraPosition);

  vec4 h = projectionMatrix * viewMatrix * vec4(head, 1.0);
  vec3 edge = 1.0 - smoothstep(vec3(0.36), vec3(0.5), abs(rel) / box);
  float a = min(edge.x, min(edge.y, edge.z)) * smoothstep(1.2, 3.5, dist) * (1.0 - srSecondary);
  a *= 1.0 - smoothstep(uAmount * 1.1 - 0.05, uAmount * 1.1 + 0.05, aSeed.w);
  if (outer > 0.5) a *= smoothstep(5.0, 9.0, dist);
  vec2 ndc = h.xy / max(h.w, 1e-3);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (a < 0.02 || h.w < 0.5 || abs(ndc.x) > 1.3 || abs(ndc.y) > 1.3) return;

  vec4 cell = srWxCell(head.xz);
  if ((cell.a > 0.99 && head.y < cell.b && srWxInMap(head.xz) > 0.0) || srWxShelter(head, 0.0) > 0.5) return;

  vec3 jit = srWxHash3(aSeed.xyz * 4096.0);
  vec3 vel = (uWindVel + (jit - 0.5) * vec3(1.6, 1.0, 1.6)) * speed;
  vec3 streak = (vel - uCamVel) * uShutter * (0.7 + 0.6 * jit.x) * mix(1.0, 1.25, outer);
  float len = max(length(streak), 1e-3);
  streak *= min(len, dist * 0.09) / len;

  vec4 t = projectionMatrix * viewMatrix * vec4(head - streak, 1.0);
  if (t.w < 0.4 || srWxShelter(head - streak, 0.0) > 0.5) return;
  vec2 aspect = vec2(srViewport.x * srViewport.w, 1.0);
  vec2 dir = (h.xy / h.w - t.xy / t.w) * aspect;
  float sl = length(dir);
  dir = sl > 1e-5 ? dir / sl : vec2(0.0, 1.0);

  // Never thinner than about a pixel and a half; trade width for coverage so streaks stay stable.
  float px = 2.0 * srViewport.w;
  float width = 0.0035 * (0.6 + 0.9 * jit.y * jit.y + jit.z * 0.3);
  float wNdc = width * projectionMatrix[1][1] / h.w;
  float wMin = 1.5 * px;
  float cover = clamp(sqrt(wNdc / wMin) * 1.3, 0.3, 1.0);
  vec4 c = mix(t, h, position.y);
  c.xy += vec2(-dir.y, dir.x) * position.x * max(wNdc, wMin) / aspect * c.w;
  gl_Position = c;
  vUv = position.xy;

  // Energy spreads along longer streaks; drops vary a lot in apparent brightness.
  float energy = clamp(0.4 / sqrt(max(len, 0.1)), 0.5, 1.0);
  float vary = 0.35 + 1.3 * jit.z * jit.z;
  float k = a * cover * energy * vary;
  // At speed, thin out the foreground over the road so the racing line stays clear.
  float rush = smoothstep(8.0, 35.0, length(uCamVel));
  k *= mix(1.0, mix(0.35, 0.85, smoothstep(-0.6, 0.3, ndc.y)), rush);
  float alpha = 0.3 * k * mix(1.0, 0.75, outer);
  vCol = vec4(skyScatter() * 1.5 * alpha + srCityIrradiance(head) * 0.032 * k, alpha * 0.5);
}
`;

const DROP_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float across = 1.0 - vUv.x * vUv.x;
  float along = smoothstep(0.0, 0.55, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
  gl_FragColor = vCol * (across * along);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SPLASH_VERT = /* glsl */ `
attribute vec4 aSeed;
varying vec2 vUv;
varying vec3 vCol;
varying vec2 vLife;
${UNIFORMS}
void main() {
  const float R = 12.0;
  float tt = srTime * (3.0 + aSeed.z * 2.5) + aSeed.w * 10.0;
  float cyc = mod(floor(tt), 4096.0), age = fract(tt) / 0.6;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (age > 1.0 || aSeed.w > uAmount * 1.1 || srSecondary > 0.5) return;
  vec3 h = srWxHash3(vec3(aSeed.xy * 1000.0, cyc));
  vec2 rel = mod(h.xy * R * 2.0 - uCenter.xz + R, 2.0 * R) - R;
  vec2 xz = uCenter.xz + rel;
  vec4 cell = srWxCell(xz);
  vec3 p = vec3(xz.x, cell.b - 0.01, xz.y);
  float a = step(0.99, cell.a) * srWxInMap(xz) * (1.0 - smoothstep(0.6, 1.0, max(abs(rel.x), abs(rel.y)) / R));
  float dist = max(distance(p, cameraPosition), 1e-3);
  a *= (1.0 - srWxShelter(p + vec3(0.0, 0.1, 0.0), 0.0)) * smoothstep(1.5, 4.0, dist);
  if (a < 0.02) return;
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) + 1e-5);
  float size = (0.05 + 0.06 * h.z) * (1.0 + dist * 0.05);
  vec3 w = p + right * position.x * size + vec3(0.0, position.y * size, 0.0);
  // Pull toward the eye so the crown is not swallowed by sloped ground.
  w += (cameraPosition - w) / dist * 0.15;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  vUv = position.xy;
  vLife = vec2(age, h.z);
  vCol = (skyScatter() * 0.4 + srCityIrradiance(p + vec3(0.0, 0.3, 0.0)) * 0.07) * a;
}
`;

const SPLASH_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
varying vec2 vLife;
float drop(vec2 p, float t, float vx, float vy, float r) {
  vec2 c = vec2(vx * t, vy * t - 2.4 * t * t);
  vec2 d = (p - c) / (r * vec2(1.0, 1.4));
  return (1.0 - smoothstep(0.2, 1.0, length(d))) * step(-0.05, c.y);
}
void main() {
  float t = 0.12 + vLife.x * 0.88, s = fract(vLife.y * 7.0);
  vec2 p = vec2(vLife.y > 0.5 ? vUv.x : -vUv.x, vUv.y);
  float m = drop(p, t, -0.9, 1.5 + s, 0.12) + drop(p, t, 0.5 + s * 0.5, 2.3 - s * 0.6, 0.11) + drop(p, t, -0.35 + s * 0.3, 2.6, 0.12) + drop(p, t, 0.3, 1.6 + s, 0.1);
  // Puff of spray at the moment of impact.
  vec2 q = vec2(p.x / (0.3 + t * 0.7), p.y / (0.25 + t * 0.3));
  m = m * 0.8 + (1.0 - smoothstep(0.0, 1.0, length(q))) * (1.0 - smoothstep(0.1, 0.7, t)) * 0.6;
  gl_FragColor = vec4(vCol * min(m, 1.3) * (1.0 - vLife.x), 0.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SHEET_VARY = /* glsl */ `
varying vec3 vWorld;
varying vec2 vAng;
varying float vLayer;
varying vec3 vLamp;
varying vec3 vFog;
${UNIFORMS}`;

const SHEET_VERT = SHEET_VARY + /* glsl */ `
void main() {
  float L = uLayer[int(position.z)].x;
  float y = uCam.y + mix(-0.25, 0.6, position.y) * L;
  vec2 o = vec2(position.x, uv.x);
  vec3 w = vec3(uCam.x + o.x * L, y, uCam.z + o.y * L);
  vWorld = w; vAng = o; vLayer = position.z;
  vLamp = srCityIrradiance(w);
  vFog = wxFogColor(w);
  gl_Position = srSecondary > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const SHEET_FRAG = SHEET_VARY + /* glsl */ `
void main() {
  float layer = floor(vLayer + 0.5);
  vec2 L = uLayer[int(layer)];
  float rel = (vWorld.y - uCam.y) / L.x;
  float ang = atan(vAng.y, vAng.x) * 0.15915494 + 0.5 + rel * 0.02;
  float fall = vWorld.y / 32.0 - uDrift.y / 32.0 * (1.0 - layer * 0.25);
  float s1 = srWxNoise(vec2(ang * L.x * 2.0, fall)).g;
  float s2 = srWxNoise(vec2(ang * L.x + 0.4, fall + 0.3)).r;
  float streak = smoothstep(0.45, 1.0, s1 * 0.5 + s2 * 0.5);
  // Gust curtains drift through the world.
  float gust = smoothstep(0.25, 0.95, srWxNoise(vWorld.xz / 384.0 - uDrift.xz / 384.0 + layer * 0.37).r);
  float fade = smoothstep(0.0, L.x * 0.12, vWorld.y - srWxCfg.x) * smoothstep(-0.25, -0.1, rel) * (1.0 - smoothstep(0.15, 0.55, rel));
  float a = uAmount * L.y * fade * (1.0 - srWxShelter(vWorld, 0.0)) * (0.3 + 0.7 * gust);
  float mist = a * (0.6 + 0.8 * streak);
  gl_FragColor = vec4(vFog * mist + vLamp * 0.03 * a, mist);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function premultiplied(): THREE.ShaderMaterialParameters {
  return {
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  };
}

function quads(n: number, seed: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const s = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) s[i * 4 + k] = rand(seed * 1000003 + i, k);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
  return g;
}

function shells(layers: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const SEG = 64, ROWS = 8;
  for (let l = layers - 1; l >= 0; l--) {
    const b = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      for (let r = 0; r <= ROWS; r++) { pos.push(Math.cos(a), r / ROWS, l); uv.push(Math.sin(a), 0); }
    }
    for (let i = 0; i < SEG; i++) for (let r = 0; r < ROWS; r++) {
      const k = b + i * (ROWS + 1) + r, n = k + ROWS + 1;
      idx.push(k, n, k + 1, k + 1, n, n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Shared declarations for rain shaders. Build after every subsystem has initialised. */
function weatherHead(): string {
  const fog = fogGlsl();
  const own = fog.includes(` ${TEX};`) ? '' : `\nuniform highp sampler2DArray ${TEX};\n`;
  const color = fog.includes('srFogSky') ? 'srFogSky(normalize(p - cameraPosition))' : 'srHorizonColor';
  return `${fog}${cityLightGlsl(fog)}${own}
vec3 wxFogColor(vec3 p) { return ${color} + vec3(0.6, 0.7, 1.0) * srLightning * 0.08 / max(srExposure, 1.0); }
${COMMON_GLSL}`;
}

function makeUniforms() {
  return bindSharedUniforms({
    uAmount: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uCenter: { value: new THREE.Vector3() },
    uDrift: { value: new THREE.Vector3() },
    uWindVel: { value: new THREE.Vector3(0, -FALL_SPEED, 0) },
    uCamVel: { value: new THREE.Vector3() },
    uShutter: { value: 1 / 30 },
    uLayer: { value: [new THREE.Vector2(28, 0.05), new THREE.Vector2(60, 0.08), new THREE.Vector2(128, 0.1)] },
  });
}

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

export class Precipitation {
  readonly group = new THREE.Group();
  readonly uniforms = makeUniforms();
  private drops: THREE.InstancedBufferGeometry;
  private splashes: THREE.InstancedBufferGeometry;
  private sheets: Part;

  constructor() {
    const head = weatherHead();
    const mk = (name: string, g: THREE.BufferGeometry, v: string, f: string, order: number) => {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...premultiplied(), uniforms: this.uniforms, vertexShader: head + v, fragmentShader: head + f }));
      m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order;
      m.raycast = () => {};
      this.group.add(m);
      return m;
    };
    this.group.name = 'weather';
    this.group.visible = false;
    this.group.matrixAutoUpdate = false;
    this.drops = quads(BUDGETS.ultra.drops, 1);
    this.splashes = quads(BUDGETS.ultra.splashes, 2);
    this.sheets = mk('rain-sheets', shells(2), SHEET_VERT, SHEET_FRAG, 20);
    mk('rain-splashes', this.splashes, SPLASH_VERT, SPLASH_FRAG, 21);
    mk('rain-drops', this.drops, DROP_VERT, DROP_FRAG, 22);
  }

  setQuality(t: QualityTier): void {
    const b = BUDGETS[t] ?? BUDGETS.medium;
    this.drops.instanceCount = b.drops;
    this.splashes.instanceCount = b.splashes;
    this.sheets.geometry.dispose();
    this.sheets.geometry = shells(b.sheets);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of this.group.children as Part[]) { m.geometry.dispose(); m.material.dispose(); }
  }
}
