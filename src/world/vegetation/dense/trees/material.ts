import * as THREE from 'three';
import { CITY_VERTEX_PARS } from '../../../../render/lighting/city/glsl';
import { SR_GLSL, extendMaterial, lookTuning } from '../../../../render/lighting/shared';

export const TREE_TEXELS = 8;
export const PROTO_TEXELS = 20;
export const GRID = 16;
/** Template rows above this share of the grid belong to the crown. */
export const KNEE = 0.75;

const v4 = (x: number, y: number, z: number, w: number) => ({ value: new THREE.Vector4(x, y, z, w) });

export function makeUniforms(albedo: THREE.Texture, form: THREE.Texture, trees: THREE.Texture, protos: THREE.Texture, grid: THREE.Texture, grain: THREE.Texture) {
  return {
    tAlb: { value: albedo }, tForm: { value: form }, tTrees: { value: trees }, tProtos: { value: protos }, tGrid: { value: grid }, tGrain: { value: grain },
    /** x sun gain, y sky gain, z transmission, w contrast of the photograph */
    tA: v4(1.25, 1.3, 0.8, 1.12),
    /** x saturation, y lamp gain, z night fill, w overall gain */
    tB: v4(0.7, 1.4, 0.08, 1.0),
    /** rgb tint, w self-shadow floor */
    tC: v4(0.88, 1, 1.1, 0.2),
    /** rgb night fill colour, w lamp rolloff */
    tD: v4(1.0, 0.95, 0.8, 0.8),
    /** x raggedness of lobe edges, y outward reach of lobes, z share of crown normal on lobes, w warmth of lit leaves */
    tE: v4(1.0, 0.35, 0.6, 0.4),
    /** x depth, y lobe size, z ring, w core scale */
    tS: v4(0.5, 1.0, 0.64, 0.95),
    /** x, y distances over which lobes fold away; z crease level below which sunlight passes through a crown; w depth of the crown's shadow */
    tL: v4(70, 110, -1.3, 0.9),
    /** x shoulder on sunlit leaves, y bounce of sunlight into the crown, z extra sky fill at low sun, w bounce kept in shade */
    tG2: v4(2.4, 0.07, 0.35, 0.6),
    /** x interior shade, y night gain, z night saturation, w self-shadow strength */
    tK: v4(0.5, 1.0, 0.8, 1.3),
    /** x share of the core's turn taken from the view axis, y green in sunlit leaves, z size of lobes under floodlights, w night shoulder */
    tF: v4(0.6, 0.8, 0.72, 13.0),
    /** Night: x field gain, y spill around lamps, z garden uplights, w lamp light reaching up into tall crowns */
    tQ: v4(1.0, 0.6, 4.0, 0.5),
    /** Night: x warmth of lamp light, y saturation of lamp-lit leaves, z light caught from the road side, w night sky gain */
    tM: v4(0.9, 0.9, 0.5, 1.0),
    // Grade of the lit leaves by day and under street lamps, garden lamps and circuit floodlights:
    // x gain, y contrast, z saturation, w shift from yellow to blue-green.
    tT0: v4(1.04, 1.06, 1.06, 0.0),
    tT1: v4(0.62, 0.9, 0.6, 0.05),
    tT2: v4(1.0, 0.95, 0.7, -0.1),
    tT3: v4(1.0, 1.0, 0.9, 0.0),
    /** x strength of close-up leaf grain, y how tightly lamp light is confined to one part of a crown, z metres per repeat of the grain, w fill under street lamps */
    tR: v4(0.8, 1.0, 4.5, 0.6),
    /** Night: x size of the lit pocket in a garden crown, y fill in gardens, z contrast between clumps under lamps, w sky falling on crown tops */
    tN2: v4(0.75, 1.0, 0.5, 0.3),
    /** Day: x light scattered forward through backlit crowns, y lift of the deepest shade, z desaturation in that shade; w response to authored garden light */
    tU: v4(0.2, 0.9, 0.4, 0.22),
    /** Circuit floodlights: x gain of the nearest bank, y share of the field's own light, z contrast between the lit and shaded sides, w fill */
    tW: v4(2.4, 0.12, 1.0, 0.9),
    /** Circuit floodlights: x light left on undersides, y breakup into small leaf groups, z shoulder, w share of city lamps. */
    tW2: v4(0.3, 0.85, 9.0, 0.25),
    /** Garden: x share of trees with a stand-in uplight, y light on their trunks, z share of the path lamps' light, w share of city lamps */
    tN3: v4(0.45, 1.3, 0.8, 0.8),
  };
}
export type TreeUniforms = ReturnType<typeof makeUniforms>;

const VPARS = /* glsl */ `
${SR_GLSL}
uniform highp sampler2D tTrees; uniform highp sampler2D tProtos; uniform sampler2D tGrid;
uniform vec4 tS; uniform vec4 tL; uniform vec4 tQ; uniform vec4 tR; uniform vec4 tK; uniform vec4 tF;
attribute vec4 aTpl; attribute float aTree;
varying vec4 vT; varying vec4 vInfo; varying vec4 vCut; varying vec4 vX;
// attribute vec4 dtI3: marker read by the garden light kit
vec3 tOut = vec3(0.0, 1.0, 0.0);
vec4 tTree(int k) { int i = int(aTree + 0.5); return texelFetch(tTrees, ivec2((i % 256) * ${TREE_TEXELS} + k, i / 256), 0); }
vec4 tProto(int p, int k) { return texelFetch(tProtos, ivec2(k, p), 0); }
vec4 tG(int p, vec2 uv) {
  vec2 c = (vec2(p % 8, p / 8) * ${GRID}.0 + clamp(uv * ${GRID}.0, 0.5, ${GRID - 0.5})) / vec2(${GRID * 8}.0);
  return textureLod(tGrid, c, 0.0);
}
float tHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
`;

