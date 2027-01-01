/**
 * Lights each solid body from a few lights gathered once per body, in place of walking the
 * city light grid at every pixel. The rest of the standard material is unchanged.
 */
import * as THREE from 'three';
import { BEAM_NL } from '../../../render/fx/lib/beam';
import { CITY_DIRECT } from '../../../render/lighting/city/glsl';
import { extendMaterial, inject, sharedSlotData, sharedUniforms, slotIndex } from '../../../render/lighting/shared';
import { gatherLights, KEPT, LIGHT_FLOATS } from './gather';

const FROM = '    int base = srCityCell(srWorld);', TO = 'accD += E;\n      #endif\n      }\n    }\n';

/** Height above the feet at which a body's lights are gathered. */
const CHEST = 1.15;

const LOOP = /* glsl */ `
    int nb = int(vNb + 0.5) * ${KEPT * 2};
    for (int i = 0; i < ${KEPT}; i++) {
      vec4 nbL = nbLight[nb + i * 2];
      if (nbL.w < 0.0) break;
      vec4 nbR = nbLight[nb + i * 2 + 1];
      vec3 L = nbL.xyz, rad = nbR.rgb;
      float NoL = dot(N, L);
      if (NoL < -0.2) continue;
      float nbK = nbR.w < 0.0 ? -nbR.w : 1.0;
      accF += rad * nbK;
      bool beamL = nbL.w > 1.5;
      if (beamL) { NoL = saturate(NoL * 0.88 + 0.12) * smoothstep(-0.1, 0.05, NoL); NoL = ${BEAM_NL}; }
      else if (nbL.w > 0.5) NoL = (NoL + 0.2) * (1.0 / 1.2);
      if (NoL <= 0.0) continue;
      vec3 E = rad * NoL;
      float VoH = sqrt(saturate(0.5 + 0.5 * dot(L, V)) + 1e-6);
      float NoH = saturate((dot(N, L) + NoV) * 0.5 / VoH);
      float m = 1.0 - min(VoH, 1.0), m2 = m * m, fw = m2 * m2 * m;
      float sa = min(1.0, a + max(nbR.w, 0.0));
      float vis = 0.5 / (mix(2.0 * NoL * NoV, NoL + NoV, sa) + 1e-4);
      vec3 spec = E * nbK * (f0 + (f90 - f0) * fw) * min(srCityD(sa * sa, NoH) * vis, 30.0);
      accS += beamL ? spec * 0.4 : spec;
      accD += E * (0.96 - fw * f90);
    }
`;

/** CITY_DIRECT with its light loop replaced, or null when that code has changed shape. */
export function bodyLightChunk(): string | null {
  const a = CITY_DIRECT.indexOf(FROM), b = CITY_DIRECT.indexOf(TO);
  return a < 0 || b < a ? null : CITY_DIRECT.slice(0, a) + LOOP + CITY_DIRECT.slice(b + TO.length);
}

export interface BodyLights {
  /** Gather the lights on body `i`, standing at (x, y, z). */
  gather(i: number, x: number, y: number, z: number, scale: number, indoor: number): void;
}

/**
 * Patches a standard material whose vertex shader poses a body in `volumePose()` and reads its slot from `cUv.z`.
 * Two slots share one body's lights. Returns null, leaving the material alone, when city lighting is unavailable.
 */
export function lightBodies(mat: THREE.Material, bodies: number): BodyLights | null {
  const chunk = bodyLightChunk(), begin = THREE.ShaderChunk.lights_fragment_begin;
  const data = (sharedUniforms.srCityData?.value as THREE.DataTexture | undefined)?.image?.data;
  if (!chunk || !begin.includes(CITY_DIRECT) || !(data instanceof Float32Array)) return null;
  const size = bodies * KEPT * LIGHT_FLOATS, lights = new Float32Array(size).fill(-1);
  const g = slotIndex('city', 0) * 4, env = sharedSlotData();
  extendMaterial(mat, {
    id: `body-lights-v1-${bodies}`, order: 10, uniforms: { nbLight: { value: lights } },
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', 'flat varying float vNb;'), 'begin_vertex', 'vNb = floor(cUv.z * 0.5 + 0.25);');
      const f = inject(s.fragmentShader, 'common', `flat varying float vNb;\nuniform vec4 nbLight[${size / 4}];`);
      s.fragmentShader = f.replace('#include <lights_fragment_begin>', () => THREE.ShaderChunk.lights_fragment_begin.replace(CITY_DIRECT, () => chunk));
    },
  });
  return {
    gather(i, x, y, z, scale, indoor) {
      const at = i * KEPT * LIGHT_FLOATS, n = gatherLights(data, env, g, x, y + CHEST * scale, z, indoor, lights, at);
      if (n < KEPT) lights[at + n * LIGHT_FLOATS + 3] = -1;
    },
  };
}
