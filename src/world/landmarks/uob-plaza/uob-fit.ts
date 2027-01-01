// Morning daylight on UOB Plaza fitted to commons-142648329, the photograph taken from the river at this hour:
// cool neutral granite, blue-grey shade, and glazing that holds more sky, lighter and bluer with height.
// Laid over uob-light-front.ts and uob-geo-relief.ts.
import { POD } from './plan';

/** Fitted look. Each entry is one vec4 in the shader. */
const FIT: Record<string, [number, number, number, number]> = {
  // on, share up close, share from afar, share of the earlier warmth removed
  mode: [1.00, 0.90, 1.00, 0.80],
  // granite tint, gain on granite
  stone: [0.99, 1.0, 1.0, 1.0],
  // tint of shaded granite, gain on shaded granite
  shade: [0.88, 1.00, 1.13, 1.05],
  // glass / stone low down, high up, share of the fitted glass, how far glass follows the face light
  glass: [0.19, 0.30, 0.85, 0.60],
  // glass tint, spread between panes
  gtint: [0.73, 1.00, 1.32, 0.40],
  // chamfer glass / stone on the dark side, on the sky side, share, storey lines
  strip: [0.30, 0.42, 0.85, 0.30],
  // gain on link glass, on bow glass, on podium glass, shrink of openings from afar
  other: [1.6, 1.8, 0.9, 0.04],
  // gain on hall glass, on lobby glass, on soffit, gain on reveals
  low: [1.3, 1.0, 1.2, 1.2],
  // height where glass starts to brighten, where it is brightest, contrast kept in the earlier glass, lift of recessed faces
  misc: [20, 160, 0.4, 0.5],
  // glass gain up close, share of the glass tint up close, share of the shade tint up close, gain on lit granite
  near: [1.35, 0.70, 0.60, 1.00],
};
const KEYS = Object.keys(FIT);
const U = (k: string) => `FT_${k.toUpperCase()}`;
const TABLE = KEYS.map((k) => `const vec4 ${U(k)} = vec4(${FIT[k].map((v) => v.toFixed(3)).join(', ')});`).join('\n');

const g = (v: number) => v.toFixed(3);

const SHARED = /* glsl */`
${TABLE}
float ftW() { return ${U('mode')}.x * ufW * ufDay() * mix(${U('mode')}.y, ${U('mode')}.z, ufFar()); }
vec3 ftStreet(vec3 c, vec2 lp) {
  bool hall = lp.x > 50.0 && lp.x < 88.5;
  return c * mix(1.0, hall ? ${U('low')}.x : ${U('low')}.y, ftW());
}
`;

export const FIT_PARS = SHARED + /* glsl */`
float ftOn = 0.0;
vec3 ftG = vec3(0.0);   // fitted glass relative to plain granite
float ftGM = 0.0;       // share of that glass
float ftS = 0.0;        // -1 shade .. 1 light
void ftShape(vec2 n, float ny) {
  float wk = 1.0 - smoothstep(0.5, 0.8, abs(ny));
  ftS = ufSide(n) * wk;
  // take back the warmth added by the layer below
  gfTint = mix(gfTint, vec3(1.0), ${U('mode')}.w * ftOn);
}
`;

/** Runs in the layout, after GF_LAYOUT. */
export const FIT_LAYOUT = /* glsl */`
if (uLmNight < 0.5 && fTag > 10.5 && fTag < 14.5 && lmU0.x < 0.5 && fill.y > 0.1) fill -= ${U('other')}.w * vec2(1.0, 0.6) * ${U('mode')}.x * ${U('mode')}.z * ufDay();
`;

