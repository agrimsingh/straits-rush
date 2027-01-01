// One shared material for every bespoke surface on the route. Each vertex names its surface,
// which picks a scan from the shared PBR library.
import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import { pbrGlsl } from '../../render/materials/pbr/glsl';
import { loadPbr, pbrUniforms } from '../../render/materials/pbr/store';
import { PROFILES } from '../../render/water/profiles';

/**
 * Surface ids understood by the shader. `vivid` keeps full saturation. On `cast` and `soffit` (bridge concrete)
 * aM.z is the sky visibility, aM.w > 0.5 leaves out the pour joints, and the bridge fittings set through uB0..uB2 light them.
 * On `flag` aM.z is how freely the cloth moves. On `led` the strip shows only toward dusk.
 * `hull` is barge plating with rust running down from the top edge; uv.y is the drop below that edge, negated.
 * `mark` is painted race marking, kept clear of tide staining. `lit` is the inside of the underpasses: aM.z is the
 * light from the ceiling strip and aM.w > 0.5 lays floor tiles. `card` samples the cut-out atlas, with aM.z as for `lit`.
 * `wash` is the white painted concrete of Elgin Bridge: aM.z is daylight bounced into its shade, aM.w the blue floodlight at night.
 */
export const M = { concrete: 0, metal: 1, rubber: 2, ashlar: 3, plank: 4, cloth: 5, plain: 6, water: 7, vivid: 8, cast: 9, sand: 10, flag: 11, led: 12, deck: 13, soffit: 14, hull: 15, mark: 16, lit: 17, card: 18, wash: 19 } as const;

const SCANS = ['CONCRETE', 'PAINTED_METAL', 'CONCRETE_FLOOR', 'STONE', 'TIMBER', 'FABRIC', 'PAINT', '', 'PAINT', 'CONCRETE_WHITE', 'CONCRETE_FLOOR', 'FABRIC', '', 'GRANITE_HONED', 'CONCRETE', 'PAINTED_METAL', 'PAINT', 'CONCRETE_WHITE', '', 'CONCRETE_WHITE'];
const STRENGTH = [1.1, 0.8, 0.6, 1.0, 1.0, 0.8, 0.6, 0, 0.5, 0.8, 0.5, 0.7, 0, 0.9, 0.8, 0.8, 0.35, 0.4, 0, 0.3];
const N = SCANS.length;
const RIVER = PROFILES.river.scatter.map((c) => c.toFixed(3)).join(', ');

const FINISH = /* glsl */ `
normal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), rGx, rGy, rBmp);
#ifdef SR_LIT
srAO *= rAO; srSurfaceHeight = rHt; srSkyVis *= rSky;
srLocalIrradiance += rLit * mix(0.5, 1.0, srNight) + rIn;
if (rWater > 0.5) { srWetMask = 0.0; srPuddleMask = 0.0; }
#endif
`;

const HEAD = /* glsl */ `
varying vec2 vU; varying vec4 vM; varying vec3 vRW; varying vec3 vRN;
uniform float uWater, uTime;
uniform vec4 uB0, uB1, uB2;
uniform sampler2D uAtlas;
const int R_SCAN[${N}] = int[${N}](${SCANS.map((s) => (s ? `PBR_${s}` : '-1')).join(', ')});
const float R_K[${N}] = float[${N}](${STRENGTH.map((k) => k.toFixed(2)).join(', ')});
float rF(vec2 p) { return pbrNoise(p) * 0.6 + pbrNoise(p * 2.9 + 3.1) * 0.4; }
// Thin line at every multiple of 1, filtered by pixel size.
float rLine(float x, float w, float fw) { float d = abs(fract(x + 0.5) - 0.5); return (1.0 - smoothstep(w, w + fw, d)) * (1.0 - smoothstep(0.05, 0.3, fw)); }
`;

