// One extension of the shared kit material for every opaque Flyer surface, so the custom look costs no draw calls.
// Channels: spec.shift = role, t1 = (cell, fill), t2 = second colour, t3 = light colour,
// t5.yzw = (glow.base, glow.reach, glow.day), t4.x = glow.lit, t8.x = glow.floor, vLmInfo.y = light weight.
import * as THREE from 'three';
import { extendUber } from '../_kit/kit';
import { FG_CODE, FG_LIT, FG_PARS, FG_POST } from './flyer-geo-look';
import { FX_CODE, FX_FRONT, FX_LIT, FX_PARS, FX_POST, FX_PRE, FX_TERM, fxUniforms } from './flyer-light';
import { FF_CODE, FF_PARS, FF_VERT, FF_VPARS } from './flyer-light-front';
import { LEVELS, SIGN_BED, SLAB } from './layout';
import { PHOTO_CODE, PHOTO_GLASS, PHOTO_LIT, PHOTO_PARS, photoUniforms } from './photo';
import { CAPSULE_COUNT, CAPSULE_FLOOR, FRAME, RIM_R } from './wheel';

export const ROLE = { plain: 0, rim: 1, column: 2, cabin: 3, ring: 4, wall: 5, glass: 6, soffit: 7, fascia: 8, roof: 9, paving: 10, leaf: 11, wrap: 12, wash: 13, lamp: 14, forecourt: 16, room: 17, cabIn: 18 } as const;

const f = (v: number) => v.toFixed(5);
const BAY = (Math.PI * 2 * RIM_R) / CAPSULE_COUNT;