// aTpl: xy position in the part, z part (-1 core, >= 0 lobe). Casters use z 0 for the upright trunk and limbs and 2 for the crown.
const PLACE = /* glsl */ `
vec4 i0 = tTree(0), i1 = tTree(1), i2 = tTree(2), i3 = tTree(3), i4 = tTree(4), i5 = tTree(5), i6 = tTree(6);
int pi = int(i0.w + 0.5);
vec4 rect = tProto(pi, 0), shp = tProto(pi, 1), crn = tProto(pi, 2), ax = tProto(pi, 3);
// shp: base, clear, bottom, top. ax: axis offset at its top, axis top v, palm, 0.
float sx = i1.x, sy = i1.y, knee = i1.z, flip = i1.w;
#define TY(v) (((v) >= shp.y ? (shp.z - (v)) / max(shp.z - shp.y, 1e-3) * knee : knee + (shp.y - (v)) * sy) - 0.15)
#define TAX(v) (ax.x * clamp((shp.z - (v)) / max(shp.z - ax.y, 0.05), 0.0, 1.0) * sx)
float cy = TY(crn.y), radX = crn.z * sx, radY = crn.w * sy;
vec2 home = i3.xy;
vec3 lean = vec3(i4.y, 0.0, i4.z);
vec3 centre = i0.xyz + vec3(home.x, 0.0, home.y) * TAX(crn.y) * flip + vec3(0.0, cy, 0.0) + lean;
float depth = min(radX, radY * 1.5) * tS.x * mix(1.0, 0.6, ax.z);
vec2 tTo = srMainCam.xz - centre.xz; float tDist = length(tTo); tTo /= max(tDist, 1e-3);
float grow = i3.w > 0.5 ? 1.0 - smoothstep(tL.x, tL.y, tDist) : 0.0;
vec2 tuv = vec2(0.0), face = tTo; float mir = flip, mode = 0.0, shade = 1.0;
vec3 tSolid = centre;
vCut = vec4(0.0); vX = vec4(-100.0, 100.0, sy / rect.w, i3.z);
vec2 sheetUv = vec2(aTpl.x, aTpl.y < ${KNEE} ? aTpl.y / ${KNEE} * shp.y : shp.y + (aTpl.y - ${KNEE}) / ${1 - KNEE} * (1.0 - shp.y));
#ifdef T_CASTER
// Follow the light of this shadow pass, also where a stretch turns the sun.
vec3 sun = normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
vec2 hz = sun.xz / max(length(sun.xz), 1e-3), across = vec2(hz.y, -hz.x);
if (aTpl.z > 1.5) {
  // The crown's own outline, turned to face the light and as deep as the crown it stands for.
  tuv = vec2(aTpl.x, aTpl.y * min(shp.y + crn.w * 0.15, 1.0));
  float o = TAX(tuv.y), y = TY(tuv.y), x = ((tuv.x - shp.x) * sx - o) * flip;
  vec3 r3 = vec3(across.x, 0.0, across.y), u3 = normalize(cross(sun, r3));
  float el = clamp(sun.y, 0.0, 1.0), deep = radX * tL.w;
  float ext = sqrt(radY * radY * (1.0 - el * el) + deep * deep * el * el) / max(radY, 0.1);
  vec3 at = i0.xyz + vec3(home.x, 0.0, home.y) * o * flip + vec3(0.0, cy, 0.0) + lean;
  tSolid = at + r3 * x + u3 * (y - cy) * ext;
  // Keep the sheet above the ground by sliding it along the light, which leaves the shadow where it is.
  tSolid += sun * max(0.0, (i0.y + 0.5 - tSolid.y) / max(el, 0.2));
  vCut = vec4(x / max(radX, 0.5), (y - cy) / max(radY, 0.5), i3.z, 0.0); mode = 3.0;
} else {
  // Trunk and limbs stand upright across the light, rooted below the ground so the shadow meets the foot.
  tuv = sheetUv;
  if (aTpl.y > 0.99) tuv.y = shp.z;
  float o = TAX(tuv.y), y = TY(tuv.y), x = ((tuv.x - shp.x) * sx - o) * flip;
  float foot = 1.0 - smoothstep(0.0, 1.5, y);
  x *= mix(i6.y, 1.0, smoothstep(knee * 0.5, knee, y)) * (1.0 + 0.25 * foot);
  if (aTpl.y > 0.99) y -= 0.6;
  vec2 w = home * o * flip + across * x;
  tSolid = i0.xyz + vec3(w.x, y, w.y) + lean * smoothstep(knee * 0.85, cy + radY * 0.3, y);
  // A small step toward the light offsets the receiver's bias at the foot.
  tSolid += sun * 0.15 * foot;
}
transformed = tSolid;
#else
if (aTpl.z < 0.0) {
  tuv = sheetUv;
  // Taking part of the turn from the view axis keeps the core steadier as the kart drives past.
  vec2 back = vec2(viewMatrix[0][2], viewMatrix[2][2]);
  float bl = length(back); back /= max(bl, 1e-3);
  float steady = tF.x * smoothstep(0.35, 0.7, bl) * smoothstep(0.1, 0.5, dot(back, tTo)) * (srSecondary > 0.5 ? 0.0 : 1.0);
  face = normalize(mix(tTo, back, steady));
  vec2 r = vec2(face.y, -face.x);
  float o = TAX(tuv.y), y = TY(tuv.y), x = ((tuv.x - shp.x) * sx - o) * flip;
  float up = clamp((y - knee) / max(2.0 * radY, 0.5), 0.0, 1.0);
  float k = 1.0 + (tS.w - 1.0) * grow * smoothstep(knee - radY * 0.3, cy, y);
  // Each tree carries its weight higher or lower in the crown.
  float prof = 1.0 - 0.18 * max(-i5.z * (up - 0.45) * 2.0, 0.0) * smoothstep(0.0, 0.25, up);
  x *= k * prof * mix(i6.y, 1.0, smoothstep(knee * 0.5, knee, y)); y = knee + (y - knee) * k;
  float z = tG(pi, tuv).g * 1.2 * depth * k;
  vec3 flat_ = i0.xyz + vec3(home.x, 0.0, home.y) * o * flip + vec3(r.x * x, y, r.y * x) + lean * smoothstep(knee * 0.85, cy + radY * 0.3, y);
  // Low foliage that would hang over the racing surface is trimmed away in the fragment shader.
  if (i6.x > 0.0) vX.xy = vec2(dot(flat_.xz - i0.xz, i5.xy) - i6.x, flat_.y - i0.y - i4.w);
  tSolid = flat_ + vec3(face.x, 0.0, face.y) * z;
  // Slide along the view ray so the inflated form keeps the photograph's outline.
  vec3 ray = flat_ - srMainCam;
  float along = max(-dot(ray.xz, tTo), 1.0);
  transformed = srMainCam + ray * (1.0 - min(z / along, 0.3));
  shade = mix(1.0, 0.8, grow);
} else {
  // Lobes anchored around the crown give it a fixed volume.
  mode = 2.0;
  float n = aTpl.z, sd = i3.z;
  int li = int(mod(floor(tHash(sd) * 8.0) + n * 3.0 + floor(n / 8.0), 8.0));
  vec4 lb = tProto(pi, 4 + li * 2), lo = tProto(pi, 5 + li * 2);
  float h1 = tHash(sd + n * 1.7), h2 = tHash(sd + n * 3.1 + 5.0), h3 = tHash(sd + n * 5.3 + 9.0);
  float loose = i5.w;
  float az = sd * 6.283 + n * 2.4 + (h3 - 0.5) * (0.5 + 0.9 * loose);
  float up = mix(-0.3, 0.85, fract(n * 0.618 + h1 * (0.3 + 0.5 * loose)));
  vec2 dirA = vec2(cos(az), sin(az));
  // One side of each crown reaches further out.
  float side = dot(dirA, lean.xz / max(length(lean.xz), 1e-3));
  float h4 = tHash(sd + n * 7.9 + 2.0);
  float ring = radX * tS.z * (0.8 + h2 * 0.32) * (1.0 + 0.15 * side) * (1.0 + i5.z * 0.3 * up) * sqrt(1.0 - up * up * 0.7);
  vec3 at = centre + vec3(dirA.x * ring, up * radY * 0.85 - side * 0.12 * radY, dirA.y * ring);
  mir = h3 < 0.5 ? -1.0 : 1.0;
  // Under floodlights lobes are smaller and more uneven.
  float s = tS.y * mix(0.62 + h1 * 0.6, tF.z * (0.45 + h1 * 0.9), loose) * (n < i3.w && lb.z > 0.0 ? grow : 0.0);
  float asp = mix(mix(0.85, 1.3, h4), mix(0.7, 1.6, h4), loose);
  // Lobes stay inside the layout's crown.
  vec2 off = at.xz - i0.xz - home * TAX(crn.y) * flip;
  float lim = max(i6.z - lb.z * sx * s * asp * 0.9, 0.0), ol = length(off);
  if (ol > lim) at.xz -= off * (1.0 - lim / ol);
  if (i4.w > 0.0) {
    float lh = lb.w * sy * s * 1.2, lw = lb.z * sx * s * 1.4;
    if (i6.x <= 0.0) at.y = max(at.y, i0.y + i4.w + lh);
    else if (at.y - lh < i0.y + i4.w) at.xz -= i5.xy * max(0.0, dot(at.xz - i0.xz, i5.xy) + lw - i6.x);
  }
  vec2 q = (aTpl.xy * 2.0 - 1.0) * 1.3;
  tuv = clamp(lb.xy + q * lb.zw, 0.0, 1.0);
  vec2 c = (tuv - lb.xy) / max(lb.zw, vec2(1e-4));
  vec3 to = srMainCam - at; float d3 = max(length(to), 1e-3); to /= d3;
  face = to.xz / max(length(to.xz), 1e-3);
  vec3 r = vec3(face.y, 0.0, -face.x);
  // Tilt part of the way toward a viewer below or above.
  vec3 u3 = normalize(mix(vec3(0.0, 1.0, 0.0), cross(to, r), 0.7));
  // Sprays differ in proportion and lean, so no two lobes share an outline.
  float roll = (h2 - 0.5) * (0.7 + 0.8 * loose);
  vec2 e2 = vec2(c.x * lb.z * sx * mir * asp, -c.y * lb.w * sy / sqrt(asp));
  e2 = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * e2;
  vec3 l = (r * e2.x + u3 * e2.y) * s;
  vX.w = i3.z + n * 1.37;
  float z = max(0.0, 1.0 - dot(c, c) * 0.4) * depth * 0.4 * s;
  tSolid = at + l + to * z;
  transformed = tSolid;
  vCut = vec4(c.x * mir, -c.y, lo.x * mir, -lo.y);
  shade = mix(0.72, 1.02, clamp(up + 0.5, 0.0, 1.0)) * (0.92 + 0.16 * h4);
}
#endif
vT = vec4(rect.xy + tuv * rect.zw, face);
vInfo = vec4(mode > 1.5 && mode < 2.5 ? 2.0 + 0.3 * i5.w : mode, shade * i4.x, 1.0, mir < 0.0 ? 1.0 : 0.0);
`;

