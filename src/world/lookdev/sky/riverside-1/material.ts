// One facade shader for the whole block: filtered window layouts, fan windows, parallax rooms,
// analytic sun shadows in the recesses and the night wash on gables and piers.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import { BAY_ARCH, COLOUR, END_ARCH, H, LAMPS, LAYOUT, MARGIN, TW } from './plan';
import type { Look, Span } from './plan';

const f = (v: number) => v.toFixed(4);
const c3 = (hex: string) => { const c = new THREE.Color(hex); return `vec3(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`; };

/** Nearest window to x in a row: (x0, x1, index). */
function row(name: string, pick: (l: (typeof LAYOUT)[number]) => Span[]) {
  const body = LAYOUT.map((l, i) => `if (lay == ${i}) {\n${pick(l).map(([a, b], j) => `rpPick(o, x, ${f(a)}, ${f(b)}, ${f(j)});`).join('\n')}\n}`).join('\n');
  return `vec3 ${name}(int lay, float x) { vec3 o = vec3(-9.0, -8.0, 0.0);\n${body}\nreturn o; }`;
}

const PARS = /* glsl */ `
varying vec4 vRpUv; varying vec4 vRpK; varying vec3 vRpP; varying vec3 vRpN;
uniform float uRpG; uniform sampler2D tRpText; uniform vec4 uRpA; uniform vec4 uRpB; // white, red, glass, fill | room, wall, wash, ao
float rpGlass = 0.0, rpAO = 1.0, rpSun = 1.0, rpOpen = 1.0, rpSpec = 1.0, rpLift = 0.0, rpIn2 = 0.0;
vec3 rpRefl = vec3(0.0), rpIn = vec3(0.0), rpEmit = vec3(0.0), rpWash = vec3(0.0);
float rpH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rpN(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); return mix(mix(rpH(i), rpH(i + vec2(1, 0)), u.x), mix(rpH(i + vec2(0, 1)), rpH(i + vec2(1, 1)), u.x), u.y); }
float rpInt(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x), a, b) - a; }
float rpBand(float x, float a, float b, float w) { w = max(w, 1e-3); return clamp((rpInt(x + w * 0.5, a, b) - rpInt(x - w * 0.5, a, b)) / w, 0.0, 1.0); }
float rpIn1(float x, float a, float b, float w) { w = max(w, 1e-3); return clamp((min(x + w * 0.5, b) - max(x - w * 0.5, a)) / w, 0.0, 1.0); }
float rpBox(vec2 p, vec4 r, vec2 w) { return rpIn1(p.x, r.x, r.z, w.x) * rpIn1(p.y, r.y, r.w, w.y); }
float rpEdge(float d, float w) { return clamp(0.5 - d / max(w, 1e-3), 0.0, 1.0); }
void rpPick(inout vec3 o, float x, float a, float b, float i) {
  if (abs(x - (a + b) * 0.5) < abs(x - (o.x + o.y) * 0.5)) o = vec3(a, b, i);
}
${row('rpRowA', (l) => l.a)}
${row('rpRowB', (l) => l.b)}
${row('rpRowC', (l) => l.c)}
// One cell of the lettering sheet: eight rows of 8:1, row 0 at the top.
float rpText(float row, vec2 c, vec2 gx, vec2 gy) {
  vec2 k = vec2(1.0, 0.125), t = vec2(clamp(c.x, 0.0, 1.0), (7.0 - row + clamp(c.y, 0.02, 0.98)) * 0.125);
  return textureGrad(tRpText, t, gx * k, gy * k).r * step(abs(c.x - 0.5), 0.5) * step(abs(c.y - 0.5), 0.5);
}
// Fan of light thrown up a wall from a lamp e metres to the side and y metres below.
float rpFan(float e, float y, float len) {
  float spread = 0.5 + max(y, 0.0) * 0.55;
  return step(0.0, y) * exp(-max(y, 0.0) / len) * exp(-(e * e) / (spread * spread));
}
float rpArch(int lay) { return ${LAYOUT.map((l, i) => `lay == ${i} ? ${f(l.arch)} : `).join('')}0.0; }

// Room behind an opening. q in metres inside a room of size S, rd pointing in.
vec3 rpRoom(vec2 q, vec2 S, vec3 rd, float seed) {
  vec3 R = vec3(S + vec2(1.0, 0.8), 5.0), p = vec3(q + vec2(0.5, 0.5), 0.0);
  vec3 inv = 1.0 / (rd + vec3(equal(rd, vec3(0.0))) * 1e-4 + 1e-5);
  vec3 tw = max(-p * inv, (R - p) * inv);
  float t = min(min(tw.x, tw.y), tw.z);
  vec3 h = clamp((p + rd * t) / R, 0.0, 1.0);
  vec3 c;
  if (t == tw.y) c = rd.y > 0.0 ? vec3(0.95) * (0.8 + 0.6 * step(0.6, fract(h.z * 3.0)) * step(0.3, fract(h.x * 2.0))) : vec3(0.4, 0.37, 0.33);
  else if (t == tw.x) c = vec3(0.7, 0.68, 0.64) * (0.6 + 0.5 * h.y);
  else c = mix(vec3(0.62, 0.6, 0.56), vec3(0.35, 0.33, 0.3), step(h.y, 0.3 + 0.2 * seed)) * (0.7 + 0.4 * h.y);
  return c * mix(1.0, 0.55, h.z);
}
vec3 rpEnv(vec3 R, float seed, float h) {
#ifdef SR_LIT
  vec3 sky = mix(srHorizonColor, srSkyColor, smoothstep(0.0, 0.6, R.y));
#else
  vec3 sky = vec3(0.55, 0.65, 0.8);
#endif
  // Street trees and the blocks opposite.
  float az = atan(R.z, R.x);
  float line = 0.3 - h * 0.016 + 0.25 * rpN(vec2(az * 5.0 + seed, 1.0)) + 0.08 * rpN(vec2(az * 23.0, 4.0));
  vec3 low = sky * mix(vec3(0.14, 0.18, 0.13), vec3(0.4, 0.4, 0.39), smoothstep(0.45, 0.7, rpN(vec2(az * 3.0, R.y * 6.0 + seed))));
  return mix(low, sky, smoothstep(line - 0.04, line + 0.04, R.y));
}
`;

