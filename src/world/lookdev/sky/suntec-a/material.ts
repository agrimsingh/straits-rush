// One lit material for the whole cluster. The filtered grids and interior mapping build on the earlier
// photo-fitted Suntec shader; filtering at distance, notches, crown, stone tone and night light are reworked here.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import { ALU as METAL, BASE, BAYS, SHORT, CH as CELLS_Y, CW as CELLS_X, FLOORS, GRANITE, OCC, OPEN, RIB, STOREY as FLOOR, TINT as GLASS, nightCells, type Occupancy, type Span } from './spec';

const f = (n: number) => n.toFixed(4);
const v3 = (a: number[]) => `vec3(${a.map(f).join(', ')})`;

export interface Look {
  wall: number; glass: number; refl: number; win: number;
  body: number; halo: number; contrast: number; warm: number;
  /** Warmth of the stone, filter width at distance, strength and gain of the stand-in grid at distance. */
  tone: number; soft: number; coarse: number; gain: number;
  /** Unlit pane glow, warmth of the night fill, curtain panel reflectance, difference between faces at night. */
  rest: number; bodyWarm: number; curtain: number; form: number;
  /** Daylight bounce into shade, columns across a short face and share of rows kept by the stand-in grid, roundness of its cells. */
  bounce: number; cols: number; rows: number; round: number;
  /** Width and height of a lit pane at race distance, emphasis of ledges and crown, contrast kept in shade. */
  lw: number; lh: number; trim: number; deep: number;
  /** Duty of the stand-in cells across and up, brightness of aluminium, contrast of the ribbon glazing. */
  dw: number; dh: number; alu: number; rib: number;
  /** Fill kept inside unlit openings, shade under the crown, lit-side bounce, pane variation. */
  hole: number; crown: number; lift: number; vary: number;
  /** Share of the fill kept close up, brightness of lit ribbon glazing, share of lit floors held back at dusk. */
  near: number; ribLit: number; dusk: number;
}
export const LOOK: Look = {
  wall: 0.8, glass: 1, refl: 0.6, win: 1.2, body: 1.55, halo: 0.1, contrast: 1.2, warm: 0,
  tone: 0.5, soft: 0.8, coarse: 1, gain: 1.75, rest: 0, bodyWarm: 0.35, curtain: 1, form: 0.8,
  bounce: 0.38, cols: 4, rows: 0.85, round: 1, lw: 0.62, lh: 0.55, trim: 0.8, deep: 0.8,
  dw: 0.5, dh: 0.5, alu: 1.1, rib: 0.95, hole: 0.05, crown: 1, lift: 0.1, vary: 0.25, near: 1, ribLit: 0.95, dusk: 0.25,
};

const VERT_PARS = `uniform vec4 sEnv; attribute vec2 sUv; attribute vec4 sFace; attribute vec4 sAux;
varying vec2 vSUv; varying vec4 vSFace; varying vec4 vSAux; varying vec3 vSW; varying vec3 vSN;`;
const VERT = `vSUv = sUv; vSFace = sFace; vSAux = sAux; vSW = (modelMatrix * vec4(transformed, 1.0)).xyz; vSN = normal;
if (sFace.y > 9.5 && sFace.y < 10.5 && sEnv.x < 0.15) transformed = vec3(0.0);`;