const LIGHT = /* glsl */ `
{
  // Light left after crossing the crown's ellipsoid.
  vec3 rad = vec3(radX * 1.05, radY * 1.1, radX * 1.05);
  vec3 o = (tSolid - centre) / rad, d = normalize(srLightDir / rad);
  float b = dot(o, d), disc = b * b - dot(o, o) + 1.0;
  float vis = 1.0;
  if (disc > 0.0) { float q = sqrt(disc); vis = exp(-max(0.0, -b + q - max(0.0, -b - q)) * i2.w * tK.w); }
  vInfo.z = vis;
  vec3 tShown = transformed;
  vRel = o;
  vTint = i2.rgb;
  vFoot = vec4(i0.xyz, i3.z); vRoad = vec4(i5.xy, radX, radY); vBank = tTree(7);
  tOut = normalize(o + vec3(0.0, 0.05, 1e-4));
  // Hooks for lookdev's garden light kit, which gathers authored uplights per tree here.
  {
    vec3 root = i0.xyz, rel = tSolid - root;
    float leaf = mode > 1.5 || tuv.y < shp.y ? 1.0 : 0.0;
    vec3 wn = leaf > 0.5 ? tOut : normalize(vec3(rel.x + face.x * 0.3, 0.0, rel.z + face.y * 0.3));
    vec4 tint = vec4(1.0, 1.0, 1.0, mix(0.5, 0.85, saturate(length(o) * 0.8 + (shade - 0.85))));
    float vis = tint.a;
  transformed = root + rel;
    transformed = tShown;
  }
  float sw = 0.04 * clamp((transformed.y - centre.y + rad.y * 2.0) / (rad.y * 3.0), 0.0, 1.0) * min(length(srWind) * 0.3, 1.5) * (1.0 + ax.z);
  transformed += vec3(sin(srTime * 1.3 + transformed.x * 0.3 + transformed.y), 0.3 * sin(srTime * 2.1 + transformed.z), cos(srTime * 1.1 + transformed.z * 0.3)) * sw;
}
`;