const PARS = /* glsl */`
varying vec3 vFlP;
varying vec3 vFlN;
uniform vec4 uFlSign; // forecourt sign: x, z, half length, yaw

vec3 flL(vec3 w) { const float c = ${f(Math.cos(FRAME.rotationY))}, s = ${f(Math.sin(FRAME.rotationY))}; return vec3(c * w.x - s * w.z, w.y, s * w.x + c * w.z); }
// Filtered thin line: keeps energy when narrower than a pixel.
float flLine(float d, float h, float px) { float e = max(h, px * 0.5); return clamp(0.5 - (abs(d) - e) / max(px, 1e-4), 0.0, 1.0) * (h / e); }
float flGrid(float x, float period, float h, float px) { return mix(flLine((fract(x / period + 0.5) - 0.5) * period, h, px), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period)); }
// Storey under y: x index, y floor, z soffit.
vec3 flTier(float y) {
  if (y < ${f(LEVELS[0] - 0.05)}) return vec3(0.0, 0.0, ${f(LEVELS[0] - SLAB)});
  if (y < ${f(LEVELS[1] - 0.05)}) return vec3(1.0, ${f(LEVELS[0])}, ${f(LEVELS[1] - SLAB)});
  return vec3(2.0, ${f(LEVELS[1])}, ${f(LEVELS[2] - SLAB)});
}
// Light falling down a facade from the downlights spaced every 4.5 m along u.
float flScallop(float u, float depth, float px) {
  float d = (fract(u / 4.5) - 0.5) * 4.5;
  float w = 0.6 + depth * 0.5;
  float lobe = min(exp(-d * d / (2.0 * w * w)) * 1.5 / w + 0.15, 1.8);
  lobe = mix(lobe, 0.8, smoothstep(0.8, 2.2, px));
  return lobe * (0.25 + 1.1 * exp(-depth / 2.6)) * smoothstep(0.0, 0.5, depth);
}
float flSection(float u, float tier) { return lmH(vec2(floor(u / 18.0 + tier * 0.37), tier + 3.0)); }

// Cabin interior seen along ray d from p. Returns albedo-like daylight tone in rgb; w = direct lamp glow.
vec4 flCabin(vec3 p, vec3 d, float seed) {
  const float R = 1.86, F = ${f(CAPSULE_FLOOR)}, C = 1.35, E = 3.3;
  vec2 o = p.xy, q = d.xy;
  float a = max(dot(q, q), 1e-5), b = dot(o, q);
  float t = (-b + sqrt(max(b * b - a * (dot(o, o) - R * R), 0.0))) / a;
  float tf = d.y < 0.0 ? (F - p.y) / d.y : 1e3, tc = d.y > 0.0 ? (C - p.y) / d.y : 1e3;
  float te = ((d.z > 0.0 ? E : -E) - p.z) / (abs(d.z) < 1e-4 ? 1e-4 : d.z);
  t = max(min(t, min(tf, min(tc, te))), 0.0);
  vec3 h = p + d * t;
  float lampK = 0.55 + 0.45 * exp(-abs(h.x) * 0.8);
  vec4 r;
  if (t == tf) {
    float grate = 0.85 + 0.15 * step(0.5, fract(h.z * 2.0));
    r = vec4(vec3(0.16, 0.16, 0.16) * grate * lampK, 0.0);
  } else if (t == tc) {
    float strip = step(abs(abs(h.x) - 0.7), 0.07);
    r = vec4(vec3(0.42) * (0.8 + 0.2 * step(0.06, fract(h.z / 1.2))), strip * 4.0);
  } else {
    bool win = t == te ? length(h.xy) < 1.45 : (h.y > -1.15 && h.y < 1.4 && abs(h.y - 0.2) > 0.1);
    float mull = t == te ? step(abs(h.x), 0.06) + step(abs(abs(h.x) - 0.8), 0.05) : step(abs(abs(h.z) - 1.35), 0.22);
    vec3 outside = mix(vec3(0.10, 0.13, 0.13), vec3(0.5, 0.62, 0.72), smoothstep(-0.15, 0.12, d.y));
    if (win && mull < 0.5) r = vec4(outside, -1.0); else r = vec4(vec3(0.36) * lampK, 0.0);
  }
  // Side bench along the far flank and a handrail on the near one.
  float side = abs(d.x) > 1e-3 ? sign(d.x) : 1.0;
  float tb = (side * 1.05 - p.x) / (abs(d.x) < 1e-3 ? 1e-3 : d.x);
  if (tb > 0.0 && tb < t) {
    vec3 k = p + d * tb;
    if (k.y < F + 0.5 && abs(k.z) < 2.6 && abs(k.z) > 0.7) { r = vec4(vec3(0.5, 0.5, 0.48) * (k.y > F + 0.42 ? 1.2 : 0.5), 0.0); t = tb; }
    else if (abs(k.y - (F + 1.0)) < 0.03 && abs(k.z) > 0.7) r = vec4(vec3(0.7), 0.0);
  }
  // Standing riders in the middle plane.
  float tm = (0.15 * side - p.x) / (abs(d.x) < 1e-3 ? 1e-3 : d.x);
  float tz = ((d.z > 0.0 ? 0.6 : -0.6) - p.z) / (abs(d.z) < 1e-4 ? 1e-4 : d.z);
  bool across = abs(d.x) > abs(d.z) * 0.7;
  float tp = across ? tm : tz;
  if (tp > 0.0 && tp < t) {
    vec3 k = p + d * tp;
    float u = across ? k.z : k.x;
    float cell = floor(u / 0.95), hh = lmH(vec2(cell, seed * 91.0 + (across ? 1.0 : 7.0)));
    float cx = (fract(u / 0.95) - 0.5) * 0.95 + (fract(hh * 7.3) - 0.5) * 0.3;
    float ht = k.y - F - (fract(hh * 3.7) - 0.5) * 0.25;
    float bw = mix(0.13, 0.2, smoothstep(0.7, 1.3, ht)) - 0.1 * smoothstep(1.38, 1.48, ht);
    float body = (abs(cx) < bw && ht < 1.48) || length(vec2(cx, (ht - 1.58) * 0.85)) < 0.1 ? 1.0 : 0.0;
    if (body > 0.5 && hh < 0.55) r = vec4(mix(vec3(0.05), vec3(0.2, 0.16, 0.14), fract(hh * 13.0)), 0.0);
  }
  return r;
}

// Box room behind glazing. o = hit on the glass (x across, y up), size = (w, h, depth).
// Returns shading in x, lamp glow in y, surface id in z.
vec3 flRoom(vec2 o, vec3 d, vec3 S, float r) {
  vec3 p = vec3(o, 0.0);
  vec3 inv = 1.0 / (abs(d) + 1e-4) * vec3(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0, 1.0);
  vec3 tt = (vec3(d.x > 0.0 ? S.x : 0.0, d.y > 0.0 ? S.y : 0.0, S.z) - p) * inv;
  float t = min(tt.x, min(tt.y, tt.z));
  vec3 h = p + d * t;
  float sh, lamp = 0.0, id;
  vec2 lg = abs(fract(h.xz / vec2(2.4, 3.0)) - 0.5) * vec2(2.4, 3.0);
  float pool = 0.55 + 0.6 * exp(-dot(lg, lg) * 0.7);
  if (t == tt.y) {
    if (d.y > 0.0) { id = 1.0; sh = 0.45 + 0.5 * pool; lamp = r > 0.5 ? 1.0 - smoothstep(0.1, 0.22, length(lg)) : (1.0 - smoothstep(0.08, 0.14, lg.x)) * step(0.3, fract(h.z / 3.0)); lamp *= 3.0; }
    else { id = 2.0; sh = 0.28 * pool + 0.25 * (1.0 - h.z / S.z); }
  } else {
    float along = t == tt.z ? h.x : h.z;
    id = 3.0;
    sh = (t == tt.z ? 0.5 : 0.36) * (0.6 + 0.6 * h.y / S.y);
    float bay = floor(along / 3.2), fb = fract(along / 3.2), k = lmH(vec2(bay, r * 50.0));
    if (h.y < 1.1 && k > 0.35) sh *= 0.4;                                  // counters
    if (k > 0.6 && abs(fb - 0.5) < 0.3 && h.y > 1.5 && h.y < min(3.0, S.y - 0.4)) { sh *= 1.4; lamp = 0.8; } // lit displays
    if (k < 0.2 && abs(fb - 0.5) < 0.22 && h.y < 2.3) sh *= 0.3;           // doorways
  }
  // A pillar or planter midway into the room for parallax.
  float tm = S.z * 0.4 / max(d.z, 1e-3);
  if (tm < t) {
    vec3 m = p + d * tm;
    float c = floor(m.x / 4.0), k = lmH(vec2(c, r * 17.0)), fx = (fract(m.x / 4.0) - 0.5) * 4.0;
    if (k > 0.55 && abs(fx) < 0.28) { sh = 0.4 + 0.3 * m.y / S.y; lamp = 0.0; id = 4.0; h = m; }
    else if (k < 0.3 && abs(fx) < 0.9 && m.y < 1.0) { sh = 0.22; lamp = 0.0; id = 5.0; h = m; }
  }
  float fade = 1.15 - 0.6 * clamp(h.z / S.z, 0.0, 1.0);
  return vec3(sh * fade, lamp * fade, id);
}
`;