const PARS = /* glsl */ `
varying vec2 vSUv; varying vec4 vSFace; varying vec4 vSAux; varying vec3 vSW; varying vec3 vSN;
uniform sampler2D sCells; uniform vec4 sLook; uniform vec4 sLook2; uniform vec4 sLook3; uniform vec4 sLook4; uniform vec4 sLook5; uniform vec4 sLook6; uniform vec4 sLook7; uniform vec4 sLook8; uniform vec4 sLook9; uniform vec4 sEnv; uniform vec3 sSun;
float sH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sN(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); return mix(mix(sH(i), sH(i + vec2(1, 0)), u.x), mix(sH(i + vec2(0, 1)), sH(i + 1.0), u.x), u.y); }
// Integral of a periodic pulse [a, b], for exact box filtering.
float sI(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x), a, b) - a; }
float sBand(float x, float a, float b, float w) { w = max(w, 1e-3); return (sI(x + w * 0.5, a, b) - sI(x - w * 0.5, a, b)) / w; }
// Stand-in grid for bays too small to resolve: a filtered rectangle, eased toward a cosine, with its contrast restored.
float sCell(float x, float duty, float w) {
  float box = sBand(x, 0.5 - duty * 0.5, 0.5 + duty * 0.5, max(w * sLook3.y, 0.02));
  float wave = duty + min(duty, 1.0 - duty) * cos(6.2832 * (x - 0.5));
  return mix(duty, mix(box, wave, sLook5.w), 1.0 - smoothstep(0.6, 1.0, w));
}
float sBox(float x, float a, float b, float w) { w = max(w, 1e-3); return clamp((min(x + w * 0.5, b) - max(x - w * 0.5, a)) / w, 0.0, 1.0); }
vec3 sSky(vec3 d, float r) {
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  return textureLod(envMap, envMapRotation * d, roughnessToMip(r)).rgb * envMapIntensity;
#else
  return mix(vec3(0.7, 0.77, 0.85), vec3(0.3, 0.45, 0.7), sqrt(max(d.y, 0.0))) * (1.0 - 0.97 * sEnv.x);
#endif
}
// Office behind the glass. p in metres inside the room, d the ray (x along, y up, z inward).
vec3 sRoom(vec2 p, vec3 d, vec3 S, float seed, float w) {
  vec3 dd = vec3(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y, max(d.z, 0.05));
  vec3 o = vec3(p, 0.0);
  vec3 t3 = (mix(vec3(0.0), S, step(0.0, dd)) - o) / dd;
  float t = min(min(t3.x, t3.y), t3.z);
  vec3 h = o + dd * t;
  float fall = mix(1.0, 0.45, h.z / S.z);
  vec3 c;
  if (t == t3.y && dd.y > 0.0) {
    // Ceiling with rows of light fittings.
    float lamp = sBand(h.x / 2.4, 0.3, 0.7, w / 2.4 + 0.05) * sBand(h.z / 2.4, 0.25, 0.75, w / 1.2 + 0.05);
    c = vec3(0.75 * fall + lamp * 1.6);
  } else if (t == t3.y) c = vec3(0.22, 0.21, 0.2) * fall;
  else {
    float along = t == t3.x ? h.z : h.x;
    float desk = sBox(h.y, 0.0, 0.8 + 0.5 * sH(vec2(floor(along / 1.8), seed)), 0.1 + w * 0.3);
    float part = 0.8 + 0.3 * sH(vec2(floor(along / 3.0), seed + 3.0));
    c = mix(vec3(0.62, 0.6, 0.57) * part * mix(0.7, 1.1, h.y / S.y), vec3(0.18), desk) * fall * (t == t3.x ? 0.8 : 1.0);
  }
  return c;
}
`;

