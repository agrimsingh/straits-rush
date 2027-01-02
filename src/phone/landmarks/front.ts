/** Street-level frontages of landmarks beside the road: crisp procedural finishes and interiors behind the glass. */
import * as THREE from 'three';
import type { DecodedDirect } from './format';
import { LIGHT_GLSL, type LandmarkLight } from './material';

const VERT = /* glsl */`
attribute vec4 aT;
attribute float aMode;
attribute vec3 aDay, aGlow;
uniform vec3 uMin, uSize;
varying vec4 vT;
varying vec3 vDay, vGlow, vN, vW;
varying float vDepth;
flat varying float vMode;
void main() {
  vec3 p = uMin + position / 65535.0 * uSize;
  vMode = aMode; vT = aT; vN = normal; vW = p;
  vDay = aDay * aDay * 8.0; vGlow = aGlow * aGlow * 8.0;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

// Modes and the atlas layout match tools/phone/landmarks/frontkit.js.
const FRAG = /* glsl */`
${LIGHT_GLSL}
uniform sampler2D uAtlas, uGrain;
varying vec4 vT;
varying vec3 vDay, vGlow, vN, vW;
varying float vDepth;
flat varying float vMode;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sq(float x) { return x * x; }
// Coverage of a line of half width h every period metres.
float line(float x, float period, float h, float px) {
  float d = abs(fract(x / period + 0.5) - 0.5) * period, e = max(h, px * 0.5);
  return mix(clamp(0.5 - (d - e) / max(px, 1e-4), 0.0, 1.0) * (h / e), min(1.0, 2.0 * h / period), smoothstep(0.3, 0.8, px / period));
}
float band(float x, float a, float b, float w) { w = max(w, 1e-4); return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }
float rect(vec2 p, vec2 a, vec2 b, vec2 w) { return band(p.x, a.x, b.x, w.x) * band(p.y, a.y, b.y, w.y); }
float mir(float x) { return 1.0 - abs(fract(x * 0.5) * 2.0 - 1.0); }
// Display-referred colour to exposed radiance.
vec3 scene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08;
}
// Jointed panels. e = offset from the panel centre.
float panels(vec2 p, vec2 cs, vec2 w, float stagger, float vary, float seam, out vec2 e, out float r) {
  vec2 g = p / cs;
  g.x += stagger * mod(floor(g.y), 2.0);
  e = (fract(g) - 0.5) * cs;
  r = hash(floor(g) + 7.0);
  float s = max(line(g.x * cs.x, cs.x, 0.018, w.x), line(g.y * cs.y, cs.y, 0.022, w.y));
  float res = 1.0 - smoothstep(0.2, 0.7, max(w.x / cs.x, w.y / cs.y));
  return (1.0 + (r - 0.5) * vary * res) * (1.0 - seam * s);
}
float scallop(float u, float pitch, float d, float reach) {
  d = max(d, 0.0);
  float q = (fract(u / pitch) - 0.5) * pitch;
  return exp(-sq(q / (0.25 + d * 0.45))) * exp(-d / reach);
}
// Cell of the 2048 atlas, p in 0..1 with v up.
vec3 cell(vec4 r, vec2 p, vec2 g) {
  vec2 s = r.zw / 2048.0, pad = 4.0 / r.zw;
  p = clamp(p, pad, 1.0 - pad);
  g = min(g, vec2(0.06)) * s;
  return textureGrad(uAtlas, r.xy / 2048.0 + vec2(p.x, 1.0 - p.y) * s, vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
}
vec3 plate(float id, vec2 p, vec2 g) { return cell(vec4(mod(id, 4.0) * 512.0, floor(id / 4.0) * 288.0, 512.0, 288.0), p, g); }
vec3 bedroom(float id, vec2 p, vec2 g) { return cell(vec4(mod(id, 8.0) * 256.0, 1152.0 + floor(id / 8.0) * 96.0, 256.0, 96.0), vec2((p.x - 0.2) * 1.25, p.y), g); }
// A one-point photograph wrapped over a virtual room.
vec2 wrap(vec2 o, vec3 d, vec3 size, float back) {
  vec3 p0 = vec3(clamp(o, 0.0, 1.0) * size.xy, 0.0);
  vec3 r = vec3(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y, max(d.z, 0.08));
  vec3 t = (vec3(r.x > 0.0 ? size.x : 0.0, r.y > 0.0 ? size.y : 0.0, size.z) - p0) / r;
  vec3 h = (p0 + r * min(t.x, min(t.y, t.z))) / size;
  float k = 1.0 / (1.0 + h.z * (1.0 / back - 1.0));
  return vec2(0.5, 0.42) + (h.xy - vec2(0.5, 0.42)) * k;
}
vec3 ease(vec3 d) { vec2 s = d.xy / max(d.z, 0.15); return vec3(s / (1.0 + abs(s) * vec2(2.0, 2.6)), 1.0); }

// Mixed-width cladding panels: offset inside the panel, width, id.
vec3 mixed(float x, float r) {
  const float W = 2.4;
  x += hash(vec2(r, 7.0)) * W;
  float c = floor(x / W), u = x / W - c, h = hash(vec2(c, r)), h2 = hash(vec2(c + 31.0, r + 5.0));
  float s1 = 0.5, s2 = 1.0, s3 = 1.0;
  if (h < 0.2) s1 = h2 < 0.5 ? 0.45 : 0.55;
  else if (h < 0.4) { s1 = 0.3; s2 = h2 < 0.5 ? 0.55 : 0.75; }
  else if (h < 0.6) { s1 = 0.2; s2 = 0.6; }
  else if (h < 0.8) { s1 = 0.25; s2 = 0.5; s3 = 0.75; }
  else { s1 = h2 < 0.5 ? 0.5 : 0.2; s2 = h2 < 0.5 ? 0.8 : 0.65; }
  float a = 0.0, b = s1, i = 0.0;
  if (u >= s1) { a = s1; b = s2; i = 1.0; }
  if (u >= s2) { a = s2; b = s3; i = 2.0; }
  if (u >= s3) { a = s3; b = 1.0; i = 3.0; }
  return vec3((u - a) * W, (b - a) * W, c * 4.0 + i);
}

void main() {
  int code = int(vMode + 0.5), mode = code & 31, par = code >> 5;
  vec2 q = vT.xy, aux = vT.zw;
  vec2 dx = dFdx(q), dy = dFdy(q);
  vec2 w = max(abs(dx) + abs(dy), vec2(1e-4));
  float wm = max(min(length(dx), length(dy)), 1e-3);
  vec3 n = normalize(vN);
  vec3 D = normalize(vW - cameraPosition);
  vec3 T = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-5, 0.0, 0.0));
  vec3 d = vec3(dot(D, T), D.y, -dot(D, n));
  float k = smoothstep(0.0, 0.7, uNight);
  vec3 alb = vDay, glow = vGlow;
  float glass = 0.0, inside = 0.0, tex = 1.0;
  vec3 room = vec3(0.0);
  vec2 e; float r;

  if (mode == 0) {
    tex = 0.94 + 0.12 * textureGrad(uGrain, q / 5.0, dx / 5.0, dy / 5.0).r;
    if (par == 1) tex = 1.0;
  } else if (mode == 1) {
    tex = panels(q, aux, w, par == 1 ? 0.5 : 0.0, par == 1 ? 0.2 : 0.14, 0.55, e, r);
    float res = 1.0 - smoothstep(0.1, 0.5, wm);
    tex *= 1.0 + res * 0.1 * (-e.y / aux.y);
    tex *= 0.93 + 0.14 * textureGrad(uGrain, q / 6.0, dx / 6.0, dy / 6.0).r;
  } else if (mode == 2) {
    // Mixed grey cladding of a service wall.
    float ch = 1.55, row = floor(q.y / ch), ly = q.y - row * ch;
    vec3 pn = mixed(q.x, row);
    vec2 id = vec2(pn.z, row * 3.1);
    float h1 = hash(id + 11.0), h2 = hash(id + 57.3), h3 = hash(id + 91.7);
    if (pn.y < 0.6) h1 = mix(h1, 1.0, 0.3);
    float tone = h1 < 0.08 ? 0.72 : h1 < 0.3 ? 0.86 : h1 < 0.62 ? 0.98 : h1 < 0.84 ? 1.13 : 1.42;
    float aa = 1.0 - smoothstep(0.5, 1.6, w.x / max(pn.y, 0.8));
    tone = mix(1.0, 1.0 + (tone - 1.0) * 1.25, aa);
    vec3 hue = mix(vec3(1.03, 1.0, 0.97), vec3(0.97, 1.0, 1.04), h2);
    vec2 mq = q + vec2(h2, h3) * 20.0;
    vec4 m1 = textureGrad(uGrain, mq / vec2(3.0, 6.0), dx / vec2(3.0, 6.0), dy / vec2(3.0, 6.0));
    vec4 m2 = textureGrad(uGrain, q / vec2(2.5, 22.0), dx / vec2(2.5, 22.0), dy / vec2(2.5, 22.0));
    vec4 m3 = textureGrad(uGrain, q / 31.0, dx / 31.0, dy / 31.0);
    tex = tone * (0.93 + 0.14 * m1.r);
    float ex = min(pn.x, pn.y - pn.x), ey = min(ly, ch - ly);
    float jx = 1.0 - band(ex, 0.012, 9.0, max(w.x, 0.006)), jy = 1.0 - band(ey, 0.014, 9.0, max(w.y, 0.006));
    float joint = max(jx, jy);
    tex *= 1.0 - 0.6 * joint;
    tex *= 1.0 - 0.14 * (1.0 - smoothstep(0.0, 0.1 + w.y, ch - ly)) + 0.07 * (1.0 - smoothstep(0.0, 0.08 + w.y, ly)) + 0.06 * (ly / ch - 0.5);
    // Splash along the foot and faint runs from the coping.
    float reach = 0.8 + 1.6 * m3.r + 0.4 * h3;
    float dirt = (1.0 - smoothstep(0.2, reach, q.y)) * 0.7 + smoothstep(0.55, 0.8, m2.r) * (0.25 + 0.5 * smoothstep(aux.y - 9.0, aux.y, q.y)) + step(0.93, h3) * 0.3 * (1.0 - smoothstep(2.0, 8.0, q.y));
    alb *= hue * mix(vec3(1.0), vec3(0.66, 0.62, 0.58), clamp(dirt, 0.0, 1.0));
  } else if (mode == 3) {
    // Soffit with downlights.
    vec2 c = (fract(q / aux) - 0.5) * aux;
    float pool = exp(-dot(c, c) / (0.35 * aux.x * aux.y * 0.5));
    float lamp = par == 1 ? rect(c, vec2(-0.7, -0.1), vec2(0.7, 0.1), w) : 1.0 - smoothstep(0.12, 0.16 + wm, length(c));
    lamp = mix(lamp, 0.04, smoothstep(0.3, 1.2, wm));
    tex = panels(q, aux, w, 0.0, 0.05, 0.3, e, r);
    glow *= 0.45 + 1.3 * pool;
    glow += vec3(1.0, 0.9, 0.75) * lamp * 1.6;
    alb = mix(alb, vec3(1.2), lamp * 0.7);
  } else if (mode == 4) {
    // Louvres.
    float g = q.y / aux.x;
    tex = mix((0.5 + 0.75 * fract(g)) * (1.0 - 0.6 * line(q.y, aux.x, aux.x * 0.1, w.y)), 0.85, smoothstep(0.3, 0.9, w.y / aux.x));
    if (aux.y > 0.0) tex = mix(tex, 1.1, line(q.x, aux.y, 0.04, w.x));
  } else if (mode == 5) {
    // Picture from the atlas.
    vec3 t = textureGrad(uAtlas, q, dx, dy).rgb;
    alb *= t; glow *= t;
  } else if (mode == 6) {
    // Room behind glazing. par: plate 0..15, style 0..7, seed.
    float id = float(par & 15), seed = float(par >> 7);
    int st = (par >> 4) & 7;
    vec2 S = aux;
    float rows = max(1.0, floor(S.y / 6.0 + 0.5)), H = S.y / rows;
    float cols = max(1.0, floor(S.x / (H * 1.7) + 0.5)), cw = S.x / cols;
    vec2 o = clamp(q, vec2(0.0), S - 0.01);
    float ci = floor(o.x / cw), ri = floor(o.y / H);
    vec2 op = vec2(o.x / cw - ci, o.y / H - ri);
    float h1 = hash(vec2(ci + seed * 7.0, ri + seed)), h2 = hash(vec2(ci * 3.0 + seed, ri + 9.0));
    vec3 ed = ease(d);
    vec2 p = wrap(op, ed, vec3(cw, H, cw * 0.4), 0.7);
    if (h1 > 0.5) p.x = 1.0 - p.x;
    float pid = id;
    if (st == 3) pid = h2 < 0.5 ? id : (h2 < 0.75 ? 12.0 : 13.0);
    else if (st != 5 && st != 6 && h2 > 0.6) pid = mod(id + 1.0, 15.0);
    if (ri > 0.5 && st != 5) pid = h2 < 0.5 ? 13.0 : 12.0;
    vec3 c = plate(pid, p, vec2(wm / cw * clamp(1.0 / max(d.z, 0.1), 1.0, 3.0), wm / H));
    c *= 0.85 + 0.3 * h1;
    if (st == 3) c *= 0.6;
    if (ri > 0.5) c *= st == 3 ? 0.45 + 0.4 * h2 : 0.8;
    if (st == 1 || st == 2) {
      // Upper storeys after hours.
      float on = st == 2 ? step(ci, 0.5) : step(h2, 0.22);
      vec2 g = vec2(o.x + ed.x * 3.0, o.y + ed.y * 3.0) / vec2(1.8, 1.2);
      vec2 pq = (fract(g) - 0.5) * vec2(1.8, 1.2);
      float pin = (1.0 - smoothstep(0.07, 0.12 + wm, length(pq))) * step(0.82, hash(floor(g) + seed)) * step(0.55, op.y) * min(1.0, 0.25 / max(wm, 0.05));
      c = on > 0.5 ? c * 0.75 : c * (0.1 + 0.08 * h1) + vec3(1.0, 0.85, 0.65) * pin * 0.8;
    }
    if (rows > 1.5 && ri > 0.5) {
      float y = op.y * H;
      c = mix(c, vec3(0.16, 0.14, 0.12), band(y, -1.0, 0.7, w.y));
      c *= 1.0 - 0.25 * band(y, 0.7, 1.8, w.y);
      c += vec3(0.6, 0.5, 0.38) * band(y, -0.1, 0.0, w.y) ;
    }
    if (cols > 1.5 && st != 5) c = mix(c, vec3(0.22, 0.2, 0.17) * (st == 1 || st == 2 ? 0.2 : 1.0), line(o.x, cw, 0.22, w.x) * 0.9);
    if (st == 5) {
      // Open interior, no glass.
      room = c * vGlow; inside = 1.0; alb = c * vDay;
    } else {
      float bar = 0.0;
      if (st == 0 || st == 6) {
        float nm = max(1.0, floor(S.x / 2.0 + 0.5));
        bar = max(line(o.x, S.x / nm, 0.045, w.x), band(o.y, 3.35, 3.5, w.y));
        if (S.y > 6.5) bar = max(bar, line(o.y - 3.4, 2.6, 0.05, w.y));
        bar = max(bar, 1.0 - rect(o, vec2(0.06, 0.1), S - 0.08, w));
      } else if (st == 4) {
        // Entrance doors.
        float nm = max(2.0, floor(S.x / 1.3 + 0.5)), dw = S.x / nm;
        float lx = fract(o.x / dw) * dw, side = mod(floor(o.x / dw), 2.0);
        bar = max(line(o.x, dw, 0.05, w.x), max(band(o.y, -1.0, 0.22, w.y), band(o.y, 2.95, 3.4, w.y)));
        float hx = side < 0.5 ? dw - 0.18 : 0.18;
        bar = max(bar, rect(vec2(lx, o.y), vec2(hx - 0.025, 0.8), vec2(hx + 0.025, 1.9), w));
        if (S.y > 5.5) bar = max(bar, line(o.y - 3.4, 2.6, 0.05, w.y));
      } else if (st == 7) {
        float nm = max(1.0, floor(S.x / 1.5 + 0.5));
        bar = max(line(o.x, S.x / nm, 0.035, w.x), 1.0 - rect(o, vec2(0.06), S - 0.06, w));
      } else {
        float nm = max(1.0, floor(S.x / 2.4 + 0.5)), nr = max(1.0, floor(S.y / 1.5 + 0.5));
        bar = max(line(o.x, S.x / nm, 0.04, w.x), line(o.y, S.y / nr, 0.06, w.y));
      }
      vec2 pg = floor(o / vec2(2.2, 1.6));
      float f = 0.04 + 0.6 * pow(1.0 - clamp(d.z, 0.0, 1.0), 4.0);
      vec3 refl = (vec3(0.012, 0.014, 0.02) + vec3(0.08, 0.08, 0.09) * f) * (0.6 + 0.8 * hash(pg + seed));
      room = (c * vGlow * (1.0 - 0.25 * f) + refl) * (1.0 - 0.9 * bar) + vec3(0.025) * bar;
      inside = 1.0; glass = 1.0 - bar;
      alb = mix(vec3(0.06, 0.065, 0.07), c * vDay, glass);
    }
  } else if (mode == 7) {
    // Hotel curtain wall: 11 bays of two rooms, 3 m storeys.
    vec2 cs = vec2(61.0 / 22.0, 3.0);
    vec2 ci = floor(q / cs), o = q / cs - ci;
    float seed = float(par);
    float run = floor((ci.y + floor(hash(vec2(ci.x, 3.0 + seed)) * 4.0)) / 3.0);
    float grp = hash(floor(ci / vec2(4.0, 6.0)) + seed);
    float pr = clamp(aux.x * (0.5 + grp) * (0.35 + 1.3 * hash(vec2(ci.x + seed * 31.0, run) + 9.3)), 0.0, 0.95);
    float sd = hash(ci + 8.8 + seed * 17.0);
    float on = step(hash(ci + 23.1 + seed), pr);
    vec2 p = wrap(o, ease(d), vec3(cs, 2.2), 0.72);
    p.x = 0.2 + 0.2 * fract(sd * 3.7) + p.x * 0.6;
    if (fract(sd * 5.1) > 0.5) p.x = 1.0 - p.x;
    vec3 c = bedroom(floor(fract(sd * 17.31) * 32.0), p, vec2(wm) / cs);
    vec3 tint = mix(vec3(1.05, 0.92, 0.76), vec3(0.95, 1.0, 1.08), fract(sd * 13.0));
    vec3 lit = on > 0.5 ? c * tint * (0.7 + 0.6 * fract(sd * 7.0)) : c * vec3(0.5, 0.6, 0.9) * 0.03;
    float slab = band(o.y * 3.0, -1.0, 0.35, w.y), tr = line(q.y - 2.3, 3.0, 0.04, w.y);
    float mull = max(line(q.x, cs.x, 0.06, w.x), line(q.x, cs.x * 2.0, 0.12, w.x));
    float bar = max(max(slab, tr), mull);
    float f = 0.04 + 0.6 * pow(1.0 - clamp(d.z, 0.0, 1.0), 4.0);
    vec3 refl = vec3(0.01, 0.012, 0.018) * (0.6 + 0.8 * sd) + vec3(0.05, 0.055, 0.07) * f;
    room = mix(lit * vGlow + refl, vec3(0.035, 0.035, 0.04) + vec3(0.05, 0.04, 0.03) * on * slab, bar);
    inside = 1.0; glass = 1.0 - bar;
    alb = mix(vec3(0.3, 0.31, 0.32), (c * 0.25 + vec3(0.03, 0.04, 0.05)) * vDay, glass);
  } else if (mode == 8) {
    // Atrium glazing.
    vec3 ed = ease(d);
    vec2 m = q + ed.xy * aux.x;
    vec2 sz = vec2(24.0, 32.0);
    vec3 c = cell(vec4(0.0, 1536.0, 384.0, 512.0), vec2(mir(m.x / sz.x), mir(m.y / sz.y)), vec2(wm) / sz);
    float bar = max(line(q.x, 2.75, 0.07, w.x), line(q.y, 3.0, 0.08, w.y));
    bar = max(bar, line(q.x, 11.0, 0.3, w.x));
    float f = 0.04 + 0.6 * pow(1.0 - clamp(d.z, 0.0, 1.0), 4.0);
    room = mix(c * vGlow + vec3(0.05, 0.05, 0.06) * f, vec3(0.05, 0.048, 0.045), bar);
    inside = 1.0; glass = 1.0 - bar;
    alb = mix(vec3(0.35), c * vDay, glass);
  } else if (mode == 9) {
    vec4 t = textureGrad(uAtlas, q, dx, dy);
    if (t.a < 0.4) discard;
    alb *= t.rgb; glow *= t.rgb;
    n = normalize(n + vec3(0.0, 0.8, 0.0));
  } else if (mode == 10) {
    // Light boxes of the Artwall.
    float g = q.x / 0.9, fx = fract(g), h1 = hash(vec2(floor(g), 4.0)), hy = clamp(q.y / 5.0, 0.0, 1.0);
    vec3 blue = vec3(0.16, 0.26, 1.0), white = vec3(0.75, 0.82, 1.0);
    float edge = 1.0 - smoothstep(0.0, 0.45, fx);
    vec3 c = mix(blue * (1.1 - 0.6 * fx) * (0.7 + 0.5 * h1) * 1.2, white, edge * 0.8) * (0.8 + 0.3 * (1.0 - hy));
    c *= 1.0 - 0.85 * line(q.x, 0.9, 0.04, w.x);
    c = mix(c, mix(blue, white, 0.25) * 0.9, smoothstep(0.4, 1.0, w.x / 0.9));
    room = c * vGlow; inside = 1.0; alb = mix(vec3(0.05, 0.08, 0.35), c * 0.5, 0.5) * vDay;
  } else if (mode == 11) {
    // Finned upper Artwall. aux.x = seed, aux.y = part.
    float a = clamp(q.x, 0.0, 1.0), h1 = hash(vec2(aux.x, 3.0)), h2 = hash(vec2(aux.x, 9.0)), hy = clamp(q.y / 10.8, 0.0, 1.0);
    vec3 blue = vec3(0.16, 0.26, 1.0), white = vec3(0.8, 0.86, 1.0);
    float wash = (0.2 + 1.5 * exp(-hy * 2.6)) * (0.65 + 0.7 * (0.5 + 0.5 * sin(aux.x / 9.0)));
    float kk = wash * (0.55 + 1.2 * h1 * h1) * (0.65 + 0.7 * exp(-fract(q.y / 3.6) * 2.2));
    vec3 tint = mix(blue * 1.3, white, clamp(0.15 + 0.3 * h2 + 0.25 * hy, 0.0, 1.0));
    vec3 c;
    if (aux.y < 0.5) { float s = h2 > 0.5 ? a : 1.0 - a; c = tint * kk * (0.35 + 1.1 * exp(-s * 3.0)) * 0.75 * (0.2 + 0.8 * band(a, 0.05, 0.95, 0.03)); }
    else if (aux.y < 1.5) c = mix(tint, white, 0.12) * kk * (0.2 + 0.7 * a + 1.1 * smoothstep(0.7, 1.0, a)) * 0.8;
    else c = tint * wash * 0.18;
    room = c * vGlow; inside = 1.0; alb = vec3(0.3, 0.34, 0.4) * (0.7 + 0.5 * h1) * vDay; glass = 0.5;
  } else if (mode == 12) {
    // Open lattice.
    float rib = max(line(q.x, aux.x, 0.07, w.x), line(q.y, aux.y, 0.06, w.y));
    if (rib < 0.35) discard;
  } else if (mode == 13) {
    // Staggered tiles with recessed slots.
    vec2 cs = vec2(2.4, 10.1 / 8.0);
    tex = panels(q, cs, w, 0.5, 0.3, 0.6, e, r) * (1.0 - 0.6 * band(e.x, 0.8, 1.3, w.x));
    tex *= 0.8 + 0.4 * (0.5 - e.y / cs.y);
    glow *= 0.35 + 2.6 * scallop(q.x, 4.8, q.y, 5.0) + 0.4 * exp(-max(q.y, 0.0) / 5.0) + 0.8 * scallop(q.x + 2.4, 4.8, 10.1 - q.y, 2.5);
  } else if (mode == 14) {
    // Railing: q.y runs 0..1 up.
    float rail = max(band(q.y, 0.93, 1.1, w.y), band(q.y, 0.08, 0.13, w.y));
    float bars = line(q.x, aux.x, 0.016, w.x);
    if (max(rail, bars * band(q.y, 0.1, 0.95, w.y)) < 0.3) discard;
  } else if (mode == 15) {
    float s = step(0.5, fract((q.x + q.y) / 0.5));
    tex = mix(0.08, 1.0, mix(s, 0.5, smoothstep(0.1, 0.4, wm)));
  } else if (mode == 16) {
    // Uplit face: q.x across from the fitting, q.y up from it. aux = reach, spread.
    float h = max(q.y, 0.0);
    tex = panels(q + vec2(0.65, 0.0), vec2(1.3, 1.5), w, 0.0, 0.1, 0.45, e, r);
    glow *= 0.3 + 1.8 * exp(-sq(q.x / (aux.y + h * 0.12))) * exp(-h / aux.x) * step(-0.05, q.y);
  } else if (mode == 17) {
    // Layered courses.
    float g = q.y / aux.x, row = floor(g), f = g - row;
    float h1 = hash(vec2(row, 5.0));
    tex = (0.65 + 0.7 * h1) * (0.7 + 0.45 * f) * (1.0 - 0.6 * line(q.y, aux.x, 0.03, w.y));
    tex *= 1.0 - 0.2 * line(q.y, aux.x / 5.0, 0.012, w.y);
    tex *= 0.9 + 0.2 * textureGrad(uGrain, q / vec2(9.0, 2.0), dx / vec2(9.0, 2.0), dy / vec2(9.0, 2.0)).r;
  } else if (mode == 18) {
    // Mesh screen of the plant house, washed from the foot.
    vec2 cs = vec2(2.25), g = q / cs;
    float h1 = hash(floor(g) + 3.0);
    float rail = max(line(q.x, cs.x, 0.06, w.x), line(q.y, cs.y, 0.06, w.y));
    float fine = 1.0 - 0.25 * line(q.x, 0.25, 0.05, w.x);
    vec2 m = (q + ease(d).xy * 1.5) / 4.5, b = fract(m);
    float brace = max(1.0 - smoothstep(0.02, 0.06 + wm / 4.5, abs(b.x - b.y)), 1.0 - smoothstep(0.02, 0.06 + wm / 4.5, abs(b.x + b.y - 1.0))) * step(0.5, hash(floor(m) + 1.0));
    float kk = 0.17 + 0.3 * exp(-max(q.y, 0.0) / 7.0) + 0.95 * scallop(q.x, 9.0, q.y - 0.8, 7.5);
    room = vGlow * kk * mix((0.75 + 0.5 * h1) * (0.8 + 0.4 * (1.0 - fract(g.y))) * fine * (1.0 + 0.6 * brace), 1.5, rail);
    inside = 1.0; alb = vDay * mix(0.75 + 0.25 * fine + 0.15 * brace, 1.1, rail);
  } else if (mode == 19) {
    // Walkway of the link bridge.
    float y = clamp(q.y / 3.4, 0.0, 1.0), sl = ease(d).x;
    float far = q.x + sl * 6.0, mid = q.x + sl * 3.0;
    float kk = 0.15 + 0.3 * hash(vec2(floor(far / 4.0), 3.0)) + 0.9 * exp(-y * 4.0) + 0.4 * scallop(far, 4.0, (1.0 - y) * 3.4, 1.6);
    kk *= 1.0 - 0.6 * line(far, 2.0, 0.08, 0.06);
    kk += 1.6 * band(y, 0.84, 0.92, 0.03) * band(fract(far / 4.0), 0.2, 0.8, 0.03);
    kk = mix(kk, 1.2, band(y, -1.0, 0.12, 0.04));
    kk = mix(kk, 1.0 - 0.4 * y, line(mid, 6.0, 0.27, 0.08));
    kk = mix(kk, 0.08, line(mid - 2.0, 6.0, 0.22, 0.06) * band(y, -1.0, 0.35, 0.03));
    float bar = max(max(line(q.x, 2.0, 0.06, w.x), line(q.x, 6.0, 0.14, w.x)), band(q.y, 2.6, 2.7, w.y));
    room = vGlow * kk * (1.0 - 0.85 * bar) + vec3(0.03) * bar;
    inside = 1.0; glass = 1.0 - bar; alb = mix(vec3(0.4), vDay * (0.3 + 0.5 * kk), glass);
  } else if (mode == 20) {
    // Washed wall: scallops rising from q.y = 0. aux = pitch, reach.
    tex = panels(q, vec2(2.4, 1.2), w, par == 1 ? 0.5 : 0.0, 0.14, 0.5, e, r);
    glow *= 0.45 + 1.5 * scallop(q.x, aux.x, q.y, aux.y) + 0.3 * exp(-max(q.y, 0.0) / 6.0);
  } else if (mode == 21) {
    // Clipped hedge.
    vec4 g1 = textureGrad(uGrain, q / 2.2, dx / 2.2, dy / 2.2), g2 = textureGrad(uGrain, q / 0.9, dx / 0.9, dy / 0.9);
    tex = 0.35 + 1.3 * g1.b * (0.6 + 0.8 * g2.b);
  } else if (mode == 22) {
    // Lamp.
    room = vGlow; inside = 1.0;
  }

  alb *= tex; glow *= tex;
  vec3 col = vec3(0.0);
  if (k < 0.999) {
    vec3 lit = alb * (lmAmb(n) * 1.25 + uSunColor * (0.12 + 0.62 * max(dot(n, uSunDir), 0.0))) * uLm.y;
    if (glass > 0.0) {
      vec3 R = reflect(D, n);
      float f = 0.06 + 0.94 * pow(1.0 - clamp(d.z, 0.0, 1.0), 5.0);
      vec3 sky = mix(uGroundColor * 0.45, mix(uFogColor, uSkyColor * 1.3, smoothstep(0.0, 0.6, R.y)), smoothstep(-0.05, 0.12, R.y));
      lit = mix(lit, sky, clamp((0.14 + f) * glass, 0.0, 0.85));
    }
    col = lit * (1.0 - k);
  }
  if (k > 0.001) col += scene(inside > 0.5 ? room * 0.9 : glow * 0.6) * uLm.x * k;
  gl_FragColor = vec4(lmFog(col, vDepth), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function frontMaterial(light: LandmarkLight, atlas: THREE.Texture, c: DecodedDirect): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'phone-landmark-front', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    uniforms: {
      ...light.u, uAtlas: { value: atlas }, uGrain: { value: light.grain },
      uMin: { value: new THREE.Vector3(...c.info.min) }, uSize: { value: new THREE.Vector3(...c.info.size) },
    },
  });
}
