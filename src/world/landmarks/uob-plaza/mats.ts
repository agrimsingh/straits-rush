// Materials and shading for UOB Plaza.
import { extendUber, surface, type BakeSurface, type ScanId, type Surface, type SurfaceSpec } from '../_kit/kit';
import { palette, type Facade, type Palette } from './shared-facade';
import { PHOTO_GLASS, PHOTO_GLASS_LIT, PHOTO_LIT, PHOTO_PARS, PHOTO_POST, PHOTO_REST, photoUniforms } from './photo';
import { PASS } from './plan';
import { FIT_GLASS, FIT_GLASS_PARS, FIT_LAYOUT, FIT_PARS, FIT_POST, FIT_REST, fitLit } from './uob-fit';
import { UF_GLASS, UF_PARS } from './uob-light-front';
import { UL_GLASS_LIT, UL_LIT, UL_PARS, UL_POST, UL_REST, ulSkipDay } from './uob-light';

export const STONE = 0xb8b5af, GLASS = 0x4a555c, WARM = 0xffb878;
/** Neutral street-level light, as in commons-9460898 and commons-133486365. */
const COOL = 0xfff0dc;

// lmU0 on plain surfaces: x kind (1 outdoor, 2 indoor, 3 lamp, 4 paving, 5 frosted glass, 6 painting, 7 screen), y wear or light, z joint pitch, w joint height.
const PARS = /* glsl */`
// One uplight on a ledge at y0: a tight bright foot that widens and fades over reach metres.
float uFan(float y, float x, float y0, float reach, float k) {
  float h = y - y0;
  if (h < 0.0 || h > reach) return 0.0;
  float t = h / reach;
  float spread = mix(2.2, 7.0, sqrt(t));
  float across = exp(-(x * x) / (spread * spread));
  return k * pow(1.0 - t, 1.6) * (0.4 + 0.6 * exp(-t * 3.0)) * mix(0.22, 1.0, across);
}
float uSoft(float y, float c, float r) { float d = (y - c) / r; return exp(-d * d); }
// Fine vertical rain runs.
float uRuns(vec2 p) { return lmN(vec2(p.x * 3.1, p.y * 0.35)) * 0.6 + lmN(vec2(p.x * 9.0, p.y * 0.8)) * 0.4; }
`;