const MAIN = /* glsl */ `
int sK = int(vSFace.y + 0.5);
vec3 sNw = normalize(vSN);
vec3 sToE = cameraPosition - vSW; float sDist = length(sToE); vec3 sV = sToE / sDist;
vec3 sT = abs(sNw.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(sNw.z, 0.0, -sNw.x));
vec2 sDx = dFdx(vSUv), sDy = dFdy(vSUv);
vec2 sFw = max(vec2(length(vec2(sDx.x, sDy.x)), length(vec2(sDx.y, sDy.y))), vec2(1e-3));
float sNight = smoothstep(0.15, 0.6, sEnv.x);
vec3 sAlb = ${v3(GRANITE)} * sLook.x * mix(vec3(1.0), vec3(1.1, 1.0, 0.86), sLook3.x), sEmit = vec3(0.0), sRefl = vec3(0.0);
vec3 sHalo = vec3(0.0); float sDeep = 0.0, sFill = 1.0;
float sRough = 0.6, sMetal = 0.0, sGlass = 0.0, sAO = vSAux.z, sSunK = 1.0, sGlint = 0.0;
vec3 sGn = sNw;
float sLen = vSFace.x, sPitch = max(vSFace.w, 0.1), sY0 = vSAux.x, sY1 = vSAux.y, sFlag = vSAux.w;
vec2 sUv = vSUv;
float sGrain = sN(sUv * vec2(0.08, 0.05)) * 0.6 + sN(sUv * vec2(0.5, 0.12)) * 0.4;
sAlb *= 0.9 + 0.2 * sGrain;
vec3 sStone = sAlb, sAlu = ${v3(METAL)} * sLook.x * sLook7.z * (0.94 + 0.12 * sGrain), sBody = vec3(-1.0);

if (sK == 0 || sK == 1 || sK == 6 || sK == 7) {
  bool five = sK >= 6;
  float FH = five ? sFlag : ${f(FLOOR)}, B0 = five ? sY0 : ${f(BASE)};
  vec2 cs = vec2(sPitch, FH);
  vec2 g = vec2(sUv.x / cs.x, (sUv.y - B0) / FH);
  if (sK == 7) g.x += 0.5 * mod(floor(g.y), 2.0);
  vec2 gw = sFw / cs;
  vec4 R = sK == 0 ? vec4(${OPEN.map(f).join(', ')})
    : sK == 1 ? vec4(0.0, 1.0, ${f(RIB[0])}, ${f(RIB[1])})
    : sK == 6 ? vec4(0.0, 1.0, 0.3, 0.74) : vec4(0.38, 0.62, 0.25, 0.8);
  float topG = five ? sY1 : ${f(BASE + FLOORS * FLOOR)};
  float inside = sBox(sUv.y, sY0, min(sY1, topG), sFw.y);
  float key = floor(vSFace.z + 0.5), cell0 = mod(key, 512.0);
  float anchor = key > 511.5 ? ${f(BAYS)} : 0.0;
  // Share of a storey one pixel covers, steady over the whole tower.
  float px = sDist / max(sEnv.z, 1.0) / FH;
  float dist = smoothstep(0.12, 0.3, px);
  float cov = sBand(g.x, R.x, R.y, gw.x * 0.9) * sBand(g.y, R.z, R.w, gw.y * 0.9) * inside;
  float mean = (R.y - R.x) * (R.w - R.z);
  // Once bays near two pixels the rows alone would survive as stripes, so a coarser grid of whole cells
  // fitted to each face stands in for them.
  float ck = 0.0;
  vec2 g2 = g, w2 = gw, sc2 = vec2(1.0);
  if (sK == 0 && sLook3.z > 0.0) {
    ck = smoothstep(0.32, 0.39, px) * sLook3.z;
    // Whole cells across a short face, counted from the corner every tier keeps so columns run through the setbacks.
    sc2 = vec2(sLook5.y / ${f(SHORT)}, sLook5.z);
    g2 = vec2((g.x - anchor) * sc2.x, (g.y - ${f(FLOORS)}) * sc2.y); w2 = gw * sc2;
    if (ck > 0.0) {
      float duty = sLook7.x * sLook7.y;
      float c2 = sCell(g2.x, sLook7.x, w2.x) * sCell(g2.y, sLook7.y, w2.y);
      cov = mix(cov, clamp(mean + (c2 - duty) * sLook3.w, 0.0, 1.0), ck);
    }
  }
  vec2 id = floor(g), fr = fract(g);
  vec2 off = vec2(cell0, five ? 44.0 : 0.0), CN = vec2(${f(CELLS_X)}, ${f(CELLS_Y)});
  vec2 cuv = (g + off) / CN;
  vec4 C = texelFetch(sCells, ivec2(mod(id + off, CN)), 0), C2 = C;
  if (ck > 0.0) {
    vec2 m2 = floor(g2) + 0.5;
    C2 = texelFetch(sCells, ivec2(mod(floor(vec2(anchor + m2.x / sc2.x, ${f(FLOORS)} + m2.y / sc2.y)) + off, CN)), 0);
  }
  vec4 Cm = textureGrad(sCells, cuv, vec2(gw.x, 0.0) / CN, vec2(0.0, gw.y) / CN);
  float far = smoothstep(0.35, 1.1, max(gw.x, gw.y));
  float flat0 = max(max(far, ck), 0.6 * dist);
  vec4 Cd = mix(mix(C, Cm, far), C2, ck);

  vec3 rd = vec3(-dot(sV, sT), -sV.y, max(dot(sV, sNw), 0.08));
  vec2 slope = rd.xy / max(rd.z, 0.2);
  float depth = sK == 0 ? (sFlag > 3.5 ? 0.02 : 0.35) : sK == 7 ? 0.5 : 0.12;
  vec2 pm = fr * cs, sh = slope * depth;
  vec2 lo = R.xz * cs, hi = R.yw * cs;
  // Reveal seen through the opening.
  float rev = 1.0 - sBox(pm.y + sh.y, lo.y, hi.y, sFw.y) * (R.x > 0.0 ? sBox(pm.x + sh.x, lo.x, hi.x, sFw.x) : 1.0);
  rev = mix(rev, 0.1, flat0);
  // Sun shadow cast into the recess.
  vec3 sd = vec3(dot(sSun, sT), sSun.y, dot(sSun, sNw));
  vec2 ss = sd.xy / max(sd.z, 0.15) * depth;
  float shade = (1.0 - sBox(pm.y + ss.y, lo.y, hi.y, sFw.y) * (R.x > 0.0 ? sBox(pm.x + ss.x, lo.x, hi.x, sFw.x) : 1.0)) * step(0.0, sd.z);
  shade = mix(shade, 0.2, flat0);

  // Interior mapping: one open office spans three bays.
  vec3 S = vec3(cs.x * 3.0, 2.9, 9.0);
  float rx = mod(g.x, 3.0) * cs.x;
  vec3 room = vec3(0.62);
  if (flat0 < 0.99) room = mix(sRoom(vec2(rx, clamp(pm.y + 0.2, 0.05, 2.85)), rd, S, floor(g.x / 3.0) + id.y * 7.0 + cell0, sFw.x), room, flat0);
  float blind = sBox(pm.y, hi.y - (hi.y - lo.y) * Cd.b, hi.y, sFw.y);
  blind = mix(blind, Cd.b, flat0) * mix(1.0, sLook8.w, ck);
  room = mix(room, vec3(0.7), blind);
  float mull = sK == 1 || sK == 6 ? sBand(g.x * 2.0, 0.0, 0.06, gw.x * 2.0) : sBand(g.x, 0.49, 0.51, gw.x) * (1.0 - flat0);

  vec3 wallC = sK == 0 ? sStone : sAlu;
  if (sK == 0) {
    // Stone panel joints and the pale sill under each window.
    float joint = max(sBand(g.y * 3.0, 0.0, 0.04, gw.y * 3.0), sBand(g.x * 3.0, 0.0, 0.04, gw.x * 3.0));
    wallC *= 1.0 - 0.25 * joint * (1.0 - flat0);
    float sill = sBand(g.y, R.z - 0.07, R.z, gw.y) * sBand(g.x, R.x, R.y, gw.x) * inside;
    wallC = mix(wallC, sStone * 1.35, sill * (1.0 - flat0));
  } else {
    wallC *= 1.0 - 0.2 * sBand(g.x * 2.0, 0.0, 0.05, gw.x * 2.0) * (1.0 - far);
    sRough = 0.38; sMetal = 0.2;
  }
  float gl = cov * (1.0 - rev) * (1.0 - mull * 0.8);
  vec3 pane = room * ${v3(GLASS)} * 0.16 * sLook.y + vec3(0.07) * blind;
  float wc = sK == 1 ? sLook2.z * sLook7.w : sLook2.z;
  sAlb = mix(mix(wallC * wc, wallC * 0.4, cov), pane, gl);
  if (sK == 0) {
    // Shadow line under the coping of each ledge.
    float under = sY1 - sUv.y, tw = max(sFw.y, 0.4);
    float fl = mod(sFlag, 4.0);
    float line = fl > 1.5 ? sBox(under, -1.0, 1.4, tw) : 0.0;
    sAlb *= 1.0 - 0.4 * line * sLook6.z;
    sDeep = cov;
  }
  sGlass = gl;
  sFill = mix(1.0, sLook8.x, clamp(cov * 1.1, 0.0, 1.0));
  sBody = wallC;
  sSunK = 1.0 - 0.8 * shade * cov;
  sAO *= 1.0 - mix(mix(0.4, 0.75, sLook6.w), 0.5, sNight) * cov;
  // Each pane sits a little off true.
  vec2 tilt = (vec2(C.a, fract(C.a * 7.31)) - 0.5) * 0.035 * (1.0 - flat0);
  sGn = normalize(sNw + sT * tilt.x + vec3(0.0, tilt.y, 0.0));
  sRefl = mix(vec3(1.0), ${v3(GLASS)} / ${f(GLASS[2])}, 0.7) * (sK == 0 ? 0.08 : 0.18) * sLook.z * mix(1.0, 0.6 + 0.8 * Cd.a, sLook8.w) * (1.0 - 0.5 * blind);
  if (sNight > 0.0) {
    float warm = clamp(Cd.g + sLook2.w, 0.0, 1.0);
    vec3 lc = mix(vec3(0.88, 0.99, 1.12), vec3(1.14, 0.95, 0.72), warm);
    float blur = smoothstep(0.8, 2.0, gw.y), dimB = mix(1.0, 0.85, blind);
    // At dusk only some floors are switched on.
    float late = smoothstep(0.6, 0.95, sEnv.x), wait = (fract(id.y * 0.618 + sH(vec2(floor(id.y / 5.0), floor(cell0 / 128.0) + 7.0))) + sLook9.z - 1.0) / max(sLook9.z, 0.01);
    dimB *= five ? 1.0 : smoothstep(wait - 0.1, wait, late) * (sK == 1 ? sLook9.y : 1.0);
    float L = mix(C.r, Cm.r, blur) * dimB;
    // Size of a lit pane once windows are a few pixels across.
    float grow = smoothstep(0.06, 0.25, gw.y);
    vec2 mid = vec2(R.x + R.y, R.z + R.w) * 0.5, half0 = vec2(R.y - R.x, R.w - R.z) * 0.5;
    vec2 hw = sK == 0 ? mix(half0, sLook6.xy * 0.5, grow) : half0;
    float lit = sBand(g.x, max(mid.x - hw.x, 0.0), min(mid.x + hw.x, 1.0), gw.x * 0.9) * sBand(g.y, mid.y - hw.y, mid.y + hw.y, gw.y * 0.9) * inside;
    float gain = 2.6 * (sK == 0 ? mix(1.0, mean / max(4.0 * hw.x * hw.y, 0.05), 0.6) : 1.0);
    vec3 glow = ((0.55 + 0.8 * room) * L * gain + sLook4.x) * lit;
    if (ck > 0.0) {
      float lit2 = sBand(g2.x, 0.5 - hw.x, 0.5 + hw.x, w2.x * 0.9) * sBand(g2.y, 0.5 - hw.y, 0.5 + hw.y, w2.y * 0.9);
      glow = mix(glow, ((0.55 + 0.8 * room) * mix(C2.r, Cm.r, blur) * dimB * gain + sLook4.x) * lit2, ck);
    }
    sEmit = lc * glow * (1.0 - 0.3 * rev) * mix(1.0, 0.5, far) * smoothstep(0.08, 0.35, dot(sV, sNw)) * sLook.w * sNight;
    if (sK == 1 && sFlag > 0.5) sEmit *= 0.5;
    // Light from occupied floors grazes the stone around them.
    vec4 H = textureGrad(sCells, cuv, vec2(2.5, 0.0) / CN, vec2(0.0, 1.6) / CN);
    sHalo = mix(vec3(0.91, 0.99, 1.09), vec3(1.12, 0.95, 0.76), H.g) * H.r * sLook2.y * inside;
  }
  // Contact shade where a diagonal rises off its terrace.
  if (sK == 1) sAO *= mix(0.7, 1.0, smoothstep(0.0, 8.0, sUv.y - sY0));
} else if (sK == 2) {
  float joint = max(sBand(sUv.y / 1.3, 0.0, 0.05, sFw.y / 1.3), sBand(sUv.x / 1.07, 0.0, 0.05, sFw.x / 1.07));
  sAlb = sStone * (1.0 - 0.2 * joint) * (sFlag > 0.5 ? 1.0 + 0.25 * sLook6.z : 1.0);
} else if (sK == 3) {
  sAlb = sAlu * (1.0 - 0.15 * sBand(sUv.x / 1.5, 0.0, 0.05, sFw.x / 1.5)); sRough = 0.38; sMetal = 0.25;
} else if (sK == 4) {
  sAlb = vec3(0.09, 0.095, 0.1) * (0.7 + 0.6 * sBand(sUv.y / 0.4, 0.0, 0.5, sFw.y / 0.4)) * (1.0 + sBand(sUv.x / 1.6, 0.0, 0.1, sFw.x / 1.6));
  sRough = 0.5;
} else if (sK == 5) {
  sAlb = vec3(0.2, 0.2, 0.19) * (0.8 + 0.4 * sGrain); sRough = 0.9;
} else if (sK == 8) {
  float x = sUv.x / sPitch, y = (sUv.y - sY0) / (sY1 - sY0);
  float m = sBand(x, 0.06, 0.94, sFw.x / sPitch) * sBox(y, 0.2, 0.82, sFw.y / (sY1 - sY0));
  sAlb = mix(sAlu, vec3(0.13, 0.135, 0.14) * (0.8 + 0.4 * sBand(sUv.y / 0.5, 0.0, 0.5, sFw.y * 2.0)), m); sRough = 0.4; sMetal = 0.25 * (1.0 - m);
} else if (sK == 9) {
  vec2 g = vec2(sUv.x / sPitch, (sUv.y - sY0) / max(sY1 - sY0, 1.0));
  vec3 rd = vec3(-dot(sV, sT), -sV.y, max(dot(sV, sNw), 0.08));
  vec3 room = sRoom(fract(g) * vec2(sPitch, 4.0), rd, vec3(sPitch, 4.0, 10.0), floor(g.x), sFw.x);
  float bar = sBand(g.x * 4.0, 0.0, 0.08, sFw.x / sPitch * 4.0);
  sAlb = room * 0.08; sGlass = 1.0 - bar; sRefl = vec3(0.08) * sLook.z;
  sEmit = mix(vec3(0.9, 0.97, 1.05), vec3(1.1, 0.85, 0.6), step(sY0, 1.0)) * room * 0.7 * sLook.w * sNight * (1.0 - bar);
} else if (sK == 11) {
  // Curtain glazing at the corner under a ledge, and the dark plant opening beside the shaft.
  float h = sY1 - sY0;
  vec2 g = vec2(sUv.x / sPitch * 0.5, (sUv.y - sY0) / (h / 4.0));
  vec2 w = sFw / vec2(sPitch * 2.0, h / 4.0);
  float bar = max(sBand(g.x, 0.0, 0.08, w.x), sBand(g.y, 0.0, 0.08, w.y));
  float e = min(min(sUv.x, sLen - sUv.x), min(sUv.y - sY0, sY1 - sUv.y));
  float frame = 1.0 - smoothstep(0.4, 0.6 + max(sFw.x, sFw.y), e);
  float up = clamp((sUv.y - sY0) / h, 0.0, 1.0);
  if (sFlag > 0.5) {
    sAlb = vec3(0.015, 0.017, 0.02) * (0.8 + 0.6 * sBand(sUv.y / 0.6, 0.0, 0.5, sFw.y / 0.6));
    sSunK = 0.2; sAO *= 0.6; sFill = 0.1;
  } else {
    float fr2 = max(bar * 0.6, frame * 0.8);
    sAlb = mix(vec3(0.03, 0.055, 0.1) * mix(0.7, 1.5, up) * sLook4.z, vec3(0.22, 0.24, 0.26), fr2);
    sGlass = 1.0 - fr2; sRefl = vec3(0.08, 0.11, 0.16) * sLook4.z * mix(0.7, 1.3, up);
    sRough = 0.45; sSunK = 0.7; sFill = 0.3;
  }
  sEmit = vec3(1.0, 0.95, 0.88) * (sFlag > 0.5 ? 0.0 : 0.01) * sLook.w * sNight;
} else if (sK == 12) {
  // Tall slots in the transfer band and over the diagonals of the outer towers.
  float h = sY1 - sY0, x = sUv.x / sPitch * (sFlag > 0.5 ? 1.0 : 2.0), y = (sUv.y - sY0) / h;
  float m = sBand(x, 0.25, 0.75, sFw.x / sPitch * (sFlag > 0.5 ? 1.0 : 2.0)) * sBox(y, 0.18, 0.82, sFw.y / h);
  sAlb = mix(sFlag > 0.5 ? sAlu : sStone, vec3(0.03, 0.035, 0.04), m);
  sGlass = m * 0.8; sRefl = vec3(0.1) * sLook.z;
  if (sFlag > 0.5) { sRough = 0.4; sMetal = 0.25; }
  sEmit = vec3(1.0, 0.9, 0.78) * m * (sFlag > 0.5 ? 0.15 : 0.2) * sLook.w * sNight;
} else if (sK == 13) {
  // Grooved granite courses.
  float groove = sBand(sUv.y / 0.9, 0.0, 0.14, sFw.y / 0.9);
  float joint = sBand(sUv.x / sPitch * 2.0, 0.0, 0.05, sFw.x / sPitch * 2.0);
  sAlb = sStone * (1.0 - 0.3 * groove) * (1.0 - 0.15 * joint);
  if (sFlag > 0.5) {
    // Crown: a pale coping over a shadow reveal.
    float d = sY1 - sUv.y, tw = max(sFw.y, 0.3);
    float cap = sBox(d, -1.0, 1.3, tw), reveal = sBox(d, 1.3, 2.6, tw);
    sAlb = mix(sAlb, sStone * 1.3, min(cap * sLook8.y, 1.0)) * (1.0 - 0.5 * reveal * sLook8.y);
  }
} else {
  sAlb = mix(sStone * 0.8, vec3(0.3, 0.05, 0.04), sNight); sEmit = vec3(10.0, 0.5, 0.25) * sNight;
}
// Lower storeys see less sky between the neighbours.
float sOpen = mix(0.72, 1.0, smoothstep(15.0, 110.0, vSW.y));
diffuseColor.rgb = sAlb;
roughnessFactor = mix(sRough, 0.3, sGlass);
metalnessFactor = sMetal * (1.0 - sGlass);
#ifdef SR_LIT
srAO = sAO; srSkyVis = sOpen; srPuddleMask = 0.0; srWetMask = 0.5;
#endif
`;

