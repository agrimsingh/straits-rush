import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import { BAND, BAY, CROWN, FLOOR, PLANT, SCREEN, TEX_H, TEX_W } from './plan';

const f = (n: number) => n.toFixed(4);

/** Live controls, so the look can be fitted against race views. */
const CONTROLS = {
  /** band gain, glass reflectance, interior gain, blind gain */
  day: [1.4, 0.45, 1, 1],
  /** window gain, storey line gain, crown gain, body kept at night */
  night: [2.3, 1.2, 1, 0.3],
  /** line width in storeys, aluminium sheen, warmth, neighbour reflection */
  shape: [0.16, 1.7, 0.55, 0.6],
  /** blue share of the storey lines, lit threshold, end face darkening, wing darkening */
  mode: [0, 0.1, 0.2, 0.4],
  /** band share, filter width, recess shade, glass tint */
  form: [0.34, 0.75, 0.5, 1],
  /** body glow, emission ceiling, lit ribbon height, sky gain */
  glow: [0.04, 4, 0.4, 1.1],
  /** crown frame gain, crown glass gain, screen sky gain, gradient over the curve */
  top: [0.8, 1.2, 1.1, 0.5],
  /** unlit ribbon height, roof edge light, far lift, sun on interior */
  /** by day: band thinning, band dimming, glass deepening, share of the refit */
  tone: [0.3, 0.28, 0.25, 1],
  far: [0.18, 0.15, 0.4, 0.3],
} satisfies Record<string, [number, number, number, number]>;

export type Look = Record<keyof typeof CONTROLS, THREE.Vector4>;
const KEYS = Object.keys(CONTROLS) as (keyof Look)[];
const uname = (k: string) => 'o' + k[0]!.toUpperCase() + k.slice(1);

export const defaultLook = (): Look => Object.fromEntries(KEYS.map((k) => [k, new THREE.Vector4(...CONTROLS[k])])) as Look;

const VERT_PARS = 'attribute vec4 oFac; attribute vec3 oAux; varying vec4 vFac; varying vec3 vAux;';
const VERT_MAIN = 'vFac = oFac; vAux = oAux;';

