// Shading of the street frontage of OCBC Centre over its daylight response: the stepped reveal of the deep portal,
// the glazing set back inside it, the canopies and the spires.
import { surface, type Surface } from '../_kit/kit';
import { GLAZE, HALL, PORTAL, R } from './plan';

const g = (v: number) => v.toFixed(3);
/** Gains on the reveal, the red frame, the canopies, the spires and the strip under the head of the frame. */
const REVEAL = 0.6, RED = 1.2, CANOPY = 0.85, SPIRE = 0.85, STRIP = 0.5;
/** Falloff along the reveal, contrast of its inner step and shading across the canopy steel. */
const FALLOFF = 0.7, STEP = 0.4, SHADE = 0.8;

/** Inside the tower's own surfaces. */
const FRONT_GEO = /* glsl */`
if (gk >= 31 && gk <= 34) {
  dSolid *= ${g(CANOPY)};
  if (gk == 31) {
    // brushed steel: faces turned aside fall darker and the canopy edge carries a sheen
    vec2 ln = gDir(lmWorldN.xz);
    float vert = step(abs(lmWorldN.y), 0.5);
    float v = clamp((y - ${g(HALL.floor + 3.3)}) / 0.55, 0.0, 1.0);
    float edge = step(${g(HALL.floor + 3.28)}, y) * step(y, ${g(HALL.floor + 3.87)}) * step(abs(lp.x), 9.0) * vert;
    dSolid *= (1.0 - ${g(0.3 * SHADE)} * abs(ln.x) * vert) * mix(1.0, mix(0.78, 1.18, v), edge * ${g(SHADE)});
    dSolid *= 1.0 + ${g(0.12 * SHADE)} * (lmN(vec2((lp.x + lp.y) * 0.8, y * 0.3)) - 0.5);
  }
} else if (gk == 36) {
  // pale disc on the red frame
  dSolid = vec3(1.1) * k; dSun = 0.4; add = vec3(0.12);
} else if (gk == 38) {
  vec2 ln = gDir(lmWorldN.xz);
  dSolid = vec3(0.95, 0.98, 1.04) * (0.45 + 0.55 * max(dot(ln, vec2(-0.45, -0.89)), 0.0) + 0.3 * max(lmWorldN.y, 0.0)) * ${g(SPIRE)} * vLmInfo.y * mix(0.8, 1.0, smoothstep(4.8, 6.5, y));
} else if (gk == 39) {
  // green-grey glazing of the shelters
  float s = lmN(vec2((lp.x + lp.y) * 0.6, y * 0.8));
  dSolid = vec3(0.6, 0.7, 0.7) * (0.75 + 0.5 * s) * vLmInfo.y;
  dSun = 0.4;
}
`;