const CUT = /* glsl */ `
uniform sampler2D tAlb; uniform sampler2D tForm; varying vec4 vT; varying vec4 vInfo; varying vec4 vCut; varying vec4 vX;
// Modes: 0 whole, 2 loose lobe cut along the creases and open toward the rim. g is leaf grain around 0.
bool tHidden(vec4 c, vec4 f, float g) {
  float cov = c.a;
  float grain = clamp(log2(max(c.g, 0.01) / 0.1), -1.5, 1.5);
  float crease = clamp((f.a - 0.7) * 1.3, -0.4, 0.4);
  // Trimmed edge over the road, ragged along the clumps.
  if (vX.x > -4.0) {
    float rag = max(0.3 + 1.4 * (crease + 0.3) + 0.25 * grain + 0.5 * g, 0.2);
    // The underside rises gently toward the road, as pruned limbs do.
    if (vX.y < rag + min(vX.x, 0.0) * 0.6) return true;
  }
  if (vInfo.x > 1.5) {
    cov *= smoothstep(0.15, 0.35, f.a);
    float a = atan(vCut.y, vCut.x);
    float q = length(vCut.xy) - tE.y * clamp(dot(vCut.xy, vCut.zw), 0.0, 1.0);
    q += 0.13 * sin(a * 3.0 + vX.w * 5.0) + 0.09 * sin(a * 5.0 + vX.w * 3.1) + 0.05 * sin(a * 9.0 + vX.w);
    float loose = step(2.15, vInfo.x);
    q += loose * (0.1 * sin(a * 7.0 + vX.w * 1.9) + 0.06 * sin(a * 13.0 + vX.w * 2.7));
    q -= tE.x * (1.0 + 0.7 * loose) * (crease * 1.2 + 0.16 * grain + 0.45 * g);
    if (q > 1.0 || length(vCut.xy) > 1.3) return true;
  }
  // Near the outline, leaves break up soft edges.
  return cov + g * 0.5 * (1.0 - step(0.98, cov)) * step(0.2, f.a) < 0.5;
}
`;

const BRDF = /* glsl */ `
varying vec4 vFoot; varying vec4 vRoad; varying vec4 vBank;
vec3 tWN = vec3(0.0, 1.0, 0.0), vRelN = vec3(0.0);
float vegVis = 0.7, vegLeaf = 1.0, vegMicro = 0.7, tClump = 0.0, tGroup = 0.0, tSunIn = 0.0, tMode = 0.0, tLeafK = 0.0, tSunVis = 1.0, tOcc = 1.0, tRim = 1.0;
void tDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial M, inout ReflectedLight R) {
  float nl = dot(N, L.direction);
  tSunIn = dot(L.color, vec3(0.2126, 0.7152, 0.0722));
  float wrap = mix(saturate(nl * 0.8 + 0.2), saturate((nl + 0.4) / 1.4), tLeafK);
  vec3 c = L.color * tA.x * RECIPROCAL_PI;
  // Sunlit leaves keep their green instead of washing out.
  vec3 green = mix(vec3(1.0), vec3(0.78 + 0.5 * tE.w, 1.08, 0.55), tF.y * (1.0 - smoothstep(0.1, 0.7, srNight)));
  R.directDiffuse += c * wrap * tSunVis * M.diffuseContribution * mix(vec3(1.0), green, tLeafK);
  float vl = saturate(dot(-V, L.direction));
  // Only the thin, sunlit rim of a crown glows against the light.
  float thru = (0.2 * saturate(0.4 - nl) + 1.8 * vl * vl * vl) * tLeafK * tA.z * smoothstep(0.45, 0.95, tOcc) * tRim;
  R.directDiffuse += c * thru * M.diffuseContribution * vec3(1.15, 1.2, 0.65);
}
#undef RE_Direct
#define RE_Direct tDirect
`;