const LIGHT = /* glsl */ `
{
  reflectedLight.directDiffuse *= sSunK;
  reflectedLight.directSpecular *= sSunK * (1.0 - sGlass);
  reflectedLight.indirectSpecular *= 1.0 - sGlass;
#ifdef SR_LIT
  vec3 sunC = srLightColor * srLightIntensity * 0.318;
  float ex = 1.0 / max(srExposure, 1.0);
  float fill = srEnv[16].w > 0.5 ? srEnv[16].x : 1.0;
#else
  vec3 sunC = vec3(1.0) * (1.0 - sNight); float ex = 1.0, fill = 1.0;
  reflectedLight.indirectDiffuse *= sAO * sOpen;
#endif
  vec3 amb = irradiance * RECIPROCAL_PI / max(fill * sOpen, 0.2);
  float day = 1.0 - sNight;
  // Daylight bounced off the podium and the facing towers.
  float side = clamp(0.5 - sNw.y * 0.5, 0.0, 1.0);
  float lit1 = smoothstep(0.0, 0.5, dot(sNw, sSun));
  reflectedLight.indirectDiffuse += material.diffuseContribution * sunC * max(sSun.y, 0.0) * mix(sLook5.x, sLook8.z, lit1) * side * day * sAO * (1.0 - sLook6.w * sDeep);
  if (sGlass > 0.0) {
    vec3 R = reflect(-sV, sGn);
    vec3 sky = sSky(normalize(vec3(R.x, max(R.y, 0.0) * 0.9 + 0.12, R.z)), 0.1);
    sky = mix(vec3(dot(sky, vec3(0.33))), sky, 0.8);
    // Neighbouring towers mirrored in the lower half of the glass.
    float az = atan(R.z, R.x);
    float blk = sH(vec2(floor(az * 9.0), 3.0));
    float skyline = 0.05 + 0.3 * blk * blk - (vSW.y - 60.0) * 0.002;
    float city = 1.0 - smoothstep(skyline - 0.03, skyline + 0.03, R.y);
    vec3 town = (amb * 0.35 + sunC * 0.12 * step(0.5, fract(blk * 5.3))) * vec3(0.95, 0.93, 0.9);
    vec3 env = mix(sky * 1.1, town, city * 0.85);
    float c1 = 1.0 - clamp(dot(sNw, sV), 0.0, 1.0), c2 = c1 * c1;
    vec3 F = sRefl + (1.0 - sRefl) * c2 * c2 * c1 * (sK == 11 ? 0.1 : 0.5);
    if (sK == 0) F *= 1.0 - sLook6.w * (1.0 - lit1) * day;
    reflectedLight.indirectSpecular += env * F * sGlass * sAO * mix(1.0, 0.4, sNight);
    sEmit *= 1.0 - F.g * 0.5;
  }
  if (sNight > 0.0) {
    // Spill from the lit streets and podium keeps the massing readable after dark.
    float up = exp(-max(vSW.y - 20.0, 0.0) / 100.0);
    float facing = mix(0.7, 0.7 + 0.35 * dot(sNw.xz, vec2(-0.75, 0.66)), sLook4.w);
    vec3 tint = mix(vec3(0.9, 0.99, 1.12), vec3(1.08, 0.98, 0.86), sLook4.y);
    // Close up the same fill would read as floodlighting.
    float reach = mix(sLook9.x * mix(0.5, 1.0, smoothstep(250.0, 600.0, sDist)), 0.45, smoothstep(700.0, 1200.0, sDist)) * step(abs(sNw.y), 0.5) * sNight * vSAux.z;
    vec3 spill = tint * (0.17 + 0.12 * up) * facing * sLook2.x;
    vec3 body = (sBody.x >= 0.0 ? sBody : sAlb) / max(sLook.x, 0.3);
    reflectedLight.indirectDiffuse += body * (spill * sFill + sHalo * (0.4 + 0.6 * sFill)) * ex * reach;
  }
  totalEmissiveRadiance = sEmit * ex;
}
`;

