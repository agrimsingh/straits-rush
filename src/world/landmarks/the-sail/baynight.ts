// Night lighting shared by the CBD towers facing the bay: The Sail, Marina Bay Financial Centre and One Raffles Quay.
// It replaces their window and crown light after dusk and leaves daylight untouched. `?cbdnight=off` restores the old light.
import * as THREE from 'three';

type Look = { occ: number; gain: number; warm: number; crown: number; body: number; home: number; scheme: number };
const LOOKS: Record<string, Look | null> = {
  off: null,
  // Busy weekday evening: long runs of neutral-white office light, warm flats.
  busy: { occ: 0.5, gain: 1.15, warm: 0.3, crown: 1.3, body: 0.25, home: 0.17, scheme: 0 },
  // Warmer, sparser scheme with coloured crowns.
  warm: { occ: 0.36, gain: 1.5, warm: 0.85, crown: 1.7, body: 0.25, home: 0.18, scheme: 1 },
};
const DEFAULT = 'busy';

const A = new THREE.Vector4(), B = new THREE.Vector4();
function apply(l: Look | null) {
  if (!l) { A.set(0, 0, 0, 0); B.set(0, 0, 1, 0); return; }
  A.set(1, l.occ, l.gain, l.warm); B.set(l.crown, l.scheme, l.body, l.home);
}
const flag = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cbdnight') : null;
apply(LOOKS[flag && flag in LOOKS ? flag : DEFAULT]);

export const BAY_UNIFORMS = { uBayA: { value: A }, uBayB: { value: B } };

