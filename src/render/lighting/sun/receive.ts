/**
 * Even reception of the sun shadow across shared surfaces. `?shadowfix=0` restores the earlier behaviour.
 * Kept free of imports so any host can read it.
 */
const query = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;

export const shadowReceiveOn = query?.get('shadowfix') !== '0';

/**
 * x share of a road's extra daytime fill moved into the direct sun, y share of that light returned,
 * z largest gain on the sun, w unused. Live for same-frame comparisons.
 */
export const receiveTune = { value: [shadowReceiveOn ? 1 : 0, 1, 0.6, 0] };
if (typeof window !== 'undefined') (window as { __shadowReceive?: unknown }).__shadowReceive = receiveTune.value;

export const RECEIVE_PARS = 'uniform vec4 uSrRecv;\n';

/**
 * Runs before `sky` scales the indirect light of a road. Fill above 1 stands in for bounce between
 * towers, but it also washes out sun shadows. In clear daylight that excess arrives through the sun.
 */
export const receiveRoad = (sky: string) => /* glsl */ `
#if defined(SR_LIT) && defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
if (uSrRecv.x > 0.0 && ${sky} > 1.0 && srQuality > 0.5) {
  const vec3 rw = vec3(0.2126, 0.7152, 0.0722);
  float rk = uSrRecv.x * smoothstep(0.1, 0.3, srSunDir.y) * (1.0 - smoothstep(0.15, 0.6, max(srOvercast, srRain)));
  float rkept = mix(${sky}, 1.0, rk);
  float rmoved = dot(reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular, rw) * (${sky} - rkept);
  float rfull = dot(material.diffuseContribution, rw) * dot(srLightColor, rw) * srLightIntensity * max(srLightDir.y, 0.2) * RECIPROCAL_PI;
  reflectedLight.directDiffuse *= 1.0 + min(uSrRecv.y * rmoved / max(rfull, 1e-4), uSrRecv.z);
  ${sky} = rkept;
}
#endif
`;
