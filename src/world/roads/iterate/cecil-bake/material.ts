// One material for every baked model: shared scanned PBR detail, baked occlusion and baked lamplight.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { applyRenderHooks } from '../../../../render/materials';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import { coverageMips, decodeImage } from '../../../vegetation/core/atlas';

const VPARS = 'attribute vec4 cbCol; attribute vec4 cbMat; attribute vec4 cbUv;\nvarying vec4 vCbCol; varying vec4 vCbMat; varying vec4 vCbUv;';
const VMAIN = 'vCbCol = vec4(pow(cbCol.rgb, vec3(2.2)), cbCol.a); vCbMat = cbMat; vCbUv = cbUv;';
const FPARS = `${pbrGlsl}\nuniform sampler2D cbSigns; uniform vec4 cbGain;\nvarying vec4 vCbCol; varying vec4 vCbMat; varying vec4 vCbUv;`;

const SURF = /* glsl */ `
float cbAO = mix(0.35, 1.0, vCbCol.a);
vec2 cbTilt = vec2(0.0);
float cbKind = floor(vCbMat.w + 0.5);
vec2 cbM = vCbUv.xy, cbDx = dFdx(cbM), cbDy = dFdy(cbM);
float cbGlow = 0.0;
{
  vec3 alb = vCbCol.rgb;
  float rough = vCbMat.y / 255.0, metal = vCbMat.z / 255.0;
  if (cbKind > 8.5) {
    // Cladding cassettes: one UV unit each, joints filtered so they hold at a distance.
    vec2 cell = floor(cbM), f = fract(cbM), fw = max(abs(cbDx) + abs(cbDy), vec2(1e-4));
    vec2 d = min(f, 1.0 - f) * vec2(1.5, 0.7), px = fw * vec2(1.5, 0.7);
    vec2 wd = max(vec2(0.012), px * 0.6);
    vec2 jn = (1.0 - smoothstep(wd - px * 0.5, wd + px * 0.5, d)) * (0.012 / wd);
    vec3 r = pbrHash3(cell + 17.0);
    vec2 mm = cbM * vec2(1.5, 0.7), mx = cbDx * vec2(1.5, 0.7), my = cbDy * vec2(1.5, 0.7);
    PbrSample s = pbrSample(int(vCbMat.x + 0.5), mm, mx, my);
    pbrApply(s, 0.8, 1.0, alb, rough, metal);
    float broad = pbrNoise(mm * vec2(0.35, 0.8));
    float streak = pbrNoise(vec2(mm.x * 5.0, mm.y * 0.7));
    alb *= (0.9 + 0.16 * r.x) * (0.86 + 0.24 * broad) * (0.94 + 0.1 * streak);
    // Each cassette bows a little and sits at its own angle.
    alb *= 0.96 + 0.07 * f.y;
    alb *= 1.0 - 0.55 * max(jn.x, jn.y);
    cbTilt = (r.yz - 0.5) * 0.1 + (f - 0.5) * 0.04;
    rough = 0.3 + 0.25 * r.y;
    cbAO *= mix(0.62, 1.0, smoothstep(0.0, 2.2, cbM.y));
  } else if (cbKind < 1.5 || cbKind > 5.5) {
    float sc = cbKind > 6.5 ? 1.6 : 1.0;
    PbrSample s = pbrSample(int(vCbMat.x + 0.5), cbM * sc, cbDx * sc, cbDy * sc);
    float k = cbKind < 0.5 ? 0.6 : cbKind < 1.5 ? 1.0 : 1.3;
    pbrApply(s, k, 1.0, alb, rough, metal);
    cbTilt = s.normal * k;
    cbAO *= mix(1.0, s.ao, 0.6);
    if (cbKind > 0.5 && cbKind < 1.5) {
      float w = pbrWear(cbM, cbDx, cbDy, vCbUv.z);
      alb *= mix(vec3(1.0), vec3(0.74, 0.72, 0.68), w * 0.45);
    }
    if (cbKind > 5.5) alb *= pbrBroad(cbM * 3.0, cbDx * 3.0, cbDy * 3.0);
  } else if (cbKind > 3.5) {
    alb = textureGrad(cbSigns, cbM, cbDx, cbDy).rgb;
    cbGlow = cbKind > 4.5 ? 1.0 : 0.12;
  } else if (cbKind > 2.5) cbGlow = 5.0;
  diffuseColor.rgb = alb;
  roughnessFactor = rough; metalnessFactor = metal;
}`;
const NRM = 'normal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), cbDx, cbDy, cbTilt);';
const PRE = /* glsl */ `
#ifdef SR_LIT
srPuddleMask = 0.0;
srAO = cbAO;
#endif`;

