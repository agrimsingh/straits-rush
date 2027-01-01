// Tower 3 relit to early-evening 2026 photographs, with part of the exposure lost on the floodlit shore given back.

/** Four elevations per tower, in the layout mbfc-night.ts reads. Towers 1 and 2 are those of mbfc-fix-1.webp. */
export const MR_ATLAS = 'landmarks/marina-bay-financial-centre/mbfc-relit-1.webp';

/** Gain on lit windows and on the unlit facade with the exposure fully closed. */
const WINDOWS = 1.5, BODY = 2.4;

/**
 * The atlas was calibrated from the causeway, where auto exposure opens to +0.9 stops. Over the floodlit track it
 * closes to -0.9. Part of that gap is given back, easing off with distance, where haze already lifts the facade.
 */
export const MR_PARS = /* glsl */`
uniform float uLmEv;
vec3 mrShore(vec3 e, vec3 p) {
  vec3 eye = cameraPosition;
#ifdef SR_LIT
  if (srBound) eye = srMainCam;
#endif
  float w = clamp((0.9 - uLmEv) / 1.8, 0.0, 1.0) * (1.0 - smoothstep(400.0, 600.0, distance(eye, p)));
  if (w <= 0.0) return e;
  float l = dot(e, vec3(0.2126, 0.7152, 0.0722));
  return e * mix(1.0, mix(${BODY.toFixed(2)}, ${WINDOWS.toFixed(2)}, smoothstep(0.02, 0.25, l)), w);
}
`;