const PARS = /* glsl */ `
uniform sampler2D oCells;
uniform vec4 ${KEYS.map(uname).join(', ')};
varying vec4 vFac; varying vec3 vAux;
const float OF = ${f(FLOOR)}, OB = ${f(BAY)}, OBAND = ${f(BAND)};
const vec2 OTEX = vec2(${f(TEX_W)}, ${f(TEX_H)});
// Colours measured on the facade, in linear light.
const vec3 ALU = vec3(0.62, 0.70, 0.74);
const vec3 GLASS = vec3(0.55, 0.88, 0.98);
const vec3 BLIND = vec3(0.30, 0.46, 0.49);
const vec3 ROOM = vec3(0.04, 0.08, 0.10);

float oH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float oLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float oN(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(oH(i), oH(i + vec2(1, 0)), u.x), mix(oH(i + vec2(0, 1)), oH(i + 1.0), u.x), u.y); }
// Coverage of [a, b] in each unit period, box filtered over w.
float oBand(float x, float a, float b, float w) {
  w = clamp(w, 1e-3, 1.0);
  float c = (a + b) * 0.5, h = (b - a) * 0.5, d = abs(fract(x - c + 0.5) - 0.5);
  return mix(clamp((min(d + w * 0.5, h) - max(d - w * 0.5, -h)) / w, 0.0, 1.0), b - a, smoothstep(0.5, 1.0, w));
}

vec3 oAlb = vec3(0.5); float oRough = 0.6, oMetal = 0.0, oGlass = 0.0, oAO = 1.0, oSun = 1.0;
vec3 oInside = vec3(0.0), oEmit = vec3(0.0), oF0 = vec3(0.3);
vec2 oTilt = vec2(0.0);

// Open-plan office behind the glass: returns the light reaching the pane and the albedo seen.
vec2 oRoom(vec2 g, vec3 rd, float seed) {
  const vec3 S = vec3(9.6, OF, 11.0);
  float y = (g.y - OBAND * 0.6) * OF;
  vec3 o = vec3(fract(g.x * OB / S.x) * S.x, clamp(y, 0.05, 3.0), 0.0);
  float H = 3.0;
  vec3 r = vec3(abs(rd.x) < 1e-3 ? 1e-3 : rd.x, abs(rd.y) < 1e-3 ? 1e-3 : rd.y, max(rd.z, 0.05));
  vec3 t3 = vec3(((r.x > 0.0 ? S.x : 0.0) - o.x) / r.x, ((r.y > 0.0 ? H : 0.0) - o.y) / r.y, S.z / r.z);
  float t = min(min(t3.x, t3.y), t3.z);
  vec3 p = o + r * t;
  float fade = exp(-p.z * 0.09);
  // Desks and partitions on a plane a few metres in.
  float tm = 3.5 / r.z; vec3 m = o + r * tm;
  float desk = step(m.y, 0.85 + 0.5 * step(0.6, oH(vec2(floor(m.x / 1.6), seed)))) * step(tm, t);
  float alb, lamp;
  if (t == t3.y && r.y > 0.0) {
    vec2 q = fract(p.xz / vec2(2.4, 2.7));
    float panel = step(0.3, q.x) * step(q.x, 0.8) * step(0.35, q.y) * step(q.y, 0.65);
    alb = 0.9; lamp = 0.75 + 1.6 * panel;
  } else if (t == t3.y) { alb = 0.3; lamp = 0.45; }
  else if (t == t3.x) { alb = 0.7; lamp = 0.55 + 0.4 * p.y / H; }
  else { alb = 0.55 + 0.3 * step(0.5, oH(vec2(floor(p.x / 3.0), seed))); lamp = 0.5 + 0.5 * p.y / H; }
  alb = mix(alb, 0.25, desk); lamp = mix(lamp * mix(0.55, 1.0, fade), 0.22, desk);
  return vec2(alb * fade, lamp);
}
`;