export const FRONT_REST = /* glsl */`
if (lOn()) {
  vec2 lp = oLocal();
  if (kind > 6.5 && kind < 7.5) {
    // stepped reveal of the portal, falling into shade toward the frame
    bool flatF = abs(lmWorldN.y) > 0.5;
    vec2 ln = gDir(lmWorldN.xz);
    bool face = !flatF && ln.y < -0.5;
    float d = clamp((${g(R)} + lp.y) / ${g(R - PORTAL.frame)}, 0.0, 1.0);
    float k = 1.0 + ${g(FALLOFF)} * (0.5 - d);
    // the face of the inner step catches light; the reveal behind it lies deeper in shade
    if (face) k *= ${g(1 + STEP * 1.4)};
    else if (-lp.y < ${g(PORTAL.stepAt)}) k *= ${g(1 - STEP * 0.8)};
    else k *= 1.0 - ${g(STEP * 0.6)} * exp(-max(-lp.y - ${g(PORTAL.stepAt)}, 0.0) / 0.5);
    vec2 wq = flatF ? lp : face ? vec2(lp.x, hgt) : vec2(lp.y, hgt);
    vec3 st = lStone(wq, dFdx(wq), dFdy(wq)) * ${g(REVEAL)} * k * (flatF ? 0.9 : 1.0);
    // contact shade in the upper corners
    if (!flatF) st *= 1.0 - 0.25 * exp(-max(${g(HALL.top)} - hgt, 0.0) / 1.2);
    else st *= 1.0 - 0.25 * exp(-max(${g(HALL.hw)} - abs(lp.x), 0.0) / 1.2);
    diffuseColor.rgb = vec3(0.5);
    lmScanMask = 0.0; lmOcc = 1.0; lmAO = 1.0;
#ifdef SR_LIT
    srSkyVis = 1.0;
#endif
    vec2 wn = gWorld(vec2(0.0, -1.0));
    normal = normalize((viewMatrix * vec4(normalize(mix(lmWorldN, vec3(wn.x, 0.0, wn.y), 0.7)), 0.0)).xyz);
    fitK = 1.0; fitAmb = st * 2.0; fitDir = st * 2.0 * 0.12; fitSpec = 0.2;
    lMul = vec3(1.0); lHold = 0.6;
  } else if (kind > 7.5 && kind < 8.5) {
    // lacquered panels: a soft fall of light under the head of the reveal
    float k = ${g(RED)} * (1.0 - 0.3 * exp(-max(${g(HALL.top - PORTAL.step)} - hgt, 0.0) / 0.7));
    fitAmb *= k; fitDir *= k; fitAdd *= k;
  } else if (kind > 1.5 && kind < 3.5 && lmU0.w < 50.0 && abs(lp.x) < 18.0 && lp.y > -7.0 && lp.y < 10.0) {
    // glossy strip under the head of the frame, catching the red above it
    float gz = -${g(HALL.glass)}, disp = max(lmDisplay(), 1e-4);
    vec2 q0 = oCross(gz);
    vec2 e = oTo(cameraPosition.xz);
    float sx = (q0.x - e.x) / max(gz - e.y, 1.0);
    const float GW2 = ${g(GLAZE.hw)}, GT = ${g(GLAZE.top)};
    vec3 c = oAdd / disp;
    vec2 w0 = max(fwidth(q0), vec2(0.01));
    float tv = clamp((GT - q0.y) / 0.75, 0.0, 1.0);
    float span = fIn(q0.x, -GW2 + 3.0, GW2 - 0.4, w0.x);
    float tr = fIn(q0.y, GT - 0.75, GT + 1.0, w0.y) * span;
    vec3 sky = fitAt(FIT_REFL, vec2(oFold(0.5 + sx * 0.35 - q0.x / 50.0), 0.15 + tv * 0.3), vec2(w0.x / 25.0, 0.0), vec2(0.0, w0.y / 5.0));
    vec3 tc = mix(vec3(0.30, 0.27, 0.29), sky * 0.8, 0.6) * mix(vec3(1.25, 0.62, 0.68), vec3(1.0, 0.9, 0.94), tv) * ${g(STRIP)};
    c = mix(c, tc, tr);
    c *= 1.0 - 0.7 * span * fIn(q0.y, GT - 0.8, GT - 0.72, w0.y);
    oAdd = c * disp;
  }
}
`;

function swap(src: string, from: string, to: string) {
  if (!src.includes(from)) throw new Error(`ocbc-front: "${from}" missing`);
  return src.replace(from, () => to);
}

/** Puts the frontage's surfaces inside the shading of the remodelled tower. */
export function frontGeo(rest: string): string {
  let s = swap(rest, '  roughnessFactor = 0.6; metalnessFactor = 0.0;', `  vec3 dSolid = vec3(weight);\n  float dSun = sunK;${FRONT_GEO}  roughnessFactor = 0.6; metalnessFactor = 0.0;`);
  s = swap(s, 'vec3 solid = band * weight * gain', 'vec3 solid = band * dSolid * gain');
  return swap(s, 'fitDir = (solid * sunK +', 'fitDir = (solid * dSun +');
}

export interface FrontMats { pale: Surface; spire: Surface; pane: Surface }
let cached: FrontMats | undefined;
/** Surfaces of the frontage, drawn with the tower's own shading. */
export function frontMats(core: Surface): FrontMats {
  const s = (kind: number, color: number) => surface({ color, roughness: 0.6, variation: 0, grime: 0, params: [kind], bake: false, wearClass: false, uber: core.uber });
  return (cached ??= { pale: s(36, 0xe8e4e0), spire: s(38, 0xd8dadc), pane: s(39, 0x7f9292) });
}
