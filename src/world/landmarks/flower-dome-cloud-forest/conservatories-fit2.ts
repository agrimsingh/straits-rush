// Photo-fitted night light over conservatories-light: warm beams on cooler girder webs, coated glazing, a far side
// of the shell with lit arches, and lower planting that opens the view through the halls.
import { CL_GLASS_CODE, CL_LEAF, CL_LEAF_CODE } from './conservatories-light';

/** Tuning fitted against recent dusk and night photographs. */
export const FIT2 = {
  /** Girders: gain, reach (m), ambient level, warmth low down and overall, wash, beam strength and width. */
  aGain: 1.75, aReach: 30, aAmb: 0.12, aLowW: 0.4, aWarm: 0.6, aWash: 0.14, aBeam: 2.7, aSpread: 0.36,
  /** Girders: shaded outer band, cool ambient, cool outer web, edges, rim, highlight knee, spread between arches. */
  aSplit: 0.22, aBody: 0.8, aOuter: 0.7, aEdge: 1.7, aRim: 0.22, aKnee: 1.1, aVar: 0.5,
  /** Girders: blue accent and the first arch it lights, hold-back near the camera, lift far away. Struts. */
  aBlue: 0.9, aBlueN: 108.5, aNear: 0.1, aFar: 1.2, sWarm: 0.3, sGain: 1.25,
  /** Near glazing: reflection, cover, neutrality, teal tint, pane variation, sheen, extra cover low down. */
  gRefl: 1.4, gCover: 1.1, gNeutral: 0.4, gTeal: 0.8, gPane: 0.4, gSheen: 0.05, gLow: 0.12, gLowY: 0.6,
  /** Near glazing: coated skin low on the shell. */
  gCoat: 0.02, gCoatA: 0.15, gCoatY: 0.4,
  /** Near glazing: member widths, depth and light on the flanks of the members. */
  gBar: 1.35, gPrim: 1.1, gMajor: 0.75, gDiag: 0.5, gDeep: 0.6, gFlank: 1.3,
  /** Far glazing: member widths and weights. */
  gFarW: 1.8, fFine: 0.4, fMaj: 9, fMid: 0.5, fRow: 0.7, fDiag: 0.4,
  /** Far glazing: light on the members, its warmth, falloff and variation. */
  fK: 0.3, gFar: 1, gFarC: 0.45, fLow: 0.8, fVar: 0.6, fArch: 0.5, fPrim: 1.8, fSec: 0.55,
  /** Far glazing: sky and glow through the panes, cover low and high, cover of the members. */
  fSky: 0.08, fSkyT: 0.5, fY0: 0.15, fGrp: 0.5, fGlow: 0.02, gFarA: 0.35, fAHi: 0.45, fBarA: 0.9,
  /** Planting: scale and share removed in Cloud Forest and Flower Dome, front rows, clearing before the fall. */
  scale: 0.85, scaleF: 0.8, thin: 0.2, thinF: 0.25, front: 0.8, clear: 0.15,
  /** Planting: gain, ambient, uplight, saturation, highlight knee, warmth, small fittings. */
  iGain: 1.2, iAmb: 0.36, iPow: 1.7, iSat: 0.85, iKnee: 0.7, iTintW: 0.4, iHot: 0.04,
  /** Gain of the mountain, waterfall, walkways and galleries. */
  mGain: 1.4, fGain: 2.6, wGain: 2.6, xWalkG: 1,
};

const f = (v: number) => v.toFixed(3);

/** Marker in lmInfo.y for a planting card: 4000 + 64 * (height above its base in quarter metres) + offset from its axis. */
export const f2Card = (dx: number, dy: number) => 4000 + 64 * Math.round(dy * 4) + dx;

function patch(code: string, ...p: string[]) {
  for (let i = 0; i < p.length; i += 2) {
    if (!code.includes(p[i])) throw new Error('conservatories-fit2: missing ' + p[i]);
    code = code.split(p[i]).join(p[i + 1]);
  }
  return code;
}

// Depth into the hall from the glazing nearest the road, 0..1.
const DEPTH = /* glsl */`
float f2Depth(vec2 p) {
  // The road runs along the north flank, so depth grows toward +z.
  if (p.x < 34.0) { float zn = -90.0 + 70.0 * pow(clamp((p.x + 95.0) / 115.0, 0.0, 1.0), 1.6); return clamp((p.y - zn) / 45.0, 0.0, 1.0); }
  float zn = -12.0 + 60.0 * pow(clamp((p.x - 70.0) / 72.0, 0.0, 1.0), 2.0);
  return clamp((p.y - zn) / 50.0, 0.0, 1.0);
}
`;