const MAIN = /* glsl */ `
{
  vec3 P = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  vec3 N = normalize(transpose(mat3(viewMatrix)) * vNormal);
  vec3 V = normalize(P - cameraPosition);
  vec3 T = abs(N.y) > 0.95 ? vec3(1, 0, 0) : normalize(vec3(N.z, 0.0, -N.x));
  vec3 rd = vec3(dot(V, T), V.y, -dot(V, N));
  int kind = int(vFac.w + 0.5);
  vec2 g = vec2(vFac.x / OB, vFac.y / OF);
  vec2 gw = max(fwidth(g), vec2(1e-4));
  float far = smoothstep(0.12, 0.4, gw.y), farX = smoothstep(0.2, 0.7, gw.x);
  // Read along the storey so distant bays merge sideways while storeys stay apart.
  vec4 cell = textureGrad(oCells, vec2(g.x, floor(g.y) + 0.5) / OTEX, vec2(gw.x * 1.5, 0.0) / OTEX, vec2(0.0, min(gw.y, 0.6) * step(0.45, gw.y) + 1e-3) / OTEX);
  float night = smoothstep(0.25, 0.75, srNight);
  vec3 warmC = mix(vec3(0.88, 1.0, 1.1), vec3(1.25, 0.9, 0.52), clamp(oShape.z + (cell.b - 0.5) * 0.9, 0.0, 1.0));
  // Blue accent lines, when used, mark every fourth storey.
  float blue = oMode.x * (1.0 - step(0.5, mod(floor(g.y), 4.0)));
  vec3 lineC = mix(mix(vec3(0.96, 0.99, 1.03), vec3(1.1, 0.98, 0.82), oShape.z), vec3(0.5, 0.68, 1.4), blue);
  float fl = floor(g.y), fy = fract(g.y);
  float below = vFac.z;
  float wear = oN(vec2(vFac.x * 0.08, vFac.y * 0.03)) * 0.6 + oN(vec2(vFac.x * 0.7, vFac.y * 0.12)) * 0.4;
  // Daytime refit: finer, greyer spandrels over deeper glass. It fades out with nightfall.
  float dy = (1.0 - night) * oTone.w;
  vec3 alu = ALU * oDay.x * (0.95 + 0.08 * wear) * (1.0 - oTone.y * dy);
  float lw = oShape.x;
  // A slightly narrow filter keeps storeys apart at race distance.
  float fw = gw.y * oForm.y;
  float strip = cell.a;
  float line = oBand(g.y, 0.32 - lw * 0.5, 0.32 + lw * 0.5, fw) * strip;
  oAO = vAux.x;

  if (kind == 0) {
    bool plant = fl >= ${f(PLANT)} && fl < ${f(PLANT + 2)};
    float crown = step(${f(CROWN)}, fl);
    float screen = step(below, ${f(SCREEN * FLOOR * 0.85)});
    float endF = 1.0 - step(0.5, abs(vAux.z - 1.0)), wingF = step(1.5, vAux.z);
    float b0 = mix(oForm.x - 0.06 * endF + 0.05 * wingF, oForm.x * 0.6, max(crown, screen));
    // Flush gridded glazing in the storeys under the sloping roof.
    float cg = 0.7 * dy * (1.0 - wingF) * step((below + (1.0 - fy) * OF) / OF, 7.0 + 2.0 * endF);
    // Short return where the wing steps out from the back wall.
    float ret = wingF * step(150.0, g.x) * step(g.x, 161.0) * dy;
    float b1 = b0 * (1.0 - oTone.x * dy) * (1.0 - 0.55 * cg) * (1.0 - 0.12 * ret);
    float band = oBand(g.y, b0 - b1, b0, fw * (1.0 + 0.35 * dy));
    float grid = max(crown, screen);
    float heavy = max(endF, grid) * (1.0 - 0.8 * dy);
    float mw = mix(0.035, 0.07, heavy) * (1.0 + 0.4 * dy);
    float mull = oBand(g.x, -mw, mw, gw.x);
    // Heavier posts every third bay on the ends and in the crown.
    mull = max(mull, oBand(g.x / 3.0, -0.08, 0.08, gw.x / 3.0) * heavy);
    mull = max(mull, oBand(g.x / 2.0, -0.06, 0.06, gw.x / 2.0) * cg);
    float vis = clamp((fy - b0) / (1.0 - b0), 0.0, 1.0);
    // Recess under the projecting band.
    float depth = mix(0.5, 0.08, crown);
    float shift = clamp(rd.y / max(rd.z, 0.15), -1.5, 1.5) * depth / (OF * (1.0 - b0));
    float under = (1.0 - smoothstep(0.0, 0.35 + max(shift, 0.0), 1.0 - vis)) * (1.0 - crown * 0.7);
    under = mix(under, 0.25 * (1.0 - crown * 0.7), smoothstep(0.3, 0.7, gw.y));
    float soffit = oBand(g.y, b0 - b1, dy > 0.0 ? b0 - b1 * 0.6 : 0.14, gw.y) * (1.0 - crown);

    vec2 room = mix(vec2(0.35 + 0.4 * vis, 0.6 + 0.6 * vis), vec2(0.55, 0.9), smoothstep(0.3, 0.7, gw.y));
    if (far < 1.0) room = mix(oRoom(vec2(g.x, fy), rd, fl * 7.0 + floor(g.x / 6.0)), room, far);
    float drop = mix(cell.g, 0.45, 0.4 * dy), bw = 0.03 + gw.y * 0.8;
    float blind = mix(smoothstep(1.0 - drop - bw, 1.0 - drop + bw, vis), drop, smoothstep(0.2, 0.5, gw.y));
    float jit = farX < 1.0 ? (oH(floor(g)) - 0.5) * (1.0 - farX) * (1.0 - 0.5 * dy) : 0.0;
    vec3 inside = mix(ROOM * (0.4 + 1.6 * room.x), BLIND * oDay.w * (1.0 - 0.2 * dy) * (1.0 + 0.2 * jit), blind);
    float lit = max(cell.r - oMode.y, 0.0) / (1.0 - oMode.y);
    float lamp = lit * mix(room.y, 0.6, blind * 0.4) * (1.0 + 0.3 * jit);
    vec3 emit = warmC * lamp * oNight.x;
    vec3 tint = mix(vec3(oLum(GLASS)), GLASS, oForm.w) * mix(vec3(1.0), vec3(1.06, 0.96, 0.95), dy) * (1.0 - oTone.z * dy);
    float dim = (1.0 - oMode.w * wingF) * (1.0 - oMode.z * endF);
    vec3 f0 = tint * oDay.y * (1.0 + 0.2 * jit) * dim * mix(1.0, oTop.y, crown);
    inside *= dim;

    if (plant) {
      float slat = oBand(g.y * 9.0, 0.0, 0.5, gw.y * 9.0);
      inside = vec3(0.0); emit = vec3(0.0); f0 = vec3(0.04);
      oAlb = alu * vec3(0.9, 0.97, 1.0) * mix(0.3, 0.5, slat) * (0.75 + 0.25 * vis);
      oAlb *= 1.0 - 0.05 * dy;
    }
    if (screen > 0.5) {
      // Clear screen in front of the roof plant: sky and the far frame show through.
      float back = oBand((g.y + rd.y / max(rd.z, 0.2) * 4.0), 0.0, 0.18, gw.y * 1.5 + 0.05);
      float post = oBand((g.x + rd.x / max(rd.z, 0.2) * 10.0) / 3.0, 0.0, 0.15, gw.x * 0.4 + 0.03);
      float core = smoothstep(1.0, ${f(FLOOR * 1.6)}, below);
      inside = mix(vec3(0.9, 1.05, 1.15) * oTop.z, vec3(0.2, 0.28, 0.32) * oTop.y, max(core * 0.85, max(back, post) * 0.7)) * dim;
      lit = 0.25 * core; emit = warmC * lit * 0.5 * oNight.z;
      f0 = tint * oDay.y * oTop.y * dim;
    }
    float glass = (1.0 - band) * (1.0 - mull * 0.8);
    float frame = mix(1.0, oTop.x, grid) * (1.0 - 0.8 * oMode.z * endF) * (1.0 - 0.4 * oMode.w * wingF) * (1.0 - 0.3 * ret);
    vec3 face = alu * mix(1.0, 0.6, dy > 0.0 ? min(soffit / max(band, 1e-3), 1.0) : soffit / max(band, 1e-3)) * frame;
    oAlb = plant ? mix(oAlb, face, band) : mix(alu * 0.7 * frame, face, band / max(1.0 - glass, 1e-3));
    oGlass = plant ? 0.0 : glass;
    oRough = mix(0.5, 0.1, oGlass); oMetal = mix(0.1, 0.0, oGlass);
    float rc = oForm.z * (1.0 - 0.4 * dy) * (1.0 - 0.7 * cg);
    oInside = inside * oDay.z * (1.0 - rc * under);
    oF0 = f0 * (1.0 - rc * 0.9 * under);
    oTilt = vec2(jit, (fract(jit * 7.31) - 0.5) * (1.0 - farX)) * 0.02;
    oTilt.y += (oN(vec2(vFac.x * 0.05, vFac.y * 0.08)) - 0.5) * 0.03 * (1.0 - 0.5 * dy);
    oAO *= 1.0 - 0.3 * under * glass * (1.0 - 0.4 * dy);
    // Shadow the band throws on the glass.
    float sl = dot(srLightDir, N);
    float sh = clamp(srLightDir.y / max(sl, 0.15), 0.0, 3.0) * depth / (OF * (1.0 - b0));
    oSun = 1.0 - glass * mix(step(1.0 - sh, vis), min(sh, 1.0), max(far, 0.35 * dy)) * 0.85 * (1.0 - 0.6 * dy) * (1.0 - 0.7 * cg);
    if (vAux.y > 0.5) { oAlb = mix(oAlb, alu * 0.5, band); oEmit = emit * glass; }
    // Far off, the storey line and the lamps above it read as one ribbon, which keeps a dark gap per storey.
    float merge = smoothstep(0.1, 0.22, gw.y);
    float on = smoothstep(0.0, 0.4, lit);
    float rh = mix(oFar.x, oGlow.z, on);
    float ribbon = oBand(g.y, 0.5 - rh * 0.5, 0.5 + rh * 0.5, fw);
    float facing = mix(0.55, 1.0, smoothstep(0.1, 0.8, rd.z));
    vec3 lc = lineC * oNight.y * mix(1.0, oNight.z, crown) * facing * (1.0 + blue);
    vec3 distant = (warmC * lit * oNight.x * mix(1.0, oNight.z, screen) + lc * strip) * ribbon;
    // Lift far ribbons a little so the filtered storeys keep their presence.
    distant *= 1.0 + oFar.z * smoothstep(0.25, 0.45, gw.y);
    if (vAux.y < 0.5) oEmit = mix(emit * glass + lc * line, distant, merge);
    // City glow on the bands keeps the body of the tower readable between lit storeys.
    oEmit += vec3(0.85, 0.95, 1.1) * oGlow.x * (0.5 + 1.0 * band + 0.5 * under * glass);
    oEmit += lineC * oFar.y * (1.0 - smoothstep(0.4, 0.8 + gw.y * OF, below));
  } else if (kind == 1) {
    float fr = max(oBand(g.y, 0.0, 0.2, gw.y), oBand(g.x, -0.05, 0.05, gw.x));
    oAlb = alu * oTop.x; oGlass = 1.0 - fr; oRough = 0.3; oF0 = GLASS * oDay.y * 0.8;
    oInside = vec3(0.2, 0.24, 0.27) * oDay.z;
    oEmit = lineC * (oBand(g.y, 0.15 - lw * 0.5, 0.15 + lw * 0.5, fw) * 0.5 + 0.03) * oNight.y * oNight.z;
  } else if (kind == 2) {
    float j = oBand(g.x, -0.02, 0.02, gw.x);
    oAlb = alu * (1.0 - 0.3 * j); oRough = 0.4; oMetal = 0.25;
    oEmit = lineC * line * oNight.y;
  } else if (kind == 3) {
    oAlb = alu * 0.6; oRough = 0.5; oAO *= 0.7;
    oEmit = vFac.y < 0.5 ? warmC * 0.25 : lineC * oNight.y * 0.1 * cell.a;
  } else if (kind == 9) {
    oAlb = alu * (below < 2.0 ? oTop.x : 1.05); oRough = 0.35; oMetal = 0.3;
    oEmit = lineC * (below < 2.0 ? oFar.y : oNight.y * 0.15 * cell.a);
  } else if (kind == 4) {
    oAlb = vec3(0.22, 0.23, 0.23) * (0.8 + 0.4 * oN(P.xz * 0.3)); oRough = 0.85;
  } else if (kind == 8) {
    oAlb = vec3(0.3, 0.32, 0.33) * mix(0.6, 1.0, oBand(P.y * 2.0, 0.0, 0.6, fwidth(P.y) * 2.0)); oRough = 0.6;
    oEmit = lineC * 0.04 * oNight.z;
  } else if (kind == 6) {
    oAlb = vec3(0.5, 0.55, 0.56) * (1.0 - 0.5 * dy); oRough = 0.45 + 0.2 * dy; oMetal = 0.3 * (1.0 - 0.5 * dy);
    if (vFac.y > 0.5) oEmit = lineC * oNight.y * 0.7 * oBand(g.y, 0.5 - oFar.x * 0.5, 0.5 + oFar.x * 0.5, fw);
  } else if (kind == 5) {
    float mull = oBand(g.x * 0.5, -0.03, 0.03, gw.x * 0.5);
    oAlb = vec3(0.2); oGlass = 1.0 - mull; oRough = 0.1; oF0 = GLASS * 0.12;
    oInside = vec3(0.08, 0.09, 0.09); oAO *= 0.6;
    oEmit = vec3(1.1, 0.9, 0.65) * 0.7 * oGlass * smoothstep(-13.0, -4.0, vFac.y);
  } else {
    float w = oBand(g.y, 0.3, 0.85, gw.y) * oBand(g.x * 0.5, 0.05, 0.95, gw.x * 0.5);
    oAlb = vec3(0.16, 0.17, 0.18); oGlass = w; oRough = mix(0.6, 0.1, w); oF0 = GLASS * 0.15;
    oInside = vec3(0.04, 0.05, 0.05);
    oEmit = warmC * 0.35 * w * step(0.4, oH(floor(vec2(g.x / 6.0, g.y))));
  }
  oEmit *= night;
  // Soft ceiling on emission so the storey lines stay crisp under bloom.
  oEmit = oEmit / (1.0 + oLum(oEmit) / oGlow.y);
  diffuseColor.rgb = oAlb * (1.0 - oGlass);
  roughnessFactor = oRough; metalnessFactor = oMetal;
}
`;