const SURF = /* glsl */ `
vec2 rBmp = vec2(0.0), rGx = dFdx(vU), rGy = dFdy(vU); float rAO = 1.0, rHt = 0.5, rSky = 1.0, rWater = 0.0; vec3 rLit = vec3(0.0), rIn = vec3(0.0);
{
  int id = clamp(int(vM.x + 0.5), 0, ${N - 1});
  bool cast_ = id == 9 || id == 14;
  vec3 alb = diffuseColor.rgb; float rgh = vM.y, met = cast_ || id == 11 || id >= 17 ? 0.0 : vM.z;
  float glow = cast_ || id == 17 || id == 19 ? 0.0 : vM.w;
  vec2 p = vU; float fw = max(length(rGx), length(rGy)) + 1e-4;
  float near = 1.0 - smoothstep(0.01, 0.08, fw);
  float upright = 1.0 - smoothstep(0.5, 0.8, abs(vRN.y));
  vec4 mac = pbrMacro(p / 23.0, rGx / 23.0, rGy / 23.0);
  float broad = mac.r;
  float on = pbrReady();
  if ((glow <= 0.0 || id == 16) && id != 7 && id != 18) {
    if (R_SCAN[id] >= 0) {
      float k = R_K[id];
      PbrSample s = pbrSample(R_SCAN[id], p, rGx, rGy);
      pbrApply(s, k, 1.0, alb, rgh, met);
      rBmp = s.normal * k; rAO = s.ao; rHt = s.height;
    }
    alb *= 1.0 + ((mac.r - 0.5) * 0.3 + (mac.b - 0.5) * 0.2) * on;
    // Weathered paint and stone sit below full saturation, and reflectance varies in patches.
    alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, id == 8 || id == 16 ? 1.0 : 0.72);
    rgh += ((mac.a - 0.5) * 0.3 + (mac.b - 0.5) * 0.15) * on + 0.08;
    // Dust settles on upward faces.
    float dust = smoothstep(0.6, 0.95, vRN.y) * smoothstep(0.35, 0.8, mac.a) * on;
    alb = mix(alb, vec3(0.2, 0.185, 0.16), dust * 0.18); rgh += dust * 0.1;
  }
  if (id == 7) {
    // Wake roller: river-coloured body, aerated water toward the crest and fine foam along it.
    rWater = 1.0;
    float amt = vColor.r;
    vec2 w = vec2(p.x, p.y + uTime * 2.2);
    float streak = pbrNoise(w * vec2(1.8, 0.7)) * 0.5 + pbrNoise(w * vec2(5.0, 2.5) + 4.0) * 0.5;
    float fine = pbrNoise(w * 11.0) * 0.45 + pbrNoise(w * 27.0 + 9.0) * 0.35 + pbrNoise(w * 61.0) * 0.2;
    float lace = mix(fine, 0.5, smoothstep(0.04, 0.15, fw));
    // Broken white water: clumps of foam with darker gaps, over a pale aerated body.
    float clump = smoothstep(0.3, 0.7, rF(w * vec2(0.7, 1.1) + 11.0));
    float body = amt * (0.3 + 0.55 * streak + 0.75 * clump);
    float foam = smoothstep(0.52, 0.76, body + (lace - 0.5) * 1.1) * smoothstep(0.05, 0.3, amt);
    float churn = smoothstep(0.15, 0.7, body);
    vec3 col = vec3(${RIVER});
    col = mix(col, vec3(0.13, 0.14, 0.11), churn * 0.7);
    alb = mix(col, vec3(0.82, 0.83, 0.8) * (0.65 + 0.55 * lace), foam);
    // Aerated water scatters light, which keeps the foam readable in shade.
    rIn = vec3(0.9, 0.95, 1.0) * foam * 0.35;
    rgh = mix(0.22, 0.85, max(foam, churn * 0.3));
    vec2 q = vec2(p.x * 2.1 + p.y * 0.7, p.y * 3.7 + uTime * 3.0);
    float a0 = rF(q), ax = rF(q + vec2(0.12, 0.0)), ay = rF(q + vec2(0.0, 0.12));
    rBmp = (vec2(ax, ay) - a0) * 1.1 * (1.0 - foam * 0.3) * (1.0 - smoothstep(0.1, 0.4, fw));
  }
  if (id == 10) {
    // Damp patches, clods and the ruts tyres leave along the hold.
    float grain = pbrNoise(p * 60.0), heap = rF(p * 1.3), damp = smoothstep(0.45, 0.75, rF(p * 0.35 + 5.0));
    float rut = smoothstep(0.55, 0.9, pbrNoise(vec2(p.x * 2.4, p.y * 0.12))) * (1.0 - upright);
    alb *= (0.88 + 0.2 * heap + (grain - 0.5) * 0.3 * near) * (1.0 - 0.22 * damp) * (1.0 - 0.12 * rut);
    rBmp += (vec2(pbrNoise(p * 3.0), pbrNoise(p * 3.0 + 7.0)) - 0.5) * 0.5 + (vec2(pbrNoise(p * 9.0), pbrNoise(p * 9.0 + 3.0)) - 0.5) * 0.4 * near;
    rgh = 0.95;
  }
  if (id == 13) {
    // Granite paving with faint joints and uneven courses.
    vec2 c = p / vec2(0.9, 0.6); float row = floor(c.y);
    c.x = c.x * (0.8 + 0.4 * pbrHash(vec2(row, 3.0))) + pbrHash(vec2(row, 7.0));
    float j = max(rLine(c.x, 0.005, fw / 0.9), rLine(c.y, 0.008, fw / 0.6));
    alb *= (0.95 + 0.08 * pbrHash(floor(c))) * (1.0 - 0.16 * j) * (0.94 + 0.12 * rF(p * 0.4));
    rgh += j * 0.1;
  }
  if (id == 15) {
    // Welded plates, each a slightly different shade, with rust weeping from the top edge and the seams.
    vec2 c = vec2(p.x / 3.0, p.y / 1.2);
    float seam = max(rLine(c.x, 0.004, fw / 3.0), rLine(c.y, 0.01, fw / 1.2));
    alb *= (0.85 + 0.3 * pbrHash(floor(c))) * (1.0 - 0.35 * seam * upright);
    float drop = max(-p.y, 0.0), col = pbrNoise(vec2(p.x * 7.0, 1.0)) * 0.6 + pbrNoise(vec2(p.x * 23.0, 4.0)) * 0.4;
    float len = 0.2 + 1.8 * smoothstep(0.4, 0.85, pbrNoise(vec2(p.x * 1.3, 9.0)));
    float weep = (1.0 - smoothstep(0.0, len, drop)) * smoothstep(0.5, 0.8, col) * upright;
    float blot = smoothstep(0.62, 0.85, rF(p * 1.8 + 3.0));
    float rust = clamp(weep * 0.7 + blot * 0.3, 0.0, 1.0);
    alb = mix(alb, vec3(0.1, 0.05, 0.028) * (0.7 + 0.6 * pbrNoise(p * 14.0)), rust);
    rgh = max(mix(rgh, 0.95, rust), 0.8); met = 0.0;
  }
  if (id == 16) {
    float wear = smoothstep(0.55, 0.9, rF(p * 2.5)) * 0.25 + smoothstep(0.6, 0.9, pbrNoise(vec2(p.x * 6.0, p.y * 0.5))) * 0.15;
    alb *= 1.0 - wear; glow *= 1.0 - wear;
  }
  if (id == 17) {
    if (vM.w > 0.5) {
      // Long pale floor tiles with a dark border against each wall; uv.x runs from -1 to 1 across.
      vec2 c = vec2(p.x * 2.1, p.y) / vec2(0.3, 0.6);
      float j = max(rLine(c.x, 0.012, fw / 0.3), rLine(c.y, 0.006, fw / 0.6));
      alb *= (0.96 + 0.06 * pbrHash(floor(c))) * (1.0 - 0.2 * j);
      alb = mix(alb, vec3(0.06), smoothstep(0.86, 0.87, abs(p.x)));
    }
    rSky = 0.3; rIn = vec3(1.0, 0.98, 0.95) * vM.z;
  }
  if (id == 19) {
    // Clean paint: most of the broad mottling is taken back out, leaving faint runoff down the upright faces.
    alb = mix(alb, vColor.rgb, 0.6);
    float run = smoothstep(0.6, 0.9, pbrNoise(vec2(p.x * 2.6, p.y * 0.25))) * upright;
    alb *= 1.0 - 0.06 * run;
#ifdef SR_LIT
    float dayK = 1.0 - smoothstep(0.1, 0.7, srNight), litK = smoothstep(0.15, 0.7, srNight);
    rIn = srLightColor * srLightIntensity * max(srLightDir.y, 0.0) * vM.z * dayK;
    // At night the blue floodlight carries the bridge; other light reaching the white paint is held down.
    totalEmissiveRadiance += alb * vec3(0.012, 0.1, 0.6) * vM.w * litK;
    alb *= mix(vec3(1.0), vec3(0.03, 0.08, 0.3) * (0.35 + 0.6 * min(vM.w, 2.0)), litK);
    rgh = mix(rgh, 1.0, litK);
#endif
  }
  if (id == 18) {
    vec4 t = textureGrad(uAtlas, p, rGx, rGy);
    vec2 q0 = rGx * vec2(1024.0, 2048.0), q1 = rGy * vec2(1024.0, 2048.0);
    // Keep thin ironwork from thinning away in the smaller mips.
    float l = max(0.0, 0.5 * log2(max(dot(q0, q0), dot(q1, q1)) + 1e-6));
    if (t.a * (1.0 + l * 0.22) < 0.45) discard;
    alb *= t.rgb;
    if (vM.z > 0.0) { rSky = 0.3; rIn = vec3(1.0, 0.98, 0.95) * vM.z; }
  }
  if (cast_) {
    rSky = vM.z;
    float h = vRW.y - uWater;
    if (id == 9) {
      // Horizontal pour joints every 1.3 m with rain streaks running down from each.
      float cy = (h - 0.2) / 1.3, row = floor(cy), below = (1.0 - fract(cy)) * 1.3;
      float jointed = upright * (1.0 - step(0.5, vM.w));
      float j = rLine(cy, 0.008, fw / 1.3) * jointed;
      float col = pbrNoise(vec2(p.x * 5.0, row * 3.7)) * 0.6 + pbrNoise(vec2(p.x * 17.0, row)) * 0.4;
      float len = 0.15 + 1.1 * smoothstep(0.45, 0.85, pbrNoise(vec2(p.x * 1.7, row * 5.1)));
      float st = (1.0 - smoothstep(0.0, len, below)) * smoothstep(0.45, 0.8, col) * jointed;
      float run = smoothstep(0.55, 0.85, pbrNoise(vec2(p.x * 2.2, h * 0.18))) * upright;
      alb *= mix(vec3(1.0), vec3(0.62, 0.6, 0.56), clamp(st * 0.6 + run * 0.4, 0.0, 1.0));
      alb *= 1.0 - 0.25 * j; rAO *= 1.0 - 0.25 * j;
      // Dark tidal band with a ragged top.
      float t = h + (pbrNoise(vec2(p.x * 1.5, 1.0)) - 0.5) * 0.25 + (pbrNoise(vec2(p.x * 9.0, h * 6.0)) - 0.5) * 0.15;
      float tide = (1.0 - smoothstep(0.6, 1.05, t)) * upright;
      alb = mix(alb, vec3(0.07, 0.062, 0.048) * (0.7 + 0.6 * pbrNoise(p * 9.0)), tide * 0.88);
      alb *= 1.0 - 0.18 * (1.0 - smoothstep(0.8, 1.6, t)) * upright;
      rgh = mix(rgh, 0.4, 1.0 - smoothstep(0.0, 0.5, t));
    } else {
      // Formwork boards along the soffit and a construction joint every few metres.
      float j = rLine(p.x / 11.0 + 0.3, 0.002, fw / 11.0);
      float damp = smoothstep(0.45, 0.8, rF(p * vec2(0.35, 0.2)));
      alb *= (1.0 - 0.18 * j) * mix(vec3(1.0), vec3(0.72, 0.7, 0.66), damp * 0.7);
    }
    // Fittings sit on both pier walls in a regular row; each throws a pool that dies away over a few metres.
    vec2 rel = vRW.xz - uB0.xy;
    float bx = dot(rel, vec2(-uB0.w, uB0.z)), bz = dot(rel, uB0.zw) - uB1.x * bx;
    float wall = bz < uB1.y ? uB1.z : uB1.w, inward = bz < uB1.y ? 1.0 : -1.0;
    float fx = (clamp(floor(bx / uB2.x), -uB2.y, uB2.y - 1.0) + 0.5) * uB2.x;
    vec3 dl = vec3(fx - bx, uB2.z - h, (wall - bz) * inward + 0.5);
    float q = dot(dl, dl), fall = 1.0 / (1.0 + q / 2.2);
    float inside = smoothstep(uB2.w + 0.5, uB2.w - 1.0, abs(bx));
    rLit = vec3(1.0, 0.7, 0.42) * fall * fall * 4.0 * inside;
    // Coloured wash from the LED strips that follow the outer arch edges.
    float edge = max(uB2.w - abs(bx), 0.0);
    rLit += vec3(0.55, 0.42, 1.0) * exp(-edge / 1.8) * smoothstep(1.0, 4.0, h) * (id == 14 ? 0.6 : 0.0);
#ifndef SR_LIT
    totalEmissiveRadiance += alb * rLit * 0.2;
#endif
  }
  bool masonry = id == 0 || id == 3;
  if (upright > 0.0 && (masonry || id == 1 || id == 4 || id == 9)) {
    alb *= mix(vec3(1.0), vec3(0.6, 0.58, 0.53), pbrWear(p, rGx, rGy, -1.0) * upright * (id == 1 ? 0.35 : 0.7));
#ifdef R_RICH
    if ((masonry || id == 9) && near > 0.0) {
      vec3 rnd; vec2 size = vec2(1.6, 1.4);
      vec2 uv = pbrScatter(p, vec2(5.0, 3.0), size, 0.35, 3.0, rnd);
      pbrApplyDecal(pbrDecal(rnd.y < 0.5 ? PBRD_LEAK : PBRD_STAIN, uv, rGx / size, rGy / size), near * 0.6, alb, rgh);
      uv = pbrScatter(p + 1.7, vec2(4.0, 1.2), vec2(1.8, 0.5), 0.25, 8.0, rnd);
      pbrApplyDecal(pbrDecal(PBRD_SCUFF, uv, rGx / vec2(1.8, 0.5), rGy / vec2(1.8, 0.5)), near * 0.5, alb, rgh);
    }
#endif
  }
  // Tide line: algae and a wet sheen just above the river.
  if ((id < 7 || id == 8) && glow <= 0.0 && vRW.y < uWater + 2.6) {
    float reachT = masonry ? 1.7 * upright + 0.8 : 0.8;
    float h = vRW.y - uWater + (pbrNoise(vRW.xz * 1.7) - 0.5) * 0.4 + (broad - 0.5) * 0.5 + (mac.g - 0.5) * 0.6 * upright;
    float tide = 1.0 - smoothstep(0.1, min(reachT, 2.0), h);
    alb = mix(alb, alb * vec3(0.55, 0.56, 0.48), tide * 0.8);
    rgh = mix(rgh, 0.45, 1.0 - smoothstep(0.0, 0.4, h));
  }
  // Fittings vary a little and read faintly by day; gameplay markers (glow below 1) stay on.
  float vary = 0.85 + 0.3 * pbrHash(floor(vRW.xz / 4.0));
  float day = 1.0;
#ifdef SR_LIT
  day = glow < 1.0 ? mix(0.6, 1.0, srNight) : mix(0.3, 1.0, srNight);
  if (id == 12) day = mix(0.06, 1.0, smoothstep(0.05, 0.7, srNight));
#endif
  if (id == 12 || id == 16) vary = 1.0;
  if (id == 12) alb = vec3(0.5);
#ifndef SR_LIT
  totalEmissiveRadiance += alb * rIn * 0.3;
#endif
  diffuseColor.rgb = alb; roughnessFactor = clamp(rgh, 0.05, 1.0); metalnessFactor = met;
  totalEmissiveRadiance += (id == 18 ? alb : vColor.rgb) * glow * day * vary;
}
`;