const REST = /* glsl */`
float kind = lmU0.x;
vec2 q = vLmUv;
vec2 qw = max(fwidth(q), vec2(1e-4));
float hgt = vLmWorld.y - 4.0;
float wallK = smoothstep(0.4, 0.8, lmVert);
if (kind > 0.5 && kind < 1.5) {
  // outdoor stone and metal: joints, splash dirt at the foot, worn roughness
  float v = lmN(q * 0.8 + 3.0);
  if (lmU0.z > 0.0) {
    vec2 jc = lmU0.zw, jg = q / jc, jw = qw / jc;
    float j = max(fCov(jg.x, -0.006 / jc.x, 0.006 / jc.x, jw.x), fCov(jg.y, -0.012 / jc.y, 0.012 / jc.y, jw.y));
    float pr = lmH(floor(jg) + 11.0) - 0.5;
    diffuseColor.rgb *= (1.0 - 0.45 * j) * (1.0 + pr * 0.07);
    roughnessFactor += pr * 0.12 + j * 0.2;
  }
  float foot = (1.0 - smoothstep(0.1, 0.7 + 0.5 * v, hgt)) * wallK;
  float streak = smoothstep(0.6, 0.9, uRuns(q)) * wallK * (1.0 - smoothstep(0.1, 0.4, qw.x));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.82, 0.8, 0.77), clamp((foot * 0.7 + streak * 0.3) * lmU0.y, 0.0, 1.0));
  roughnessFactor = clamp(roughnessFactor + (v - 0.5) * 0.12 + foot * 0.1, 0.08, 1.0);
} else if ((kind > 1.5 && kind < 2.5) || kind > 5.5) {
  // interiors, lit by their own fittings. vLmInfo.y scales the light, vLmInfo.z is the ceiling height.
  float top = vLmInfo.z > 0.5 ? vLmInfo.z : 10.0;
  vec3 c = diffuseColor.rgb;
  if (kind < 2.5 && lmU0.z > 0.0) {
    vec2 jc = lmU0.zw, jg = q / jc, jw = qw / jc;
    float j = max(fCov(jg.x, -0.01 / jc.x, 0.01 / jc.x, jw.x), fCov(jg.y, -0.01 / jc.y, 0.01 / jc.y, jw.y));
    c *= (1.0 - 0.4 * j) * (1.0 + (lmH(floor(jg)) - 0.5) * 0.08);
  }
  if (kind < 2.5) {
    LmScan sc = lmScanGrad(LM_SCAN_GRANITE, q / 1.5, lmDu1 / 1.5, lmDu2 / 1.5, 0.6, vec4(0.0));
    c *= sc.albedo;
  } else if (kind < 6.5) {
    // abstract canvas
    vec2 o = floor(vLmWorld.xz / 2.0) * 7.0;
    float n1 = lmN(q * 1.6 + o), n2 = lmN(q * 4.0 + o + 3.0);
    vec3 a1 = mix(vec3(0.42, 0.16, 0.08), vec3(0.1, 0.2, 0.3), lmH(o));
    vec3 a2 = mix(vec3(0.55, 0.45, 0.25), vec3(0.2, 0.3, 0.18), lmH(o + 4.0));
    c = mix(a1, a2, smoothstep(0.4, 0.6, n1)) * (0.7 + 0.5 * n2);
  } else {
    // pierced gilded screen: interlocking rings over a darker backing
    vec2 gq = mat2(0.7071, 0.7071, -0.7071, 0.7071) * q / 0.3;
    vec2 g1 = fract(gq) - 0.5, g2 = fract(gq + 0.5) - 0.5;
    float ring = min(abs(length(g1) - 0.4), abs(length(g2) - 0.4));
    float sw = max(qw.x, qw.y) / 0.3;
    float lace = mix(1.0 - smoothstep(0.05, 0.05 + sw + 0.02, ring), 0.35, smoothstep(0.08, 0.3, sw));
    c *= mix(0.5, 1.2, lace);
  }
  vec2 lp = vLmWorld.xz / 3.0;
  vec2 lc = (fract(lp) - 0.5) * 3.0;
  float d2 = dot(lc, lc);
  float vary = 0.75 + 0.5 * lmH(floor(lp));
  float pool = exp(-d2 / 1.4) * vary;
  float up = lmWorldN.y;
  float shadeK = up < -0.5 ? 0.6 + 0.25 * exp(-d2 / 1.2) * vary
    : up > 0.5 ? 0.8 + 0.35 * pool
    : 0.45 + 0.4 * smoothstep(0.0, top, hgt) + 0.45 * pool * smoothstep(0.0, 6.0, hgt) + 0.15 * lmWorldN.x;
  vec3 lightC = mix(vec3(0.86, 1.0, 0.96), vec3(1.0, 0.93, 0.84), uLmNight);
  float lvl = lmU0.y * vLmInfo.y * shadeK * vLmColor.a * mix(0.26, 0.8, uLmNight);
  totalEmissiveRadiance = c * lightC * lvl * lmDisplay();
  diffuseColor.rgb = c * 0.12;
  roughnessFactor = max(roughnessFactor, 0.4);
  lmOcc = 0.3; lmProbe = 0.0;
#ifdef SR_LIT
  srIndoorMix = 1.0; srWetMask = 0.0; srSkyVis = 0.0; srLocalIrradiance = vec3(0.0);
#endif
} else if (kind > 2.5 && kind < 3.5) {
  float vary = 0.85 + 0.3 * lmH(floor(vLmWorld.xz * 0.7));
  totalEmissiveRadiance = mix(vec3(1.0, 0.95, 0.88), vec3(1.0, 0.88, 0.74), uLmNight) * mix(lmU0.z, lmU0.y, uLmNight) * vary * vLmInfo.y * lmDisplay();
} else if (kind > 3.5 && kind < 4.5) {
  // paving after mapillary-188419393104786: broad pale bands around darker granite fields
  float pitch = 5.0;
  vec2 G = q / pitch, Gw = qw / pitch;
  float band = max(fCov(G.x, -0.12, 0.12, Gw.x), fCov(G.y, -0.12, 0.12, Gw.y));
  vec2 jc = vec2(1.2, 0.6);
  vec2 jg = q / jc, jw = qw / jc;
  float j = max(fCov(jg.x, -0.006, 0.006, jw.x), fCov(jg.y, -0.012, 0.012, jw.y));
  float pr = (lmH(floor(jg) + 5.0) - 0.5) * (1.0 - smoothstep(0.2, 0.6, jw.y));
  float field = lmH(floor(G) + 2.0) - 0.5;
  float wd = (q.x - ${PASS.mid.toFixed(1)} + 1.2 * sin(q.y * 0.08)) / 3.5, walk = exp(-wd * wd);
  float v = lmN(q * 0.35);
  vec3 tone = mix(vec3(0.6, 0.6, 0.6) * (1.0 + field * 0.08), vec3(1.15, 1.14, 1.12), band);
  diffuseColor.rgb *= tone * (1.0 - 0.3 * j) * (1.0 + pr * 0.08 + (v - 0.5) * 0.05 - walk * 0.05);
  roughnessFactor = clamp(roughnessFactor + pr * 0.12 + (v - 0.5) * 0.1 - walk * 0.12, 0.35, 1.0);
} else if (kind > 4.5) {
  // frosted green-grey panes: soft sky sheen by day, faint transmitted light at night
  float pr = lmH(floor(vec2(q.x / 1.8, q.y / 2.0) + vLmWorld.xz * 0.01));
  float g = fract(q.y / 2.0);
  vec3 V = normalize(vViewPosition);
  float fr = pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 3.0);
  vec3 c = vLmColor.rgb * (0.93 + 0.1 * pr) * (0.92 + 0.12 * g);
  diffuseColor.rgb = c;
  roughnessFactor = 0.3 + 0.08 * pr;
  metalnessFactor = 0.1 + 0.25 * fr;
  totalEmissiveRadiance = c * vec3(0.96, 1.0, 0.98) * 0.2 * (1.0 - uLmNight) * lmDisplay()
    + vec3(0.95, 0.95, 0.88) * c * (0.07 + 0.1 * (1.0 - g)) * (0.7 + 0.6 * pr) * vLmInfo.y * uLmNight * lmDisplay();
}
`;

