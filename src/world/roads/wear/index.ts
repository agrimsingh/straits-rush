import * as THREE from 'three';
import type { LayerHost, LayerView, Quality } from '../kit/layer';
import { loadDecals, waitForDecals } from './atlas';
import { D, SOLID_DECALS } from './decals';
import { GUTTER_W, K } from './kinds';
import { wearNoise } from './noise';

const SOLID = SOLID_DECALS.map((i) => `id == ${i}`).join(' || ');

const VERT = /* glsl */ `
attribute vec2 surf;
attribute vec4 color;
varying vec2 vUv;
varying vec2 vK;
varying vec4 vC;
varying vec3 vView;
void main() {
  vUv = uv; vK = surf; vC = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
  gl_Position = projectionMatrix * mv;
  // Same trick as the markings, pulled a little less so paint stays in front.
  float L = max(length(mv.xyz), 0.01);
  vec4 q = projectionMatrix * vec4(mv.xyz * max(0.5, 1.0 - (0.1 + L * 0.005) / L), 1.0);
  gl_Position.z = q.z / q.w * gl_Position.w;
}`;

/** Per tier: reach of the fine noise, of rubber grain, and of decals, in metres. */
const REACH: Record<Quality, [number, number, number, number]> = { low: [0, 0, 60, 100], medium: [0, 0, 70, 110], high: [20, 0, 80, 120], ultra: [50, 30, 120, 170] };
const gl = (v: number) => v.toFixed(1);