const CODE = /* glsl */`
int role = int(t5.x + 0.5);
${FX_PRE}${FF_CODE}${FG_CODE}${FX_CODE}if (role > 0) {
  vec3 L = flL(vLmWorld - vec3(${FRAME.origin.map(f).join(', ')}));
  vec3 N = flL(lmWorldN);
  vec3 Vw = normalize(cameraPosition - vLmWorld);
  vec3 V = flL(Vw);
  float px = max(length(fwidth(vLmWorld)), 1e-4);
  float pxu = max(length(vec2(lmDu1.x, lmDu2.x)), 1e-4), pxv = max(length(vec2(lmDu1.y, lmDu2.y)), 1e-4);
  float on = smoothstep(0.0, 0.7, uLmNight) * uLmGlow;
  float w = vLmInfo.y;
  vec3 alb = diffuseColor.rgb, em = vec3(0.0), lc = t3.rgb, day = vec3(0.0);
  vec2 uv = vLmUv;

  if (role == 1) { // rim: fixtures at each node wash the faces turned into the truss
    vec2 q = vFlP.xy; vec3 n = normalize(vFlN);
    float r = length(q);
    float s = (atan(q.y, q.x) + 1.5707963) / ${f((Math.PI * 2) / CAPSULE_COUNT)};
    float id = mod(floor(s + 0.5), 28.0);
    float d = abs(s - floor(s + 0.5)) * ${f(BAY)};
    float inward = clamp(0.5 - 0.6 * n.z * sign(vFlP.z + 1e-4), 0.0, 1.0);
    float outerF = clamp(dot(n.xy, q / max(r, 1e-3)), -1.0, 1.0);
    float res = 1.0 - smoothstep(0.15, 0.6, px);
    float h = lmH(vec2(id, 5.0));
    float node = exp(-d / (3.0 + 1.5 * h));
    float face = mix(0.85, mix(0.5, 1.3, inward) * (1.0 - 0.2 * outerF), 0.35 + 0.65 * res);
    float wash = (mix(0.3, 0.5, smoothstep(0.05, 0.4, px)) + 1.2 * node * (0.75 + 0.5 * h)) * face;
    // Discrete fixtures along the inner lip of each chord, filtered with distance.
    float lip = step(2.75, abs(vFlP.z)) * step(r, 68.95);
    float dots = flGrid(s * ${f(BAY)}, ${f(BAY)} / 8.0, 0.3, px) * flLine(r - 68.7, 0.14 + 0.2 * (1.0 - res), px) * lip;
    float dirt = clamp((lmN(vec2(s * 11.0, vFlP.z * 3.0 + r)) - 0.45) * 0.2, -0.04, 0.12);
    alb *= 1.0 - dirt * res;
    alb = mix(alb, alb * vec3(0.93, 0.9, 0.85), node * 0.5 * res);
    roughnessFactor = clamp(roughnessFactor + dirt, 0.2, 1.0);
    float far = 0.08 + 1.7 * smoothstep(0.02, 0.5, px);
    em = (lc * alb * wash + mix(lc, vec3(lc.b), 0.4) * dots * 1.1) * far;
  } else if (role == 2) { // columns: scalloped uplight from the foot
    float side = sign(L.z);
    vec2 c = vec2(L.x, L.z - side * 13.0);
    float beams = 0.5 + 0.5 * cos(atan(c.y, c.x) * 3.0 + 0.6);
    float rise = exp(-max(L.y - 18.0, 0.0) / 34.0);
    float res = 1.0 - smoothstep(0.1, 0.4, px);
    float seam = flGrid(L.y - 1.0, 6.0, 0.03, px);
    vec2 sp = vec2(c.x * 4.0 + c.y * 2.7, L.y * 0.12);
    float streak = smoothstep(0.45, 0.9, lmN(sp) * 0.7 + lmN(vec2(L.y * 0.07, side * 3.0)) * 0.4);
    float head = smoothstep(68.0, 86.0, L.y);
    alb *= (1.0 - 0.3 * seam) * (1.0 - res * streak * (0.1 + 0.1 * head)) * (0.82 + 0.18 * smoothstep(0.0, 8.0, L.y));
    roughnessFactor = min(1.0, roughnessFactor + 0.2 * streak * res);
    em = lc * alb * (0.15 + 1.1 * rise * (0.45 + 0.55 * beams)) * (1.0 - 0.4 * seam);
    em += vec3(0.08, 0.13, 1.0) * alb * 0.6 * exp(-abs(L.y - 21.0) / 7.0) * clamp(-N.z * side, 0.0, 1.0);
  } else if (role == 3) { // cabin shell with glazed flanks and ends
    vec3 p = vFlP;
    float az = abs(p.z), th = atan(p.y, abs(p.x));
    float seed = fract(vLmInfo.z);
    float cab = lmH(vec2(floor(seed * 500.0), 1.7));
    float res = 1.0 - smoothstep(0.06, 0.25, px);
    float glass, frame, band = 0.0, led, rimZ;
    if (az > 3.44) {
      float rr = length(p.xy);
      glass = 1.0 - smoothstep(1.4 - px * 0.5, 1.4 + px * 0.5, rr);
      frame = max(flLine(p.x, 0.035, px), max(flLine(abs(p.x) - 0.82, 0.03, px), flLine(p.y + 0.55, 0.035, px)));
      led = flLine(rr - 1.5, 0.045 + 0.1 * smoothstep(0.1, 0.6, px), px);
      rimZ = 1.0 - glass;
    } else {
      rimZ = smoothstep(3.04 - px * 0.5, 3.04 + px * 0.5, az);
      const float R = 1.9;
      float lo = (th + 0.66) * R, hi = (0.9 - th) * R;
      float m = min(min(lo, hi), 2.98 - az);
      glass = mix(clamp(m / px + 0.5, 0.0, 1.0), 0.42 * (1.0 - rimZ), smoothstep(0.8, 2.0, px));
      band = max(flLine((th - 0.11) * R, 0.11 + 0.05 * (1.0 - res), px), flLine(m - 0.06, 0.07, px)) * (1.0 - rimZ);
      float pane = az < 1.35 ? p.z : az - 2.2;
      frame = max(flLine(pane, 0.025, px), flLine((th + 0.25) * R, 0.02, px));
      float e = 0.025 + 0.04 * smoothstep(0.08, 0.5, px);
      led = max(max(flLine(lo, e, px), flLine(hi, e, px)) * (1.0 - rimZ), max(flLine(az - 2.98, e, px), 0.6 * res * flLine(abs(az - 1.35) - 0.28, e, px)) * clamp(min(lo, hi) / px + 0.5, 0.0, 1.0));
    }
    if (lmU0.x > 0.5) { // modelled cabin: this shell is all solid
      band = lmU0.x > 1.5 ? 1.0 : 0.0; glass = 0.0; frame = 0.0;
      rimZ = az > 3.44 ? 1.0 : step(3.04, az);
    }
    float gl = glass * (1.0 - band) * (1.0 - frame);
    float seams = max(flGrid(p.z + 0.2, 1.1, 0.012, px), flGrid(th * 1.9, 1.3, 0.012, px));
    vec3 shell = vLmColor.rgb * (1.0 - 0.4 * seams) * (0.94 + 0.1 * lmN(p.zy * 1.5));
    vec3 body = mix(mix(shell, vec3(0.01, 0.24, 0.36), max(band, frame * glass * 0.8)), vec3(0.02, 0.035, 0.09), rimZ);
    body = mix(body, vec3(0.12, 0.13, 0.16), led * 0.6);
    vec4 inside = vec4(0.3, 0.34, 0.38, 0.0);
    float seeIn = 1.0 - smoothstep(0.12, 0.4, px);
    if (gl > 0.01 && seeIn > 0.0) {
      vec4 tr = flCabin(vec3(p.xy * 0.95, clamp(p.z, -3.25, 3.25)), -V, seed);
      inside = vec4(mix(inside.rgb, tr.rgb, seeIn), tr.w * seeIn);
    }
    float thru = clamp(-inside.w, 0.0, 1.0);
    float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    alb = mix(body, t2.rgb * (0.55 + 1.4 * inside.rgb), gl);
    vec2 pid = floor(vec2(p.z, th * 2.0) / 1.3) + seed;
    vec2 wob = (vec2(lmH(pid), lmH(pid + 3.0)) - 0.5) * 0.02 * res * gl;
    normal = normalize(lmN0 + lmTg * wob.x + lmBt * wob.y);
    roughnessFactor = mix(mix(0.36, 0.3, band), 0.05, gl);
    metalnessFactor = mix(mix(0.45, 0.2, max(rimZ, band)), mix(0.6, 0.95, fres), gl);
    day = inside.rgb * vec3(0.2, 0.6, 0.7) * 0.22 * gl * (1.0 - fres) * (1.0 - uLmNight);
    // Cabin lights; a few cabins run dark.
    float lit = cab < 0.12 ? 0.15 : 0.55 + 0.6 * fract(cab * 7.0);
    vec3 warm = mix(vec3(1.0, 0.72, 0.45), vec3(0.72, 0.84, 1.0), fract(cab * 3.3));
    vec3 inL = warm * ((inside.rgb * 1.1 + max(inside.w, 0.0)) * (1.0 - thru) + thru * 0.08) * lit * t4.x;
    em = inL * gl * (1.0 - fres * 0.5) + lc * led * (0.85 + 0.3 * cab) * (0.55 + 0.45 * smoothstep(0.05, 0.8, px))
       + vec3(0.1, 0.16, 1.0) * body * 0.15 * clamp(0.4 - N.y, 0.0, 1.0) * (1.0 - gl);
  } else if (role == 4) { // turning ring track
    float th = atan(vFlP.y, vFlP.x) * 2.04;
    float groove = flGrid(th, 0.4, 0.08, px) * (1.0 - step(0.1, abs(abs(vFlP.z) - 1.35))) * (1.0 - smoothstep(0.05, 0.15, px));
    alb *= 1.0 - 0.5 * groove;
    roughnessFactor += groove * 0.2;
    em = vec3(0.1, 0.16, 1.0) * alb * 0.3 * clamp(0.5 - N.y, 0.0, 1.0);
  } else if (role == 5 || role == 6 || role == 12) {
    vec3 T = flTier(L.y);
    float hgt = L.y - T.y, dep = T.z - L.y;
    float sect = 0.3 + 1.0 * smoothstep(0.2, 0.7, flSection(uv.x, T.x));
    if (role == 6) {
      float H = T.z - T.y, rw = 7.5;
      float gx = uv.x + T.x * 3.3;
      float room = floor(gx / rw), rx = gx - room * rw;
      float r = lmH(vec2(room, T.x + t4.y));
      float fr = max(flGrid(gx, 1.5, 0.04, pxu), flGrid(gx, rw, 0.12, pxu));
      fr = clamp(max(max(fr, max(flGrid(hgt, 2.7, 0.035, pxv), flLine(dep - 0.2, 0.4, pxv))), flLine(hgt, 0.3, pxv)), 0.0, 1.0);
      vec3 tl = flL(lmTg * mat3(viewMatrix)); tl.y = 0.0;
      tl = dot(tl, tl) > 1e-8 ? normalize(tl) : vec3(1.0, 0.0, 0.0);
      vec3 rd = vec3(-dot(V, tl), -V.y, max(dot(V, N), 0.12));
      float res = 1.0 - smoothstep(0.12, 0.5, px);
      vec2 rm = vec2(0.3 + 0.35 * hgt / H, 0.05);
      if (res > 0.0) rm = mix(rm, flRoom(vec2(rx, hgt), normalize(rd), vec3(rw, H, 7.0 + 5.0 * r), r).xy, res);
      float fres = pow(1.0 - clamp(rd.z, 0.0, 1.0), 4.0);
      float blind = (r > 0.75 && T.x > 0.5) ? step(H * (0.3 + 0.4 * fract(r * 9.0)), hgt) * res : 0.0;
      vec3 g = mix(vLmColor.rgb * (0.7 + 0.8 * rm.x), vec3(0.2, 0.2, 0.19), blind * 0.6);
      alb = mix(g, t2.rgb, fr);
      metalnessFactor = mix(mix(t2.w, 0.95, fres) * (1.0 - blind * 0.7), 0.4, fr);
      roughnessFactor = mix(0.06 + blind * 0.3, 0.4, fr);
      float grp = lmH(vec2(floor(gx / 15.0), T.x + t4.y + 4.0));
      float lit = mix(step(mix(grp, r, 0.35), t4.x), t4.x, smoothstep(1.0, 3.0, pxu));
      vec3 tone = mix(lc, t6.rgb, smoothstep(0.55, 1.0, fract(r * 5.1)));
      em = tone * lit * (0.45 + 0.9 * fract(r * 13.7)) * (rm.x + rm.y * 0.6) * (1.0 - fr) * (1.0 - blind * 0.5);
      day = tone * rm.x * t5.w * (1.0 - fr) * (1.0 - uLmNight);
    } else {
      float res = 1.0 - smoothstep(0.08, 0.4, px);
      if (role == 12) { // printed hoarding with abstract dusk colours
        float top = t5.y > 0.5 ? 99.0 : min(5.2, (T.z - T.y) * 0.7);
        float ch = min(top, 5.2);
        float k = 1.0 - smoothstep(top - pxv, top + pxv, hgt);
        float cellI = floor(uv.x / 6.0), hh = lmH(vec2(cellI, T.x));
        vec2 cc = vec2((fract(uv.x / 6.0) - 0.5) * 6.0, hgt - ch * 0.5);
        float g1 = lmN(vec2(uv.x * 0.25, hgt * 0.4) + T.x * 9.0), g2 = lmN(vec2(uv.x * 0.9, hgt * 0.9));
        vec3 pr = mix(vec3(0.035, 0.025, 0.06), vec3(0.11, 0.05, 0.11), smoothstep(0.3, 0.8, g1));
        pr = mix(pr, vec3(0.03, 0.06, 0.11), smoothstep(0.5, 0.8, g2) * 0.6);
        float rr = length(cc), rad = ch * 0.3, show = step(0.4, hh) * (1.0 - step(0.5, t5.y));
        float disc = (1.0 - smoothstep(rad - px, rad, rr)) * show;
        pr = mix(pr, mix(vec3(0.32, 0.17, 0.06), vec3(0.05, 0.16, 0.2), step(0.5, fract(hh * 7.0))) * (0.5 + g2), disc * 0.45);
        pr = mix(pr, vec3(0.4, 0.3, 0.16), 0.6 * flLine(rr - rad, 0.03, px) * show);
        alb = mix(alb, pr * (1.0 - 0.3 * flGrid(uv.x, 1.5, 0.01, px)), k);
        roughnessFactor = mix(roughnessFactor, 0.45, k);
      } else {
        float vi = floor(uv.x / 13.0), vx = (fract(uv.x / 13.0) - 0.5) * 13.0;
        float vent = (1.0 - lmU0.x) * flLine(vx, 0.9, pxu) * flLine(hgt - 1.6, 0.5, pxv) * step(0.55, lmH(vec2(vi, T.x)));
        alb *= 1.0 - vent * (0.55 - 0.2 * flGrid(hgt, 0.12, 0.03, pxv));
      }
      float grime = smoothstep(0.5, 0.95, lmN(vec2(uv.x * 2.2, uv.y * 0.35))) * (1.0 - smoothstep(0.0, 2.5, dep));
      alb *= 1.0 - 0.08 * grime * res - 0.15 * (1.0 - smoothstep(0.0, 0.8, hgt));
      lmOcc *= 0.75 + 0.25 * smoothstep(0.0, 2.0, dep);
      em = lc * alb * (flScallop(uv.x, dep, pxu) * sect + 0.05);
      if (role == 12 && t5.y > 0.5) em = lc * alb * 0.6;
    }
  } else if (role == 7) { // soffit: uv = (along, inward); t1 = lamp spacing and offset; t5.z = lamp rows
    vec2 g = (uv - t1.zw) / t1.xy;
    vec2 id = floor(g + 0.5);
    float rr = length((g - id) * t1.xy);
    float rows = step(-0.5, id.y) * step(id.y, t5.z - 0.5);
    float sec = t5.y > 0.5 ? 1.0 : 0.35 + 0.9 * smoothstep(0.2, 0.7, flSection(uv.x, flTier(L.y).x));
    float k = sec * mix(0.7 + 0.5 * lmH(id + 3.0), 0.95, smoothstep(0.8, 2.5, px));
    float rad = max(0.14, px * 0.8);
    float lamp = (1.0 - smoothstep(rad * 0.6, rad * 1.3, rr)) * min(1.0, 0.06 / (rad * rad)) * rows;
    lamp = mix(lamp, 0.006 * rows, smoothstep(1.0, 2.5, px));
    float halo = mix(exp(-rr / 1.1) * rows, 0.25 * rows, smoothstep(0.8, 2.5, px));
    alb *= (1.0 - 0.15 * flGrid(uv.x + 2.0, 2.25, 0.015, pxu)) * (1.0 - lamp);
    float bounce = 0.2 + 0.3 * smoothstep(0.0, 4.0, uv.y) + (t5.y > 0.5 ? 0.5 : 0.0);
    em = (lc * alb * (bounce + 1.2 * halo) + lc * lamp * 8.0) * k;
    day = vec3(1.0, 0.9, 0.8) * lamp * 1.2 * (1.0 - uLmNight);
  } else if (role == 8) { // slab edge
    vec3 T = flTier(L.y - 0.06);
    float e = L.y - T.z;
    float st = smoothstep(0.55, 0.95, lmN(vec2(uv.x * 1.8, L.y * 0.8))) * (1.0 - smoothstep(0.1, 0.5, px));
    alb *= (1.0 - 0.25 * flLine(e - 0.3, 0.02, pxv)) * (1.0 - 0.06 * st) * (0.93 + 0.1 * lmN(vec2(uv.x * 0.05, T.x)));
    em = lc * alb * (0.08 + 0.3 * (1.0 - smoothstep(0.0, 1.0, e))) * (0.5 + flSection(uv.x, T.x));
  } else if (role == 9) { // terraces: uv.y = metres in from the outer edge, uv.x = 0..1 across
    vec3 T = flTier(L.y - 0.3);
    vec2 q = L.xz;
    float sct = (atan(6.0 - q.y, q.x - 8.0) + 3.1416) * 55.0 + T.x * 31.0;
    float zone = smoothstep(0.55, 0.62, lmN(vec2(sct / 20.0, T.x * 5.0 + 2.0)));
    float zoneM = step(0.5, zone);
    float fr = uv.x, wob = lmN(vec2(sct / 9.0, fr * 3.0 + T.x));
    float lawn = t5.y > 0.5
      ? max(step(fr + (wob - 0.5) * 0.4, 0.3), zoneM * step(fr, 0.82))
      : mix(step(uv.y + wob * 1.2, 2.5), 1.0 - step(0.45 + 0.3 * wob, fr), zoneM);
    float cr = flLine((fract(sct / 23.0) - 0.5) * 23.0, 1.1, px) * step(0.55, lmH(vec2(floor(sct / 23.0), 1.0)));
    lawn = mix(lawn * (1.0 - cr), 0.55, smoothstep(2.0, 6.0, px));
    float fine = 1.0 - smoothstep(0.05, 0.3, px);
    float g1 = lmN(q * 0.35), g2 = mix(0.5, lmN(q * 4.0), fine);
    float bed = smoothstep(0.55, 0.65, lmN(q * 0.18 + 7.0));
    vec3 grass = vLmColor.rgb * (0.75 + 0.5 * g1) * (0.8 + 0.4 * g2);
    grass = mix(grass, grass * vec3(0.55, 0.62, 0.5) * (0.6 + 0.8 * g2), bed);
    float paving = step(0.8, lmH(vec2(floor(sct / 26.0), T.x)));
    float row = floor(uv.y / 0.2);
    float boardN = lmH(vec2(floor(sct / 2.4 + lmH(vec2(row, 0.0))), row));
    vec3 wood = t2.rgb * (1.0 + (boardN - 0.5) * 0.3 * fine) * (0.85 + 0.3 * g1) * (1.0 - 0.3 * flGrid(uv.y, 0.2, 0.008, pxv));
    vec3 hard = mix(wood, vec3(0.24, 0.22, 0.2) * (0.85 + 0.3 * g2), max(paving, step(0.5, cr)));
    alb = mix(mix(hard, grass, lawn), vec3(0.25), (1.0 - smoothstep(1.3, 1.7, uv.y)) * 0.5);
    float contact = smoothstep(0.7, 1.0, fr);
    alb *= 1.0 - 0.3 * contact;
    lmOcc *= 1.0 - 0.4 * contact;
    float dl = length(vec2((fract(sct / 9.0) - 0.5) * 9.0, (fr - 0.8) * 10.0));
    float pool = exp(-dl * dl / 5.0) * step(0.35, lmH(vec2(floor(sct / 9.0), T.x)));
    em = lc * alb * (mix(pool, 0.08, smoothstep(1.0, 3.0, px)) * 1.5 + 0.4 * contact * flSection(sct, T.x));
  } else if (role == 10 || role == 16) { // paving
    vec2 q = L.xz;
    float fine = 1.0 - smoothstep(0.05, 0.3, px);
    alb *= (1.0 + (lmH(floor(q / 1.5)) - 0.5) * 0.12 * fine) * (0.88 + 0.24 * lmN(q * 0.2));
    float spill = 0.5 + 0.6 * lmN(q * 0.2);
    if (role == 16) {
      float ringd = length((q - vec2(-66.0, 3.0)) * vec2(1.0, 0.7));
      alb = mix(alb, vec3(0.08), 0.8 * flGrid(ringd, 4.0, 0.18, px));
      spill = 1.8 * exp(-max(-58.0 - q.x + max(abs(q.y - 2.0) - 10.0, 0.0) * 0.9, 0.0) / 7.0);
      vec2 sd = q - uFlSign.xy;
      float cs = cos(uFlSign.w), sn = sin(uFlSign.w);
      vec2 sl = vec2(cs * sd.x - sn * sd.y, sn * sd.x + cs * sd.y);
      em = vec3(0.75, 0.85, 1.0) * alb * 1.5 * exp(-length(vec2(max(abs(sl.x) - uFlSign.z, 0.0), abs(sl.y))) / 1.6);
    }
    em += lc * alb * spill;
  } else if (role == 17) { // modelled rooms; phase picks the light tone
    vec3 T = flTier(L.y);
    float hgt = clamp((L.y - T.y) / 4.0, 0.0, 1.0);
    vec3 tone = mix(lc, lc * vec3(0.85, 1.0, 1.35), vLmInfo.z);
    float fall = (0.55 + 0.7 * hgt) * (0.65 + 0.7 * lmN(L.xz * 0.45));
    em = tone * alb * fall;
    day = tone * alb * fall * 0.1 * (1.0 - uLmNight);
  } else if (role == 18) { // modelled cabin interior
    float seed = fract(vLmInfo.z);
    float cab = lmH(vec2(floor(seed * 500.0), 1.7));
    float lit = cab < 0.12 ? 0.15 : 0.55 + 0.6 * fract(cab * 7.0);
    vec3 warm = mix(vec3(1.0, 0.72, 0.45), vec3(0.72, 0.84, 1.0), fract(cab * 3.3));
    em = warm * alb * lit * 0.45 * (0.6 + 0.6 * smoothstep(-1.2, 1.3, vFlP.y));
    day = alb * vec3(0.75, 0.9, 1.0) * 0.12 * (1.0 - uLmNight);
  } else if (role == 13) { // structure washed by nearby fixtures
    em = lc * alb * (0.5 + lmN(L.xz * 0.15 + L.y * 0.1));
  } else if (role == 14) {
    em = lc * (0.75 + 0.5 * lmH(floor(L.xz / 3.0)));
    day = lc * (0.15 + lmU0.x) * (1.0 - uLmNight);
  }
  #if !defined(USE_ENVMAP) && !defined(SR_LIT)
  if (role == 3 || role == 6) { metalnessFactor *= 0.35; roughnessFactor = max(roughnessFactor, 0.3); }
  #endif
  diffuseColor.rgb = alb;
  totalEmissiveRadiance += em * on * w + day * w - lmEmit;
${PHOTO_CODE}${FG_POST}${FX_POST}}
`;