// Clear lobby glass: mostly transparent head-on, mirroring at grazing angles.
const GLASS_CODE = /* glsl */`
vec3 V = normalize(vViewPosition);
float ndv = clamp(abs(dot(lmN0, V)), 0.0, 1.0);
float fres = pow(1.0 - ndv, 3.0);
vec2 cellG = floor(vLmUv / vec2(1.8, 2.4));
float r = lmH(cellG + 3.0);
float a = mix(lmU0.x, lmU0.y, fres) * (0.9 + 0.2 * r) * mix(1.0, 0.6, uLmNight);
if (!gl_FrontFacing) a *= 0.5;
// a dim suggestion of the street opposite where no local probe covers the pane
vec3 R = inverseTransformDirection(reflect(-V, lmN0), viewMatrix);
float az = atan(R.z, R.x);
float skyline = 0.25 + 0.35 * lmN(vec2(az * 5.0, 1.0));
float sky = smoothstep(skyline - 0.04, skyline + 0.04, R.y);
float trees = 1.0 - smoothstep(0.05, 0.2 + 0.1 * lmN(vec2(az * 14.0, 4.0)), R.y);
vec3 fake = mix(vec3(0.1, 0.11, 0.11), vec3(0.45, 0.5, 0.54), sky);
fake = mix(fake, vec3(0.07, 0.1, 0.06), trees * 0.8);
fake *= (1.0 - lmProbe) * (1.0 - uLmNight) * lmU0.z * (0.6 + 0.4 * fres);
diffuseColor.rgb = vLmColor.rgb;
diffuseColor.a = clamp(a, 0.0, 0.9);
roughnessFactor = 0.05 + 0.03 * r;
metalnessFactor = 0.7;
normal = normalize(lmN0 + (lmTg * (r - 0.5) + lmBt * (fract(r * 7.3) - 0.5)) * 0.01);
totalEmissiveRadiance = fake * (0.5 + 1.2 * fres) * lmDisplay();
lmAO = 1.0; lmOcc = 1.0;
`;