const frag = (q: Quality) => { const [fine, rub, dec, rib] = REACH[q] ?? REACH.medium; return /* glsl */ `
uniform sampler2D wNoise;
uniform float rdNight;
uniform float rdWet;
uniform float wGamma;
uniform sampler2DArray wDecals;
uniform float wDecalsOn;
varying vec2 vUv;
varying vec2 vK;
varying vec4 vC;
varying vec3 vView;
const vec3 DUST = vec3(1.07, 1.045, 1.01);

float band(float d, float hw, float w) { return clamp((min(d + w * 0.5, hw) - max(d - w * 0.5, -hw)) / w, 0.0, 1.0); }
float bell(float x) { x = max(1.0 - x * x, 0.0); return x * x; }

void main() {
  int k = int(vK.x + 0.5);
  vec2 uv = vUv;
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  float fu = max(length(vec2(gx.x, gy.x)), 0.003), fv = max(length(vec2(gx.y, gy.y)), 0.003);
  float dist = length(vView), graze = 1.0 - clamp(abs(vView.y) / dist, 0.0, 1.0);
  graze *= graze * graze;
  float shine = graze * (0.12 + 0.3 * rdNight);${fine ? ` shine *= 0.6;` : ''}

  if (k == ${K.decal} || k == ${K.ribbon}) {
    int id = int(vK.y + 0.5);
    if (id >= 32) { id -= 32; uv = uv.yx; gx = gx.yx; gy = gy.yx; }
    if (k == ${K.decal}) uv = clamp(uv, 0.004, 0.996);
    vec4 t = textureGrad(wDecals, vec3(uv, float(id)), gx, gy);
    vec3 g = t.rgb * 2.0;
    if (${SOLID}) {
      g = clamp(t.rgb / vC.g, 0.08, 1.95);
      if (id == ${D.utility}) g *= 0.72;
      else if (id < ${D.ravel}) g = mix(vec3(1.0), g, 0.8) * (1.0 + shine * 0.4);
      else g = mix(vec3(dot(g, vec3(0.333))), g, 0.7) * 0.8;
    }
    float fade = k == ${K.decal} ? 1.0 - smoothstep(${gl(dec * 0.55)}, ${gl(dec)}, dist) : 1.0 - smoothstep(${gl(rib * 0.56)}, ${gl(rib)}, dist);
    // City roads are swept and resurfaced often: keep marks faint. Covers and contact shading stay as they are.
    if (id == ${D.ravel} || id == ${D.fatigue}) g = mix(vec3(1.0), g, 0.35);
    else if (id >= ${D.ravel} && id != ${D.contact}) g = mix(vec3(1.0), g, ${fine ? `id == ${D.gutter} ? 0.4 : 0.5` : '0.5'});
    vec3 o = clamp(mix(vec3(1.0), g, t.a * vC.r * wDecalsOn * fade * (1.0 - 0.2 * rdWet)), 0.05, 1.95);
    if (wGamma < 1.0) o = sqrt(o);
    gl_FragColor = vec4(o * 0.5, 1.0);
    return;
  }

  vec2 su = vec2(uv.x + vC.a * 7.0, uv.y);
  const vec2 S0 = vec2(0.16, 0.035), S1 = vec2(0.37, 0.23);
  vec4 a = textureGrad(wNoise, su * S0, gx * S0, gy * S0);
  vec4 b = dist < ${gl(fine)} ? textureGrad(wNoise, su * S1 + 0.37, gx * S1, gy * S1) : vec4(a.g, a.r, 0.1, 0.5);
  vec3 f = vec3(1.0);

  if (k == ${K.lane} || k == ${K.scuff}) {
    float x = uv.x + (a.r - 0.5) * 0.6, ax = abs(x);
    float tr = bell((ax - 0.82) / 0.62), mid = bell(x / 0.6);
    float str = vC.r * (0.6 + 0.6 * a.r);
    float streak = 0.88 + 0.24 * a.g;
    float ed = 1.0 - smoothstep(vK.y - 0.35, vK.y, abs(uv.x));
    // Tyres lay rubber and polish stone; dust and drips collect between the wheels.
    f *= 1.0 - bell((ax - 0.82) / 0.75) * str * streak * 0.22;
    f *= 1.0 + tr * str * shine * (0.3 + 0.4 * rdNight);
${rub ? `    if (wDecalsOn > 0.5 && dist < ${gl(rub)} && tr > 0.02) {
      const vec2 SR = vec2(0.45, 0.12);
      vec3 rub = textureGrad(wDecals, vec3(su * SR, ${D.rubber}.0), gx * SR, gy * SR).rgb * 2.0;
      f *= mix(vec3(1.0), rub, 0.25 * tr * str * (1.0 - smoothstep(${gl(rub * 0.55)}, ${gl(rub)}, dist)));
    }` : ''}
    // dust gathers along the lane edges
    f *= 1.0 + (1.0 - tr) * (1.0 - mid) * vC.r * vec3(0.06, 0.056, 0.05);
    if (k == ${K.lane}) {
      float q = vC.g * (0.7 + 0.6 * a.r);
      f = mix(f, f * DUST * 1.04, clamp(mid * str * streak * (1.0 - q), 0.0, 1.0));
      f = mix(f, f * DUST, (1.0 - tr) * (1.0 - mid) * vC.r * 0.6);
      float oil = clamp(mid * (q * 1.2 + vC.b * 0.3) * (0.4 + 1.2 * b.r) - 0.1, 0.0, 1.0);
      oil = max(oil, vC.b * bell(x / 0.55) * (0.2 + 0.6 * b.r));
      f *= mix(vec3(1.0), vec3(0.66, 0.65, 0.64), min(oil, 1.0) * 0.85);
      f *= 1.0 - b.b * mid * (0.06 + 0.3 * q);
      // braking rubber ahead of the line
      float rub = q * bell((ax - 0.85) / 0.45) * smoothstep(0.3, 0.75, a.g * 0.6 + b.g * 0.4);
      f *= 1.0 - rub * 0.14;
    } else {
      f *= 1.0 - vC.g * str * streak * bell(x / 1.4) * 0.12;
    }
    f = mix(vec3(1.0), f, ed * 0.85);
  } else if (k == ${K.line}) {
    // Racing line: two broad rubbered tracks that merge into one dark band, heavier under braking.
    float x = uv.x + (a.r - 0.5) * 1.2, ax = abs(x);
    float band2 = bell(x / 2.5), tr = bell((ax - 0.85) / 0.75);
    float hot = max(vC.g, vC.b * 0.7), str = vC.r * (0.55 + 0.6 * a.r) * (0.7 + 0.6 * hot);
    float streak = 0.7 + 0.6 * a.g;
    f *= 1.0 - (band2 * 0.08 + tr * 0.1) * str * streak;
    f *= 1.0 - vC.g * vC.r * bell((ax - 0.8) / 0.5) * smoothstep(0.35, 0.7, a.g * 0.7 + b.g * 0.3) * 0.12;
    f *= 1.0 + tr * str * shine * 0.7;
${rub ? `    if (wDecalsOn > 0.5 && dist < ${gl(rub)} && band2 > 0.05) {
      const vec2 SR = vec2(0.4, 0.1);
      vec3 rub = textureGrad(wDecals, vec3(su * SR, ${D.rubber}.0), gx * SR, gy * SR).rgb * 2.0;
      f *= mix(vec3(1.0), rub, 0.25 * band2 * vC.r * (1.0 - smoothstep(${gl(rub * 0.55)}, ${gl(rub)}, dist)));
    }` : ''}
    f = mix(vec3(1.0), f, 0.75 * (1.0 - smoothstep(vK.y - 0.4, vK.y, abs(uv.x))));
  } else if (k == ${K.gutter}) {
    float reach = uv.x / ${GUTTER_W.toFixed(2)};
    float g = 1.0 - smoothstep(0.0, 0.3 + 0.5 * a.r, reach + (b.r - 0.5) * 0.35 + (b.a - 0.5) * 0.2);
    g *= smoothstep(1.0, 0.75, reach);
    vec3 muck = mix(vec3(0.62, 0.6, 0.57), vec3(1.0, 0.96, 0.9), smoothstep(0.5, 0.75, a.g) * 0.6);
    muck = mix(vec3(0.5, 0.48, 0.45), muck, smoothstep(0.0, 0.25, reach + (b.r - 0.5) * 0.2));
    f = mix(vec3(1.0), muck * (0.8 + 0.4 * b.a), ${fine ? '0.5' : '0.6'} * g * vC.r * (1.0 - 0.45 * vC.g * wDecalsOn));
  } else if (k == ${K.panel}) {
    // saw-cut section: pale worn bus-lane surfacing or fresh dark binder
    float pale = smoothstep(0.5, 0.8, vC.b);
    vec2 d = vC.rg - abs(uv) - mix(0.07, 0.03, pale) + (b.a - 0.5) * mix(0.05, 0.02, pale);
    vec2 w = vec2(fu, fv) + mix(0.1, 0.03, pale);${fine ? `
    // weathered repairs: ragged, feathered edges and rounded corners
    d = vC.rg - abs(uv) - 0.16 + (b.r - 0.5) * 0.12 + (b.a - 0.5) * 0.05;
    d = vec2(min(d.x, d.y) - 0.12 * (1.0 - smoothstep(0.0, 0.25, max(d.x, d.y))));
    w = vec2(max(fu, fv) + 0.08);` : ''}
    vec2 in2 = clamp(d / w + 0.5, 0.0, 1.0);
    float inside = in2.x * in2.y;
    const vec2 SF = vec2(0.4, 0.3);
    vec3 fillT = wDecalsOn > 0.5 && dist < ${gl(Math.max(fine, 20))} ? textureGrad(wDecals, vec3(su * SF, ${D.fill}.0), gx * SF, gy * SF).rgb * 2.0 : vec3(1.0);
    // small repairs have weathered close to the road around them
    vec3 fill = mix(vec3(0.8, 0.805, 0.82) + vC.b * 0.9, vec3(1.38, 1.26, 1.17), pale) * mix(vec3(1.0), fillT, 0.7) * (0.94 + 0.12 * a.r);
    fill *= 1.0 - pale * 0.1 * smoothstep(0.4, 0.8, mix(a.r, b.r, 0.5)) * bell(uv.x / 1.4);
    f = mix(vec3(1.0), fill, inside * 0.85);
    float seam = max(band(d.x, 0.015, max(fu, 0.01)), band(d.y, 0.02, max(fv, 0.01)));
    f *= 1.0 - seam * mix(0.08, 0.14, pale)${fine ? ` * 0.5 * smoothstep(0.3, 0.7, b.r)` : ''};
    }

  // Water evens out the dry contrast; distance hands over to haze.
  f = clamp(1.0 + (f - 1.0) * ((1.0 - 0.25 * rdWet) * (1.0 - smoothstep(150.0, 260.0, dist))), 0.05, 1.95);
  if (wGamma < 1.0) f = sqrt(f);
  gl_FragColor = vec4(f * 0.5, 1.0);
}`; };