const SURF = /* glsl */ `
{
  int kind = int(vRpK.x + 0.5), st = int(vRpK.w + 0.5);
  vec2 uv = vRpUv.xy; float W = vRpUv.z, X = vRpUv.w, seed = vRpK.z;
  vec3 N = normalize(vRpN), V = normalize(cameraPosition - vRpP);
  vec3 T = abs(N.y) > 0.95 ? vec3(1, 0, 0) : normalize(vec3(N.z, 0.0, -N.x));
  vec3 rd = vec3(-dot(V, T), -V.y, max(dot(V, N), 0.12));
  vec2 gx = dFdx(uv), gy = dFdy(uv), fw = max(abs(gx) + abs(gy), vec2(1e-4)); float px = max(fw.x, fw.y);
  float hgt = vRpP.y - uRpG;
#ifdef SR_LIT
  vec3 L = srLightDir;
#else
  vec3 L = normalize(vec3(0.6, 0.7, 0.3));
#endif
  float lz = dot(L, N);
  vec2 sh = vec2(dot(L, T), L.y) / max(lz, 0.15); // shadow travel per metre of depth
  vec3 white = ${c3(COLOUR.white)} * uRpA.x, red = ${c3(COLOUR.red)} * uRpA.y, stone = ${c3(COLOUR.stone)}, frameC = ${c3(COLOUR.frame)}, gold = ${c3(COLOUR.louvre)};
  vec2 wp = uv + vec2(seed * 7.31, seed * 3.1);
  float grain = rpN(wp * vec2(0.4, 0.3)) * 0.6 + rpN(wp * 2.3) * 0.4;
  float streak = rpN(vec2(wp.x * 2.2, wp.y * 0.18));
  vec3 alb = white * (0.94 + 0.08 * grain); float rough = 0.8;
  rpAO = vRpK.y;
  // Glazing inputs filled by the branches below.
  float cover = 0.0, lit = 0.0, blind = 0.0, bars = 0.0, gseed = 0.5;
  vec2 gq = vec2(0.5), gs = vec2(2.0); vec3 barC = vec3(0.5, 0.47, 0.4), tint = vec3(0.78, 0.92, 1.08);
  float wash = 0.0, shine = 1.0, spec = 1.0;
  bool river = (st & 4) != 0; int lay = st & 3;

  if (kind == 0 && st == 1) wash = 0.5 + 1.6 * exp(-max(hgt - 6.2, 0.0) / 5.0);
  if (kind == 1) alb = red * (0.92 + 0.12 * grain);
  else if (kind == 2 || kind == 3) {
    vec2 cell = kind == 2 ? vec2(1.2, 0.9) : vec2(0.8, 0.5);
    vec2 q = uv / cell; q.x += 0.5 * mod(floor(q.y), 2.0);
    float j = 1.0 - rpBand(q.x, 0.02, 0.98, fw.x / cell.x) * rpBand(q.y, 0.03, 0.97, fw.y / cell.y);
    float v = mix(rpH(floor(q) + seed), 0.5, smoothstep(0.15, 0.5, px));
    alb = (kind == 2 ? stone : ${c3(COLOUR.base)}) * (0.95 + 0.08 * v) * (0.9 + 0.14 * grain) * (1.0 - 0.14 * j);
    // Uplights on the piers.
    if (kind == 2) wash = 4.0 * rpFan(0.0, hgt - ${f(LAMPS[0])}, 1.1) + 3.0 * rpFan(0.0, hgt - ${f(LAMPS[1])}, 1.6) + 0.25 * exp(-max(hgt - 1.5, 0.0) / 1.5);
  }
  else if (kind == 4) {
    float span = W - ${f(2 * MARGIN)}, x = (uv.x - ${f(MARGIN)}) / span;
    bool upperRow = uv.y > ${f((H.a1 + H.b0) / 2)};
    vec3 o = upperRow ? rpRowB(lay, x) : rpRowA(lay, x);
    vec4 r = vec4(${f(MARGIN)} + o.x * span, upperRow ? ${f(H.b0)} : ${f(H.a0)}, ${f(MARGIN)} + o.y * span, upperRow ? ${f(H.b1)} : ${f(H.a1)});
    // Faint panel joints and weathering under the sills.
    float joint = 1.0 - rpBand(uv.y / 1.1, 0.015, 0.985, fw.y / 1.1);
    float below = r.y - uv.y;
    float stain = rpIn1(uv.x, r.x, r.z, 0.3) * step(0.0, below) * exp(-max(below, 0.0) / 0.7) * streak;
    alb *= (1.0 - 0.07 * joint) * (1.0 - 0.12 * stain);
    // Contact shade beside the piers and under the frames.
    float e = min(uv.x, W - uv.x);
    rpAO *= mix(0.72, 1.0, smoothstep(0.5, 1.8, e));
    float ps = min(uv.x - sh.x * 0.35, W - uv.x + sh.x * 0.35);
    rpSun *= mix(0.25, 1.0, smoothstep(0.5, 0.6, ps));
    vec2 so = -sh * 0.15;
    rpSun *= 1.0 - 0.7 * rpBox(uv - so, r, fw);
    float outer = rpBox(uv, r, fw);
    vec4 ri = r + vec4(0.2, 0.28, -0.2, -0.2);
    float inner = rpBox(uv, ri, fw);
    alb = mix(alb, river ? white * 0.92 : frameC, outer);
    gs = ri.zw - ri.xy; gq = clamp(uv - ri.xy, vec2(0.0), gs);
    gseed = rpH(vec2(o.z + seed * 1.7, upperRow ? 5.0 : 2.0));
    float lv = rpIn1(gq.y, gs.y - (upperRow ? 0.28 : 0.45), gs.y + 1.0, fw.y);
    alb = mix(alb, gold * (0.75 + 0.3 * rpBand(gq.y / 0.1, 0.0, 0.6, fw.y / 0.1)), inner * lv);
    cover = inner * (1.0 - lv);
    float n = max(1.0, floor(gs.x / 1.6 + 0.5));
    bars = n > 1.0 ? 1.0 - rpBand(gq.x / gs.x * n, 0.025, 0.975, fw.x / gs.x * n) : 0.0;
    barC = vec3(0.12);
    blind = lay == 1 ? 1.0 : lay == 2 ? (upperRow ? 0.0 : 0.85) : gseed > 0.75 ? 1.0 : gseed > 0.6 ? 0.45 : 0.0;
    // A few rooms lit in runs of two or three.
    float run = rpH(vec2(floor((o.z + 1.0) / 3.0) + seed * 2.3, upperRow ? 9.0 : 3.0));
    lit = lay > 0 ? 0.0 : step(0.8, run) * (0.55 + 0.35 * gseed);
    wash = 2.2 * rpFan(e, uv.y - ${f(LAMPS[0])}, 1.5);
    vec2 inside = gq + sh * 0.15;
    rpSun = mix(rpSun, step(inside.y, gs.y), inner);
    if (lay == 1) {
      // The building's name over the entrance.
      vec2 ts = vec2(10.4, 1.3), c = vec2(uv.x - W * 0.5, uv.y - ${f((H.a1 + H.b0) / 2)}) / ts + 0.5;
      float ink = rpText(0.0, c, gx / ts, gy / ts);
      alb = mix(alb, vec3(0.08, 0.04, 0.035), ink);
      rpEmit = vec3(1.0, 0.75, 0.55) * ink * 0.5 * uRpB.x;
    }
  }
  else if (kind == 5) {
    float y0 = ${f(H.arch)} + (lay == 1 ? ${f(END_ARCH.lift)} : 0.0);
    vec3 wall = river ? white * (0.93 + 0.1 * grain) * (1.0 - 0.1 * streak * smoothstep(X - 3.0, X + 4.0, uv.y)) : red * (0.9 + 0.16 * grain) * (1.0 - 0.14 * streak * smoothstep(X - 2.0, X + 3.0, uv.y));
    alb = wall;
    float span = W - ${f(2 * MARGIN)}, x = (uv.x - ${f(MARGIN)}) / span;
    vec3 o = rpRowC(lay, x);
    vec4 r = vec4(${f(MARGIN)} + o.x * span, ${f(H.floor + 0.2)}, ${f(MARGIN)} + o.y * span, ${f(H.c1)} + (lay == 1 ? ${f(END_ARCH.lift)} : 0.0));
    float e = min(uv.x, W - uv.x);
    rpAO *= mix(0.7, 1.0, smoothstep(${f(H.floor)}, ${f(H.floor + 2.0)}, uv.y)) * mix(0.8, 1.0, smoothstep(0.0, 1.5, e));
    // Shadow of the cornice and of the coping.
    if (lay != 2) rpSun *= mix(0.3, 1.0, smoothstep(0.0, 0.08, abs(uv.y - (y0 - 0.55 - sh.y * 0.11)) - sh.y * 0.11));
    // Floodlights on the terrace: an even wash on the south-east wing, corner fans on the north-west wing.
    float up = uv.y - ${f(H.parapet)};
    float fans = 3.2 * rpFan(e * 0.7, up + 0.4, 3.4);
    float pitch = W / 4.0, fe = abs(fract(uv.x / pitch) - 0.5) * pitch;
    float even = 0.6 * exp(-max(up, 0.0) / 2.6) + 1.5 * rpFan(fe * 0.9, up + 0.3, 2.3);
    wash = (river ? (seed > 9.5 && seed < 20.0 ? fans + 0.12 : even + 0.5 * fans) : 0.1 + 1.6 * rpFan(e * 0.8, up + 0.4, 2.6)) * smoothstep(-0.6, 0.2, up);
    if (uv.y < y0 - 0.35) {
      float outer = rpBox(uv, r, fw);
      vec4 ri = r + vec4(0.12, 0.0, -0.12, -0.12);
      cover = rpBox(uv, ri, fw);
      alb = mix(alb, river ? white * 0.85 : red * 0.55, outer);
      gs = ri.zw - ri.xy; gq = clamp(uv - ri.xy, vec2(0.0), gs);
      gseed = rpH(vec2(o.z + seed, 17.0));
      float n = max(2.0, floor(gs.x / 1.0 + 0.5));
      bars = 1.0 - rpBand(gq.x / gs.x * n, 0.04, 0.96, fw.x / gs.x * n) * rpBand(gq.y / gs.y * 2.0 + 0.3, 0.03, 0.97, fw.y / gs.y * 2.0);
      lit = lay == 0 ? step(0.82, rpH(vec2(seed, 21.0))) * step(o.z, 1.5) * 0.6 : 0.0;
      rpSun = mix(rpSun, step(gq.y + sh.y * 0.3, gs.y), cover);
    } else {
      float k = rpArch(lay);
      if (k > 0.0) {
        float hw = W * k, rise = lay == 1 ? hw * ${f(END_ARCH.k)} : min(hw * ${f(BAY_ARCH.k)}, ${f(BAY_ARCH.max)}), R = (hw * hw + rise * rise) / (2.0 * rise);
        vec2 c = vec2(W * 0.5, y0 + rise - R), q = uv - c;
        float d = max(length(q) - R, y0 - uv.y);
        float rim = rpEdge(d - 0.32, px);
        alb = mix(alb, white, rim);
        cover = rpEdge(d, px);
        gs = vec2(hw * 2.0, rise); gq = clamp(vec2(q.x + hw, uv.y - y0), vec2(0.0), gs);
        gseed = rpH(vec2(seed, 31.0));
        vec2 g = vec2(q.x / 1.05 + 0.5, gq.y / 0.95);
        bars = 1.0 - rpBand(g.x, 0.05, 0.95, fw.x / 1.05) * rpBand(g.y, 0.05, 0.95, fw.y / 0.95);
        bars = max(bars, 1.0 - rpEdge(d + 0.1, px));
        lit = lay == 1 ? 0.12 : 0.06; shine = 1.25; tint = vec3(0.62, 0.86, 1.25);
        barC = river ? vec3(0.55) : vec3(0.52, 0.5, 0.45);
        vec2 q2 = q + sh * 0.3;
        rpSun = mix(rpSun, step(length(q2), R), cover);
      }
    }
  }
  else if (kind == 6) {
    float n = max(X, 1.0), cw = W / n, id = floor(clamp(uv.x, 0.0, W - 0.01) / cw), u = uv.x - id * cw;
    float h = rpH(vec2(id, seed + 0.5)), h2 = rpH(vec2(seed, 4.0));
    vec2 q = vec2(u, uv.y);
    vec3 back = white * 0.85 * (0.92 + 0.1 * grain);
    if (river) {
      alb = back * 0.7;
      vec4 r = vec4(0.3, ${f(H.plinth)}, cw - 0.3, 3.3);
      cover = rpBox(q, r, fw); gs = r.zw - r.xy; gq = clamp(q - r.xy, vec2(0.0), gs);
      float m = max(1.0, floor(gs.x / 1.5));
      bars = 1.0 - rpBand(gq.x / gs.x * m, 0.03, 0.97, fw.x / gs.x * m) * rpBand(gq.y / 2.4, 0.0, 0.97, fw.y / 2.4); barC = vec3(0.06);
      lit = h > 0.3 ? 0.6 : 0.1; gseed = h; wash = 0.3;
      if (seed > 6.5 && seed < 14.5) {
        // Shopfronts under the tower, with a lit fascia.
        vec4 r2 = vec4(0.2, 0.15, cw - 0.2, 3.2);
        cover = rpBox(q, r2, fw); gs = r2.zw - r2.xy; gq = clamp(q - r2.xy, vec2(0.0), gs);
        bars = 1.0 - rpBand(gq.x / gs.x * 2.0, 0.03, 0.97, fw.x / gs.x * 2.0);
        vec3 fas = mod(seed, 3.0) < 0.5 ? vec3(0.45, 0.08, 0.05) : mod(seed, 3.0) < 1.5 ? vec3(0.05, 0.2, 0.12) : vec3(0.6, 0.45, 0.15);
        float fb = rpBox(q, vec4(0.15, 3.35, cw - 0.15, 4.1), fw);
        float txt = rpBox(q, vec4(cw * 0.25, 3.6, cw * 0.75, 3.85), fw) * rpBand(u / 0.25, 0.1, 0.8, fw.x / 0.25);
        alb = mix(alb, mix(fas, vec3(0.8), txt), fb);
        rpEmit = alb * fb * 0.6 * uRpB.x; lit = 0.7; rpIn2 = 1.0;
      }
    } else {
      alb = back;
      float grid = 1.0 - rpBand(u / 0.2, 0.1, 0.9, fw.x / 0.2) * rpBand(uv.y / 0.2, 0.1, 0.9, fw.y / 0.2);
      vec3 blocks = mix(vec3(0.07, 0.09, 0.1), vec3(0.3), grid);
      bool endBlock = seed > 29.5 && seed < 30.5;
      if (!endBlock && h2 > 0.55) {
        // Blue-panelled shopfront.
        vec4 r = vec4(0.5, ${f(H.plinth)}, cw - 0.5, 3.1);
        float g = rpBox(q, r, fw), pane = rpBand((u - 0.5) / 1.3, 0.45, 0.95, fw.x / 1.3);
        alb = mix(alb, vec3(0.5, 0.4, 0.22), rpIn1(uv.y, 3.1, ${f(H.open)}, fw.y));
        alb = mix(alb, mix(vec3(0.05, 0.16, 0.32), vec3(0.16, 0.2, 0.21), pane), g);
        alb = mix(alb, vec3(0.35, 0.3, 0.28), rpBox(vec2(fract((u - 0.5) / 1.3) * 1.3, uv.y), vec4(0.1, 1.3, 0.5, 2.3), fw) * g * step(0.4, h));
        rpEmit = vec3(0.9, 0.95, 1.0) * g * pane * 0.3 * uRpB.x;
      } else if (endBlock || h < 0.6) {
        vec4 r = endBlock ? vec4(id < 0.5 ? cw * 0.4 : 0.0, ${f(H.plinth)}, cw, id > 0.5 ? 3.3 : 2.0) : vec4(cw * 0.15, ${f(H.plinth)}, cw * 0.85, 2.1);
        float g = rpBox(q, r, fw);
        float mull = 1.0 - rpBand(u / 1.6, 0.06, 0.94, fw.x / 1.6);
        alb = mix(alb, mix(blocks, back, mull), g);
        rpEmit = vec3(1.0, 0.85, 0.65) * g * (1.0 - grid) * (1.0 - mull) * 0.12 * uRpB.x;
        if (endBlock && id > 0.5) alb = mix(alb, mix(vec3(0.04), vec3(0.5), rpBand(u / 0.8, 0.1, 0.9, fw.x / 0.8) * rpIn1(uv.y, 2.4, 3.1, fw.y)), rpBox(q, vec4(0.6, 2.2, 3.2, 3.3), fw));
      } else {
        alb = mix(alb, vec3(0.22, 0.23, 0.24), rpBox(q, vec4(cw * 0.4, 0.3, cw * 0.4 + 1.1, 2.5), fw));
      }
      wash = 0.45 * (0.4 + 0.6 * smoothstep(0.0, ${f(H.open)}, uv.y));
    }
    rpAO *= mix(1.0, 0.7, smoothstep(1.5, ${f(H.open)}, uv.y));
    rpOpen = 0.6;
    if ((st & 8) != 0) {
      float p = 1.0 - rpBand(uv.x / cw, 0.45 / cw, 1.0 - 0.45 / cw, fw.x / cw);
      alb = mix(alb * 0.6, uv.y < 1.3 ? ${c3(COLOUR.base)} : stone, p); cover *= 1.0 - p; rpEmit *= 1.0 - p; wash *= 1.0 - p;
      rpAO = mix(0.8, 1.0, p); rpSun = mix(0.2, 1.0, p);
    }
  }
  else if (kind == 7) {
    float rows = rpBand(uv.y / 0.35, 0.0, 0.75, fw.y / 0.35), cols = rpBand(uv.x / 0.3, 0.0, 0.7, fw.x / 0.3);
    float v = rpN(vRpP.xz * 0.35);
    alb = ${c3(COLOUR.roof)} * (0.8 + 0.2 * rows) * (0.9 + 0.12 * cols) * (0.85 + 0.25 * v); rough = 0.7;
  }
  else if (kind == 8) alb = vec3(0.3, 0.29, 0.27) * (0.85 + 0.25 * grain);
  else if (kind == 9) {
    float hw = min(W * 0.27, 1.2), y0 = ${f(TW.s0)}, y1 = ${f(TW.s1)} - hw;
    vec2 q = vec2(uv.x - W * 0.5, uv.y);
    float d = max(q.y > y1 ? length(q - vec2(0.0, y1)) - hw : abs(q.x) - hw, y0 - q.y);
    alb = mix(alb, white * 0.8, rpEdge(d - 0.3, px));
    cover = rpEdge(d, px);
    gs = vec2(hw * 2.0, y1 + hw - y0); gq = clamp(vec2(q.x + hw, q.y - y0), vec2(0.0), gs);
    bars = 1.0 - rpBand(gq.x / gs.x * 3.0, 0.06, 0.94, fw.x / gs.x * 3.0) * rpBand(gq.y / 1.2, 0.04, 0.96, fw.y / 1.2);
    bars = max(bars, rpEdge(abs(length(q - vec2(0.0, y1)) - hw * 0.5) - 0.06, px));
    barC = vec3(0.55, 0.53, 0.47);
    tint = vec3(0.55, 1.0, 1.0); gseed = 0.3; lit = 0.06; shine = 1.3;
    rpSun = mix(rpSun, step(abs(q.x + sh.x * 0.25), hw), cover);
    wash = 0.5 + 1.6 * exp(-max(uv.y - 6.2, 0.0) / 5.0) + 1.5 * rpFan(min(uv.x, W - uv.x), uv.y - 6.2, 1.5);
  }
  else if (kind == 10) {
    vec2 q = vec2(uv.x - W * 0.5, uv.y - X);
    alb = mix(red * (0.92 + 0.12 * grain), white * 0.95, rpBox(q, vec4(-1.25, -1.3, 1.25, 1.3), fw));
    float d = length(q) - 1.0;
    alb = mix(alb, frameC * 1.2, rpEdge(d - 0.14, px));
    cover = rpEdge(d, px);
    gs = vec2(2.0); gq = clamp(q + 1.0, vec2(0.0), gs);
    bars = max(max(rpEdge(abs(q.x) - 0.06, px), rpEdge(abs(q.y) - 0.06, px)), rpEdge(abs(length(q) - 0.5) - 0.06, px));
    barC = vec3(0.6, 0.5, 0.3); shine = 0.6; tint = vec3(0.7, 0.9, 1.2);
    lit = 0.05; wash = 0.35 * exp(-max(q.y + 1.9, 0.0) / 2.5);
  }
  else if (kind == 11) {
    float u = (uv.x - 0.5) / max(1.0 - uv.y, 0.02);
    float sw = fw.x * 4.0 / max(1.0 - uv.y, 0.1);
    float seam = (1.0 - rpBand(u * 4.0, 0.06, 0.94, sw)) * (1.0 - smoothstep(0.3, 0.8, sw));
    alb = ${c3(COLOUR.spire)} * (0.9 + 0.16 * rpN(vec2(u * 8.0, uv.y * 3.0))) * (1.0 - 0.2 * seam); rough = 1.0;
    // Weathered copper stays matte and mid-toned in full sun.
    rpSun = 0.45; spec = 0.0; rpLift = 2.5;
    wash = 0.12 * exp(-uv.y * 4.0);
  }
  else if (kind == 12) {
    // Curtain glazing between pale spandrels.
    float fl = (uv.y - ${f(H.band)}) / 4.5;
    float sp = st == 1 ? 0.0 : 1.0 - rpBand(fl, 0.12, 0.97, fw.y / 4.5);
    float edge = st == 1 ? 0.0 : 1.0 - rpIn1(uv.x, 0.5, W - 0.5, fw.x);
    alb = white * 0.95;
    cover = (1.0 - sp) * (1.0 - edge);
    float n = max(1.0, floor(W / 1.3 + 0.5));
    bars = 1.0 - rpBand(uv.x / W * n, 0.04, 0.96, fw.x / W * n) * rpBand(uv.y / 1.5, 0.03, 0.97, fw.y / 1.5);
    barC = vec3(0.55);
    gs = vec2(max(W, 1.0), 4.5); gq = vec2(uv.x, fract(fl) * 4.5);
    gseed = rpH(vec2(floor(uv.x / W * n), floor(fl) + seed));
    tint = vec3(0.8, 1.0, 1.05); lit = st == 1 ? 0.04 : st == 2 ? 0.35 : step(0.6, rpH(vec2(floor(fl), seed))) * 0.55;
  }
  else if (kind == 13) { alb = ${c3(COLOUR.steel)}; rough = 0.5; }
  else if (kind == 14) {
    vec3 c = st == 0 ? ${c3(COLOUR.awning)} : vec3(0.1, 0.14, 0.15);
    alb = c * (0.9 + 0.15 * rpBand(uv.x / 1.2, 0.0, 0.9, fw.x / 1.2)); rough = 0.9;
  }
  else if (kind == 15) {
    alb = gold * (0.6 + 0.45 * rpBand(uv.y / 0.12, 0.0, 0.6, fw.y / 0.12)); rough = 0.5;
    if (st == 1) {
      float slat = rpBand(uv.y / 1.3, 0.06, 0.94, fw.y / 1.3);
      alb *= 0.5 + 0.5 * slat; rpEmit = vec3(1.0, 0.75, 0.4) * slat * 0.12 * uRpB.x;
    }
  }
  else if (kind == 16) { alb = frameC * (0.95 + 0.1 * grain); rough = 0.6; }
  else if (kind == 17) {
    alb = vec3(0.5, 0.49, 0.46); rpOpen = 0.65; wash = 0.35;
    vec2 g = fract(uv / vec2(2.5, 1.6)) - 0.5;
    rpEmit = vec3(1.0, 0.85, 0.65) * rpEdge(length(g) - 0.08, px * 0.5) * uRpB.x;
  }
  else if (kind == 18) { alb = vec3(0.08); rough = 0.5; }
  else if (kind == 19) {
    vec3 bg = st == 0 ? vec3(0.03) : st == 1 ? vec3(0.45, 0.05, 0.04) : st == 2 ? vec3(0.72, 0.7, 0.64) : st == 3 ? vec3(0.04, 0.1, 0.25) : vec3(0.03, 0.12, 0.45);
    vec3 fg = st == 2 ? vec3(0.04) : st == 1 ? vec3(0.85, 0.7, 0.3) : vec3(0.85);
    float ink;
    if (st == 4) {
      vec2 k = vec2(0.52, 2.8), c = vec2(0.24, 0.0) + (uv - vec2(0.0, 0.1)) * k;
      ink = rpText(3.0, c, gx * k, gy * k);
      ink = max(ink, rpEdge(abs(length((uv - vec2(0.5, 0.7)) * vec2(1.36, 1.0)) - 0.13) - 0.03, px));
      ink = max(ink, 1.0 - rpBox(uv, vec4(0.03, 0.04, 0.97, 0.96), fw));
    } else {
      vec2 k = vec2(0.8, 1.25), c = (uv - 0.5) * k + 0.5;
      ink = rpText(4.0 + float(st), c, gx * k, gy * k);
    }
    alb = mix(bg, fg, ink);
    rpEmit = (st == 4 ? alb * 0.25 : st == 2 ? bg * (1.0 - ink) * 0.6 : fg * ink * 1.4 + bg * 0.5) * uRpB.x;
  }
  else if (kind == 20) {
    vec2 g = uv / vec2(1.8, 1.6);
    bars = 1.0 - rpBand(g.x, 0.05, 0.95, fw.x / 1.8) * rpBand(g.y, 0.05, 0.95, fw.y / 1.6);
    bars = max(bars, rpEdge(abs(fract(g.x * 0.25 + g.y * 0.25) - 0.5) - 0.03, px * 0.2));
    barC = ${c3(COLOUR.steel)}; alb = barC; cover = 1.0;
    gs = vec2(8.0, 6.0); gq = mod(uv, gs); gseed = rpH(floor(g)); tint = vec3(0.8, 1.0, 1.05); lit = 0.12;
  }
  else if (kind == 21) {
    float j = 1.0 - rpBand(uv.x / 0.6, 0.03, 0.97, fw.x / 0.6) * rpBand(uv.y / 0.6, 0.03, 0.97, fw.y / 0.6);
    alb = vec3(0.28, 0.24, 0.22) * (1.0 - 0.2 * j) * (0.9 + 0.2 * grain); wash = 0.35; rpOpen = 0.75;
  }
  else if (kind == 22) {
    rpOpen = 0.6; wash = 0.5;
    if (st == 1) {
      vec2 q = vec2(uv.x - X, uv.y);
      alb = vec3(0.11, 0.115, 0.12) * (0.9 + 0.15 * grain);
      alb *= 1.0 - 0.25 * (1.0 - rpBand(q.x / 1.2, 0.01, 0.99, fw.x / 1.2));
      vec2 ts = vec2(6.4, 0.8), c = (q - vec2(W * 0.5, 2.95)) / ts + 0.5;
      float board = rpBox(q, vec4(0.3, 2.5, W - 0.3, 3.4), fw);
      float ink = rpText(2.0, c, gx / ts, gy / ts);
      alb = mix(alb, vec3(0.03, 0.05, 0.12), board);
      alb = mix(alb, vec3(0.8), ink);
      float slot = rpBox(q, vec4(W * 0.45, 1.2, W - 0.4, 2.0), fw);
      alb = mix(alb, vec3(0.015), slot);
      rpEmit = vec3(0.9, 0.95, 1.0) * ink * uRpB.x * 0.8;
      wash = 1.2;
    } else if (st == 2) {
      alb = vec3(0.11, 0.115, 0.12);
      float grid = 1.0 - rpBand(uv.x / 0.2, 0.1, 0.9, fw.x / 0.2) * rpBand(uv.y / 0.2, 0.1, 0.9, fw.y / 0.2);
      float g = rpBox(uv, vec4(0.4, 0.6, W - 0.4, 2.4), fw);
      alb = mix(alb, mix(vec3(0.06, 0.08, 0.09), vec3(0.25), grid), g);
      rpEmit = vec3(1.0, 0.85, 0.65) * g * (1.0 - grid) * 0.15 * uRpB.x;
    } else {
      alb = vec3(0.3, 0.28, 0.26);
      // Dark mouth of the ramp.
      float mouth = rpBox(uv, vec4(0.5, -1.0, 4.1, 2.9), fw);
      alb = mix(alb, vec3(0.025) + 0.2 * rpBand(uv.x / 1.2, 0.3, 0.7, fw.x / 1.2) * rpIn1(uv.y, 2.5, 2.6, fw.y), mouth);
      alb = mix(alb, vec3(0.6, 0.45, 0.05), rpBox(uv, vec4(0.5, 2.9, 4.1, 3.15), fw) * rpBand((uv.x + uv.y) / 0.5, 0.0, 0.5, fw.x / 0.5));
      rpEmit = vec3(1.0, 0.9, 0.75) * mouth * rpBand(uv.x / 1.2, 0.3, 0.7, fw.x / 1.2) * rpIn1(uv.y, 2.5, 2.6, fw.y) * uRpB.x;
      wash *= 1.0 - mouth;
      alb = mix(alb, vec3(0.11, 0.115, 0.12), rpIn1(uv.x, 4.3, 8.8, fw.x));
      // Timber door and glazing at the end of the passage.
      float door = rpBox(uv, vec4(9.1, 0.0, 10.3, 2.6), fw);
      alb = mix(alb, vec3(0.3, 0.12, 0.05) * (0.8 + 0.3 * rpBand(uv.x / 0.15, 0.1, 0.9, fw.x / 0.15)), door);
      vec4 r = vec4(10.5, 0.2, max(W - 0.4, 10.8), 3.2);
      cover = rpBox(uv, r, fw); gs = r.zw - r.xy; gq = clamp(uv - r.xy, vec2(0.0), gs);
      barC = vec3(0.1); lit = 0.8; gseed = 0.2;
    }
  }
  else if (kind == 23) {
    // Flat flank walls carrying grey cladding panels.
    alb *= 1.0 - 0.1 * streak;
    float panel = 0.0, seam = 0.0;
    if (st == 0) {
      float cw = (W - 2.4) / 2.0, x = uv.x - 1.1, col = clamp(floor(x / cw), 0.0, 1.0);
      vec2 q = vec2(x - col * cw, uv.y);
      float y = (uv.y - 5.8) / 4.3, rowi = clamp(floor(y), 0.0, 2.0);
      vec4 r = vec4(0.45, 5.8 + rowi * 4.3, cw - 0.45, 5.8 + rowi * 4.3 + 3.6);
      if (uv.y > 18.4) r = col < 0.5 ? vec4(0.9, 19.0, cw - 0.9, 20.9) : vec4(1.0, 19.1, cw - 1.0, 20.7);
      panel = rpBox(q, r, fw);
      seam = 1.0 - rpBand((q.x - r.x) / ((r.z - r.x) / 3.0), 0.02, 0.98, fw.x * 3.0 / (r.z - r.x));
      rpSun *= 1.0 - 0.6 * rpBox(q + sh * 0.1, r, fw) * (1.0 - panel);
      if (uv.y > 18.4 && col > 0.5) {
        cover = panel; panel = 0.0; gs = r.zw - r.xy; gq = clamp(q - r.xy, vec2(0.0), gs);
        bars = 1.0 - rpBand(gq.x / gs.x * 2.0, 0.05, 0.95, fw.x / gs.x * 2.0);
      }
      wash = 0.8 * rpFan(min(uv.x, abs(W - uv.x)), uv.y - ${f(H.band)}, 3.0);
    } else {
      float n = max(1.0, floor(W / 3.6)), cw = W / n;
      vec2 q = vec2(uv.x / cw, (uv.y - 5.8) / 4.3);
      panel = rpBand(q.x, 0.15, 0.85, fw.x / cw) * rpBand(q.y, 0.0, 0.82, fw.y / 4.3) * rpIn1(uv.y, 5.8, 18.7, fw.y);
      seam = 1.0 - rpBand(q.x * 4.0, 0.03, 0.97, fw.x / cw * 4.0);
    }
    alb = mix(alb, vec3(0.2, 0.21, 0.22) * (0.92 + 0.12 * grain) * (1.0 - 0.3 * seam), panel);
  }
  else if (kind == 24) {
    float ink = rpText(1.0, uv, gx, gy);
    if (ink < (st == 1 ? 0.3 : 0.4)) discard;
    alb = st == 1 ? vec3(0.62, 0.5, 0.48) : vec3(0.45, 0.08, 0.07);
    rpEmit = vec3(1.0, 0.03, 0.02) * 1.6 * uRpB.x;
  }
  else if (kind == 25) {
    alb = vec3(0.07, 0.07, 0.072) * (0.8 + 0.4 * rpN(uv * 3.0)); rough = 0.9; rpOpen = 0.7; wash = 0.5;
    if (N.y > 0.5) alb = mix(alb, vec3(0.6, 0.45, 0.05), rpIn1(uv.x, 2.0, 2.15, fw.x) * rpBand(uv.y / 2.0, 0.0, 0.6, fw.y / 2.0));
  }
  else if (kind == 26) {
    if (st == 0) alb = mix(vec3(0.05), vec3(0.6, 0.42, 0.04), rpBand(uv.x / 1.0, 0.0, 0.5, fw.x));
    else if (st == 1) {
      alb = vec3(0.08);
      float bulb = rpBand(uv.x / 0.4, 0.35, 0.65, fw.x / 0.4) * rpIn1(uv.y, ${f(H.open - 0.22)}, ${f(H.open - 0.1)}, fw.y);
      alb = mix(alb, vec3(0.6, 0.55, 0.45), bulb);
      rpEmit = vec3(1.0, 0.8, 0.5) * bulb * 2.5 * uRpB.x;
    } else if (st == 2) alb = vec3(0.03, 0.12, 0.45);
    else if (st == 4) {
      alb = mix(vec3(0.75, 0.55, 0.58), vec3(0.4, 0.08, 0.12), rpBand(uv.y / 0.22, 0.3, 0.6, fw.y / 0.22) * rpIn1(uv.y, 2.65, 3.25, fw.y) * rpBand(uv.x / 0.5, 0.1, 0.8, fw.x / 0.5));
      rpEmit = alb * 0.3 * uRpB.x;
    }
    else {
      float k = floor((uv.y - 2.7) / 0.2);
      alb = k < 0.5 ? vec3(0.6, 0.1, 0.05) : k < 1.5 ? vec3(0.8) : vec3(0.1, 0.4, 0.15);
      rpEmit = alb * uRpB.x;
    }
  }
  else if (kind == 27) {
    float rib = 1.0 - rpBand(uv.x / 1.3, 0.04, 0.96, fw.x / 1.3);
    alb = mix(vec3(0.12, 0.16, 0.17), vec3(0.2), rib); rough = 0.3;
  }

  if (cover > 0.0) {
    float blur = smoothstep(0.08, 0.5, px);
    vec2 qn = gq / gs;
    vec3 room = mix(rpRoom(gq, gs, rd, gseed), vec3(0.5), blur);
    float bl = step(1.0 - blind, qn.y) * step(0.01, blind);
    room = mix(room, vec3(0.8), bl);
    vec2 tilt = (vec2(gseed, fract(gseed * 7.3)) - 0.5) * 0.04;
    vec3 R = reflect(-V, normalize(N + T * tilt.x + vec3(0.0, tilt.y, 0.0)));
    float fres = 0.2 + 0.6 * pow(1.0 - max(dot(V, N), 0.0), 5.0);
    float g = cover * (1.0 - bars);
    rpRefl = rpEnv(R, floor(seed), hgt) * fres * shine * tint * uRpA.z * g * (1.0 - 0.6 * bl);
    rpIn = room * g;
    alb = mix(alb, barC, cover * bars);
    alb = mix(alb, ${c3(COLOUR.glass)} * 0.3 + bl * vec3(0.42, 0.41, 0.38), g);
    vec3 lamp = mix(vec3(1.0, 0.8, 0.58), vec3(0.95, 0.95, 0.92), step(0.7, fract(gseed * 3.7)));
    rpEmit += (lamp * lit * uRpB.x * mix(room, vec3(0.7), bl) + vec3(0.012, 0.013, 0.016)) * g;
    rpGlass = g * (1.0 - 0.5 * bl); wash *= 1.0 - g;
  }
  rpSpec = spec;
  rpAO = mix(1.0, rpAO, uRpB.w);
  rpWash = vec3(1.0, 0.82, 0.58) * wash * uRpB.z;
  diffuseColor.rgb = alb;
  roughnessFactor = rough;
#ifdef SR_LIT
  srAO = rpAO; srSkyVis = rpOpen; srPuddleMask = 0.0; srWetMask = 0.5;
#endif
}
`;

