import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { tuning } from '../../../sim/kart';

// Speed effects folded into the output pass, so they cost no extra render target.
const PRELUDE = /* glsl */ `
uniform float uBlur;
uniform float uLines;
uniform float uTime;
uniform float uAspect;
uniform float uVignette;
uniform vec2 uFocus;

float sgHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

vec4 sgSample(sampler2D tex, vec2 uv) {
  vec4 c = texture2D(tex, uv);
  vec2 d = uv - uFocus;
  vec2 da = vec2(d.x * uAspect, d.y);
  float r = length(da) / (0.5 * uAspect);
  if (uBlur > 0.0005) {
    // Keep the kart and the road ahead sharp.
    float m = smoothstep(0.25, 1.05, r);
    vec2 stepUv = d * (uBlur * m / 7.0);
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 acc = c.rgb;
    for (int i = 1; i < 8; i++) acc += min(texture2D(tex, uv - stepUv * (float(i) - j)).rgb, vec3(8.0));
    c.rgb = acc / 8.0;
  }
  return c;
}

vec3 sgOverlay(vec3 col, vec2 uv) {
  vec2 d = uv - uFocus;
  vec2 da = vec2(d.x * uAspect, d.y);
  float r = length(da) / (0.5 * uAspect);
  col *= 1.0 - uVignette * smoothstep(0.55, 1.35, r);
  if (uLines > 0.002) {
    float ang = atan(da.y, da.x) / 6.2831853 + 0.5;
    float rr = length(uv - uFocus) * 1.6;
    float cells = 220.0;
    float id = floor(ang * cells);
    float f = abs(fract(ang * cells) - 0.5);
    float ph = uTime * 5.0 + sgHash(id) * 13.0;
    float seed = id + floor(ph) * 7.13;
    float on = step(0.8, sgHash(seed));
    float head = 0.55 + 0.7 * fract(ph) + 0.15 * sgHash(seed + 1.7);
    float along = smoothstep(head - 0.28, head, rr) * (1.0 - smoothstep(head, head + 0.04, rr));
    float streak = on * along * (1.0 - smoothstep(0.0, 0.22, f)) * smoothstep(0.62, 0.95, rr) * smoothstep(0.4, 0.7, r);
    col += vec3(streak * uLines);
  }
  return col;
}
`;

export interface StagePost {
  render(dt: number, speedFx: number, focus?: THREE.Vector2): void;
  setSize(w: number, h: number, pixelRatio: number): void;
  dispose(): void;
}

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number): StagePost {
  const t0 = tuning.stage;
  const pr = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(w * pr, h * pr, {
    type: THREE.HalfFloatType,
    samples: Math.min(t0.msaaSamples, renderer.capabilities.maxSamples),
  });
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w * pr, h * pr), t0.bloomStrength, t0.bloomRadius, t0.bloomThreshold);
  const out = new OutputPass();
  const u = {
    uBlur: { value: 0 },
    uLines: { value: 0 },
    uTime: { value: 0 },
    uAspect: { value: w / Math.max(1, h) },
    uVignette: { value: t0.vignette },
    uFocus: { value: new THREE.Vector2(0.5, 0.55) },
  };
  Object.assign(out.uniforms, u);
  out.material.fragmentShader = out.material.fragmentShader
    .replace('void main() {', `${PRELUDE}\nvoid main() {`)
    .replace('texture2D( tDiffuse, vUv )', 'sgSample( tDiffuse, vUv )')
    .replace(/}\s*$/, 'gl_FragColor.rgb = sgOverlay(gl_FragColor.rgb, vUv);\ngl_FragColor.a = 1.0;\n}\n');
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(out);

  let fx = 0;
  let time = 0;
  return {
    render(dt, speedFx, focus) {
      const t = tuning.stage;
      time = (time + dt) % 1000;
      const goal = Math.min(1, Math.max(0, speedFx || 0));
      fx += (goal - fx) * (1 - Math.exp(-t.speedFxResponse * dt));
      bloom.enabled = t.bloomStrength > 0;
      bloom.strength = t.bloomStrength;
      bloom.radius = t.bloomRadius;
      bloom.threshold = t.bloomThreshold;
      u.uBlur.value = fx * t.speedBlur;
      u.uLines.value = fx * t.speedLines;
      u.uTime.value = time;
      u.uVignette.value = t.vignette;
      if (focus) u.uFocus.value.copy(focus);
      composer.render(dt);
    },
    setSize(cw, ch, ratio) {
      composer.setPixelRatio(ratio);
      composer.setSize(cw, ch);
      u.uAspect.value = cw / Math.max(1, ch);
    },
    dispose() {
      renderPass.dispose();
      bloom.dispose();
      out.dispose();
      composer.dispose();
    },
  };
}
