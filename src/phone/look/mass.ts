import * as THREE from 'three';
import { OnlyDraw, ScreenPass, depthTarget, dropTarget, screenMaterial, type Caster } from './target';

/** Radii in metres over which surrounding heights are averaged. */
const NEAR = 6, MID = 18, FAR = 50;
const SPAN = 320;

/** Reads the baked mass field. `plMassR`: x0, z0, 1/size, on. `plMassY`: y0, span, texel metres, shadow strength. */
export const MASS_GLSL = /* glsl */ `
uniform sampler2D plMass;
uniform vec4 plMassR, plMassY;
uniform vec2 plMassSun; // horizontal direction toward the sun
vec4 plMassAt(vec2 p) {
  vec4 v = textureLod(plMass, (p - plMassR.xy) * plMassR.z, 0.0);
  return plMassY.x + v * v * plMassY.y;
}
float plMassIn(vec2 p) {
  vec2 e = abs((p - plMassR.xy) * plMassR.z - 0.5);
  return (1.0 - smoothstep(0.44, 0.5, max(e.x, e.y))) * plMassR.w;
}
// Share of the sky seen from p, judging by how far the surroundings rise above it.
float plOpen(vec3 p, vec3 n) {
  vec2 q = p.xz + n.xz * (plMassY.z + 0.3);
  vec4 h = plMassAt(q);
  vec3 e = max(h.gba - p.y, 0.0);
  // A wall's own building fills part of that horizon; discount it.
  float wall = 1.0 - abs(n.y);
  e = max(e - wall * min(e, vec3(0.4) * vec3(${(NEAR * 3).toFixed(1)}, ${(MID * 3).toFixed(1)}, ${(FAR * 3).toFixed(1)})) * 0.6, 0.0);
  e /= vec3(${NEAR.toFixed(1)}, ${MID.toFixed(1)}, ${FAR.toFixed(1)});
  // sin of the horizon angle
  e = e / sqrt(1.0 + e * e);
  float o = 1.0 - (1.0 - e.x * 0.8) * (1.0 - e.y * 0.5) * (1.0 - e.z * 0.35);
  return 1.0 - o * 0.7 * plMassIn(q);
}
float plMassLit(vec3 p, vec3 n) {
  vec2 q = p.xz + n.xz * plMassY.z * 1.5 + plMassSun * plMassY.z;
  float s = plMassAt(q).r;
  float soft = 1.0 + plMassY.z * 1.5;
  return mix(1.0, smoothstep(-soft, soft * 0.5, p.y - s + 0.8), plMassIn(q) * plMassY.w);
}
`;

const HEAD = /* glsl */ `
uniform highp sampler2D tDepth;
uniform vec4 uH; // x top, y depth span, z y0, w span
varying vec2 vUv;
float hAt(vec2 uv) { return max(uH.x - textureLod(tDepth, vec2(uv.x, 1.0 - uv.y), 0.0).x * uH.y, uH.z + 1.0); }
`;

const BAKE = HEAD + /* glsl */ `
uniform vec4 uSun; // xy step per metre in uv, z rise per metre, w on
uniform vec2 uK;   // x uv per metre, y texel uv
uniform float uShore;
// Mean over directions of the highest ground within R: the horizon around this point.
float ring(float R, float h0) {
  float s = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854 + 0.3;
    vec2 d = vec2(cos(a), sin(a)) * R * uK.x;
    float top = h0;
    for (int j = 1; j <= 4; j++) {
      float f = float(j) * 0.25;
      // Nearer occluders count for more.
      top = max(top, h0 + min(hAt(vUv + d * f) - h0, R * 3.0) * (1.15 - 0.4 * f));
    }
    s += top;
  }
  return s / 8.0;
}
void main() {
  float h0 = hAt(vUv);
  float sh = h0;
  if (uSun.w > 0.0) {
    float t = 0.0;
    float dt = uK.y / uK.x;
    for (int i = 0; i < 128; i++) {
      t += max(dt, t * 0.02);
      sh = max(sh, hAt(vUv + uSun.xy * t) - t * uSun.z);
    }
  }
  float shore = 0.0;
  if (uSun.w <= 0.0) {
    // Without shadows the first channel holds nearness to the bank, for foam on the water.
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      vec2 d = vec2(cos(a), sin(a)) * uK.x;
      shore += step(uShore, hAt(vUv + d * 3.0)) * 0.5 + step(uShore, hAt(vUv + d * 6.5)) * 0.5;
    }
    shore /= 12.0;
  }
  vec4 v = vec4(sh, ring(${NEAR.toFixed(1)}, h0), ring(${MID.toFixed(1)}, h0), ring(${FAR.toFixed(1)}, h0));
  gl_FragColor = sqrt(clamp((v - uH.z) / uH.w, 0.0, 1.0));
  if (uSun.w <= 0.0) gl_FragColor.r = shore;
}`;

