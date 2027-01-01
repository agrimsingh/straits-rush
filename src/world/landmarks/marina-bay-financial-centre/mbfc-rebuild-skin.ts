// Daylight curtain wall of the rebuilt towers. Runs inside the landmark's existing facade program.
// Each tower mirrors the sky and its neighbours under its own coating and carries its own rhythm of shades and
// slab bands. From dusk on the rebuilt shell is hidden and the towers of towers.ts show in its place.
import * as THREE from 'three';
import { findUber, surface, type Surface } from '../_kit/kit';
import { F1, F2, F3, ORIGIN, T3, type TowerFrame } from './layout';
import { ENV_R, ENV_Y0, ENV_Y1 } from './mbfc-light-maps';
import { E3, R1, type Grid } from './mbfc-rebuild-plan';

/** lmU0.x of every surface shaded here. */
export const RB_KIND = 9;
/** lmU1.w of the tower shell that shows only from dusk on, and of the one that shows only by day. */
export const RB_DUSK = 1, RB_DAY = 2;
const SLOTS = 18, STRIDE = 3;
const slots = Array.from({ length: SLOTS * STRIDE }, () => new THREE.Vector4());

export const RB_UNIFORMS = { uRb: { value: slots } };

const f = (v: number) => v.toFixed(3);
const w2 = (p: readonly number[]) => `vec2(${f(p[0] + ORIGIN[0])}, ${f(p[1] + ORIGIN[2])})`;
const ax = (F: TowerFrame) => { const o = F.at(0, 0), p = F.at(1, 0); return `vec2(${(p[0] - o[0]).toFixed(5)}, ${(p[1] - o[1]).toFixed(5)})`; };
const frame = (F: TowerFrame) => `vec4(${w2(F.at(0, 0))}, ${ax(F)})`;

export const RB_VERT_PARS = 'uniform highp sampler2D uLmTable;';
/** One of the two tower shells collapses to nothing, by the hour. */
export const RB_VERT = /* glsl */`
float rbWhen = texelFetch(uLmTable, ivec2(11, int(lmInfo.x + 0.5)), 0).w;
if (rbWhen > 0.5 && (rbWhen > 1.5) == (uLmNight >= 0.1)) transformed = vec3(0.0, -50.0, 0.0);
`;