/** Own light, in display-referred units, added after the shared dusk stage. */
const OWN = /* glsl */ `
vec3 cbOwn = diffuseColor.rgb * (vec3(1.0, 0.86, 0.7) * vCbUv.w * cbGain.x + vec3(cbGlow * cbGain.y));
if (cbKind > 1.5 && cbKind < 2.5) cbOwn += vec3(1.0, 0.85, 0.65) * 0.05 * cbGain.x;`;
const ANCHOR = 'mix(Q_groundEmit, 1.0, dCue), dGnd);';
const DUSK = `
  {
    ${OWN}
    // Pale cladding and soffits keep a little of the street's spill.
    float cbLift = cbKind < 2.5 || cbKind > 8.5 ? cbGain.z * (0.6 + 0.4 * dN.y) * mix(1.0, dSide, 0.6) : 0.0;
    dNew += (cbOwn + dAl * dTint * cbLift * cbAO) * SRD0.z;
  }
  `;
const PLAIN = /* glsl */ `
#ifdef SR_LIT
{
  ${OWN}
  float cbOn = smoothstep(0.05, 0.5, srNight);
  totalEmissiveRadiance += cbOwn * cbOn / max(srExposure, 0.2) * 0.5;
}
#endif`;

export interface Look { light: number; glow: number; lift: number }
/** Surface code for kinds above 9, and a pass after the dusk stage. */
export interface Extra { id: string; surf: string; dusk: string }

export function bakedMaterial(signs: THREE.Texture, look: Look, extra?: Extra): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  m.name = 'roads-it-cecil-bake';
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'roads-it-cecil-bake-2' + (extra ? '-' + extra.id : ''), order: 10,
    uniforms: { ...pbrUniforms, cbSigns: { value: signs }, cbGain: { value: new THREE.Vector4(look.light, look.glow, look.lift, 0) } },
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', VPARS), 'begin_vertex', VMAIN);
      let f = inject(sh.fragmentShader, 'common', FPARS);
      f = inject(f, 'metalnessmap_fragment', extra ? SURF.replace('if (cbKind > 8.5) {', 'if (cbKind > 9.5) {} else if (cbKind > 8.5) {') + extra.surf : SURF);
      f = inject(f, 'normal_fragment_maps', NRM);
      const out = THREE.ShaderChunk.opaque_fragment;
      if (out.includes(ANCHOR) && f.includes('#include <opaque_fragment>')) {
        f = inject(f, 'emissivemap_fragment', PRE);
        f = f.replace('#include <opaque_fragment>', () => out.replace(ANCHOR, () => ANCHOR + DUSK + (extra?.dusk ?? '')));
      } else f = inject(f, 'emissivemap_fragment', PRE + PLAIN);
      sh.fragmentShader = f;
    },
  });
  return applyRenderHooks(m, { macro: 0 });
}

/** Leaf cards cut from the scanned foliage sheet. */
export async function leafSheet(buf: ArrayBuffer): Promise<THREE.DataTexture> {
  const { w, h, data } = await decodeImage(buf);
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  (t as { mipmaps: unknown }).mipmaps = coverageMips(w, h, data, 110);
  t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

const LEAF_SURF = /* glsl */ `
vec4 lfT = texture(lfMap, vCbUv.xy);
if (lfT.a < 0.43) discard;
float lfAO = vCbCol.a;
diffuseColor.rgb = lfT.rgb * vCbCol.rgb;`;
// Both faces of a card share the crown's outward normal.
const LEAF_NRM = 'normal = normalize(vNormal); nonPerturbedNormal = normal;';
const LEAF_DUSK = `
  {
    vec3 lfA = srDuskSat(diffuseColor.rgb, 0.62);
    float lfOcc = mix(0.25, 1.1, lfAO);
    vec3 lfSky = srDuskSat(dS, 0.5) * (0.55 + 0.45 * dN.y) * mix(1.0, dSide, 0.5) * lfOcc;
    vec3 lfE = srDuskKnee(srDuskLamps(dP, dN, 0.7, 0.0, 1.2), Q_knee) * mix(0.4, 1.0, lfAO);
    dNew = lfA * (lfSky * lfGain.x + srDuskSat(lfE, 0.7) * lfGain.y) * SRD0.z;
  }
  `;

export function leafMaterial(map: THREE.Texture, sky: number, lamp: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  m.name = 'roads-it-cecil-leaves';
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'roads-it-cecil-leaves-1', order: 10,
    uniforms: { lfMap: { value: map }, lfGain: { value: new THREE.Vector2(sky, lamp) } },
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', VPARS), 'begin_vertex', VMAIN);
      let f = inject(sh.fragmentShader, 'common', 'uniform sampler2D lfMap; uniform vec2 lfGain;\nvarying vec4 vCbCol; varying vec4 vCbMat; varying vec4 vCbUv;');
      f = inject(f, 'metalnessmap_fragment', LEAF_SURF);
      f = inject(f, 'normal_fragment_maps', LEAF_NRM);
      f = inject(f, 'emissivemap_fragment', '#ifdef SR_LIT\nsrPuddleMask = 0.0; srAO = mix(0.4, 1.0, lfAO);\n#endif');
      const out = THREE.ShaderChunk.opaque_fragment;
      if (out.includes(ANCHOR)) f = f.replace('#include <opaque_fragment>', () => out.replace(ANCHOR, () => ANCHOR + LEAF_DUSK));
      sh.fragmentShader = f;
    },
  });
  return applyRenderHooks(m, { macro: 0 });
}