/** Loose pools of light on the far side of the shell. */
export const F2_COMMON = /* glsl */`
float f2Pool(vec3 q) {
  vec2 p = q.xz * 0.09 + vec2(q.y * 0.06, -q.y * 0.04);
  return smoothstep(0.35, 0.68, lmN(p) * 0.65 + lmN(p * 2.3 + 5.0) * 0.35);
}
`;

/** Replaces CL_GLASS_CODE. */
export const F2_GLASS = /* glsl */`
    float fH = clamp(P.y / (cf ? 54.0 : 35.0), 0.0, 1.0);
    float fLow = 1.0 - smoothstep(${f(FIT2.gLowY)} * 0.4, ${f(FIT2.gLowY)}, fH);
    float fPl = f2Pool(P);
    // Two-pass glass reports every face as front facing, so tell the far skin by its outward normal.
    vec2 spA = cf ? vec2(112.0, 52.0) : vec2(-35.0, -20.0), spB = cf ? vec2(72.0, 40.0) : vec2(-100.0, -40.0);
    vec2 spD = spB - spA, spQ = spA + spD * clamp(dot(P.xz - spA, spD) / dot(spD, spD), 0.0, 1.0);
    vec3 fN = lmWorldN * (dot(lmWorldN, P - vec3(spQ.x, -6.0, spQ.y)) < 0.0 ? -1.0 : 1.0);
    bool fFront = dot(fN, V) < 0.0;
` + patch(CL_GLASS_CODE.slice(0, CL_GLASS_CODE.lastIndexOf('    } else {')),
  'if (gl_FrontFacing) {', 'if (fFront) {',
  'float bw2 = bw * 1.3;', `float bw2 = bw * ${f(FIT2.gBar)};`,
  '0.6 * max(cmGrid(gu.x, 5.0', `${f(FIT2.gMajor)} * max(cmGrid(gu.x, 5.0`,
  '0.4 * max(cmGrid(tq.x', `${f(FIT2.gDiag)} * max(cmGrid(tq.x`,
  'major = max(cmGrid(gu.x, 10.0, bw2 * 2.4, px.x),', `major = max(cmGrid(gu.x, 10.0, bw2 * 2.4 * ${f(FIT2.gPrim)}, px.x),`,
  '* (0.7 + 1.5 * fr) * 0.55;', `* (0.7 + 1.5 * fr) * ${f(FIT2.gRefl)};`,
  '(r3 - 0.5) * 0.28 * aa', `(r3 - 0.5) * ${f(FIT2.gPane)} * aa`,
  'refl = mix(refl, vec3(cmLum(refl)), 0.7);', `refl = mix(refl, vec3(cmLum(refl)), ${f(FIT2.gNeutral)});
      refl *= mix(vec3(1.0), vec3(0.62, 1.0, 1.02), ${f(FIT2.gTeal)});
      refl += mix(vec3(0.75, 0.85, 1.0), vec3(0.6, 1.0, 1.0), ${f(FIT2.gTeal)}) * ${f(FIT2.gSheen)} * (0.25 + 1.5 * fr) * smoothstep(0.3, 0.8, lmN(vec2(atan(R.z, R.x) * 2.5, R.y * 4.0) + tl * 8.0));`,
  '* 0.7 + (r1 - 0.5) * 0.05 * aa', `* ${f(FIT2.gCover)} + ${f(FIT2.gLow)} * fLow + (r1 - 0.5) * 0.05 * aa`,
  'flank = max(flank - bar2, 0.0) * aa;', `// Deeper primary members.
      if (!cap) { vec2 sh2 = clamp(par, -2.0, 2.0) * 0.4 * ${f(FIT2.gDeep)}; flank = max(flank, max(cmGrid(gu.x + sh2.x * 0.5, 10.0, bw2 * 2.4 + abs(sh2.x) * 0.5, px.x), cmGrid(gu.y + sh2.y * 0.5, 10.5, bw2 * 2.0 + abs(sh2.y) * 0.5, px.y))); }
      flank = max(flank - bar2, 0.0) * aa;`,
  'in2 * 0.096 +', `in2 * 0.096 * ${f(FIT2.gFlank)} +`,
  'vec3 pane = mix(refl + in2 * 0.002,', `// Coated glass: a blue-green skin, densest low on the shell.
      float coat = 1.0 - smoothstep(${f(FIT2.gCoatY)} * 0.3, ${f(FIT2.gCoatY)} + 0.25, fH);
      float cv = lmN(vec2(atan(R.z, R.x) * 3.0, R.y * 5.0 + 3.0)) * 0.7 + lmN(P.xz * 0.08 + P.y * 0.1) * 0.3;
      float cvar = mix(1.0, 0.45 + 1.1 * smoothstep(0.25, 0.75, cv), 0.5) * (1.0 + (r3 - 0.5) * ${f(FIT2.gPane)} * 1.5 * aa);
      vec3 coatC = mix(vec3(0.72, 0.86, 1.08), vec3(0.55, 0.95, 1.0), 0.5) * ${f(FIT2.gCoat)} * cvar * coat;
      cover = clamp(cover + ${f(FIT2.gCoatA)} * coat * mix(1.0, 0.7 + 0.6 * cv, 0.5), 0.05, 0.95);
      vec3 pane = mix(refl + coatC + in2 * 0.002,`) + /* glsl */`    } else {
      // Far side of the shell, seen through the hall.
      float bw3 = bw * ${f(FIT2.gFarW)};
      float fine3 = max(cmGrid(gu.x, cellS.x, bw3, px.x), cmGrid(gu.y, cellS.y, bw3 * 1.15, px.y)) * ${f(FIT2.fFine)};
      float maj3, prim3 = 0.0, shd3 = 1.0;
      if (cap) {
        vec2 tq = gu / vec2(5.0, 7.0);
        maj3 = max(cmGrid(gu.x, 5.0, bw * ${f(FIT2.fMaj)}, px.x), ${f(FIT2.fDiag)} * cmGrid(tq.x + tq.y, 1.0, bw * ${f(FIT2.fMaj)} / 8.0, max(px.x / 5.0, px.y / 7.0)));
      } else {
        vec2 tq = gu / vec2(10.0, 10.5);
        float dpx = max(px.x, px.y) / 10.0 * 1.4;
        prim3 = cmGrid(gu.x, 10.0, bw * ${f(FIT2.fMaj)}, px.x);
        // Across a far arch: one edge catches the light, the other falls into shade.
        float acr = (fract(gu.x / 10.0 + 0.5) - 0.5) * 10.0 / (bw * ${f(FIT2.fMaj)});
        shd3 = mix(1.0, mix(1.35, 0.55, smoothstep(-0.8, 0.8, acr)), 0.7 * (1.0 - smoothstep(0.5, 2.0, px.x / (bw * ${f(FIT2.fMaj)}))));
        maj3 = ${f(FIT2.fRow)} * cmGrid(gu.y, 10.5, bw * ${f(FIT2.fMaj)} * 0.6, px.y);
        maj3 = max(maj3, ${f(FIT2.fMid)} * cmGrid(gu.x, 5.0, bw * ${f(FIT2.fMaj)} * 0.55, px.x));
        maj3 = max(maj3, ${f(FIT2.fDiag)} * max(cmGrid(tq.x + tq.y, 1.0, bw * ${f(FIT2.fMaj)} * 0.06, dpx), cmGrid(tq.x - tq.y, 1.0, bw * ${f(FIT2.fMaj)} * 0.06, dpx)));
      }
      float bar3 = max(max(fine3, maj3), prim3);
      float pv3 = 1.0 + (r3 - 0.5) * 2.0 * 0.3 * aa;
      // Dusk sky through both skins, paler and greener than the open sky.
      float up3 = smoothstep(${f(FIT2.fY0)}, ${f(FIT2.fY0)} + 0.35, fH) * smoothstep(-0.05, 0.2, V.y);
      float grp = lmN(vec2(gu.x * 0.12 + cmBay * 1.2, gu.y * 0.1));
      float sv = mix(1.0, 0.35 + 1.3 * smoothstep(0.25, 0.75, grp), ${f(FIT2.fGrp)});
      vec3 skyC = mix(vec3(0.6, 0.8, 1.1), vec3(0.85, 1.0, 0.8), ${f(FIT2.fSkyT)}) * ${f(FIT2.fSky)} * pv3 * sv * up3;
      float lowF = exp(-max(P.y, 0.0) / (cf ? 26.0 : 16.0));
      skyC += clLampC(0.6) * ${f(FIT2.fGlow)} * lowF * (0.15 + 1.2 * zn.x + 0.6 * fPl) * pv3;
      // Members catch the uplight from below, each arch a little differently.
      float e = ${f(FIT2.fK)} * mix(1.0, 0.5 + 1.0 * lmH(vec2(cmBay + step(5.0, gu.x), 4.4)), ${f(FIT2.fArch)}) * mix(1.0, 0.2 + 1.6 * lowF, ${f(FIT2.fLow)}) * mix(1.0, 0.3 + 1.4 * fPl, ${f(FIT2.fVar)});
      vec3 fC = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.82, 0.58), ${f(FIT2.gFarC)});
      vec3 memC = (fC * e + in2 * 0.2 * ${f(FIT2.gFar)}) * mix(${f(FIT2.fSec)}, ${f(FIT2.fPrim)} * shd3, prim3);
      float fa = mix(${f(FIT2.gFarA)}, ${f(FIT2.fAHi)}, up3);
      outC = mix(skyC, memC, bar3);
      a = mix(fa, ${f(FIT2.fBarA)}, bar3);
    }
`;

