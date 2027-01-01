import * as THREE from 'three';
import { CITY_DIRECT } from '../../../../render/lighting/city/glsl';
import { STATIC_BASE } from '../../../../render/lighting/city/layout';
import { extendMaterial } from '../../../../render/lighting/shared';
import { pbrGlsl } from '../../../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import { beamGain, withLoop } from '../../stretch/light';
import { BAKE_GLSL, type Baked, type Run } from './layout';

// Below the kart contact shadows, kit decals and pickup decals.
export const LIFT = 0.012;

export const COMMON = pbrGlsl + /* glsl */ `
float stLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// Box-filtered coverage of a band of half width hw.
float stBand(float d, float hw, float aa) { return clamp((min(d + aa, hw) - max(d - aa, -hw)) / (2.0 * aa), 0.0, 1.0); }
`;

const LEAN = CITY_DIRECT.includes('vec3 E = rad * NoL;') ? CITY_DIRECT.replace('vec3 E = rad * NoL;', `vec3 E = rad * NoL;
        if (idf >= ${STATIC_BASE}.0) { accD += E * 0.96; continue; }`) : null;
/** Softer headlights on the pale surface; below high, static lights add diffuse only. */
export function lightFor(src: string, rich: boolean) {
  const loop = rich ? null : withLoop(LEAN);
  return beamGain(loop ? src.replace('#include <lights_fragment_begin>', () => loop) : src, '0.6');
}

