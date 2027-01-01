import { ORIGIN } from '../plan';
import { NC, knob } from './scheme';

export const f = (v: number) => v.toFixed(3);
export const O = `vec3(${ORIGIN.map(f).join(', ')})`;

export const COMMON = /* glsl */`
uniform vec4 uFfC[${NC}];
float ffSq(float x) { return x * x; }
float ffCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float ffIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
// A small fitting of radius r, widened to the pixel footprint with most of its energy kept.
float ffDot(vec2 d, float r, float px) {
  float R = max(r, px * 0.8);
  return exp(-dot(d, d) / (R * R)) * min(1.0, (r * r) / (R * R) * 1.6);
}
// Measured light to the scene, undoing the grade that follows.
vec3 ffOut(vec3 c) {
  c = max(c, 0.0);
  float l = bbLum(c);
  c = max(mix(vec3(l), c, ${knob('calC')}), 0.0);
  // The grade deepens shadows with distance.
  float far = smoothstep(20.0, 120.0, distance(vLmWorld, cameraPosition));
  c = pow(c, vec3(mix(min(${knob('calA')} + 0.12, 1.0), ${knob('calA')}, far))) * ${knob('calB')};
  // Let small fittings go past the shoulder.
  vec3 over = max(c - 0.9, 0.0);
  return bbScene(min(c, 0.9)) * (1.0 + over * 1.5);
}
// Light through a window: sheers at the sides, a lit ceiling and a pool around one lamp. Mean near 1.
float ffRoom(vec2 g, vec2 par, float seed, float sheer, float px) {
  float r1 = lmH(vec2(seed, 3.3)), r2 = lmH(vec2(seed, 7.9));
  vec2 d = g + par * 0.35;
  vec2 lp = d - vec2(0.25 + 0.5 * r1, 0.62);
  float room = 0.55 + 0.5 * smoothstep(0.0, 1.0, d.y) + 1.1 * exp(-dot(lp, lp) * 9.0);
  room *= 1.0 - 0.5 * step(d.y, 0.25 + 0.1 * r2) * step(0.3, lmH(vec2(floor(d.x * 4.0), seed)));
  float draw = mix(0.12, 0.5, step(0.6, r2)) * sheer;
  float cur = 1.0 - ffIn(g.x, draw, 1.0 - draw * (0.7 + 0.6 * r1), 0.04);
  if (draw > 0.45) cur = 1.0;
  float fold = 0.92 + 0.12 * sin(g.x * 40.0) * (1.0 - smoothstep(0.02, 0.08, px));
  float sh = (0.8 + 0.4 * g.y) * fold;
  float v = mix(room, sh, cur * min(sheer * 1.5, 1.0));
  v *= 0.7 + 0.3 * smoothstep(0.0, 0.12, min(min(g.x, 1.0 - g.x), 1.0 - g.y));
  return mix(v, 1.0, smoothstep(0.15, 0.5, px));
}
`;

export const HEAD = /* glsl */`
float ffPx = max(max(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))) * 0.7, 2e-3);
float ffK = uBay[0].w;
if (ffK > 0.0) {
vec3 ffOld = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
vec3 ffD0 = bbShow(ffOld);
float ffL0 = bbLum(ffD0);
vec3 ffC = ffD0;
vec3 ffP = vLmWorld - ${O};
vec3 ffN = inverseTransformDirection(normal, viewMatrix);
vec3 ffV = normalize(vLmWorld - cameraPosition);
// Surface detail relative to pale stone, and the hue of coloured materials.
float ffAlb = bbLum(diffuseColor.rgb);
float ffTex = clamp(ffAlb / 0.42, 0.05, 1.4);
if (ffTex > 0.5) ffTex = 1.0 + (ffTex - 1.0) * 0.6;
vec3 ffHue = diffuseColor.rgb / max(ffAlb, 0.01);
ffHue = mix(vec3(1.0), clamp(ffHue, 0.3, 2.5), 0.6);
float ffAO = clamp(lmAO, 0.15, 1.0);
float ffOcc = clamp(lmOcc, 0.2, 1.0);
float ffRel = ${knob('relief')};
float ffVar = ${knob('vary')};
float ffCon = ${knob('contrast')};
float ffDown = clamp(-ffN.y, 0.0, 1.0), ffUp = clamp(ffN.y, 0.0, 1.0);
`;

export const TAIL = /* glsl */`
if (ffK > 0.0) {
  float keep = 1.0 - ffK;
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
  totalEmissiveRadiance = totalEmissiveRadiance * keep + ffOut(ffC) * ffK * uLmGlow;
}
}
`;
