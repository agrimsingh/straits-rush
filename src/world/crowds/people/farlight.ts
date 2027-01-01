/** Per-vertex city lighting for distant figures, so a full grandstand doesn't evaluate every floodlight per pixel. */
import * as THREE from 'three';
import { cityLightGlsl } from '../../../render/lighting/city';
import { CELL_CAP, CUTOFF, GRID_N, STRIDE } from '../../../render/lighting/city/layout';
import { SR_GLSL } from '../../../render/lighting/shared';

const NEEDED = ['srCityFetch(', 'srCityPool(', 'srCityFar(', 'srCityRecv(', 'srCityCell(', 'srCityBeam(vec4 C, vec4 K, vec3 L)', 'srCityNear(', 'SRC_MISC'];

/** Diffuse terms of the shared city lighting, evaluated once per vertex. Null when that path isn't available. */
export function farLightPars(): string | null {
  const city = cityLightGlsl('');
  if (!NEEDED.every((n) => city.includes(n))) return null;
  // Only take over when city lighting is the sole direct hook.
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (chunk.split('#ifndef SR_NO_DIRECT').length !== 2 || !chunk.includes('{ // citylight')) return null;
  return `${SR_GLSL}${city}
varying vec3 vCityD; varying vec3 vCityF;
void crowdCity(vec3 p, vec3 N, float indoor) {
  vCityD = vec3(0.0); vCityF = vec3(0.0);
  if (!srBound || SRC_GRID.w < 0.5) return;
  float nearW = srCityNear(p);
  vec3 D = vec3(0.0), F = vec3(0.0);
  if (nearW > 0.0) {
    int base = srCityCell(p);
    vec4 list = srCityFetch(base);
    for (int i = 0; i < ${CELL_CAP}; i++) {
      if (i == 8) list = srCityFetch(base + 1);
      float word = list.x, hi = floor(word * (1.0 / 4096.0)), idf = word - hi * 4096.0;
      if (idf < 0.5) break;
      list = (i & 1) == 0 ? vec4(hi, list.yzw) : vec4(list.yzw, 0.0);
      int id = int(idf) * ${STRIDE};
      vec4 A = srCityFetch(id);
      vec3 d = A.xyz - p;
      float d2 = max(dot(d, d), 1e-4), q = d2 * abs(A.w);
      if (q >= 1.0) continue;
      vec3 L = d * inversesqrt(d2);
      float NoL = dot(N, L);
      if (NoL < -0.2) continue;
      vec4 B = srCityFetch(id + 1), K = srCityFetch(id + 3);
      float win = 1.0 - q * q;
      float att = win * win * srCityBeam(srCityFetch(id + 2), K, L) / (d2 + B.w);
      if (A.w < 0.0) att *= 1.0 - indoor;
      vec3 rad = B.rgb * att;
      float fade = max(rad.r, max(rad.g, rad.b)) * ${(1 / CUTOFF).toFixed(4)} - 1.0;
      if (fade <= 0.0) continue;
      rad *= min(fade, 1.0);
      F += rad;
      if (K.w == 5.0) NoL = saturate(NoL * 0.88 + 0.12) * smoothstep(-0.1, 0.05, NoL);
      else if (K.w == 1.0) NoL = (NoL + 0.2) / 1.2;
      D += rad * max(NoL, 0.0) * 0.95;
    }
    F *= SRC_MISC.y;
    if (SRC_MISC.x > 0.5) {
      vec4 o = srCityPool((p.xz - SRC_GRID.xy) * (SRC_GRID.z / ${GRID_N}.0), 1.0);
      float rc = srCityRecv(o.a, p.y, N);
      D += o.rgb * rc; F += o.rgb * (rc * SRC_MISC.y);
    }
    D *= nearW; F *= nearW;
  }
  if (SRC_FAR.w > 0.0 && indoor < 1.0) {
    vec4 f = srCityFar(p.xz + N.xz * 5.0);
    float rc = srCityRecv(f.a, p.y, N) * (1.0 - nearW) * (1.0 - indoor);
    D += f.rgb * rc;
    F += f.rgb * (rc * SRC_MISC.y * 0.6 + 0.3 * (1.0 - smoothstep(0.0, 10.0, p.y - f.a)) * (0.8 - 0.3 * N.y) * (1.0 - indoor));
  }
${city.includes('#define SR_FIELD') ? '  D += srFieldDiffuse(p, N) * (1.0 - indoor);' : ''}
  vCityD = D; vCityF = F;
}
`;
}

export const FAR_LIGHT_VERT = 'crowdCity(gP, gN, vL.w);';
export const FAR_LIGHT_PARS = '#define SR_NO_DIRECT\nvarying vec3 vCityD; varying vec3 vCityF;';