export interface Grid { cell: [number, number]; fill: [number, number]; centre: number; shift: number; skin: Surface; jamb: Surface; glass: Surface }
/** Facade surfaces that can carry modelled relief. */
export const GRIDS = new Map<Surface, Grid>();

/** Tower shading carried by the same material. */
export interface MatsHook {
  id: string; pars: string; layout: string; post: string; lit: string;
  photo: (glsl: string) => string;
  take: (p: Palette, base: Facade) => void;
  /** Daylight layer over uob-light-front.ts. */
  day: { pars: string; layout: string; post: string; rest: string; lit: string; glassPars: string; glass: string; retune: (glsl: string) => string };
}

function make(h: MatsHook) {
  const d = h.day;
  const P = palette(h.id, h.layout + d.layout + FIT_LAYOUT, 16, PARS + h.pars + h.photo(PHOTO_PARS) + d.retune(UL_PARS) + d.pars + FIT_PARS, { post: ulSkipDay(h.post + h.photo(PHOTO_POST), 't4.x < 0.5') + d.retune(UL_POST) + d.post + FIT_POST, rest: REST + ulSkipDay(PHOTO_REST, 'kind > 0.5 && kind < 1.5 && t0.y < 0.2') + UL_REST + d.rest + FIT_REST, lit: PHOTO_LIT + h.lit + fitLit(UL_LIT) + d.lit, uniforms: photoUniforms });
  const glassPass = extendUber({ id: 'uob-plaza-glass', pass: 'glass', code: GLASS_CODE + PHOTO_GLASS + UF_GLASS + d.glass + FIT_GLASS, pars: PHOTO_PARS + UF_PARS + d.glassPars + FIT_GLASS_PARS, lit: PHOTO_GLASS_LIT + UL_GLASS_LIT, uniforms: photoUniforms });
  const granite = { scan: 'granite' as ScanId, scanScale: 1.6, scanStrength: 0.7, scanMacro: 0.5 };
  const base: Facade = { wall: STONE, glass: GLASS, cell: [2.7, 4], fill: [0.6, 0.44], centre: 0.52, recess: 0.45, rough: 0.62, reflect: 0.5, joints: [2, 3], lit: 0.2, cluster: 3, glow: 0.9, flood: WARM, variation: 0.5, light: 0xffdcb0, light2: 0xd8e4f4, surface: { ...granite, bake: { light: 0.15, density: 0.25 } } };
  const none = { color: 0, intensity: 0 };
  const out = (color: number, o: SurfaceSpec & { wear?: number; joint?: [number, number]; glowK?: number; keep?: number; trim?: boolean; tint?: number } = {}) => {
    const { wear = 0.6, joint = [0, 1], glowK = 0.5, keep = 0.3, trim, tint = COOL, ...rest } = o;
    const bake: BakeSurface = { keep, ao: 0.75, emit: none, ...(trim ? { inherit: true, opacity: 0.5 } : {}), ...(rest.bake || {}) };
    return P.wash({ color, roughness: 0.6, variation: 0.12, grime: 0, ...rest, bake, params: [1, wear, joint[0], joint[1]] }, tint, glowK);
  };
  const inside = (color: number, k = 1, joint: [number, number] = [0, 1], rough = 0.6, kind = 2) =>
    P.s({ color, roughness: rough, variation: 0.1, grime: 0, wet: 0, params: [kind, k, joint[0], joint[1]], bake: false });
  const stoneSpec = { ...granite, joint: [1.3, 1.0] as [number, number], roughness: 0.6 };
  const metal = { scan: 'metal-brushed' as ScanId, scanStrength: 0.5, scanMacro: 0.3, metalness: 0.75, roughness: 0.32, wear: 0.3, trim: true, glowK: 0.1 };
  h.take(P, base);
  return {
    link: P.f({ wall: 0x9a9ea0, glass: 0x56636c, cell: [1.5, 2], fill: [0.94, 0.92], recess: 0, metal: 0.4, rough: 0.4, reflect: 0.7, lit: 0.2, cluster: 4, glow: 0.25, surface: { bake: false } }),
    cap: P.wash({ color: 0xa9adb0, pattern: 'panels', cell: [1.6, 1.2], roughness: 0.45, metalness: 0.45, variation: 0.15, bake: false }, WARM, 0.6),
    lobby: P.f({ wall: 0x9a9894, glass: 0x56665f, cell: [3.2, 6.5], fill: [0.7, 0.9], recess: 0, rough: 0.5, reflect: 0.5, lobby: true, lit: 1, cluster: 6, glow: 0.14, day: 0.15, light: 0xfff0dc, light2: 0xfff0dc, surface: { bake: false } }),
    pod: P.f({ ...base, cell: [4.4, 5], fill: [0.48, 0.42], centre: 0.66, joints: [4, 4], lit: 0.35, cluster: 2, glow: 0.6, tag: 2, surface: { ...granite, bake: { light: 0.4, density: 0.8 } } }),
    hall: P.f({ wall: 0x8a8884, glass: 0x4e5c5a, cell: [2.4, 3], fill: [0.95, 0.95], recess: 0, metal: 0.4, rough: 0.4, reflect: 0.55, lobby: true, lit: 1, cluster: 4, glow: 0.1, day: 0.2, light: 0xfff0dc, light2: 0xe8f0ff, surface: { bake: false } }),
    skylight: P.f({ wall: 0x9aa0a4, glass: 0x58646c, cell: [1.5, 3], fill: [0.93, 0.93], recess: 0, lit: 0.25, cluster: 4, glow: 0.22, reflect: 0.7, surface: { bake: false } }),

    // granite at street level, lit only by the baked fittings
    clad: out(0xc2bdb5, { ...stoneSpec, joint: [1.2, 1.1], glowK: 0.06, keep: 0.5 }),
    stone: out(STONE, { ...stoneSpec, glowK: 0.12, keep: 0, tint: WARM }),
    trim: out(0xaeaaa3, { scan: 'cast-stone', scanStrength: 0.6, scanMacro: 0.4, roughness: 0.6, glowK: 0.08, keep: 0.5, trim: true }),
    course: out(0x8a8986, { ...granite, roughness: 0.55, glowK: 0.06, keep: 0, trim: true }),
    step: out(0xc4c0b9, { ...granite, joint: [1.5, 3], roughness: 0.55, glowK: 0.06, keep: 0, wear: 0.4 }),
    plinth: out(0xa8a59f, { ...granite, joint: [1.2, 0.6], roughness: 0.5, glowK: 0.06, keep: 0, wear: 0.8 }),
    darkStone: out(0x3e3f40, { ...granite, roughness: 0.38, glowK: 0.1, keep: 0, wear: 0.5, trim: true }),
    reveal: out(0x4c5254, { roughness: 0.3, metalness: 0.4, glowK: 0.2, keep: 0.4, trim: true }),
    soffit: out(0xa9acad, { scan: 'metal-painted', scanStrength: 0.4, scanMacro: 0.3, joint: [1.2, 1.2], roughness: 0.6, glowK: 0.3, keep: 0.3, wear: 0 }),
    roof: P.s({ color: 0x6f6c67, pattern: 'concrete', cell: [4, 4], scan: 'membrane', bake: { density: 0.3 } }),
    bandDark: P.s({ color: 0x454a50, pattern: 'louvres', cell: [3, 0.4], fill: [0.45, 1], bake: { inherit: true } }),
    red: P.s({ color: 0xa3302f, roughness: 0.55, variation: 0.05, glow: { mode: 'emit', color: 0xff3020, intensity: 1.0 }, bake: false }),
    metal: out(0x9c9d9b, metal),
    frame: out(0x9a958c, { ...metal, metalness: 0.6, roughness: 0.36 }),
    darkMetal: out(0x3a3b3c, { scan: 'metal-painted', scanStrength: 0.5, metalness: 0.3, roughness: 0.5, trim: true, glowK: 0.2, wear: 0.3 }),
    plant: P.s({ color: 0x77797a, pattern: 'louvres', cell: [4, 0.35], bake: { density: 0.5 } }),
    pave: P.wash({ color: 0xb4b1ab, roughness: 0.66, variation: 0.05, grime: 0, scan: 'granite', scanStrength: 0.6, scanMacro: 0.3, params: [4], bake: { keep: 0.2, emit: none, density: 0.8 } }, COOL, 0.05),
    soil: P.s({ color: 0x3d3a2c, pattern: 'concrete', cell: [1, 1], roughness: 0.95, bake: { inherit: true } }),
    gravel: out(0x8a867e, { scan: 'concrete', scanScale: 0.4, roughness: 0.95, glowK: 0.05, keep: 0, wear: 0 }),
    mark: P.s({ color: 0xb89a50, roughness: 0.7, glow: { mode: 'emit', color: 0xffb040, intensity: 0.4 }, bake: false }),
    lamp: P.s({ color: 0xcfcac0, roughness: 0.5, params: [3, 2.0, 0.2], bake: { density: 0, opacity: 0 } }),
    bulb: P.s({ color: 0xcfcac0, roughness: 0.5, params: [3, 2.2, 1.2], bake: false }),

    // interiors
    inWall: inside(0x8a8a86, 0.75, [1.5, 1.0]),
    inDark: inside(0x44484a, 0.75, [1.2, 2.4], 0.4),
    inFloor: inside(0x8e8c88, 0.75, [1.2, 1.2], 0.4),
    inCeil: inside(0x9a9c9a, 0.6, [1.2, 1.2]),
    inGold: inside(0x807660, 1.1, [0, 1], 0.5, 7),
    inArt: inside(0x806050, 1.1, [0, 1], 0.7, 6),
    inFabric: inside(0x55595a, 0.9),
    inLeaf: inside(0x3c4a30, 1.0),
    inSteel: inside(0x8a8c8c, 0.8, [0, 1], 0.4),
    inYellow: inside(0x9a8a58, 1.0),
    inBlue: inside(0x3c6a90, 1.1),
    frost: P.s({ color: 0x7f8c87, roughness: 0.25, variation: 0, grime: 0, params: [5], bake: { inherit: true, opacity: 1, keep: 1 } }),

    // clear glass in its own transparent pass: [head-on alpha, grazing alpha, stand-in reflection]
    clear: surface({ color: 0x6f8480, roughness: 0.06, metalness: 0.7, opacity: 0.2, variation: 0, grime: 0, uber: glassPass, params: [0.12, 0.7, 0.6] }),
    veil: surface({ color: 0x5c6a68, roughness: 0.08, metalness: 0.7, opacity: 0.3, variation: 0, grime: 0, uber: glassPass, params: [0.2, 0.7, 0.8] }),
  };
}
export type Mats = ReturnType<typeof make>;
export const matsWith = (h: MatsHook): Mats => make(h);