function material(host: LayerHost) {
  const n = host.quality === 'low' ? 128 : 256;
  const tex = new THREE.DataTexture(wearNoise(n), n, n, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = Math.min(host.quality === 'ultra' ? 4 : 2, host.renderer?.capabilities.getMaxAnisotropy() ?? 4);
  tex.needsUpdate = true;
  const gamma = { value: 1 };
  // Scales the lit asphalt beneath, so its grain, shadows and lighting carry through at little cost.
  const mat = new THREE.ShaderMaterial({
    name: 'road-wear', vertexShader: VERT, fragmentShader: frag(host.quality),
    uniforms: { wNoise: { value: tex }, wGamma: gamma, wDecals: decals, wDecalsOn: decalsOn, rdNight: host.shared.uniforms.rdNight, rdWet: host.shared.uniforms.rdWet },
    transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  mat.userData.pbr = 'own'; // softened here, so render's patch stays off
  mat.userData.textureBytes = (n * n * 16) / 3;
  // Drawn straight to the canvas, the target is already display encoded.
  mat.onBeforeRender = (r) => {
    const t = r.getRenderTarget();
    const g = !t || t.texture.colorSpace === THREE.SRGBColorSpace || (t as { isXRRenderTarget?: boolean }).isXRRenderTarget ? 0.55 : 1;
    if (gamma.value !== g) { gamma.value = g; mat.uniformsNeedUpdate = true; }
  };
  return mat;
}

let decals: { value: THREE.Texture } = { value: new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1) };
let decalsOn = { value: 0 };
let later: { frames: number; load: () => Promise<void> } | null = null;

const view: LayerView = {
  init(host) {
    const none = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1);
    none.needsUpdate = true;
    const u: { value: THREE.Texture } = (decals = { value: none }), on = (decalsOn = { value: 0 });
    later = null;
    const gl2 = host.renderer;
    if (!gl2 || host.quality === 'low') return;
    const load = () => loadDecals(gl2, host.quality).then((r) => {
      if (!r) return;
      u.value = r.tex; on.value = 1; none.dispose();
      host.root.userData.wearDecals = { textureBytes: r.bytes, downloadBytes: r.download };
    });
    if (waitForDecals()) return load();
    // Play starts without the decal array; it streams in once the world has been running a moment.
    later = { frames: 90, load };
  },
  update() {
    if (later && --later.frames <= 0) { void later.load(); later = null; }
  },
  material: (_ch, host) => ({ material: material(host), castShadow: false, receiveShadow: false, renderOrder: 0.5 }),
};
export default view;