const VERT = /* glsl */ `
vU = uv; vM = aM; vRN = normal;
if (abs(aM.x - 11.0) < 0.5) {
  // Cloth ripples across the wind.
  float ph = uTime * 7.0 - uv.x * 3.2 + position.x * 0.7 + position.z * 0.4;
  transformed += normal * (sin(ph) + 0.4 * sin(ph * 2.3)) * 0.12 * aM.z;
}
vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;`;

export function surfaceMaterial(ctx: WorldContext, water: number, rich: boolean, atlas: THREE.Texture) {
  void loadPbr(ctx.renderer);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  m.name = 'river-run-surface';
  m.userData.pbr = 'own';
  if (rich) m.defines = { R_RICH: '' };
  // uB0: bridge centre and axis. uB1: skew, channel middle, pier faces. uB2: fitting pitch, count per side, height, half width.
  const u = { uAtlas: { value: atlas }, uWater: { value: water }, uTime: { value: 0 }, uB0: { value: new THREE.Vector4() }, uB1: { value: new THREE.Vector4() }, uB2: { value: new THREE.Vector4(10, 1, 0, 0) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, pbrUniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aM; uniform float uTime; varying vec4 vM; varying vec2 vU; varying vec3 vRW; varying vec3 vRN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${pbrGlsl}\n${HEAD}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${SURF}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FINISH}`);
  };
  m.customProgramCacheKey = () => `river-run-surface-${rich ? 1 : 0}`;
  const out = ctx.materials.extend ? ctx.materials.extend(m, { wettable: 0.8, porosity: 0.5, macro: 0 }) : m;
  return { material: out, uniforms: u };
}

/** Soft foam rings on the water (aM.x 0) and contact shade on the ground (aM.x 1, drawn as dark alpha). */
export function decalMaterial(ctx: WorldContext, time: THREE.IUniform<number>) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.name = 'river-run-decal';
  m.userData.pbr = 'own';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aM; varying vec2 vU; varying vec4 vM; varying vec3 vRW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = uv; vM = aM; vRW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vU; varying vec4 vM; varying vec3 vRW; uniform float uTime;
float dH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float dN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dH(i), dH(i + vec2(1, 0)), f.x), mix(dH(i + vec2(0, 1)), dH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float r = vM.z > 0.5 ? abs(vU.x) : length(vU); float fade = 1.0 - smoothstep(60.0, 140.0, length(vViewPosition));
  if (vM.x < 0.5) {
    float n = dN(vRW.xz * 5.0 + vec2(uTime * 0.4, uTime * 0.2)) * 0.5 + dN(vRW.xz * 14.0 - uTime * 0.3) * 0.3 + dN(vRW.xz * 31.0 + uTime * 0.5) * 0.2;
    float env = (1.0 - smoothstep(0.4, 0.95, r + (n - 0.5) * 0.4));
    float ring = env * smoothstep(0.4, 0.7, n + 0.2 * env);
    float ripple = smoothstep(0.7, 1.0, sin(r * 18.0 - uTime * 2.5 + n * 3.0)) * (1.0 - smoothstep(0.5, 1.0, r)) * 0.18;
    diffuseColor = vec4(vec3(0.55, 0.55, 0.52), clamp(ring * 0.45 + ripple, 0.0, 1.0) * vM.y * fade);
  } else {
    float a = 1.0 - clamp(r, 0.0, 1.0);
    diffuseColor = vec4(vec3(0.0), a * a * vM.y * fade);
  }
  if (diffuseColor.a < 0.01) discard; }`);
  };
  m.customProgramCacheKey = () => 'river-run-decal';
  return ctx.materials.extend ? ctx.materials.extend(m, { wettable: 0, macro: 0 }) : m;
}