export const BAY_PARS = /* glsl */`
uniform vec4 uBayA, uBayB;
vec3 bayE = vec3(0.0);
float bayK = 0.0, bayBody = 1.0, bayKeep = 0.0;
float bayOn() { return uBayA.x * smoothstep(0.35, 0.9, uLmNight); }
float bayCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float bayIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
vec3 bayOfficeTone(float t, float warm) {
  vec3 cool = mix(vec3(0.7, 0.95, 0.95), vec3(1.0, 0.97, 0.82), smoothstep(0.0, 0.6, t));
  vec3 gold = mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.52, 0.18), smoothstep(0.2, 1.0, t));
  return mix(cool, gold, smoothstep(1.0 - warm - 0.08, 1.0 - warm + 0.08, t));
}
// Office floors. g in panes and floors, w its footprint. lo, hi bound the glazed part of a floor.
vec3 bayOffice(vec2 g, vec2 w, float seed, float occ, float warm, float lo, float hi) {
  // Past about a floor per pixel, group floors so runs stay readable.
  float grp = exp2(max(ceil(log2(max(w.y * 2.4, 1e-3))), 0.0));
  float fl = floor(g.y / grp);
  float r0 = lmH(vec2(fl * 1.31, seed + 0.5));
  float ten = lmH(vec2(floor((fl + seed) / 3.0), seed + 7.0));
  float p = clamp(occ * (0.1 + 1.9 * r0) * (0.55 + 0.9 * ten), 0.0, 0.97);
  float zl = (6.0 + floor(lmH(vec2(fl, seed + 3.0)) * 12.0)) * grp;
  float zx = g.x / zl + r0 * 7.0;
  vec2 zid = vec2(floor(zx), fl) + seed * 1.7;
  float cx = g.x / (2.0 * grp) + floor(r0 * 5.0) * 0.5;
  vec2 cid = vec2(floor(cx), fl) + seed * 2.9;
  float z = lmH(zid), c = lmH(cid + 11.0);
  float on = step(z, p) * step(0.12, c);
  on = max(on, step(0.95, c) * step(0.1, p));
  float zb = lmH(zid + 5.0), cb = lmH(cid + 3.0);
  float fb = lmH(vec2(fl, seed + 21.0));
  float lvl = (0.6 + 0.8 * zb) * (0.7 + 0.6 * cb) * (0.55 + 1.1 * fb * fb);
  lvl *= mix(1.0, 0.35, step(0.86, lmH(cid + 31.0)));
  float t = mix(lmH(vec2(floor((fl + seed) / 3.0), seed + 40.0)), lmH(zid + 17.0), 0.4);
  vec3 tone = bayOfficeTone(t, warm);
  float res = 1.0 - smoothstep(0.4, 0.9, w.y);
  float span = hi - lo;
  // A hot line of ceiling fittings over a dimmer room.
  float top = hi - 0.08 * span, mid = lo + 0.5 * span;
  float hot = bayCov(g.y, mid, top, w.y), room = bayCov(g.y, lo + 0.12 * span, mid, w.y);
  float px = 1.0 - smoothstep(0.5, 1.6, w.x);
  float dots = mix(0.75, 0.35 + 0.8 * bayCov(g.x + 0.3 * fl, 0.1, 0.8, w.x), px);
  float pane = mix(1.0, 0.6 + 0.8 * lmH(floor(g) + seed), px);
  float near = (hot * 2.3 * dots + room * 0.15) * pane;
  // Up close the whole room shows: a lit ceiling, fittings and desks in front.
  float close = 1.0 - smoothstep(0.04, 0.12, w.y);
  if (close > 0.0) {
    float pv = (fract(g.y) - lo) / span;
    float inside = bayCov(g.y, lo, hi, w.y);
    float lamp = bayCov(g.x * 1.0, 0.3, 0.7, w.x) * bayCov(pv * 4.0, 0.4, 0.6, w.y * 6.0) * step(0.55, pv);
    float desk = step(pv, 0.15 + 0.25 * lmH(vec2(floor(g.x), fl) + 51.0));
    float wall = (0.25 + 0.6 * smoothstep(0.1, 0.8, pv)) * (0.7 + 0.6 * lmH(vec2(floor(g.x * 0.5), fl) + 8.0));
    near = mix(near, inside * (wall + lamp * 2.5) * (1.0 - 0.7 * desk) * (1.0 - bayCov(g.x, -0.04, 0.04, w.x)), close);
  }
  float far = 0.5 * (0.5 + 0.8 * bayCov(g.y / grp, 0.3, 0.95, w.y / grp));
  vec3 e = tone * on * lvl * mix(far, near, res);
  return e * uBayA.z;
}
// Flats. uv in metres, fl floor height.
vec3 bayHome(vec2 uv, vec2 fw, float fl, float seed, float occ) {
  vec2 cell = vec2(3.4, fl);
  vec2 g = uv / cell, w = fw / cell;
  float grp = exp2(max(ceil(log2(max(w.y * 2.0, 1e-3))), 0.0));
  g /= grp;
  vec2 id = floor(g) + seed;
  vec2 flat_ = vec2(floor(g.x / 2.0 + mod(id.y, 2.0) * 0.5), id.y) + seed;
  float stack = lmH(vec2(floor(g.x / 3.0), floor(g.y / 8.0)) + seed + 2.0);
  float p = occ * (0.5 + 1.0 * stack);
  float on = step(lmH(flat_), p * 1.3) * step(0.25, lmH(id + 9.0));
  float b = lmH(id + 4.0), t = lmH(flat_ + 6.0);
  t = clamp(t + (0.5 - uBayA.w) * 0.5, 0.0, 1.0);
  vec3 tone = t < 0.4 ? mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.7, 0.4), t / 0.4)
    : t < 0.85 ? mix(vec3(1.0, 0.78, 0.52), vec3(1.0, 0.9, 0.75), (t - 0.4) / 0.45) : vec3(0.82, 0.9, 1.0);
  float lvl = 0.45 + 1.8 * b * b;
  vec2 ww = w / grp;
  float m = bayCov(g.x, 0.1, 0.9, ww.x) * bayCov(g.y, 0.22, 0.85, ww.y);
  float pv = clamp((fract(g.y) - 0.22) / 0.63, 0.0, 1.0);
  float curt = step(0.6, lmH(id + 15.0));
  float shape = mix(0.6 + 0.8 * pv, 0.75, curt);
  shape *= mix(1.0 - 0.8 * bayCov(g.x * 2.0, -0.03, 0.03, ww.x * 2.0), 1.0, smoothstep(0.1, 0.3, ww.x));
  shape = mix(shape, 1.0, smoothstep(0.3, 0.8, ww.y));
  return tone * on * lvl * m * 1.9 * shape * uBayA.z;
}
`;

/** Closes the `lit` pass: swaps in the light gathered in bayE. */
export const BAY_LIT = /* glsl */`
if (bayK > 0.0) {
  float bk = mix(1.0, bayBody, bayK);
  reflectedLight.directDiffuse *= bk; reflectedLight.indirectDiffuse *= bk;
  reflectedLight.directSpecular *= bk; reflectedLight.indirectSpecular *= bk;
  totalEmissiveRadiance = mix(totalEmissiveRadiance, totalEmissiveRadiance * bayKeep + bayE * lmDisplay() * uLmGlow, bayK);
}
`;