export const FIT_POST = /* glsl */`
ftOn = ftW();
if (ftOn > 0.0) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  float y = vLmWorld.y - 4.0;
  if (t4.x > 0.5) ufC = ftStreet(ufC, lp);
  else {
    vec4 G = ${U('glass')}, T = ${U('gtint')}, S = ${U('strip')}, O = ${U('other')}, M = ${U('misc')};
    bool jamb = lmU0.y > 0.5, pod = abs(gFam - 15.0) < 0.5, strip = abs(gFam - 18.0) < 0.5;
    bool stoneF = t0.y < 0.2;
    float along = pAlong(lp, n);
    float res = 1.0 - smoothstep(0.3, 0.85, max(w.x, w.y));
    float up = smoothstep(M.x, M.y, y);
    vec3 tint = mix(vec3(1.0), T.rgb / ufL(T.rgb), mix(${U('near')}.y, 1.0, ufFar()));
    float gn = mix(${U('near')}.x, 1.0, ufFar());
    ftShape(n, lmWorldN.y);
    if (jamb) ulA *= mix(1.0, ${U('low')}.w, ftOn);
    if (gFam > 10.5 && gFam < 15.5 && !jamb && !pod) {
      // ease the extra shade in the folds of Plaza One
      UlF F = ulFace(lp, n, y);
      if (F.two < 0.5 && F.tier < 0.5 && (F.kind == 0.0 || F.kind == 4.0)) gfK *= 1.0 + 0.3 * M.w * ftOn;
    }
    if (stoneF && !jamb && fill.y > 0.1 && ulG > 0.0) {
      float field = lmN(vec2(along / 40.0, y / 60.0) + n.x * 3.0 + n.y * 5.0) - 0.5;
      float run_ = lmH(grp + 91.0) - 0.5, one = lmH(sid + 37.0) - 0.5;
      float lvl = mix(G.x, G.y, up) * exp((field * 1.6 + (run_ + one * 0.6) * mix(0.5, 1.0, res)) * T.w);
      // soft shade under the head
      lvl *= mix(0.95, mix(0.7, 1.1, smoothstep(0.0, 0.6, 1.0 - pf.y)), res);
      if (pod) lvl *= O.z;
      ftG = tint * lvl * gn; ftGM = G.z * ftOn;
    } else if (strip) {
      float sky = smoothstep(-0.2, 0.9, dot(n, ufKey()));
      float rf = 0.8 + 0.4 * lmN(vec2(along / 20.0 + n.x * 4.0, y / 50.0));
      float row = fCov(y / 4.0, 0.0, 0.2, fw.y / 4.0);
      ftG = tint * gn * mix(S.x, S.y, sky) * rf * mix(0.85, 1.2, up) * (1.0 - S.w * row);
      ftGM = S.z * ftOn;
    } else if (gFam < 0.5 && !stoneF && ufGM > 0.0) {
      bool bow = abs(lp.x - ${g((POD.x0 + POD.x1) / 2)}) < 10.5 && y > ${g(POD.top)};
      ufG *= mix(vec3(1.0), mix(vec3(1.0), tint, 0.6) * (bow ? O.y : O.x), ftOn);
    }
  }
}
`;

export const FIT_REST = /* glsl */`
ftOn = ftW();
if (ftOn > 0.0) {
  vec2 lp = pLoc(vLmWorld.xz), n = normalize(pRot(lmWorldN.xz) + 1e-5);
  if (kind > 4.5 && kind < 5.5) ufC = ftStreet(ufC, lp);
  else if (ufR > 0.0) ufC *= mix(1.0, ${U('low')}.z, ftOn);
  else if (ulMix > 0.0) ftShape(n, lmWorldN.y);
}
`;

const LIT = /* glsl */`
  if (ftOn > 0.0) {
    vec4 A = ${U('stone')}, B = ${U('shade')};
    float sl = ulL(stoneC);
    vec4 N = ${U('near')};
    float dk = clamp(-ftS * 1.1 + 0.1, 0.0, 1.0) * mix(N.z, 1.0, farK);
    vec3 c = mix(stoneC, vec3(sl), ${U('mode')}.w) * A.rgb * A.w * mix(vec3(1.0), B.rgb * B.w, dk) * mix(1.0, N.w, max(ftS, 0.0));
    stoneC = mix(stoneC, c, ftOn);
    if (ftGM > 0.0) {
      // plain granite under the light of a half-lit face
      float E0 = e / max(ulK, 0.05) * 1.6 * mix(1.0, UF_GAINF, farK);
      float E = e * ufE;
      vec3 gc = ftG * 0.46 * E0 * pow(max(E / E0, 0.05), ${U('glass')}.w);
      // keep some of the earlier variation
      float was = ulL(glassC) / max(ulL(gc), 1e-4);
      gc *= pow(clamp(was * 2.2, 0.6, 1.8), ${U('misc')}.z);
      glassC = mix(glassC, gc, ftGM);
    }
  }
`;
const AT = 'vec3 outC = mix(stoneC, glassC, ulG) / ex * ulMix;';
export const fitLit = (src: string) => {
  if (!src.includes(AT)) throw new Error('uob-fit: no match in UL_LIT');
  return src.replace(AT, () => LIT + AT);
};

export const FIT_GLASS_PARS = SHARED;
export const FIT_GLASS = /* glsl */`
if (ufR > 0.0 && ftW() > 0.0) ufC = ftStreet(ufC, pLoc(vLmWorld.xz));
`;