export function roadGeometry(run: Run, a: number, b: number, step: number, cols: number): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], edge: number[] = [], idx: number[] = [];
  const rows = Math.max(1, Math.ceil((b - a) / step));
  for (let r = 0; r <= rows; r++) {
    const s = a + ((b - a) * r) / rows, q = run.at(s), L = q.l + 0.15, R = q.r + 0.15;
    for (let c = 0; c <= cols; c++) {
      const d = L - ((L + R) * c) / cols;
      pos.push(q.x + q.fz * d, q.y + q.g * d + LIFT, q.z - q.fx * d);
      nrm.push(...q.n); uv.push(d, s - run.s0); edge.push(q.l - d, q.r + d);
    }
    if (r < rows) for (let c = 0; c < cols; c++) { const i = r * (cols + 1) + c, j = i + cols + 1; idx.push(i, i + 1, j + 1, i, j + 1, j); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aRoad', new THREE.Float32BufferAttribute(edge, 2));
  g.setIndex(idx);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** Thermoplastic colour and coverage, lightly chipped where tyres cross. */
export const PAINT_GLSL = /* glsl */ `
vec4 stInk(vec3 w, vec2 p, vec2 gx, vec2 gy, float wheel) {
  vec3 c = w.r * vec3(0.56, 0.555, 0.54) + w.g * vec3(0.56, 0.31, 0.03) + w.b * vec3(0.4, 0.08, 0.07);
  // Isotropic wear, so long strokes keep an even tone.
  float fp = sqrt(length(gx) * length(gy));
  float m = pbrNoise(p * 0.9) * 0.6 + pbrNoise(p * 3.1 + 7.0) * 0.4;
  float fine = (pbrNoise(p * 18.0) - 0.5) * (1.0 - smoothstep(0.015, 0.06, fp));
  float chip = smoothstep(0.6, 0.85, m + fine * 0.6 + wheel * 0.12);
  return vec4(c * (0.86 + 0.16 * m + fine * 0.2), 0.93 - 0.4 * chip);
}
`;

const HEAD = COMMON + BAKE_GLSL + PAINT_GLSL + /* glsl */ `
varying vec2 vSt; varying vec2 vRoad;
uniform vec4 stTune;  // albedo, grit, drift, relief
vec2 stBmp = vec2(0.0);
uniform vec2 stSheen;  // specular kept, fill gain
`;

const BODY = /* glsl */ `
{
  vec2 p = vSt; float d = p.x, t = p.y;
  float outer = min(vRoad.x, vRoad.y);
  vec2 gx = dFdx(p), gy = dFdy(p);
  vec2 aa = abs(gx) * 0.6 + abs(gy) * 0.6 + 0.003;
  float aam = max(min(aa.x, aa.y), 0.5 * sqrt(aa.x * aa.y));
  vec3 P0 = stPaintAt(p, gx, gy), P1 = stWearAt(p, gx, gy);
  float on = pbrReady();

  // Readable aggregate over soft tonal drift, without streaks.
  const vec2 T2 = vec2(1.0 / 60.0), T1 = vec2(1.0 / 17.0);
  vec4 slow = mix(vec4(0.5), pbrMacro(p * T2 + 0.3, gx * T2, gy * T2), on);
  vec4 mac = mix(vec4(0.5), pbrMacro(p * T1, gx * T1, gy * T1), on);
  float broad = slow.r, mid = mac.b;
  PbrSample s0 = pbrSample(PBR_ASPHALT_CITY, p * 0.7, gx * 0.7, gy * 0.7);
  float grit = clamp(stLum(s0.rel) - 1.0, -0.7, 1.0);
  float coarse = clamp(stLum(pbrSample(PBR_ASPHALT_RACE, p.yx * 0.3 + 3.0, gx.yx * 0.3, gy.yx * 0.3).rel) - 1.0, -0.5, 0.7);
  float mot = (mac.r - 0.5) * 0.5, big = (slow.a - 0.5) * 0.5;

  vec3 base = vec3(1.0, 1.0, 1.01) * stTune.x;
  vec3 alb = base * max(0.3, 1.0 + (grit + coarse * 0.8) * stTune.y + (mot * 0.5 + big * 0.6 + (broad - 0.5) * 0.3) * stTune.z);
  float rgh = 0.88 + (broad - 0.5) * 0.06 + s0.dRough * 0.4;
  stBmp = s0.normal * stTune.w;

  // Long paving passes, each a slightly different batch.
  float pass = floor((d + 0.7) / 3.8), seg = floor((t + pass * 53.0) / 110.0);
  alb *= 0.97 + 0.06 * pbrHash(vec2(pass, seg));

  // Resurfaced strips in fresher, darker mix.
  float turf = smoothstep(0.6, 0.9, P1.r) * step(0.5, P1.g);
  float fresh = P1.r * (1.0 - step(0.5, P1.g));
  alb *= mix(vec3(1.0), vec3(0.64, 0.64, 0.66), fresh);
  rgh -= 0.04 * fresh;

  // Wheel paths: a faint darkening where tyres run.
  float wheel = P1.b * (0.7 + 0.6 * mid);
  alb *= 1.0 - 0.14 * wheel;
  // Occasional hairline cracks and oil spots.
  vec3 rnd;
  vec2 cu = pbrScatter(p, vec2(7.0, 9.0), vec2(3.0), 0.35, 3.0, rnd);
  if (cu.x >= 0.0) pbrApplyDecal(pbrDecal(rnd.y > 0.4 ? PBRD_CRACK : PBRD_OIL, cu, gx / 3.0, gy / 3.0), 0.6, alb, rgh);
  rgh -= 0.05 * wheel;

  // A little grit gathers against the kerb.
  float dust = 1.0 - smoothstep(0.1, 0.7, outer + (mid - 0.5) * 0.3);
  alb = mix(alb, vec3(0.15, 0.14, 0.13) * (1.0 + grit), dust * 0.25);

  // Concrete bus bay.
  float edgeW = clamp(aam * 6.0, 0.04, 0.2);
  float bay = smoothstep(0.25 - edgeW, 0.25 + edgeW, P1.g);
  if (bay > 0.0) {
    vec3 cc = pbrSample(PBR_CONCRETE_FLOOR, p, gx, gy).rel;
    vec3 con = base * vec3(1.5, 1.47, 1.42) * mix(vec3(1.0), cc, 0.7) * (0.96 + 0.08 * pbrHash(vec2(floor(t / 5.0), 2.0))) * (1.0 + grit * 0.15 + big * 0.4);
    con *= (1.0 - 0.35 * stBand((0.5 - abs(fract(t / 5.0) - 0.5)) * 5.0, 0.012, aa.y)) * (1.0 - 0.1 * wheel);
    alb = mix(alb, con, bay); rgh = mix(rgh, 0.88, bay);
    // Flush red pavers beside the narrowed lane, behind a painted kerb line.
    float pv = smoothstep(0.75 - edgeW, 0.75 + edgeW, P1.g);
    if (pv > 0.0) {
      PbrSample ps = pbrSample(PBR_PAVING, p, gx, gy);
      vec3 red = vec3(0.24, 0.12, 0.095) * ps.rel * (1.0 + big * 0.5);
      float lip = 1.0 - smoothstep(0.86, 0.97, P1.g);
      if (turf > 0.0) {
        PbrSample gs = pbrSample(PBR_GRASS, p, gx, gy);
        red = mix(red, mix(vec3(0.07, 0.12, 0.03), vec3(0.11, 0.16, 0.045), pbrNoise(p / 3.0)) * gs.rel, turf);
      }
      alb = mix(alb, mix(red, vec3(0.3, 0.3, 0.29) * (1.0 + grit * 0.3), lip), pv); stBmp = mix(stBmp, ps.normal * 0.5, pv);
    }
  }

  // Arrows; lines are drawn by paint.ts.
  float sharp = clamp(aam * 14.0, 0.25, 0.5);
  vec3 pm = smoothstep(vec3(0.5 - sharp), vec3(0.5 + sharp), P0);
  float tot = pm.r + pm.g + pm.b;
  if (tot > 0.0) {
    vec4 pc = stInk(pm / tot, p, gx, gy, wheel);
    float k = clamp(tot, 0.0, 1.0) * pc.a;
    alb = mix(alb, pc.rgb, k);
    rgh = mix(rgh, 0.78, k); stBmp *= 1.0 - 0.6 * k;
  }
  rgh -= 0.05 * clamp(0.3 + wheel * 0.5 + fresh * 0.2 + (broad - 0.5) * 0.4, 0.0, 1.0);

  diffuseColor.rgb = alb;
  roughnessFactor = clamp(rgh, 0.65, 1.0);
  metalnessFactor = 0.0;
#ifdef SR_LIT
  srAO = mix(0.7, 1.0, smoothstep(0.0, 0.8, outer));
  srSurfaceHeight = clamp(0.5 + grit, 0.0, 1.0);
  pbrCalm(0.86, 0.75, aam, srNight, roughnessFactor, stBmp);
#endif
}
`;

export function roadMaterial(paint: Baked, wear: Baked, rich: boolean) {
  const uniforms = {
    stPaint: { value: paint.tex }, stPaintL: { value: paint.layout }, stPaintS: { value: paint.span },
    stWear: { value: wear.tex }, stWearL: { value: wear.layout }, stWearS: { value: wear.span },
    stTune: { value: new THREE.Vector4(0.1, 0.9, 1.0, 0.4) }, stSheen: { value: new THREE.Vector2(1, 1) },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'merchant-road';
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: `merchant-road-${rich ? 1 : 0}`, uniforms: { ...pbrUniforms, ...uniforms },
    apply(s) {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aRoad; varying vec2 vSt; varying vec2 vRoad;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSt = uv; vRoad = aRoad;');
      s.fragmentShader = lightFor(s.fragmentShader
        .replace('#include <common>', `#include <common>\n${HEAD}`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${BODY}`)
        // Rough aggregate scatters less grazing light than a smooth dielectric.
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= stSheen.x; reflectedLight.indirectSpecular *= stSheen.x; reflectedLight.indirectDiffuse *= stSheen.y;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), dFdx(vSt), dFdy(vSt), stBmp);'), rich);
    },
  });
  return { material: m, uniforms };
}
