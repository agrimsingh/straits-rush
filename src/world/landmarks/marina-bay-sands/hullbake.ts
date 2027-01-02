// SkyPark hull surface baked in Blender Cycles from a detailed model of lozenge panels, ribs and bearing structure.
// One atlas holds two maps over the hull's own uv: light from three fixture groups, and tangent normals with occlusion.
// hull-light.ts runs it for the night hull. Geometry is untouched, so existing bakes stay valid.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { canvasTexture } from '../_kit/kit';

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
export const hullBakeUniforms = { uHb: { value: blank as THREE.Texture } };

async function load() {
  // The extension is created on the main thread, whose texture wins over the blank one of a worker build.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead('landmarks/marina-bay-sands/hull-bake.webp');
    if (!buf) return;
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
    const t = canvasTexture(img.width, img.height, (g) => g.drawImage(img, 0, 0), false);
    img.close();
    if (!t) return;
    t.name = 'mbs-hull-bake'; t.anisotropy = 8;
    hullBakeUniforms.uHb.value = t;
  } catch (e) { console.warn('marina-bay-sands: hull bake unavailable', e); }
}
moduleLoad(load());

export const HULL_BAKE_PARS = /* glsl */`
uniform sampler2D uHb;
vec3 hbL = vec3(0.0), hbN = vec3(0.0, 0.0, 1.0), hbSheen = vec3(0.0);
float hbAO = 1.0, hbOn = 0.0;
// Each half covers 176 m of hull; the second starts at 166 m.
vec3 hbMap(vec2 p, float row, vec2 gx, vec2 gy) {
  vec2 s = vec2(1.0 / 176.0, 0.25);
  p.y = clamp(p.y, 0.015, 0.985);
  return textureGrad(uHb, vec2(p.x * s.x, 0.75 - row * 0.25 + p.y * 0.25), gx * s, gy * s).rgb;
}
`;

/** Runs after TP_MINE and leaves hbMine set where it shaded the fragment. */
export const HULL_BAKE_LIT = /* glsl */`
  if (bayKind == 3 && uLmNight > 0.2 && textureSize(uHb, 0).x > 1) {
    vec2 uv = vLmUv;
    vec2 hu = uv;
    float al = bayAlong();
    // Stern facets and end caps borrow the nearest hull.
    if (uv.x > 390.0) hu = vec2(5.0 + (uv.x - 400.0) * 0.6, uv.y);
    else if (abs(al - uv.x) > 6.0 || uv.x < 4.4) hu = vec2(al > 170.0 ? 334.0 : 6.0, 25.0 + uv.x * 1.6);
    float half_ = step(171.0, hu.x);
    vec2 hp_ = vec2(hu.x - 166.0 * half_, hu.y / 50.0);
    vec2 gx = clamp(lmDu1 / vec2(1.0, 50.0), vec2(-6.0, -0.1), vec2(6.0, 0.1)), gy = clamp(lmDu2 / vec2(1.0, 50.0), vec2(-6.0, -0.1), vec2(6.0, 0.1));
    vec3 nm = hbMap(hp_, 2.0 + half_, gx, gy);
    hbN = vec3(nm.xy * 2.0 - 1.0, 0.0);
    hbAO = nm.z; hbOn = 1.0;
    hbL = hbMap(hp_, half_, gx, gy); hbL *= hbL * 4.0;
    vec3 wn = normalize((vec4(normalize(lmN0 + (lmTg * hbN.x + lmBt * hbN.y) * 0.8000), 0.0) * viewMatrix).xyz);
    vec3 wv = normalize(cameraPosition - vLmWorld);
    vec3 rf = reflect(-wv, wn);
    float fr = pow(1.0 - clamp(dot(wn, wv), 0.0, 1.0), 3.0);
    float sidev = hp_.y < 0.5 ? 1.0 : -1.0;
    hbSheen = vec3(fr, smoothstep(0.3, -0.6, rf.y), dot(hbN.xy, vec2(0.5, 0.85 * sidev)));
  }

  bool hbMine = false;
  vec3 hbC = vec3(0.0);
  float hbH = vLmWorld.y - 4.0;
  if (hbH > 171.0 && uTp[0].x > 0.5 && bayOn() > 0.0 && textureSize(uHb, 0).x > 1) {
    if (hbOn > 0.0) {
      // Baked wash under the spans and cantilever, strip over each tower, and fill on the shoulder.
      hbMine = true;
      vec3 L3 = hbL;
      float ao = pow(clamp(hbAO / 0.8, 0.0, 1.4), 1.1000);
      float rel = clamp(1.0 + hbSheen.z * 1.6000, 0.3, 2.0);
      vec3 k = vec3(0.1936, 0.3448, 0.7240) * L3.r + vec3(0.5538, 0.7708, 1.1219) * L3.g + vec3(0.2248, 0.2129, 0.2759) * L3.b;
      k *= ao * rel;
      k += k * 0.3000 * (0.6 * hbSheen.x + 1.5 * hbSheen.y * max(hbSheen.z, 0.0));
      hbC = bayScene(bayCap(k + BAY_DARK * 0.6, 0.8000, 1.2000));
    } else if (vLmInfo.z < -99.0) {
      // Deck lamps with a tighter core.
      hbMine = true;
      vec2 q = vLmUv;
      hbC = hlLamp(max(vLmColor.rgb, 0.02), vLmColor.a * mix(2.0 - (abs(q.x) + abs(q.y)), 3.0 * exp(-dot(q, q) * 5.0), 0.6000) * HL_LAMPS * 0.8000) / bayExp();
    } else if (bayKind == 22 && hbH > 173.0 && hbH < 188.0 && abs(t1.x - 3.0) < 0.01 && abs(t1.y - 1.5) < 0.01) {
      // V props under the hull catch the floodlight.
      hbMine = true;
      hbC = (tpShade(bayKind, vLmUv, t0, t1, lmWorldN) * TP_GAIN + hlLamp(vec3(0.6, 0.72, 1.0), 0.1500 * (0.6 + 0.6 * smoothstep(176.0, 181.0, hbH)))) / bayExp();
    } else if (bayKind == 21 && bayA.z < 0.5 && hbH < 177.0) {
      hbMine = true;
      hbC = tpShade(bayKind, vLmUv, t0, t1, lmWorldN) * TP_GAIN * 0.8000 / bayExp();
    } else if (bayKind == 22 && hbH > 188.0) {
      // Rim line and lift cores.
      hbMine = true;
      hbC = hlShade(bayKind, t0, t1, lmWorldN) * (hbH < 191.7 ? 0.8000 : 1.5000) / bayExp();
    }
  }
  if (hbMine) {
    totalEmissiveRadiance = mix(baySum(), hbC, bayOn());
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  }
`;