// The route's baked lamp light, received by a crown of leaves.
const FIELD = /* glsl */ `
#ifdef SR_FIELD_LIT
tMode = SRF2.x > 0.5 ? 2.0 : SRF2.z > 0.5 ? 1.0 : 0.0;
if (srBound && SRF0.w > 0.0) {
  float hgt = srWorld.y - vFoot.y;
  // Read low in the crown and fade upward gently, so tall crowns keep some of the light.
  vec3 at = vec3(srWorld.x, vFoot.y + min(hgt, 7.0), srWorld.z);
  vec4 E, E2; vec3 L, L2; float h, h2;
  srFieldAt(at, E, L, h);
  srFieldAt(at + vec3(vRoad.x, 0.0, vRoad.y) * 6.0, E2, L2, h2);
  const vec3 W = vec3(0.2126, 0.7152, 0.0722);
  float open = 1.0 - srIndoorMix;
  srFieldW = E.a * open * SRF1.w;
  float lit = dot(E.rgb, W) / max(SRF0.w, 1e-3);
  srFieldDim = mix(1.0, mix(mix(SRF2.y, 1.0, SRF2.x), 1.0, smoothstep(0.15, 1.2, lit)), open * SRF1.w * smoothstep(0.0, 0.3, E.a));
  vec3 out3 = normalize(vRelN + vec3(0.0, 0.05, 0.0));
  vec3 n = normalize(mix(tWN, out3, 0.45 * tLeafK));
  float c = length(L); vec3 D = L / max(c, 1e-3);
  float rise = mix(1.0, exp(-max(hgt - 8.0, 0.0) * 0.16), 1.0 - 0.6 * tQ.w);
  // Outer sprays catch the lamp and the creases between them stay dark.
  float occ = mix(0.15, 1.6, tOcc) * exp2(tClump * tN2.z);
  vec3 e = E.rgb, e2 = E2.rgb * tM.z;
  bool garden = SRF2.z > 0.5, circuit = SRF2.x > 0.5;
  if (garden) { e *= SRF2.w * 1.5 * smoothstep(0.8, 3.5, dot(e, W)); e2 *= SRF2.w * smoothstep(0.8, 3.5, dot(E2.rgb, W)); }
  else if (!circuit) { e *= 0.6; e2 *= 0.6; }
  // Only the side of the crown turned to the lamps is lit.
  float conf = circuit ? tW.z : tR.y;
  float k = mix(0.12 + 0.95 * saturate(dot(n, D) * 0.75 + 0.25), 0.03 + 1.3 * smoothstep(0.0, 0.85, dot(n, D) + tClump * 0.3), conf);
  vec3 toRoad = normalize(vec3(vRoad.x, -0.35, vRoad.y) + 1e-4);
  float k2 = 0.03 + 1.1 * smoothstep(0.05, 0.85, dot(n, toRoad) + tClump * 0.3);
  // On the circuit the nearest bank of floodlights lights the face turned to it; undersides and distant crowns stay dim.
  vec3 bank = vec3(0.0);
  if (circuit) {
    e *= tW.y; e2 *= tW.y;
    vec3 B = normalize(vBank.xyz + 1e-4);
    vec3 nb = normalize(mix(tWN, out3, 0.6 * tLeafK));
    float grp = tGroup * tW2.y;
    float face = mix(0.5, smoothstep(-0.15, 0.75, dot(nb, B) + grp * 0.45), tW.z);
    float under = mix(tW2.x, 1.0, smoothstep(-0.9, 0.1, vRelN.y + grp * 0.4));
    bank = vec3(1.0, 1.0, 0.97) * (SRF0.w * tW.x * vBank.w * (0.04 + face) * mix(1.0, under, tLeafK) * exp2(grp * 0.9));
  }
  // The garden light kit rewrites these two marked lines: it scales the engine's light and retires stand-in uplights.
  vec3 hLamp = vec3(0.0), vHF = vec3(1.0); float vHUp = 1.0, night = 1.0, gard = 0.0;
  hLamp += vHF.rgb * (1.0);
  float keepOwn = (vHUp * night * 1.0);
  vec3 irr = ((e * k + max(e2 - e * 0.5, 0.0) * k2) * rise * tQ.x + bank) * hLamp.r;
  if (circuit) occ = mix(0.35, 1.4, tOcc);
  if (garden) {
    // Each crown takes its lamp light in one pocket on the side the lamps stand, low in the crown.
    float h1 = fract(sin(vFoot.w * 78.233) * 43758.5453), h3 = fract(sin(vFoot.w * 39.425) * 24634.6345);
    vec4 E0; vec3 L0; float h0;
    vec2 rd = dot(vRoad.xy, vRoad.xy) > 0.5 ? vRoad.xy : vec2(1.0, 0.0);
    srFieldAt(vFoot.xyz + vec3(rd.x, 0.0, rd.y) * (vRoad.z * 0.6) + vec3(0.0, 2.0, 0.0), E0, L0, h0);
    float near = saturate(dot(E0.rgb, W) / max(SRF0.w, 1e-3) * 0.8);
    vec2 toward = rd + L0.xz * 1.5;
    float jit = (fract(vFoot.w * 3.71) - 0.5) * 1.8;
    vec2 sd = mat2(cos(jit), sin(jit), -sin(jit), cos(jit)) * normalize(toward + 1e-4);
    // Light stays on the underside of a few crowns and on their trunks.
    vec3 pocket = vec3(sd.x * 0.55, mix(-0.95, -0.6, h3), sd.y * 0.55);
    float pd = length((vRelN - pocket) * vec3(1.0, 1.25, 1.0)) - tClump * 0.35;
    float part = 1.0 - smoothstep(tN2.x * 0.4, tN2.x, pd);
    irr *= mix(0.5, part, tR.y * tLeafK) * tN3.z;
    // Stand-in uplights beside some trees, as the engine's own garden foliage has. They give way to authored ones.
    float pick = keepOwn * step(1.0 - tN3.x, h1) * mix(0.5, 1.0, near) * (0.7 + 0.5 * fract(h1 * 7.3));
    vec3 src = vFoot.xyz + vec3(sd.x, 0.0, sd.y) * min(vRoad.z * 0.5, 3.0) + vec3(0.0, 0.5, 0.0);
    vec3 d = normalize(src - srWorld);
    float fall = part * (0.45 + 1.0 * saturate(dot(n, d) * 0.7 + 0.45 + tClump * 0.4));
    float trunk = tN3.y * (0.35 + 0.65 * saturate(dot(tWN, d) * 0.6 + 0.5)) * (1.0 - smoothstep(4.0, 12.0, hgt));
    fall = mix(trunk, fall, tLeafK);
    irr += vec3(1.2, 1.0, 0.68) * (pick * tQ.z * SRF0.w * fall * step(0.01, E.a + E2.a + E0.a));
    srFieldDim = mix(srFieldDim, 1.0, saturate(pick * fall * 2.0));
  }
  reflectedLight.directDiffuse += irr * open * occ * material.diffuseContribution * RECIPROCAL_PI;
}
#endif
`;