export const RB_PARS = /* glsl */`
uniform vec4 uRb[${SLOTS * STRIDE}];
float rbOn = 0.0;
vec3 rbDay = vec3(0.0);

float rbCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float rbIn(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  return clamp((min(x + 0.5 * w, hi) - max(x - 0.5 * w, lo)) / w, 0.0, 1.0);
}
float rbLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec4 rbF(int t) { return t == 0 ? ${frame(F1)} : t == 1 ? ${frame(F2)} : ${frame(F3)}; }
vec2 rbRot(vec4 F, vec2 d) { return vec2(d.x * F.z + d.y * F.w, -d.x * F.w + d.y * F.z); }

// Tower whose footprint holds p, or -1.
int rbTower(vec3 p) {
  vec4 F = rbF(0); vec2 q = rbRot(F, p.xz - F.xy);
  if (q.x > -2.0 && q.x < 52.5 && q.y > -2.0 && q.y < 52.5) return 0;
  F = rbF(1); q = rbRot(F, p.xz - F.xy);
  if (q.x > -11.0 && q.x < 55.0 && q.y > -5.0 && q.y < 46.0) return 1;
  F = rbF(2); q = rbRot(F, p.xz - F.xy);
  if (q.x > -2.0 && q.x < 62.2 && q.y > -2.0 && q.y < 62.2) return 2;
  return -1;
}

// Display-linear colour to scene radiance.
vec3 rbScene(vec3 c) {
  vec3 y = max(c, 0.0), lo = min(y, 0.85);
  vec3 s = pow(0.3334 * lo / (1.0 - 0.9927 * lo), vec3(0.6897)) * 1.08 + max(y - 0.85, 0.0) * 3.0;
#ifdef SR_LIT
  return s * (srBound ? 1.0 / max(srExposure, 0.5) : 0.6);
#else
  return s * 0.6;
#endif
}

// 1 when the viewer stands on the bay side of the complex, 0 on the inland side.
float rbBayView() { return smoothstep(-0.35, 0.45, dot(normalize(cameraPosition.xz - vec2(140.0, 380.0) + 1e-3), vec2(0.34, -0.94))); }

// Tone of a face by the way it turns in its tower's plan: north, east, south, west.
float rbTurn(int tw, vec2 ln) {
  vec4 t = tw == 0 ? vec4(1.22, 0.66, 0.62, 0.52) : tw == 1 ? vec4(1.05, 0.8, 0.66, 0.6) : vec4(1.0, 0.741, 0.55, 0.756);
  float x = ln.x > 0.0 ? t.y : t.w, y = ln.y < 0.0 ? t.x : t.z;
  vec2 w = ln * ln;
  return (x * w.x + y * w.y) / max(w.x + w.y, 1e-4);
}

// Ray against an upright box in a tower frame. Returns (t, along, which face).
vec3 rbBox(vec3 p, vec3 r, int tw, vec2 lo, vec2 hi, float top) {
  vec4 F = rbF(tw);
  vec2 q = rbRot(F, p.xz - F.xy), d = rbRot(F, r.xz);
  d = vec2(abs(d.x) < 1e-4 ? 1e-4 : d.x, abs(d.y) < 1e-4 ? 1e-4 : d.y);
  vec2 t0 = (lo - q) / d, t1 = (hi - q) / d;
  vec2 tn = min(t0, t1), tf = max(t0, t1);
  float n = max(tn.x, tn.y), x = min(tf.x, tf.y);
  float y = p.y + r.y * n;
  if (n > x || n < 4.0 || y > top || y < 0.0) return vec3(1e5, 0.0, 0.0);
  vec2 h = q + d * n;
  return tn.x > tn.y ? vec3(n, h.y, 0.0) : vec3(n, h.x, 1.0);
}

// What the glass mirrors: x brightness, about 1 for open sky, y share of open sky. px is metres per pixel.
vec2 rbEnv(vec3 p, vec3 r, int tw, float px, float dist) {
  vec2 o = p.xz - vec2(130.0, 380.0);
  float hl = max(length(r.xz), 0.05);
  vec2 d = r.xz / hl;
  float b = dot(o, d), t = -b + sqrt(max(b * b - dot(o, o) + ${f(ENV_R * ENV_R)}, 0.0));
  vec2 hp = o + d * t;
  float y = p.y + r.y / hl * t;
  float u = atan(hp.x, -hp.y) / 6.28318;
  float v = (y - ${f(ENV_Y0)}) / ${f(ENV_Y1 - ENV_Y0)};
  float lod = clamp(log2(max(px / dist * 700.0, 1.0)), 0.0, 6.0);
  vec4 c = textureLod(uMlEnv, vec2(u, clamp(v, 0.002, 0.998)), lod);
  float e = rbLum(c.rgb * 2.0) / 0.72, sky = c.a;

  vec3 best = vec3(1e5, 0.0, 0.0); float hitT = 0.0;
  if (tw != 0) { vec3 h = rbBox(p, r, 0, vec2(0.0, 2.0), vec2(46.0, 50.0), 170.0); if (h.x < best.x) { best = h; hitT = 1.0; } }
  if (tw != 1) { vec3 h = rbBox(p, r, 1, vec2(-2.0, -2.0), vec2(52.0, 42.0), 242.0); if (h.x < best.x) { best = h; hitT = 2.0; } }
  if (tw != 2) { vec3 h = rbBox(p, r, 2, vec2(1.0), vec2(59.0), 236.0); if (h.x < best.x) { best = h; hitT = 3.0; } }
  if (best.x < 1e4) {
    float yy = p.y + r.y * best.x;
    float w = px * (1.0 + best.x / dist) / 4.3 + 0.05;
    float fl = rbCov(yy / 4.3, 0.0, 0.35, w);
    float step_ = step(hitT > 2.5 ? 42.0 : 28.0, best.y);
    e = (best.z > 0.5 ? 0.55 : 0.38) * (0.85 + 0.45 * fl) * (0.85 + 0.3 * step_) * (0.8 + 0.4 * yy / 240.0);
    sky = 0.0;
  }
  // Pull mirrored sky and mirrored towers apart.
  float sk = smoothstep(0.25, 0.75, sky);
  float e2 = mix(e * 0.85, max(e, 1.0) * 1.1, sk);
  return vec2(e2, sk);
}

vec3 rbCoat(float l, float cy, float ch) {
  float k = clamp(cy, 0.0, 1.0);
  vec3 deep = mix(vec3(0.2, 0.95, 3.4), vec3(0.14, 1.05, 2.6), k), pale = mix(vec3(0.26, 1.02, 2.7), vec3(0.25, 1.22, 1.6), k);
  vec3 h = mix(deep, pale, smoothstep(0.05, 0.32, l));
  h.r *= 1.15;
  h /= rbLum(h);
  h = max(mix(vec3(1.0), h, ch), 0.0);
  vec3 c = h * l;
  float pk = max(c.b, c.g);
  return pk > 0.8 ? mix(c, vec3(l), clamp((pk - 0.8) / pk, 0.0, 0.5)) : c;
}
float rbRoll(float l) { l = max(l, 0.0); float k = 0.3; return l < k ? l : k + (l - k) / (1.0 + (l - k) * 2.5); }

// How much open sky a wall sees past the other towers of the complex.
float rbSky(vec3 p, vec3 n) {
  float o = 1.0;
  ${([[F1, 24, 26, 180], [F2, 25, 20, 240], [F3, 30, 30, 235]] as [TowerFrame, number, number, number][]).map(([F, s, t, h]) => `{ vec2 d = ${w2(F.at(s, t))} - p.xz; float r = length(d);
  if (r > 48.0) { float face = max(dot(n.xz, d / r), 0.0); float up = smoothstep(${f(h + 10)}, ${f(h - 60)}, p.y);
    o *= 1.0 - 0.45 * face * face * up * (1.0 - smoothstep(60.0, 170.0, r)); } }`).join('\n  ')}
  return o;
}

// Tone of the volume at q and the shade its neighbours throw on it. x tone, y openness.
vec2 rbForm(int tw, float st, vec2 q, vec2 ln, float y, float w) {
  float tone = 1.0, open = 1.0, near = 1e3;
  bool N = ln.y < -0.7, S = ln.y > 0.7, E = ln.x > 0.7, W = ln.x < -0.7;
  if (tw == 0) {
    float k = clamp(y / 128.0, 0.0, 0.9);
    if (st > 1.5) { tone = 1.02; if (!N && !E) open = 0.55; }
    else if (y < 127.0) {
      if (N) near = (8.0 + 5.5 * k) - q.x;
      if (E) near = q.y - (42.5 - 4.5 * k);
    }
  } else if (tw == 1) {
    bool wrap = st > 3.5, lower = wrap && (q.x < -3.3 || q.y > 30.3 || (q.x < 0.0 && q.y > 30.3));
    tone = !wrap ? 0.94 : lower ? 0.9 : 1.08;
    if (wrap && !lower && (E || S)) open = 0.6;
    if (lower && (E || (N && q.y > 2.0))) open = 0.6;
    if (!wrap && N && y < 201.0) near = q.x - (47.0 - 9.0 * clamp(y / 200.0, 0.0, 1.0));
    if (wrap && !lower && W && y < 162.0) near = (5.0 + 5.5 * clamp(y / 160.0, 0.0, 1.0)) - q.y;
    if (!wrap && S && y < 160.0) near = q.x - (46.0 - 10.0 * clamp(y / 158.0, 0.0, 1.0));
  } else if (st > 5.75) {
    if (st < 6.5) {
      float eA = mix(${f(E3[0])}, ${f(E3[1])}, clamp((y - 9.0) / 226.0, 0.0, 1.0)), eB = ${f(T3.size)} - eA;
      vec2 m = q.x > q.y ? q : q.yx;
      tone = (N ? 0.85 : 0.74);
      near = min(abs(m.x - eA), abs(m.y - eB));
    } else open = 0.62;
  } else tone = st < 5.25 ? 1.04 : 0.92;
  float d = max(near, 0.0);
  open *= 1.0 - 0.7 * (1.0 - smoothstep(0.6, 1.4 + w, d));
  open *= mix(0.65, 1.0, smoothstep(0.0, 9.0, d));
  return vec2(tone, max(mix(1.0, open, 1.2), 0.2));
}

// Daylight leaving a glazed face before its pattern. x total, y without the mirrored image, z cool shift, w open sky.
vec4 rbMirror(vec3 p, vec3 n, vec3 V, int tw, float st, vec2 tilt, float px, float dist) {
  vec4 F = rbF(tw);
  vec2 q = rbRot(F, p.xz - F.xy), ln = rbRot(F, normalize(n.xz + 1e-5));
  float y = p.y - ${f(ORIGIN[1])};
  vec3 t = normalize(vec3(-n.z, 0.0, n.x) + 1e-5);
  vec3 R = reflect(-V, normalize(n + t * tilt.x + vec3(0.0, tilt.y, 0.0)));
  float over = 0.0, away = 0.0;
  #ifdef SR_LIT
  if (srBound) { over = clamp(srOvercast, 0.0, 1.0); away = (1.0 - smoothstep(0.0, 0.25, dot(n, srSunDir))) * smoothstep(0.1, 0.3, srSunDir.y) * (1.0 - over); }
  #endif
  float bv = rbBayView();
  vec2 fm = rbForm(tw, st, q, ln, y, px);
  float turn = rbTurn(tw, ln) * fm.x;
  float light = max(mix(0.85, turn, 1.5), 0.2);
  vec2 en = rbEnv(p, R, tw, px, dist);
  float e = max(mix(1.0, en.x, mix(1.3, 1.3, bv) * mix(0.6, 0.8, smoothstep(0.5, 1.0, turn))), 0.12);
  e = mix(e, 0.85, over * 0.6);
  float along = dot(q, vec2(-ln.y, ln.x));
  float g = mix(1.0, mix(0.72, 1.22, smoothstep(10.0, 210.0, y)), 1.4);
  g *= 1.0 + 1.3 * 0.12 * sin((along * 0.6 + y) / 45.0 + float(tw) * 1.7 + ln.y * 2.0);
  g *= 1.0 + 0.16 * sin(along / 22.0 + float(tw) * 2.0 + ln.x * 3.0);
  g *= 1.0 + 0.3 * (lmN(vec2(along / 60.0 + R.x * 2.0 + float(tw) * 7.0, y / 90.0 + R.z * 2.0)) - 0.5);
  float open = fm.y * max(mix(1.0, rbSky(p, n), 1.3), 0.35);
  float cool = ((1.0 - smoothstep(0.5, 1.1, turn)) * 0.35 + (tw == 2 ? 0.22 : 0.0));
  float lvl = tw == 0 ? mix(1.0, 1.05, bv) : tw == 1 ? mix(1.05, 0.8, bv) : mix(1.05, 0.88, bv);
  float dk = mix(1.0, 0.68, smoothstep(420.0, 650.0, dist));
  float L = (1.0 - 0.3 * away) * 0.297 * light * g * open * lvl * dk * mix(0.97, 1.0, bv);
  return vec4(L * e, L, cool, en.y);
}

// The invented crown sign of mbfc-light.ts, centred on s (metres). Returns (ring, blocks).
vec2 rbSign(vec2 s, vec2 fw) {
  vec2 half_ = vec2(12.0, 3.96);
  return mlSign(s / half_, fw / half_).yx;
}
`;