const SOFT = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uT;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv);
  vec3 s = c.gba * 2.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7854;
    s += texture2D(tSrc, vUv + vec2(cos(a), sin(a)) * uT * (i % 2 == 0 ? 1.5 : 3.0)).gba;
  }
  float r = c.r * 2.0 + texture2D(tSrc, vUv + uT * vec2(1.0, 1.0)).r + texture2D(tSrc, vUv + uT * vec2(-1.0, 1.0)).r
    + texture2D(tSrc, vUv + uT * vec2(1.0, -1.0)).r + texture2D(tSrc, vUv - uT).r;
  gl_FragColor = vec4(r / 6.0, s / 10.0);
}`;

/**
 * A top-down record of the buildings around a track, drawn once when the race loads.
 * r: height below which the sun is hidden. g, b, a: mean horizon height around the point
 * at three scales, from which openness to the sky follows at any height.
 */
export class MassField {
  readonly target: THREE.WebGLRenderTarget;
  readonly rect = new THREE.Vector4();
  readonly y = new THREE.Vector4();
  readonly sun = new THREE.Vector2();

  constructor(r: THREE.WebGLRenderer, scene: THREE.Scene, casters: Caster[], cx: number, cz: number, size: number, y0: number, sun: THREE.Vector3 | null, n = 1024, water = y0 + 1) {
    const top = y0 + SPAN + 40, bottom = y0 - 20;
    const cam = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0, top - bottom);
    // Looking down, image up runs along -z; the bake turns it to +z.
    cam.position.set(cx, top, cz); cam.up.set(0, 0, -1); cam.lookAt(cx, bottom, cz); cam.updateMatrixWorld(true);
    const depth = depthTarget(n, false);
    new OnlyDraw().draw(r, scene, cam, depth, casters.map((c) => c.o), true);

    const mk = () => new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const tmp = mk();
    this.target = mk();
    const hl = sun ? Math.hypot(sun.x, sun.z) : 0;
    if (sun && hl > 1e-3) this.sun.set(sun.x / hl, sun.z / hl);
    const bake = screenMaterial('phone-mass-bake', BAKE, {
      tDepth: { value: depth.depthTexture }, uH: { value: new THREE.Vector4(top, top - bottom, y0, SPAN) },
      uSun: { value: new THREE.Vector4(this.sun.x / size, this.sun.y / size, sun ? sun.y / Math.max(hl, 1e-3) : 1, sun ? 1 : 0) },
      uK: { value: new THREE.Vector2(1 / size, 1 / n) }, uShore: { value: Math.max(water, y0 + 1) + 0.6 },
    });
    const soft = screenMaterial('phone-mass-soft', SOFT, { tSrc: { value: tmp.texture }, uT: { value: new THREE.Vector2(1 / n, 1 / n) } });
    const pass = new ScreenPass(r), prev = r.getRenderTarget();
    pass.draw(bake, tmp); pass.draw(soft, this.target);
    r.setRenderTarget(prev);
    dropTarget(depth); tmp.dispose(); bake.dispose(); soft.dispose(); pass.dispose();
    this.rect.set(cx - size / 2, cz - size / 2, 1 / size, 1);
    this.y.set(y0, SPAN, size / n, sun ? 1 : 0);
  }

  get texture() { return this.target.texture; }
  dispose() { this.target.dispose(); }
}