const LIGHT = /* glsl */ `
{
#ifdef SR_LIT
  float on = smoothstep(0.15, 0.6, srNight);
  vec3 sunC = srLightColor * srLightIntensity * 0.318;
  float ex = 1.0 / max(srExposure, 1.0);
  float up = max(srLightDir.y, 0.0);
#else
  float on = 0.0, ex = 1.0, up = 0.7; vec3 sunC = vec3(1.0);
  reflectedLight.indirectDiffuse *= rpAO * rpOpen;
#endif
  reflectedLight.directDiffuse *= rpSun;
  reflectedLight.directSpecular *= rpSun * rpSpec * (1.0 - rpGlass);
  reflectedLight.indirectSpecular *= rpSpec * (1.0 - rpGlass);
  vec3 Nw = normalize(vRpN);
  vec3 amb = irradiance * RECIPROCAL_PI;
  // Daylight thrown back by the road and the paving.
  float side = clamp(0.6 - Nw.y * 0.6, 0.0, 1.0);
  reflectedLight.indirectDiffuse += material.diffuseContribution * sunC * up * uRpA.w * side * (1.0 - on) * rpAO * vec3(0.97, 0.98, 1.0);
  reflectedLight.indirectDiffuse += material.diffuseContribution * sunC * up * rpLift * uRpA.w * (1.0 - on);
  if (rpGlass > 0.0) {
    reflectedLight.indirectSpecular += rpRefl * mix(0.6, 1.0, rpAO) * (1.0 - 0.8 * on);
    reflectedLight.indirectDiffuse += rpIn * min(amb, vec3(2.0)) * (0.1 + 0.5 * rpIn2 * vec3(1.0, 0.85, 0.65)) * (1.0 - on);
  }
  if (on > 0.0) {
    float h = vRpP.y - uRpG;
    vec3 fill = vec3(1.0, 0.95, 0.9) * uRpB.y * (0.8 + 0.5 * exp(-max(h, 0.0) / 10.0)) * (Nw.y > 0.5 ? 0.5 : 1.0);
    vec3 e = (material.diffuseContribution * (fill * rpAO + rpWash)) + rpEmit;
    float pk = max(e.r, max(e.g, e.b));
    e *= pk > 1.0 ? (1.0 + (pk - 1.0) / (1.0 + (pk - 1.0) * 1.2)) / pk : 1.0;
    totalEmissiveRadiance += e * ex * on;
  }
}
`;