export const flyerUber = extendUber({
  id: 'singapore-flyer-look',
  vertexPars: 'varying vec3 vFlP;\nvarying vec3 vFlN;' + FF_VPARS,
  vertex: 'vFlP = position; vFlN = normal;' + FF_VERT,
  pars: FX_TERM + PARS + PHOTO_PARS + FX_FRONT + FG_PARS + FX_PARS + FF_PARS,
  lit: PHOTO_LIT + FG_LIT + FX_LIT,
  code: CODE,
  vertexStatic: true,
  // The forecourt sign spills light onto the paving around it.
  uniforms: { uFlSign: { value: new THREE.Vector4(SIGN_BED.x, SIGN_BED.z, SIGN_BED.len / 2, SIGN_BED.yaw) }, ...photoUniforms, ...fxUniforms },
});

// Clear glazing in front of modelled rooms and cabin interiors.
export const flyerGlass = extendUber({
  id: 'singapore-flyer-glass',
  pass: 'glass',
  pars: FX_TERM + PHOTO_PARS + FX_FRONT,
  uniforms: { ...photoUniforms, ...fxUniforms },
  code: /* glsl */`
float facing = clamp(dot(lmN0, normalize(vViewPosition)), 0.0, 1.0);
float fres = pow(1.0 - facing, 3.0);
float night = smoothstep(0.0, 0.7, uLmNight);
float cab = lmU0.x;
// Panes are never perfectly coplanar.
vec2 pid = floor(vLmUv / vec2(1.6, 2.6));
vec2 wob = (vec2(lmH(pid), lmH(pid + 5.0)) - 0.5) * 0.012;
normal = normalize(lmN0 + lmTg * wob.x + lmBt * wob.y);
metalnessFactor = mix(0.75, 1.0, fres);
roughnessFactor = 0.05;
diffuseColor.rgb = vLmColor.rgb * mix(1.8, 1.5, cab);
diffuseColor.a = clamp(mix(t6.w, 0.9, fres) * mix(1.0, 0.45, night), 0.0, 1.0);
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
metalnessFactor *= 0.35; roughnessFactor = 0.3;
#endif
${PHOTO_GLASS}`,
  // Keep night glazing clear so the lit rooms behind it read.
  lit: `float k = mix(1.0, 0.25, smoothstep(0.0, 0.7, uLmNight));
reflectedLight.directDiffuse *= k; reflectedLight.directSpecular *= k; reflectedLight.indirectDiffuse *= k; reflectedLight.indirectSpecular *= k;
${PHOTO_LIT}`,
});
