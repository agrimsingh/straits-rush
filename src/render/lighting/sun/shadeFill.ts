/**
 * Fill inside shade. The shared environment light holds bounce from sunlit ground and facades, which
 * objects standing in the shade of trees and buildings should not get in full.
 * `?shadowfix=0` or `?inshade=0` turns it off, along with the road marking pass in ../inshade.
 * Kept free of imports so any host can read it.
 */
const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;

export const shadeFillOn = query?.get('shadowfix') !== '0' && query?.get('inshade') !== '0';

/** Live for same-frame comparisons. */
export const shadeFillTune = {
  /** Share of diffuse fill and of reflections removed from objects in full shade. */
  fill: shadeFillOn ? 0.6 : 0,
  gloss: shadeFillOn ? 0.6 : 0,
};
if (typeof window !== 'undefined') (window as { __shadeFill?: unknown }).__shadeFill = shadeFillTune;

const TAPS = 10;
const spiral = Array.from({ length: TAPS }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / TAPS), a = i * 2.39996;
  return `vec2(${(Math.cos(a) * r).toFixed(3)}, ${(Math.sin(a) * r).toFixed(3)})`;
}).join(', ');

/**
 * `float srOpenSun(vec3 worldPos, float clearance)`: 1 in open sun, 0 in full shade, averaged over
 * about a metre around the point. Occluders nearer than `clearance` metres toward the sun are ignored,
 * so an object's own shadow does not count. Reads the cascades and the baked masks.
 */
export const OPEN_SUN_GLSL = /* glsl */ `
		#define SR_OPEN_SUN
		${shadeFillOn ? '#define SR_SHADE_FILL' : ''}
		float srOpenSun(vec3 worldPos, float clearance) {
			float strength = sunLightShadows[0].shadowIntensity;
			if (strength <= 0.0) return 1.0;
			const vec2 taps[${TAPS}] = vec2[${TAPS}](${spiral});
			const float R = 1.2;
			float open = 1.0;
			for (int i = 0; i < 4; i++) {
				mat4 M = sunShadowMatrix[i];
				vec3 p = (M * vec4(worldPos, 1.0)).xyz;
				vec2 q = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25)) / 0.25;
				if (max(q.x, q.y) < 0.9 && p.z > 0.0 && p.z < 1.0) {
					float m = length(vec3(M[0][0], M[1][0], M[2][0]));
					float lift = (clearance + 0.05) / 3000.0;
					#ifdef USE_REVERSED_DEPTH_BUFFER
					p.z += lift;
					#else
					p.z -= lift;
					#endif
					open = 0.0;
					for (int k = 0; k < ${TAPS}; k++) open += texture(sunShadowMap[0], vec3(p.xy + taps[k] * (R * m), p.z));
					open /= ${TAPS}.0;
					break;
				}
			}
			#ifdef SR_SUN_MASK
			if (srMask[0].x > 0.5) {
				float b = srSunMask(worldPos) * 2.0;
				b += srSunMask(worldPos + vec3(0.8, 0.0, 0.3)) + srSunMask(worldPos - vec3(0.8, 0.0, 0.3));
				b += srSunMask(worldPos + vec3(-0.3, 0.0, 0.8)) + srSunMask(worldPos - vec3(-0.3, 0.0, 0.8));
				open *= b / 6.0;
			}
			#endif
			return mix(1.0, open, strength);
		}
`;

/** Appended to the shared fill hook. `slot`: x fill cut, y gloss cut, z cool tint, w road height under the kart. */
export const shadeFillBody = (slot: number) => /* glsl */ `
#if defined(SR_SHADE_FILL) && defined(USE_ENVMAP) && defined(RE_IndirectDiffuse) && !defined(SR_LOCAL_ENV) && !defined(SR_OWN_LIGHTMAP) && !defined(SR_NO_SHADE_FILL)
{
  vec4 isK = srEnv[${slot}];
  float isFar = distance(srWorld, srMainCam);
  // The road keeps its own fill, which ground metering answers for. Raised tops near the kart count as objects.
  float isObj = max(1.0 - smoothstep(0.6, 0.95, srWorldN.y), smoothstep(0.12, 0.25, srWorld.y - isK.w) * (1.0 - smoothstep(10.0, 16.0, isFar)));
  isObj *= (1.0 - smoothstep(60.0, 90.0, isFar)) * (1.0 - srIndoorMix);
  if (isK.x + isK.y > 0.0 && isObj > 0.0 && srSecondary < 0.5 && receiveShadow) {
    // Dapple under a crown counts nearly as full shade.
    float isS = smoothstep(0.15, 0.7, 1.0 - srOpenSun(vSunShadowWorldPosition.xyz, 2.8)) * isObj;
    vec3 isT = mix(vec3(1.0), vec3(0.93, 1.0, 1.1), isK.z * isS);
    vec3 isD = isT * (1.0 - isK.x * isS);
    #ifdef USE_LIGHTMAP
    irradiance = (irradiance - lightMapIrradiance) * isD + lightMapIrradiance;
    #else
    irradiance *= isD;
    #endif
    #if defined(STANDARD) && defined(RE_IndirectSpecular)
    vec3 isG = isT * (1.0 - isK.y * isS);
    radiance *= isG;
    #ifdef USE_CLEARCOAT
    clearcoatRadiance *= isG;
    #endif
    #endif
  }
}
#endif`;