export const RB_CODE = /* glsl */`
if (lmU0.x > ${f(RB_KIND - 0.5)} && lmU0.x < ${f(RB_KIND + 0.5)}) {
  int k = int(lmU0.y + 0.5) * ${STRIDE};
  vec4 A0 = uRb[k], A1 = uRb[k + 1], A2 = uRb[k + 2];
  int kind = int(A0.x + 0.5);
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-4));
  vec3 toEye = cameraPosition - vLmWorld;
  float dist = max(length(toEye), 1.0);
  vec3 V = toEye / dist, N = lmWorldN;
  float facing = clamp(dot(V, N), 0.0, 1.0);
  vec3 T = normalize(inverseTransformDirection(lmTg, viewMatrix) + 1e-6);
  vec2 par = clamp(vec2(dot(-V, T), -V.y) / max(facing, 0.2), vec2(-4.0), vec2(4.0));
  float edge = vLmInfo.y, below = vLmInfo.z;
  float px = max(fw.x, fw.y);
  float bv = rbBayView();
  rbOn = 1.0;

  if (kind == 3) {
    // Trim, blades and columns. A1 colour and level.
    int tw = rbTower(vLmWorld);
    float up = 0.85 + 0.35 * max(N.y, 0.0) - 0.3 * max(-N.y, 0.0);
    float turn = 0.85 + 0.3 * dot(N.xz, vec2(0.5, -0.86));
    rbDay = A1.rgb * A1.w * up * turn * mix(0.8, 1.0, bv);
    if (tw >= 0 && A1.w > 0.33 && abs(N.y) < 0.7) {
      // Blades on the leaning edges take the tone of the wall beside them.
      vec4 MM = rbMirror(vLmWorld, normalize(vec3(V.x, 0.0, V.z)), V, tw, tw == 0 ? 2.0 : tw == 1 ? 4.0 : 5.0, vec2(0.0), 0.5, dist);
      rbDay = rbCoat(rbRoll(MM.x * 0.7), 0.92 - MM.z, 0.8 * 0.9);
    }
  } else if (kind == 2) {
    // Tower 1 crown: a glazed grid in front of braced steel, open to the sky above.
    vec4 F = rbF(0);
    vec2 q = rbRot(F, vLmWorld.xz - F.xy), d = rbRot(F, -V.xz), ln = rbRot(F, normalize(N.xz + 1e-5));
    float h = uv.y - ${f(R1.soffit)};
    vec2 cell = vec2(1.5, 2.15);
    vec2 g = vec2(uv.x, h) / cell, w = fw / cell;
    vec2 dd = vec2(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y);
    vec2 tx = (vec2(dd.x > 0.0 ? 42.5 : 0.0, dd.y > 0.0 ? 50.5 : 4.5) - q) / dd;
    float tf = clamp(min(tx.x, tx.y), 0.0, 80.0);
    vec2 hq = q + d * tf; float hy = uv.y - V.y * tf;
    float roofY = 186.1 - 0.42 * hq.x - 0.35 * (hq.y - 4.5);
    float open = smoothstep(-1.0, 1.0, hy - roofY);
    float along = tx.x < tx.y ? hq.y : hq.x;
    vec2 fq = vec2(along, hy) / vec2(3.0, 4.3), fww = fw / vec2(3.0, 4.3) * 1.3;
    float farG = 1.0 - (1.0 - rbCov(fq.x, -0.1, 0.1, fww.x)) * (1.0 - rbCov(fq.y, -0.1, 0.1, fww.y));
    vec2 bq = vec2(uv.x + par.x * 1.5, h + par.y * 1.5) / vec2(8.0, 8.6), bw = fw / vec2(8.0, 8.6);
    float strut = max(max(rbCov(bq.x, -0.035, 0.035, bw.x), rbCov(bq.y, -0.03, 0.03, bw.y)), rbCov(bq.x + bq.y, -0.025, 0.025, bw.x + bw.y));
    float fine = 1.0 - smoothstep(0.3, 0.6, w.x);
    vec2 cg = vec2(g.x * 0.5, g.y * 0.5), cw = w * 0.5;
    float gF = 1.0 - (1.0 - rbCov(g.x, -0.06, 0.06, w.x)) * (1.0 - rbCov(g.y, -0.07, 0.07, w.y));
    float gC = 1.0 - (1.0 - rbCov(cg.x, -0.07, 0.07, cw.x)) * (1.0 - rbCov(cg.y, -0.08, 0.08, cw.y));
    float grid = mix(gC, gF, fine);
    float cr = mix(lmH(floor(mix(cg, g, step(0.5, fine))) + 5.0), 0.5, smoothstep(0.6, 1.5, cw.x));
    float turn = max(mix(0.85, rbTurn(0, ln), 1.5), 0.2);
    float m = 0.297 * turn * 0.85 * 0.55 * mix(1.0, 0.68, smoothstep(420.0, 650.0, dist));
    float back = mix(0.75 + 0.4 * farG, 1.6, open);
    float l = m * back * (0.75 + 0.5 * cr) * (1.0 - 0.4 * strut) * (1.0 - 0.75 * grid);
    l *= 1.0 - 0.5 * (1.0 - smoothstep(0.3, 0.3 + fw.y, below));
    float cool = (1.0 - smoothstep(0.5, 1.1, rbTurn(0, ln))) * 0.35;
    rbDay = rbCoat(rbRoll(l), 0.92 - cool, 0.7 * 0.9);
  } else if (kind == 4) {
    // Recessed glazing of the top-floor terrace.
    float mull = rbCov(uv.x / 1.5, -0.05, 0.05, fw.x / 1.5);
    float y = clamp((uv.y - ${f(R1.deck)}) / ${f(R1.soffit - R1.deck)}, 0.0, 1.0);
    float bay = lmH(vec2(floor(uv.x / 4.5), 3.0));
    float l = mix(0.1, 0.36, smoothstep(0.15, 0.8, y)) * (0.8 + 0.4 * bay) * (1.0 - 0.35 * mull);
    rbDay = vec3(0.92, 1.0, 1.06) * l * mix(0.7, 1.0, bv);
  } else {
    // Curtain wall. A0 kind, style, pitch, datum. A1 crown, louvre reach, roof louvre, sign height. A2 plant floors, seed.
    float st = A0.y, H = A0.z;
    int tw = st < 2.5 ? 0 : st < 4.5 ? 1 : 2;
    float seed = A2.w + lmU0.z * 3.1;
    vec4 F = rbF(tw);
    vec2 q = rbRot(F, vLmWorld.xz - F.xy), ln = rbRot(F, normalize(N.xz + 1e-5));
    vec2 cell = vec2(1.5, H);
    vec2 g = vec2(uv.x, uv.y - A0.w) / cell, w = fw / cell;
    vec2 id = floor(g), fr = fract(g);
    bool crown = uv.y > A1.x;

    // Sign on the Tower 3 crowns, read left to right from outside.
    vec2 sg = vec2(0.0);
    if (A1.w > 0.0 && abs(uv.y - A1.w - 3.8) < 8.0) {
      vec2 corner = st < 5.25 ? vec2(0.0) : vec2(${f(T3.size)});
      vec2 right = vec2(ln.y, -ln.x);
      float sx = dot(q - corner, right) > 0.0 ? edge - 20.0 : 20.0 - edge;
      sg = rbSign(vec2(sx, uv.y - A1.w - 3.8), fw);
    }

    float res = 1.0 - smoothstep(0.35, 0.9, w.y);
    float pres = 1.0 - smoothstep(0.3, 0.8, w.x);
    float seen = 1.0 - smoothstep(0.15, 0.4, w.y);
    float r2 = lmH(id + seed + 21.7), r3 = lmH(id + seed + 33.1);
    vec2 wave = vec2(lmN(uv * vec2(0.03, 0.02) + seed), lmN(uv * vec2(0.025, 0.045) + 7.0 + seed)) - 0.5;
    vec2 tl = (((vec2(r2, r3) - 0.5) * 0.012 + (fr - 0.5) * vec2(0.004, 0.01)) * pres + wave * 0.02) * 0.7;
    vec4 MM = rbMirror(vLmWorld, N, V, tw, st, tl, px, dist);
    float M = MM.x, L = MM.y, cy = 0.92 - MM.z;

    // Style: share of the floor in the slab band, its level against the glass, shades per floor, shade weight.
    float sp = 0.3, sk = 0.8, nf = 1.0, lk = 0.5, mk = 0.12, ik = 1.0, matte = 0.0, lip = 0.5, ramp = 0.2;
    if (st < 1.5) { sp = 0.34; sk = 0.65; nf = st < 0.5 ? 1.0 : 2.0; lk = 0.55; mk = 0.14; ik = 1.2; lip = 0.4; }
    else if (st < 2.5) {
      float ea = clamp(ln.x, 0.0, 1.0);
      sp = mix(0.28, 0.36, clamp(ea, 0.0, 1.0)); sk = mix(0.692, 0.5, clamp(ea, 0.0, 1.3)); nf = ea > 0.5 ? 1.0 : 2.0; lk = 0.5; mk = 0.16; ik = 1.3; lip = 0.4 + 0.3 * ea;
    }
    else if (st < 4.5) { sp = 0.32; sk = 0.7; nf = 2.0; lk = 0.55; mk = 0.1; ik = 0.9; lip = 0.6; }
    else if (st < 5.75) { sp = 0.38; sk = 1.63; nf = 1.0; lk = 0.6; mk = 0.14; ik = 1.0; matte = 0.4; lip = 0.7; ramp = 0.35; }
    else if (st < 6.5) { sp = 0.3; sk = 0.78; nf = 0.0; lk = 0.0; mk = 0.22; ik = 1.2; lip = 0.0; ramp = 0.15; }
    else { sp = 0.25; sk = 1.25; nf = 0.0; lk = 0.0; mk = 0.15; ik = 0.3; matte = 0.5; lip = 0.0; }
    float bc = mix(1.2, 1.35, bv), lc = mix(1.2, 1.25, bv), lpc = mix(0.9, 1.0, bv);
    if (crown && tw == 1) { sk = mix(sk, 1.0, 0.7); lk *= 0.4; cy += 0.1; lip *= 0.5; }

    vec2 wc = max(w * mix(0.85, 1.0, smoothstep(0.12, 0.25, w.y)), vec2(0.004));
    float band = rbCov(g.y, 0.0, sp, wc.y);
    float row = lmH(vec2(id.y * 1.37, seed));
    float run = lmH(vec2(floor(g.x / 3.0 + row * 3.0), id.y) + seed + 3.3);
    float room = lmH(vec2(floor((g.x + floor(row * 6.0)) / 6.0), id.y) + seed + 17.0);
    float pv = clamp((fr.y - sp) / (1.0 - sp), 0.0, 1.0), pw = w.y / (1.0 - sp);

    float ratio = max(1.0 + (sk - 1.0) * bc, 0.15);
    float norm = 1.0 / (sp * ratio + 1.0 - sp);
    float gl = M * norm * (1.0 + (r3 - 0.5) * 0.1 * pres * 0.7 + (run - 0.5) * 0.12 * seen + ((room - 0.5) * 0.14 + (row - 0.5) * 0.08) * res * 0.7);
    gl *= 1.0 + ramp * (0.5 - pv) * seen * bc;
    if (!crown) {
      float ceil_ = smoothstep(0.5, 0.95, pv) - 0.3;
      float colm = rbCov((uv.x + par.x * 1.0) / 9.0, 0.0, 0.1, fw.x / 9.0);
      float bh = step(0.9, room) * (0.3 + 0.4 * run);
      float blind = rbIn(pv, 1.0 - bh, 1.0, pw) * step(0.01, bh);
      gl += (ceil_ * 0.5 + colm * 0.4 + blind * 0.8) * seen * ik * (0.012 + 0.08 * L);
    }
    float sl = mix(M, L, matte * 0.8) * norm * ratio;
    if (sk > 1.2) {
      // A transom splits the broad slab band of Tower 3, and its upper half sits a little brighter.
      sl *= (1.0 - 0.35 * seen * rbCov(g.y, sp * 0.5, sp * 0.5 + 0.035, wc.y)) * (1.0 + 0.2 * seen * (clamp(fr.y / sp, 0.0, 1.0) - 0.5));
      sl *= 1.0 + (r2 - 0.5) * 0.08 * pres;
    }
    float l = mix(gl, sl, band);

    float ml = rbCov(g.x, -0.04, 0.04, wc.x);
    l *= (1.0 - mk * 1.3 * ml) * (1.0 + mk * 1.3 * 0.08);

    // Sunshades: a dark underside under a thin bright lip. Two per floor fold into one at distance.
    float lipC = 0.0;
    if (nf > 0.0) {
      float at = sk > 1.0 ? sp : 0.0;
      float s = clamp(lk * lc, 0.0, 0.9);
      float y1 = g.y - at, lw = 0.06;
      float line = rbCov(y1, -lw, lw, wc.y), lp = rbCov(y1, lw, lw + 0.08, wc.y), cov = 2.0 * lw;
      if (nf > 1.5) {
        float y2 = y1 * 2.0, w2_ = wc.y * 2.0, l2 = 0.08;
        float fold = smoothstep(0.1, 0.2, w.y);
        line = mix(rbCov(y2, -l2, l2, w2_), line, fold);
        lp = mix(rbCov(y2, l2, l2 + 0.1, w2_), lp, fold);
        cov = mix(2.0 * l2, cov, fold);
      }
      l *= (1.0 - s * line) / (1.0 - s * cov);
      lipC = clamp(lp * lip * lpc, 0.0, 1.0);
      l *= 1.0 - 0.07 * lip * lpc;
    }
    // Louvres on plant floors and under setback roofs.
    float reach = rbIn(edge, 1.5, A1.y, fw.x);
    float louv = 0.0;
    for (int i = 0; i < 3; i++) louv = max(louv, rbIn(uv.y, A2[i] + H * 0.4, A2[i] + H * 0.95, fw.y));
    if (A1.z > 0.0) louv = max(louv, rbIn(below, 1.0, 1.0 + A1.z, fw.y));
    louv *= reach;
    if (louv > 0.0) l = mix(l, (0.5 * M + 0.5 * L) * (0.5 + 0.35 * rbCov(uv.y / 0.9, 0.0, 0.45, fw.y / 0.9)), louv * 0.85);
    if (st > 2.5 && st < 3.5) {
      float yy = uv.y - A1.x;
      l *= 1.0 - 0.6 * max(rbIn(yy, 1.0, 2.0, fw.y), rbIn(yy, 2.9, 3.9, fw.y)) * rbCov(g.x, 0.1, 0.9, w.x) * rbIn(edge, 2.0, 34.0, fw.x);
    }
    float cope = 1.0 - smoothstep(0.3, 0.3 + fw.y + 0.1, below);
    l = mix(l, L * 1.1, cope * 0.5);
    float satK = 0.9 * (tw == 2 ? 0.95 : 1.0);
    rbDay = rbCoat(rbRoll(l), cy, satK);
    rbDay = mix(rbDay, rbCoat(rbRoll(mix(L, M, 0.6) * 1.9 + 0.02), cy, 0.75 * satK), lipC * 0.7 * (1.0 - louv));
    rbDay = mix(mix(rbDay, vec3(0.8, 0.8, 0.8), sg.y), vec3(0.8, 0.1, 0.04), sg.x);
  }
  diffuseColor.rgb = vec3(0.12, 0.16, 0.2);
  metalnessFactor = 0.0;
  roughnessFactor = 0.5;
  normal = lmN0;
  totalEmissiveRadiance = vec3(0.0);
  lmGlass = 1.0;
  lmOcc = 1.0; lmAO = 1.0;
  #ifdef SR_LIT
  srPorosity = 0.0; srWetMask = 0.0; srAO = 1.0; srSkyVis = 1.0;
  #endif
} else
`;