const PHYS = /* glsl */ `
material.specularColor *= 1.0 - oGlass;
material.specularColorBlended *= 1.0 - oGlass;
material.specularF90 *= 1.0 - oGlass;
material.diffuseContribution += vec3(0.02) * oGlass;
srAO = oAO;
`;

const LIGHT = /* glsl */ `
{
  vec3 P = srWorld, N = normalize(srWorldN), V = normalize(cameraPosition - P);
  vec3 T = abs(N.y) > 0.95 ? vec3(1, 0, 0) : normalize(vec3(N.z, 0.0, -N.x));
  float night = smoothstep(0.25, 0.75, srNight);
  float ex = 1.0 / max(srExposure, 1.0);
  vec3 idc = 1.0 / max(material.diffuseContribution, vec3(1e-3));
  vec3 E = reflectedLight.directDiffuse * idc;
  vec3 amb = reflectedLight.indirectDiffuse * idc;
  float dy = (1.0 - night) * oTone.w;
  reflectedLight.directDiffuse = max(reflectedLight.directDiffuse - E * 0.02 * oGlass, 0.0) * oSun * (1.0 - 0.4 * dy);
  reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse - amb * 0.02 * oGlass, 0.0);
  // Anodised aluminium picks up a broad sheen of sky even in shade.
  reflectedLight.indirectDiffuse += material.diffuseContribution * (amb * 0.35 + srLightColor * srLightIntensity * 0.318 * 0.06) * oShape.y * (1.0 - 0.3 * dy) * (1.0 - night);
  vec3 dsp = reflectedLight.directSpecular * oSun;
  reflectedLight.directSpecular = dsp / (1.0 + max(dsp.r, max(dsp.g, dsp.b)) * 0.5);
  if (oGlass > 0.0) {
    vec3 R = reflect(-V, normalize(N + T * oTilt.x + vec3(0.0, oTilt.y, 0.0)));
    vec3 Rs = normalize(vec3(R.x, max(R.y, 0.0) * 0.9 + 0.12, R.z));
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
    vec3 sky = textureLod(envMap, envMapRotation * Rs, roughnessToMip(0.08)).rgb * envMapIntensity;
#else
    vec3 sky = mix(srHorizonColor, srSkyColor, sqrt(Rs.y));
#endif
    sky = mix(vec3(oLum(sky)), sky, 0.9) * mix(1.2, 0.8, smoothstep(0.02, 0.5, R.y)) * oGlow.w;
    vec3 sunC = srLightColor * srLightIntensity * 0.318;
    float az = atan(R.z, R.x);
    float cl = oN(vec2(az * 5.0, R.y * 9.0 + P.y * 0.004)) * 0.65 + oN(vec2(az * 13.0, R.y * 22.0)) * 0.35;
    sky = mix(sky, amb * 1.1 + sunC * 0.5, smoothstep(0.45, 0.75, cl) * 0.45 * (1.0 - night));
    // Neighbouring towers mirrored in the glass: taller toward the core in the west and south.
    vec2 q = P.xz + normalize(R.xz + 1e-4) * 180.0;
    float u = (q.x * 0.8 + q.y * 0.6) / 45.0, col = floor(u);
    float hgt = (90.0 + 190.0 * oH(vec2(col, 3.0))) * mix(1.0, 0.45, smoothstep(-150.0, 150.0, q.x));
    float hitY = P.y + R.y / max(length(R.xz), 0.1) * 180.0;
    float edge = smoothstep(0.0, 0.08, fract(u)) * smoothstep(1.0, 0.85, fract(u));
    float occ = (1.0 - smoothstep(hgt - 4.0, hgt + 4.0, hitY)) * edge * step(0.2, oH(vec2(col, 9.0))) * oShape.w;
    float stripe = 0.85 + 0.3 * oBand(hitY / 8.4, 0.0, 0.5, 0.6);
    vec3 city = (amb * 0.6 + sunC * 0.15 * oH(vec2(col, 5.0))) * stripe * mix(vec3(0.85, 1.0, 1.05), vec3(1.1, 1.0, 0.92), oH(vec2(col, 1.0)));
    vec3 env = mix(sky, city, clamp(occ, 0.0, 1.0) * 0.75);
    // Broad swing of brightness as the curved wall turns through the reflected sky.
    env *= 1.0 + oTop.w * (sin(az * 4.0 + 1.3) * 0.7 + (smoothstep(60.0, 230.0, P.y) - 0.5) * 0.6);
    env = mix(env, amb * 0.4, (1.0 - smoothstep(-0.05, 0.05, R.y)) * (1.0 - occ));
    float c1 = 1.0 - clamp(dot(N, V), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = oF0 + max(vec3(0.9) - oF0, 0.0) * c2 * c2 * c1 * 0.3;
    vec3 refl = env * F;
    float sd = dot(R, srLightDir);
    if (sd > 0.9) refl += sunC * pow(sd, 60.0) * 1.2 * clamp(E.g / max(sunC.g * 0.3, 1e-3), 0.0, 1.0) * (1.0 - night);
    refl /= 1.0 + max(refl.g - 1.5, 0.0) * 0.6;
    vec3 lit = amb * 1.2 + E * oFar.w * oSun + sunC * 0.05;
    // Glass darkens toward the foot of the tower.
    float fall = 1.0 - 0.25 * dy * (1.0 - smoothstep(40.0, 230.0, P.y));
    reflectedLight.indirectSpecular += refl * fall * oGlass * oAO;
    reflectedLight.indirectDiffuse += oInside * lit * (1.0 - F) * oGlass * fall;
    oEmit *= 1.0 - F * 0.5 * oGlass;
  }
  float keep = mix(1.0, oNight.w, night);
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
  totalEmissiveRadiance = oEmit * ex * (1.0 - 0.3 * step(0.5, srSecondary));
}
`;

export function towerMaterial(cells: THREE.Texture, look: Look): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  m.name = 'ocean-c-tower';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '' };
  return extendMaterial(m, {
    id: 'sky-ocean-c', order: -10,
    uniforms: { oCells: { value: cells }, ...Object.fromEntries(KEYS.map((k) => [uname(k), { value: look[k] }])) },
    apply(s) {
      s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
      let src = inject(s.fragmentShader, 'clipping_planes_pars_fragment', PARS);
      src = inject(src, 'emissivemap_fragment', MAIN);
      src = inject(src, 'lights_physical_fragment', PHYS);
      s.fragmentShader = inject(src, 'aomap_fragment', LIGHT);
    },
  });
}