export function makeMaterial(spans: Span[], look: Look = LOOK, occ: Occupancy = OCC) {
  const tex = new THREE.DataTexture(nightCells(spans, occ), CELLS_X, CELLS_Y, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const v4 = () => ({ value: new THREE.Vector4() });
  const u = { sCells: { value: tex }, sLook: v4(), sLook2: v4(), sLook3: v4(), sLook4: v4(), sLook5: v4(), sLook6: v4(), sLook7: v4(), sLook8: v4(), sLook9: v4(), sEnv: v4(), sSun: { value: new THREE.Vector3(0, 1, 0) } };
  const set = (l: Look) => {
    u.sLook.value.set(l.wall, l.glass, l.refl, l.win); u.sLook2.value.set(l.body, l.halo, l.contrast, l.warm);
    u.sLook3.value.set(l.tone, l.soft, l.coarse, l.gain); u.sLook4.value.set(l.rest, l.bodyWarm, l.curtain, l.form);
    u.sLook5.value.set(l.bounce, l.cols, l.rows, l.round); u.sLook6.value.set(l.lw, l.lh, l.trim, l.deep);
    u.sLook7.value.set(l.dw, l.dh, l.alu, l.rib); u.sLook8.value.set(l.hole, l.crown, l.lift, l.vary);
    u.sLook9.value.set(l.near, l.ribLit, l.dusk, 0);
  };
  const fill = (o: Partial<Occupancy>) => { (tex.image.data as Uint8Array).set(nightCells(spans, { ...occ, ...o })); tex.needsUpdate = true; };
  set(look);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  m.name = 'lookdev-suntec-a'; m.userData.pbr = 'own';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '' };
  extendMaterial(m, {
    id: 'lookdev-suntec-a-1', order: -10, uniforms: u,
    apply: (s) => {
      s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT);
      let fr = inject(s.fragmentShader, 'clipping_planes_pars_fragment', PARS, 'before');
      fr = inject(fr, 'emissivemap_fragment', MAIN);
      s.fragmentShader = inject(fr, 'aomap_fragment', LIGHT);
    },
  });
  return { m, u, set, fill, dispose() { m.dispose(); tex.dispose(); } };
}
