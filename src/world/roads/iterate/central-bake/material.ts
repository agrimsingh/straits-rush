// One material for every baked model and the ground between them: shared scanned PBR detail over the baked occlusion.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { applyRenderHooks } from '../../../../render/materials';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';

const VPARS = 'attribute vec4 bkCol; attribute vec4 bkMat; attribute vec3 bkUv;\nvarying vec4 vBkCol; varying vec4 vBkMat; varying vec3 vBkUv;';
const VMAIN = 'vBkCol = vec4(pow(bkCol.rgb, vec3(2.2)), bkCol.a); vBkMat = bkMat; vBkUv = bkUv;';
const FPARS = `${pbrGlsl}\nuniform sampler2D bkSigns;\nvarying vec4 vBkCol; varying vec4 vBkMat; varying vec3 vBkUv;`;

const SURF = /* glsl */ `
float bkAO = mix(0.4, 1.0, vBkCol.a);
vec2 bkTilt = vec2(0.0);
float bkKind = floor(vBkMat.w + 0.5);
vec2 bkM = vBkUv.xy, bkDx = dFdx(bkM), bkDy = dFdy(bkM);
{
  vec3 alb = vBkCol.rgb;
  float rough = vBkMat.y / 255.0, metal = vBkMat.z / 255.0;
  int id = int(vBkMat.x + 0.5);
  if (bkKind > 1.5 && bkKind < 2.5) {
    vec4 t = textureGrad(bkSigns, bkM, bkDx, bkDy);
    if (t.a < 0.5) discard;
    alb = t.rgb * 0.8;
  } else if (bkKind > 2.5 && bkKind < 3.5) {
    // Flamed granite slabs in running bond, each with its own tone and grain.
    vec2 size = vec2(0.9, 0.45);
    vec2 q = bkM / size;
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 c = floor(q), l = fract(q);
    vec3 r = pbrHash3(mod(c, 499.0) + 3.0);
    PbrSample s = pbrSampleCell(id, l, size, c, bkDx, bkDy);
    pbrApply(s, 1.2, 1.0, alb, rough, metal);
    float fp = max(length(bkDx), length(bkDy));
    float near = 1.0 - smoothstep(0.01, 0.08, fp);
    vec2 e = min(l, 1.0 - l) * size;
    float j = 1.0 - smoothstep(0.004, 0.008 + fp, min(e.x, e.y));
    float band = step(mod(c.y, 8.0), 0.5);
    alb *= mix(1.0, 0.86 + 0.26 * r.x, 0.4 + 0.6 * near) * mix(1.0, 0.72, band * 0.8) * pbrBroad(bkM * 3.0, bkDx * 3.0, bkDy * 3.0);
    alb *= mix(1.0, 0.55, j * near);
    rough = clamp(rough + (r.y - 0.5) * 0.15, 0.3, 1.0);
    bkTilt = s.normal + (r.yz - 0.5) * 0.03;
  } else if (bkKind > 4.5) {
    // Glazing: each pane sits at its own slight angle over a dim interior with a floor band.
    vec2 q = bkM / vec2(1.36, 2.6), c = floor(q), l = fract(q);
    vec3 r = pbrHash3(mod(c, 499.0) + 11.0);
    float inner = mix(0.55, 1.25, smoothstep(0.0, 0.9, l.y)) * (0.85 + 0.3 * r.x);
    alb *= inner * mix(1.0, 0.6, step(0.86, l.y));
    bkTilt = (r.yz - 0.5) * 0.025;
    rough += r.x * 0.05;
  } else {
    PbrSample s = pbrSample(id, bkM, bkDx, bkDy);
    bool ground = bkKind > 3.5, stone = bkKind > 0.5 && !ground;
    float k = ground ? 1.0 : stone ? 1.3 : 0.8;
    pbrApply(s, k, ground ? 0.3 : 1.0, alb, rough, metal);
    bkTilt = s.normal * k;
    bkAO *= mix(1.0, s.ao, 0.6);
    if (stone) alb *= mix(vec3(1.0), vec3(0.72, 0.7, 0.66), pbrWear(bkM, bkDx, bkDy, vBkUv.z) * 0.5);
    if (ground) alb *= pbrBroad(bkM * 4.0, bkDx * 4.0, bkDy * 4.0);
  }
  diffuseColor.rgb = alb * mix(0.85, 1.0, vBkCol.a);
  roughnessFactor = rough; metalnessFactor = metal;
}`;
const NRM = 'normal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), bkDx, bkDy, bkTilt);';
const EMIT = /* glsl */ `
#ifdef SR_LIT
srPuddleMask = 0.0;
#ifdef SR_BAKE_API
srAO = bkAO;
#endif
#endif`;
const AO = /* glsl */ `
#ifndef SR_BAKE_API
reflectedLight.indirectDiffuse *= bkAO; reflectedLight.indirectSpecular *= mix(bkAO, 1.0, 0.2);
#endif
reflectedLight.directDiffuse *= mix(1.0, bkAO, 0.45);
reflectedLight.directSpecular *= mix(1.0, bkAO, 0.6);`;

export function bakedMaterial(signs: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  m.name = 'roads-central-bake';
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'roads-central-bake-3', order: 10, uniforms: { ...pbrUniforms, bkSigns: { value: signs } },
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', VPARS), 'begin_vertex', VMAIN);
      let f = inject(sh.fragmentShader, 'common', FPARS);
      f = inject(f, 'metalnessmap_fragment', SURF);
      f = inject(f, 'normal_fragment_maps', NRM);
      f = inject(f, 'emissivemap_fragment', EMIT);
      sh.fragmentShader = inject(f, 'aomap_fragment', AO);
    },
  });
  return applyRenderHooks(m, { macro: 0 });
}