// ---------------------------------------------------------------- vertex
/** Per-card random value. */
export const F2_VPARS = DEPTH + /* glsl */`
varying float vF2;
float f2VH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
/** Lowers and thins ground planting so the far side of the hall shows. Cards carry f2Card(). */
export const F2_VERT = /* glsl */`
  vF2 = 0.0;
  if (lmInfo.y > 3000.0) {
    if (!on) transformed = vec3(0.0, -50.0, 0.0);
    else {
      float pk = lmInfo.y - 4000.0, qi = floor((pk + 32.0) / 64.0), o = pk - qi * 64.0;
      float dy = qi * 0.25;
      vec2 c = vec2(transformed.x - o, transformed.z);
      vec2 d = normalize((cameraPosition - CM_O).xz - c + 1e-4);
      vClC = c;
      bool tall = lmUv.y < 0.78125, fd = c.x < 34.0;
      float base = transformed.y - dy;
      float rnd = f2VH(floor(c * 2.0 + 0.5));
      bool ground = base < (fd ? 8.0 : 4.0);
      float k = 1.0;
      if (ground) {
        float sc = fd ? ${f(FIT2.scaleF)} : ${f(FIT2.scale)};
        k = tall ? sc : mix(1.0, sc, 0.5);
        if (tall) k *= mix(${f(FIT2.front)}, 1.0, smoothstep(0.05, 0.45, f2Depth(c)));
        if (!fd) {
          vec2 dm = c - vec2(80.0, 34.0);
          float an = atan(dm.y, dm.x) + 2.4;
          k *= mix(1.0 - ${f(FIT2.clear)}, 1.0, smoothstep(0.5, 1.2, abs(atan(sin(an), cos(an)))));
        }
        if (tall && rnd < (fd ? ${f(FIT2.thinF)} : ${f(FIT2.thin)})) transformed = vec3(0.0, -50.0, 0.0);
      }
      vF2 = rnd;
      if (transformed.y > -40.0) { transformed.y = base + dy * k; transformed.xz = c + vec2(d.y, -d.x) * o * k; }
    }
  } else `;

// ---------------------------------------------------------------- leaf
/** CL_LEAF with the fitted girder and planting light. */
export const F2_LEAF = 'varying float vF2;\n' + patch(CL_LEAF,
  'float g = exp(-dN / 36.0) + 0.6 * exp(-dN / 8.0) + 0.8 * (exp(-dS / (36.0 * 0.85)) + 0.6 * 0.7 * exp(-dS / 8.0));',
  `float g = exp(-dN / ${f(FIT2.aReach)}) + 0.6 * exp(-dN / 8.0) + 0.8 * (exp(-dS / (${f(FIT2.aReach)} * 0.85)) + 0.6 * 0.7 * exp(-dS / 8.0));`,
  'g *= 1.0 + (seed - 0.5) * 0.3;', `g *= 1.0 + (seed - 0.5) * ${f(FIT2.aVar)};`,
  'float wdt = 0.42 *', `float wdt = ${f(FIT2.aSpread)} *`,
  'E += tint * 0.15 * rim', `E += tint * ${f(FIT2.aRim)} * rim`,
  '(1.0 - 0.1 * (1.0 - smoothstep(25.0, 70.0, dist)))', `(1.0 - (0.1 + ${f(FIT2.aNear)}) * (1.0 - smoothstep(25.0, 90.0, dist)))`,
  'f = 0.35 + 1.4 * beam;', `f = ${f(FIT2.aWash)} + ${f(FIT2.aBeam)} * beam;`,
  'vec3 ambC = mix(vec3(1.0, 0.95, 0.9), vec3(0.8, 0.9, 1.05), 0.5);', `vec3 ambC = mix(vec3(0.8, 0.9, 1.05), vec3(0.62, 0.78, 1.1), ${f(FIT2.aBody)});`,
  'float blue = 0.5 * step(109.5, arch)', `float blue = ${f(FIT2.aBlue)} * step(${f(FIT2.aBlueN)}, arch)`,
  'else f = 1.4 *', `else f = ${f(FIT2.aEdge)} *`,
  'clBeam(0.22 * (0.8 + 0.4 * seed2) + 0.3 * exp', `clBeam(${f(FIT2.aWarm)} * (0.8 + 0.4 * seed2) + ${f(FIT2.aLowW)} * exp`,
  '(1.0 + 0.7 * smoothstep(50.0', `(1.0 + ${f(FIT2.aFar)} * smoothstep(50.0`,
  'ambC * 0.1 * amb) * 1.6 * far', `ambC * ${f(FIT2.aAmb)} * amb) * ${f(FIT2.aGain)} * far`,
  `${f(FIT2.aGain)} * far, 0.9);`, `${f(FIT2.aGain)} * far, ${f(FIT2.aKnee)});`,
  '0.45 * vec3(1.0, 1.06, 1.2)', `${f(FIT2.aSplit)} * vec3(1.0, 1.06, 1.2)`,
  'float foot = mix(0.55', `if (web) {
    // The outer web keeps only the cool light of the dusk sky.
    float ow = smoothstep(0.3, 0.85, across + (seed2 - 0.5) * 0.2) * ${f(FIT2.aOuter)} * (1.0 - 0.6 * smoothstep(60.0, 140.0, dist));
    E = mix(E, cmLum(E) * vec3(0.8, 0.92, 1.15) * 0.62, ow); }
  float foot = mix(0.55`,
  'vec3(cmLum(c)), c, 0.9)', `vec3(cmLum(c)), c, ${f(FIT2.iSat)})`,
  'return clRoll(c, 0.9);', `return clRoll(c, ${f(FIT2.iKnee)});`,
  'float k = 0.45 * mix(1.0, 0.6 + 0.6 * gain, 0.5) + 1.3 * lit * mix(1.0, 0.25 + 1.5 * cone, 0.8);',
  `float k = ${f(FIT2.iAmb)} * mix(1.0, 0.6 + 0.6 * gain, 0.5) + ${f(FIT2.iPow)} * lit * mix(1.0, 0.25 + 1.5 * cone, 0.8);`,
  '1.9 * 1.05 * (fd ? 0.95 : 1.0);', `1.9 * ${f(FIT2.iGain)} * (fd ? 0.95 : 1.0);`,
  'return clGrade(c, 0.55 * (0.5 + mix(h2, zn.y, 0.6)), clamp(lit * (0.4 + cone), 0.0, 1.0));',
  `c = clGrade(c, 0.55 * (0.5 + mix(h2, zn.y, 0.6)), clamp(lit * (0.4 + cone), 0.0, 1.0));
    c *= mix(vec3(1.0), vec3(1.12, 1.0, 0.82), ${f(FIT2.iTintW)});
    // Small fittings among the leaves.
    {
      vec2 hq = t / 36.0, hid = floor(hq) + floor(vF2 * 97.0);
      if (lmH(hid) < ${f(FIT2.iHot)} * (0.3 + lit) * (1.0 - q.y / ms.y)) {
        vec2 ho = (fract(hq) - 0.25 - 0.5 * vec2(lmH(hid + 3.0), lmH(hid + 7.0))) * 36.0;
        float rad = max(3.0, exp2(lod) * 1.2);
        c = mix(c, clLampC(lmH(hid + 1.0)) * 1.2, 1.0 - smoothstep(rad * 0.6, rad * 1.4, length(ho)));
      }
    }
    return c;`,
  '2.09 * 1.25, 0.55 *', `2.09 * ${f(FIT2.mGain)}, 0.55 *`,
  '* lift * 1.8;', `* lift * ${f(FIT2.fGain)};`);

/** CL_LEAF_CODE with the fitted strut and walkway light. */
export const F2_LEAF_CODE = patch(CL_LEAF_CODE,
  'col = clBeam(0.1) *', `col = clBeam(${f(FIT2.sWarm)}) *`,
  '0.69 * 1.1 * near', `0.69 * ${f(FIT2.sGain)} * near`,
  '0.7) * 1.7;', `0.7) * ${f(FIT2.wGain)};`,
  '(0.85 + 0.5 * dots) * 0.6;', `(0.85 + 0.5 * dots) * ${f(FIT2.xWalkG)};`);