const ACC = 'reflectedLight.directDiffuse += accD * material.diffuseContribution * RECIPROCAL_PI;';

function cityLight(src: string) {
  if (!src.includes(ACC)) return '#include <lights_fragment_begin>';
  // Leaves show no highlight from city lamps.
  return src.replace('#if defined(STANDARD) && !defined(SRC_CHEAP)\n        float VoH', '#if 0\n        float VoH')
    .replace(/vec3 gd = vSrcB \/ vSrcA\.w;[\s\S]*?accD \+= E \* \(0\.96 - fw \* f90\);/,
      'vec3 gd = vSrcB / vSrcA.w; float c = dot(normalize(mix(N, normalize(vRelN + 1e-3), 0.5)), gd * inversesqrt(max(dot(gd, gd), 0.09)));\n      accD += vSrcA.rgb * (0.03 + 1.1 * smoothstep(-0.1, 0.8, c + tClump * 0.3));')
    .replace(ACC, 'accD *= mix(0.2, 1.5, tOcc) * exp2(tClump * tN2.z * 0.7) * tB.y; accD /= 1.0 + max(accD.r, max(accD.g, accD.b)) * tD.w;\n#ifdef SR_FIELD_LIT\naccD *= SRF2.x > 0.5 ? tW2.w : SRF2.z > 0.5 ? tN3.w : 1.0;\n#endif\n  ' + ACC)
    .replace('if (srBound && SRF0.w > 0.0 && dot(srWorldN, srWorldN) > 0.25) {', 'if (false) {') + FIELD;
}

// City lamps gathered per vertex, with the reach and falloff the crowns need.
const GATHER = CITY_VERTEX_PARS.replace(/vec3 rad = B\.rgb \* [^\n]*/, `vec4 C = srCityFetch(id + 2), K = srCityFetch(id + 3);
      float st = srCityBeam(C, K, L), att = win * win * st / (d2 + B.w);
      if (K.w == 5.0) continue;
      if (K.y < 0.0) att *= srCityThrow(C, K, d, tOut.y, st, win) / max(st, 0.03);
      // Leaves close to a lamp catch light that spills outside its beam.
      if (K.w != 1.0) att += tQ.y * win * win * exp(-d2 / 60.0) / (d2 + B.w + 8.0);
      att *= mix(1.0, exp(-d2 / 110.0), tR.y * 0.8) * (K.w == 1.0 ? 1.6 / max(win, 0.2) : 1.0);
      vec3 rad = B.rgb * att;`);