/** Lettering sheet, eight rows: the name in Chinese and English, the ramp sign, the car-park board and four shop boards. */
function lettering() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024); x.fillStyle = '#fff'; x.strokeStyle = '#fff';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const serif = '"Songti TC", "Noto Serif CJK TC", "PMingLiU", serif', sans = '"Helvetica Neue", Arial, sans-serif';
  const line = (row: number, s: string, font: string, max = 960) => { x.font = font; x.fillText(s, 512, row * 128 + 68, max); };
  x.font = `700 112px ${serif}`;
  [...'河濱坊'].forEach((ch, i) => x.fillText(ch, 512 + (i - 1) * 150, 68));
  line(1, 'RIVERSIDE POINT', '700 118px Georgia, "Times New Roman", serif', 1000);
  line(2, 'IN', `700 110px ${sans}`);
  x.lineWidth = 16;
  for (const ax of [330, 694]) { x.beginPath(); x.moveTo(ax, 370); x.lineTo(ax, 278); x.moveTo(ax - 34, 314); x.lineTo(ax, 278); x.lineTo(ax + 34, 314); x.stroke(); }
  line(3, 'CARPARK', `700 110px ${sans}`, 480);
  ['KOPI HOUSE', 'RIVER GRILL', 'NOODLE BAR', 'TEA ROOM'].forEach((s, i) => line(4 + i, s, `700 100px ${sans}`, 760));
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}

