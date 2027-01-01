// Holds back the night light of the hotel towers, end walls and SkyPark as auto exposure opens.
// That light was fitted from the floodlit track, where exposure sits between -0.9 and -0.7 stops. From the
// waterfront it opens toward +0.9 and the same radiance washes out, so part of the extra stops is taken back.
// At or below the anchor the output is untouched.
import * as THREE from 'three';

type V4 = [number, number, number, number];
/** Anchor in stops, then the share of each stop above it taken back on lit windows, unlit facade and end walls. */
const HOLD: V4 = [-0.5, 0.95, 1.4, 1.25];
/** Share taken back on the SkyPark, warmth added to lit windows, colour added to floodlight, forced exposure (9 = live). */
const TONE: V4 = [1.4, 0.35, 0.2, 9];

const flag = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('mbsev') : null;
const u = [new THREE.Vector4(), new THREE.Vector4()];
const set = (on: boolean, ev = 9) => {
  u[0].fromArray(HOLD); u[1].fromArray(TONE);
  if (!on) u[0].x = 9;
  u[1].w = ev;
};
set(flag !== 'off');
export const evUniforms = { uMbsEv: { value: u } };

/** `?mbsev=off` disables it; `?mbsev=dev` exposes `__mbsev.set(on, forcedEv?)` for cost checks. */
if (flag === 'dev' && typeof window !== 'undefined') (window as any).__mbsev = { set };

export const EV_PARS = /* glsl */`
uniform float uLmEv;
uniform vec4 uMbsEv[2];
float meOpen() {
  float ev = uMbsEv[1].w > 5.0 ? uLmEv : uMbsEv[1].w;
  return clamp(ev - uMbsEv[0].x, 0.0, 1.5) * smoothstep(0.3, 0.9, uLmNight);
}
// part: 0 glazing, 1 end walls and atrium, 2 SkyPark. c is radiance before exposure.
vec3 meHold(vec3 c, int part) {
  float open = meOpen();
  if (open <= 0.0) return c;
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float w = clamp(open / 1.2, 0.0, 1.0);
  if (part == 0) {
    float lit = smoothstep(0.04, 0.3, dot(c, W));
    c *= exp2(-open * mix(uMbsEv[0].z, uMbsEv[0].y, lit));
    vec3 gold = vec3(1.0, 0.62, 0.3) / 0.6777;
    return mix(c, gold * dot(c, W), uMbsEv[1].y * w * lit);
  }
  c *= exp2(-open * (part == 1 ? uMbsEv[0].w : uMbsEv[1].x));
  return max(mix(vec3(dot(c, W)), c, 1.0 + uMbsEv[1].z * w), 0.0);
}
`;