export const RB_LIT = /* glsl */`
if (rbOn > 0.5) {
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0);
  reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = rbScene(rbDay);
} else {
`;
export const RB_LIT_END = '\n}\n';

type V4 = [number, number, number, number];
const lin = (hex: number): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
let used = 0;
function slot(rows: V4[], cell: [number, number]) {
  if (used >= SLOTS) throw new Error('mbfc rebuild slots full');
  const i = used++;
  rows.forEach((v, j) => slots[i * STRIDE + j].set(...v));
  return (face = 0): Surface => surface({ color: 0x808080, cell, pattern: 'plain', variation: 0, grime: 0, params: [RB_KIND, i, face, 0, 0, 0, 0, RB_DAY], uber: findUber('mbfc-facade-3'), bake: false, wearClass: false, realism: 0, bounce: 0, wet: 0 });
}

/** Facade styles, each with its own coating and rhythm. */
export const STYLE = { t1: 0, t1w: 1, t1a: 2, t2: 3, t2a: 4, t3a: 5, t3b: 5.5, t3i: 6, t3r: 7 } as const;

export interface Wall { grid: Grid; style: number; seed: number; crown?: number; plant?: number[]; reach?: number; roofLouvre?: number; sign?: number }
export function wall(o: Wall) {
  const pl = [-100, -100, -100].map((d, i) => o.plant?.[i] ?? d);
  return slot([[1, o.style, o.grid.pitch, o.grid.at], [o.crown ?? 1000, o.reach ?? 200, o.roofLouvre ?? 0, o.sign ?? 0], [pl[0], pl[1], pl[2], o.seed]], [1.5, o.grid.pitch]);
}
/** Metal or painted trim at a daylight level. */
export const trim = (hex: number, level: number) => slot([[3, 0, 1, 1], [...lin(hex), level]], [1, 1])();
export const crownScreen = () => slot([[2, 0, 1, 1]], [1.5, 2.15])();
export const terraceGlass = () => slot([[4, 0, 1, 1]], [1.5, 6])();