export function facadeMaterial(look: Look, ground: number) {
  const text = lettering();
  const u = { tRpText: { value: text }, uRpG: { value: ground }, uRpA: { value: new THREE.Vector4() }, uRpB: { value: new THREE.Vector4() } };
  const set = (l: Look) => { u.uRpA.value.set(l.white, l.red, l.glass, l.fill); u.uRpB.value.set(l.room, l.wall, l.wash, l.ao); };
  set(look);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  m.name = 'sky-riverside-1';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '' };
  extendMaterial(m, {
    id: 'sky-riverside-1', uniforms: u,
    apply(s) {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aUv; attribute vec4 aK; varying vec4 vRpUv; varying vec4 vRpK; varying vec3 vRpP; varying vec3 vRpN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRpUv = aUv; vRpK = aK; vRpP = (modelMatrix * vec4(transformed, 1.0)).xyz; vRpN = normalize(mat3(modelMatrix) * objectNormal);');
      let fs = inject(s.fragmentShader, 'lights_pars_begin', PARS);
      fs = inject(fs, 'emissivemap_fragment', SURF);
      fs = inject(fs, 'lights_fragment_end', LIGHT);
      s.fragmentShader = fs;
    },
  });
  return { material: m, set, dispose() { m.dispose(); text.dispose(); } };
}