export function treeMaterial(u: TreeUniforms) {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, metalness: 0, alphaTest: 0.5 });
  m.name = 'dense-alt-tree'; m.shadowSide = THREE.DoubleSide;
  m.userData.srAdopted = true; m.userData.pbr = 'own';
  // Runs after the garden light kit has patched the shader.
  extendMaterial(m, { id: 'dense-alt-tree-kit', order: 500, apply(s) { if (s.fragmentShader.includes('uniform float glEngine;')) s.fragmentShader = '#define T_KIT_LIGHT\n' + s.fragmentShader; } });
  return extendMaterial(m, {
    id: 'dense-alt-tree', uniforms: u,
    apply(s) {
      s.vertexShader = `${VPARS}varying vec3 vTint; varying vec3 vRel; varying vec4 vFoot; varying vec4 vRoad; varying vec4 vBank;\n` + s.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}${LIGHT}transformedNormal = normalize(mat3(viewMatrix) * tOut);\n#ifndef FLAT_SHADED\nvNormal = transformedNormal;\n#endif\n`)
        .replace('#include <shadowmap_vertex>', `#if defined(USE_SHADOWMAP)
worldPosition.xyz += srLightDir * clamp(dot(centre - worldPosition.xyz, srLightDir) + 1.0, 1.5, 20.0);
#endif
#include <shadowmap_vertex>`);
      // Lamp light per vertex keeps overlapping crowns affordable at night.
      if (lookTuning.foliageLight?.(s, 'tLeafK')) s.vertexShader = s.vertexShader.replace(CITY_VERTEX_PARS, () => GATHER)
        .replace('srCityGather(transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz));', 'srCityGather(tSolid);');
      s.fragmentShader = '#define SR_NO_SURFACE\nuniform vec4 tW; uniform vec4 tW2; uniform vec4 tN3; uniform vec4 tQ; uniform vec4 tU; uniform vec4 tN2; uniform vec4 tR; uniform sampler2D tGrain; uniform vec4 tM; uniform vec4 tT0; uniform vec4 tT1; uniform vec4 tT2; uniform vec4 tT3; uniform vec4 tA; uniform vec4 tB; uniform vec4 tC; uniform vec4 tD; uniform vec4 tE; uniform vec4 tK; uniform vec4 tG2; uniform vec4 tF;\n' + s.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${CUT}varying vec3 vTint; varying vec3 vRel;`)
        .replace('#include <map_fragment>', `
vec4 tc = texture(tAlb, vT.xy);
if (tc.a < 0.3) discard;
vec4 tf = texture(tForm, vT.xy);
// Close-up leaf grain at a fixed size in metres, turned and shifted per tree and lobe.
float tga = vX.w * 2.4;
vec2 tguv = mat2(cos(tga), sin(tga), -sin(tga), cos(tga)) * (vT.xy * vX.z / tR.z) + vX.w * 0.37;
float tg = (texture(tGrain, tguv).r - 0.5) * tR.x;
if (tHidden(tc, tf, tg)) discard;
float tl = saturate(tf.a * 2.6);
const vec3 TW = vec3(0.2126, 0.7152, 0.0722);
vec3 ta = max(tc.rgb, vec3(1e-4));
float tLum = dot(ta, TW);
ta *= pow(tLum / 0.075, tA.w - 1.0) / (1.0 + max(tLum - 0.12, 0.0) * 4.0 * tl);
// Close-up leaf grain keeps near crowns fine.
float tGrainV = tg * tl * mix(0.75, 1.0, smoothstep(0.1, 0.7, srNight));
ta *= exp2(tGrainV * 2.2);
ta = max(mix(vec3(dot(ta, TW)), ta, mix(1.0, tB.x, tl)), 0.0) * mix(vec3(1.0), vTint * tC.rgb, tl);
// Bark stays muted under direct sun.
ta *= mix(vec3(0.62, 0.62, 0.64) / (1.0 + max(tLum - 0.08, 0.0) * 6.0), vec3(1.0), tl);
diffuseColor = vec4(ta, 1.0);`)
        .replace('#include <alphatest_fragment>', '')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
vec2 tn = tf.rg * 2.0 - 1.0;
vec3 tFw = vec3(vT.z, 0.0, vT.w), tT = vec3(vT.w, 0.0, -vT.z);
if (vInfo.w > 0.5) tn.x = -tn.x;
vec3 tN = normalize(tT * tn.x + vec3(0.0, tn.y, 0.0) + tFw * sqrt(max(1.0 - dot(tn, tn), 0.05)));
if (vInfo.x > 1.5) tN = normalize(mix(normalize(tN + (tT * vCut.x + vec3(0.0, vCut.y, 0.0)) * 0.25), normalize(vRel + vec3(0.0, 0.15, 0.0)), tE.z));
tN = normalize(tN + vec3(0.0, tGrainV * 0.8, 0.0));
normal = normalize(mat3(viewMatrix) * tN);
nonPerturbedNormal = vec3(0.0, 1.0, 0.0);`)
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n#ifdef RE_Direct\n${BRDF}\n#endif`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
tWN = tN; vRelN = vRel; tRim = smoothstep(0.15, 0.8, vInfo.z); tLeafK = tl; tOcc = saturate(tf.b * vInfo.y + tGrainV * 0.5);
tClump = ((tf.a - 0.7) * 2.0 + tGrainV * 0.8 + clamp(log2(tLum / 0.075), -1.5, 1.5) * 0.2) * tl;
// Smaller, irregular leaf groups for floodlit crowns.
float tGrp = texture(tGrain, tguv.yx * 0.37 + 0.21).r - 0.5;
tGroup = (tGrp * 2.6 + (tf.a - 0.7) * 0.8 + tGrainV * 0.6) * tl;
vegVis = saturate(tOcc); vegLeaf = tl; vegMicro = 0.4 + 0.6 * saturate(tOcc + tClump * 0.3);
tSunVis = mix(tC.w, 1.0, saturate(vInfo.z + (tf.b - 0.62) * 1.4)) * mix(0.6, 1.15, tOcc);
material.specularColor *= 0.2; material.specularColorBlended *= 0.2; material.specularF90 *= 0.1;
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
#endif`)
        .replace('#include <lights_fragment_begin>', () => cityLight(THREE.ShaderChunk.lights_fragment_begin))
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
{
  float night = smoothstep(0.1, 0.7, srNight), gain = tB.w * mix(1.0, tK.y, night);
  vec3 ind = reflectedLight.indirectDiffuse * mix(mix(tK.x, 0.75, night), 1.25, tOcc) * tA.y * (1.0 + tG2.z * (1.0 - smoothstep(0.1, 0.45, srSunDir.y)) * (1.0 - night));
  // Shade inside real crowns is close to neutral.
  ind = mix(ind, dot(ind, TW) * mix(vec3(1.0), vec3(0.95, 1.06, 0.6), tl), 0.5);
  // Sunlight scattered through the canopy lifts the interior.
  float sunUp = max(srLightIntensity, 0.0) * saturate(srLightDir.y * 4.0);
  ind += material.diffuseContribution * srLightColor * (tG2.y * sunUp * mix(tG2.w, 1.0, saturate(tSunIn / max(sunUp, 1e-3))) * (1.0 - night) * mix(0.7, 1.2, tOcc));
  // Against the sun, light scattered forward through the leaves reaches the viewer.
  float fwd = smoothstep(0.2, 0.7, dot(normalize(srWorld - cameraPosition), srLightDir)) * (1.0 - 0.7 * saturate(vInfo.z));
  ind += material.diffuseContribution * srLightColor * (tU.x * sunUp * fwd * tl * (1.0 - night) * mix(0.5, 1.0, saturate(tSunIn / max(sunUp, 1e-3))) * mix(0.5, 1.4, tOcc));
  ind *= mix(1.0, tM.w, night);
  // Dusk sky reaches the tops of crowns more than their undersides.
  float top = mix(1.0, mix(0.55, 1.35, saturate(vRel.y * 0.6 + 0.5)), (tMode > 1.5 ? 0.8 : tN2.w) * tl * night);
  ind *= top;
  ind += material.diffuseContribution * tD.rgb * tB.z * night * mix(0.5, 1.3, tOcc) * top;
  ind *= mix(1.0, tMode > 1.5 ? tW.w : tMode > 0.5 ? tN2.y : tR.w, night);
  ind = mix(ind, vec3(dot(ind, TW)), (1.0 - tK.z) * tl * night);
  ind *= gain;
  vec3 dir = reflectedLight.directDiffuse * gain;
  // Street and garden lamps are warm on leaves; floodlights are neutral.
  float dl = dot(dir, TW);
  bool garden = tMode > 0.5 && tMode < 1.5;
  vec3 lamp = max(mix(vec3(dl), dir, garden ? 1.25 : tM.y), 0.0) * mix(vec3(1.0), vec3(1.2, 1.02, 0.7), tM.x * (tMode > 1.5 ? 0.0 : 1.0));
  dir = mix(dir, lamp, night * tl);
  // A soft shoulder keeps lit crowns from washing out.
  // At night the shoulder acts on the light alone, which keeps the leaves' own contrast.
  float tAlbL = max(dot(material.diffuseContribution, TW), 1e-3);
  dir /= 1.0 + mix(dot(dir, TW), dot(dir, TW) / tAlbL * 0.075, night * tl) * mix(tG2.x, garden ? tF.w * 0.6 : tMode > 1.5 ? tW2.z : tF.w, night);
  // Bring the lit leaves toward measured crown tone.
  vec4 G = mix(tT0, tMode > 1.5 ? tT3 : tMode > 0.5 ? tT2 : tT1, night);
  vec3 sum = max(ind + dir, vec3(1e-6));
  float sl = dot(sum, TW), pivot = mix(0.04, 0.012, night);
  vec3 o = sum * (G.x * clamp(pow(sl / pivot, G.y - 1.0), 0.4, 3.0));
  float deep = (1.0 - night) * (1.0 - smoothstep(0.004, 0.025, sl));
  o *= 1.0 + tU.y * deep;
  o = max(mix(vec3(dot(o, TW)), o, G.z * (1.0 - tU.z * deep)), 0.0) * vec3(1.0 - 0.3 * G.w, 1.0, 1.0 + 0.5 * G.w);
  vec3 k = mix(vec3(1.0), o / sum, tl);
  reflectedLight.indirectDiffuse = ind * k;
  reflectedLight.directDiffuse = dir * k;
  reflectedLight.indirectSpecular *= 0.1 * tOcc;
#ifdef T_KIT_LIGHT
  // The garden light kit reads the albedo from here on; this sets how strongly the crowns answer it.
  material.diffuseContribution *= mix(1.0, tU.w, tl);
#endif
}`);
    },
  });
}

export function casterMaterial(u: TreeUniforms) {
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  d.name = 'dense-alt-caster';
  d.userData.srAdopted = true; d.userData.pbr = 'own';
  return extendMaterial(d, {
    id: 'dense-alt-caster', uniforms: u,
    apply(s) {
      s.vertexShader = `#define T_CASTER\n${VPARS}` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}`);
      s.fragmentShader = 'uniform vec4 tE; uniform vec4 tL; uniform vec4 tR; uniform sampler2D tGrain;\n' + s.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${CUT}`)
        .replace('#include <map_fragment>', `{
vec4 f = texture(tForm, vT.xy);
if (vInfo.x > 2.5) {
  // Read over a fixed patch so single leaves merge into clusters.
  float cov = texture(tAlb, vT.xy, 1.0).a;
  float ga = vCut.z * 2.4;
  vec2 guv = mat2(cos(ga), sin(ga), -sin(ga), cos(ga)) * (vT.xy * vX.z / tR.z) + vCut.z * 0.37;
  float g = texture(tGrain, guv * 0.6, 1.0).r - 0.5;
  float crease = (f.a - 0.7) / 0.3 + g * 1.6;
  float rim = smoothstep(0.4, 1.1, length(vCut.xy));
  // Sunlight passes between clusters, more often toward the rim.
  if (f.a < 0.3 || cov + (crease * 0.12) < 0.5 || crease < tL.z + 0.6 * rim) discard;
} else if (texture(tAlb, vT.xy).a < 0.5 || f.a > 0.3) discard;
}`)
        .replace('#include <alphatest_fragment>', '');
    },
  });
}
